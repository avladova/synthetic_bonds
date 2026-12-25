import { createNormalRng, createRng } from './prng';
import type {
  CaseArchetypeInfo,
  ContractTrajectory,
  DailyPairObs,
  FuturesSeriesMeta,
  MacroDay,
  PairSpec,
  SectorName,
} from './types';

/**
 * Generate MOEX 2026 trading calendar (250 business days, excluding major Russian holidays).
 * Key rate trajectory anchored to Bank of Russia 2026 decisions:
 * 16.00% (Jan–15 Feb) -> 15.50% (16 Feb) -> 15.00% (23 Mar) -> 14.50% (27 Apr)
 * -> 14.25% (22 Jun) -> 14.00% (27 Jul – Dec 2026).
 */
export function buildMacro2026(seed: number): MacroDay[] {
  const rng = createRng(seed ^ 0x202601);
  const randn = createNormalRng(rng);
  const holidays = new Set([
    '2026-01-01',
    '2026-01-02',
    '2026-01-05',
    '2026-01-06',
    '2026-01-07',
    '2026-01-08',
    '2026-01-09',
    '2026-02-23',
    '2026-03-09',
    '2026-05-01',
    '2026-05-11',
    '2026-06-12',
    '2026-11-04',
    '2026-12-31',
  ]);

  const days: MacroDay[] = [];
  const d = new Date('2026-01-05T12:00:00Z');
  let ruoniaNoise = 0;

  while (d.getUTCFullYear() === 2026) {
    const dow = d.getUTCDay();
    const iso = d.toISOString().slice(0, 10);
    if (dow !== 0 && dow !== 6 && !holidays.has(iso)) {
      let keyRate = 0.16;
      if (iso >= '2026-02-16') keyRate = 0.155;
      if (iso >= '2026-03-23') keyRate = 0.15;
      if (iso >= '2026-04-27') keyRate = 0.145;
      if (iso >= '2026-06-22') keyRate = 0.1425;
      if (iso >= '2026-07-27') keyRate = 0.14;

      // Mean-reverting spread around key rate - 22 bps (realistic RUONIA band)
      ruoniaNoise = 0.85 * ruoniaNoise + 0.0008 * randn();
      const monthDay = Number(iso.slice(8, 10));
      const taxPeak = monthDay >= 25 && monthDay <= 28 ? 0.0018 : 0;
      const ruonia = Math.max(keyRate - 0.009, Math.min(keyRate + 0.004, keyRate - 0.0022 + ruoniaNoise + taxPeak));

      const dd = iso.slice(8, 10);
      const mm = iso.slice(5, 7);
      const aggStockVolLog = Math.log(82 + 24 * Math.abs(randn()) + (iso >= '2026-05-01' && iso <= '2026-07-15' ? 12 : 0));
      const aggFutVolLog = Math.log(28 + 9 * Math.abs(randn()));

      days.push({
        idx: days.length,
        date: iso,
        label: `${dd}.${mm}`,
        keyRate,
        ruonia,
        aggStockVolLog,
        aggFutVolLog,
      });
    }
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return days;
}

export function buildQuarterlySeries(macro: MacroDay[]): FuturesSeriesMeta[] {
  const findClosest = (target: string) => {
    let best = 0;
    for (let i = 0; i < macro.length; i++) {
      if (macro[i].date <= target) best = i;
    }
    return best;
  };

  const h6Exp = findClosest('2026-03-19');
  const m6Exp = findClosest('2026-06-18');
  const u6Exp = findClosest('2026-09-17');
  const z6Exp = findClosest('2026-12-17');

  return [
    {
      code: 'H6',
      label: 'Март 2026 (H6)',
      startDate: macro[0].date,
      expiryDate: macro[h6Exp].date,
      startIdx: 0,
      expiryIdx: h6Exp,
    },
    {
      code: 'M6',
      label: 'Июнь 2026 (M6)',
      startDate: macro[Math.max(0, h6Exp - 5)].date,
      expiryDate: macro[m6Exp].date,
      startIdx: Math.max(0, h6Exp - 5),
      expiryIdx: m6Exp,
    },
    {
      code: 'U6',
      label: 'Сентябрь 2026 (U6)',
      startDate: macro[Math.max(0, m6Exp - 5)].date,
      expiryDate: macro[u6Exp].date,
      startIdx: Math.max(0, m6Exp - 5),
      expiryIdx: u6Exp,
    },
    {
      code: 'Z6',
      label: 'Декабрь 2026 (Z6)',
      startDate: macro[Math.max(0, u6Exp - 5)].date,
      expiryDate: macro[z6Exp].date,
      startIdx: Math.max(0, u6Exp - 5),
      expiryIdx: z6Exp,
    },
  ];
}

interface RawPairSeed {
  ticker: string;
  futuresPrefix: string;
  name: string;
  sector: SectorName;
  lot: number;
  price: number;
  capBln: number;
  vol: number;
  spreadBps: number;
  basisBias: number; // annual structural premium over RUONIA
  tier: 1 | 2 | 3;
  futVolMln: number;
  divYield: number; // annual approx
  divWindow?: 'spring' | 'summer' | 'autumn' | 'dual' | 'none';
}

const RAW_48_PAIRS: RawPairSeed[] = [
  // Финансы (8)
  { ticker: 'SBER', futuresPrefix: 'SBRF', name: 'Сбербанк (ао)', sector: 'Финансы', lot: 100, price: 308, capBln: 6960, vol: 0.21, spreadBps: 3.5, basisBias: 0.024, tier: 1, futVolMln: 18500, divYield: 0.115, divWindow: 'spring' },
  { ticker: 'SBERP', futuresPrefix: 'SBPR', name: 'Сбербанк (ап)', sector: 'Финансы', lot: 100, price: 305, capBln: 305, vol: 0.22, spreadBps: 5.0, basisBias: 0.021, tier: 1, futVolMln: 2100, divYield: 0.116, divWindow: 'spring' },
  { ticker: 'VTBR', futuresPrefix: 'VTBR', name: 'Банк ВТБ', sector: 'Финансы', lot: 100, price: 94, capBln: 505, vol: 0.34, spreadBps: 7.5, basisBias: 0.032, tier: 1, futVolMln: 4200, divYield: 0.0, divWindow: 'none' },
  { ticker: 'T', futuresPrefix: 'T', name: 'Т-Технологии', sector: 'Финансы', lot: 1, price: 3180, capBln: 850, vol: 0.32, spreadBps: 6.0, basisBias: 0.029, tier: 1, futVolMln: 5400, divYield: 0.045, divWindow: 'dual' },
  { ticker: 'MOEX', futuresPrefix: 'MOEX', name: 'Московская биржа', sector: 'Финансы', lot: 100, price: 214, capBln: 488, vol: 0.25, spreadBps: 6.5, basisBias: 0.018, tier: 1, futVolMln: 1750, divYield: 0.088, divWindow: 'spring' },
  { ticker: 'BSPB', futuresPrefix: 'BSPB', name: 'Банк Санкт-Петербург', sector: 'Финансы', lot: 10, price: 372, capBln: 165, vol: 0.28, spreadBps: 11.0, basisBias: 0.014, tier: 2, futVolMln: 480, divYield: 0.125, divWindow: 'dual' },
  { ticker: 'CBOM', futuresPrefix: 'CBOM', name: 'МКБ', sector: 'Финансы', lot: 1000, price: 9.8, capBln: 325, vol: 0.26, spreadBps: 16.0, basisBias: 0.006, tier: 3, futVolMln: 140, divYield: 0.0, divWindow: 'none' },
  { ticker: 'SVCB', futuresPrefix: 'SVCB', name: 'Совкомбанк', sector: 'Финансы', lot: 100, price: 15.6, capBln: 322, vol: 0.31, spreadBps: 10.5, basisBias: 0.016, tier: 2, futVolMln: 560, divYield: 0.055, divWindow: 'summer' },

  // Нефть и газ (8)
  { ticker: 'LKOH', futuresPrefix: 'LKOH', name: 'ЛУКОЙЛ', sector: 'Нефть и газ', lot: 1, price: 7020, capBln: 4860, vol: 0.22, spreadBps: 4.0, basisBias: 0.022, tier: 1, futVolMln: 7900, divYield: 0.142, divWindow: 'dual' },
  { ticker: 'GAZP', futuresPrefix: 'GAZR', name: 'Газпром', sector: 'Нефть и газ', lot: 100, price: 142, capBln: 3360, vol: 0.33, spreadBps: 4.5, basisBias: 0.036, tier: 1, futVolMln: 15200, divYield: 0.04, divWindow: 'summer' },
  { ticker: 'ROSN', futuresPrefix: 'ROSN', name: 'Роснефть', sector: 'Нефть и газ', lot: 100, price: 548, capBln: 5810, vol: 0.23, spreadBps: 5.5, basisBias: 0.019, tier: 1, futVolMln: 3900, divYield: 0.095, divWindow: 'dual' },
  { ticker: 'NVTK', futuresPrefix: 'NVTK', name: 'НОВАТЭК', sector: 'Нефть и газ', lot: 10, price: 1090, capBln: 3310, vol: 0.28, spreadBps: 6.5, basisBias: 0.026, tier: 1, futVolMln: 2800, divYield: 0.072, divWindow: 'dual' },
  { ticker: 'SIBN', futuresPrefix: 'SIBN', name: 'Газпром нефть', sector: 'Нефть и газ', lot: 100, price: 625, capBln: 2960, vol: 0.24, spreadBps: 8.5, basisBias: 0.015, tier: 2, futVolMln: 920, divYield: 0.128, divWindow: 'dual' },
  { ticker: 'TATN', futuresPrefix: 'TATN', name: 'Татнефть (ао)', sector: 'Нефть и газ', lot: 10, price: 678, capBln: 1475, vol: 0.24, spreadBps: 6.5, basisBias: 0.017, tier: 1, futVolMln: 1950, divYield: 0.125, divWindow: 'dual' },
  { ticker: 'SNGS', futuresPrefix: 'SNGS', name: 'Сургутнефтегаз (ао)', sector: 'Нефть и газ', lot: 1000, price: 26.8, capBln: 958, vol: 0.29, spreadBps: 8.5, basisBias: 0.020, tier: 2, futVolMln: 1120, divYield: 0.035, divWindow: 'summer' },
  { ticker: 'SNGSP', futuresPrefix: 'SNGR', name: 'Сургутнефтегаз (ап)', sector: 'Нефть и газ', lot: 1000, price: 58.2, capBln: 448, vol: 0.27, spreadBps: 7.5, basisBias: 0.023, tier: 2, futVolMln: 1840, divYield: 0.145, divWindow: 'summer' },

  // Металлургия (8)
  { ticker: 'GMKN', futuresPrefix: 'GMKN', name: 'ГМК Норникель', sector: 'Металлургия', lot: 10, price: 126, capBln: 1930, vol: 0.29, spreadBps: 6.0, basisBias: 0.025, tier: 1, futVolMln: 3100, divYield: 0.075, divWindow: 'spring' },
  { ticker: 'PLZL', futuresPrefix: 'PLZL', name: 'Полюс', sector: 'Металлургия', lot: 1, price: 1620, capBln: 2205, vol: 0.27, spreadBps: 7.0, basisBias: 0.024, tier: 1, futVolMln: 2450, divYield: 0.068, divWindow: 'summer' },
  { ticker: 'CHMF', futuresPrefix: 'CHMF', name: 'Северсталь', sector: 'Металлургия', lot: 10, price: 1295, capBln: 1085, vol: 0.26, spreadBps: 7.5, basisBias: 0.016, tier: 1, futVolMln: 1680, divYield: 0.118, divWindow: 'dual' },
  { ticker: 'NLMK', futuresPrefix: 'NLMK', name: 'НЛМК', sector: 'Металлургия', lot: 100, price: 148, capBln: 887, vol: 0.28, spreadBps: 8.5, basisBias: 0.014, tier: 2, futVolMln: 1180, divYield: 0.105, divWindow: 'spring' },
  { ticker: 'MAGN', futuresPrefix: 'MAGN', name: 'ММК', sector: 'Металлургия', lot: 100, price: 39.4, capBln: 440, vol: 0.29, spreadBps: 9.0, basisBias: 0.012, tier: 2, futVolMln: 890, divYield: 0.095, divWindow: 'summer' },
  { ticker: 'ALRS', futuresPrefix: 'ALRS', name: 'АЛРОСА', sector: 'Металлургия', lot: 100, price: 57.5, capBln: 423, vol: 0.30, spreadBps: 9.5, basisBias: 0.015, tier: 2, futVolMln: 1050, divYield: 0.062, divWindow: 'summer' },
  { ticker: 'RUAL', futuresPrefix: 'RUAL', name: 'РУСАЛ', sector: 'Металлургия', lot: 100, price: 38.2, capBln: 580, vol: 0.34, spreadBps: 10.5, basisBias: 0.019, tier: 2, futVolMln: 760, divYield: 0.0, divWindow: 'none' },
  { ticker: 'MTLR', futuresPrefix: 'MTLR', name: 'Мечел (ао)', sector: 'Металлургия', lot: 100, price: 118, capBln: 49, vol: 0.44, spreadBps: 15.0, basisBias: 0.008, tier: 3, futVolMln: 620, divYield: 0.0, divWindow: 'none' },

  // ИТ и телеком (7)
  { ticker: 'YDEX', futuresPrefix: 'YDEX', name: 'Яндекс', sector: 'ИТ и телеком', lot: 1, price: 4250, capBln: 1610, vol: 0.31, spreadBps: 5.5, basisBias: 0.031, tier: 1, futVolMln: 4850, divYield: 0.038, divWindow: 'dual' },
  { ticker: 'MTSS', futuresPrefix: 'MTSS', name: 'МТС', sector: 'ИТ и телеком', lot: 10, price: 238, capBln: 475, vol: 0.25, spreadBps: 8.5, basisBias: 0.012, tier: 2, futVolMln: 840, divYield: 0.145, divWindow: 'summer' },
  { ticker: 'RTKM', futuresPrefix: 'RTKM', name: 'Ростелеком (ао)', sector: 'ИТ и телеком', lot: 100, price: 71.5, capBln: 235, vol: 0.27, spreadBps: 11.5, basisBias: 0.009, tier: 2, futVolMln: 420, divYield: 0.082, divWindow: 'autumn' },
  { ticker: 'POSI', futuresPrefix: 'POSI', name: 'Positive Technologies', sector: 'ИТ и телеком', lot: 1, price: 1780, capBln: 117, vol: 0.39, spreadBps: 12.5, basisBias: 0.014, tier: 2, futVolMln: 580, divYield: 0.032, divWindow: 'spring' },
  { ticker: 'HEAD', futuresPrefix: 'HEAD', name: 'Хэдхантер', sector: 'ИТ и телеком', lot: 1, price: 3790, capBln: 192, vol: 0.33, spreadBps: 13.0, basisBias: 0.011, tier: 2, futVolMln: 390, divYield: 0.112, divWindow: 'autumn' },
  { ticker: 'VKCO', futuresPrefix: 'VKCO', name: 'ВК', sector: 'ИТ и телеком', lot: 10, price: 342, capBln: 75, vol: 0.43, spreadBps: 14.0, basisBias: 0.007, tier: 3, futVolMln: 440, divYield: 0.0, divWindow: 'none' },
  { ticker: 'ASTR', futuresPrefix: 'ASTR', name: 'Группа Астра', sector: 'ИТ и телеком', lot: 10, price: 472, capBln: 99, vol: 0.36, spreadBps: 15.0, basisBias: 0.009, tier: 3, futVolMln: 260, divYield: 0.025, divWindow: 'summer' },

  // Потребительский (6)
  { ticker: 'X5', futuresPrefix: 'X5', name: 'Корпоративный центр ИКС 5', sector: 'Потребительский', lot: 1, price: 3110, capBln: 845, vol: 0.25, spreadBps: 7.5, basisBias: 0.020, tier: 1, futVolMln: 1320, divYield: 0.118, divWindow: 'spring' },
  { ticker: 'MGNT', futuresPrefix: 'MGNT', name: 'Магнит', sector: 'Потребительский', lot: 1, price: 5190, capBln: 528, vol: 0.28, spreadBps: 9.0, basisBias: 0.013, tier: 2, futVolMln: 740, divYield: 0.088, divWindow: 'summer' },
  { ticker: 'OZON', futuresPrefix: 'OZON', name: 'Озон', sector: 'Потребительский', lot: 1, price: 3920, capBln: 848, vol: 0.37, spreadBps: 9.5, basisBias: 0.025, tier: 2, futVolMln: 1480, divYield: 0.0, divWindow: 'none' },
  { ticker: 'AFKS', futuresPrefix: 'AFKS', name: 'АФК Система', sector: 'Потребительский', lot: 100, price: 16.8, capBln: 162, vol: 0.42, spreadBps: 19.5, basisBias: 0.005, tier: 3, futVolMln: 510, divYield: 0.03, divWindow: 'summer' },
  { ticker: 'SGZH', futuresPrefix: 'SGZH', name: 'Сегежа Групп', sector: 'Потребительский', lot: 1000, price: 1.85, capBln: 29, vol: 0.49, spreadBps: 24.0, basisBias: 0.002, tier: 3, futVolMln: 220, divYield: 0.0, divWindow: 'none' },
  { ticker: 'BELU', futuresPrefix: 'BELU', name: 'НоваБев Групп', sector: 'Потребительский', lot: 1, price: 525, capBln: 68, vol: 0.34, spreadBps: 16.5, basisBias: 0.006, tier: 3, futVolMln: 185, divYield: 0.095, divWindow: 'autumn' },

  // Электроэнергетика (4)
  { ticker: 'IRAO', futuresPrefix: 'IRAO', name: 'Интер РАО', sector: 'Электроэнергетика', lot: 1000, price: 3.92, capBln: 409, vol: 0.24, spreadBps: 9.5, basisBias: 0.014, tier: 2, futVolMln: 520, divYield: 0.092, divWindow: 'spring' },
  { ticker: 'HYDR', futuresPrefix: 'HYDR', name: 'РусГидро', sector: 'Электроэнергетика', lot: 1000, price: 0.56, capBln: 246, vol: 0.25, spreadBps: 14.0, basisBias: 0.008, tier: 3, futVolMln: 260, divYield: 0.0, divWindow: 'none' },
  { ticker: 'FEES', futuresPrefix: 'FEES', name: 'ФСК — Россети', sector: 'Электроэнергетика', lot: 10000, price: 0.088, capBln: 262, vol: 0.27, spreadBps: 15.0, basisBias: 0.007, tier: 3, futVolMln: 195, divYield: 0.0, divWindow: 'none' },
  { ticker: 'MSNG', futuresPrefix: 'MSNG', name: 'Мосэнерго', sector: 'Электроэнергетика', lot: 1000, price: 2.38, capBln: 94, vol: 0.28, spreadBps: 17.5, basisBias: 0.005, tier: 3, futVolMln: 110, divYield: 0.085, divWindow: 'summer' },

  // Химия и удобрения (4)
  { ticker: 'PHOR', futuresPrefix: 'PHOR', name: 'ФосАгро', sector: 'Химия и удобрения', lot: 1, price: 6420, capBln: 831, vol: 0.24, spreadBps: 8.5, basisBias: 0.016, tier: 2, futVolMln: 860, divYield: 0.082, divWindow: 'dual' },
  { ticker: 'AKRN', futuresPrefix: 'AKRN', name: 'Акрон', sector: 'Химия и удобрения', lot: 1, price: 18450, capBln: 678, vol: 0.22, spreadBps: 13.5, basisBias: 0.010, tier: 3, futVolMln: 165, divYield: 0.042, divWindow: 'spring' },
  { ticker: 'NKNC', futuresPrefix: 'NKNC', name: 'Нижнекамскнефтехим', sector: 'Химия и удобрения', lot: 10, price: 96, capBln: 154, vol: 0.29, spreadBps: 16.0, basisBias: 0.006, tier: 3, futVolMln: 120, divYield: 0.055, divWindow: 'summer' },
  { ticker: 'KAZT', futuresPrefix: 'KAZT', name: 'КуйбышевАзот', sector: 'Химия и удобрения', lot: 10, price: 512, capBln: 121, vol: 0.31, spreadBps: 18.0, basisBias: 0.004, tier: 3, futVolMln: 95, divYield: 0.058, divWindow: 'spring' },

  // Транспорт (3)
  { ticker: 'AFLT', futuresPrefix: 'AFLT', name: 'Аэрофлот', sector: 'Транспорт', lot: 100, price: 64.5, capBln: 256, vol: 0.33, spreadBps: 9.0, basisBias: 0.021, tier: 2, futVolMln: 1150, divYield: 0.05, divWindow: 'summer' },
  { ticker: 'FLOT', futuresPrefix: 'FLOT', name: 'Совкомфлот', sector: 'Транспорт', lot: 100, price: 98.4, capBln: 233, vol: 0.31, spreadBps: 10.0, basisBias: 0.015, tier: 2, futVolMln: 680, divYield: 0.115, divWindow: 'summer' },
  { ticker: 'NMTP', futuresPrefix: 'NMTP', name: 'НМТП', sector: 'Транспорт', lot: 100, price: 9.65, capBln: 186, vol: 0.29, spreadBps: 14.5, basisBias: 0.009, tier: 3, futVolMln: 230, divYield: 0.088, divWindow: 'summer' },
];

export const CASE_ARCHETYPES: CaseArchetypeInfo[] = [
  {
    id: 'profitable',
    shortTitle: 'Выгодный кейс',
    title: 'Устойчивое контанго и достаточный резерв ликвидности',
    ticker: 'SBER',
    seriesCode: 'M6',
    summary:
      'Высокий спрос на длинное плечо формирует устойчивую премию сверх справедливой цены переноса. Предсказуемый дивиденд, узкий спред исполнения и резерв B = M_req позволяют удержать позицию до экспирации с положительной избыточной доходностью к RUONIA.',
    recommendedLambda: 1,
    recommendedExecBps: 5,
    recommendedMode: 'cash',
    recommendedSpreadPp: 0,
  },
  {
    id: 'cost_drag',
    shortTitle: 'Поглощение издержками',
    title: 'Ложный положительный сигнал: спред и фандинг обнуляют премию',
    ticker: 'AFKS',
    seriesCode: 'U6',
    summary:
      'На входе расчётный сигнал G⁰ положительный, однако широкий bid/ask спред второго эшелона, добавочные затраты исполнения и повышенная ставка заёмного финансирования (RUONIA + 5 п.п.) полностью поглощают премию и выводят стратегию в убыток к денежному ориентиру.',
    recommendedLambda: 1,
    recommendedExecBps: 40,
    recommendedMode: 'leverage',
    recommendedSpreadPp: 5,
  },
  {
    id: 'dividend_shock',
    shortTitle: 'Дивидендный сюрприз',
    title: 'Пересмотр ожидаемого дивиденда и смещение стоимости переноса',
    ticker: 'GMKN',
    seriesCode: 'M6',
    summary:
      'В момент входа фьючерс выглядел переоценённым относительно консенсус-прогноза дивидендов. Внезапное сокращение выплаты на 55% снижает ожидаемый денежный поток акции, сдвигает справедливую цену вверх и ухудшает итоговый результат удержания.',
    recommendedLambda: 1,
    recommendedExecBps: 10,
    recommendedMode: 'cash',
    recommendedSpreadPp: 0,
  },
  {
    id: 'margin_call',
    shortTitle: 'Дефицит маржи',
    title: 'Прибыльная к экспирации сделка с разрывом ликвидности',
    ticker: 'YDEX',
    seriesCode: 'H6',
    summary:
      'Иллюстрация главного тезиса статьи: при резком росте акции короткий фьючерс генерирует крупный отток вариационной маржи. При λ = 0 свободный остаток уходит в минус (маржин-колл), несмотря на положительную итоговую избыточную доходность при удержании до погашения.',
    recommendedLambda: 0,
    recommendedExecBps: 5,
    recommendedMode: 'cash',
    recommendedSpreadPp: 0,
  },
];

export function buildPairUniverse(macro: MacroDay[]): PairSpec[] {
  const findIdx = (dateStr: string) => {
    let idx = macro.length - 1;
    for (let i = 0; i < macro.length; i++) {
      if (macro[i].date >= dateStr) {
        idx = i;
        break;
      }
    }
    return idx;
  };

  return RAW_48_PAIRS.map((raw, i) => {
    const divEvents = [];
    if (raw.divYield > 0 && raw.divWindow && raw.divWindow !== 'none') {
      if (raw.divWindow === 'spring' || raw.divWindow === 'dual') {
        const amt = Number(((raw.price * raw.divYield) / (raw.divWindow === 'dual' ? 2 : 1)).toFixed(2));
        const exDivIdx = findIdx('2026-05-22') + (i % 14) - 5;
        divEvents.push({
          announceIdx: Math.max(20, exDivIdx - 28),
          exDivIdx: Math.min(macro.length - 18, Math.max(30, exDivIdx)),
          payIdx: Math.min(macro.length - 5, Math.max(40, exDivIdx + 12)),
          expectedAmount: amt,
          actualAmount: amt,
          surpriseType: 'none' as const,
        });
      }
      if (raw.divWindow === 'summer') {
        const amt = Number((raw.price * raw.divYield).toFixed(2));
        const exDivIdx = findIdx('2026-07-08') + (i % 12) - 4;
        divEvents.push({
          announceIdx: Math.max(35, exDivIdx - 26),
          exDivIdx: Math.min(macro.length - 18, Math.max(45, exDivIdx)),
          payIdx: Math.min(macro.length - 5, Math.max(55, exDivIdx + 12)),
          expectedAmount: amt,
          actualAmount: amt,
          surpriseType: 'none' as const,
        });
      }
      if (raw.divWindow === 'autumn' || raw.divWindow === 'dual') {
        const amt = Number(((raw.price * raw.divYield) / (raw.divWindow === 'dual' ? 2 : 1)).toFixed(2));
        const exDivIdx = findIdx('2026-10-16') + (i % 15) - 6;
        divEvents.push({
          announceIdx: Math.max(80, exDivIdx - 26),
          exDivIdx: Math.min(macro.length - 18, Math.max(95, exDivIdx)),
          payIdx: Math.min(macro.length - 5, Math.max(110, exDivIdx + 12)),
          expectedAmount: amt,
          actualAmount: amt,
          surpriseType: 'none' as const,
        });
      }
    }

    const spec: PairSpec = {
      id: raw.ticker,
      ticker: raw.ticker,
      futuresPrefix: raw.futuresPrefix,
      name: raw.name,
      sector: raw.sector,
      lotSize: raw.lot,
      basePrice: raw.price,
      marketCapBln: raw.capBln,
      annualVol: raw.vol,
      baseSpreadBps: raw.spreadBps,
      basisBiasAnnual: raw.basisBias,
      liquidityTier: raw.tier,
      avgFutDailyVolMln: raw.futVolMln,
      divEvents,
    };

    // Configure flagship academic case archetypes
    if (raw.ticker === 'SBER') {
      spec.archetype = 'profitable';
      spec.basisBiasAnnual = 0.036;
      spec.baseSpreadBps = 3.0;
    } else if (raw.ticker === 'AFKS') {
      spec.archetype = 'cost_drag';
      spec.basisBiasAnnual = 0.015;
      spec.baseSpreadBps = 18.0;
    } else if (raw.ticker === 'GMKN') {
      spec.archetype = 'dividend_shock';
      spec.basisBiasAnnual = 0.022;
      const exIdx = findIdx('2026-05-28');
      spec.divEvents = [
        {
          announceIdx: Math.max(30, exIdx - 25),
          exDivIdx: exIdx,
          payIdx: exIdx + 11,
          expectedAmount: 11.4,
          actualAmount: 5.1, // -55% dividend surprise!
          surpriseType: 'cut',
        },
      ];
      spec.forcedDivShockInSeries = {
        series: 'M6',
        announceOffset: 24,
        newFactor: 0.45,
      };
    } else if (raw.ticker === 'YDEX') {
      spec.archetype = 'margin_call';
      spec.basisBiasAnnual = 0.044;
      spec.forcedRallyInSeries = {
        series: 'H6',
        startOffset: 10,
        endOffset: 34,
        pctMove: 0.34, // Sharp +34% rally causing heavy short futures VM outflow
      };
    }

    return spec;
  });
}

/**
 * Simulate daily spot, futures, fair price, volume, and RV20 for all 48 pairs × 4 series.
 */
export function simulateTrajectories(
  macro: MacroDay[],
  seriesList: FuturesSeriesMeta[],
  pairs: PairSpec[],
  seed: number,
): ContractTrajectory[] {
  const trajectories: ContractTrajectory[] = [];
  const marketRng = createRng(seed ^ 0x7711aa);
  const marketNormals = macro.map(() => createNormalRng(marketRng)());

  pairs.forEach((pair, pIdx) => {
    const rng = createRng((seed ^ (pIdx * 2654435761)) >>> 0);
    const randn = createNormalRng(rng);

    // Pre-generate full-year spot trajectory with dividend ex-date drops
    const spots = new Array<number>(macro.length);
    const logRets = new Array<number>(macro.length).fill(0);
    const dailyVol = pair.annualVol / Math.sqrt(252);
    const beta = pair.sector === 'Финансы' || pair.sector === 'ИТ и телеком' ? 1.05 : 0.78;
    spots[0] = pair.basePrice;

    // Optional forced rally window for margin-call archetype
    const rallySeries = pair.forcedRallyInSeries
      ? seriesList.find((s) => s.code === pair.forcedRallyInSeries!.series)
      : undefined;

    for (let t = 1; t < macro.length; t++) {
      const mShock = marketNormals[t] * 0.011 * beta;
      const iShock = randn() * dailyVol * 0.85;
      let drift = (macro[t].ruonia * 0.65) / 252;

      if (rallySeries && pair.forcedRallyInSeries) {
        const s0 = rallySeries.startIdx + pair.forcedRallyInSeries.startOffset;
        const s1 = rallySeries.startIdx + pair.forcedRallyInSeries.endOffset;
        if (t >= s0 && t <= s1) {
          drift += Math.log(1 + pair.forcedRallyInSeries.pctMove) / (s1 - s0 + 1);
        }
      }

      // Drop price on ex-dividend dates (realistic ~0.92 of gross dividend)
      let divDrop = 0;
      for (const ev of pair.divEvents) {
        if (t === ev.exDivIdx) {
          divDrop += ev.actualAmount * 0.92;
        }
      }

      const rawNext = spots[t - 1] * Math.exp(drift + mShock + iShock) - divDrop;
      spots[t] = Math.max(pair.basePrice * 0.4, rawNext);
      logRets[t] = Math.log(spots[t] / spots[t - 1]);
    }

    // Compute rolling 20-day realized volatility (annualized)
    const rv20Arr = new Array<number>(macro.length).fill(pair.annualVol);
    for (let t = 1; t < macro.length; t++) {
      const wStart = Math.max(1, t - 19);
      const count = t - wStart + 1;
      if (count >= 5) {
        let sum = 0;
        for (let k = wStart; k <= t; k++) sum += logRets[k];
        const m = sum / count;
        let sq = 0;
        for (let k = wStart; k <= t; k++) sq += (logRets[k] - m) ** 2;
        rv20Arr[t] = Math.sqrt((sq / Math.max(1, count - 1)) * 252);
      }
    }

    // Now build each quarterly futures series
    for (const series of seriesList) {
      const days: DailyPairObs[] = [];
      let mispricing = pair.basisBiasAnnual * (0.75 + 0.5 * rng());
      // Slight seasonal demand effect: H6/M6 slightly richer contango in 2026
      if (series.code === 'M6') mispricing += 0.005;
      if (series.code === 'Z6') mispricing -= 0.003;

      // Archetype fine-tuning so each case teaches cleanly
      if (pair.archetype === 'profitable' && series.code === 'M6') {
        mispricing = 0.044;
      } else if (pair.archetype === 'cost_drag' && series.code === 'U6') {
        mispricing = 0.036; // Positive signal G^0 > 0 (~+1.5-2% ann.), but crushed by c=40 bps & borrow spread +5 p.p.
      } else if (pair.archetype === 'dividend_shock' && series.code === 'M6') {
        mispricing = 0.029;
      } else if (pair.archetype === 'margin_call' && series.code === 'H6') {
        mispricing = 0.048;
      }

      const expDateMs = Date.parse(series.expiryDate + 'T15:00:00Z');
      const totalDaysInSeries = Math.max(1, series.expiryIdx - series.startIdx);

      for (let t = series.startIdx; t <= series.expiryIdx; t++) {
        const mDay = macro[t];
        const curMs = Date.parse(mDay.date + 'T12:00:00Z');
        const daysToExpiry = Math.max(0, Math.round((expDateMs - curMs) / 86400000));
        const tau = daysToExpiry / 365;
        const discountFactor = tau > 0 ? 1 / (1 + mDay.ruonia * tau) : 1;

        // Available dividend expectation at date t (no look-ahead!)
        let divPV = 0;
        for (const ev of pair.divEvents) {
          const exMs = Date.parse(macro[ev.exDivIdx].date + 'T12:00:00Z');
          if (ev.exDivIdx > t && exMs <= expDateMs) {
            const shockHappened =
              pair.forcedDivShockInSeries &&
              pair.forcedDivShockInSeries.series === series.code &&
              t >= series.startIdx + pair.forcedDivShockInSeries.announceOffset;
            const knownAmt =
              t >= ev.announceIdx || shockHappened ? ev.actualAmount : ev.expectedAmount;
            const payMs = Date.parse(macro[ev.payIdx].date + 'T12:00:00Z');
            const tauPay = Math.max(0, (payMs - curMs) / (86400000 * 365));
            divPV += knownAmt / (1 + mDay.ruonia * tauPay);
          }
        }

        const spot = spots[t];
        const fairPrice = (spot - divPV) / discountFactor;

        // Stochastic mispricing that MUST converge to 0 at expiry (physical delivery)
        const progress = (t - series.startIdx) / totalDaysInSeries;
        const convergenceFactor = tau > 0 ? Math.pow(1 - progress, 0.72) : 0;
        const volFactor = 0.35 * (rv20Arr[t] - pair.annualVol);
        mispricing = 0.90 * mispricing + 0.10 * (pair.basisBiasAnnual + volFactor) + 0.009 * randn();
        // Clamp to economically realistic Russian single-stock futures basis deviations
        const boundedMispricing = Math.max(-0.028, Math.min(0.085, mispricing));

        // Base round-trip carry costs expressed per 1 share (approx 0.06% + baseSpread)
        const baseCostPerShare = spot * ((pair.baseSpreadBps + 4.0) / 10000);

        let futures: number;
        if (t === series.expiryIdx) {
          // Convergence at physical settlement
          futures = spot;
        } else {
          // Add term-dependent premium + noise scaled by convergence
          const premiumFraction = boundedMispricing * tau * convergenceFactor + (pair.archetype === 'profitable' && series.code === 'M6' ? 0.008 * tau * (1 - progress * 0.5) : 0);
          futures = fairPrice + spot * premiumFraction;
          if (pair.archetype === 'dividend_shock' && series.code === 'M6' && pair.forcedDivShockInSeries) {
            const shockT = series.startIdx + pair.forcedDivShockInSeries.announceOffset;
            if (t >= shockT) {
              // Market initially under-prices the revised fair price gap, creating negative realized carry
              futures = Math.min(futures, fairPrice - spot * 0.008 * (1 - progress));
            }
          }
          futures = Math.max(spot * 0.72, futures);
        }

        const basis = futures - spot;
        const basisAnnualPct = tau > 0.005 ? ((futures / spot - 1) / tau) * 100 : 0;
        const signalG0 = futures - fairPrice - baseCostPerShare;
        const signalG0Pct = (signalG0 / spot) * 100;

        // Realistic futures volume: higher around roll windows and volatile days
        const rollBoost = progress < 0.15 || progress > 0.85 ? 1.55 : 1.0;
        const futVolMln = Math.max(
          5,
          pair.avgFutDailyVolMln * rollBoost * (0.65 + 0.7 * Math.abs(randn())) * (1 + Math.abs(logRets[t]) * 12),
        );

        days.push({
          idx: t,
          date: mDay.date,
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
          rv20: rv20Arr[t],
          daysToExpiry,
          tau,
          ruonia: mDay.ruonia,
          discountFactor,
        });
      }

      trajectories.push({
        pair,
        series,
        contractCode: `${pair.futuresPrefix}-${series.code === 'H6' ? '3.26' : series.code === 'M6' ? '6.26' : series.code === 'U6' ? '9.26' : '12.26'}`,
        days,
      });
    }
  });

  return trajectories;
}
