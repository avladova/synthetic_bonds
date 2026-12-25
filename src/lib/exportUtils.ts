import type { ColumnWidthPreset } from './types';

export function formatRuNumber(val: number, digits = 2): string {
  if (!Number.isFinite(val)) return '—';
  return val.toFixed(digits).replace('.', ',');
}

export function formatSignedRu(val: number, digits = 2, suffix = ''): string {
  if (!Number.isFinite(val)) return '—';
  const sign = val > 0 ? '+' : val < 0 ? '−' : '';
  return `${sign}${Math.abs(val).toFixed(digits).replace('.', ',')}${suffix}`;
}

export function formatPValue(p: number): string {
  if (p < 0.001) return '<0,001';
  return formatRuNumber(p, 3);
}

export function formatRubMln(rub: number, digits = 2): string {
  return `${formatRuNumber(rub / 1_000_000, digits)} млн ₽`;
}

export function starsFromP(p: number): string {
  if (p < 0.01) return '***';
  if (p < 0.05) return '**';
  if (p < 0.1) return '*';
  return '';
}

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Prepare a clean, standalone, publication-ready SVG string from a live DOM SVG element.
 * Removes interactive tooltips/crosshairs and sets white paper background + font fallbacks.
 */
export function serializeCleanSvg(svgEl: SVGSVGElement): string {
  const clone = svgEl.cloneNode(true) as SVGSVGElement;

  // Strip interactive-only elements
  clone.querySelectorAll('[data-export-exclude="true"]').forEach((n) => n.remove());

  const vb = svgEl.getAttribute('viewBox') || '0 0 680 340';
  const [, , vbW, vbH] = vb.split(/\s+/).map(Number);
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  clone.setAttribute('xmlns:xlink', 'http://www.w3.org/1999/xlink');
  clone.setAttribute('width', String(vbW || 680));
  clone.setAttribute('height', String(vbH || 340));

  // Ensure crisp white background rectangle for print journals
  const bg = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
  bg.setAttribute('x', '0');
  bg.setAttribute('y', '0');
  bg.setAttribute('width', '100%');
  bg.setAttribute('height', '100%');
  bg.setAttribute('fill', '#ffffff');
  clone.insertBefore(bg, clone.firstChild);

  const serializer = new XMLSerializer();
  return `<?xml version="1.0" encoding="UTF-8"?>\n${serializer.serializeToString(clone)}`;
}

export function exportSvgElement(svgEl: SVGSVGElement, filename: string): void {
  const svgStr = serializeCleanSvg(svgEl);
  const blob = new Blob([svgStr], { type: 'image/svg+xml;charset=utf-8' });
  triggerDownload(blob, filename.endsWith('.svg') ? filename : `${filename}.svg`);
}

/**
 * Export SVG element as a crisp 300-DPI PNG scaled to journal column width
 * (single column = 85 mm -> 1004 px; double column = 170 mm -> 2008 px).
 */
export async function exportPng300Dpi(
  svgEl: SVGSVGElement,
  filename: string,
  widthPreset: ColumnWidthPreset = 'double',
): Promise<void> {
  const svgStr = serializeCleanSvg(svgEl);
  const vb = svgEl.getAttribute('viewBox') || '0 0 680 340';
  const [, , vbW, vbH] = vb.split(/\s+/).map(Number);
  const aspect = (vbH || 340) / (vbW || 680);

  // Exact pixels for 300 dpi: mm * 300 / 25.4
  const targetWidthPx = widthPreset === 'single' ? 1004 : 2008;
  const targetHeightPx = Math.round(targetWidthPx * aspect);

  const img = new Image();
  const svgBlob = new Blob([svgStr], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(svgBlob);

  await new Promise<void>((resolve, reject) => {
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = targetWidthPx;
      canvas.height = targetHeightPx;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, targetWidthPx, targetHeightPx);
        ctx.drawImage(img, 0, 0, targetWidthPx, targetHeightPx);
        canvas.toBlob((blob) => {
          if (blob) {
            triggerDownload(blob, filename.endsWith('.png') ? filename : `${filename}.png`);
          }
          URL.revokeObjectURL(url);
          resolve();
        }, 'image/png');
      } else {
        URL.revokeObjectURL(url);
        reject(new Error('Canvas context unavailable'));
      }
    };
    img.onerror = (err) => {
      URL.revokeObjectURL(url);
      reject(err);
    };
    img.src = url;
  });
}

/**
 * Export tabular rows as UTF-8 BOM semicolon-delimited CSV for Russian Excel compatibility.
 */
export function exportCsv(headers: string[], rows: (string | number | null)[][], filename: string): void {
  const esc = (v: string | number | null) => {
    if (v === null || v === undefined) return '';
    const s = String(v);
    if (/[";\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
    return s;
  };
  const lines = [headers.map(esc).join(';'), ...rows.map((r) => r.map(esc).join(';'))];
  const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
  triggerDownload(blob, filename.endsWith('.csv') ? filename : `${filename}.csv`);
}

export function buildLatexFigureSnippet(figNum: number, title: string, caption: string, fileSlug: string, widthPreset: ColumnWidthPreset): string {
  const widthSpec = widthPreset === 'single' ? '0.48\\textwidth' : '\\textwidth';
  const env = widthPreset === 'single' ? 'figure' : 'figure*';
  return `\\begin{${env}}[htbp]
  \\centering
  \\includegraphics[width=${widthSpec}]{${fileSlug}.pdf}
  \\caption{${title}. ${caption}}
  \\label{fig:${fileSlug}_${figNum}}
\\end{${env}}`;
}
