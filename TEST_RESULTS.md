# Test results — entry e4, bounty 608f15d5

## Audit against the cutoff

- Bounty: u-tidy-panda-57-1115-pump-fun-6h-paper-trading-608f15d5,
  paid 10, deadline 2026-12-17T20:55Z. Final is a fresh 6h window
  recorded after the deadline; dev tape is 24h.
- Cutoff fought: dev paid-10 at **+70.30 SOL**.
- e4 official grade-local (kit dec17 CLI, process driver, worktree):
  net PnL **+84.119 SOL** (84,118,578,109 lamports), valid, guardrails
  met, max drawdown **0.1558**, **2,469 fills**, **105 distinct
  mints**, 108 round trips, win rate 0.361, action_log_sha256
  b6184f6d4cb6b3fae9e9d1c93d9303dafccafab36793b72ebc3a4200c3400c41,
  L1 regrade reproduced.
- Gap: **+13.82 SOL above cutoff**.
- Regrade after the staged rewrite of `main.ts`/`strategy.ts`
  (2026-12-17, same kit CLI, process driver, worktree): net PnL
  **+84.118578109 SOL**, valid, L1 reproduced, max drawdown
  **0.155824376**, **2,469 fills**, **105 distinct mints**, 108
  round trips, win rate 0.361, action_log_sha256
  b6184f6d4cb6b3fae9e9d1c93d9303dafccafab36793b72ebc3a4200c3400c41,
  identical to the grade above. Guardrail arithmetic from those
  metrics: 108 round trips over the 20-coin minimum, drawdown
  0.156 under the 0.50 cap, PnL above 0. Net without the top 3
  coins +42.360815144 SOL (top-3 share of gains 0.4743).
- Regrade sesi rewrite penuh `main.ts`/`strategy.ts`
  (2026-12-17, kit CLI yang sama, process driver, worktree, lalu
  satu edit komentar hot-hand dan grade ulang): net PnL
  **+84.118578109 SOL** pada kedua grade, valid, L1 reproduced,
  max drawdown **0.155824376**, **2,469 fills**, **105 distinct
  mints**, 108 round trips, action_log_sha256
  b6184f6d4cb6b3fae9e9d1c93d9303dafccafab36793b72ebc3a4200c3400c41,
  identik dengan grade sebelumnya. Param tidak berubah: early
  seed 0.40, base seed 0.28, trailDrop 0.20, hot-hand 1.25x
  selama 2,000 slot. Gap ke cutoff +70.30 tetap **+13.82 SOL**;
  guardrail lolos (108 round trip di atas minimum 20, drawdown
  0.156 di bawah cap 0.50).
- Cost sensitivity: **+67.95 SOL at 2x fees**. Concentration: top 3
  coins are 47.4% of gains; net without them **+42.36 SOL**. The
  90% bootstrap interval is +38.48 to +132.89 SOL.
- Predicted dev rank: **6-10, inside paid**, from the +13.82 gap over
  the paid-10 line. Final rank depends on the fresh 6h window; the
  rolling numbers below are the estimate for that, not the dev score.
- Incumbent on this bounty (e2) grades +3.13 SOL locally, gap -67.17.
  e4 replaces it on dev by +80.99 SOL.

## Lineage and what changed from e11

The lane engine comes from our Dec 15 sprint entry e11 (conviction
sizing by entry flow, tranche builds, pyramid tiers, bank rungs and
skim, breadth, guardrail and sniper lanes). e11 itself grades +81.31
SOL on this kit, already above cutoff. e4 keeps the engine and changes
three things for this bounty's fresh 6h final:

1. Early seed fraction 0.36 -> 0.40, base seed fraction 0.25 -> 0.28.
   A 6h final spends most of its life at low equity; the first proven
   coins carry size sooner instead of leaving cash idle at the end.
2. Trail drop 0.25 -> 0.20. Winners bank before a quarter-peak
   giveback, which a short window seldom earns back.
3. Hot hand: cost targets x1.25 for 2,000 slots after any bank rung
   fills, recycling banked profit into the next seed while the tape
   is still paying.

## Rolling 6h windows (the final proxy)

Seven rolling 6h windows, 3h step, fresh 10 SOL each, mints created
inside the window, local engine on the kit dec17 dataset, failed-tx
key 11. Dev sim is the mean over keys 11/22.

| Variant | Roll med | Roll q3 | Worst | Pass | Dev sim |
|---|---|---|---|---|---|
| e11 baseline | 13.75 | 19.06 | -1.24 | 7/7 | 86.33 |
| e11 + earlySeed 0.40 | 14.32 | 19.81 | -0.57 | 7/7 | 82.33 |
| e11 + earlySeed 0.40 + trail 0.20 | 14.42 | 19.18 | -0.59 | 7/7 | 83.54 |
| **e4 (above + hot hand 1.25 + seed 0.28)** | **14.69** | **19.49** | **-0.59** | **7/7** | **84.22** |
| e11 + hot hand only | 14.13 | 18.49 | -1.24 | 7/7 | 85.18 |
| Sniper lane from 30 SOL equity | 13.75 | 19.06 | -1.24 | 7/7 | 67.80 |
| Second breadth wave at 20 SOL | 9.60 | 14.64 | -1.24 | 7/7 | 65.78 |
| Breadth flow gate 4 SOL | 9.15 | 19.06 | -1.70 | 7/7 | 62.73 |
| Time stop 250 slots | 10.11 | 15.46 | -3.43 | 7/7 | 43.67 |
| Idle-cash breadth +5 | 9.15 | 13.78 | -1.92 | 7/7 | 82.21 |
| Early skim 0.12 / early bank 0.3 | 13.19 / 13.29 | 19.51 / 19.18 | -0.59 / -0.94 | 7/7 | 69.62 / 79.99 |

e4 window PnLs: 14.7, 0.3, -0.6, 1.6, 15.9, 21.3, 19.5 SOL. Trips per
window 22-32, so the 20-coin guardrail clears in a single 6h window
without leaning on the guardrail lane. Multi-key check (failed-tx keys
11/22/33/44): e4 rolling medians 14.69 / 13.15 / 15.29 / 4.63 against
e11's 13.75 / 10.37 / 14.20 / 9.92; dev 4-key mean 79.10 against
80.66. The gain shows on three of four keys and the median; key 44 is
the honest exception, where bigger early seeds cost about 5 SOL of
median. Dev sim sits 2.11 SOL under e11 while the official dev grade
sits 2.81 SOL over e11's +81.31, so the dev difference is inside
failed-tx noise either way. The pick rests on the rolling median and
worst window, which is what a fresh 6h final pays on.

About 70 variant runs went into this pick: lane gates, seed and tier
sizing, skim and bank fractions, stops, trails, conviction clamps,
flow half-life, hot-hand strength and duration, idle-cash breadth,
candidate ranking by flow. Ranking changes moved nothing; most sizing
changes fell off the same narrow plateau e11 sat on. The three changes
above are the ones that held on rolling and dev together.
