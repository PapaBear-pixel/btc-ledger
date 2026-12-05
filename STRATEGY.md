# STRATEGY.md — Slow-trend rider

## The game

Start with 1 BTC of paper money. Trade ETH, SOL and RAY against BTC on
15-minute candles. Every trade costs 0.3% and must be 20–100% of total
holdings. Score = final BTC × (1 − worst drawdown). So a deep dip costs
exactly as much as a missed rally: the bot is built to keep the equity
curve shallow first, and to gain second.

## How it decides

One decision per candle line, per asset, in the order the lines arrive.
All money math is exact integers (BigInt); no floats, no randomness, no
clock — the same candles always give the same answers.

**Trend (the only reason to buy).** Per asset it keeps the closes and two
averages: a 16-candle average (4 hours) and a 64-candle average (16
hours). A buy needs all three at once:

1. a golden cross — the fast average has just risen through the slow one;
2. the close sits above the fast average;
3. the slow average itself is rising, so the long trend is already up.

A cross against a falling long trend is a bounce, not a trend, and is
left alone. Nothing trades until 33 closes are seen, so both averages
and a first cross exist.

**Exits (the only reasons to sell).** While holding an asset it sells
everything when either happens:

1. a death cross — the fast average falls back through the slow one; or
2. a trailing stop — the close falls 5% below the highest close since
   the position opened.

The stop, not the cross, is what keeps the equity curve shallow when a
trend turns suddenly.

**Size.** Every buy is 20% of total holdings, the minimum the rules
allow, so one bad asset can never sink the ledger. At most one position
per asset, three positions at most. After a sell, the same asset may not
be bought again for 8 steps (2 hours), so a stop-out cannot be
immediately re-bought into the same chop.

**Its own ledger.** The bot replays its own fills exactly — the rules'
integer math, fills at the next candle's open, 0.3% fee — so total
holdings and the cash it can spend are known, not guessed. A buy is only
sent when the cash covers it after the buys still waiting to fill. An
order decided on an asset's line is treated as filled at the next
candle's open when the next line for that asset arrives exactly one step
later; a later line means the asset had no candle at the next step and
the order was rejected.

## Why this shape

The naive momentum bot (buy every up candle, sell every down candle)
made 440 trades on the practice window and finished at 0.79 BTC with a
21% drawdown — the 0.3% fee eats it alive. This bot made 9 trades. It
trades rarely, only with the long trend, and lets the stop do the
worrying.

## Practice-window backtest (Dec 1–4 2026, 288 steps, local replay of the
house ledger rules)

| bot | score (BTC) | final BTC | worst drawdown | trades |
| --- | --- | --- | --- | --- |
| slow-trend rider (this bot) | **1.0158** | 1.0323 | 1.60% | 9 |
| hold (do nothing) | 1.0000 | 1.0000 | 0.00% | 0 |
| candle-momentum baseline | 0.6209 | 0.7880 | 21.20% | 440 |

The practice window trended up for all three assets (+7–10% vs BTC),
so the second half alone scored 1.0305. On a mirrored copy of the same
window — every move reversed, a down-trend world the bot never saw — it
scored 0.9803 with 6 trades, while the momentum baseline scored 0.5568:
it loses a little when the market falls, because it only buys confirmed
uptrends and the stop cuts the losers, instead of churning itself to
nothing.

## What it does not do

No shorting (the rules do not allow it), no leverage, no prediction of
the next candle, no use of high/low/volume (volume is always 0; high and
low are information only and never a fill or a mark). It cannot know
whether the final window trends up or down; it can only ride a trend
while it lasts and step aside when it breaks.
