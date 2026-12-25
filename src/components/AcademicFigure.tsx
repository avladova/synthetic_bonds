import React, { useRef, useState } from 'react';
import { Check, Copy, Download } from 'lucide-react';
import { buildLatexFigureSnippet, exportCsv, exportPng300Dpi, exportSvgElement } from '../lib/exportUtils';
import type { ColumnWidthPreset } from '../lib/types';

export interface AcademicFigureProps {
  figNum: number;
  title: string;
  caption: string;
  sourceNote?: string;
  fileSlug: string;
  columnWidth: ColumnWidthPreset;
  csvHeaders?: string[];
  csvRows?: (string | number | null)[][];
  children: (svgId: string, svgRef: React.RefObject<SVGSVGElement | null>) => React.ReactNode;
  className?: string;
}

export function AcademicFigure({
  figNum,
  title,
  caption,
  sourceNote = 'Источник: расчёты автора по сценарной модели ММВБ (2026 г.).',
  fileSlug,
  columnWidth,
  csvHeaders,
  csvRows,
  children,
  className = '',
}: AcademicFigureProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const svgId = `fig-${figNum}-${fileSlug}`;
  const [copiedMode, setCopiedMode] = useState<'none' | 'caption' | 'latex'>('none');
  const [exportingPng, setExportingPng] = useState(false);

  const handleSvg = () => {
    if (svgRef.current) {
      exportSvgElement(svgRef.current, `ris_${figNum}_${fileSlug}.svg`);
    }
  };

  const handlePng = async () => {
    if (!svgRef.current || exportingPng) return;
    setExportingPng(true);
    try {
      await exportPng300Dpi(svgRef.current, `ris_${figNum}_${fileSlug}_300dpi.png`, columnWidth);
    } finally {
      setExportingPng(false);
    }
  };

  const handleCsv = () => {
    if (csvHeaders && csvRows) {
      exportCsv(csvHeaders, csvRows, `ris_${figNum}_${fileSlug}_data.csv`);
    }
  };

  const handleCopyCaption = async () => {
    const text = `Рис. ${figNum}. ${title}. ${caption} ${sourceNote}`;
    await navigator.clipboard?.writeText(text);
    setCopiedMode('caption');
    setTimeout(() => setCopiedMode('none'), 1600);
  };

  const handleCopyLatex = async () => {
    const snippet = buildLatexFigureSnippet(figNum, title, caption, fileSlug, columnWidth);
    await navigator.clipboard?.writeText(snippet);
    setCopiedMode('latex');
    setTimeout(() => setCopiedMode('none'), 1600);
  };

  return (
    <figure
      data-figure-export-id={svgId}
      data-figure-num={figNum}
      data-figure-title={title}
      className={`border border-[#d4d4d4] bg-white p-5 flex flex-col justify-between ${className}`}
    >
      {/* Top figure title bar */}
      <div className="flex flex-wrap items-baseline justify-between gap-3 pb-3 border-b border-[#e5e5e5]">
        <div className="min-w-0">
          <p className="font-serif text-[15px] font-semibold text-[#0a0a0a] leading-snug">
            <span className="font-mono text-[13px] font-semibold mr-2 tabular-nums">Рис. {figNum}.</span>
            {title}
          </p>
        </div>
        <div className="no-print flex items-center gap-1.5 text-[11px] font-mono shrink-0">
          <button
            type="button"
            onClick={handleSvg}
            title="Скачать векторный SVG для вёрстки"
            className="px-2 py-1 border border-[#d4d4d4] text-[#171717] hover:bg-[#0a0a0a] hover:text-white hover:border-[#0a0a0a] transition-colors inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3 h-3" />
            SVG
          </button>
          <button
            type="button"
            onClick={handlePng}
            disabled={exportingPng}
            title={`Скачать PNG 300 dpi (${columnWidth === 'single' ? '85 мм' : '170 мм'})`}
            className="px-2 py-1 border border-[#d4d4d4] text-[#171717] hover:bg-[#0a0a0a] hover:text-white hover:border-[#0a0a0a] transition-colors inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
          >
            PNG
          </button>
          {csvHeaders && csvRows && (
            <button
              type="button"
              onClick={handleCsv}
              title="Скачать исходные данные в CSV"
              className="px-2 py-1 border border-[#d4d4d4] text-[#171717] hover:bg-[#0a0a0a] hover:text-white hover:border-[#0a0a0a] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              CSV
            </button>
          )}
          <button
            type="button"
            onClick={handleCopyCaption}
            title="Скопировать академическую подпись"
            className="px-2 py-1 border border-[#d4d4d4] text-[#404040] hover:bg-[#0a0a0a] hover:text-white hover:border-[#0a0a0a] transition-colors inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
          >
            {copiedMode === 'caption' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
            Подпись
          </button>
          <button
            type="button"
            onClick={handleCopyLatex}
            title="Скопировать код окружения LaTeX"
            className="px-2 py-1 border border-[#d4d4d4] text-[#404040] hover:bg-[#0a0a0a] hover:text-white hover:border-[#0a0a0a] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {copiedMode === 'latex' ? 'OK' : 'LaTeX'}
          </button>
        </div>
      </div>

      {/* Pure white SVG stage */}
      <div className="my-3 w-full overflow-x-auto">{children(svgId, svgRef)}</div>

      {/* Journal caption footer */}
      <figcaption className="pt-2.5 border-t border-[#e5e5e5] font-serif text-[12.5px] leading-relaxed text-[#404040]">
        <span className="italic">{caption}</span>{' '}
        <span className="text-[#595959] not-italic">{sourceNote}</span>
      </figcaption>
    </figure>
  );
}
