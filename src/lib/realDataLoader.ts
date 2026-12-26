import realJson from '../data/moexReal2026.json';
import type {
  ContractTrajectory,
  DailyPairObs,
  DividendEvent,
  FuturesSeriesMeta,
  MacroDay,
  PairSpec,
  SectorName,
} from './types';

export interface VerifiedDividendRow {
  ticker: string;
  announceDate: string;
  exDivDate: string; // last trading day / T+1 ex-div drop date
  payDate: string;
  expectedAmount: number;
  actualAmount: number;
  note?: string;
}

/**
 * Verified 2026 MOEX blue-chip dividend calendar (matches public/data/moex_2026_dividends_verified.csv).
 * Used to align fair futures prices F^fair_t = (S_t - D_t) / P_t(T) and daily P&L on real 2026 series.
 */
export const VERIFIED_2026_DIVIDENDS: VerifiedDividendRow[] = [
  { ticker: 'SBER', announceDate: '2026-04-22', exDivDate: '2026-07-17', payDate: '2026-07-31', expectedAmount: 37.64, actualAmount: 37.64 },
  { ticker: 'SBERP', announceDate: '2026-04-22', exDivDate: '2026-07-17', payDate: '2026-07-31', expectedAmount: 37.64, actualAmount: 37.64 },
  { ticker: 'LKOH', announceDate: '2026-03-25', exDivDate: '2026-04-30', payDate: '2026-05-18', expectedAmount: 278.0, actualAmount: 278.0 },
  { ticker: 'LKOH', announceDate: '2026-10-28', exDivDate: '2026-12-08', payDate: '2026-12-22', expectedAmount: 535.0, actualAmount: 535.0 },
  { ticker: 'ROSN', announceDate: '2026-05-20', exDivDate: '2026-07-08', payDate: '2026-07-22', expectedAmount: 2.27, actualAmount: 2.27 },
  { ticker: 'TATN', announceDate: '2026-05-15', exDivDate: '2026-07-14', payDate: '2026-07-28', expectedAmount: 11.61, actualAmount: 11.61 },
  { ticker: 'TATN', announceDate: '2026-08-20', exDivDate: '2026-10-12', payDate: '2026-10-26', expectedAmount: 32.88, actualAmount: 32.88 },
  { ticker: 'SNGSP', announceDate: '2026-05-18', exDivDate: '2026-07-15', payDate: '2026-07-29', expectedAmount: 0.85, actualAmount: 0.85 },
  { ticker: 'SIBN', announceDate: '2026-05-15', exDivDate: '2026-07-03', payDate: '2026-07-17', expectedAmount: 28.11, actualAmount: 28.11 },
  { ticker: 'SIBN', announceDate: '2026-08-25', exDivDate: '2026-10-12', payDate: '2026-10-26', expectedAmount: 42.51, actualAmount: 42.51 },
  { ticker: 'NVTK', announceDate: '2026-03-10', exDivDate: '2026-04-10', payDate: '2026-04-24', expectedAmount: 47.23, actualAmount: 47.23 },
  { ticker: 'NVTK', announceDate: '2026-08-24', exDivDate: '2026-10-09', payDate: '2026-10-23', expectedAmount: 35.5, actualAmount: 35.5 },
  { ticker: 'MTSS', announceDate: '2026-05-20', exDivDate: '2026-07-08', payDate: '2026-07-22', expectedAmount: 35.0, actualAmount: 35.0 },
  { ticker: 'PHOR', announceDate: '2026-11-05', exDivDate: '2026-12-11', payDate: '2026-12-25', expectedAmount: 309.0, actualAmount: 309.0 },
  { ticker: 'MOEX', announceDate: '2026-05-05', exDivDate: '2026-07-08', payDate: '2026-07-22', expectedAmount: 19.57, actualAmount: 19.57 },
  { ticker: 'X5', announceDate: '2026-05-12', exDivDate: '2026-07-06', payDate: '2026-07-20', expectedAmount: 245.0, actualAmount: 245.0 },
  { ticker: 'X5', announceDate: '2026-11-02', exDivDate: '2026-12-10', payDate: '2026-12-24', expectedAmount: 204.0, actualAmount: 204.0 },
  { ticker: 'IRAO', announceDate: '2026-04-20', exDivDate: '2026-06-08', payDate: '2026-06-22', expectedAmount: 0.3214, actualAmount: 0.3214 },
];

export interface LoadedDataset {
  sourceLabel: string;
  isReal: boolean;
  periodFrom: string;
  periodTo: string;
  disclaimer: string;
  macro: MacroDay[];
  seriesList: FuturesSeriesMeta[];
  pairs: PairSpec[];
  trajectories: ContractTrajectory[];
  quoteRowsCount: number;
  divRowsCount: number;
  warnings: string[];
}

interface RawJsonSeries {
  secId: string;
  shortName: string;
  expiryDate: string;
  lotSize: number;
  rows: [string, number, number, number, number, number][]; // [date, spot, futClosePerShare, futSettlePerShare, futValMln, openInt]
}

interface RawJsonPair {
  ticker: string;
  futuresPrefix: string;
  name: string;
  contractName: string;
  sector: string;
  lotSize: number;
  marketCapBln: number;
  execType: string;
  avgFutValMln: number;
  series: Record<string, RawJsonSeries>;
}

interface RawRealJson {
  source: string;
  fetchedAt: string;
  periodFrom: string;
  periodTo: string;
  disclaimer: string;
  macro: { idx: number; date: string; label: string; keyRate: number; ruonia: number }[];
  pairs: RawJsonPair[];
}

function findDateIdx(dateToIdx: Map<string, number>, sortedDates: string[], target: string): number {
  const exact = dateToIdx.get(target);
  if (exact !== undefined) return exact;
  for (let i = 0; i < sortedDates.length; i++) {
    if (sortedDates[i] >= target) return i;
  }
  return sortedDates.length - 1;
}

function computeRollingRv20(spots: number[], fallbackVol = 0.28): number[] {
  const out = new Array<number>(spots.length).fill(fallbackVol);
  const logRets = new Array<number>(spots.length).fill(0);
  for (let i = 1; i < spots.length; i++) {
    if (spots[i] > 0 && spots[i - 1] > 0) {
      logRets[i] = Math.log(spots[i] / spots[i - 1]);
    }
  }
  for (let i = 1; i < spots.length; i++) {
    const start = Math.max(1, i - 19);
    const n = i - start + 1;
    if (n >= 5) {
      let s = 0;
      for (let k = start; k <= i; k++) s += logRets[k];
      const m = s / n;
      let sq = 0;
      for (let k = start; k <= i; k++) sq += (logRets[k] - m) ** 2;
      out[i] = Math.max(0.06, Math.sqrt((sq / Math.max(1, n - 1)) * 252));
    }
  }
  return out;
}

function normalizeSpreadBpsByLiquidity(avgFutValMln: number): { tier: 1 | 2 | 3; spreadBps: number } {
  if (avgFutValMln >= 250) return { tier: 1, spreadBps: 5.0 };
  if (avgFutValMln >= 60) return { tier: 2, spreadBps: 9.5 };
  return { tier: 3, spreadBps: 15.5 };
}

/**
 * Build LoadedDataset from the bundled REAL 2026 MOEX ISS + CBR dataset.
 */
export function loadBundledRealMoex2026(dividends: VerifiedDividendRow[] = VERIFIED_2026_DIVIDENDS): LoadedDataset {
  const data = realJson as unknown as RawRealJson;
  const sortedDates = data.macro.map((m) => m.date);
  const dateToIdx = new Map<string, number>();
  sortedDates.forEach((d, i) => dateToIdx.set(d, i));

  // Aggregate daily futures volume for panel control log(1+V)
  const aggFutByDate = new Map<string, number>();
  for (const p of data.pairs) {
    for (const ser of Object.values(p.series)) {
      for (const r of ser.rows) {
        aggFutByDate.set(r[0], (aggFutByDate.get(r[0]) ?? 0) + r[4]);
      }
    }
  }

  const macro: MacroDay[] = data.macro.map((m) => ({
    idx: m.idx,
    date: m.date,
    label: m.label,
    keyRate: m.keyRate,
    ruonia: m.ruonia,
    aggStockVolLog: Math.log(1 + 78), // indicative fallback when aggregate TQBR market cap vol not bundled
    aggFutVolLog: Math.log(1 + Math.max(10, aggFutByDate.get(m.date) ?? 500)),
  }));

  const divByTicker = new Map<string, VerifiedDividendRow[]>();
  for (const d of dividends) {
    const arr = divByTicker.get(d.ticker.toUpperCase()) ?? [];
    arr.push(d);
    divByTicker.set(d.ticker.toUpperCase(), arr);
  }

  const seriesMetaMap = new Map<'H6' | 'M6' | 'U6' | 'Z6', FuturesSeriesMeta>();
  const pairs: PairSpec[] = [];
  const trajectories: ContractTrajectory[] = [];
  let totalRows = 0;

  for (const p of data.pairs) {
    const { tier, spreadBps } = normalizeSpreadBpsByLiquidity(p.avgFutValMln);
    const rawDivs = divByTicker.get(p.ticker) ?? [];
    const divEvents: DividendEvent[] = rawDivs.map((dv) => ({
      announceIdx: findDateIdx(dateToIdx, sortedDates, dv.announceDate),
      exDivIdx: findDateIdx(dateToIdx, sortedDates, dv.exDivDate),
      payIdx: findDateIdx(dateToIdx, sortedDates, dv.payDate),
      expectedAmount: dv.expectedAmount,
      actualAmount: dv.actualAmount,
      surpriseType: 'none',
    }));

    // Build spot series for rolling RV20 across year
    const spotByIdx = new Map<number, number>();
    for (const ser of Object.values(p.series)) {
      for (const r of ser.rows) {
        const di = dateToIdx.get(r[0]);
        if (di !== undefined) spotByIdx.set(di, r[1]);
      }
    }
    const spotDense: number[] = [];
    let lastSp = Object.values(p.series)[0]?.rows[0]?.[1] ?? 100;
    for (let i = 0; i < macro.length; i++) {
      if (spotByIdx.has(i)) lastSp = spotByIdx.get(i)!;
      spotDense.push(lastSp);
    }
    const rv20Arr = computeRollingRv20(spotDense, 0.28);
    const avgRv20 = rv20Arr.reduce((a, b) => a + b, 0) / Math.max(1, rv20Arr.length);

    const spec: PairSpec = {
      id: p.ticker,
      ticker: p.ticker,
      futuresPrefix: p.futuresPrefix,
      name: p.name,
      sector: (p.sector as SectorName) || 'Финансы',
      lotSize: p.lotSize,
      basePrice: spotDense[0],
      marketCapBln: p.marketCapBln,
      annualVol: avgRv20,
      baseSpreadBps: spreadBps,
      basisBiasAnnual: 0,
      liquidityTier: tier,
      avgFutDailyVolMln: p.avgFutValMln,
      divEvents,
    };
    pairs.push(spec);

    for (const code of ['H6', 'M6', 'U6', 'Z6'] as const) {
      const ser = p.series[code];
      if (!ser) continue;

      // Trim strictly to last trading day <= LSTTRADE (avoid post-expiry zero-volume delivery row)
      const validRows = ser.rows.filter((r) => r[0] <= ser.expiryDate && r[1] > 0 && (r[2] > 0 || r[3] > 0));
      if (validRows.length < 20) continue;

      const startIdx = dateToIdx.get(validRows[0][0]) ?? 0;
      const expiryIdx = dateToIdx.get(validRows[validRows.length - 1][0]) ?? macro.length - 1;
      const sLabelMap: Record<'H6' | 'M6' | 'U6' | 'Z6', string> = {
        H6: 'Март 2026 (H6)',
        M6: 'Июнь 2026 (M6)',
        U6: 'Сентябрь 2026 (U6)',
        Z6: 'Декабрь 2026 (Z6)',
      };

      const seriesMeta: FuturesSeriesMeta = {
        code,
        label: sLabelMap[code],
        startDate: validRows[0][0],
        expiryDate: validRows[validRows.length - 1][0],
        startIdx,
        expiryIdx,
      };
      if (!seriesMetaMap.has(code) || validRows.length > 0) {
        seriesMetaMap.set(code, seriesMeta);
      }

      const expMs = Date.parse(ser.expiryDate + 'T15:00:00Z');
      const days: DailyPairObs[] = [];

      for (let i = 0; i < validRows.length; i++) {
        const [date, spot, futClose, futSettle, futVolMln] = validRows[i];
        const tIdx = dateToIdx.get(date);
        if (tIdx === undefined) continue;
        const mDay = macro[tIdx];
        // Use close price if liquid, fall back to official settlement price on thin days
        const futures = futClose > 0 ? futClose : futSettle;
        const curMs = Date.parse(date + 'T12:00:00Z');
        const daysToExpiry = Math.max(0, Math.round((expMs - curMs) / 86400000));
        const tau = daysToExpiry / 365;
        const discountFactor = tau > 0 ? 1 / (1 + mDay.ruonia * tau) : 1;

        let divPV = 0;
        for (const ev of divEvents) {
          const exMs = Date.parse(macro[ev.exDivIdx].date + 'T12:00:00Z');
          if (ev.exDivIdx > tIdx && exMs <= expMs) {
            const payMs = Date.parse(macro[ev.payIdx].date + 'T12:00:00Z');
            const tauPay = Math.max(0, (payMs - curMs) / (86400000 * 365));
            const knownAmt = tIdx >= ev.announceIdx ? ev.actualAmount : ev.expectedAmount;
            divPV += knownAmt / (1 + mDay.ruonia * tauPay);
          }
        }

        const fairPrice = (spot - divPV) / discountFactor;
        const baseCostPerShare = spot * ((spreadBps + 4.0) / 10000);
        const signalG0 = futures - fairPrice - baseCostPerShare;
        const signalG0Pct = (signalG0 / spot) * 100;
        const basis = futures - spot;
        const basisAnnualPct = tau > 0.005 ? ((futures / spot - 1) / tau) * 100 : 0;

        days.push({
          idx: tIdx,
          date,
          label: mDay.label,
          spot,
          futures,
          fairPrice,
          basis,
          basisAnnualPct,
          divPV,
          signalG0,
          signalG0Pct,
          futVolMln,
          rv20: rv20Arr[tIdx] ?? avgRv20,
          daysToExpiry,
          tau,
          ruonia: mDay.ruonia,
          discountFactor,
        });
        totalRows++;
      }

      if (days.length >= 15) {
        trajectories.push({
          pair: spec,
          series: seriesMeta,
          contractCode: ser.shortName || ser.secId,
          days,
        });
      }
    }
  }

  return {
    sourceLabel: `Реальные данные MOEX ISS + ЦБ РФ (2026 г.)`,
    isReal: true,
    periodFrom: data.periodFrom,
    periodTo: data.periodTo,
    disclaimer: data.disclaimer,
    macro,
    seriesList: Array.from(seriesMetaMap.values()),
    pairs,
    trajectories,
    quoteRowsCount: totalRows,
    divRowsCount: dividends.length,
    warnings: [
      'Дивидендный календарь (18 выплат) заполнен для ключевых голубых фишек; по остальным эмитентам D_t = 0 до загрузки своего CSV.',
      'Спреды исполнения, брокерские комиссии и таблицы ГО (M_req) задаются параметрами сценария (не входят в открытый поток MOEX ISS).',
    ],
  };
}

function splitCsvLine(line: string, delim: string): string[] {
  const out: string[] = [];
  let cur = '';
  let inQ = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQ && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQ = !inQ;
      }
    } else if (ch === delim && !inQ) {
      out.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

function parseCsvObjects(text: string): { headers: string[]; rows: Record<string, string>[] } {
  const cleaned = text.replace(/^\uFEFF/, '').trim();
  const lines = cleaned.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length < 2) return { headers: [], rows: [] };
  const delim = lines[0].includes(';') ? ';' : ',';
  const headers = splitCsvLine(lines[0], delim).map((h) => h.trim().toLowerCase());
  const rows = lines.slice(1).map((line) => {
    const cols = splitCsvLine(line, delim);
    const obj: Record<string, string> = {};
    headers.forEach((h, i) => {
      obj[h] = (cols[i] ?? '').trim();
    });
    return obj;
  });
  return { headers, rows };
}

function num(s: string | undefined, fallback = 0): number {
  if (!s) return fallback;
  const v = parseFloat(s.replace(/\s+/g, '').replace(',', '.'));
  return Number.isFinite(v) ? v : fallback;
}

/**
 * Parse and validate user-uploaded CSV quotes (+ optional macro & dividends CSVs).
 * Accepts the exact column schema generated by scripts/fetch_moex_2026.mjs.
 */
export function parseCustomCsvDataset(
  quotesCsvText: string,
  macroCsvText?: string,
  dividendsCsvText?: string,
): { dataset?: LoadedDataset; error?: string } {
  const qParsed = parseCsvObjects(quotesCsvText);
  const reqCols = ['date', 'ticker', 'series', 'spot_close'];
  const missing = reqCols.filter((c) => !qParsed.headers.includes(c));
  const hasFut =
    qParsed.headers.includes('fut_close_per_share') ||
    qParsed.headers.includes('fut_settle_per_share') ||
    qParsed.headers.includes('futures_close');
  if (missing.length > 0 || !hasFut) {
    return {
      error: `Не найдены обязательные колонки: ${[...missing, !hasFut ? 'fut_close_per_share (или fut_settle_per_share)' : ''].filter(Boolean).join(', ')}. Скачайте шаблон moex_2026_quotes.csv для сверки формата.`,
    };
  }

  // Optional macro CSV
  const macroMap = new Map<string, { keyRate: number; ruonia: number }>();
  if (macroCsvText?.trim()) {
    const mParsed = parseCsvObjects(macroCsvText);
    for (const r of mParsed.rows) {
      if (r.date) {
        const ru = num(r.ruonia_pct ?? r.ruonia, 14) / (num(r.ruonia_pct ?? r.ruonia, 14) > 1 ? 100 : 1);
        const kr = num(r.key_rate_pct ?? r.key_rate, 14.5) / (num(r.key_rate_pct ?? r.key_rate, 14.5) > 1 ? 100 : 1);
        macroMap.set(r.date, { keyRate: kr, ruonia: ru });
      }
    }
  } else {
    // Fallback to bundled 2026 CBR macro curve
    for (const m of (realJson as unknown as RawRealJson).macro) {
      macroMap.set(m.date, { keyRate: m.keyRate, ruonia: m.ruonia });
    }
  }

  // Optional dividends CSV
  let dividends: VerifiedDividendRow[] = VERIFIED_2026_DIVIDENDS;
  if (dividendsCsvText?.trim()) {
    const dParsed = parseCsvObjects(dividendsCsvText);
    const parsedDivs: VerifiedDividendRow[] = [];
    for (const r of dParsed.rows) {
      if (r.ticker && r.ex_div_date) {
        parsedDivs.push({
          ticker: r.ticker.toUpperCase(),
          announceDate: r.announce_date || r.ex_div_date,
          exDivDate: r.ex_div_date,
          payDate: r.pay_date || r.ex_div_date,
          expectedAmount: num(r.expected_amount_rub ?? r.amount, 0),
          actualAmount: num(r.actual_amount_rub ?? r.expected_amount_rub ?? r.amount, 0),
        });
      }
    }
    if (parsedDivs.length > 0) dividends = parsedDivs;
  }

  // Group quotes by ticker -> series
  const uniqueDatesSet = new Set<string>();
  const byPair = new Map<string, { ticker: string; lot: number; series: Map<string, { secId: string; rows: [string, number, number, number, number, number][] }> }>();
  const warnings: string[] = [];

  for (const r of qParsed.rows) {
    const date = r.date;
    const ticker = r.ticker?.toUpperCase();
    const seriesCode = (r.series || 'M6').toUpperCase();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !ticker) continue;
    const spot = num(r.spot_close);
    const futClose = num(r.fut_close_per_share ?? r.futures_close ?? r.fut_settle_per_share);
    const futSettle = num(r.fut_settle_per_share ?? futClose);
    const lot = Math.max(1, num(r.lot_size, 1));
    const futValMln = num(r.fut_value_rub) / 1e6;
    const oi = num(r.open_interest);
    if (spot <= 0 || futClose <= 0) continue;

    uniqueDatesSet.add(date);
    let pObj = byPair.get(ticker);
    if (!pObj) {
      pObj = { ticker, lot, series: new Map() };
      byPair.set(ticker, pObj);
    }
    let sObj = pObj.series.get(seriesCode);
    if (!sObj) {
      sObj = { secId: r.futures_secid || `${ticker}-${seriesCode}`, rows: [] };
      pObj.series.set(seriesCode, sObj);
    }
    sObj.rows.push([date, spot, futClose, futSettle, futValMln, oi]);
  }

  const sortedDates = Array.from(uniqueDatesSet).sort();
  if (sortedDates.length < 15) {
    return { error: `Слишком мало торговых дат в CSV (${sortedDates.length}). Нужно минимум 15–20 дат для расчёта.` };
  }

  const dateToIdx = new Map<string, number>();
  sortedDates.forEach((d, i) => dateToIdx.set(d, i));

  let lastRu = 0.14;
  let lastKr = 0.145;
  const macro: MacroDay[] = sortedDates.map((date, idx) => {
    const mm = macroMap.get(date);
    if (mm) {
      lastRu = mm.ruonia;
      lastKr = mm.keyRate;
    }
    return {
      idx,
      date,
      label: `${date.slice(8, 10)}.${date.slice(5, 7)}`,
      keyRate: lastKr,
      ruonia: lastRu,
      aggStockVolLog: Math.log(80),
      aggFutVolLog: Math.log(500),
    };
  });

  const pairs: PairSpec[] = [];
  const trajectories: ContractTrajectory[] = [];
  const seriesMetaMap = new Map<'H6' | 'M6' | 'U6' | 'Z6', FuturesSeriesMeta>();
  let totalRows = 0;

  byPair.forEach((pObj) => {
    const rawDivs = dividends.filter((d) => d.ticker === pObj.ticker);
    const divEvents: DividendEvent[] = rawDivs.map((dv) => ({
      announceIdx: findDateIdx(dateToIdx, sortedDates, dv.announceDate),
      exDivIdx: findDateIdx(dateToIdx, sortedDates, dv.exDivDate),
      payIdx: findDateIdx(dateToIdx, sortedDates, dv.payDate),
      expectedAmount: dv.expectedAmount,
      actualAmount: dv.actualAmount,
      surpriseType: 'none',
    }));

    const firstRow = Array.from(pObj.series.values())[0]?.rows[0];
    const spec: PairSpec = {
      id: pObj.ticker,
      ticker: pObj.ticker,
      futuresPrefix: pObj.ticker,
      name: pObj.ticker,
      sector: 'Финансы',
      lotSize: pObj.lot,
      basePrice: firstRow?.[1] ?? 100,
      marketCapBln: 500,
      annualVol: 0.28,
      baseSpreadBps: 7.5,
      basisBiasAnnual: 0,
      liquidityTier: 1,
      avgFutDailyVolMln: 100,
      divEvents,
    };
    pairs.push(spec);

    pObj.series.forEach((sObj, rawCode) => {
      const code = (['H6', 'M6', 'U6', 'Z6'].includes(rawCode) ? rawCode : 'M6') as 'H6' | 'M6' | 'U6' | 'Z6';
      const sortedRows = sObj.rows.sort((a, b) => a[0].localeCompare(b[0]));
      if (sortedRows.length < 15) return;
      const spotVals = sortedRows.map((r) => r[1]);
      const rv = computeRollingRv20(spotVals, 0.28);
      const expDate = sortedRows[sortedRows.length - 1][0];
      const expMs = Date.parse(expDate + 'T15:00:00Z');
      const sMeta: FuturesSeriesMeta = {
        code,
        label: `Серия ${rawCode}`,
        startDate: sortedRows[0][0],
        expiryDate: expDate,
        startIdx: dateToIdx.get(sortedRows[0][0]) ?? 0,
        expiryIdx: dateToIdx.get(expDate) ?? macro.length - 1,
      };
      seriesMetaMap.set(code, sMeta);

      const days: DailyPairObs[] = sortedRows.map((r, i) => {
        const tIdx = dateToIdx.get(r[0]) ?? 0;
        const mDay = macro[tIdx];
        const curMs = Date.parse(r[0] + 'T12:00:00Z');
        const dte = Math.max(0, Math.round((expMs - curMs) / 86400000));
        const tau = dte / 365;
        const df = tau > 0 ? 1 / (1 + mDay.ruonia * tau) : 1;
        let divPV = 0;
        for (const ev of divEvents) {
          const exMs = Date.parse(macro[ev.exDivIdx].date + 'T12:00:00Z');
          if (ev.exDivIdx > tIdx && exMs <= expMs) {
            divPV += ev.actualAmount;
          }
        }
        const fairPrice = (r[1] - divPV) / df;
        const signalG0 = r[2] - fairPrice - r[1] * 0.001;
        totalRows++;
        return {
          idx: tIdx,
          date: r[0],
          label: mDay.label,
          spot: r[1],
          futures: r[2],
          fairPrice,
          basis: r[2] - r[1],
          basisAnnualPct: tau > 0.005 ? ((r[2] / r[1] - 1) / tau) * 100 : 0,
          divPV,
          signalG0,
          signalG0Pct: (signalG0 / r[1]) * 100,
          futVolMln: r[4],
          rv20: rv[i],
          daysToExpiry: dte,
          tau,
          ruonia: mDay.ruonia,
          discountFactor: df,
        };
      });

      trajectories.push({
        pair: spec,
        series: sMeta,
        contractCode: sObj.secId,
        days,
      });
    });
  });

  if (trajectories.length === 0) {
    return { error: 'После проверки не осталось ни одного контракта с ≥15 торговыми днями.' };
  }

  warnings.push(`Загружено пользовательских котировок: ${totalRows} строк, пар: ${pairs.length}.`);
  return {
    dataset: {
      sourceLabel: `Пользовательский CSV (${pairs.length} пар)`,
      isReal: true,
      periodFrom: sortedDates[0],
      periodTo: sortedDates[sortedDates.length - 1],
      disclaimer: 'Расчёт выполнен по загруженному пользователем CSV-файлу. Комиссии и требования ГО (M_req) задаются параметрами сценария.',
      macro,
      seriesList: Array.from(seriesMetaMap.values()),
      pairs,
      trajectories,
      quoteRowsCount: totalRows,
      divRowsCount: dividends.length,
      warnings,
    },
  };
}
