import React, { useState } from 'react';
import { Check, Copy, Download, X } from 'lucide-react';
import { exportPng300Dpi, exportSvgElement } from '../lib/exportUtils';
import type { ColumnWidthPreset } from '../lib/types';

interface ExportModalProps {
  open: boolean;
  onClose: () => void;
  columnWidth: ColumnWidthPreset;
  onChangeWidth: (w: ColumnWidthPreset) => void;
}

export function ExportModal({ open, onClose, columnWidth, onChangeWidth }: ExportModalProps) {
  const [busy, setBusy] = useState(false);
  const [copiedCaptions, setCopiedCaptions] = useState(false);

  if (!open) return null;

  const figNodes = Array.from(document.querySelectorAll('figure[data-figure-export-id]')) as HTMLElement[];

  const handleBatchExport = async (fmt: 'svg' | 'png') => {
    setBusy(true);
    try {
      for (const node of figNodes) {
        const svg = node.querySelector('svg');
        const num = node.getAttribute('data-figure-num') ?? 'x';
        const slug = node.getAttribute('data-figure-export-id') ?? `fig_${num}`;
        if (!svg) continue;
        if (fmt === 'svg') {
          exportSvgElement(svg, `${slug}.svg`);
        } else {
          await exportPng300Dpi(svg, `${slug}_300dpi.png`, columnWidth);
        }
        await new Promise((r) => setTimeout(r, 140));
      }
    } finally {
      setBusy(false);
    }
  };

  const handleCopyAllCaptions = async () => {
    const lines = figNodes.map((node) => {
      const num = node.getAttribute('data-figure-num') ?? '';
      const title = node.getAttribute('data-figure-title') ?? '';
      const cap = node.querySelector('figcaption')?.textContent?.trim() ?? '';
      return `Рис. ${num}. ${title}. ${cap}`;
    });
    await navigator.clipboard?.writeText(lines.join('\n\n'));
    setCopiedCaptions(true);
    setTimeout(() => setCopiedCaptions(false), 1800);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="bg-white border border-[#0a0a0a] w-full max-w-lg p-6 space-y-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 border-b border-[#d4d4d4] pb-3">
          <div>
            <h3 className="font-serif text-[20px] font-semibold text-[#0a0a0a]">Экспорт графиков для статьи</h3>
            <p className="text-[12px] text-[#595959] mt-0.5">
              Строгое чёрно-белое оформление для вёрстки в Word и LaTeX.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-[#404040] hover:text-[#0a0a0a] cursor-pointer"
            aria-label="Закрыть"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Column width selector */}
        <div className="space-y-2">
          <div className="text-[12px] font-medium text-[#0a0a0a]">Ширина печатной колонки (для PNG 300 dpi)</div>
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => onChangeWidth('single')}
              className={`p-3 border text-left cursor-pointer transition-colors ${
                columnWidth === 'single' ? 'border-[#0a0a0a] bg-[#0a0a0a] text-white' : 'border-[#d4d4d4] hover:bg-[#f7f7f7]'
              }`}
            >
              <div className="font-mono text-[13px] font-semibold">85 мм (1004 px)</div>
              <div className={`text-[11px] mt-0.5 ${columnWidth === 'single' ? 'text-[#d4d4d4]' : 'text-[#595959]'}`}>
                Одинарная колонка
              </div>
            </button>
            <button
              type="button"
              onClick={() => onChangeWidth('double')}
              className={`p-3 border text-left cursor-pointer transition-colors ${
                columnWidth === 'double' ? 'border-[#0a0a0a] bg-[#0a0a0a] text-white' : 'border-[#d4d4d4] hover:bg-[#f7f7f7]'
              }`}
            >
              <div className="font-mono text-[13px] font-semibold">170 мм (2008 px)</div>
              <div className={`text-[11px] mt-0.5 ${columnWidth === 'double' ? 'text-[#d4d4d4]' : 'text-[#595959]'}`}>
                Полная ширина полосы
              </div>
            </button>
          </div>
        </div>

        {/* Detected figures on current tab */}
        <div className="space-y-2">
          <div className="text-[12px] font-medium text-[#0a0a0a]">
            Рисунки на текущей вкладке ({figNodes.length})
          </div>
          <div className="border border-[#d4d4d4] divide-y divide-[#e5e5e5] max-h-40 overflow-y-auto">
            {figNodes.map((node) => (
              <div key={node.getAttribute('data-figure-export-id')} className="px-3 py-2 text-[12px] font-serif text-[#171717]">
                <span className="font-mono font-semibold mr-2">Рис. {node.getAttribute('data-figure-num')}.</span>
                {node.getAttribute('data-figure-title')}
              </div>
            ))}
          </div>
        </div>

        {/* Action buttons */}
        <div className="flex flex-wrap items-center gap-2.5 pt-2 border-t border-[#d4d4d4]">
          <button
            type="button"
            disabled={busy || figNodes.length === 0}
            onClick={() => handleBatchExport('svg')}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#0a0a0a] text-white text-[12px] font-medium hover:bg-[#262626] transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Скачать все SVG
          </button>
          <button
            type="button"
            disabled={busy || figNodes.length === 0}
            onClick={() => handleBatchExport('png')}
            className="inline-flex items-center gap-1.5 px-4 py-2 border border-[#0a0a0a] text-[#0a0a0a] text-[12px] font-medium hover:bg-[#f0f0f0] transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            {busy ? 'Экспорт…' : 'Скачать PNG 300 dpi'}
          </button>
          <button
            type="button"
            disabled={figNodes.length === 0}
            onClick={handleCopyAllCaptions}
            className="ml-auto inline-flex items-center gap-1.5 px-3 py-2 border border-[#d4d4d4] text-[#404040] text-[12px] hover:border-[#0a0a0a] hover:text-[#0a0a0a] transition-colors cursor-pointer whitespace-nowrap"
          >
            {copiedCaptions ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            {copiedCaptions ? 'Скопировано' : 'Все подписи'}
          </button>
        </div>
      </div>
    </div>
  );
}
