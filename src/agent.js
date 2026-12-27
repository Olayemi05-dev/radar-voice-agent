// Conversation logic for one phone call. Deterministic intents over live
// tool results: facts only ever come from checkToken(), never invented.
import { checkToken, speakResult, money } from "./radar.js";

export const GREETING =
  "Hi, this is Radar, your Solana token checker. Say a token name, like Bonk or Wif, " +
  "or press 1 for Bonk, 2 for Wif, 3 for Solana. What shall I check?";

const KEYPAD = { "1": "BONK", "2": "WIF", "3": "SOL" };
const STOP = /\b(buy|sell|trade|swap|wallet|send|transfer|predict|prediction|will it|moon|pump)\b/i;
const BYE = /\b(bye|goodbye|hang up|that'?s all|thank you|thanks)\b/i;
const WHY = /\b(why|explain|reason|held|drag|score)\b/i;
const HELP = /\b(help|what can you|options|menu)\b/i;
// Strip command words so "check bonk please" -> "bonk".
const clean = (s) => s.toLowerCase()
  .replace(/\b(please|check|checking|look up|lookup|what about|how about|tell me about|is|the|token|coin|called|named|for me|now)\b/g, " ")
  .replace(/\s+/g, " ").trim();

export function newSession() { return { last: null, checks: 0 }; }

/** Returns { text, end } — text is spoken back to the caller. */
export async function handleUtterance(session, raw, check = checkToken) {
  const text = String(raw || "").trim();
  if (!text) return { text: "Sorry, I missed that. Say a token name, like Bonk." };
  if (BYE.test(text) && !/check/i.test(text))
    return { text: "Thanks for calling Radar. Stay safe out there. Goodbye.", end: true };
  if (HELP.test(text))
    return { text: "Say any Solana token name and I will score its biggest trading pool live: liquidity, volume, pool age and price action. I do not trade, touch wallets, or predict prices. Which token?" };
  if (WHY.test(text) && session.last) {
    const r = session.last;
    return { text: `${r.symbol} scored ${r.score}. Liquidity ${money(r.liquidityUsd)}, volume ${money(r.volume24hUsd)}, biggest pool ${r.poolAgeDays} days old, ${r.buys} buys versus ${r.sells} sells in a day. ${r.drags.length ? "Drags: " + r.drags.join(", ") + "." : "No major drags."} This checks the biggest pool only, not contract safety. Not financial advice. Another token?` };
  }
  if (STOP.test(text))
    return { text: "I only check tokens, I cannot trade, move funds, or predict prices. Give me a token name and I will score it." };
  const query = clean(text);
  if (!query) return { text: "Which token? Say a name like Bonk or Wif." };
  const result = await check(query);
  if (!result.ok) return { text: result.reason };
  session.last = result;
  session.checks += 1;
  return { text: speakResult(result) };
}

export async function handleKeypad(session, digit, check = checkToken) {
  const symbol = KEYPAD[String(digit)];
  if (!symbol) return { text: "Press 1 for Bonk, 2 for Wif, 3 for Solana, or just say a token name." };
  return handleUtterance(session, symbol, check);
}
