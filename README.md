# Radar Voice Agent

Call a phone number, say a Solana token name ("Bonk", "Wif"), and an AI
voice agent scores it live and explains the verdict out loud.

Built for the **Twilio Voice AI Hackathon** (Track 1: The Voice AI Agent)
with **Twilio Conversation Relay**: Twilio handles speech recognition,
text-to-speech and turn-taking on a real phone call; this server is the
agent brain behind the WebSocket.

## How a call works

1. Caller dials the Twilio number. Twilio POSTs `/twiml`.
2. We return TwiML connecting the call to Conversation Relay at `wss://<host>/ws`
   with a spoken greeting (say a token, or press 1 = BONK, 2 = WIF, 3 = SOL).
3. Each caller utterance arrives as a `prompt` message; keypad presses as `dtmf`.
4. The agent looks the token up on **live Dexscreener data**, scores the
   biggest Solana pool (liquidity 30, volume 20, pool age 15, price action 15,
   buy/sell balance 10, value-vs-liquidity 10), and speaks the verdict:
   70+ Looks solid, 45–69 Be careful, under 45 High risk.
5. Follow-ups work in-call: "why?", another token, "help", "goodbye".
   Trading/wallet/prediction requests are declined. Not financial advice.

Facts only ever come from the live lookup — the agent never invents numbers.

## Run it

```bash
npm install
PUBLIC_HOST=your-public-host.example.com npm start   # listens on $PORT or 8080
```

Expose it publicly (any host/tunnel with HTTPS + WSS), then in the Twilio
Console set the phone number's Voice webhook to `https://<host>/twiml` (POST).

Test without a phone:

```bash
curl -X POST localhost:8080/simulate -d '{"text":"check bonk"}'
npm test
```

## Lineage

Radar started as a Telegram bot (@radarssol_scanbot) and an open agentic
website. This is the phone-call version, built during the hackathon period:
Conversation Relay server, spoken intent handling, keypad shortcuts and
voice-shaped answers (amounts spoken as "2.0 million dollars", no symbols).

## Limits

Biggest-pool Dexscreener read only; no contract-safety, holder or
liquidity-lock check on this line. Token names are matched by symbol, so
copycat symbols resolve to the deepest pool. Not financial advice.

MIT licensed.
