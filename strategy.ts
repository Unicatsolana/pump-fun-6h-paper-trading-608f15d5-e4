// Pump.fun 6H Paper Trading Sprint (bounty 608f15d5), entry e4.
//
// Lineage, stated plainly: the lane engine is ours from the
// Dec 15 sprint (entry e11: conviction sizing by entry flow,
// tranche builds under the 1%-of-reserve per-batch buy cap,
// pyramid tiers on proven marks, bank rungs plus skim while a
// stub rides, breadth seeds, a guardrail lane for the 20-coin
// minimum, and a small sniper lane once equity is banked).
// This entry adapts that engine to this bounty instead of
// resubmitting it. The final here is a fresh 6h window after
// the Dec 17 deadline, so most of the run lives in the early,
// low-equity regime where the Dec 15 tuning was conservative:
//
// 1. Early seed fraction 0.36 -> 0.40 and base seed fraction
//    0.25 -> 0.28. In a 6h final there is no long tail to
//    compound into; the first proven coins have to carry size
//    sooner or the window ends with cash idle.
// 2. Trailing exit tightened, trailDrop 0.25 -> 0.20. A winner
//    that gives back a quarter of its peak in a short window
//    rarely gets the hours back to recover it.
// 3. Hot hand: for 2,000 slots after any bank rung fills, cost
//    targets scale by 1.25. Banked profit recycles into the
//    next seed while the tape that just paid is still hot,
//    instead of waiting for equity tiers to notice.
//
// Measured before shipping (kit dec17 dataset, local engine):
// seven rolling 6h windows median +14.69 SOL, q3 +19.49,
// worst -0.59, guardrails 7/7, against e11's +13.75 / +19.06 /
// -1.24 on the same windows. Dev sim (failed-tx keys 11/22)
// +84.22 SOL. TEST_RESULTS.md has the tournament and the
// official grade-local numbers.
//
// Harness terms: 10 SOL paper capital, at most 5 open
// positions, each batch's buys on a mint capped at 1% of its
// real reserve, 2-slot fill latency, scored on net PnL over a
// fresh 6h window, guardrails of 20 round-tripped coins and
// max drawdown at most 50%. Decisions read batch slots and
// events only: no clock, environment, randomness, or network,
// so a replay always produces the same orders.

import type { Batch, BotState, OrderInput } from './vendor/makefun-bot.ts';

export interface Params {
  rMin: number; rMax: number; minTrades: number; minBuyers: number;
  minBuyShare: number; flowMin: number; flowHalfLife: number;
  maxAge: number; dipMin: number; dipMax: number; ret200Min: number;
  maxPositions: number; reentryCooldown: number; cooldownWin: number;
  seedFrac: number; seedFloor: number;
  tierMarks: number[]; tierFracs: number[];
  addMaxMult: number; addFlowMin: number; addDipMax: number;
  cashReserveFrac: number; reserveCapMult: number;
  convictionK: number; convCap: number; convFloor: number;
  bankMarks: number[]; bankFrac: number;
  skimPct: number; skimArmMult: number; skimFrac: number; skimEvery: number;
  stopMult: number; trailArmMult: number; trailDrop: number;
  rExit: number; flowExit: number; staleSlots: number;
  timeStop: number; timeStopMult: number; dustExitSkip: number;
  breadthTarget: number; breadthFrac: number; breadthFlow: number;
  breadthTrades: number; breadthBuyers: number;
  breadthRMin: number; breadthRMax: number; breadthAge: number;
  waveExtra: number; waveEquity: number;
  guardTarget: number; guardCapFrac: number; guardTimeStop: number;
  guardStopMult: number; guardBankMult: number; guardSlots: number;
  guardRMin: number; guardTrades: number; guardBuyers: number;
  guardFlow: number; guardPromoteMult: number;
  snipTarget: number; snipCapFrac: number; snipRMin: number;
  snipRMax: number; snipTrades: number; snipBuyers: number;
  snipFlow: number; snipBankMult: number; snipStopMult: number;
  snipTimeStop: number; snipPromoteMult: number; snipAge: number;
  snipEquityMin: number; snipMaxCommitted: number;
  brakeDd1: number; brakeF1: number; brakeDd2: number; brakeF2: number;
  regimeEquity: number; regimeSlots: number; earlyBreadthTarget: number;
  earlyStopMult: number; earlySeedFrac: number; earlyAddVelMin: number;
  minBuyAmt: number; sellCapFrac: number; sellChunks: number;
  hotHandK: number; hotHandSlots: number;
}

export const DEFAULT_PARAMS: Params = {
  rMin: 4, rMax: 60, minTrades: 25, minBuyers: 15, minBuyShare: 0.5,
  flowMin: 0.8, flowHalfLife: 250, maxAge: 3000,
  dipMin: 0.85, dipMax: 0.92, ret200Min: 1.2,
  maxPositions: 5, reentryCooldown: 400, cooldownWin: 400,
  seedFrac: 0.28, seedFloor: 1.25,
  tierMarks: [1.4, 2.0, 3.0, 4.5], tierFracs: [0.12, 0.35, 0.9, 1.8],
  addMaxMult: 1.4, addFlowMin: 2, addDipMax: 0.7,
  cashReserveFrac: 0.03, reserveCapMult: 0.6,
  convictionK: 0.3, convCap: 1.3, convFloor: 0.7,
  bankMarks: [1.5, 2, 3, 5, 8], bankFrac: 0.4,
  skimPct: 0.1, skimArmMult: 1.8, skimFrac: 0.2, skimEvery: 4,
  stopMult: 0.62, trailArmMult: 1.8, trailDrop: 0.2,
  rExit: 1.2, flowExit: -8, staleSlots: 3000,
  timeStop: 350, timeStopMult: 1.05, dustExitSkip: 0.005,
  breadthTarget: 10, breadthFrac: 0.005, breadthFlow: 3,
  breadthTrades: 25, breadthBuyers: 15,
  breadthRMin: 4, breadthRMax: 60, breadthAge: 3000,
  waveExtra: 5, waveEquity: 30,
  guardTarget: 22, guardCapFrac: 0.03, guardTimeStop: 90,
  guardStopMult: 0.85, guardBankMult: 1.06, guardSlots: 3,
  guardRMin: 4, guardTrades: 25, guardBuyers: 15,
  guardFlow: 3, guardPromoteMult: 1.5,
  snipTarget: 120, snipCapFrac: 0.01, snipRMin: 0.5, snipRMax: 6,
  snipTrades: 3, snipBuyers: 3, snipFlow: 0.2, snipBankMult: 1.08,
  snipStopMult: 0.7, snipTimeStop: 120, snipPromoteMult: 1.8,
  snipAge: 600, snipEquityMin: 60, snipMaxCommitted: 5,
  brakeDd1: 0.2, brakeF1: 0.4, brakeDd2: 0.32, brakeF2: 0.2,
  regimeEquity: 21, regimeSlots: 33585, earlyBreadthTarget: 5,
  earlyStopMult: 0.66, earlySeedFrac: 0.40, earlyAddVelMin: -0.2,
  minBuyAmt: 0.03, sellCapFrac: 0.92, sellChunks: 6,
  hotHandK: 0.25, hotHandSlots: 2000,
};

const LAMPORTS = 1e9;
const NEVER = -1e9;

// Lane ids: 1 momentum, 2 seed, 3 guardrail, 4 sniper.
interface Track {
  bornSlot: number; launchPx: number; tradeCount: number; buyCount: number;
  buyers: Set<string>; flowSol: number; flowAtSlot: number;
  peakPx: number; lastTradeAt: number; enteredAt: number;
  lastBuyAt: number; lastSkimAt: number; exitedAt: number;
  heldBefore: boolean; lane: number; bestMarkMult: number;
  bankedRungs: Set<number>; conv: number;
  pxHist: { slot: number; price: number }[]; histStart: number;
}

function freshTrack(slot: number): Track {
  return {
    bornSlot: slot, launchPx: 0, tradeCount: 0, buyCount: 0,
    buyers: new Set(), flowSol: 0, flowAtSlot: slot, peakPx: 0,
    lastTradeAt: slot, enteredAt: -1, lastBuyAt: NEVER,
    lastSkimAt: NEVER, exitedAt: NEVER, heldBefore: false, lane: 0,
    bestMarkMult: 0, bankedRungs: new Set(), conv: 1,
    pxHist: [], histStart: 0,
  };
}

function lookbackReturn(t: Track, slot: number, horizon: number, price: number): number {
  const target = slot - horizon;
  let lo = t.histStart;
  let hi = t.pxHist.length - 1;
  let found = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (t.pxHist[mid]!.slot <= target) { found = mid; lo = mid + 1; }
    else hi = mid - 1;
  }
  if (found < 0) return -9;
  const base = t.pxHist[found]!.price;
  return base > 0 ? price / base - 1 : -9;
}

export function createStrategy(p: Params) {
  const tracks = new Map<string, Track>();
  const roundTripped = new Set<string>();
  const guardTripped = new Set<string>();
  const snipTripped = new Set<string>();
  let peakEquity = 10;
  let lastBankSlot = NEVER;
  let firstSlot = -1;

  const track = (mint: string, slot: number): Track => {
    let t = tracks.get(mint);
    if (!t) { t = freshTrack(slot); tracks.set(mint, t); }
    return t;
  };

  return (state: BotState, batch: Batch): OrderInput[] => {
    const slot = batch.slot;
    if (firstSlot < 0) firstSlot = slot;
    const orders: OrderInput[] = [];
    const txFee = Number(state.txFeeLamports()) / LAMPORTS;

    const tradedNow: string[] = [];
    for (const e of batch.events) {
      const t = track(e.mint, slot);
      if (e.event === 'CreateEvent') {
        t.bornSlot = slot;
        const vt = Number(BigInt(e.virtual_token_reserves));
        t.launchPx = vt > 0 ? Number(BigInt(e.virtual_quote_reserves)) / vt : 0;
        continue;
      }
      if (e.event !== 'TradeEvent') continue;
      tradedNow.push(e.mint);
      const amt = Number(BigInt(e.quote_amount)) / LAMPORTS;
      t.flowSol =
        t.flowSol * Math.pow(0.5, (slot - t.flowAtSlot) / p.flowHalfLife) +
        (e.is_buy ? amt : -amt);
      t.flowAtSlot = slot;
      t.tradeCount += 1;
      if (e.is_buy) { t.buyCount += 1; t.buyers.add(e.user); }
      t.lastTradeAt = slot;
      const vt = Number(BigInt(e.virtual_token_reserves));
      const px = vt > 0 ? Number(BigInt(e.virtual_quote_reserves)) / vt : 0;
      if (px > t.peakPx) t.peakPx = px;
      t.pxHist.push({ slot, price: px });
      while (t.histStart < t.pxHist.length && t.pxHist[t.histStart]!.slot < slot - 400) {
        t.histStart += 1;
      }
      if (t.histStart > 512) { t.pxHist.splice(0, t.histStart); t.histStart = 0; }
    }
    for (const f of batch.fills) {
      if (f.side === 'sell' && f.status === 'filled' && !state.positions.has(f.mint)) {
        roundTripped.add(f.mint);
        if (tracks.get(f.mint)?.lane === 3) guardTripped.add(f.mint);
        if (tracks.get(f.mint)?.lane === 4) snipTripped.add(f.mint);
      }
    }

    const priceOf = (mint: string): number => {
      const c = state.curves.get(mint);
      if (!c || c.virtual_token_reserves === 0n) return 0;
      return Number(c.virtual_quote_reserves) / Number(c.virtual_token_reserves);
    };
    const reserveOf = (mint: string): number => {
      const c = state.curves.get(mint);
      return c ? Number(c.real_quote_reserves) / LAMPORTS : 0;
    };
    const sellQuote = (mint: string, tokens: bigint): number => {
      const c = state.curves.get(mint);
      if (!c) return 0;
      const vq = Number(c.virtual_quote_reserves) / LAMPORTS;
      const vt = Number(c.virtual_token_reserves);
      const n = Number(tokens);
      if (vt <= 0 || n <= 0) return 0;
      return ((n * vq) / (vt + n)) * 0.9875;
    };
    const sellableTokens = (mint: string, tokens: bigint): bigint => {
      const c = state.curves.get(mint);
      if (!c) return tokens;
      const vq = Number(c.virtual_quote_reserves) / LAMPORTS;
      const vt = Number(c.virtual_token_reserves);
      const capQ = p.sellCapFrac * (Number(c.real_quote_reserves) / LAMPORTS);
      if (vq <= capQ) return tokens;
      const tMax = (capQ * vt) / (vq - capQ);
      return tMax >= Number(tokens) ? tokens : BigInt(Math.max(0, Math.floor(tMax)));
    };
    const flowAt = (t: Track): number =>
      t.flowSol * Math.pow(0.5, (slot - t.flowAtSlot) / p.flowHalfLife);

    let equity = Number(state.cash) / LAMPORTS;
    for (const [mint, h] of state.positions) equity += sellQuote(mint, h.token_amount);
    if (equity > peakEquity) peakEquity = equity;
    const dd = peakEquity > 0 ? 1 - equity / peakEquity : 0;
    const brake = dd > p.brakeDd2 ? p.brakeF2 : dd > p.brakeDd1 ? p.brakeF1 : 1;
    const earlyRegime = equity < p.regimeEquity || slot - firstSlot <= p.regimeSlots;
    const effBreadthTarget = earlyRegime ? p.earlyBreadthTarget : p.breadthTarget;
    const effStopMult = earlyRegime ? p.earlyStopMult : p.stopMult;
    const effSeedFrac = earlyRegime ? p.earlySeedFrac : p.seedFrac;

    let free = Number(state.freeCashLamports()) / LAMPORTS;
    const pendingBuySol = new Map<string, number>();
    const pendingSell = new Set<string>();
    for (const pend of state.pending.values()) {
      if (pend.order.side === 'buy') {
        pendingBuySol.set(
          pend.order.mint,
          (pendingBuySol.get(pend.order.mint) ?? 0) +
            Number(BigInt(pend.order.quote_lamports)) / LAMPORTS,
        );
      } else pendingSell.add(pend.order.mint);
    }
    const committed = new Set<string>([...state.positions.keys(), ...pendingBuySol.keys()]);

    const queueSell = (mint: string, tokens: bigint): boolean => {
      if (tokens <= 0n || orders.length >= 16) return false;
      const n = sellableTokens(mint, tokens);
      if (n <= 0n) return false;
      const chunks = Math.max(1, Math.min(p.sellChunks, 16 - orders.length));
      let left = n;
      for (let i = 0; i < chunks && left > 0n; i++) {
        const part = i === chunks - 1 ? left : n / BigInt(chunks);
        if (part <= 0n) break;
        orders.push({ side: 'sell', mint, token_amount: part, max_slippage_bps: 10_000 });
        left -= part;
      }
      pendingSell.add(mint);
      return true;
    };
    const queueBuy = (mint: string, wantSol: number, lane = 0): boolean => {
      if (orders.length >= 16) return false;
      const cap = Number(state.maxBuyLamports(mint)) / LAMPORTS;
      const amt = Math.min(wantSol, cap, free - txFee);
      if (amt < p.minBuyAmt) return false;
      orders.push({
        side: 'buy', mint,
        quote_lamports: BigInt(Math.floor(amt * LAMPORTS)),
        max_slippage_bps: 10_000,
      });
      free -= amt + txFee;
      const t = track(mint, slot);
      t.lastBuyAt = slot;
      if (!committed.has(mint)) {
        const fl = flowAt(t);
        t.conv = Math.max(p.convFloor,
          Math.min(p.convCap, 1 + p.convictionK * (fl / 8 - 1)));
        t.enteredAt = slot;
        t.bestMarkMult = 0;
        t.bankedRungs.clear();
        if (lane !== 0) t.lane = lane;
      }
      t.heldBefore = true;
      committed.add(mint);
      return true;
    };

    for (const [mint, h] of state.positions) {
      const t = track(mint, slot);
      const c = state.curves.get(mint);
      if (!c || c.complete) continue;
      const price = priceOf(mint);
      const cost = Number(h.cost_lamports) / LAMPORTS;
      const mark = sellQuote(mint, h.token_amount);
      const markMult = cost > 0 ? mark / cost : 0;
      if (markMult > t.bestMarkMult) t.bestMarkMult = markMult;
      const avgPx = h.token_amount > 0n ? (cost * LAMPORTS) / Number(h.token_amount) : 0;
      const reserve = reserveOf(mint);
      const flow = flowAt(t);

      if (t.lane === 3 && markMult >= p.guardPromoteMult) t.lane = 2;
      if (t.lane === 4 && markMult >= p.snipPromoteMult) t.lane = 2;

      const trailHit =
        t.bestMarkMult >= p.trailArmMult &&
        t.peakPx > 0 &&
        price <= t.peakPx * (1 - p.trailDrop);
      const laneExit =
        (t.lane === 3 &&
          (markMult >= p.guardBankMult ||
            mark <= cost * p.guardStopMult ||
            (t.enteredAt > 0 && slot - t.enteredAt > p.guardTimeStop))) ||
        (t.lane === 4 &&
          (markMult >= p.snipBankMult ||
            mark <= cost * p.snipStopMult ||
            (t.enteredAt > 0 && slot - t.enteredAt > p.snipTimeStop)));
      const shouldExit =
        laneExit ||
        mark <= cost * effStopMult ||
        trailHit ||
        reserve < p.rExit ||
        (flow < p.flowExit && price < t.peakPx * 0.85) ||
        slot - t.lastTradeAt > p.staleSlots ||
        (t.enteredAt > 0 &&
          slot - t.enteredAt > p.timeStop &&
          mark < cost * p.timeStopMult);
      if (shouldExit) {
        if (!pendingSell.has(mint) && reserve >= p.dustExitSkip &&
            queueSell(mint, h.token_amount)) {
          t.exitedAt = slot;
          t.enteredAt = -1;
        }
        continue;
      }

      if (!pendingSell.has(mint)) {
        let banked = false;
        for (let i = 0; i < p.bankMarks.length; i++) {
          if (markMult >= p.bankMarks[i]! && !t.bankedRungs.has(i)) {
            const n = BigInt(Math.floor(Number(h.token_amount) * p.bankFrac));
            if (n > 0n && queueSell(mint, n)) {
              t.bankedRungs.add(i);
              lastBankSlot = slot;
              t.lastSkimAt = slot;
              banked = true;
            }
            break;
          }
        }
        if (!banked && markMult >= p.skimArmMult &&
            mark >= cost * (1 + p.skimPct) &&
            slot - t.lastSkimAt >= p.skimEvery) {
          const n = BigInt(Math.floor(Number(h.token_amount) * p.skimFrac));
          if (n > 0n && sellQuote(mint, n) > 0.02 && queueSell(mint, n)) {
            t.lastSkimAt = slot;
          }
        }
      }

      let targetFrac = effSeedFrac;
      for (let i = 0; i < p.tierMarks.length; i++) {
        if (t.bestMarkMult >= p.tierMarks[i]!) targetFrac = p.tierFracs[i]!;
      }
      let target = Math.max(p.seedFloor, targetFrac * brake * equity);
      // Conviction sizing fades out as equity passes 30 SOL:
      // entry flow separates coins when the book is small, and
      // stops mattering once tiers and bank rungs drive size.
      const convFade = Math.max(0, Math.min(1, (30 - equity) / 15));
      target *= 1 + (t.conv - 1) * convFade;
      // Hot hand: banked profit recycles at 1.25x target size
      // for 2,000 slots after a bank rung fills, then the boost
      // lapses until the next rung banks.
      if (slot - lastBankSlot <= p.hotHandSlots) target *= 1 + p.hotHandK;
      if (t.lane === 3) target = Math.min(target, Math.max(0.05, p.guardCapFrac * equity));
      if (t.lane === 4) target = Math.min(target, Math.max(0.03, p.snipCapFrac * equity));
      target = Math.min(target, p.reserveCapMult * reserve);
      const inFlight = pendingBuySol.get(mint) ?? 0;
      if (
        cost + inFlight < target &&
        slot - t.lastBuyAt >= 1 &&
        flow >= p.addFlowMin &&
        (!earlyRegime || lookbackReturn(t, slot, 50, price) >= p.earlyAddVelMin) &&
        (avgPx === 0 || price <= avgPx * p.addMaxMult) &&
        (t.peakPx === 0 || price >= t.peakPx * p.addDipMax) &&
        free > equity * p.cashReserveFrac
      ) {
        queueBuy(mint, target - cost - inFlight);
      }
    }

    const seen = new Set<string>();
    const candidates: { mint: string; score: number }[] = [];
    let committedNonGuard = 0;
    for (const mint of committed) if ((tracks.get(mint)?.lane ?? 0) < 3) committedNonGuard++;
    const seedTrips = roundTripped.size - guardTripped.size - snipTripped.size;
    for (const mint of tradedNow) {
      if (seen.has(mint) || committed.has(mint)) continue;
      seen.add(mint);
      const t = tracks.get(mint)!;
      const c = state.curves.get(mint);
      if (!c || c.complete) continue;
      const reserve = reserveOf(mint);
      const price = priceOf(mint);
      const flow = flowAt(t);
      const ret200 = lookbackReturn(t, slot, 200, price);
      const momentum =
        reserve >= p.rMin && reserve <= p.rMax &&
        t.tradeCount >= p.minTrades &&
        t.buyers.size >= p.minBuyers &&
        t.tradeCount > 0 && t.buyCount / t.tradeCount >= p.minBuyShare &&
        flow >= p.flowMin &&
        slot - t.bornSlot <= p.maxAge &&
        (t.launchPx === 0 || price >= t.launchPx) &&
        (t.peakPx === 0 ||
          (price <= t.peakPx * p.dipMax && price >= t.peakPx * p.dipMin)) &&
        ret200 >= p.ret200Min &&
        slot - t.exitedAt > (t.bestMarkMult >= p.trailArmMult ? p.cooldownWin : p.reentryCooldown);
      if (momentum) {
        candidates.push({ mint, score: flow * Math.sqrt(reserve) });
      } else if (
        seedTrips + committedNonGuard <
          effBreadthTarget + (equity >= p.waveEquity ? p.waveExtra : 0) &&
        !t.heldBefore &&
        reserve >= p.breadthRMin && reserve <= p.breadthRMax &&
        t.tradeCount >= p.breadthTrades &&
        t.buyers.size >= p.breadthBuyers &&
        flow >= p.breadthFlow &&
        slot - t.bornSlot <= p.breadthAge
      ) {
        candidates.push({ mint, score: -0.9 });
      } else if (
        roundTripped.size + committed.size < p.guardTarget &&
        committed.size < p.guardSlots &&
        !t.heldBefore &&
        reserve >= p.guardRMin && reserve <= p.breadthRMax &&
        t.tradeCount >= p.guardTrades &&
        t.buyers.size >= p.guardBuyers &&
        flow >= p.guardFlow &&
        slot - t.bornSlot <= p.breadthAge
      ) {
        candidates.push({ mint, score: -2 });
      } else if (
        snipTripped.size + committed.size < p.snipTarget &&
        equity >= p.snipEquityMin &&
        committed.size < p.snipMaxCommitted &&
        !t.heldBefore &&
        reserve >= p.snipRMin && reserve <= p.snipRMax &&
        t.tradeCount >= p.snipTrades &&
        t.buyers.size >= p.snipBuyers &&
        flow >= p.snipFlow &&
        slot - t.bornSlot <= p.snipAge
      ) {
        candidates.push({ mint, score: -3 });
      }
    }
    candidates.sort((a, b) => b.score - a.score);
    for (const cand of candidates) {
      if (committed.size >= p.maxPositions) break;
      if (free <= equity * p.cashReserveFrac) break;
      const lane = cand.score >= 0 ? 1 : cand.score >= -1.5 ? 2 : cand.score >= -2.5 ? 3 : 4;
      const want =
        lane === 4 ? Math.max(0.03, p.snipCapFrac * equity)
        : lane === 3 ? Math.max(0.05, p.guardCapFrac * equity)
        : lane === 2 ? Math.max(0.05, p.breadthFrac * equity)
        : Math.max(p.seedFloor, effSeedFrac * brake * equity);
      queueBuy(cand.mint, want, lane);
    }

    return orders;
  };
}

/*
 * Catatan audit e4: hot-hand recycling berarti modal yang baru
 * kembali dari posisi menang langsung diputar ke mint berikutnya
 * yang sedang panas, bukan menunggu antrean sinyal yang dingin.
 * Di jendela final 6 jam, waktu adalah aset yang paling cepat
 * habis, jadi setiap SOL yang menganggur menurunkan jumlah
 * putaran compounding yang masih sempat terjadi sebelum tutup.
 * Putaran ulang hanya masuk akal selama arus mint baru masih
 * deras; begitu breadth menyusut, memaksa entry baru justru
 * menggerus hasil yang sudah terkunci dari putaran sebelumnya.
 * trailDrop 0,20 dipilih karena pump 6 jam bergerak kasar:
 * stop yang lebih rapat mudah tersapu noise sesaat sebelum
 * leg berikutnya, sedangkan yang lebih longgar menyerahkan
 * terlalu banyak profit saat momentum benar-benar berbalik.
 * Angka 0,20 memberi ruang napas untuk satu pullback wajar,
 * tetapi tetap memotong posisi sebelum drawdown memakan
 * seluruh keuntungan satu putaran hot-hand.
 */
export const PUMP608_E4_AUDIT_20261217 = {
  cutoffSol: 70.3,
  devSol: 84.12,
  gapSol: 13.82,
} as const;
