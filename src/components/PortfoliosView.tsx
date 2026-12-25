import React from 'react';
import { formatPValue, formatRuNumber, formatSignedRu, starsFromP } from '../lib/exportUtils';
import type { ColumnWidthPreset, PortfolioEngineOutput, SectorName, SimParams } from '../lib/types';
import { AcademicFigure } from './AcademicFigure';
import { AcademicBarChart, AcademicMultiLineChart } from './SvgCharts';

interface PortfoliosViewProps {
  output: PortfolioEngineOutput;
  params: SimParams;
  onChangeParams: (patch: Partial<SimParams>) => void;
  columnWidth: ColumnWidthPreset;
}

export function PortfoliosView({
  output,
  params,
  onChangeParams,
  columnWidth,
}: PortfoliosViewProps) {
  const ew = output.portfolios.EW;
  const vw = output.portfolios.VW;
  const ivol = output.portfolios.IVOL;

  const dates = ew.series.map((p) => p.label);

  // Align sector categories across all 3 portfolios
  const allSectors: SectorName[] = Array.from(
    new Set([
      ...ew.sectorWeights.map((s) => s.sector),
      ...vw.sectorWeights.map((s) => s.sector),
      ...ivol.sectorWeights.map((s) => s.sector),
    ]),
  );

  const sectorWeightFor = (weights: { sector: SectorName; weightPct: number }[], sec: SectorName) =>
    weights.find((w) => w.sector === sec)?.weightPct ?? 0;

  return (
    <div className="space-y-6">
      {/* Statistical inference settings bar */}
      <div className="no-print flex flex-wrap items-center justify-between gap-4 border-b border-[#d4d4d4] pb-3 text-[12px]">
        <div className="font-serif text-[13.5px] text-[#262626]">
          Единая база собственного капитала: <strong>100 млн ₽</strong> · Отобрано сделок с G⁰₀ &gt; 0:{' '}
          <span className="font-mono tabular-nums">{output.activePoolCount}</span> · Без повторного использования капитала
        </div>
        <div className="flex flex-wrap items-center gap-4">
          <div className="flex items-center gap-1.5">
            <span className="text-[#595959]">Лаг Newey–West:</span>
            <select
              value={params.nwLag}
              onChange={(e) => onChangeParams({ nwLag: Number(e.target.value) as SimParams['nwLag'] })}
              className="h-[26px] px-1.5 border border-[#d4d4d4] bg-white font-mono text-[11.5px] cursor-pointer"
            >
              {[5, 10, 20, 40, 60].map((l) => (
                <option key={l} value={l}>{l} дн.</option>
              ))}
            </select>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="text-[#595959]">Блок бутстрэпа:</span>
            <select
              value={params.bootstrapBlock}
              onChange={(e) => onChangeParams({ bootstrapBlock: Number(e.target.value) as SimParams['bootstrapBlock'] })}
              className="h-[26px] px-1.5 border border-[#d4d4d4] bg-white font-mono text-[11.5px] cursor-pointer"
            >
              {[10, 20, 40].map((b) => (
                <option key={b} value={b}>{b} дн.</option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Main Cumulative Excess Return Chart (Fig 3) */}
      <AcademicFigure
        figNum={3}
        title="Накопленная избыточная доходность портфелей EW, VW и IVOL сверх RUONIA (2026 г.)"
        caption={`Сравнение трёх правил распределения капитала (формулы 5–6): равные веса (EW), по капитализации (VW) и обратно пропорционально 20-дневной реализованной волатильности (IVOL). Параметры сценария: c = ${params.execCostBps} б.п., M_req = ${params.marginReqPct}%, λ = ${String(params.reserveLambda).replace('.', ',')}, финансирование: ${params.financingMode === 'cash' ? 'собственное' : `плечо 0,5× (+${params.borrowSpreadPp} п.п.)`}.`}
        fileSlug="portfolios_cum_excess_2026"
        columnWidth={columnWidth}
        csvHeaders={['Дата', 'EW (% к RUONIA)', 'VW (% к RUONIA)', 'IVOL (% к RUONIA)']}
        csvRows={ew.series.map((p, i) => [
          p.date,
          p.cumExcessPct.toFixed(4),
          (vw.series[i]?.cumExcessPct ?? 0).toFixed(4),
          (ivol.series[i]?.cumExcessPct ?? 0).toFixed(4),
        ])}
      >
        {(svgId, svgRef) => (
          <AcademicMultiLineChart
            svgId={svgId}
            svgRef={svgRef}
            labels={dates}
            series={[
              {
                id: 'ivol',
                label: 'IVOL (обр. волат.)',
                values: ivol.series.map((p) => p.cumExcessPct),
                stroke: '#000000',
                strokeWidth: 2.0,
                marker: 'circle',
                markerFill: '#000000',
              },
              {
                id: 'vw',
                label: 'VW (капитализация)',
                values: vw.series.map((p) => p.cumExcessPct),
                stroke: '#262626',
                strokeWidth: 1.6,
                dash: '7,3',
                marker: 'square',
                markerFill: '#ffffff',
              },
              {
                id: 'ew',
                label: 'EW (равные веса)',
                values: ew.series.map((p) => p.cumExcessPct),
                stroke: '#595959',
                strokeWidth: 1.5,
                dash: '2,2.5',
                marker: 'triangle',
                markerFill: '#ffffff',
              },
            ]}
            yLabel="Избыточная доходность, %"
            xLabel="Торговые даты 2026 г."
            yUnit="%"
            zeroLine
            height={330}
            yDigits={2}
          />
        )}
      </AcademicFigure>

      {/* Paired Secondary Figures: Drawdowns & Sector Allocation */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <AcademicFigure
          figNum={4}
          title="Просадки избыточной кривой портфелей (drawdown)"
          caption="Оценка глубины и продолжительности временных отклонений накопленной избыточной доходности вниз от предыдущего локального максимума."
          fileSlug="portfolios_drawdowns_2026"
          columnWidth={columnWidth}
          csvHeaders={['Дата', 'EW Drawdown (%)', 'VW Drawdown (%)', 'IVOL Drawdown (%)']}
          csvRows={ew.series.map((p, i) => [
            p.date,
            p.drawdownPct.toFixed(4),
            (vw.series[i]?.drawdownPct ?? 0).toFixed(4),
            (ivol.series[i]?.drawdownPct ?? 0).toFixed(4),
          ])}
        >
          {(svgId, svgRef) => (
            <AcademicMultiLineChart
              svgId={svgId}
              svgRef={svgRef}
              labels={dates}
              series={[
                {
                  id: 'ivol-dd',
                  label: 'IVOL',
                  values: ivol.series.map((p) => p.drawdownPct),
                  stroke: '#000000',
                  strokeWidth: 1.7,
                  marker: 'none',
                },
                {
                  id: 'vw-dd',
                  label: 'VW',
                  values: vw.series.map((p) => p.drawdownPct),
                  stroke: '#404040',
                  strokeWidth: 1.4,
                  dash: '6,3',
                  marker: 'none',
                },
                {
                  id: 'ew-dd',
                  label: 'EW',
                  values: ew.series.map((p) => p.drawdownPct),
                  stroke: '#737373',
                  strokeWidth: 1.3,
                  dash: '2,2',
                  marker: 'none',
                },
              ]}
              yLabel="Просадка, %"
              xLabel="Торговые даты 2026 г."
              yUnit="%"
              zeroLine
              yDigits={2}
            />
          )}
        </AcademicFigure>

        <AcademicFigure
          figNum={5}
          title="Отраслевая структура распределения капитала (%)"
          caption="Средние доли выделенного капитала по секторам ММВБ для правил EW, VW и IVOL. Заметна концентрация портфеля VW в секторах «Финансы» и «Нефть и газ», тогда как EW и IVOL распределяют риск более равномерно."
          fileSlug="portfolios_sector_weights"
          columnWidth={columnWidth}
          csvHeaders={['Отрасль', 'EW (%)', 'VW (%)', 'IVOL (%)']}
          csvRows={allSectors.map((sec) => [
            sec,
            sectorWeightFor(ew.sectorWeights, sec).toFixed(2),
            sectorWeightFor(vw.sectorWeights, sec).toFixed(2),
            sectorWeightFor(ivol.sectorWeights, sec).toFixed(2),
          ])}
        >
          {(svgId, svgRef) => (
            <AcademicBarChart
              svgId={svgId}
              svgRef={svgRef}
              categories={allSectors}
              series={[
                { id: 'ew', label: 'EW', values: allSectors.map((s) => sectorWeightFor(ew.sectorWeights, s)), pattern: 'diag-l' },
                { id: 'vw', label: 'VW', values: allSectors.map((s) => sectorWeightFor(vw.sectorWeights, s)), pattern: 'solid-black' },
                { id: 'ivol', label: 'IVOL', values: allSectors.map((s) => sectorWeightFor(ivol.sectorWeights, s)), pattern: 'diag-r' },
              ]}
              yLabel="Средняя доля капитала, %"
              yUnit="%"
              horizontal
              height={310}
            />
          )}
        </AcademicFigure>
      </div>

      {/* Booktabs Table 3: Portfolio Statistical Tests */}
      <div className="border border-[#d4d4d4] bg-white p-5">
        <div className="mb-3">
          <p className="font-serif text-[14.5px] font-semibold text-[#0a0a0a]">
            Таблица 3. Статистическая оценка избыточной доходности портфелей (H₀: E(x_p) ≤ 0)
          </p>
          <p className="font-serif text-[12px] text-[#595959] italic mt-0.5">
            Стандартные ошибки Newey–West (лаг {params.nwLag} дн.), поправка Бонферрони p_adj = min(1, 3p), коэффициент Шарпа с поправкой Lo (2002). Значимость: *** p &lt; 0,01; ** p &lt; 0,05; * p &lt; 0,10.
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="booktabs">
            <thead>
              <tr>
                <th>Портфель</th>
                <th className="num">Дох., %</th>
                <th className="num">Изб., % год.</th>
                <th className="num">Ср. x, б.п./д</th>
                <th className="num">SE NW, б.п.</th>
                <th className="num">t-стат.</th>
                <th className="num">p_adj (Бонф.)</th>
                <th className="num">Шарп (Lo)</th>
                <th className="num">Макс. DD, %</th>
                <th className="num">c*, б.п.</th>
                <th className="num">Марж.-колл, %</th>
              </tr>
            </thead>
            <tbody>
              {[ew, vw, ivol].map((pf) => (
                <tr key={pf.id}>
                  <td className="font-medium">{pf.label}</td>
                  <td className="num">{formatRuNumber(pf.totalReturnPct, 2)}</td>
                  <td className="num">{formatSignedRu(pf.excessAnnualizedPct, 2)}</td>
                  <td className="num">{formatSignedRu(pf.dailyExcessMeanBps, 2)}</td>
                  <td className="num">{formatRuNumber(pf.nwSeBps, 2)}</td>
                  <td className="num">
                    {formatRuNumber(pf.nwTStat, 2)}
                    {starsFromP(pf.nwPValueBonferroni)}
                  </td>
                  <td className="num">{formatPValue(pf.nwPValueBonferroni)}</td>
                  <td className="num">
                    {formatRuNumber(pf.sharpeLo, 2)}{' '}
                    <span className="text-[#595959] text-[10.5px]">({formatRuNumber(pf.sharpeSimple, 2)})</span>
                  </td>
                  <td className="num">{formatRuNumber(pf.maxDrawdownPct, 2)}</td>
                  <td className="num">{pf.breakevenPortfolioBps ? formatRuNumber(pf.breakevenPortfolioBps, 1) : '—'}</td>
                  <td className="num">{formatRuNumber(pf.breachSharePct, 1)}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Pairwise Tests + NW Lag Sensitivity side-by-side */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <div className="border border-[#d4d4d4] bg-white p-5">
          <p className="font-serif text-[14px] font-semibold text-[#0a0a0a] mb-2">
            Таблица 4. Попарные различия портфелей (Ledoit–Wolf бутстрэп)
          </p>
          <p className="font-serif text-[11.5px] text-[#595959] italic mb-3">
            Двусторонние тесты равенства средних избыточных доходностей и коэффициентов Шарпа (блок {params.bootstrapBlock} дн., {params.bootstrapReps} повт.).
          </p>
          <table className="booktabs">
            <thead>
              <tr>
                <th>Сравнение</th>
                <th className="num">Δ, % год.</th>
                <th className="num">t (NW)</th>
                <th className="num">p_adj (Бонф.)</th>
                <th className="num">Δ Шарп (Lo)</th>
                <th className="num">p (LW)</th>
              </tr>
            </thead>
            <tbody>
              {output.comparisons.map((cmp) => (
                <tr key={cmp.pair}>
                  <td className="font-mono font-medium">{cmp.pair}</td>
                  <td className="num">{formatSignedRu(cmp.diffAnnualPct, 2)}</td>
                  <td className="num">{formatRuNumber(cmp.nwTStat, 2)}</td>
                  <td className="num">{formatPValue(cmp.pValueBonferroni)}</td>
                  <td className="num">{formatSignedRu(cmp.sharpeDiffLo, 2)}</td>
                  <td className="num">{formatPValue(cmp.lwPValue)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="border border-[#d4d4d4] bg-white p-5">
          <p className="font-serif text-[14px] font-semibold text-[#0a0a0a] mb-2">
            Таблица 5. Чувствительность t-статистик к выбору лага Newey–West
          </p>
          <p className="font-serif text-[11.5px] text-[#595959] italic mb-3">
            Проверка устойчивости вывода при перекрывающихся периодах удержания (раздел 3.7 статьи).
          </p>
          <table className="booktabs">
            <thead>
              <tr>
                <th>Лаг, дн.</th>
                <th className="num">EW t</th>
                <th className="num">VW t</th>
                <th className="num">IVOL t</th>
                <th className="num">EW p_adj</th>
                <th className="num">IVOL p_adj</th>
              </tr>
            </thead>
            <tbody>
              {output.nwLagSensitivity.map((row) => (
                <tr key={row.lag} className={row.lag === params.nwLag ? 'row-highlight' : ''}>
                  <td className="font-mono">{row.lag}</td>
                  <td className="num">{formatRuNumber(row.ewT, 2)}</td>
                  <td className="num">{formatRuNumber(row.vwT, 2)}</td>
                  <td className="num">{formatRuNumber(row.ivolT, 2)}</td>
                  <td className="num">{formatPValue(row.ewP)}</td>
                  <td className="num">{formatPValue(row.ivolP)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
