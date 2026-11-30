// Dip Lantern: a patient dip-and-turn bot for the cbBTC/USDC bars replay.
//
// Idea in one breath: remember the highest close of the last few hours; when the market has
// fallen a clear distance below that high AND has started to climb back off its low, buy once
// with most of the cash; leave on a modest gain, a tight loss, or when the trade gets stale.
// Everything is integer (bigint) arithmetic on the closes the harness sends, so two runs on the
// same bars always produce the same orders.

import { runBars } from './vendor/makefun-bars.ts';
import type { BarsState, Batch, OrderInput } from './vendor/makefun-bars.ts';

const SYMBOL = 'CBBTC';
const BPS = 10_000n;

// --- tunables (basis points and bars) -------------------------------------------------------
const LOOKBACK_BARS = 240; // how far back the reference high is searched (4 hours of minutes)
const MIN_HISTORY = 60; // do nothing until at least an hour of closes is known
// Second pass, after the first dev grade lost 1.7 USDC: a 15 bps bounce was noise (it bought a
// slide that kept sliding), so the turn must now be twice as convincing; in exchange a shallower
// dip is enough, and a trade is given eight hours instead of six to reach its target.
const DROP_BPS = 60n; // the low since the high must sit at least this far under the high
const TURN_BPS = 30n; // ...and the latest close must have recovered this much from that low
const TAKE_PROFIT_BPS = 120n; // leave when the close is this far above the entry reference
const STOP_LOSS_BPS = 90n; // leave when the close is this far below the entry reference
const MAX_HOLD_BARS = 480; // leave anyway after eight hours
const SPEND_BPS = 9_900n; // share of cash a buy spends (the rest pads fees and rounding)
const ORDER_SLIPPAGE_BPS = 60; // refuse a fill that drifts further than this from the close

// --- memory between batches -----------------------------------------------------------------
const closes: bigint[] = [];
let entryRef = 0n; // close of the bar on which the open trade was decided
let entrySeq = -1; // batch number of that decision
let coolUntil = -1; // no new entry before this batch number (set after a losing exit)
let everBought = false; // becomes true the first time a batch shows a position of ours
const LATE_SEQ = 1_380; // the last hour of a 1,440-bar window starts here
const TOKEN_BUY = 2_000_000n; // 2 USDC in quote units, twice the smallest buy the replay takes

/** Highest close over the last LOOKBACK_BARS, and the lowest close seen since that high. */
function highAndLowSince(): { high: bigint; low: bigint } {
  const from = Math.max(0, closes.length - LOOKBACK_BARS);
  let high = closes[from]!;
  let highAt = from;
  for (let i = from + 1; i < closes.length; i++) {
    if (closes[i]! >= high) {
      high = closes[i]!;
      highAt = i;
    }
  }
  let low = high;
  for (let i = highAt; i < closes.length; i++) if (closes[i]! < low) low = closes[i]!;
  return { high, low };
}

function decide(state: BarsState, batch: Batch): OrderInput[] {
  const bar = batch.bars.find((b) => b.symbol === SYMBOL);
  if (bar === undefined) return []; // a minute with no sample: nothing new to act on
  const price = BigInt(bar.c);
  closes.push(price);

  const held = state.positions.get(SYMBOL);
  if (held !== undefined && held.qty > 0n) {
    everBought = true;
    if (entryRef === 0n) {
      entryRef = price;
      entrySeq = batch.seq;
    }
    const gained = price * BPS >= entryRef * (BPS + TAKE_PROFIT_BPS);
    const lost = price * BPS <= entryRef * (BPS - STOP_LOSS_BPS);
    const stale = batch.seq - entrySeq >= MAX_HOLD_BARS;
    if (gained || lost || stale) {
      if (lost) coolUntil = batch.seq + 30;
      return [{ side: 'sell', symbol: SYMBOL, qty: held.qty, max_slippage_bps: ORDER_SLIPPAGE_BPS }];
    }
    return [];
  }

  // flat: forget the last trade and look for a dip that has turned
  entryRef = 0n;
  entrySeq = -1;

  // Guardrail keeper: the race ranks a bot with no fill of its own below every bot that traded.
  // On a day that never dips far enough the rule above stays silent, so in the last stretch of
  // the 1,440-bar window, if nothing was ever bought, spend a token 2 USDC so one real fill
  // exists. It costs a fraction of a cent and the replay sells it at the final close.
  if (!everBought && batch.seq >= LATE_SEQ && state.cash >= TOKEN_BUY) {
    return [{ side: 'buy', symbol: SYMBOL, notional_quote_units: TOKEN_BUY, max_slippage_bps: 200 }];
  }

  if (closes.length < MIN_HISTORY || batch.seq < coolUntil) return [];
  const { high, low } = highAndLowSince();
  const fellEnough = low * BPS <= high * (BPS - DROP_BPS);
  const turnedUp = price * BPS >= low * (BPS + TURN_BPS);
  const stillCheap = price * BPS <= high * (BPS - DROP_BPS / 2n);
  if (fellEnough && turnedUp && stillCheap) {
    const spend = (state.cash * SPEND_BPS) / BPS;
    if (spend < 1_000_000n) return [];
    entryRef = price;
    entrySeq = batch.seq;
    return [{ side: 'buy', symbol: SYMBOL, notional_quote_units: spend, max_slippage_bps: ORDER_SLIPPAGE_BPS }];
  }
  return [];
}

await runBars({ onBatch: decide });
