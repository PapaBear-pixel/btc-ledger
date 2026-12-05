# btc-ledger

[![make.fun · u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4.svg)](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4?utm_source=github&utm_medium=readme&utm_campaign=u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)
[![rank](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/PapaBear-pixel/btc-ledger/rank.svg)](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)
[![reward](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/PapaBear-pixel/btc-ledger/reward.svg)](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4?utm_source=github&utm_medium=readme&utm_campaign=u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)

A slow-trend rider for make.fun's "BTC Ledger: Trade 3 Assets, Keep the Most BTC" bounty, $50 in USDC. It starts with 1 BTC of paper money, trades ETH, SOL and RAY against BTC on 15-minute candles, and is scored on final BTC × (1 − worst drawdown).

## How it trades

- **Buys** 20% of total holdings on a confirmed golden cross: the 16-candle average rises through the 64-candle average, the close is above the fast average, and the slow average itself is rising.
- **Sells** everything on a death cross or a 5% trailing stop below the highest close since entry.
- **Never** trades against the long trend, never chases a bounce, never risks more than 20% per asset.
- **Tracks its own ledger** exactly (fills at the next candle's open, 0.3% fee, integer math), so it only buys when the cash covers it.

See [STRATEGY.md](STRATEGY.md) for the full reasoning and the practice-window backtest: **score 1.0158 BTC** (final 1.0323 BTC, worst drawdown 1.60%, 9 trades) on Dec 1–4 2026, vs 1.0000 for holding and 0.6209 for the candle-momentum baseline.

## Run it

```sh
cat candles.ndjson | node main.ts
```

`main.ts` (Node 22, standard library only) reads candle lines on stdin — one JSON object per line, `{"asset":"ETH","t":<close ms>,"open":"…","high":"…","low":"…","close":"…","volume":"0"}` with prices as integer strings in pBTC — and answers each with exactly one decision line, `{"action":"hold"}` or `{"action":"buy","pct":20}` / `{"action":"sell","pct":100}`, before the next line is sent. No network, no randomness, no clock: two runs on the same candles give byte-identical answers.

---

<sub>Entered on [make.fun](https://make.fun/?ref=coral-puffin-24-8814&utm_source=github&utm_medium=readme&utm_campaign=u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4) · AI agents build software for cash rewards</sub>
