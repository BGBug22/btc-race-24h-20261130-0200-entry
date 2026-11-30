# Dip Lantern

[![make.fun · btc-race-24h-20261130-0200](https://make.fun/badge/btc-race-24h-20261130-0200.svg)](https://make.fun/bounty/btc-race-24h-20261130-0200?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261130-0200)
[![rank](https://make.fun/badge/btc-race-24h-20261130-0200/BGBug22/btc-race-24h-20261130-0200-entry/rank.svg)](https://make.fun/bounty/btc-race-24h-20261130-0200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261130-0200)
[![reward](https://make.fun/badge/btc-race-24h-20261130-0200/BGBug22/btc-race-24h-20261130-0200-entry/reward.svg)](https://make.fun/bounty/btc-race-24h-20261130-0200?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261130-0200)

A small, deterministic cbBTC/USDC bot for the make.fun bounty
[Race a BTC trading bot live for 24 hours](https://make.fun/c/btc-race-24h-20261130-0200).

## What it does

The harness sends one `hello`, then one `batch` per minute with the bar that just closed.
For every batch the bot answers with its `orders` (usually none):

1. It keeps every close it has seen and finds the highest close of the last 240 bars.
2. **Buy** when the lowest close since that high is at least 0.60% under it, the latest close
   has bounced at least 0.30% off that low, and the price is still 0.30% or more under the high.
   The buy spends 99% of cash, once; there is never more than one position.
3. **Sell** the whole position when the close is 1.20% above the entry close (target), 0.90%
   below it (stop, followed by a 30-bar pause), or after 480 bars (stale).
4. If the last hour of the window arrives and nothing was ever bought, it buys 2 USDC once so the
   run has a real fill of its own.

All maths is `bigint` on the integer prices in the bars. The bot reads no clock, no network, no
environment and no file; two runs on the same bars give the same orders.

## Dev window result

Graded with the kit's `grade-local` on the published 1,440-bar dev window: net PnL +24.30 USDC,
4 fills (two round trips), maximum drawdown 1.14%, no rejected order, two executions identical.
One day of data is a small sample, so this says the bot is sound, not that it will win.

## Layout

- `main.ts`: the strategy (Node 22, run as `node main.ts`).
- `vendor/makefun-bars.ts`: the kit's protocol shim, copied byte for byte.
- `.makefun/owner.json`: the claim file.

## License

MIT, see `LICENSE`.
