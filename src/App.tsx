import React, { useEffect, useMemo, useState } from 'react';
import { CasesView } from './components/CasesView';
import { ControlStrip } from './components/ControlStrip';
import { CostMarginView } from './components/CostMarginView';
import { ExportModal } from './components/ExportModal';
import { FactorsView } from './components/FactorsView';
import { GuideView } from './components/GuideView';
import { PortfoliosView } from './components/PortfoliosView';
import { runMundlakPanel, runPortfolioEngine } from './lib/engine';
import { buildMacro2026, buildPairUniverse, buildQuarterlySeries, simulateTrajectories } from './lib/moexData';
import { loadBundledRealMoex2026 } from './lib/realDataLoader';
import type { LoadedDataset } from './lib/realDataLoader';
import type { ColumnWidthPreset, DataSourceMode, NavTab, SimParams } from './lib/types';

const DEFAULT_PARAMS: SimParams = {
  financingMode: 'cash',
  borrowSpreadPp: 0,
  execCostBps: 5,
  marginReqPct: 20,
  reserveLambda: 1,
  seriesFilter: 'ALL',
  excludeLast5Days: false,
  nwLag: 5,
  bootstrapBlock: 20,
  bootstrapReps: 1000,
  seed: 20260418,
};

const STORAGE_KEY = 'moex_synth_bonds_2026_prefs_v2';

const NAV_ITEMS: { id: NavTab; label: string }[] = [
  { id: 'cases', label: 'Кейсы' },
  { id: 'portfolios', label: 'Портфели' },
  { id: 'costs', label: 'Издержки и маржа' },
  { id: 'factors', label: 'Факторы' },
  { id: 'guide', label: 'Данные и справка' },
];

export default function App() {
  const [activeTab, setActiveTab] = useState<NavTab>('cases');
  const [exportOpen, setExportOpen] = useState(false);
  const [dataSource, setDataSource] = useState<DataSourceMode>('real');
  const [customDataset, setCustomDataset] = useState<LoadedDataset | null>(null);

  const [params, setParams] = useState<SimParams>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        return { ...DEFAULT_PARAMS, ...(parsed.params ?? {}) };
      }
    } catch {
      // ignore storage errors
    }
    return DEFAULT_PARAMS;
  });

  const [columnWidth, setColumnWidth] = useState<ColumnWidthPreset>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed.columnWidth === 'single' || parsed.columnWidth === 'double') {
          return parsed.columnWidth;
        }
      }
    } catch {
      // ignore storage errors
    }
    return 'double';
  });

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ params, columnWidth }));
    } catch {
      // ignore storage errors
    }
  }, [params, columnWidth]);

  const updateParams = (patch: Partial<SimParams>) => {
    setParams((prev) => ({ ...prev, ...patch }));
  };

  const resetParams = () => setParams(DEFAULT_PARAMS);

  // Bundled real 2026 MOEX ISS + CBR dataset
  const realDataset = useMemo(() => loadBundledRealMoex2026(), []);

  // Deterministic scenario model (48 pairs)
  const scenarioData = useMemo(() => {
    const macro = buildMacro2026(params.seed);
    const seriesList = buildQuarterlySeries(macro);
    const pairs = buildPairUniverse(macro);
    const trajectories = simulateTrajectories(macro, seriesList, pairs, params.seed);
    return { macro, seriesList, pairs, trajectories };
  }, [params.seed]);

  const marketData = useMemo(() => {
    if (dataSource === 'real') return realDataset;
    if (dataSource === 'custom_csv' && customDataset) return customDataset;
    return scenarioData;
  }, [dataSource, realDataset, customDataset, scenarioData]);

  const handleUploadCustomDataset = (ds: LoadedDataset) => {
    setCustomDataset(ds);
    setDataSource('custom_csv');
  };

  const portfolioOutput = useMemo(() => {
    if (activeTab !== 'portfolios') return null;
    return runPortfolioEngine(marketData.trajectories, marketData.macro, params);
  }, [activeTab, marketData, params]);

  const panelOutput = useMemo(() => {
    if (activeTab !== 'factors') return null;
    return runMundlakPanel(marketData.trajectories, marketData.macro, params);
  }, [activeTab, marketData, params]);

  const dataBadgeLabel =
    dataSource === 'real'
      ? `MOEX ISS + ЦБ РФ (реальные, ${realDataset.pairs.length} пар)`
      : dataSource === 'custom_csv' && customDataset
        ? `Мой CSV (${customDataset.pairs.length} пар)`
        : 'Сценарная модель (48 пар)';

  const pageMeta: Record<NavTab, { heading: string; lead: string }> = {
    cases: {
      heading: 'Синтетические облигации на рынке ММВБ: разбор кейсов (2026 г.)',
      lead: 'Покупка акции и продажа поставочного фьючерса с удержанием до экспирации. Сопоставление условий, при которых ценовая премия сохраняется сверх RUONIA, с типичными причинами убытков и разрывов маржинальной ликвидности.',
    },
    portfolios: {
      heading: 'Сравнение портфелей EW, VW и IVOL (2026 г.)',
      lead: 'Единый бюджет собственного капитала (100 млн ₽), календарь квартальных экспираций H6–Z6 и робастная статистическая проверка по методам Newey–West, Lo и блочного бутстрэпа Ledoit–Wolf.',
    },
    costs: {
      heading: 'Сетка издержек, порог безубыточности и маржинальный резерв',
      lead: 'Количественная оценка границ экономической применимости стратегии при варьировании добавочных затрат исполнения c, резерва вариационной маржи λ и заёмного финансирования L = 0,5·Q·S.',
    },
    factors: {
      heading: 'Панельные факторы доходности и распределения (Mundlak)',
      lead: 'Коррелированные случайные эффекты на горизонте 2026 г.: связь годовой избыточной доходности со сроком до экспирации, волатильностью RV20, капитализацией, объёмами и ставкой RUONIA.',
    },
    guide: {
      heading: 'Реальные данные MOEX 2026, загрузка CSV и руководство',
      lead: 'Скачайте готовые файлы котировок и ставок 2026 года, загрузите собственные CSV-ряды или изучите инструкции по экспорту графиков в статью и публикации на GitHub.',
    },
  };

  return (
    <div className="min-h-screen bg-white text-[#0a0a0a] flex flex-col">
      {/* Strict 3-zone top bar contract */}
      <header className="sticky top-0 z-40 bg-white border-b border-[#111111]">
        <div className="max-w-[1360px] mx-auto px-6 h-14 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => setActiveTab('cases')}
            className="font-serif text-[18px] font-bold tracking-tight text-[#0a0a0a] whitespace-nowrap shrink-0 cursor-pointer"
          >
            Модель ММВБ
          </button>

          <nav className="flex items-center gap-6 overflow-x-auto">
            {NAV_ITEMS.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`relative py-4 text-[13.5px] transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'text-[#0a0a0a] font-semibold'
                      : 'text-[#525252] font-normal hover:text-[#0a0a0a]'
                  }`}
                >
                  {item.label}
                  {active && <span className="absolute left-0 right-0 bottom-0 h-[2px] bg-[#0a0a0a]" />}
                </button>
              );
            })}
          </nav>

          <button
            type="button"
            onClick={() => setExportOpen(true)}
            className="px-4 py-2 bg-[#0a0a0a] text-white text-[12px] font-medium hover:bg-[#262626] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Экспорт пакета
          </button>
        </div>
      </header>

      {/* Main editorial research workspace */}
      <main className="flex-1 w-full max-w-[1360px] mx-auto px-6 py-8">
        <section className="mb-6">
          <div className="flex flex-wrap items-center gap-2 text-[11.5px] font-mono text-[#595959] mb-2">
            <span>{dataBadgeLabel}</span>
            <span aria-hidden="true">·</span>
            <span>Серии H6–Z6 (2026 г.)</span>
            <span aria-hidden="true">·</span>
            <span>Ориентир: RUONIA ЦБ РФ</span>
          </div>
          <h1 className="font-serif text-[clamp(1.5rem,2.4vw,2.1rem)] font-semibold tracking-tight text-[#0a0a0a] leading-tight [text-wrap:balance]">
            {pageMeta[activeTab].heading}
          </h1>
          <p className="mt-2 font-serif text-[14.5px] text-[#404040] leading-relaxed max-w-4xl">
            {pageMeta[activeTab].lead}
          </p>
        </section>

        {activeTab !== 'guide' && (
          <ControlStrip
            params={params}
            onChange={updateParams}
            onReset={resetParams}
            dataSource={dataSource}
            hasCustomCsv={customDataset !== null}
            onChangeDataSource={setDataSource}
            onOpenDataTab={() => setActiveTab('guide')}
          />
        )}

        {activeTab === 'cases' && (
          <CasesView
            macro={marketData.macro}
            pairs={marketData.pairs}
            trajectories={marketData.trajectories}
            params={params}
            onApplyPreset={updateParams}
            columnWidth={columnWidth}
            dataSource={dataSource}
          />
        )}

        {activeTab === 'portfolios' && portfolioOutput && (
          <PortfoliosView
            output={portfolioOutput}
            params={params}
            onChangeParams={updateParams}
            columnWidth={columnWidth}
          />
        )}

        {activeTab === 'costs' && (
          <CostMarginView
            trajectories={marketData.trajectories}
            macro={marketData.macro}
            params={params}
            columnWidth={columnWidth}
          />
        )}

        {activeTab === 'factors' && panelOutput && (
          <FactorsView
            panel={panelOutput}
            params={params}
            onChangeParams={updateParams}
            columnWidth={columnWidth}
          />
        )}

        {activeTab === 'guide' && (
          <GuideView
            realDatasetSummary={{
              pairsCount: realDataset.pairs.length,
              quoteRowsCount: realDataset.quoteRowsCount,
              divRowsCount: realDataset.divRowsCount,
              periodFrom: realDataset.periodFrom,
              periodTo: realDataset.periodTo,
            }}
            dataSource={dataSource}
            onChangeDataSource={setDataSource}
            onUploadCustomDataset={handleUploadCustomDataset}
          />
        )}
      </main>

      <footer className="border-t border-[#d4d4d4] bg-[#fafafa] mt-10">
        <div className="max-w-[1360px] mx-auto px-6 py-4 flex flex-wrap items-center justify-between gap-4 text-[11.5px] font-serif text-[#525252]">
          <p className="max-w-3xl leading-relaxed">
            {dataSource === 'real'
              ? 'Источник данных: официальные дневные итоги торгов Московской биржи (iss.moex.com: TQBR, RFUD) и ставки ЦБ РФ (cbr.ru) за 2026 г., 18 подтверждённых дивидендных выплат по голубым фишкам. Спреды исполнения, брокерские тарифы и таблицы ГО задаются параметрами сценария.'
              : 'Методологическая оговорка: макропрофиль 2026 г. откалиброван по траектории ключевой ставки ЦБ РФ (16,0% → 14,0%) и RUONIA; дневные траектории котировок являются воспроизводимым сценарным моделированием.'}
          </p>
          <span className="font-mono text-[11px] text-[#595959] whitespace-nowrap">
            Экспорт: SVG / PNG 300 dpi ({columnWidth === 'single' ? '85 мм' : '170 мм'})
          </span>
        </div>
      </footer>

      <ExportModal
        open={exportOpen}
        onClose={() => setExportOpen(false)}
        columnWidth={columnWidth}
        onChangeWidth={setColumnWidth}
      />
    </div>
  );
}
