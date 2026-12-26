export type NavTab = 'cases' | 'portfolios' | 'costs' | 'factors' | 'guide';

export type DataSourceMode = 'real' | 'scenario' | 'custom_csv';

export type SeriesCode = 'ALL' | 'H6' | 'M6' | 'U6' | 'Z6';

export type SectorName =
  | 'Финансы'
  | 'Нефть и газ'
  | 'Металлургия'
  | 'ИТ и телеком'
  | 'Потребительский'
  | 'Электроэнергетика'
  | 'Химия и удобрения'
  | 'Транспорт';

export type CaseArchetypeId = 'profitable' | 'cost_drag' | 'dividend_shock' | 'margin_call';

export type ColumnWidthPreset = 'single' | 'double'; // 85mm | 170mm

export type PortfolioId = 'EW' | 'VW' | 'IVOL';

export interface SimParams {
  financingMode: 'cash' | 'leverage'; // cash = 100% own, leverage = L = 0.5*Q*S
  borrowSpreadPp: 0 | 2 | 5; // pp above RUONIA
  execCostBps: 0 | 5 | 10 | 20 | 40; // round-trip additional execution cost in bps
  marginReqPct: 10 | 20 | 30; // M_req as % of spot notional
  reserveLambda: 0 | 0.5 | 1 | 2; // B = lambda * M_req
  seriesFilter: SeriesCode;
  excludeLast5Days: boolean;
  nwLag: 5 | 10 | 20 | 40 | 60;
  bootstrapBlock: 10 | 20 | 40;
  bootstrapReps: 1000 | 2500 | 5000;
  seed: number;
}

export interface MacroDay {
  idx: number;
  date: string; // YYYY-MM-DD
  label: string; // DD.MM
  keyRate: number; // fraction e.g. 0.14
  ruonia: number; // fraction e.g. 0.138
  aggStockVolLog: number;
  aggFutVolLog: number;
}

export interface FuturesSeriesMeta {
  code: 'H6' | 'M6' | 'U6' | 'Z6';
  label: string;
  expiryDate: string;
  startDate: string;
  expiryIdx: number;
  startIdx: number;
}

export interface DividendEvent {
  announceIdx: number;
  exDivIdx: number;
  payIdx: number;
  expectedAmount: number; // per 1 share, known at start
  actualAmount: number; // realized payout
  surpriseType?: 'none' | 'cut' | 'cancel' | 'boost';
}

export interface PairSpec {
  id: string;
  ticker: string;
  futuresPrefix: string;
  name: string;
  sector: SectorName;
  lotSize: number; // shares per futures contract
  basePrice: number; // RUB per share at start of 2026
  marketCapBln: number; // RUB bn
  annualVol: number; // e.g. 0.28
  baseSpreadBps: number; // baseline bid/ask round-trip bps
  basisBiasAnnual: number; // characteristic structural carry premium over RUONIA (annualized)
  liquidityTier: 1 | 2 | 3; // 1 = blue chip, 3 = thinner
  avgFutDailyVolMln: number; // RUB mln
  divEvents: DividendEvent[];
  archetype?: CaseArchetypeId;
  forcedRallyInSeries?: { series: 'H6' | 'M6' | 'U6' | 'Z6'; startOffset: number; endOffset: number; pctMove: number };
  forcedDivShockInSeries?: { series: 'H6' | 'M6' | 'U6' | 'Z6'; announceOffset: number; newFactor: number };
}

export interface DailyPairObs {
  idx: number;
  date: string;
  label: string;
  spot: number;
  futures: number;
  fairPrice: number;
  basis: number; // F - S
  basisAnnualPct: number; // (F/S - 1) / tau * 100
  divPV: number; // D_t used in fair price
  signalG0: number; // F - F^fair - C^0
  signalG0Pct: number; // as % of spot
  futVolMln: number;
  rv20: number; // annualized
  daysToExpiry: number;
  tau: number;
  ruonia: number;
  discountFactor: number;
}

export interface ContractTrajectory {
  pair: PairSpec;
  series: FuturesSeriesMeta;
  contractCode: string;
  days: DailyPairObs[];
}

export interface SimulatedTradeDay {
  idx: number;
  date: string;
  label: string;
  spot: number;
  futures: number;
  fairPrice: number;
  basis: number;
  signalG0Pct: number;
  cumExcessPct: number; // cumulative excess return vs RUONIA on initial equity E (%)
  cumStrategyPct: number; // cumulative total return on E (%)
  cumBenchPct: number; // cumulative RUONIA benchmark on E (%)
  freeCashPct: number; // free cash balance / initial equity E (%)
  varMarginFlowPct: number; // daily VM cash flow / E (%)
  divFlow: number;
  equityVal: number; // V_s
  benchVal: number; // V_bench_s
  isBreach: boolean;
}

export interface TradeResult {
  pair: PairSpec;
  series: FuturesSeriesMeta;
  contractCode: string;
  entryIdx: number;
  entryDate: string;
  expiryDate: string;
  tauYears: number;
  sharesQ: number;
  contractsCount: number;
  notionalEntry: number; // Q * S
  baseFeesEntry: number; // C^entry
  extraExecCostRub: number; // c * N^in / 10000
  marginAddedM: number; // M in formula (2)
  marginReqFull: number; // M_req
  reserveB: number; // B = lambda * M_req
  totalCapitalK: number; // K = Q*S + C^entry + M + B
  debtL: number; // 0 or 0.5*Q*S
  equityE: number; // K - L
  entrySignalG0: number;
  entrySignalAnnualPct: number;
  finalValueV: number;
  benchFinalV: number;
  excessRubH: number; // H(B,L)
  excessGrossBeforeExtraExec: number;
  excessAnnualPct: number; // y_it = H / (E * tau) * 100
  excessTermPct: number; // H / E * 100 (without dividing by tau)
  breakevenBpsCStar: number | null; // formula (8), null if H_before <= 0
  totalDivRub: number;
  expectedDivRub: number;
  totalInterestRub: number;
  totalBorrowRub: number;
  totalFeesRub: number;
  minFreeCashRub: number;
  minFreeCashPctOfE: number;
  marginBreach: boolean;
  firstBreachDate: string | null;
  verdict: 'profitable' | 'margin_call' | 'unprofitable_costs' | 'unprofitable_signal' | 'div_shock';
  daily: SimulatedTradeDay[];
}

export interface PortfolioDailyPoint {
  idx: number;
  date: string;
  label: string;
  value: number;
  benchValue: number;
  dailyRet: number;
  benchDailyRet: number;
  excessRet: number;
  cumRetPct: number;
  cumBenchPct: number;
  cumExcessPct: number;
  drawdownPct: number;
  freeCashRatioPct: number;
  activePositions: number;
  marginBreachesCount: number;
}

export interface PortfolioStats {
  id: PortfolioId;
  label: string;
  totalReturnPct: number;
  benchReturnPct: number;
  excessReturnPct: number; // cumulative
  excessAnnualizedPct: number;
  dailyExcessMeanBps: number;
  dailyExcessStdBps: number;
  nwSeBps: number;
  nwTStat: number;
  nwPValueOneSided: number;
  nwPValueBonferroni: number;
  ciLowerAnnualPct: number;
  ciUpperAnnualPct: number;
  sharpeSimple: number;
  sharpeLo: number;
  autocorrLag1: number;
  maxDrawdownPct: number;
  breakevenPortfolioBps: number | null;
  activeTradesCount: number;
  breachTradesCount: number;
  breachSharePct: number;
  minFreeCashPct: number;
  sectorWeights: { sector: SectorName; weightPct: number }[];
  series: PortfolioDailyPoint[];
}

export interface PairwiseComparison {
  pair: string; // e.g. 'IVOL − EW'
  diffAnnualPct: number;
  nwTStat: number;
  pValueTwoSided: number;
  pValueBonferroni: number;
  sharpeDiffLo: number;
  lwPValue: number;
}

export interface PortfolioEngineOutput {
  portfolios: Record<PortfolioId, PortfolioStats>;
  comparisons: PairwiseComparison[];
  nwLagSensitivity: {
    lag: number;
    ewT: number;
    vwT: number;
    ivolT: number;
    ewP: number;
    vwP: number;
    ivolP: number;
  }[];
  activePoolCount: number;
}

export interface GridCell {
  execCostBps: number;
  reserveLambda: number;
  excessAnnualPct: number;
  breachSharePct: number;
  viable: boolean;
  tradesCount: number;
  avgBreakevenBps: number | null;
}

export interface LeverageSensitivityRow {
  mode: string;
  spreadPp: number;
  ewExcessAnnualPct: number;
  vwExcessAnnualPct: number;
  ivolExcessAnnualPct: number;
  breachSharePct: number;
  ewBreakevenBps: number | null;
}

export interface PanelObservation {
  pairId: string;
  ticker: string;
  sector: SectorName;
  seriesCode: 'H6' | 'M6' | 'U6' | 'Z6';
  entryIdx: number;
  entryDate: string;
  yAnnualPct: number; // H / (E * tau) * 100
  yTermPct: number; // H / E * 100
  rv20Pct: number;
  logCap: number;
  tauYears: number;
  logFutVol: number;
  ruoniaPct: number;
  logAggStockVol: number;
  logAggFutVol: number;
  isLast5Days: boolean;
  marginBreach: boolean;
}

export interface RegressionCoef {
  term: string;
  label: string;
  coef: number;
  seClustered: number;
  tStat: number;
  pValue: number;
  ciLow: number;
  ciHigh: number;
}

export interface PanelRegressionResult {
  nObs: number;
  nFirms: number;
  nDates: number;
  r2: number;
  adjR2: number;
  meanDepVar: number;
  coefs: RegressionCoef[];
  sectorDummies: RegressionCoef[];
  observations: PanelObservation[];
}

export interface CaseArchetypeInfo {
  id: CaseArchetypeId;
  shortTitle: string;
  title: string;
  ticker: string;
  seriesCode: 'H6' | 'M6' | 'U6' | 'Z6';
  summary: string;
  recommendedLambda: 0 | 0.5 | 1 | 2;
  recommendedExecBps: 0 | 5 | 10 | 20 | 40;
  recommendedMode: 'cash' | 'leverage';
  recommendedSpreadPp: 0 | 2 | 5;
}
