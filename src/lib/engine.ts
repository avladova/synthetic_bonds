import { createRng, mean, normalCdf, stdDev } from './prng';
import type {
  ContractTrajectory,
  GridCell,
  LeverageSensitivityRow,
  MacroDay,
  PanelObservation,
  PanelRegressionResult,
  PairwiseComparison,
  PortfolioDailyPoint,
  PortfolioEngineOutput,
  PortfolioId,
  PortfolioStats,
  RegressionCoef,
  SectorName,
  SimParams,
  SimulatedTradeDay,
  TradeResult,
} from './types';

const BASE_COMMISSION_RATE = 0.00025; // 2.5 bps each leg (exchange + clearing + broker)
const COLLATERAL_HAIRCUT_CASH_PART = 0.25; // M = 25% of M_req after stock collateral credit
const RESERVE_INTEREST_SPREAD = 0.005; // placement rate on idle cash/reserve = RUONIA - 0.5 p.p.
const REF_TRADE_NOTIONAL = 10_000_000; // 10 mln RUB nominal per single-case evaluation

/**
 * Evaluate a single trade held from entryOffset to expiration under paper formulas (1)-(8).
 */
export function evaluateTrade(
  traj: ContractTrajectory,
  params: SimParams,
  macro: MacroDay[],
  options?: { entryOffset?: number; targetNotional?: number; overrideLambda?: number; overrideExecBps?: number; overrideMode?: 'cash' | 'leverage'; overrideSpreadPp?: number },
): TradeResult {
  const entryOffset = options?.entryOffset ?? 0;
  const targetNotional = options?.targetNotional ?? REF_TRADE_NOTIONAL;
  const lambda = options?.overrideLambda ?? params.reserveLambda;
  const execBps = options?.overrideExecBps ?? params.execCostBps;
  const mode = options?.overrideMode ?? params.financingMode;
  const spreadPp = options?.overrideSpreadPp ?? params.borrowSpreadPp;

  const entryDayObj = traj.days[Math.min(entryOffset, traj.days.length - 2)];
  const expDayObj = traj.days[traj.days.length - 1];
  const lot = traj.pair.lotSize;
  const lotCost = entryDayObj.spot * lot;
  const contractsCount = Math.max(1, Math.floor(targetNotional / lotCost));
  const sharesQ = contractsCount * lot;

  const notionalEntry = sharesQ * entryDayObj.spot;
  const baseFeesEntry = notionalEntry * (BASE_COMMISSION_RATE * 2 + (traj.pair.baseSpreadBps * 0.5) / 10000);
  const baseFeesExit = sharesQ * expDayObj.spot * (BASE_COMMISSION_RATE * 2 + (traj.pair.baseSpreadBps * 0.5) / 10000);

  // Additional execution cost c (bps round-trip, split 50/50 entry/exit)
  const extraExecEntry = (notionalEntry * execBps * 0.5) / 10000;
  const extraExecExit = (notionalEntry * execBps * 0.5) / 10000;
  const extraExecCostRub = extraExecEntry + extraExecExit;

  // Formula (2): K = Q*S + C^entry + M + B
  const marginReqFull = notionalEntry * (params.marginReqPct / 100);
  const marginAddedM = marginReqFull * COLLATERAL_HAIRCUT_CASH_PART;
  const reserveB = marginReqFull * lambda;
  const totalCapitalK = notionalEntry + baseFeesEntry + marginAddedM + reserveB;

  const debtL = mode === 'leverage' ? 0.5 * notionalEntry : 0;
  const equityE = Math.max(1, totalCapitalK - debtL);

  // Track daily trajectory
  let freeCash = marginAddedM + reserveB - extraExecEntry; // cash available for variation margin
  let cumBench = equityE;
  let totalInterestRub = 0;
  let totalBorrowRub = 0;
  let totalDivRub = 0;
  let expectedDivRub = 0;
  let minFreeCashRub = freeCash;
  let firstBreachDate: string | null = null;
  let marginBreach = false;

  // Calculate expected dividend known at entry
  for (const ev of traj.pair.divEvents) {
    if (ev.exDivIdx > entryDayObj.idx && ev.exDivIdx <= expDayObj.idx) {
      expectedDivRub += (entryDayObj.idx >= ev.announceIdx ? ev.actualAmount : ev.expectedAmount) * sharesQ;
    }
  }

  let cumStrategyPnl = -baseFeesEntry - extraExecEntry;
  let prevSpot = entryDayObj.spot;
  let prevFut = entryDayObj.futures;

  const daily: SimulatedTradeDay[] = [];
  let prevIdx = entryDayObj.idx;

  for (let i = entryOffset; i < traj.days.length; i++) {
    const d = traj.days[i];
    const isEntry = i === entryOffset;
    const isExit = i === traj.days.length - 1;
    const deltaDays = isEntry ? 0 : Math.max(1, Math.round((Date.parse(d.date) - Date.parse(macro[prevIdx].date)) / 86400000));

    let vmFlow = 0;
    let divToday = 0;
    let interestToday = 0;
    let borrowToday = 0;

    if (!isEntry) {
      // Short futures variation margin: Q * (F_{t-1} - F_t)
      vmFlow = sharesQ * (prevFut - d.futures);
      const spotDiff = sharesQ * (d.spot - prevSpot);

      // Dividends paid out
      for (const ev of traj.pair.divEvents) {
        if (d.idx === ev.exDivIdx && ev.exDivIdx > entryDayObj.idx && ev.exDivIdx <= expDayObj.idx) {
          divToday += ev.actualAmount * sharesQ;
        }
      }

      // Interest on cash balance & reserve (if positive)
      const placementRate = Math.max(0.01, d.ruonia - RESERVE_INTEREST_SPREAD);
      if (freeCash > 0) {
        interestToday = freeCash * ((placementRate * deltaDays) / 365);
      }
      // Borrow cost on debt L (RUONIA + spread)
      if (debtL > 0) {
        borrowToday = debtL * (((d.ruonia + spreadPp / 100) * deltaDays) / 365);
      }

      // Cash benchmark accrues RUONIA on initial equity E
      cumBench *= 1 + (d.ruonia * deltaDays) / 365;

      freeCash += vmFlow + interestToday + divToday - borrowToday;
      cumStrategyPnl += spotDiff + vmFlow + divToday + interestToday - borrowToday;

      if (isExit) {
        freeCash -= baseFeesExit + extraExecExit;
        cumStrategyPnl -= baseFeesExit + extraExecExit;
      }

      totalInterestRub += interestToday;
      totalBorrowRub += borrowToday;
      totalDivRub += divToday;

      if (freeCash < minFreeCashRub) minFreeCashRub = freeCash;
      if (freeCash < 0) {
        marginBreach = true;
        if (!firstBreachDate) firstBreachDate = d.date;
      }
    }

    const equityVal = equityE + cumStrategyPnl;
    const cumStrategyPct = ((equityVal - equityE) / equityE) * 100;
    const cumBenchPct = ((cumBench - equityE) / equityE) * 100;
    const cumExcessPct = cumStrategyPct - cumBenchPct;

    daily.push({
      idx: d.idx,
      date: d.date,
      label: d.label,
      spot: d.spot,
      futures: d.futures,
      fairPrice: d.fairPrice,
      basis: d.basis,
      signalG0Pct: d.signalG0Pct,
      cumExcessPct,
      cumStrategyPct,
      cumBenchPct,
      freeCashPct: (freeCash / equityE) * 100,
      varMarginFlowPct: (vmFlow / equityE) * 100,
      divFlow: divToday,
      equityVal,
      benchVal: cumBench,
      isBreach: freeCash < 0,
    });

    prevSpot = d.spot;
    prevFut = d.futures;
    prevIdx = d.idx;
  }

  const finalValueV = equityE + cumStrategyPnl;
  const excessRubH = finalValueV - cumBench;
  const tauYears = Math.max(1 / 365, entryDayObj.tau);
  const excessTermPct = (excessRubH / equityE) * 100;
  const excessAnnualPct = excessTermPct / tauYears;

  // Formula (8): breakeven execution cost c*
  // Compounding factor A^c for 50/50 split entry/exit over horizon
  const acEntry = cumBench / equityE;
  const acFactor = 0.5 * acEntry + 0.5;
  const excessGrossBeforeExtraExec = excessRubH + extraExecEntry * acEntry + extraExecExit;
  const breakevenBpsCStar =
    excessGrossBeforeExtraExec > 0
      ? (10000 * excessGrossBeforeExtraExec) / (notionalEntry * acFactor)
      : 0;

  const entrySignalAnnualPct = tauYears > 0.005 ? (entryDayObj.signalG0Pct / tauYears) : 0;

  // Determine clear academic verdict
  let verdict: TradeResult['verdict'] = 'profitable';
  const hasDivCut = totalDivRub < expectedDivRub * 0.85;
  if (marginBreach) {
    verdict = 'margin_call';
  } else if (excessRubH <= 0) {
    if (hasDivCut) {
      verdict = 'div_shock';
    } else if (excessGrossBeforeExtraExec > 0 && extraExecCostRub > 0) {
      verdict = 'unprofitable_costs';
    } else {
      verdict = entryDayObj.signalG0 > 0 ? 'unprofitable_costs' : 'unprofitable_signal';
    }
  } else if (hasDivCut && excessAnnualPct < 0.8) {
    verdict = 'div_shock';
  }

  return {
    pair: traj.pair,
    series: traj.series,
    contractCode: traj.contractCode,
    entryIdx: entryDayObj.idx,
    entryDate: entryDayObj.date,
    expiryDate: expDayObj.date,
    tauYears,
    sharesQ,
    contractsCount,
    notionalEntry,
    baseFeesEntry,
    extraExecCostRub,
    marginAddedM,
    marginReqFull,
    reserveB,
    totalCapitalK,
    debtL,
    equityE,
    entrySignalG0: entryDayObj.signalG0,
    entrySignalAnnualPct,
    finalValueV,
    benchFinalV: cumBench,
    excessRubH,
    excessGrossBeforeExtraExec,
    excessAnnualPct,
    excessTermPct,
    breakevenBpsCStar,
    totalDivRub,
    expectedDivRub,
    totalInterestRub,
    totalBorrowRub,
    totalFeesRub: baseFeesEntry + baseFeesExit + extraExecCostRub,
    minFreeCashRub,
    minFreeCashPctOfE: (minFreeCashRub / equityE) * 100,
    marginBreach,
    firstBreachDate,
    verdict,
    daily,
  };
}

/**
 * Compute Newey-West HAC standard error for the mean of a time series.
 */
export function neweyWestMeanSe(xs: number[], maxLag: number): number {
  const n = xs.length;
  if (n < 3) return 0;
  const m = mean(xs);
  const L = Math.min(maxLag, n - 2);

  let gamma0 = 0;
  for (let t = 0; t < n; t++) {
    const d = xs[t] - m;
    gamma0 += d * d;
  }
  gamma0 /= n;

  let longRunVar = gamma0;
  for (let lag = 1; lag <= L; lag++) {
    let cov = 0;
    for (let t = lag; t < n; t++) {
      cov += (xs[t] - m) * (xs[t - lag] - m);
    }
    cov /= n;
    const bartlett = 1 - lag / (L + 1);
    longRunVar += 2 * bartlett * cov;
  }

  return Math.sqrt(Math.max(0, longRunVar) / n);
}

/**
 * Compute Lo (2002) autocorrelation-adjusted annualized Sharpe ratio.
 */
export function loSharpeRatio(xs: number[], q = 12): { simple: number; lo: number; ac1: number } {
  const n = xs.length;
  if (n < 10) return { simple: 0, lo: 0, ac1: 0 };
  const m = mean(xs);
  const sd = stdDev(xs, true);
  if (sd <= 1e-12) return { simple: 0, lo: 0, ac1: 0 };

  const simple = (m / sd) * Math.sqrt(252);
  let denom = 0;
  for (let t = 0; t < n; t++) denom += (xs[t] - m) ** 2;

  let sumTerm = 0;
  let ac1 = 0;
  for (let k = 1; k < Math.min(q, n - 2); k++) {
    let num = 0;
    for (let t = k; t < n; t++) num += (xs[t] - m) * (xs[t - k] - m);
    const rho = denom > 0 ? num / denom : 0;
    if (k === 1) ac1 = rho;
    sumTerm += (1 - k / q) * rho;
  }
  const eta = Math.sqrt(q / Math.max(0.15, q + 2 * sumTerm));
  const lo = simple * eta;
  return { simple, lo, ac1 };
}

/**
 * Moving block bootstrap (Ledoit-Wolf style) p-value for Sharpe difference.
 */
function blockBootstrapSharpeDiffP(
  a: number[],
  b: number[],
  blockLen: number,
  reps: number,
  seed: number,
): number {
  const n = Math.min(a.length, b.length);
  if (n < blockLen + 5) return 1;
  const rng = createRng(seed);
  const calcS = (arr: number[]) => {
    const m = mean(arr);
    const s = stdDev(arr, false);
    return s > 1e-12 ? m / s : 0;
  };
  const obsDiff = calcS(a) - calcS(b);
  const actualReps = Math.min(reps, 1000); // keep UI responsive while statistically smooth
  const numBlocks = Math.ceil(n / blockLen);
  const maxStart = n - blockLen;

  let exceed = 0;
  const sampleA = new Array<number>(n);
  const sampleB = new Array<number>(n);

  for (let r = 0; r < actualReps; r++) {
    let k = 0;
    for (let blk = 0; blk < numBlocks && k < n; blk++) {
      const start = Math.floor(rng() * (maxStart + 1));
      for (let j = 0; j < blockLen && k < n; j++) {
        sampleA[k] = a[start + j];
        sampleB[k] = b[start + j];
        k++;
      }
    }
    const diffR = calcS(sampleA) - calcS(sampleB) - obsDiff;
    if (Math.abs(diffR) >= Math.abs(obsDiff)) exceed++;
  }
  return Math.min(1, (exceed + 1) / (actualReps + 1));
}

/**
 * Build comparable EW, VW, and IVOL portfolios on identical capital & calendar (2026).
 */
export function runPortfolioEngine(
  trajectories: ContractTrajectory[],
  macro: MacroDay[],
  params: SimParams,
): PortfolioEngineOutput {
  const filteredSeries =
    params.seriesFilter === 'ALL'
      ? trajectories
      : trajectories.filter((tr) => tr.series.code === params.seriesFilter);

  // Filter eligible trades using base entry signal G^0 > 0
  const eligibleTrades = filteredSeries
    .map((tr) => evaluateTrade(tr, params, macro))
    .filter((tr) => tr.entrySignalG0 > 0);

  const bySeries = new Map<string, TradeResult[]>();
  for (const tr of eligibleTrades) {
    const arr = bySeries.get(tr.series.code) ?? [];
    arr.push(tr);
    bySeries.set(tr.series.code, arr);
  }

  const TOTAL_BUDGET = 100_000_000; // 100 mln RUB common equity base
  const ids: PortfolioId[] = ['EW', 'VW', 'IVOL'];
  const labels: Record<PortfolioId, string> = {
    EW: 'Равные веса (EW)',
    VW: 'По капитализации (VW)',
    IVOL: 'Обратная волатильность (IVOL)',
  };

  const portfolios = {} as Record<PortfolioId, PortfolioStats>;

  const computeWeights = (id: PortfolioId, trades: TradeResult[]): number[] => {
    if (trades.length === 0) return [];
    if (id === 'EW') {
      return trades.map(() => 1 / trades.length);
    }
    if (id === 'VW') {
      const sumCap = trades.reduce((acc, t) => acc + t.pair.marketCapBln, 0);
      return trades.map((t) => t.pair.marketCapBln / sumCap);
    }
    // IVOL: 1 / RV20 at entry
    const invVols = trades.map((t) => {
      const v = Math.max(0.05, t.pair.annualVol);
      return 1 / v;
    });
    const sumInv = invVols.reduce((a, b) => a + b, 0);
    return invVols.map((iv) => iv / sumInv);
  };

  const dailyExcessMap: Record<PortfolioId, number[]> = { EW: [], VW: [], IVOL: [] };

  // Determine active date range
  const minIdx = filteredSeries.reduce((acc, t) => Math.min(acc, t.series.startIdx), macro.length - 1);
  const maxIdx = filteredSeries.reduce((acc, t) => Math.max(acc, t.series.expiryIdx), 0);

  for (const id of ids) {
    const sectorWeightAccum = new Map<SectorName, number>();
    let totalWeightObs = 0;

    // Daily aggregated P&L contribution relative to initial 100 mln budget
    // Track per-series weight sums per day so overlapping contracts NEVER double-count capital or RUONIA!
    const dailyExcessSum = new Array<number>(macro.length).fill(0);
    const dailySeriesWeight = new Array<number>(macro.length).fill(0);
    const dailyActive = new Array<number>(macro.length).fill(0);
    const dailyBreaches = new Array<number>(macro.length).fill(0);
    const dailyMinCashRatio = new Array<number>(macro.length).fill(100);

    let totalTradesUsed = 0;
    let totalBreachTrades = 0;
    let weightedBreakevenNum = 0;
    let weightedBreakevenDen = 0;
    let minFreeCashPct = 100;

    for (const [, trades] of bySeries.entries()) {
      const weights = computeWeights(id, trades);
      totalTradesUsed += trades.length;

      trades.forEach((tr, ti) => {
        const w = weights[ti];
        sectorWeightAccum.set(tr.pair.sector, (sectorWeightAccum.get(tr.pair.sector) ?? 0) + w);
        totalWeightObs += w;
        if (tr.marginBreach) totalBreachTrades++;
        if (tr.minFreeCashPctOfE < minFreeCashPct) minFreeCashPct = tr.minFreeCashPctOfE;

        if (tr.breakevenBpsCStar !== null) {
          weightedBreakevenNum += w * tr.breakevenBpsCStar;
          weightedBreakevenDen += w;
        }

        // Map trade's daily excess contribution (relative to its own E) weighted by w
        for (let k = 1; k < tr.daily.length; k++) {
          const prev = tr.daily[k - 1];
          const cur = tr.daily[k];
          const dExcess = (cur.cumExcessPct - prev.cumExcessPct) / 100;
          dailyExcessSum[cur.idx] += w * dExcess;
          dailySeriesWeight[cur.idx] += w;
          dailyActive[cur.idx] += 1;
          if (cur.isBreach) dailyBreaches[cur.idx] += 1;
          if (cur.freeCashPct < dailyMinCashRatio[cur.idx]) {
            dailyMinCashRatio[cur.idx] = cur.freeCashPct;
          }
        }
      });
    }

    // Build full equity curves
    let value = TOTAL_BUDGET;
    let benchValue = TOTAL_BUDGET;
    let peakExcess = 0;
    let maxDrawdownPct = 0;
    const series: PortfolioDailyPoint[] = [];
    const excessArray: number[] = [];

    for (let t = minIdx; t <= maxIdx; t++) {
      const mDay = macro[t];
      const deltaDays = t === minIdx ? 0 : Math.max(1, Math.round((Date.parse(mDay.date) - Date.parse(macro[t - 1].date)) / 86400000));
      const bRet = t === minIdx ? 0 : (mDay.ruonia * deltaDays) / 365;
      // Normalize by active weight sum when overlapping series exist (prevents >100% notional reuse)
      const eRet = dailySeriesWeight[t] > 0 ? dailyExcessSum[t] / Math.max(1, dailySeriesWeight[t]) : 0;
      const dRet = bRet + eRet;

      value *= 1 + dRet;
      benchValue *= 1 + bRet;
      const cumRetPct = ((value - TOTAL_BUDGET) / TOTAL_BUDGET) * 100;
      const cumBenchPct = ((benchValue - TOTAL_BUDGET) / TOTAL_BUDGET) * 100;
      const cumExcessPct = cumRetPct - cumBenchPct;

      if (cumExcessPct > peakExcess) peakExcess = cumExcessPct;
      const dd = cumExcessPct - peakExcess;
      if (dd < maxDrawdownPct) maxDrawdownPct = dd;

      if (t > minIdx) excessArray.push(eRet);

      series.push({
        idx: t,
        date: mDay.date,
        label: mDay.label,
        value,
        benchValue,
        dailyRet: dRet * 100,
        benchDailyRet: bRet * 100,
        excessRet: eRet * 100,
        cumRetPct,
        cumBenchPct,
        cumExcessPct,
        drawdownPct: dd,
        freeCashRatioPct: dailyActive[t] > 0 ? dailyMinCashRatio[t] : 100,
        activePositions: dailyActive[t],
        marginBreachesCount: dailyBreaches[t],
      });
    }

    dailyExcessMap[id] = excessArray;

    const last = series[series.length - 1];
    const totalDaysSpan = Math.max(1, series.length);
    const annualFactor = 252 / totalDaysSpan;
    const meanEx = mean(excessArray);
    const stdEx = stdDev(excessArray, true);
    const nwSe = neweyWestMeanSe(excessArray, params.nwLag);
    const nwT = nwSe > 1e-12 ? meanEx / nwSe : 0;
    const nwP = 1 - normalCdf(nwT); // one-sided H1: E(x) > 0
    const nwPBonf = Math.min(1, nwP * 3);
    const ciHalf = 1.96 * nwSe * 252 * 100;
    const excessAnnualizedPct = last ? last.cumExcessPct * annualFactor : 0;
    const { simple, lo, ac1 } = loSharpeRatio(excessArray, 12);

    const sectorWeights = Array.from(sectorWeightAccum.entries())
      .map(([sector, w]) => ({ sector, weightPct: totalWeightObs > 0 ? (w / totalWeightObs) * 100 : 0 }))
      .sort((a, b) => b.weightPct - a.weightPct);

    portfolios[id] = {
      id,
      label: labels[id],
      totalReturnPct: last?.cumRetPct ?? 0,
      benchReturnPct: last?.cumBenchPct ?? 0,
      excessReturnPct: last?.cumExcessPct ?? 0,
      excessAnnualizedPct,
      dailyExcessMeanBps: meanEx * 10000,
      dailyExcessStdBps: stdEx * 10000,
      nwSeBps: nwSe * 10000,
      nwTStat: nwT,
      nwPValueOneSided: nwP,
      nwPValueBonferroni: nwPBonf,
      ciLowerAnnualPct: meanEx * 252 * 100 - ciHalf,
      ciUpperAnnualPct: meanEx * 252 * 100 + ciHalf,
      sharpeSimple: simple,
      sharpeLo: lo,
      autocorrLag1: ac1,
      maxDrawdownPct,
      breakevenPortfolioBps: weightedBreakevenDen > 0 ? weightedBreakevenNum / weightedBreakevenDen : null,
      activeTradesCount: totalTradesUsed,
      breachTradesCount: totalBreachTrades,
      breachSharePct: totalTradesUsed > 0 ? (totalBreachTrades / totalTradesUsed) * 100 : 0,
      minFreeCashPct,
      sectorWeights,
      series,
    };
  }

  // Pairwise comparisons (two-sided + Bonferroni ×3 + block bootstrap Ledoit-Wolf)
  const pairsList: [PortfolioId, PortfolioId][] = [
    ['IVOL', 'EW'],
    ['IVOL', 'VW'],
    ['EW', 'VW'],
  ];

  const comparisons: PairwiseComparison[] = pairsList.map(([a, b], idx) => {
    const arrA = dailyExcessMap[a];
    const arrB = dailyExcessMap[b];
    const diffArr = arrA.map((val, i) => val - (arrB[i] ?? 0));
    const mDiff = mean(diffArr);
    const seDiff = neweyWestMeanSe(diffArr, params.nwLag);
    const tStat = seDiff > 1e-12 ? mDiff / seDiff : 0;
    const pTwo = 2 * (1 - normalCdf(Math.abs(tStat)));
    const lwP = blockBootstrapSharpeDiffP(arrA, arrB, params.bootstrapBlock, params.bootstrapReps, params.seed + idx * 97);

    return {
      pair: `${a} − ${b}`,
      diffAnnualPct: mDiff * 252 * 100,
      nwTStat: tStat,
      pValueTwoSided: pTwo,
      pValueBonferroni: Math.min(1, pTwo * 3),
      sharpeDiffLo: portfolios[a].sharpeLo - portfolios[b].sharpeLo,
      lwPValue: lwP,
    };
  });

  // Sensitivity to Newey-West lag selection (5, 10, 20, 40, 60)
  const lags = [5, 10, 20, 40, 60];
  const nwLagSensitivity = lags.map((lag) => {
    const evalT = (arr: number[]) => {
      const se = neweyWestMeanSe(arr, lag);
      const t = se > 1e-12 ? mean(arr) / se : 0;
      return { t, p: Math.min(1, (1 - normalCdf(t)) * 3) };
    };
    const ew = evalT(dailyExcessMap.EW);
    const vw = evalT(dailyExcessMap.VW);
    const iv = evalT(dailyExcessMap.IVOL);
    return { lag, ewT: ew.t, vwT: vw.t, ivolT: iv.t, ewP: ew.p, vwP: vw.p, ivolP: iv.p };
  });

  return {
    portfolios,
    comparisons,
    nwLagSensitivity,
    activePoolCount: eligibleTrades.length,
  };
}

/**
 * Evaluate the 5×4 grid: additional execution costs c × margin reserve lambda.
 */
export function buildCostMarginGrid(
  trajectories: ContractTrajectory[],
  macro: MacroDay[],
  params: SimParams,
): GridCell[] {
  const execGrid: (0 | 5 | 10 | 20 | 40)[] = [0, 5, 10, 20, 40];
  const lambdaGrid: (0 | 0.5 | 1 | 2)[] = [0, 0.5, 1, 2];

  const pool =
    params.seriesFilter === 'ALL'
      ? trajectories
      : trajectories.filter((tr) => tr.series.code === params.seriesFilter);

  const cells: GridCell[] = [];
  for (const execCostBps of execGrid) {
    for (const reserveLambda of lambdaGrid) {
      const trades = pool
        .map((tr) => evaluateTrade(tr, params, macro, { overrideExecBps: execCostBps, overrideLambda: reserveLambda }))
        .filter((t) => t.entrySignalG0 > 0);
      const avgExcess = mean(trades.map((t) => t.excessAnnualPct));
      const breaches = trades.filter((t) => t.marginBreach).length;
      const breachSharePct = trades.length > 0 ? (breaches / trades.length) * 100 : 0;
      const validC = trades.filter((t) => t.breakevenBpsCStar !== null).map((t) => t.breakevenBpsCStar as number);
      cells.push({
        execCostBps,
        reserveLambda,
        excessAnnualPct: avgExcess,
        breachSharePct,
        viable: avgExcess > 0 && breachSharePct < 10,
        tradesCount: trades.length,
        avgBreakevenBps: validC.length > 0 ? mean(validC) : null,
      });
    }
  }
  return cells;
}

/**
 * Build financing mode comparison (cash vs leverage L=0.5*Q*S with borrow spread 0, 2, 5 p.p.).
 */
export function buildLeverageSensitivity(
  trajectories: ContractTrajectory[],
  macro: MacroDay[],
  params: SimParams,
): LeverageSensitivityRow[] {
  const scenarios: { label: string; mode: 'cash' | 'leverage'; spread: 0 | 2 | 5 }[] = [
    { label: 'Собственные средства (L = 0)', mode: 'cash', spread: 0 },
    { label: 'Плечо 0,5× · RUONIA + 0 п.п.', mode: 'leverage', spread: 0 },
    { label: 'Плечо 0,5× · RUONIA + 2 п.п.', mode: 'leverage', spread: 2 },
    { label: 'Плечо 0,5× · RUONIA + 5 п.п.', mode: 'leverage', spread: 5 },
  ];

  return scenarios.map((sc) => {
    const p: SimParams = { ...params, financingMode: sc.mode, borrowSpreadPp: sc.spread };
    const out = runPortfolioEngine(trajectories, macro, p);
    return {
      mode: sc.label,
      spreadPp: sc.spread,
      ewExcessAnnualPct: out.portfolios.EW.excessAnnualizedPct,
      vwExcessAnnualPct: out.portfolios.VW.excessAnnualizedPct,
      ivolExcessAnnualPct: out.portfolios.IVOL.excessAnnualizedPct,
      breachSharePct: out.portfolios.EW.breachSharePct,
      ewBreakevenBps: out.portfolios.EW.breakevenPortfolioBps,
    };
  });
}

/**
 * Simple matrix inversion via Gauss-Jordan elimination for OLS regression (small p×p).
 */
function invertMatrix(A: number[][]): number[][] | null {
  const n = A.length;
  const M = A.map((row, i) => [...row, ...Array.from({ length: n }, (_, j) => (i === j ? 1 : 0))]);

  for (let i = 0; i < n; i++) {
    let pivotRow = i;
    for (let r = i + 1; r < n; r++) {
      if (Math.abs(M[r][i]) > Math.abs(M[pivotRow][i])) pivotRow = r;
    }
    if (Math.abs(M[pivotRow][i]) < 1e-12) return null;
    if (pivotRow !== i) {
      const tmp = M[i];
      M[i] = M[pivotRow];
      M[pivotRow] = tmp;
    }
    const diag = M[i][i];
    for (let j = 0; j < 2 * n; j++) M[i][j] /= diag;
    for (let r = 0; r < n; r++) {
      if (r === i) continue;
      const factor = M[r][i];
      for (let j = 0; j < 2 * n; j++) M[r][j] -= factor * M[i][j];
    }
  }
  return M.map((row) => row.slice(n));
}

/**
 * Build panel dataset and estimate Mundlak correlated random effects model (Formula 10):
 * y_it = alpha + beta' X_{i,t-1} + gamma' Z_{t-1} + theta' bar{X}_i + delta' Sector_i + eps_it
 */
export function runMundlakPanel(
  trajectories: ContractTrajectory[],
  macro: MacroDay[],
  params: SimParams,
): PanelRegressionResult {
  const obs: PanelObservation[] = [];

  // Sample every 4th trading day inside each contract for clean panel size (~1,600–2,800 obs)
  for (const traj of trajectories) {
    if (params.seriesFilter !== 'ALL' && traj.series.code !== params.seriesFilter) continue;

    for (let offset = 1; offset < traj.days.length - 2; offset += 4) {
      const d = traj.days[offset];
      const prevD = traj.days[offset - 1];
      const isLast5Days = offset >= traj.days.length - 6;
      if (params.excludeLast5Days && isLast5Days) continue;

      const tr = evaluateTrade(traj, params, macro, { entryOffset: offset });
      const mPrev = macro[prevD.idx];

      obs.push({
        pairId: traj.pair.id,
        ticker: traj.pair.ticker,
        sector: traj.pair.sector,
        seriesCode: traj.series.code,
        entryIdx: d.idx,
        entryDate: d.date,
        yAnnualPct: Math.max(-45, Math.min(45, tr.excessAnnualPct)),
        yTermPct: Math.max(-20, Math.min(20, tr.excessTermPct)),
        rv20Pct: prevD.rv20 * 100,
        logCap: Math.log(traj.pair.marketCapBln),
        tauYears: d.tau,
        logFutVol: Math.log(1 + prevD.futVolMln),
        ruoniaPct: mPrev.ruonia * 100,
        logAggStockVol: mPrev.aggStockVolLog,
        logAggFutVol: mPrev.aggFutVolLog,
        isLast5Days,
        marginBreach: tr.marginBreach,
      });
    }
  }

  // Firm-level Mundlak means
  const firmMeans = new Map<string, { rv20: number; tau: number; logFutVol: number; count: number }>();
  for (const o of obs) {
    const fm = firmMeans.get(o.pairId) ?? { rv20: 0, tau: 0, logFutVol: 0, count: 0 };
    fm.rv20 += o.rv20Pct;
    fm.tau += o.tauYears;
    fm.logFutVol += o.logFutVol;
    fm.count += 1;
    firmMeans.set(o.pairId, fm);
  }
  firmMeans.forEach((fm) => {
    fm.rv20 /= fm.count;
    fm.tau /= fm.count;
    fm.logFutVol /= fm.count;
  });

  const sectorList: SectorName[] = [
    'Нефть и газ',
    'Металлургия',
    'ИТ и телеком',
    'Потребительский',
    'Электроэнергетика',
    'Химия и удобрения',
    'Транспорт',
  ]; // 'Финансы' is reference category

  // Design matrix: intercept + 5 main X/Z + 3 Mundlak means + 7 sector dummies
  const termNames = [
    { key: 'intercept', label: 'Константа (α)' },
    { key: 'rv20', label: 'RV20 акции, % годовых' },
    { key: 'logCap', label: 'ln(Капитализация, млрд ₽)' },
    { key: 'tau', label: 'Срок до экспирации τ, лет' },
    { key: 'logFutVol', label: 'ln(1 + объём фьючерса)' },
    { key: 'ruonia', label: 'Ставка RUONIA, % годовых' },
    { key: 'm_rv20', label: 'Mundlak: ср. RV20 по акции' },
    { key: 'm_logFutVol', label: 'Mundlak: ср. ln(объём фьючерса)' },
    ...sectorList.map((s) => ({ key: `sec_${s}`, label: `Отрасль: ${s}` })),
  ];

  const k = termNames.length;
  const n = obs.length;
  if (n <= k + 5) {
    return {
      nObs: n,
      nFirms: 0,
      nDates: 0,
      r2: 0,
      adjR2: 0,
      meanDepVar: 0,
      coefs: [],
      sectorDummies: [],
      observations: obs,
    };
  }

  const X: number[][] = new Array(n);
  const y: number[] = new Array(n);

  for (let i = 0; i < n; i++) {
    const o = obs[i];
    const fm = firmMeans.get(o.pairId)!;
    const row = [
      1,
      o.rv20Pct,
      o.logCap,
      o.tauYears,
      o.logFutVol,
      o.ruoniaPct,
      fm.rv20,
      fm.logFutVol,
      ...sectorList.map((s) => (o.sector === s ? 1 : 0)),
    ];
    X[i] = row;
    y[i] = o.yAnnualPct;
  }

  // Normal equations: X'X and X'y
  const XtX: number[][] = Array.from({ length: k }, () => new Array(k).fill(0));
  const Xty: number[] = new Array(k).fill(0);

  for (let i = 0; i < n; i++) {
    const xi = X[i];
    const yi = y[i];
    for (let a = 0; a < k; a++) {
      Xty[a] += xi[a] * yi;
      const xa = xi[a];
      for (let b = a; b < k; b++) {
        XtX[a][b] += xa * xi[b];
      }
    }
  }
  for (let a = 0; a < k; a++) {
    for (let b = 0; b < a; b++) XtX[a][b] = XtX[b][a];
    XtX[a][a] += 1e-8; // tiny ridge guard for numerical stability
  }

  const XtXInv = invertMatrix(XtX);
  const beta = new Array(k).fill(0);
  if (XtXInv) {
    for (let a = 0; a < k; a++) {
      let s = 0;
      for (let b = 0; b < k; b++) s += XtXInv[a][b] * Xty[b];
      beta[a] = s;
    }
  }

  const yMean = mean(y);
  const resid = new Array<number>(n);
  let rss = 0;
  let tss = 0;
  for (let i = 0; i < n; i++) {
    let pred = 0;
    for (let a = 0; a < k; a++) pred += X[i][a] * beta[a];
    resid[i] = y[i] - pred;
    rss += resid[i] ** 2;
    tss += (y[i] - yMean) ** 2;
  }
  const r2 = tss > 0 ? Math.max(0, 1 - rss / tss) : 0;
  const adjR2 = 1 - ((1 - r2) * (n - 1)) / Math.max(1, n - k);

  // Cluster-robust SE by firm (Petersen approximation)
  const clusterSums = new Map<string, number[]>();
  const uniqueDates = new Set<string>();
  for (let i = 0; i < n; i++) {
    const pid = obs[i].pairId;
    uniqueDates.add(obs[i].entryDate);
    let vec = clusterSums.get(pid);
    if (!vec) {
      vec = new Array(k).fill(0);
      clusterSums.set(pid, vec);
    }
    const r = resid[i];
    for (let a = 0; a < k; a++) vec[a] += X[i][a] * r;
  }

  const G = Math.max(2, clusterSums.size);
  const meat: number[][] = Array.from({ length: k }, () => new Array(k).fill(0));
  clusterSums.forEach((vec) => {
    for (let a = 0; a < k; a++) {
      for (let b = a; b < k; b++) {
        meat[a][b] += vec[a] * vec[b];
      }
    }
  });
  for (let a = 0; a < k; a++) {
    for (let b = 0; b < a; b++) meat[a][b] = meat[b][a];
  }

  const scale = (G / (G - 1)) * ((n - 1) / Math.max(1, n - k));
  const seCluster = new Array<number>(k).fill(0);
  if (XtXInv) {
    // diag(XtXInv * meat * XtXInv)
    const tmp: number[][] = Array.from({ length: k }, () => new Array(k).fill(0));
    for (let a = 0; a < k; a++) {
      for (let b = 0; b < k; b++) {
        let s = 0;
        for (let c = 0; c < k; c++) s += XtXInv[a][c] * meat[c][b];
        tmp[a][b] = s;
      }
    }
    for (let a = 0; a < k; a++) {
      let s = 0;
      for (let c = 0; c < k; c++) s += tmp[a][c] * XtXInv[c][a];
      seCluster[a] = Math.sqrt(Math.max(0, s * scale));
    }
  }

  const allCoefs: RegressionCoef[] = termNames.map((t, idx) => {
    const se = seCluster[idx] || 0.01;
    const tStat = beta[idx] / se;
    const pValue = 2 * (1 - normalCdf(Math.abs(tStat)));
    return {
      term: t.key,
      label: t.label,
      coef: beta[idx],
      seClustered: se,
      tStat,
      pValue,
      ciLow: beta[idx] - 1.96 * se,
      ciHigh: beta[idx] + 1.96 * se,
    };
  });

  return {
    nObs: n,
    nFirms: clusterSums.size,
    nDates: uniqueDates.size,
    r2,
    adjR2,
    meanDepVar: yMean,
    coefs: allCoefs.slice(1, 6), // Main structural regressors X & Z for forest plot
    sectorDummies: allCoefs.slice(8),
    observations: obs,
  };
}
