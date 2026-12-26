import React, { useEffect, useMemo, useState } from 'react';
import { CASE_ARCHETYPES } from '../lib/moexData';
import { evaluateTrade } from '../lib/engine';
import { formatRubMln, formatRuNumber, formatSignedRu } from '../lib/exportUtils';
import type {
  CaseArchetypeId,
  CaseArchetypeInfo,
  ColumnWidthPreset,
  ContractTrajectory,
  DataSourceMode,
  MacroDay,
  PairSpec,
  SimParams,
} from '../lib/types';
import { AcademicFigure } from './AcademicFigure';
import { AcademicMultiLineChart } from './SvgCharts';

interface CasesViewProps {
  macro: MacroDay[];
  pairs: PairSpec[];
  trajectories: ContractTrajectory[];
  params: SimParams;
  onApplyPreset: (patch: Partial<SimParams>) => void;
  columnWidth: ColumnWidthPreset;
  dataSource: DataSourceMode;
}

const REAL_2026_ARCHETYPES: CaseArchetypeInfo[] = [
  {
    id: 'profitable',
    shortTitle: 'Выгодный кейс',
    title: 'Реальная премия SBER-9.26 сверх RUONIA',
    ticker: 'SBER',
    seriesCode: 'U6',
    summary:
      'Фактические котировки Мосбиржи (SBER / SRU6) с учётом реального дивиденда 37,64 ₽ (отсечка 20.07.2026). Положительный входной сигнал G⁰ сохранился до экспирации 17.09.2026 без маржин-колла.',
    recommendedLambda: 1,
    recommendedExecBps: 5,
    recommendedMode: 'cash',
    recommendedSpreadPp: 0,
  },
  {
    id: 'cost_drag',
    shortTitle: 'Ложный сигнал',
    title: 'NVTK-3.26: G⁰ > 0 на входе, но убыток к RUONIA',
    ticker: 'NVTK',
    seriesCode: 'H6',
    summary:
      'На реальных торгах начала 2026 г. фьючерс NOTKM-3.26 давал умеренный положительный сигнал (+1,3% годовых), однако фактическая траектория удержания принесла отрицательную избыточную доходность к RUONIA.',
    recommendedLambda: 1,
    recommendedExecBps: 5,
    recommendedMode: 'cash',
    recommendedSpreadPp: 0,
  },
  {
    id: 'dividend_shock',
    shortTitle: 'Бэквордация',
    title: 'LKOH-6.26: отрицательный сигнал переноса',
    ticker: 'LKOH',
    seriesCode: 'M6',
    summary:
      'С учётом реальной выплаты ЛУКОЙЛа (278 ₽, отсечка 04.05.2026) рынок закладывал фьючерс значительно ниже теоретической цены переноса: стратегия «длинная акция — короткий фьючерс» заведомо невыгодна.',
    recommendedLambda: 1,
    recommendedExecBps: 5,
    recommendedMode: 'cash',
    recommendedSpreadPp: 0,
  },
  {
    id: 'margin_call',
    shortTitle: 'Дефицит маржи',
    title: 'VTBR-6.26: прибыль на погашении, но маржин-колл',
    ticker: 'VTBR',
    seriesCode: 'M6',
    summary:
      'Реальный пример ключевого тезиса статьи: контракт VB-6.26 завершает срок с положительной избыточной доходностью к RUONIA, но рост базовой акции вызывает пробитие свободного остатка кэша даже при резерве λ = 1.',
    recommendedLambda: 1,
    recommendedExecBps: 5,
    recommendedMode: 'cash',
    recommendedSpreadPp: 0,
  },
];

const VERDICT_LABEL: Record<string, string> = {
  profitable: 'Выгодная, удерживаема до экспирации',
  margin_call: 'Прибыль на погашении, но маржин-колл (неудерживаема)',
  unprofitable_costs: 'Невыгодна: премия поглощена издержками / фандингом',
  unprofitable_signal: 'Невыгодна: отрицательный входной сигнал G⁰',
  div_shock: 'Невыгодна: пересмотр дивидендного прогноза',
};

export function CasesView({
  macro,
  pairs,
  trajectories,
  params,
  onApplyPreset,
  columnWidth,
  dataSource,
}: CasesViewProps) {
  const archetypes = dataSource === 'real' ? REAL_2026_ARCHETYPES : CASE_ARCHETYPES;

  const [activeArchetype, setActiveArchetype] = useState<CaseArchetypeId | 'custom'>('profitable');
  const [selectedTicker, setSelectedTicker] = useState<string>(archetypes[0].ticker);
  const [selectedSeries, setSelectedSeries] = useState<'H6' | 'M6' | 'U6' | 'Z6'>(archetypes[0].seriesCode);

  // Sync selected pair when user toggles dataSource (Real vs Scenario vs Custom CSV)
  useEffect(() => {
    if (dataSource === 'custom_csv' && trajectories.length > 0) {
      setActiveArchetype('custom');
      setSelectedTicker(trajectories[0].pair.ticker);
      setSelectedSeries(trajectories[0].series.code);
      return;
    }
    const target = dataSource === 'real' ? REAL_2026_ARCHETYPES[0] : CASE_ARCHETYPES[0];
    setActiveArchetype(target.id);
    setSelectedTicker(target.ticker);
    setSelectedSeries(target.seriesCode);
  }, [dataSource, trajectories]);

  const handleSelectArchetype = (id: CaseArchetypeId) => {
    const info = archetypes.find((c) => c.id === id);
    if (!info) return;
    setActiveArchetype(id);
    setSelectedTicker(info.ticker);
    setSelectedSeries(info.seriesCode);
    onApplyPreset({
      reserveLambda: info.recommendedLambda,
      execCostBps: info.recommendedExecBps,
      financingMode: info.recommendedMode,
      borrowSpreadPp: info.recommendedSpreadPp,
    });
  };

  const trajectory = useMemo(() => {
    return (
      trajectories.find((t) => t.pair.ticker === selectedTicker && t.series.code === selectedSeries) ??
      trajectories.find((t) => t.pair.ticker === selectedTicker) ??
      trajectories[0]
    );
  }, [trajectories, selectedTicker, selectedSeries]);

  const trade = useMemo(() => evaluateTrade(trajectory, params, macro), [trajectory, params, macro]);

  const activeInfo =
    activeArchetype !== 'custom' && dataSource !== 'custom_csv'
      ? archetypes.find((c) => c.id === activeArchetype)
      : undefined;

  const sourceNote =
    dataSource === 'real'
      ? 'Источник: официальные дневные данные MOEX ISS (TQBR, RFUD) и ЦБ РФ (RUONIA) за 2026 г.'
      : dataSource === 'custom_csv'
        ? 'Источник: загруженный пользователем CSV-файл.'
        : 'Источник: расчёты автора по сценарной модели ММВБ (2026 г.).';

  const breachZones = useMemo(() => {
    const zones: { startIdx: number; endIdx: number; label?: string }[] = [];
    let start: number | null = null;
    trade.daily.forEach((d, i) => {
      if (d.isBreach && start === null) start = i;
      if ((!d.isBreach || i === trade.daily.length - 1) && start !== null) {
        const end = d.isBreach ? i : i - 1;
        zones.push({
          startIdx: start,
          endIdx: end,
          label: zones.length === 0 ? 'Дефицит маржи' : undefined,
        });
        start = null;
      }
    });
    return zones;
  }, [trade.daily]);

  const fig1CsvHeaders = ['Дата', 'Спот S_t (₽)', 'Фьючерс F_t (₽)', 'Справедливая F_fair (₽)', 'Базис (₽)', 'Сигнал G0 (%)'];
  const fig1CsvRows = trade.daily.map((d) => [
    d.date,
    d.spot.toFixed(2),
    d.futures.toFixed(2),
    d.fairPrice.toFixed(2),
    d.basis.toFixed(2),
    d.signalG0Pct.toFixed(3),
  ]);

  const fig2CsvHeaders = [
    'Дата',
    'Избыточная доходность к RUONIA (%)',
    'Свободный остаток (% от E)',
    'Доходность стратегии (%)',
    'Ориентир RUONIA (%)',
    'Маржин-колл',
  ];
  const fig2CsvRows = trade.daily.map((d) => [
    d.date,
    d.cumExcessPct.toFixed(4),
    d.freeCashPct.toFixed(3),
    d.cumStrategyPct.toFixed(4),
    d.cumBenchPct.toFixed(4),
    d.isBreach ? 'ДА' : 'НЕТ',
  ]);

  const archetypeComparison = useMemo(() => {
    if (dataSource === 'custom_csv') return [];
    return archetypes
      .map((info) => {
        const trObj = trajectories.find((t) => t.pair.ticker === info.ticker && t.series.code === info.seriesCode);
        if (!trObj) return null;
        const res = evaluateTrade(trObj, params, macro, {
          overrideLambda: info.recommendedLambda,
          overrideExecBps: info.recommendedExecBps,
          overrideMode: info.recommendedMode,
          overrideSpreadPp: info.recommendedSpreadPp,
        });
        return { info, res };
      })
      .filter(Boolean) as { info: CaseArchetypeInfo; res: ReturnType<typeof evaluateTrade> }[];
  }, [archetypes, trajectories, params, macro, dataSource]);

  return (
    <div className="space-y-6">
      {/* Archetype Selector + Pair Picker */}
      <div className="border-b border-[#d4d4d4] pb-5 space-y-4">
        {dataSource !== 'custom_csv' && (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
            {archetypes.map((c, idx) => {
              const active = activeArchetype === c.id;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => handleSelectArchetype(c.id)}
                  className={`text-left p-3.5 border transition-colors cursor-pointer flex flex-col justify-between gap-1.5 ${
                    active
                      ? 'border-[#0a0a0a] bg-[#0a0a0a] text-white'
                      : 'border-[#d4d4d4] bg-white text-[#0a0a0a] hover:bg-[#f7f7f7]'
                  }`}
                >
                  <div className={`text-[11px] font-mono tabular-nums ${active ? 'text-[#d4d4d4]' : 'text-[#595959]'}`}>
                    Кейс {idx + 1} · {c.ticker}-{c.seriesCode}
                  </div>
                  <div className="font-serif text-[14.5px] font-semibold leading-snug">{c.shortTitle}</div>
                  <div className={`text-[11.5px] font-sans leading-snug ${active ? 'text-[#e5e5e5]' : 'text-[#525252]'}`}>
                    λ={String(c.recommendedLambda).replace('.', ',')} · c={c.recommendedExecBps} б.п.
                    {c.recommendedMode === 'leverage' ? ` · плечо +${c.recommendedSpreadPp} п.п.` : ' · собств.'}
                  </div>
                </button>
              );
            })}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
          <p className="font-serif text-[13.5px] text-[#262626] max-w-3xl leading-relaxed">
            {activeInfo
              ? activeInfo.summary
              : `Выборка из ${pairs.length} пар ММВБ: анализируется контракт ${trade.contractCode} (${trade.pair.name}, сектор «${trade.pair.sector}») с экспирацией ${trade.expiryDate}.`}
          </p>
          <div className="no-print flex items-center gap-2 shrink-0">
            <label className="text-[11.5px] text-[#595959]">Пара:</label>
            <select
              value={selectedTicker}
              onChange={(e) => {
                setActiveArchetype('custom');
                setSelectedTicker(e.target.value);
              }}
              className="h-[30px] px-2 border border-[#d4d4d4] bg-white text-[12px] font-mono cursor-pointer focus:outline-none focus:border-[#0a0a0a]"
            >
              {pairs.map((p) => (
                <option key={p.ticker} value={p.ticker}>
                  {p.ticker} — {p.name}
                </option>
              ))}
            </select>
            <select
              value={selectedSeries}
              onChange={(e) => {
                setActiveArchetype('custom');
                setSelectedSeries(e.target.value as 'H6' | 'M6' | 'U6' | 'Z6');
              }}
              className="h-[30px] px-2 border border-[#d4d4d4] bg-white text-[12px] font-mono cursor-pointer focus:outline-none focus:border-[#0a0a0a]"
            >
              <option value="H6">H6 · март 2026</option>
              <option value="M6">M6 · июнь 2026</option>
              <option value="U6">U6 · сен 2026</option>
              <option value="Z6">Z6 · дек 2026</option>
            </select>
          </div>
        </div>
      </div>

      {/* 4-column unboxed hairline KPI strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 border-y border-[#111111] divide-y lg:divide-y-0 lg:divide-x divide-[#d4d4d4]">
        <div className="py-3.5 px-4">
          <div className="text-[11px] font-sans text-[#595959]">Расчётный сигнал входа G⁰₀</div>
          <div className="mt-1 font-mono text-[22px] font-semibold tabular-nums text-[#0a0a0a]">
            {formatSignedRu(trade.entrySignalAnnualPct, 2, '%')}
            <span className="text-[11px] font-normal text-[#595959] ml-1.5">год.</span>
          </div>
          <div className="text-[11px] font-mono text-[#525252] tabular-nums">
            {formatSignedRu(trade.entrySignalG0, 2, ' ₽/акц.')}
          </div>
        </div>
        <div className="py-3.5 px-4">
          <div className="text-[11px] font-sans text-[#595959]">Избыточная доходность к RUONIA</div>
          <div className="mt-1 font-mono text-[22px] font-semibold tabular-nums text-[#0a0a0a]">
            {formatSignedRu(trade.excessAnnualPct, 2, '%')}
            <span className="text-[11px] font-normal text-[#595959] ml-1.5">год.</span>
          </div>
          <div className="text-[11px] font-mono text-[#525252] tabular-nums">
            За срок: {formatSignedRu(trade.excessTermPct, 2, '%')} ({formatRubMln(trade.excessRubH, 2)})
          </div>
        </div>
        <div className="py-3.5 px-4">
          <div className="text-[11px] font-sans text-[#595959]">Порог безубыточности c*</div>
          <div className="mt-1 font-mono text-[22px] font-semibold tabular-nums text-[#0a0a0a]">
            {trade.breakevenBpsCStar && trade.breakevenBpsCStar > 0
              ? formatRuNumber(trade.breakevenBpsCStar, 1)
              : '0,0'}
            <span className="text-[11px] font-normal text-[#595959] ml-1.5">б.п.</span>
          </div>
          <div className="text-[11px] font-mono text-[#525252] tabular-nums">
            Задано c = {params.execCostBps} б.п. (полный круг)
          </div>
        </div>
        <div className="py-3.5 px-4">
          <div className="text-[11px] font-sans text-[#595959]">Мин. свободный остаток кэша</div>
          <div className="mt-1 font-mono text-[22px] font-semibold tabular-nums text-[#0a0a0a]">
            {formatSignedRu(trade.minFreeCashPctOfE, 2, '%')}
            <span className="text-[11px] font-normal text-[#595959] ml-1.5">от E</span>
          </div>
          <div className="text-[11px] font-sans text-[#111111] font-medium">
            {trade.marginBreach
              ? `Нарушение с ${trade.firstBreachDate}`
              : 'Достаточно для удержания'}
          </div>
        </div>
      </div>

      {/* Verdict caption line */}
      <div className="flex flex-wrap items-baseline justify-between gap-2 text-[13px] font-serif text-[#171717] bg-[#f7f7f7] px-4 py-2.5 border border-[#d4d4d4]">
        <span>
          <strong className="font-semibold">Статус кейса {trade.contractCode}:</strong>{' '}
          {VERDICT_LABEL[trade.verdict] ?? trade.verdict}.
        </span>
        <span className="font-mono text-[11.5px] text-[#525252] tabular-nums">
          Капитал K = {formatRubMln(trade.totalCapitalK, 2)} · Собственный E = {formatRubMln(trade.equityE, 2)} · Лот = {trade.pair.lotSize} акц.
        </span>
      </div>

      {/* Paired Publication Figures */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <AcademicFigure
          figNum={1}
          title={`Динамика цен ${trade.pair.ticker} и фьючерса ${trade.contractCode}`}
          caption={`Сопоставление спотовой цены акции S_t, рыночной цены поставочного фьючерса F_t и теоретической цены по модели стоимости переноса F^fair_t = (S_t − D_t)/P_t(T). Сближение рядов к дате экспирации (${trade.expiryDate}) отражает поставочный механизм контракта.`}
          sourceNote={sourceNote}
          fileSlug={`case_prices_${trade.pair.ticker}_${trade.series.code}`}
          columnWidth={columnWidth}
          csvHeaders={fig1CsvHeaders}
          csvRows={fig1CsvRows}
        >
          {(svgId, svgRef) => (
            <AcademicMultiLineChart
              svgId={svgId}
              svgRef={svgRef}
              labels={trade.daily.map((d) => d.label)}
              series={[
                {
                  id: 'futures',
                  label: `Фьючерс ${trade.contractCode}`,
                  values: trade.daily.map((d) => d.futures),
                  stroke: '#000000',
                  strokeWidth: 1.8,
                  marker: 'circle',
                  markerFill: '#000000',
                },
                {
                  id: 'fair',
                  label: 'Справедливая F^fair',
                  values: trade.daily.map((d) => d.fairPrice),
                  stroke: '#404040',
                  strokeWidth: 1.4,
                  dash: '6,3',
                  marker: 'square',
                  markerFill: '#ffffff',
                },
                {
                  id: 'spot',
                  label: `Спот ${trade.pair.ticker}`,
                  values: trade.daily.map((d) => d.spot),
                  stroke: '#595959',
                  strokeWidth: 1.3,
                  dash: '2,2.5',
                  marker: 'triangle',
                  markerFill: '#ffffff',
                },
              ]}
              yLabel="Цена, ₽ за акцию"
              xLabel="Торговые даты 2026 г."
              yDigits={trade.pair.basePrice < 20 ? 2 : 0}
            />
          )}
        </AcademicFigure>

        <AcademicFigure
          figNum={2}
          title={`Избыточная доходность и ликвидность (${trade.contractCode})`}
          caption={`Траектория накопленной избыточной доходности к RUONIA (% к собственному капиталу E) и свободный денежный остаток после ежедневной вариационной маржи при λ = ${String(params.reserveLambda).replace('.', ',')}, M_req = ${params.marginReqPct}%. Перекрёстной штриховкой выделены интервалы маржинального дефицита (остаток < 0).`}
          sourceNote={sourceNote}
          fileSlug={`case_pnl_cash_${trade.pair.ticker}_${trade.series.code}`}
          columnWidth={columnWidth}
          csvHeaders={fig2CsvHeaders}
          csvRows={fig2CsvRows}
        >
          {(svgId, svgRef) => (
            <AcademicMultiLineChart
              svgId={svgId}
              svgRef={svgRef}
              labels={trade.daily.map((d) => d.label)}
              series={[
                {
                  id: 'freeCash',
                  label: 'Свободный остаток кэша (% E)',
                  values: trade.daily.map((d) => d.freeCashPct),
                  stroke: '#404040',
                  strokeWidth: 1.5,
                  dash: '7,3',
                  marker: 'square',
                  markerFill: '#ffffff',
                },
                {
                  id: 'excess',
                  label: 'Накопл. изб. доходность (% E)',
                  values: trade.daily.map((d) => d.cumExcessPct),
                  stroke: '#000000',
                  strokeWidth: 2.0,
                  marker: 'circle',
                  markerFill: '#000000',
                },
              ]}
              yLabel="Доля от собств. капитала E, %"
              xLabel="Торговые даты 2026 г."
              yUnit="%"
              zeroLine
              highlightZones={breachZones}
              yDigits={1}
            />
          )}
        </AcademicFigure>
      </div>

      {/* Booktabs Table 1 */}
      {archetypeComparison.length > 0 && (
        <div className="border border-[#d4d4d4] bg-white p-5">
          <div className="mb-3">
            <p className="font-serif text-[14.5px] font-semibold text-[#0a0a0a]">
              Таблица 1. Сопоставление типовых кейсов синтетической облигации (2026 г. · {dataSource === 'real' ? 'реальные котировки MOEX' : 'сценарная модель'})
            </p>
            <p className="font-serif text-[12px] text-[#595959] italic mt-0.5">
              Все значения приведены на сопоставимом номинале позиции 10 млн ₽.
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="booktabs">
              <thead>
                <tr>
                  <th>Сценарий / Контракт</th>
                  <th className="num">Параметры</th>
                  <th className="num">Сигнал G⁰₀, % год.</th>
                  <th className="num">Капитал K, млн ₽</th>
                  <th className="num">Изб. дох., % год.</th>
                  <th className="num">c*, б.п.</th>
                  <th className="num">Мин. кэш, % E</th>
                  <th>Вывод</th>
                </tr>
              </thead>
              <tbody>
                {archetypeComparison.map(({ info, res }) => (
                  <tr key={info.id} className={activeArchetype === info.id ? 'row-highlight' : ''}>
                    <td>
                      <div className="font-medium">{info.shortTitle}</div>
                      <div className="text-[11px] text-[#595959] font-mono">{res.contractCode} · {res.entryDate}—{res.expiryDate}</div>
                    </td>
                    <td className="num text-[11.5px]">
                      λ={String(info.recommendedLambda).replace('.', ',')}, c={info.recommendedExecBps}
                      {info.recommendedMode === 'leverage' ? `, +${info.recommendedSpreadPp}пп` : ''}
                    </td>
                    <td className="num">{formatSignedRu(res.entrySignalAnnualPct, 2)}</td>
                    <td className="num">{formatRuNumber(res.totalCapitalK / 1_000_000, 2)}</td>
                    <td className="num">{formatSignedRu(res.excessAnnualPct, 2)}</td>
                    <td className="num">{res.breakevenBpsCStar ? formatRuNumber(res.breakevenBpsCStar, 1) : '0,0'}</td>
                    <td className="num">{formatSignedRu(res.minFreeCashPctOfE, 2)}</td>
                    <td className="text-[12px]">
                      {res.marginBreach
                        ? 'Маржин-колл'
                        : res.excessRubH > 0
                          ? 'Выгодно'
                          : res.verdict === 'div_shock'
                            ? 'Див. шок'
                            : 'Убыток'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Selected trade P&L waterfall table */}
      <div className="border border-[#d4d4d4] bg-white p-5">
        <div className="mb-3">
          <p className="font-serif text-[14.5px] font-semibold text-[#0a0a0a]">
            Таблица 2. Декомпозиция денежных потоков выбранной позиции {trade.contractCode} (формулы 2–3)
          </p>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
          <table className="booktabs">
            <thead>
              <tr>
                <th>Статья капитала при входе</th>
                <th className="num">Сумма, млн ₽</th>
                <th className="num">Доля от K, %</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>Покупка спот-акций (Q · S₀)</td>
                <td className="num">{formatRuNumber(trade.notionalEntry / 1e6, 3)}</td>
                <td className="num">{formatRuNumber((trade.notionalEntry / trade.totalCapitalK) * 100, 1)}</td>
              </tr>
              <tr>
                <td>Базовые затраты входа (C^entry)</td>
                <td className="num">{formatRuNumber(trade.baseFeesEntry / 1e6, 4)}</td>
                <td className="num">{formatRuNumber((trade.baseFeesEntry / trade.totalCapitalK) * 100, 2)}</td>
              </tr>
              <tr>
                <td>Доп. обеспечение после зачёта (M)</td>
                <td className="num">{formatRuNumber(trade.marginAddedM / 1e6, 3)}</td>
                <td className="num">{formatRuNumber((trade.marginAddedM / trade.totalCapitalK) * 100, 1)}</td>
              </tr>
              <tr>
                <td>Резерв вариационной маржи (B = λ·M_req)</td>
                <td className="num">{formatRuNumber(trade.reserveB / 1e6, 3)}</td>
                <td className="num">{formatRuNumber((trade.reserveB / trade.totalCapitalK) * 100, 1)}</td>
              </tr>
              <tr className="row-highlight">
                <td>Полный капитал (K) / Собственный (E)</td>
                <td className="num">{formatRuNumber(trade.totalCapitalK / 1e6, 3)} / {formatRuNumber(trade.equityE / 1e6, 3)}</td>
                <td className="num">100,0</td>
              </tr>
            </tbody>
          </table>

          <table className="booktabs">
            <thead>
              <tr>
                <th>Компонента финансового результата</th>
                <th className="num">Сумма, тыс. ₽</th>
                <th className="num">% от E</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>Дивиденды (факт / ожидание)</td>
                <td className="num">
                  {formatRuNumber(trade.totalDivRub / 1e3, 1)} / {formatRuNumber(trade.expectedDivRub / 1e3, 1)}
                </td>
                <td className="num">{formatRuNumber((trade.totalDivRub / trade.equityE) * 100, 2)}</td>
              </tr>
              <tr>
                <td>Проценты на остаток и резерв (I_s)</td>
                <td className="num">+{formatRuNumber(trade.totalInterestRub / 1e3, 1)}</td>
                <td className="num">+{formatRuNumber((trade.totalInterestRub / trade.equityE) * 100, 2)}</td>
              </tr>
              <tr>
                <td>Стоимость заёмных средств (r^b · L)</td>
                <td className="num">−{formatRuNumber(trade.totalBorrowRub / 1e3, 1)}</td>
                <td className="num">−{formatRuNumber((trade.totalBorrowRub / trade.equityE) * 100, 2)}</td>
              </tr>
              <tr>
                <td>Комиссии и доп. исполнение (c = {params.execCostBps} б.п.)</td>
                <td className="num">−{formatRuNumber(trade.totalFeesRub / 1e3, 1)}</td>
                <td className="num">−{formatRuNumber((trade.totalFeesRub / trade.equityE) * 100, 2)}</td>
              </tr>
              <tr className="row-highlight">
                <td>Избыток над ориентиром RUONIA (H)</td>
                <td className="num">{formatSignedRu(trade.excessRubH / 1e3, 1)}</td>
                <td className="num">{formatSignedRu(trade.excessTermPct, 2)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
