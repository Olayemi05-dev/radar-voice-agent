// Live Dexscreener lookup + scoring, shared with Radar Bot / Radar Agent.
// Bands: liquidity 30, volume 20, pool age 15, price action 15,
// trade balance 10, value-vs-liquidity 10. 70+ solid, 45-69 careful, <45 high risk.
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const logScore = (v, lo, hi, pts) =>
  !v || v <= 0 ? 0 : clamp((Math.log10(v) - Math.log10(lo)) / (Math.log10(hi) - Math.log10(lo)), 0, 1) * pts;

export function scorePair(p, now = Date.now()) {
  const liq = p.liquidity?.usd || 0, vol = p.volume?.h24 || 0;
  const ageDays = p.pairCreatedAt ? Math.max(0, (now - p.pairCreatedAt) / 86400000) : 0;
  const change = p.priceChange?.h24 ?? null;
  const buys = p.txns?.h24?.buys || 0, sells = p.txns?.h24?.sells || 0;
  const fdv = p.fdv || p.marketCap || 0;
  const parts = {
    liquidity: logScore(liq, 1e3, 1e7, 30), volume: logScore(vol, 1e3, 1e7, 20),
    age: clamp(ageDays / 90, 0, 1) * 15,
    price: change == null ? 7.5 : clamp(1 - Math.abs(change) / 100, 0, 1) * 15,
    balance: buys + sells > 0 ? (1 - Math.abs(buys - sells) / (buys + sells)) * 10 : 0,
    backing: fdv > 0 && liq > 0 ? clamp(Math.log10((liq / fdv) * 100 + 1) / 2, 0, 1) * 10 : 0,
  };
  const score = Math.round(Object.values(parts).reduce((a, b) => a + b, 0));
  const verdict = score >= 70 ? "Looks solid" : score >= 45 ? "Be careful" : "High risk";
  const labels = { liquidity: "liquidity depth", volume: "trading volume", age: "pool age", price: "price move", balance: "buy and sell balance", backing: "value versus liquidity" };
  const maxes = { liquidity: 30, volume: 20, age: 15, price: 15, balance: 10, backing: 10 };
  const drags = Object.keys(maxes)
    .map((k) => ({ label: labels[k], lost: maxes[k] - parts[k] }))
    .filter((d) => d.lost >= 2).sort((a, b) => b.lost - a.lost).slice(0, 3).map((d) => d.label);
  return {
    ok: true, name: p.baseToken?.name, symbol: p.baseToken?.symbol, mint: p.baseToken?.address,
    verdict, score, liquidityUsd: liq, volume24hUsd: vol, priceUsd: p.priceUsd ? Number(p.priceUsd) : null,
    change24h: change, buys, sells, poolAgeDays: Math.floor(ageDays), drags, url: p.url,
  };
}

async function getJson(url, fetchFn) {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 10000);
      const r = await fetchFn(url, { signal: ctrl.signal });
      clearTimeout(t);
      if (!r.ok) throw new Error("http " + r.status);
      return await r.json();
    } catch (e) {
      if (attempt === 1) throw e;
      await new Promise((res) => setTimeout(res, 1200));
    }
  }
}

const biggestSolanaPool = (pairs) =>
  (pairs || []).filter((p) => p.chainId === "solana")
    .sort((a, b) => (b.liquidity?.usd || 0) - (a.liquidity?.usd || 0))[0] || null;

/** Check by mint address (exact) or by symbol/name spoken on the call. */
// Well-known mints, so spoken demo names never resolve to a copycat symbol.
const KNOWN = {
  bonk: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263",
  wif: "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm",
  dogwifhat: "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm",
  sol: "So11111111111111111111111111111111111111112",
  solana: "So11111111111111111111111111111111111111112",
};

export async function checkToken(query, fetchFn = fetch) {
  const q = String(query || "").trim();
  const mint = q.match(/[1-9A-HJ-NP-Za-km-z]{32,44}/)?.[0] || KNOWN[q.toLowerCase()];
  try {
    if (mint) {
      const data = await getJson("https://api.dexscreener.com/latest/dex/tokens/" + encodeURIComponent(mint), fetchFn);
      const exact = (data?.pairs || []).filter((p) => p.baseToken?.address === mint);
      const pair = biggestSolanaPool(exact.length ? exact : data?.pairs);
      return pair ? scorePair(pair) : { ok: false, reason: "No Solana trading pool found for that address yet." };
    }
    const symbol = q.replace(/[^a-zA-Z0-9 ]/g, "").trim();
    if (!symbol) return { ok: false, reason: "I did not catch a token name." };
    const data = await getJson("https://api.dexscreener.com/latest/dex/search?q=" + encodeURIComponent(symbol), fetchFn);
    const sol = (data?.pairs || []).filter((p) => p.chainId === "solana");
    const exact = sol.filter((p) => p.baseToken?.symbol?.toLowerCase() === symbol.toLowerCase());
    const pool = exact.length ? exact : sol;
    // Copycat symbols can fake one deep pool; the real token wins on total
    // traded volume across all its pools. Pick that mint, then its biggest pool.
    const byMint = new Map();
    for (const p of pool) {
      const m = p.baseToken?.address;
      const agg = byMint.get(m) || { vol: 0, pairs: [] };
      agg.vol += p.volume?.h24 || 0; agg.pairs.push(p); byMint.set(m, agg);
    }
    const bestMint = [...byMint.values()].sort((a, b) => b.vol - a.vol)[0];
    const pair = bestMint ? biggestSolanaPool(bestMint.pairs) : null;
    return pair ? scorePair(pair)
      : { ok: false, reason: `I could not find a Solana token called ${symbol}. Try another name, like Bonk or Wif.` };
  } catch {
    return { ok: false, reason: "My market data took too long to answer. Give me a few seconds and ask again." };
  }
}

export const money = (v) =>
  v >= 1e6 ? `${(v / 1e6).toFixed(1)} million dollars`
  : v >= 1e3 ? `${Math.round(v / 1e3)} thousand dollars`
  : `${Math.round(v)} dollars`;

export function speakResult(r) {
  const bits = [
    `${r.name || r.symbol} scores ${r.score} out of 100. Verdict: ${r.verdict}.`,
    `Liquidity is ${money(r.liquidityUsd)}, with ${money(r.volume24hUsd)} traded in the last day.`,
  ];
  if (r.change24h != null) bits.push(`Price is ${r.change24h >= 0 ? "up" : "down"} ${Math.abs(r.change24h).toFixed(1)} percent in 24 hours.`);
  if (r.drags.length) bits.push(`What held it back: ${r.drags.join(", ")}.`);
  bits.push("Say another token name, ask why, or say goodbye.");
  return bits.join(" ");
}
