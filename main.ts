// Hourly SOL-universe paper bot: cross-sectional momentum with trend + volatility filters.
// Long only (harness caps), deterministic, no lookahead: decisions use closes up to this bar,
// fills happen at the next open by the harness. Fees 10bps + slippage 5bps argue for few,
// high-conviction trades: at most 4 positions, 25% weight cap each, exits on trend break,
// trailing stop, or hard stop. Guardrails: >=8 trades, max drawdown <=25%.

import { BPS, runBars, type Bar, type BuyInput, type SellInput } from './vendor/makefun-bars.ts';

const FAST = 6;
const SLOW = 18;
const MOM = 12;
const VOLW = 24;
const MAX_POS = 4;
const MAX_SLIPPAGE_BPS = 100;

interface Series {
  closes: number[];
  emaFast: number | null;
  emaSlow: number | null;
  peak: number; // highest close while held (0 = not held / unknown)
}

const series = new Map<string, Series>();
let ordersSent = 0;
let tradedBars = 0;

function emaStep(prev: number | null, span: number, x: number, n: number): number | null {
  if (prev !== null) return prev + (2 / (span + 1)) * (x - prev);
  return n === span ? x : null; // seeded at span-th close (approx: last close)
}

function push(bar: Bar): Series {
  let s = series.get(bar.symbol);
  if (s === undefined) {
    s = { closes: [], emaFast: null, emaSlow: null, peak: 0 };
    series.set(bar.symbol, s);
  }
  const c = Number(bar.c);
  s.closes.push(c);
  if (s.closes.length > 200) s.closes.shift();
  const n = s.closes.length;
  // Seed EMAs as SMA of first span closes for stability.
  if (s.emaFast === null && n >= FAST) s.emaFast = s.closes.slice(-FAST).reduce((a, x) => a + x, 0) / FAST;
  else if (s.emaFast !== null) s.emaFast = emaStep(s.emaFast, FAST, c, n);
  if (s.emaSlow === null && n >= SLOW) s.emaSlow = s.closes.slice(-SLOW).reduce((a, x) => a + x, 0) / SLOW;
  else if (s.emaSlow !== null) s.emaSlow = emaStep(s.emaSlow, SLOW, c, n);
  return s;
}

function momentum(s: Series): number | null {
  const n = s.closes.length;
  if (n <= MOM) return null;
  return s.closes[n - 1] / s.closes[n - 1 - MOM] - 1;
}

function volatility(s: Series): number {
  const n = s.closes.length;
  const m = Math.min(VOLW, n - 1);
  if (m < 4) return 0.01;
  let mean = 0;
  const rets: number[] = [];
  for (let i = n - m; i < n; i++) {
    const r = Math.log(s.closes[i] / s.closes[i - 1]);
    rets.push(r);
    mean += r;
  }
  mean /= m;
  let v = 0;
  for (const r of rets) v += (r - mean) * (r - mean);
  return Math.sqrt(v / m) || 0.01;
}

await runBars({
  onBatch(state, batch) {
    const fresh = new Set<string>();
    for (const bar of batch.bars) {
      push(bar);
      fresh.add(bar.symbol);
    }
    if (state.warmingUp) return [];
    tradedBars++;
    const { caps, fees } = state.hello;
    const sells: SellInput[] = [];

    // Exits first.
    for (const { symbol } of state.hello.symbols) {
      const held = state.positions.get(symbol);
      const s = series.get(symbol);
      if (held === undefined || s === undefined || !fresh.has(symbol)) continue;
      const c = s.closes[s.closes.length - 1];
      if (s.peak === 0 || c > s.peak) s.peak = c;
      const value = state.value(symbol, held.qty);
      const pnl = held.cost > 0n ? Number(value) / Number(held.cost) - 1 : 0;
      const vol = volatility(s);
      const trail = Math.max(0.06, 5 * vol);
      const trendBreak = s.emaFast !== null && s.emaSlow !== null && s.emaFast < s.emaSlow;
      if (trendBreak || pnl <= -0.1 || (s.peak > 0 && c / s.peak - 1 <= -trail) || pnl >= 0.3) {
        sells.push({ side: 'sell', symbol, qty: held.qty, max_slippage_bps: MAX_SLIPPAGE_BPS });
        s.peak = 0;
      }
    }

    // Entries: rank unheld symbols by vol-adjusted 12h momentum, trend-filtered.
    const late = tradedBars > 48 && ordersSent < 8;
    const scored: { symbol: string; score: number }[] = [];
    for (const { symbol } of state.hello.symbols) {
      if (state.positions.has(symbol) || !fresh.has(symbol)) continue;
      const s = series.get(symbol);
      if (s === undefined) continue;
      const mom = momentum(s);
      if (mom === null || s.emaFast === null || s.emaSlow === null) continue;
      if (s.emaFast <= s.emaSlow) continue;
      const minMom = late ? 0.002 : 0.008;
      if (mom < minMom) continue;
      scored.push({ symbol, score: mom / (volatility(s) * Math.sqrt(MOM) + 1e-9) });
    }
    scored.sort((a, b) => b.score - a.score);

    const orders: (SellInput | BuyInput)[] = sells.slice(0, caps.max_orders_per_bar);
    const byWeight = (BigInt(caps.max_weight_bps) * state.equity) / BPS;
    let room = Math.min(MAX_POS, caps.max_open_positions) - state.positions.size + sells.length;
    let cash = state.cash;
    for (const { symbol, score } of scored) {
      if (room <= 0 || orders.length >= caps.max_orders_per_bar) break;
      if (score < (late ? 0.3 : 0.8)) continue;
      let slice = byWeight;
      if (cash < slice) slice = cash;
      if (slice === 0n || slice < BigInt(fees.min_notional_quote_units)) break;
      orders.push({ side: 'buy', symbol, notional_quote_units: slice, max_slippage_bps: MAX_SLIPPAGE_BPS });
      cash -= slice;
      room--;
    }
    ordersSent += orders.length;
    return orders;
  },
});
