import React from 'react';
import { RotateCcw } from 'lucide-react';
import type { DataSourceMode, SeriesCode, SimParams } from '../lib/types';

interface ControlStripProps {
  params: SimParams;
  onChange: (patch: Partial<SimParams>) => void;
  onReset: () => void;
  dataSource: DataSourceMode;
  hasCustomCsv: boolean;
  onChangeDataSource: (mode: DataSourceMode) => void;
  onOpenDataTab: () => void;
}

export function ControlStrip({
  params,
  onChange,
  onReset,
  dataSource,
  hasCustomCsv,
  onChangeDataSource,
  onOpenDataTab,
}: ControlStripProps) {
  const segBtn = (active: boolean) =>
    `px-2.5 py-1 text-[11.5px] font-mono tabular-nums transition-colors whitespace-nowrap shrink-0 cursor-pointer border-r last:border-r-0 border-[#d4d4d4] ${
      active ? 'bg-[#0a0a0a] text-white font-medium' : 'bg-white text-[#262626] hover:bg-[#f0f0f0]'
    }`;

  return (
    <div className="no-print border border-[#d4d4d4] bg-[#f7f7f7] px-4 py-3 mb-6">
      <div className="flex flex-wrap items-end gap-x-5 gap-y-3">
        {/* Data Source Toggle */}
        <div className="flex flex-col gap-1">
          <span className="text-[11px] font-sans text-[#595959]">Источник данных</span>
          <div className="inline-flex border border-[#d4d4d4]">
            <button
              type="button"
              onClick={() => onChangeDataSource('real')}
              className={segBtn(dataSource === 'real')}
            >
              MOEX 2026 (реал.)
            </button>
            <button
              type="button"
              onClick={() => onChangeDataSource('scenario')}
              className={segBtn(dataSource === 'scenario')}
            >
              Сценарий (48)
            </button>
            <button
              type="button"
              onClick={() => (hasCustomCsv ? onChangeDataSource('custom_csv') : onOpenDataTab())}
              className={segBtn(dataSource === 'custom_csv')}
              title={hasCustomCsv ? 'Переключиться на загруженный CSV' : 'Загрузить свои CSV-файлы'}
            >
              {hasCustomCsv ? 'Мой CSV' : 'CSV…'}
            </button>
          </div>
        </div>
        {/* Financing Mode */}
        <div className="flex flex-col gap-1">
          <span className="text-[11px] font-sans text-[#595959]">Финансирование</span>
          <div className="inline-flex border border-[#d4d4d4]">
            <button
              type="button"
              onClick={() => onChange({ financingMode: 'cash' })}
              className={segBtn(params.financingMode === 'cash')}
            >
              Собств. (L=0)
            </button>
            <button
              type="button"
              onClick={() => onChange({ financingMode: 'leverage' })}
              className={segBtn(params.financingMode === 'leverage')}
            >
              Плечо 0,5×
            </button>
          </div>
        </div>

        {/* Borrow Spread (visible/active when leveraged) */}
        <div className={`flex flex-col gap-1 ${params.financingMode === 'cash' ? 'opacity-45' : ''}`}>
          <span className="text-[11px] font-sans text-[#595959]">Надбавка к RUONIA</span>
          <div className="inline-flex border border-[#d4d4d4]">
            {([0, 2, 5] as const).map((sp) => (
              <button
                key={sp}
                type="button"
                disabled={params.financingMode === 'cash'}
                onClick={() => onChange({ borrowSpreadPp: sp })}
                className={segBtn(params.borrowSpreadPp === sp)}
              >
                +{sp} п.п.
              </button>
            ))}
          </div>
        </div>

        {/* Additional execution cost c */}
        <div className="flex flex-col gap-1">
          <span className="text-[11px] font-sans text-[#595959]">Издержки c (круг, б.п.)</span>
          <div className="inline-flex border border-[#d4d4d4]">
            {([0, 5, 10, 20, 40] as const).map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => onChange({ execCostBps: c })}
                className={segBtn(params.execCostBps === c)}
              >
                {c}
              </button>
            ))}
          </div>
        </div>

        {/* Margin Requirement M_req */}
        <div className="flex flex-col gap-1">
          <span className="text-[11px] font-sans text-[#595959]">Обеспечение M_req</span>
          <div className="inline-flex border border-[#d4d4d4]">
            {([10, 20, 30] as const).map((mr) => (
              <button
                key={mr}
                type="button"
                onClick={() => onChange({ marginReqPct: mr })}
                className={segBtn(params.marginReqPct === mr)}
              >
                {mr}%
              </button>
            ))}
          </div>
        </div>

        {/* Reserve Lambda */}
        <div className="flex flex-col gap-1">
          <span className="text-[11px] font-sans text-[#595959]">Резерв λ (B = λ·M_req)</span>
          <div className="inline-flex border border-[#d4d4d4]">
            {([0, 0.5, 1, 2] as const).map((lam) => (
              <button
                key={lam}
                type="button"
                onClick={() => onChange({ reserveLambda: lam })}
                className={segBtn(params.reserveLambda === lam)}
              >
                {String(lam).replace('.', ',')}
              </button>
            ))}
          </div>
        </div>

        {/* Quarterly Series */}
        <div className="flex flex-col gap-1">
          <span className="text-[11px] font-sans text-[#595959]">Серия 2026 г.</span>
          <select
            value={params.seriesFilter}
            onChange={(e) => onChange({ seriesFilter: e.target.value as SeriesCode })}
            className="h-[26px] px-2 border border-[#d4d4d4] bg-white text-[11.5px] font-mono text-[#0a0a0a] focus:outline-none focus:border-[#0a0a0a] cursor-pointer"
          >
            <option value="ALL">Все (H6–Z6)</option>
            <option value="H6">H6 · Март</option>
            <option value="M6">M6 · Июнь</option>
            <option value="U6">U6 · Сентябрь</option>
            <option value="Z6">Z6 · Декабрь</option>
          </select>
        </div>

        {/* Reset */}
        <button
          type="button"
          onClick={onReset}
          title="Сбросить к базовому сценарию статьи (L=0, c=0, M_req=20%, λ=1)"
          className="ml-auto inline-flex items-center gap-1.5 px-2.5 py-1 text-[11.5px] font-sans text-[#404040] border border-[#d4d4d4] bg-white hover:bg-[#0a0a0a] hover:text-white hover:border-[#0a0a0a] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <RotateCcw className="w-3 h-3" />
          Базовый сценарий
        </button>
      </div>
    </div>
  );
}
