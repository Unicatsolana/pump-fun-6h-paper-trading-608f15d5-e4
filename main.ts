// Pump.fun 6H Paper Trading Sprint (bounty 608f15d5), entry e4.
// Wiring only: all trading decisions live in strategy.ts, handed
// to the kit SDK shim in vendor/makefun-bot.ts. The lane engine
// comes from our Dec 15 sprint entry e11, adapted for this
// bounty's fresh 6h final: bigger early seeds, a tighter trail,
// and a hot-hand size boost after bank rungs. See strategy.ts
// and TEST_RESULTS.md. No clock, environment, randomness, or
// network reads anywhere, so the same batch sequence always
// produces the same orders.

import { runBot } from './vendor/makefun-bot.ts';
import { createStrategy, DEFAULT_PARAMS } from './strategy.ts';

// One strategy instance for the whole replay: its per-mint
// tracks and lane state carry across batches, so it is built
// once here and handed to the shim as the batch handler.
const onBatch = createStrategy(DEFAULT_PARAMS);

await runBot({ onBatch });
