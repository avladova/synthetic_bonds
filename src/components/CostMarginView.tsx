import React, { useMemo } from 'react';
import { buildCostMarginGrid, buildLeverageSensitivity, evaluateTrade } from '../lib/engine';
import { formatRuNumber, formatSignedRu } from '../lib/exportUtils';
import type { ColumnWidthPreset, ContractTrajectory, MacroDay, SimParams } from '../lib/types';
import { AcademicFigure } from './AcademicFigure';
import { AcademicBarChart, AcademicHeatmapChart } from './SvgCharts';

interface CostMarginViewProps {
  trajectories: ContractTrajectory[];
  macro: MacroDay[];
  params: SimParams;
  columnWidth: ColumnWidthPreset;
}

export function CostMarginView({
  trajectories,
  macro,
  params,
  columnWidth,
}: CostMarginViewProps) {
  const execGrid = [0, 5, 10, 20, 40];
  const lambdaGrid = [0, 0.5, 1, 2];

  const gridCells = useMemo(() => buildCostMarginGrid(trajectories, macro, params), [trajectories, macro, params]);
  const leverageRows = useMemo(() => buildLeverageSensitivity(trajectories, macro, params), [trajectories, macro, params]);

  // Calculate per-ticker average breakeven execution cost c* for top 12 liquid pairs
  const breakevenByTicker = useMemo(() => {
    const pool =
      params.seriesFilter === 'ALL'
        ? trajectories
        : trajectories.filter((tr) => tr.series.code === params.seriesFilter);
    const map = new Map<string, number[]>();
    for (const tr of pool) {
      if (tr.pair.liquidityTier > 2 && map.size >= 14) continue;
      const res = evaluateTrade(tr, params, macro);
      if (res.entrySignalG0 > 0) {
        const arr = map.get(tr.pair.ticker) ?? [];
        arr.push(res.breakevenBpsCStar ?? 0);
        map.set(tr.pair.ticker, arr);
      }
    }
    return Array.from(map.entries())
      .map(([ticker, vals]) => ({
        ticker,
        cStar: vals.reduce((a, b) => a + b, 0) / Math.max(1, vals.length),
      }))
      .sort((a, b) => b.cStar - a.cStar)
      .slice(0, 12);
  }, [trajectories, macro, params]);

  const heatmapCells = gridCells.map((cell) => ({
    row: execGrid.indexOf(cell.execCostBps),
    col: lambdaGrid.indexOf(cell.reserveLambda),
    value: cell.excessAnnualPct,
    subLabel: `м/к: ${formatRuNumber(cell.breachSharePct, 0)}%`,
    hatched: cell.breachSharePct >= 10,
  }));

  return (
    <div className="space-y-6">
      <div className="border-b border-[#d4d4d4] pb-3">
        <p className="font-serif text-[13.5px] text-[#262626] leading-relaxed max-w-4xl">
          Анализ границ применимости стратегии (раздел 3.6 статьи): дополнительные затраты исполнения <em>c</em> (полный круг в б.п. от номинала акций), коэффициент резерва вариационной маржи{' '}
          <em>λ</em> (<span className="font-mono text-[12px]">B = λ · M_req</span>, где{' '}
          <span className="font-mono text-[12px]">M_req = {params.marginReqPct}%</span>) и режим заёмного финансирования{' '}
          <span className="font-mono text-[12px]">L = 0,5 · Q · S</span>.
        </p>
      </div>

      {/* Heatmap Fig 6 */}
      <AcademicFigure
        figNum={6}
        title="Матрица избыточной доходности и маржинальных нарушений (c × λ)"
        caption={`Средняя годовая избыточная доходность к RUONIA по допустимым сделкам (${params.seriesFilter === 'ALL' ? 'все серии 2026 г.' : `серия ${params.seriesFilter}`}, M_req = ${params.marginReqPct}%). В нижней строке каждой ячейки указана доля траекторий с непокрытым дефицитом ликвидности («м/к»). Перекрёстная штриховка маркирует зоны, где риск маржин-колла ≥ 10%.`}
        fileSlug="grid_cost_margin_heatmap"
        columnWidth={columnWidth}
        csvHeaders={['c (б.п.)', 'λ', 'Изб. дох. (% год.)', 'Доля маржин-коллов (%)', 'Средн. c* (б.п.)']}
        csvRows={gridCells.map((cell) => [
          cell.execCostBps,
          cell.reserveLambda,
          cell.excessAnnualPct.toFixed(3),
          cell.breachSharePct.toFixed(2),
          cell.avgBreakevenBps?.toFixed(2) ?? '',
        ])}
      >
        {(svgId, svgRef) => (
          <AcademicHeatmapChart
            svgId={svgId}
            svgRef={svgRef}
            rowLabels={execGrid.map((c) => `c = ${c} б.п.`)}
            colLabels={lambdaGrid.map((l) => `λ = ${String(l).replace('.', ',')}`)}
            cells={heatmapCells}
            xTitle="Коэффициент резерва под вариационную маржу λ (B = λ · M_req)"
            yTitle="Доп. затраты c"
            height={305}
          />
        )}
      </AcademicFigure>

      {/* Fig 7 & Fig 8 paired */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <AcademicFigure
          figNum={7}
          title="Пороговые издержки безубыточности c* по ликвидным парам (формула 8)"
          caption="Оценка максимальных дополнительных затрат исполнения c* (в б.п. на полный круг), при которых избыточный капитал над денежным ориентиром RUONIA обращается в ноль. Наиболее устойчивы голубые фишки с высоким спросом на маржинальное плечо."
          fileSlug="breakeven_c_star_pairs"
          columnWidth={columnWidth}
          csvHeaders={['Тикер', 'Порог безубыточности c* (б.п.)']}
          csvRows={breakevenByTicker.map((b) => [b.ticker, b.cStar.toFixed(2)])}
        >
          {(svgId, svgRef) => (
            <AcademicBarChart
              svgId={svgId}
              svgRef={svgRef}
              categories={breakevenByTicker.map((b) => b.ticker)}
              series={[
                {
                  id: 'cstar',
                  label: 'c*, б.п.',
                  values: breakevenByTicker.map((b) => b.cStar),
                  pattern: 'diag-r',
                },
              ]}
              yLabel="Пороговые затраты c*, б.п. (круг)"
              horizontal
              height={320}
              yDigits={0}
            />
          )}
        </AcademicFigure>

        <AcademicFigure
          figNum={8}
          title="Чувствительность доходности к заёмному финансированию (L = 0,5·Q·S)"
          caption="Сравнение годовой избыточной доходности портфелей EW, VW и IVOL при финансировании собственными средствами и с плечом 50% от спот-номинала при надбавках к RUONIA +0, +2 и +5 п.п. годовых."
          fileSlug="leverage_spread_sensitivity"
          columnWidth={columnWidth}
          csvHeaders={['Режим', 'EW (% год.)', 'VW (% год.)', 'IVOL (% год.)', 'Маржин-колл (%)']}
          csvRows={leverageRows.map((r) => [
            r.mode,
            r.ewExcessAnnualPct.toFixed(3),
            r.vwExcessAnnualPct.toFixed(3),
            r.ivolExcessAnnualPct.toFixed(3),
            r.breachSharePct.toFixed(2),
          ])}
        >
          {(svgId, svgRef) => (
            <AcademicBarChart
              svgId={svgId}
              svgRef={svgRef}
              categories={['Собств. (L=0)', 'Плечо +0 п.п.', 'Плечо +2 п.п.', 'Плечо +5 п.п.']}
              series={[
                { id: 'ew', label: 'EW', values: leverageRows.map((r) => r.ewExcessAnnualPct), pattern: 'diag-l' },
                { id: 'vw', label: 'VW', values: leverageRows.map((r) => r.vwExcessAnnualPct), pattern: 'solid-black' },
                { id: 'ivol', label: 'IVOL', values: leverageRows.map((r) => r.ivolExcessAnnualPct), pattern: 'dots' },
              ]}
              yLabel="Избыточная доходность, % год."
              yUnit="%"
              height={320}
              yDigits={1}
            />
          )}
        </AcademicFigure>
      </div>

      {/* Booktabs Table 6: Leverage sensitivity */}
      <div className="border border-[#d4d4d4] bg-white p-5">
        <p className="font-serif text-[14.5px] font-semibold text-[#0a0a0a] mb-2">
          Таблица 6. Экономическая граница применимости при заёмном финансировании (c = {params.execCostBps} б.п., λ = {String(params.reserveLambda).replace('.', ',')})
        </p>
        <p className="font-serif text-[12px] text-[#595959] italic mb-3">
          В сценарии плеча в знаменателе доходности остаётся собственный капитал E = K − L, где L = 0,5 · Q · S. При высокой надбавке к RUONIA положительная расчётная премия становится отрицательной.
        </p>
        <div className="overflow-x-auto">
          <table className="booktabs">
            <thead>
              <tr>
                <th>Режим финансирования</th>
                <th className="num">EW, % год.</th>
                <th className="num">VW, % год.</th>
                <th className="num">IVOL, % год.</th>
                <th className="num">Порог c* (EW), б.п.</th>
                <th className="num">Нарушения ликв., %</th>
              </tr>
            </thead>
            <tbody>
              {leverageRows.map((row) => (
                <tr key={row.mode}>
                  <td className="font-medium">{row.mode}</td>
                  <td className="num">{formatSignedRu(row.ewExcessAnnualPct, 2)}</td>
                  <td className="num">{formatSignedRu(row.vwExcessAnnualPct, 2)}</td>
                  <td className="num">{formatSignedRu(row.ivolExcessAnnualPct, 2)}</td>
                  <td className="num">{row.ewBreakevenBps ? formatRuNumber(row.ewBreakevenBps, 1) : '—'}</td>
                  <td className="num">{formatRuNumber(row.breachSharePct, 1)}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
