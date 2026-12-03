// Token Radar: values and descriptive peer cohorts from one sealed snapshot.
import routes from './routes.json' with { type: 'json' };
type Route = { name: string; url: string; check: string; chain?: string; review?: string };
/** The snapshot's protocol entry: exactly the ten fields the sealed input carries. */
export interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

/** The whole snapshot document. */
export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

/** The fitted value curve and the validation numbers the dashboard shows. */
export interface CurveFit {
  intercept: number;
  slope: number;
  r2: number;
  resid_sd: number;
  n_comps: number;
  loo_median_factor: number;
  curve_loo_factor: number;
  holdout: ReturnType<typeof datedHoldout>;
  median_ratio: number;
  median_ratio_loo_factor: number;
  growth_r2: number;
  age_r2: number;
  category_loo_factor: number;
  odds_brier: number;
  odds_base_brier: number;
  overall_launch_rate: number;
}

/** The model's version label: the dashboard names it and the rules quote it. */
export const MODEL_VERSION = 'radar-2.1';

/** The small stated prior on 7-day growth: the data finds no effect, so the weight stays small. */
export const GROWTH_WEIGHT = 0.25;
export const GROWTH_FLOOR = -60;
export const GROWTH_CAP = 120;

/** The small stated prior on age-without-token: 0.70 for a new protocol, 1.00 for a long-running one. */
export const MATURITY_FLOOR = 0.7;
export const MATURITY_RANGE = 0.3;
export const MATURITY_HALF_LIFE_DAYS = 730;
export const UNKNOWN_AGE_DAYS = 365;


/** One farm step: the action, what it costs, and how long it takes. */
export interface FarmStep {
  text: string;
  cost: string;
  time: string;
}

/** A protocol's farm economics: the plan farms on its cheapest listed chain. */
export interface FarmPlan {
  minutes: number;
  carry_usd: number;
  time_usd: number;
  consumed_usd: number;
  break_even_usd: number;
  source: string | null;
  chain: string;
  capital_usd: number;
  gas_per_tx_usd: number;
  tx_count: number;
  gas_total_usd: number;
  gas_share: number;
  hold_days: number;
  verdict: 'Low gas' | 'Medium gas' | 'High gas';
}

/** One row of board.json: the ranked board's row. */
export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
  token_status: 'pre-token';
  age_days: number | null;
  implied_value_usd: number;
  implied_low_usd: number;
  implied_high_usd: number;
  launch_odds: number;
  expected_value_usd: number;
  model: {
    curve_value_usd: number;
    growth_multiplier: number;
    maturity_multiplier: number;
    age_days: number | null;
    odds_cell: string;
    odds_cell_n: number;
  };
  farm: FarmPlan;
  farm_steps: string[];
}

/** The dashboard's compact view of one row. */
export interface RadarRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  age_days: number | null;
  implied_value_usd: number;
  implied_low_usd: number;
  implied_high_usd: number;
  launch_odds: number;
  expected_value_usd: number;
  curve_value_usd: number;
  growth_multiplier: number;
  maturity_multiplier: number;
  odds_cell: string;
  odds_cell_n: number;
  farm: FarmPlan;
  farm_steps: string[];
}

/** A live-token protocol: it already trades, so the board shows the market's own value, not a model's. */
export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
}

/** Everything the dashboard needs: the board, the live set, the fit and the model it runs. */
export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model_version: string;
  growth_weight: number;
  maturity_floor: number;
  maturity_range: number;
  watchlist_size: number;
  board_size: number;
  early_size: number;
  outside_watchlist_size: number;
  live_size: number;
  dead_size: number;
  snapshot_size: number;
  excluded_size: number;
  fit: CurveFit;
  rows: RadarRow[];
  live: LiveRow[];
}

/** Why the snapshot is not one this model can score. */
export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const DAY_MS = 86_400_000;

/** A finite number, else `fallback`. */
function finite(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/** A whole day count from `from` to `to`, clamped at zero; null when either date is absent or bad. */
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

/** DefiLlama's version-marker rule: a name ending in a release is a pool of another protocol. */
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;
/** A whole word that marks a wrapped, staked or staking product of a token that trades. */
const WRAPPED_WORD = /\b(wrapped|staked|staking)\b/i;
/** A name that begins with an exchange's name is that exchange's product, not a protocol of its own. */
const EXCHANGE_START = /^(binance|coinbase|bybit|kraken|bitget|okx|bitfinex|gemini)\b/i;
/** Categories that are a wrapped, bridged or exchange product by construction. */
const EXCLUDED_CATEGORIES = new Set(['CEX', 'Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking', 'Restaked BTC']);

/** Whether a protocol records no token at all. */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

/** Whether a protocol is a wrapped, staked, bridged or exchange product of a token that trades. */
export function isWrappedLike(p: SnapshotProtocol): boolean {
  return EXCLUDED_CATEGORIES.has(p.category ?? '') || VERSIONED.test(p.name) || WRAPPED_WORD.test(p.name) || EXCHANGE_START.test(p.name);
}

/** Whether a protocol is one the board may rank: pre-token and not a wrapped-like product. */
export function isRankable(p: SnapshotProtocol): boolean {
  return isPreToken(p) && !isWrappedLike(p);
}

/** Whether a protocol's token is dead: it records a token the market values at $0 or less. */
export function isDeadToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd !== null && p.mcap_usd <= 0;
}

/** The live-token protocols the value curve is fitted on: trading, comparable, and worth something. */
export function curveComps(snapshot: Snapshot): SnapshotProtocol[] {
  return snapshot.protocols.filter((p) => p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0 && !isWrappedLike(p));
}

/** Least squares of y on x, with R2 and residual standard deviation. */
function ols(xs: number[], ys: number[]): { a: number; b: number; r2: number; sd: number } {
  const n = xs.length;
  const mx = xs.reduce((s, v) => s + v, 0) / n;
  const my = ys.reduce((s, v) => s + v, 0) / n;
  let sxx = 0;
  let sxy = 0;
  let syy = 0;
  for (let i = 0; i < n; i++) {
    sxx += (xs[i]! - mx) ** 2;
    sxy += (xs[i]! - mx) * (ys[i]! - my);
    syy += (ys[i]! - my) ** 2;
  }
  const b = sxy / sxx;
  const a = my - b * mx;
  const r2 = (sxy * sxy) / (sxx * syy);
  let ss = 0;
  for (let i = 0; i < n; i++) ss += (ys[i]! - (a + b * xs[i]!)) ** 2;
  return { a, b, r2, sd: Math.sqrt(ss / Math.max(1, n - 2)) };
}

/** Least squares of y on several predictors, returning R2 only (Gaussian elimination). */
function olsR2(X: number[][], y: number[]): number {
  const k = X[0]!.length;
  const n = X.length;
  const XtX: number[][] = Array.from({ length: k }, () => new Array<number>(k).fill(0));
  const XtY: number[] = new Array<number>(k).fill(0);
  for (let i = 0; i < n; i++) {
    for (let a = 0; a < k; a++) {
      XtY[a]! += X[i]![a]! * y[i]!;
      for (let b = 0; b < k; b++) XtX[a]![b]! += X[i]![a]! * X[i]![b]!;
    }
  }
  const M = XtX.map((row, i) => [...row, XtY[i]!]);
  for (let c = 0; c < k; c++) {
    let piv = c;
    for (let r = c + 1; r < k; r++) if (Math.abs(M[r]![c]!) > Math.abs(M[piv]![c]!)) piv = r;
    const tmp = M[c]!;
    M[c] = M[piv]!;
    M[piv] = tmp;
    for (let r = 0; r < k; r++) {
      if (r === c) continue;
      const f = M[r]![c]! / M[c]![c]!;
      for (let j = c; j <= k; j++) M[r]![j]! -= f * M[c]![j]!;
    }
  }
  const beta = M.map((row, i) => row[k]! / row[i]!);
  const my = y.reduce((s, v) => s + v, 0) / n;
  let ssTot = 0;
  let ssRes = 0;
  for (let i = 0; i < n; i++) {
    const yhat = X[i]!.reduce((s, v, j) => s + v * beta[j]!, 0);
    ssTot += (y[i]! - my) ** 2;
    ssRes += (y[i]! - yhat) ** 2;
  }
  return 1 - ssRes / ssTot;
}

/** The median of a list of numbers. */
function median(values: number[]): number {
  const s = [...values].sort((a, b) => a - b);
  const i = Math.floor(s.length / 2);
  return s.length % 2 ? s[i]! : (s[i - 1]! + s[i]!) / 2;
}

/** A protocol's category family, for the launch-odds cohorts. */
export function familyOf(p: SnapshotProtocol): string {
  const c = (p.category ?? '').toLowerCase();
  if (c.includes('lend') || c.includes('cdp')) return 'Lending';
  if (c.includes('dex') || c.includes('swap')) return 'DEX';
  if (c.includes('yield') || c.includes('farm') || c.includes('vault') || c.includes('aggregator')) return 'Yield';
  if (c.includes('deriv') || c.includes('perpetual') || c.includes('option')) return 'Derivatives';
  if (c.includes('stable')) return 'Stablecoin';
  if (c.includes('rwa')) return 'RWA';
  if (c.includes('bridge')) return 'Bridge';
  return 'Other';
}

/** The age bucket a protocol's age falls in, for the launch-odds cohorts. */
export function ageBucket(age: number | null): string {
  if (age === null) return 'unknown age';
  if (age < 180) return '0-180d';
  if (age < 365) return '180-365d';
  if (age < 730) return '365-730d';
  if (age < 1100) return '730-1100d';
  return '1100d+';
}

/** The whole cohort table: launch rate by age bucket x family, with cell sizes. */
export interface OddsTable {
  overall: number;
  byBucket: Map<string, { n: number; rate: number }>;
  byCell: Map<string, { n: number; rate: number }>;
}

export function buildOddsTable(snapshot: Snapshot): OddsTable {
  const universe = snapshot.protocols.filter((p) => !isWrappedLike(p));
  const overall = universe.filter((p) => !isPreToken(p)).length / Math.max(1, universe.length);
  const byBucket = new Map<string, { n: number; rate: number }>();
  const byCell = new Map<string, { n: number; rate: number }>();
  for (const p of universe) {
    const b = ageBucket(ageDays(snapshot.as_of, p.listed_at));
    const cell = `${b}|${familyOf(p)}`;
    const hit = isPreToken(p) ? 0 : 1;
    const bc = byBucket.get(b) ?? { n: 0, rate: 0 };
    bc.n += 1;
    bc.rate += hit;
    byBucket.set(b, bc);
    const cc = byCell.get(cell) ?? { n: 0, rate: 0 };
    cc.n += 1;
    cc.rate += hit;
    byCell.set(cell, cc);
  }
  for (const e of byBucket.values()) e.rate /= e.n;
  for (const e of byCell.values()) e.rate /= e.n;
  return { overall, byBucket, byCell };
}

/** A protocol's recorded peer token share: its cohort's rate, falling back to the age bucket, then the overall rate. */
export function launchOdds(p: SnapshotProtocol, asOf: string, table: OddsTable): { odds: number; cell: string; cellN: number } {
  const b = ageBucket(ageDays(asOf, p.listed_at));
  const f = familyOf(p);
  const cell = `${b}|${f}`;
  const cc = table.byCell.get(cell);
  if (cc !== undefined && cc.n >= 10) return { odds: cc.rate, cell, cellN: cc.n };
  const bc = table.byBucket.get(b);
  if (bc !== undefined && bc.n >= 10) return { odds: bc.rate, cell: `${b} (all families)`, cellN: bc.n };
  return { odds: table.overall, cell: 'all protocols', cellN: 0 };
}

/** Fit the value curve on the snapshot's own live-token comps, with the validation numbers. */
function datedHoldout(peers: SnapshotProtocol[], asOf: string) {
  const dated = peers.filter(p => p.listed_at).sort((a, b) => a.listed_at!.localeCompare(b.listed_at!));
  if (dated.length < 6) return null;
  const cutoff = dated[Math.floor(dated.length * 2 / 3)]!.listed_at!;
  const train = dated.filter(p => p.listed_at! < cutoff);
  const test = dated.filter(p => p.listed_at! >= cutoff);
  if (train.length < 3 || !test.length) return null;
  const fit = ols(train.map(p => Math.log(p.tvl_usd)), train.map(p => Math.log(p.mcap_usd!)));
  const base = median(train.map(p => Math.log(p.mcap_usd!)));
  const errors = test.map(p => {
    const prediction = impliedValue(p, asOf, { intercept: fit.a, slope: fit.b });
    return {
      full: Math.abs(Math.log(p.mcap_usd! / prediction.implied)),
      curve: Math.abs(Math.log(p.mcap_usd! / prediction.curveValue)),
      flat: Math.abs(Math.log(p.mcap_usd!) - base)
    };
  });
  const factor = (key: 'full' | 'curve' | 'flat') => Math.exp(median(errors.map(e => e[key])));
  return { cutoff, train: train.length, test: test.length, full: factor('full'), curve: factor('curve'), flat: factor('flat') };
}

export function fitCurve(snapshot: Snapshot): CurveFit {
  const comps = curveComps(snapshot);
  const xs = comps.map((p) => Math.log(p.tvl_usd));
  const ys = comps.map((p) => Math.log(p.mcap_usd));
  const fit = ols(xs, ys);
  // Leave-one-out median error, as a factor: curve vs plain median mcap/TVL.
  const fullErrs: number[] = [];
  const curveErrs: number[] = [];
  const ratioErrs: number[] = [];
  const catErrs: number[] = [];
  for (let i = 0; i < comps.length; i++) {
    const rest = comps.filter((_, j) => j !== i);
    const f = ols(
      rest.map((p) => Math.log(p.tvl_usd)),
      rest.map((p) => Math.log(p.mcap_usd)),
    );
    const peer = comps[i]!;
    const prediction = impliedValue(peer, snapshot.as_of, { intercept: f.a, slope: f.b }).implied;
    fullErrs.push(Math.abs(Math.log(peer.mcap_usd! / prediction)));
    curveErrs.push(Math.abs(Math.log(comps[i]!.mcap_usd!) - (f.a + f.b * Math.log(comps[i]!.tvl_usd))));
    const ratio = median(rest.map((p) => p.mcap_usd! / p.tvl_usd));
    ratioErrs.push(Math.abs(Math.log(comps[i]!.mcap_usd!) - Math.log(ratio * comps[i]!.tvl_usd)));
    // Category term, shrunk k=5: the test that decides whether a category multiplier is kept.
    const cat = comps[i]!.category ?? 'Other';
    const res = rest.map((p) => ({ cat: p.category ?? 'Other', r: Math.log(p.mcap_usd!) - (f.a + f.b * Math.log(p.tvl_usd)) }));
    const inCat = res.filter((r) => r.cat === cat);
    const shrink = inCat.length > 0 ? inCat.reduce((s, r) => s + r.r, 0) / (inCat.length + 5) : 0;
    catErrs.push(Math.abs(Math.log(comps[i]!.mcap_usd!) - (f.a + f.b * Math.log(comps[i]!.tvl_usd) + shrink)));
  }
  // Growth and age as predictors of log(mcap/TVL): do they earn a term in the value model?
  const rows = comps.map((p) => ({
    y: Math.log(p.mcap_usd! / p.tvl_usd),
    g: Math.min(Math.max(p.change_7d ?? 0, GROWTH_FLOOR), GROWTH_CAP) / 100,
    age: ageDays(snapshot.as_of, p.listed_at),
  }));
  const growthR2 = olsR2(
    rows.map((r) => [1, r.g]),
    rows.map((r) => r.y),
  );
  const withAge = rows.filter((r) => r.age !== null);
  const ageR2 = olsR2(
    withAge.map((r) => [1, r.g, Math.log(1 + r.age! / 365)]),
    withAge.map((r) => r.y),
  );
  // Cohort odds, leave-one-out Brier against the base rate.
  const table = buildOddsTable(snapshot);
  const universe = snapshot.protocols.filter((p) => !isWrappedLike(p));
  let brierCohort = 0;
  let brierBase = 0;
  for (const p of universe) {
    const actual = isPreToken(p) ? 0 : 1;
    const heldOutRate = (table.overall * universe.length - actual) / (universe.length - 1);
    brierBase += (heldOutRate - actual) ** 2;
    // Leave-one-out cohort odds: rebuild the cell rate without this protocol.
    const b = ageBucket(ageDays(snapshot.as_of, p.listed_at));
    const cell = `${b}|${familyOf(p)}`;
    const peers = universe.filter((q) => q !== p && `${ageBucket(ageDays(snapshot.as_of, q.listed_at))}|${familyOf(q)}` === cell);
    let odds = heldOutRate;
    if (peers.length >= 10) odds = peers.filter((q) => !isPreToken(q)).length / peers.length;
    else {
      const agePeers = universe.filter((q) => q !== p && ageBucket(ageDays(snapshot.as_of, q.listed_at)) === b);
      if (agePeers.length >= 10) odds = agePeers.filter((q) => !isPreToken(q)).length / agePeers.length;
    }
    brierCohort += (odds - actual) ** 2;
  }
  return {
    intercept: fit.a,
    slope: fit.b,
    r2: fit.r2,
    resid_sd: fit.sd,
    n_comps: comps.length,
    loo_median_factor: Math.exp(median(fullErrs)),
    curve_loo_factor: Math.exp(median(curveErrs)),
    holdout: datedHoldout(comps, snapshot.as_of),
    median_ratio: median(comps.map((p) => p.mcap_usd! / p.tvl_usd)),
    median_ratio_loo_factor: Math.exp(median(ratioErrs)),
    growth_r2: growthR2,
    age_r2: ageR2,
    category_loo_factor: Math.exp(median(catErrs)),
    odds_brier: brierCohort / universe.length,
    odds_base_brier: brierBase / universe.length,
    overall_launch_rate: table.overall,
  };
}

/** The three multipliers and the implied value one protocol gets. */
export function impliedValue(
  p: SnapshotProtocol,
  asOf: string,
  fit: Pick<CurveFit, 'intercept' | 'slope'>,
): { implied: number; curveValue: number; growthMult: number; maturityMult: number; age: number | null } {
  const age = ageDays(asOf, p.listed_at);
  const rawGrowth = finite(p.change_7d, 0);
  const growthPct = Math.min(GROWTH_CAP, Math.max(GROWTH_FLOOR, rawGrowth));
  const growthMult = 1 + (growthPct / 100) * GROWTH_WEIGHT;
  const ageForModel = age ?? UNKNOWN_AGE_DAYS;
  const maturityMult = MATURITY_FLOOR + MATURITY_RANGE * (1 - Math.exp(-ageForModel / MATURITY_HALF_LIFE_DAYS));
  const curveValue = Math.exp(fit.intercept) * p.tvl_usd ** fit.slope;
  const implied = Math.max(1, Math.round(curveValue * growthMult * maturityMult));
  return { implied, curveValue: Math.round(curveValue), growthMult, maturityMult, age };
}

/** A step as one string: its action, then its cost and time, within the gate's 20..600 characters. */
export function stepText(step: FarmStep): string {
  let s = `${step.text} Cost: ${step.cost}. Time: ${step.time}.`;
  if (s.length > 600) s = `${s.slice(0, 596)}...`;
  if (s.length < 20) s = `${s} Hold the position and check the protocol's own page.`;
  return s;
}

/**
 * What one transaction costs on a chain, in dollars. These are stated assumptions, not snapshot
 * figures: the snapshot names chains but carries no gas prices. A farmer pays the chain's own fee,
 * so the plan farms on the protocol's cheapest listed chain.
 */
export const GAS_USD: Record<string, number> = {
  Ethereum: 6.0,
  'BNB Chain': 0.3,
  Binance: 0.3,
  Arbitrum: 0.15,
  Base: 0.05,
  Solana: 0.01,
  Avalanche: 0.1,
  Optimism: 0.05,
  Polygon: 0.02,
  'Hyperliquid L1': 0.01,
  Monad: 0.05,
  Berachain: 0.05,
  Plasma: 0.05,
  'Robinhood Chain': 0.05,
  Linea: 0.05,
  zkSync: 0.05,
  Scroll: 0.05,
  Sui: 0.01,
  Aptos: 0.01,
  Tron: 0.05,
  Fantom: 0.02,
  Gnosis: 0.05,
  Blast: 0.05,
  Mode: 0.02,
  Sei: 0.01,
  Injective: 0.01,
  Osmosis: 0.01,
  Cosmos: 0.01,
};
export const DEFAULT_GAS_USD = 0.5;

/** The cheapest chain a protocol lists, by the gas table above. */
export function cheapestChain(p: SnapshotProtocol): { chain: string; gas: number } {
  if (p.chains.length === 0) return { chain: 'its main chain', gas: DEFAULT_GAS_USD };
  let best = { chain: p.chains[0]!, gas: GAS_USD[p.chains[0]!] ?? DEFAULT_GAS_USD };
  for (const c of p.chains) {
    const g = GAS_USD[c] ?? DEFAULT_GAS_USD;
    if (g < best.gas) best = { chain: c, gas: g };
  }
  return best;
}

/** How much capital one farm position needs, from the protocol's own TVL. */
function capitalFor(p: SnapshotProtocol): number {
  if (p.tvl_usd >= 5_000_000_000) return 250;
  if (p.tvl_usd >= 1_000_000_000) return 150;
  if (p.tvl_usd >= 100_000_000) return 100;
  return 50;
}

/** How long to hold, from the protocol's age: younger protocols receive a longer scenario horizon. */
function holdDaysFor(age: number | null): number {
  if (age === null) return 30;
  if (age < 180) return 60;
  if (age < 365) return 45;
  return 30;
}

/** The category's one action, in the words a farmer can follow. */
function actionFor(p: SnapshotProtocol, capital: number, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) return `Supply $${capital} of a supported asset to ${name} on ${chain} and keep the position open.`;
  if (c.includes('dex') || c.includes('swap')) return `Provide $${capital} of liquidity to ${name}'s main pool on ${chain} and keep the position open.`;
  if (c.includes('yield') || c.includes('farm') || c.includes('aggregator') || c.includes('vault')) return `Deposit $${capital} of a supported asset into ${name}'s main vault on ${chain} and keep the shares.`;
  if (c.includes('bridge')) return `Bridge $${capital} of a supported asset to ${chain} through ${name} and use the bridged funds in its app.`;
  if (c.includes('staking') || c.includes('restak')) return `Stake $${capital} of the chain's staking asset through ${name} and keep the receipt.`;
  if (c.includes('perpetual') || c.includes('deriv') || c.includes('option')) return `Deposit $${capital} of a supported asset as margin on ${name} and open one small hedge.`;
  if (c.includes('prediction')) return `Fund $${capital} and place one market position on ${name}.`;
  if (c.includes('curator') || c.includes('allocator') || c.includes('risk')) return `Deposit $${capital} into a ${name} vault on ${chain} and keep the shares.`;
  if (c.includes('stable')) return `Mint or deposit $${capital} of the stable asset through ${name} on ${chain}.`;
  if (c.includes('rwa')) return `Mint $${capital} of the protocol's yield asset on ${chain} and hold it.`;
  if (c.includes('insurance')) return `Buy $${capital} of cover from ${name} on ${chain} and keep the policy.`;
  if (c.includes('basis')) return `Deposit $${capital} of a supported asset into ${name}'s basis vault on ${chain} and keep the shares.`;
  if (c.includes('launchpad')) return `Stake $${capital} of a supported asset in ${name} on ${chain} only if its published terms support this route.`;
  if (c.includes('payment')) return `Route $${capital} of payments through ${name} on ${chain} and keep the history.`;
  if (c.includes('privacy')) return `Deposit $${capital} of a supported asset into ${name} on ${chain} and use its private pool once.`;
  if (c.includes('nft')) return `List or buy one item worth $${capital} through ${name} on ${chain}.`;
  if (c.includes('index')) return `Buy $${capital} of ${name}'s index token on ${chain} and hold it.`;
  if (c.includes('locker')) return `Lock $${capital} of tokens in ${name} on ${chain} for the longest term shown.`;
  return `Deposit $${capital} of a supported asset into ${name} on ${chain} and keep the position open.`;
}

/**
 * A protocol's farm plan: six steps, each an action with a cost and a time, plus the economics
 * the verdict is built on. The plan is derived from the protocol's own record (category, chains,
 * TVL, age), never from a hand-written list of names. The verdict compares the whole gas bill
 * with the capital: classify gas cost as low (<5%), medium (<15%), or high.
 */
export function farmPlan(p: SnapshotProtocol, age: number | null): { plan: FarmPlan; steps: FarmStep[] } {
  const route = (routes as Record<string, Route>)[p.slug];
  const documentedChain = route?.chain;
  const { chain, gas } = documentedChain && p.chains.includes(documentedChain)
    ? { chain: documentedChain, gas: GAS_USD[documentedChain] ?? DEFAULT_GAS_USD } : cheapestChain(p);
  const capital = capitalFor(p);
  const hold = holdDaysFor(age);
  const txCount = 2 + Math.ceil(hold / 7);
  const gasTotal = Math.round(txCount * gas * 100) / 100;
  const gasShare = gasTotal / capital;
  const verdict: FarmPlan['verdict'] = gasShare < 0.05 ? 'Low gas' : gasShare < 0.15 ? 'Medium gas' : 'High gas';
  const minutes = 35 + 10 * Math.ceil(hold / 7);
  const consumed = /insurance|payment/i.test(p.category ?? '') ? capital : 0;
  const carry = (capital - consumed) * 0.05 * hold / 365;
  const time = minutes * 15 / 60;
  const plan: FarmPlan = { chain, capital_usd: capital, gas_per_tx_usd: gas, tx_count: txCount, gas_total_usd: gasTotal, gas_share: gasShare, hold_days: hold, verdict,
    minutes, carry_usd: Math.round(carry * 100) / 100, time_usd: time, consumed_usd: consumed,
    break_even_usd: Math.ceil((gasTotal + carry + time + consumed) * 100) / 100, source: route?.url ?? null };
  const steps: FarmStep[] = [
    {
      text: `Check the official documentation for ${p.name}: confirm the supported chain, asset, program terms and exit route. Stop if any required detail is missing.`,
      cost: 'read-only, $0 gas',
      time: '5 minutes',
    },
    {
      text: route ? route.check : "Scenario to quote after checking support: " + actionFor(p, capital, chain),
      cost: `$${capital} of capital and about $${Math.max(0.01, Math.round(gas * 100) / 100)} of gas on ${chain}`,
      time: '15 minutes to set up',
    },
    {
      text: `Review the position weekly. Budget one optional transaction per week and check the current fee before signing.`,
      cost: `about $${Math.max(0.01, Math.round(gas * 100) / 100)} of gas a week on ${chain}`,
      time: '10 minutes a week',
    },
    {
      text: `Use ${hold} days as the planning horizon. Check lockups, exit liquidity and reward terms before keeping funds committed.`,
      cost: `the $${capital} stays in the position`,
      time: `${hold} days`,
    },
    {
      text: route?.review ?? 'Check published reward or withdrawal terms. Quote any claim transaction separately.',
      cost: 'read-only check, $0 gas',
      time: '10 minutes',
    },
    {
      text: `Quote the exit, close the position if appropriate and reconcile receipts and actual fees.`,
      cost: `one exit transaction budgeted at ${gas} gas`,
      time: '5 minutes',
    },
  ];
  return { plan, steps };
}

/** The snapshot's protocol by slug. */
function bySlug(protocols: SnapshotProtocol[]): Map<string, SnapshotProtocol> {
  return new Map(protocols.map((p) => [p.slug, p]));
}

/** The protocols the board ranks, strongest first, with ranks 1..n. */
export function buildBoard(snapshot: Snapshot, fit: CurveFit, table: OddsTable): BoardRow[] {
  const index = bySlug(snapshot.protocols);
  const chosen = new Map<string, SnapshotProtocol>();
  // The watchlist is the floor: every slug it names.
  for (const slug of snapshot.watchlist) {
    const p = index.get(slug);
    if (p !== undefined) chosen.set(slug, p);
  }
  // The early radar: every other pre-token protocol that passes the same no-token,
  // not-wrapped test, watchlist or not, above the floor or below it.
  for (const p of snapshot.protocols) {
    if (!chosen.has(p.slug) && isRankable(p) && !['Stablecoin Wrapper', 'Cross Chain Bridge'].includes(p.category ?? '')) chosen.set(p.slug, p);
  }

  const scored = [...chosen.values()].map((p) => {
    const { implied, curveValue, growthMult, maturityMult, age } = impliedValue(p, snapshot.as_of, fit);
    const { odds, cell, cellN } = launchOdds(p, snapshot.as_of, table);
    const { plan, steps } = farmPlan(p, age);
    return { p, implied, curveValue, growthMult, maturityMult, age, odds, cell, cellN, plan, steps };
  });
  scored.sort((a, b) => b.implied - a.implied || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0));
  return scored.map((s, i) => {
    const low = Math.max(1, Math.round(s.implied / fit.loo_median_factor));
    const high = Math.round(s.implied * fit.loo_median_factor);
    return {
      rank: i + 1,
      slug: s.p.slug,
      name: s.p.name,
      category: s.p.category,
      chains: s.p.chains,
      tvl_usd: s.p.tvl_usd,
      change_7d: s.p.change_7d,
      mcap_usd: s.p.mcap_usd,
      listed_at: s.p.listed_at,
      gecko_id: s.p.gecko_id,
      symbol: s.p.symbol,
      token_status: 'pre-token',
      age_days: s.age,
      implied_value_usd: s.implied,
      implied_low_usd: low,
      implied_high_usd: high,
      launch_odds: Math.round(s.odds * 1000) / 1000,
      expected_value_usd: Math.max(1, Math.round(s.implied * s.odds)),
      model: {
        curve_value_usd: s.curveValue,
        growth_multiplier: Math.round(s.growthMult * 1e4) / 1e4,
        maturity_multiplier: Math.round(s.maturityMult * 1e4) / 1e4,
        age_days: s.age,
        odds_cell: s.cell,
        odds_cell_n: s.cellN,
      },
      farm: s.plan,
      farm_steps: s.steps.map(stepText),
    };
  });
}

/** The live-token protocols, by market cap, for the dashboard's Live token view. */
export function liveRows(snapshot: Snapshot): LiveRow[] {
  return snapshot.protocols
    .filter((p) => !isPreToken(p) && !isDeadToken(p) && !isWrappedLike(p))
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) || b.tvl_usd - a.tvl_usd)
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd,
      change_7d: p.change_7d,
    }));
}

/** A board row's compact form for data.js. */
export function radarRow(row: BoardRow): RadarRow {
  return {
    rank: row.rank,
    slug: row.slug,
    name: row.name,
    category: row.category,
    chains: row.chains,
    tvl_usd: row.tvl_usd,
    change_7d: row.change_7d,
    mcap_usd: row.mcap_usd,
    listed_at: row.listed_at,
    age_days: row.age_days,
    implied_value_usd: row.implied_value_usd,
    implied_low_usd: row.implied_low_usd,
    implied_high_usd: row.implied_high_usd,
    launch_odds: row.launch_odds,
    expected_value_usd: row.expected_value_usd,
    curve_value_usd: row.model.curve_value_usd,
    growth_multiplier: row.model.growth_multiplier,
    maturity_multiplier: row.model.maturity_multiplier,
    odds_cell: row.model.odds_cell,
    odds_cell_n: row.model.odds_cell_n,
    farm: row.farm,
    farm_steps: row.farm_steps,
  };
}

/** Everything the dashboard renders, from the snapshot. */
export function buildRadar(snapshot: Snapshot): { board: BoardRow[]; radar: RadarData; fit: CurveFit } {
  const fit = fitCurve(snapshot);
  const table = buildOddsTable(snapshot);
  const board = buildBoard(snapshot, fit, table);
  const live = liveRows(snapshot);
  const early = board.filter((r) => r.tvl_usd < snapshot.floor_usd).length;
  const outside = board.filter((r) => !snapshot.watchlist.includes(r.slug) && r.tvl_usd >= snapshot.floor_usd).length;
  const dead = snapshot.protocols.filter(isDeadToken).length;
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model_version: MODEL_VERSION,
    growth_weight: GROWTH_WEIGHT,
    maturity_floor: MATURITY_FLOOR,
    maturity_range: MATURITY_RANGE,
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    early_size: early,
    outside_watchlist_size: outside,
    live_size: live.length,
    dead_size: dead,
    snapshot_size: snapshot.protocols.length,
    excluded_size: snapshot.protocols.length - board.length - live.length - dead,
    fit,
    rows: board.map(radarRow),
    live,
  };
  return { board, radar, fit };
}

/** The snapshot out of a file's text, refused unless it is the shape the model scores. */
export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SnapshotError('snapshot.json is not JSON');
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new SnapshotError('snapshot.json is not a JSON object');
  const o = raw as Record<string, unknown>;
  if (typeof o.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.as_of)) throw new SnapshotError('snapshot.json has no as_of date');
  if (typeof o.source !== 'string') throw new SnapshotError('snapshot.json has no source');
  if (typeof o.floor_usd !== 'number' || !Number.isSafeInteger(o.floor_usd) || o.floor_usd <= 0) throw new SnapshotError('snapshot.json has no floor_usd');
  if (!Array.isArray(o.protocols)) throw new SnapshotError('snapshot.json has no protocols array');
  if (!Array.isArray(o.watchlist) || o.watchlist.some((s) => typeof s !== 'string')) throw new SnapshotError('snapshot.json has no watchlist of slugs');
  const protocols = o.protocols.map((v, i) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new SnapshotError(`snapshot.json's protocol ${i} is not an object`);
    const p = v as Record<string, unknown>;
    if (typeof p.slug !== 'string' || typeof p.name !== 'string' || typeof p.tvl_usd !== 'number' || !Number.isFinite(p.tvl_usd)) {
      throw new SnapshotError(`snapshot.json's protocol ${i} lacks a slug, a name or a TVL`);
    }
    return {
      slug: p.slug,
      name: p.name,
      category: typeof p.category === 'string' ? p.category : null,
      chains: Array.isArray(p.chains) ? p.chains.filter((c): c is string => typeof c === 'string') : [],
      tvl_usd: p.tvl_usd,
      change_7d: typeof p.change_7d === 'number' && Number.isFinite(p.change_7d) ? p.change_7d : null,
      mcap_usd: typeof p.mcap_usd === 'number' && Number.isFinite(p.mcap_usd) ? p.mcap_usd : null,
      listed_at: typeof p.listed_at === 'string' ? p.listed_at : null,
      gecko_id: typeof p.gecko_id === 'string' ? p.gecko_id : null,
      symbol: typeof p.symbol === 'string' ? p.symbol : null,
    };
  });
  return {
    as_of: o.as_of,
    source: o.source,
    floor_usd: o.floor_usd,
    protocols,
    watchlist: o.watchlist as string[],
  };
}

/** Why a board is not one the gate will take, or null: coverage, ranks, order, one shared implied value, and farm steps. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  const slugs = new Set(board.map((r) => r.slug));
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `the board misses ${missing.length} watchlist slug${missing.length === 1 ? '' : 's'}: ${missing.slice(0, 5).join(', ')}`;
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  for (let i = 1; i < board.length; i++) if (board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) return `row ${i + 1} outranks row ${i} on implied value`;
  if (board.length >= 2 && board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) {
    return `all ${board.length} rows share the same implied value $${board[0]!.implied_value_usd}: a board that ranks nothing by value is not a ranking`;
  }
  for (const r of board) {
    const steps = r.farm_steps;
    if (steps.length < 3 || steps.length > 12) return `${r.slug} has ${steps.length} farm steps`;
    for (const s of steps) if (s.length < 20 || s.length > 600) return `${r.slug} has a farm step of ${s.length} characters`;
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0) return `${r.slug} has implied value ${r.implied_value_usd}`;
    if (!(r.launch_odds >= 0 && r.launch_odds <= 1)) return `${r.slug} has launch odds ${r.launch_odds}`;
    if (!Number.isSafeInteger(r.expected_value_usd) || r.expected_value_usd <= 0) return `${r.slug} has expected value ${r.expected_value_usd}`;
  }
  return null;
}

/** A compact data.js: the dashboard's whole dataset as one script, no fetch and no network. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
