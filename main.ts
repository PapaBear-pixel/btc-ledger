// BTC Ledger bot: "slow-trend rider".
//
// One decision per candle line, for ETH, SOL and RAY quoted in BTC. It rides
// multi-hour trends and cuts losers fast, because the score is final BTC
// times (1 - worst drawdown): a deep dip hurts as much as a missed rally.
//
//   - Trend: per asset, a 16-candle average of closes against a 64-candle
//     average (4h vs 16h). A golden cross (fast rising through slow) buys,
//     but only when it is confirmed: the close sits above the fast average
//     and the slow average itself is rising, so the long trend is already
//     up. A cross against a falling long trend is a bounce, not a trend,
//     and is left alone. A death cross (fast falling through slow) sells
//     everything.
//   - Trailing stop: while holding, a close 5% below the highest close
//     since entry sells everything. The stop, not the cross, is what keeps
//     the equity curve shallow when a trend turns suddenly.
//   - Size: every buy is 20% of total holdings, the minimum the rules
//     allow, so one bad asset can never sink the ledger; at most one
//     position per asset, three positions at most.
//   - Patience: no trade until 33 closes are seen, so both averages and a
//     first cross exist. No trade on a line it cannot read.
//   - Ledger: it replays its own fills exactly (the rules' integer math,
//     fills at the next candle's open, 0.3% fee), so total holdings and the
//     cash it can spend are known, not guessed. A buy is only sent when the
//     cash covers it after the buys still waiting to fill.
//
// Node 22, standard library only, no imports, no network, no randomness, no
// clock: the same candles always give the same answers. All money math is
// BigInt; a float never touches a price.
//
//   cat candles.ndjson | node main.ts

const STEP_MS = 15 * 60_000;
const PBTC = 1_000_000_000_000n;
const FEE_NUM = 9970n;
const FEE_DEN = 10000n;
const FAST_N = 16; // 4 hours of 15-minute candles
const SLOW_N = 64; // 16 hours of 15-minute candles
const BUY_PCT = 20;
const SELL_PCT = 100;
const STOP_NUM = 95n; // sell when a close falls below 95% of the entry high
const STOP_DEN = 100n;
const COOLDOWN = 8; // steps after a sell before the same asset may be bought again
const HOLD = '{"action":"hold"}\n';

/** What the bot knows about one asset. */
interface AssetState {
  closes: bigint[]; // every close seen, oldest first
  prevFast: bigint | null;
  prevSlow: bigint | null;
  qty: bigint; // filled position, 0 when flat
  entryHigh: bigint; // highest close since the position opened, 0 when flat
  pending: { side: 'buy' | 'sell'; t: number; amount: bigint } | null;
  cooldownUntil: number; // step index before which it may not buy again
}

const assets = new Map<string, AssetState>();
let cash = PBTC; // BTC balance in pBTC; starts at 1 BTC

function stateOf(asset: string): AssetState {
  let s = assets.get(asset);
  if (s === undefined) {
    s = { closes: [], prevFast: null, prevSlow: null, qty: 0n, entryHigh: 0n, pending: null, cooldownUntil: -1 };
    assets.set(asset, s);
  }
  return s;
}

/** Total holdings: cash plus every position at its latest close, no fee. */
function totalHoldings(): bigint {
  let e = cash;
  for (const s of assets.values()) {
    if (s.qty > 0n) e += (s.qty * s.closes[s.closes.length - 1]) / PBTC;
  }
  return e;
}

/** Spend of the buys still waiting to fill, so a new buy never overdraws. */
function waitingBuys(): bigint {
  let w = 0n;
  for (const s of assets.values()) if (s.pending !== null && s.pending.side === 'buy') w += s.pending.amount;
  return w;
}

/** Average of the last n closes (BigInt division, floored like the rules). */
function sma(closes: bigint[], n: number): bigint {
  let sum = 0n;
  for (let i = closes.length - n; i < closes.length; i++) sum += closes[i];
  return sum / BigInt(n);
}

/**
 * Settle the order decided on this asset's previous line, if it filled at
 * this candle's open. A line exactly one step later means it filled; a later
 * line means the asset had no candle at the next step and it was rejected.
 */
function settle(s: AssetState, t: number, open: bigint): void {
  const p = s.pending;
  if (p === null) return;
  s.pending = null;
  if (t !== p.t + STEP_MS) return; // rejected: no candle at the next step
  if (p.side === 'buy') {
    const q = ((p.amount * FEE_NUM) / FEE_DEN) * PBTC / open;
    if (q === 0n) return; // rejected at the fill: nothing bought, cash untouched
    cash -= p.amount;
    s.qty += q;
    s.entryHigh = 0n; // set from the closes that follow
  } else {
    const gross = (p.amount * open) / PBTC;
    cash += (gross * FEE_NUM) / FEE_DEN;
    s.qty -= p.amount;
    s.entryHigh = 0n;
  }
}

/**
 * One decision for one candle line. Returns the answer line (with newline).
 * A line it cannot read is answered hold, so the bot stays in lockstep.
 */
function decide(line: string): string {
  let c: { asset?: unknown; t?: unknown; open?: unknown; close?: unknown };
  try {
    c = JSON.parse(line);
  } catch {
    return HOLD;
  }
  if (c === null || typeof c !== 'object') return HOLD;
  const { asset, t, open, close } = c;
  if (typeof asset !== 'string' || !Number.isSafeInteger(t) || typeof open !== 'string' || typeof close !== 'string') return HOLD;
  if (!/^[0-9]{1,20}$/.test(open) || !/^[0-9]{1,20}$/.test(close)) return HOLD;
  const o = BigInt(open);
  const k = BigInt(close);
  if (o <= 0n || k <= 0n) return HOLD;

  const s = stateOf(asset);
  settle(s, t as number, o);
  s.closes.push(k);
  if (s.qty > 0n && k > s.entryHigh) s.entryHigh = k;
  const stepIdx = s.closes.length - 1;

  if (s.closes.length <= SLOW_N) return HOLD; // warm-up: no averages yet
  const fast = sma(s.closes, FAST_N);
  const slow = sma(s.closes, SLOW_N);
  const prevFast = s.prevFast;
  const prevSlow = s.prevSlow;
  s.prevFast = fast;
  s.prevSlow = slow;
  if (prevFast === null || prevSlow === null) return HOLD;

  // Flat, no order waiting: buy 20% of total holdings on a golden cross
  // that is confirmed two ways -- the close is above the fast average, and
  // the slow average itself is rising, so the long trend is already up.
  // A cross against a falling long trend is a bounce, not a trend, and is
  // left alone.
  const crossUp = prevFast <= prevSlow && fast > slow;
  const confirmed = k > fast && slow > prevSlow;
  if (s.qty === 0n && s.pending === null && crossUp && confirmed
      && stepIdx >= s.cooldownUntil) {
    const spend = (totalHoldings() * BigInt(BUY_PCT)) / 100n;
    if (spend > 0n && spend <= cash - waitingBuys()) {
      s.pending = { side: 'buy', t: t as number, amount: spend };
      return `{"action":"buy","pct":${BUY_PCT}}\n`;
    }
    return HOLD;
  }

  // Holding, no order waiting: a death cross or a fall from the entry high
  // sells the whole position.
  if (s.qty > 0n && s.pending === null) {
    const deathCross = prevFast >= prevSlow && fast < slow;
    const stoppedOut = s.entryHigh > 0n && k * STOP_DEN < s.entryHigh * STOP_NUM;
    if (deathCross || stoppedOut) {
      s.pending = { side: 'sell', t: t as number, amount: s.qty };
      s.cooldownUntil = stepIdx + 1 + COOLDOWN;
      return `{"action":"sell","pct":${SELL_PCT}}\n`;
    }
  }
  return HOLD;
}

async function main(): Promise<void> {
  let rest = Buffer.alloc(0);
  for await (const chunk of process.stdin as AsyncIterable<Buffer>) {
    rest = rest.length === 0 ? chunk : Buffer.concat([rest, chunk]);
    for (let nl = rest.indexOf(0x0a); nl !== -1; nl = rest.indexOf(0x0a)) {
      const line = rest.subarray(0, nl).toString('utf8');
      rest = rest.subarray(nl + 1);
      if (!process.stdout.write(decide(line))) {
        await new Promise<void>((resolve) => process.stdout.once('drain', resolve));
      }
    }
  }
  if (rest.length > 0) {
    if (!process.stdout.write(decide(rest.toString('utf8')))) {
      await new Promise<void>((resolve) => process.stdout.once('drain', resolve));
    }
  }
}

main();
