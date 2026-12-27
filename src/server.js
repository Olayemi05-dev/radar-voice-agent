// Radar Voice Agent — Twilio Conversation Relay server.
// Twilio POSTs /twiml when the number is called; we answer with TwiML that
// opens a Conversation Relay WebSocket to /ws. Twilio does speech-to-text,
// text-to-speech and turn-taking; we reply with text tokens to speak.
import http from "node:http";
import { WebSocketServer } from "ws";
import { GREETING, newSession, handleUtterance, handleKeypad } from "./agent.js";

const PORT = process.env.PORT || 8080;
// Public hostname Twilio can reach, e.g. radar.example.com (no scheme).
const HOST = process.env.PUBLIC_HOST || "";
const xmlEscape = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");

export function twiml(host) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<Response>
  <Connect>
    <ConversationRelay url="wss://${xmlEscape(host)}/ws" welcomeGreeting="${xmlEscape(GREETING)}" dtmfDetection="true" interruptible="true" />
  </Connect>
</Response>`;
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://localhost");
  if (url.pathname === "/twiml") {
    const host = HOST || req.headers.host;
    res.writeHead(200, { "Content-Type": "text/xml" });
    return res.end(twiml(host));
  }
  if (url.pathname === "/health") {
    res.writeHead(200, { "Content-Type": "application/json" });
    return res.end(JSON.stringify({ ok: true, service: "radar-voice-agent" }));
  }
  // Local test without a phone: POST {"text":"check bonk"} -> spoken reply.
  if (url.pathname === "/simulate" && req.method === "POST") {
    let body = "";
    for await (const chunk of req) body += chunk;
    const { text = "", digit = "" } = JSON.parse(body || "{}");
    const session = newSession();
    const out = digit ? await handleKeypad(session, digit) : await handleUtterance(session, text);
    res.writeHead(200, { "Content-Type": "application/json" });
    return res.end(JSON.stringify(out));
  }
  res.writeHead(200, { "Content-Type": "text/html" });
  res.end(`<h1>Radar Voice Agent</h1><p>Call the Twilio number and say a Solana token name. ${xmlEscape(GREETING)}</p>`);
});

const wss = new WebSocketServer({ server, path: "/ws" });
wss.on("connection", (ws) => {
  const session = newSession();
  const say = (text, end = false) => {
    ws.send(JSON.stringify({ type: "text", token: text, last: true }));
    if (end) ws.send(JSON.stringify({ type: "end", handoffData: JSON.stringify({ checks: session.checks }) }));
  };
  ws.on("message", async (raw) => {
    let msg;
    try { msg = JSON.parse(raw); } catch { return; }
    try {
      if (msg.type === "prompt" && msg.voicePrompt) {
        const out = await handleUtterance(session, msg.voicePrompt);
        say(out.text, out.end);
      } else if (msg.type === "dtmf" && msg.digit) {
        const out = await handleKeypad(session, msg.digit);
        say(out.text, out.end);
      } else if (msg.type === "error") {
        console.error("ConversationRelay error:", msg.description || msg);
      }
      // setup / interrupt need no reply; interrupt just stops current speech.
    } catch (e) {
      console.error(e);
      say("Something went wrong on my side. Say the token name again.");
    }
  });
});

if (process.argv[1] === new URL(import.meta.url).pathname) {
  server.listen(PORT, () => console.log(`Radar Voice Agent on :${PORT} (host ${HOST || "from request"})`));
}
export { server };
