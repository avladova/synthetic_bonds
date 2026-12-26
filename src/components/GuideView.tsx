import React, { useState } from 'react';
import { Download, Upload } from 'lucide-react';
import { parseCustomCsvDataset } from '../lib/realDataLoader';
import type { LoadedDataset } from '../lib/realDataLoader';
import type { DataSourceMode } from '../lib/types';

interface GuideViewProps {
  realDatasetSummary: {
    pairsCount: number;
    quoteRowsCount: number;
    divRowsCount: number;
    periodFrom: string;
    periodTo: string;
  };
  dataSource: DataSourceMode;
  onChangeDataSource: (mode: DataSourceMode) => void;
  onUploadCustomDataset: (ds: LoadedDataset) => void;
}

export function GuideView({
  realDatasetSummary,
  dataSource,
  onChangeDataSource,
  onUploadCustomDataset,
}: GuideViewProps) {
  const [quotesFile, setQuotesFile] = useState<File | null>(null);
  const [macroFile, setMacroFile] = useState<File | null>(null);
  const [divFile, setDivFile] = useState<File | null>(null);
  const [uploadStatus, setUploadStatus] = useState<{ kind: 'idle' | 'ok' | 'err'; message: string }>({
    kind: 'idle',
    message: '',
  });

  const handleLoadCsv = async () => {
    if (!quotesFile) {
      setUploadStatus({ kind: 'err', message: 'Выберите файл котировок (quotes CSV).' });
      return;
    }
    try {
      const [qText, mText, dText] = await Promise.all([
        quotesFile.text(),
        macroFile ? macroFile.text() : Promise.resolve(undefined),
        divFile ? divFile.text() : Promise.resolve(undefined),
      ]);
      const res = parseCustomCsvDataset(qText, mText, dText);
      if (res.error || !res.dataset) {
        setUploadStatus({ kind: 'err', message: res.error ?? 'Не удалось разобрать CSV.' });
        return;
      }
      onUploadCustomDataset(res.dataset);
      setUploadStatus({
        kind: 'ok',
        message: `Загружено: ${res.dataset.pairs.length} пар, ${res.dataset.quoteRowsCount} строк (${res.dataset.periodFrom} — ${res.dataset.periodTo}). Активен режим «Мой CSV».`,
      });
    } catch (err) {
      setUploadStatus({
        kind: 'err',
        message: `Ошибка чтения файла: ${err instanceof Error ? err.message : 'неизвестная ошибка'}`,
      });
    }
  };

  return (
    <div className="space-y-8 max-w-[1040px]">
      {/* Section 1: Bundled REAL 2026 MOEX Dataset Downloads */}
      <section className="space-y-4 border-b border-[#d4d4d4] pb-6">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-serif text-[20px] font-semibold text-[#0a0a0a]">
            1. Подготовленные реальные данные MOEX + ЦБ РФ (2026 г.)
          </h2>
          <span className="font-mono text-[11.5px] text-[#595959]">
            {realDatasetSummary.pairsCount} пар · {realDatasetSummary.quoteRowsCount} строк · {realDatasetSummary.periodFrom} — {realDatasetSummary.periodTo}
          </span>
        </div>
        <p className="font-serif text-[14.5px] leading-relaxed text-[#262626]">
          В приложение уже встроен проверенный набор реальных дневных данных, выгруженный напрямую с официальных шлюзов <strong>Московской биржи (MOEX ISS API)</strong> и <strong>Банка России (cbr.ru)</strong>. Можно скачать любой из файлов ниже для проверки в Excel, Python или Stata:
        </p>

        <div className="overflow-x-auto">
          <table className="booktabs">
            <thead>
              <tr>
                <th>Файл (CSV, UTF-8 BOM, разделитель «;»)</th>
                <th>Состав данных</th>
                <th className="num">Объём</th>
                <th className="num">Скачать</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td className="font-mono text-[12px]">moex_2026_quotes.csv</td>
                <td>Дневные спот-цены закрытия (`TQBR`), цены закрытия/расчёта фьючерсов (`RFUD`), обороты и открытый интерес</td>
                <td className="num">18 615 строк</td>
                <td className="num">
                  <a
                    href="/data/moex_2026_quotes.csv"
                    download
                    className="inline-flex items-center gap-1 px-2 py-0.5 border border-[#d4d4d4] text-[#0a0a0a] hover:bg-[#0a0a0a] hover:text-white transition-colors"
                  >
                    <Download className="w-3 h-3" /> CSV
                  </a>
                </td>
              </tr>
              <tr>
                <td className="font-mono text-[12px]">moex_2026_contracts.csv</td>
                <td>Проверенные спецификации 42 поставочных пар: лоты (`LOTSIZE`), даты экспирации (`LSTTRADE`), тип исполнения</td>
                <td className="num">165 контрактов</td>
                <td className="num">
                  <a
                    href="/data/moex_2026_contracts.csv"
                    download
                    className="inline-flex items-center gap-1 px-2 py-0.5 border border-[#d4d4d4] text-[#0a0a0a] hover:bg-[#0a0a0a] hover:text-white transition-colors"
                  >
                    <Download className="w-3 h-3" /> CSV
                  </a>
                </td>
              </tr>
              <tr>
                <td className="font-mono text-[12px]">moex_2026_macro.csv</td>
                <td>Фактические дневные значения ключевой ставки Банка России и ставки `RUONIA` за 2026 год</td>
                <td className="num">250 дат</td>
                <td className="num">
                  <a
                    href="/data/moex_2026_macro.csv"
                    download
                    className="inline-flex items-center gap-1 px-2 py-0.5 border border-[#d4d4d4] text-[#0a0a0a] hover:bg-[#0a0a0a] hover:text-white transition-colors"
                  >
                    <Download className="w-3 h-3" /> CSV
                  </a>
                </td>
              </tr>
              <tr>
                <td className="font-mono text-[12px]">moex_2026_dividends_verified.csv</td>
                <td>Подтверждённые отсечки (T+1) и выплаты 2026 г. по ключевым голубым фишкам (SBER, LKOH, ROSN, TATN, NVTK и др.)</td>
                <td className="num">{realDatasetSummary.divRowsCount} выплат</td>
                <td className="num">
                  <a
                    href="/data/moex_2026_dividends_verified.csv"
                    download
                    className="inline-flex items-center gap-1 px-2 py-0.5 border border-[#d4d4d4] text-[#0a0a0a] hover:bg-[#0a0a0a] hover:text-white transition-colors"
                  >
                    <Download className="w-3 h-3" /> CSV
                  </a>
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <div className="flex flex-wrap items-center gap-3 pt-1">
          <button
            type="button"
            onClick={() => onChangeDataSource('real')}
            className={`px-3.5 py-1.5 text-[12px] font-medium border transition-colors cursor-pointer ${
              dataSource === 'real'
                ? 'bg-[#0a0a0a] text-white border-[#0a0a0a]'
                : 'bg-white text-[#0a0a0a] border-[#0a0a0a] hover:bg-[#f0f0f0]'
            }`}
          >
            Использовать реальные данные MOEX 2026
          </button>
          <button
            type="button"
            onClick={() => onChangeDataSource('scenario')}
            className={`px-3.5 py-1.5 text-[12px] font-medium border transition-colors cursor-pointer ${
              dataSource === 'scenario'
                ? 'bg-[#0a0a0a] text-white border-[#0a0a0a]'
                : 'bg-white text-[#0a0a0a] border-[#d4d4d4] hover:border-[#0a0a0a]'
            }`}
          >
            Переключить на сценарную модель (48 пар)
          </button>
        </div>

        <p className="font-serif text-[12.5px] italic text-[#525252]">
          Ограничение источников (п. 3.2 и 3.9 статьи): исторические внутридневные стаканы bid/ask, брокерские тарифы и биржевые таблицы ГО/дисконтов не публикуются в открытом потоке MOEX ISS — они моделируются параметрами <span className="font-mono not-italic text-[11.5px]">c</span>, <span className="font-mono not-italic text-[11.5px]">M_req</span> и <span className="font-mono not-italic text-[11.5px]">λ</span>. Из-за сплита/пересчёта контракта <span className="font-mono not-italic text-[11.5px]">T</span> (Т-Технологии) он автоматически исключён проверкой соотношения цен.
        </p>
      </section>

      {/* Section 2: Upload Custom CSV */}
      <section className="space-y-4 border-b border-[#d4d4d4] pb-6">
        <h2 className="font-serif text-[20px] font-semibold text-[#0a0a0a]">
          2. Загрузить собственные CSV-файлы
        </h2>
        <p className="font-serif text-[14px] text-[#262626] leading-relaxed">
          Вы можете подставить собственный период (например, 2024–2025 гг.), дополненный дивидендный календарь или выгрузку из QUIK/брокера. Обязателен только файл котировок с колонками <span className="font-mono text-[12px]">date;ticker;series;spot_close;fut_close_per_share</span>.
        </p>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <label className="border border-[#d4d4d4] bg-[#fafafa] p-3.5 cursor-pointer hover:border-[#0a0a0a] transition-colors flex flex-col gap-1.5">
            <span className="text-[11.5px] font-semibold text-[#0a0a0a]">Котировки (обязательно)</span>
            <input
              type="file"
              accept=".csv,text/csv"
              onChange={(e) => setQuotesFile(e.target.files?.[0] ?? null)}
              className="text-[11.5px] font-mono text-[#404040]"
            />
            <span className="text-[11px] font-mono text-[#595959] truncate">
              {quotesFile ? quotesFile.name : 'Формат moex_2026_quotes.csv'}
            </span>
          </label>

          <label className="border border-[#d4d4d4] bg-[#fafafa] p-3.5 cursor-pointer hover:border-[#0a0a0a] transition-colors flex flex-col gap-1.5">
            <span className="text-[11.5px] font-semibold text-[#0a0a0a]">Ставки RUONIA (опционально)</span>
            <input
              type="file"
              accept=".csv,text/csv"
              onChange={(e) => setMacroFile(e.target.files?.[0] ?? null)}
              className="text-[11.5px] font-mono text-[#404040]"
            />
            <span className="text-[11px] font-mono text-[#595959] truncate">
              {macroFile ? macroFile.name : 'По умолчанию: ЦБ РФ 2026'}
            </span>
          </label>

          <label className="border border-[#d4d4d4] bg-[#fafafa] p-3.5 cursor-pointer hover:border-[#0a0a0a] transition-colors flex flex-col gap-1.5">
            <span className="text-[11.5px] font-semibold text-[#0a0a0a]">Дивиденды (опционально)</span>
            <input
              type="file"
              accept=".csv,text/csv"
              onChange={(e) => setDivFile(e.target.files?.[0] ?? null)}
              className="text-[11.5px] font-mono text-[#404040]"
            />
            <span className="text-[11px] font-mono text-[#595959] truncate">
              {divFile ? divFile.name : 'По умолчанию: 18 выплат 2026'}
            </span>
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-4">
          <button
            type="button"
            onClick={handleLoadCsv}
            className="inline-flex items-center gap-2 px-4 py-2 bg-[#0a0a0a] text-white text-[12px] font-medium hover:bg-[#262626] transition-colors cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            Проверить и загрузить в модель
          </button>
          {uploadStatus.kind !== 'idle' && (
            <span className={`text-[12.5px] font-serif ${uploadStatus.kind === 'err' ? 'text-[#0a0a0a] underline' : 'text-[#171717]'}`}>
              {uploadStatus.message}
            </span>
          )}
        </div>
      </section>

      {/* Section 3: Exporting Charts */}
      <section className="space-y-3 border-b border-[#d4d4d4] pb-6">
        <h2 className="font-serif text-[20px] font-semibold text-[#0a0a0a]">
          3. Вставка графиков и таблиц в научную статью
        </h2>
        <ol className="list-decimal list-inside space-y-2 font-serif text-[14.5px] leading-relaxed text-[#262626]">
          <li>
            <strong>Word / LibreOffice Writer:</strong> нажмите <span className="font-mono text-[12px]">PNG</span> над рисунком или кнопку «Экспорт пакета» в шапке (доступна ширина колонки <span className="font-mono text-[12px]">85 мм</span> или <span className="font-mono text-[12px]">170 мм</span> при 300 dpi).
          </li>
          <li>
            <strong>LaTeX:</strong> скачайте векторный <span className="font-mono text-[12px]">SVG</span> и нажмите <span className="font-mono text-[12px]">LaTeX</span> для копирования готового блока <span className="font-mono text-[12px]">\begin{'{figure}'}</span>.
          </li>
          <li>
            <strong>Исходные данные:</strong> кнопка <span className="font-mono text-[12px]">CSV</span> сохраняет ряды графика с разделителем «;» и UTF-8 BOM для русского Excel.
          </li>
        </ol>
      </section>

      {/* Section 4: GitHub Publishing */}
      <section className="space-y-3">
        <h2 className="font-serif text-[20px] font-semibold text-[#0a0a0a]">
          4. Повторное обновление данных и публикация на GitHub
        </h2>
        <p className="font-serif text-[14px] text-[#262626] leading-relaxed">
          Для повторной выгрузки свежих котировок с MOEX ISS и ЦБ РФ локально запустите скрипт <span className="font-mono text-[12px]">scripts/fetch_moex_2026.mjs</span>. Чтобы выложить распакованный архив проекта на GitHub через терминал:
        </p>
        <pre className="bg-[#f7f7f7] border border-[#d4d4d4] p-4 font-mono text-[12px] leading-relaxed text-[#0a0a0a] overflow-x-auto">
{`git init
git add .
git commit -m "MOEX synthetic bonds 2026 with real ISS/CBR data"
git branch -M main
git remote add origin https://github.com/<ВАШ_ЛОГИН>/<ИМЯ_РЕПОЗИТОРИЯ>.git
git push -u origin main`}
        </pre>
      </section>
    </div>
  );
}
