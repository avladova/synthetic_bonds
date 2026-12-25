import React, { useMemo } from 'react';
import { quantile } from '../lib/prng';
import { formatPValue, formatRuNumber, formatSignedRu, starsFromP } from '../lib/exportUtils';
import type { ColumnWidthPreset, PanelRegressionResult, SimParams } from '../lib/types';
import { AcademicFigure } from './AcademicFigure';
import { AcademicBoxPlot, AcademicForestPlot, AcademicHistogram, AcademicScatterChart } from './SvgCharts';

interface FactorsViewProps {
  panel: PanelRegressionResult;
  params: SimParams;
  onChangeParams: (patch: Partial<SimParams>) => void;
  columnWidth: ColumnWidthPreset;
}

export function FactorsView({
  panel,
  params,
  onChangeParams,
  columnWidth,
}: FactorsViewProps) {
  // Sample scatter points evenly for visual clarity without SVG bloat
  const scatterPoints = useMemo(() => {
    const step = Math.max(1, Math.floor(panel.observations.length / 420));
    return panel.observations
      .filter((_, i) => i % step === 0)
      .map((o) => ({
        x: o.tauYears,
        y: o.yAnnualPct,
        flagged: o.marginBreach,
      }));
  }, [panel.observations]);

  const quarterlyBoxes = useMemo(() => {
    const codes: ('H6' | 'M6' | 'U6' | 'Z6')[] = ['H6', 'M6', 'U6', 'Z6'];
    const labels: Record<string, string> = {
      H6: 'H6 (март)',
      M6: 'M6 (июнь)',
      U6: 'U6 (сен)',
      Z6: 'Z6 (дек)',
    };
    return codes
      .map((code) => {
        const vals = panel.observations
          .filter((o) => o.seriesCode === code)
          .map((o) => o.yAnnualPct)
          .sort((a, b) => a - b);
        if (vals.length < 5) return null;
        return {
          label: labels[code],
          min: quantile(vals, 0.05),
          q25: quantile(vals, 0.25),
          median: quantile(vals, 0.5),
          q75: quantile(vals, 0.75),
          max: quantile(vals, 0.95),
        };
      })
      .filter(Boolean) as { label: string; min: number; q25: number; median: number; q75: number; max: number }[];
  }, [panel.observations]);

  const histValues = useMemo(() => panel.observations.map((o) => o.yAnnualPct), [panel.observations]);

  const depShareNegative = useMemo(() => {
    if (histValues.length === 0) return 0;
    return (histValues.filter((v) => v < 0).length / histValues.length) * 100;
  }, [histValues]);

  return (
    <div className="space-y-6">
      {/* Control bar for panel specification */}
      <div className="no-print flex flex-wrap items-center justify-between gap-4 border-b border-[#d4d4d4] pb-3 text-[12.5px]">
        <div className="font-serif text-[13.5px] text-[#262626]">
          Модель коррелированных случайных эффектов Mundlak (формула 10) · Наблюдений:{' '}
          <span className="font-mono tabular-nums font-medium">{panel.nObs}</span> · Эмитентов:{' '}
          <span className="font-mono tabular-nums font-medium">{panel.nFirms}</span> · R² ={' '}
          <span className="font-mono tabular-nums font-medium">{formatRuNumber(panel.r2, 3)}</span>
        </div>
        <label className="inline-flex items-center gap-2 cursor-pointer text-[12px] text-[#171717]">
          <input
            type="checkbox"
            checked={params.excludeLast5Days}
            onChange={(e) => onChangeParams({ excludeLast5Days: e.target.checked })}
            className="accent-[#0a0a0a] w-3.5 h-3.5 cursor-pointer"
          />
          Исключить входы в последние 5 торг. дней
        </label>
      </div>

      {/* Fig 9 & Fig 10 */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <AcademicFigure
          figNum={9}
          title="Оценка факторов доходности: модель Mundlak (95% ДИ)"
          caption="Точечные оценки коэффициентов при основных регрессорах (X_{i,t−1}, Z_{t−1}) с кластеризованными по эмитенту стандартными ошибками (Petersen, 2009). Зависимая переменная: годовая избыточная доходность к RUONIA (%). Интерпретация строго как условные статистические связи."
          fileSlug="panel_mundlak_forest"
          columnWidth={columnWidth}
          csvHeaders={['Переменная', 'Коэффициент', 'SE (класт.)', 't-стат.', 'p-значение', 'ДИ ниж.', 'ДИ верх.']}
          csvRows={panel.coefs.map((c) => [
            c.label,
            c.coef.toFixed(4),
            c.seClustered.toFixed(4),
            c.tStat.toFixed(3),
            c.pValue.toFixed(4),
            c.ciLow.toFixed(4),
            c.ciHigh.toFixed(4),
          ])}
        >
          {(svgId, svgRef) => (
            <AcademicForestPlot
              svgId={svgId}
              svgRef={svgRef}
              items={panel.coefs.map((c) => ({
                label: c.label,
                coef: c.coef,
                ciLow: c.ciLow,
                ciHigh: c.ciHigh,
                significant: c.pValue < 0.05,
              }))}
              xLabel="Коэффициент регрессии (п.п. годовой избыточной доходности)"
              height={275}
            />
          )}
        </AcademicFigure>

        <AcademicFigure
          figNum={10}
          title="Зависимость избыточной доходности от срока до экспирации τ"
          caption="Диаграмма рассеяния по всем допустимым датам входа 2026 г. Полые треугольники выделяют сделки, в которых на горизонте удержания фиксировался дефицит маржинальной ликвидности."
          fileSlug="scatter_tau_excess"
          columnWidth={columnWidth}
          csvHeaders={['Срок τ (лет)', 'Изб. доходность (% год.)', 'Дефицит маржи']}
          csvRows={scatterPoints.map((p) => [p.x.toFixed(4), p.y.toFixed(3), p.flagged ? 'ДА' : 'НЕТ'])}
        >
          {(svgId, svgRef) => (
            <AcademicScatterChart
              svgId={svgId}
              svgRef={svgRef}
              points={scatterPoints}
              xLabel="Срок до экспирации τ, лет"
              yLabel="Изб. доходность y_it, % год."
              height={275}
            />
          )}
        </AcademicFigure>
      </div>

      {/* Fig 11 & Fig 12 */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <AcademicFigure
          figNum={11}
          title="Распределение годовой избыточной доходности сделок"
          caption={`Гистограмма панели (${panel.nObs} наблюдений); среднее ${formatSignedRu(panel.meanDepVar, 2, '%')} годовых. Доля убыточных входов (y_it < 0) составляет ${formatRuNumber(depShareNegative, 1)}%. Штриховкой выделена область отрицательной избыточной доходности.`}
          fileSlug="histogram_excess_returns"
          columnWidth={columnWidth}
          csvHeaders={['Тикер', 'Серия', 'Дата входа', 'y_it (% год.)', 'y_term (%)']}
          csvRows={panel.observations.slice(0, 500).map((o) => [
            o.ticker,
            o.seriesCode,
            o.entryDate,
            o.yAnnualPct.toFixed(3),
            o.yTermPct.toFixed(3),
          ])}
        >
          {(svgId, svgRef) => (
            <AcademicHistogram
              svgId={svgId}
              svgRef={svgRef}
              values={histValues}
              xLabel="Годовая избыточная доходность y_it, % год."
              height={270}
            />
          )}
        </AcademicFigure>

        <AcademicFigure
          figNum={12}
          title="Коробчатые диаграммы доходности по квартальным сериям 2026 г."
          caption="Медиана (жирная линия), межквартильный размах (25–75%) и 5/95-процентильные «усы» годовой избыточной доходности по сериям H6, M6, U6 и Z6."
          fileSlug="boxplot_quarters_2026"
          columnWidth={columnWidth}
          csvHeaders={['Серия', 'P05', 'Q25', 'Медиана', 'Q75', 'P95']}
          csvRows={quarterlyBoxes.map((b) => [
            b.label,
            b.min.toFixed(2),
            b.q25.toFixed(2),
            b.median.toFixed(2),
            b.q75.toFixed(2),
            b.max.toFixed(2),
          ])}
        >
          {(svgId, svgRef) => (
            <AcademicBoxPlot
              svgId={svgId}
              svgRef={svgRef}
              groups={quarterlyBoxes}
              yLabel="Изб. доходность y_it, % год."
              height={270}
            />
          )}
        </AcademicFigure>
      </div>

      {/* Booktabs Table 7: Mundlak OLS Table */}
      <div className="border border-[#d4d4d4] bg-white p-5">
        <div className="mb-3">
          <p className="font-serif text-[14.5px] font-semibold text-[#0a0a0a]">
            Таблица 7. Результаты оценки панельной модели Mundlak (формула 10)
          </p>
          <p className="font-serif text-[12px] text-[#595959] italic mt-0.5">
            Включаются внутрифирменные средние Mundlak (RV20, ln(объём фьючерса)) и отраслевые индикаторы (базовая категория — «Финансы»). R² = {formatRuNumber(panel.r2, 3)}, скорр. R² = {formatRuNumber(panel.adjR2, 3)}, N = {panel.nObs}.
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="booktabs">
            <thead>
              <tr>
                <th>Регрессор</th>
                <th className="num">Коэфф. β</th>
                <th className="num">SE (класт.)</th>
                <th className="num">t-стат.</th>
                <th className="num">p-значение</th>
                <th className="num">95% ДИ</th>
              </tr>
            </thead>
            <tbody>
              {panel.coefs.map((c) => (
                <tr key={c.term}>
                  <td className="font-medium">{c.label}</td>
                  <td className="num">
                    {formatSignedRu(c.coef, 3)}
                    {starsFromP(c.pValue)}
                  </td>
                  <td className="num">{formatRuNumber(c.seClustered, 3)}</td>
                  <td className="num">{formatRuNumber(c.tStat, 2)}</td>
                  <td className="num">{formatPValue(c.pValue)}</td>
                  <td className="num text-[11.5px]">
                    [{formatRuNumber(c.ciLow, 2)}; {formatRuNumber(c.ciHigh, 2)}]
                  </td>
                </tr>
              ))}
              {panel.sectorDummies.slice(0, 4).map((c) => (
                <tr key={c.term} className="text-[#404040]">
                  <td>{c.label}</td>
                  <td className="num">
                    {formatSignedRu(c.coef, 3)}
                    {starsFromP(c.pValue)}
                  </td>
                  <td className="num">{formatRuNumber(c.seClustered, 3)}</td>
                  <td className="num">{formatRuNumber(c.tStat, 2)}</td>
                  <td className="num">{formatPValue(c.pValue)}</td>
                  <td className="num text-[11.5px]">
                    [{formatRuNumber(c.ciLow, 2)}; {formatRuNumber(c.ciHigh, 2)}]
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
