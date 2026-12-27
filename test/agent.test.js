import test from "node:test";
import assert from "node:assert/strict";
import { newSession, handleUtterance, handleKeypad } from "../src/agent.js";
import { scorePair } from "../src/radar.js";
import { twiml } from "../src/server.js";

const fakeCheck = async (q) => q.includes("bonk")
  ? { ok: true, name: "Bonk", symbol: "BONK", verdict: "Looks solid", score: 71, liquidityUsd: 2e6, volume24hUsd: 5e6, change24h: 3.2, buys: 100, sells: 90, poolAgeDays: 400, drags: ["pool age"] }
  : { ok: false, reason: "not found" };

test("checks a spoken token and remembers it for why", async () => {
  const s = newSession();
  const out = await handleUtterance(s, "check bonk please", fakeCheck);
  assert.match(out.text, /71 out of 100/);
  const why = await handleUtterance(s, "why that score?", fakeCheck);
  assert.match(why.text, /Not financial advice/);
});
test("refuses trading, ends on bye, keypad works", async () => {
  const s = newSession();
  assert.match((await handleUtterance(s, "should I buy bonk", fakeCheck)).text, /cannot trade/);
  assert.equal((await handleUtterance(s, "goodbye", fakeCheck)).end, true);
  assert.match((await handleKeypad(s, "1", fakeCheck)).text, /BONK|Bonk/);
});
test("scoring bands and twiml", () => {
  const r = scorePair({ baseToken: { name: "X", symbol: "X" }, liquidity: { usd: 5e6 }, volume: { h24: 5e6 }, pairCreatedAt: Date.now() - 200 * 86400000, priceChange: { h24: 2 }, txns: { h24: { buys: 50, sells: 50 } }, fdv: 1e7 });
  assert.equal(r.verdict, "Looks solid");
  assert.match(twiml("example.com"), /ConversationRelay url="wss:\/\/example\.com\/ws"/);
});
