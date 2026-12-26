#!/usr/bin/env node
/**
 * Fetches REAL 2026 daily market data directly from official public endpoints:
 *  - Bank of Russia (cbr.ru): daily Key Rate & RUONIA (2026)
 *  - Moscow Exchange ISS (iss.moex.com): TQBR spot close/volume & RFUD deliverable
 *    single-stock futures H6, M6, U6, Z6 (close, settleprice, volume, value, OI),
 *    exact LOTSIZE, LSTTRADE, LSTDELDATE, and CONTRACTNAME.
 *
 * Outputs:
 *  - src/data/moexReal2026.json   (bundled real dataset for the web app)
 *  - public/data/moex_2026_macro.csv
 *  - public/data/moex_2026_contracts.csv
 *  - public/data/moex_2026_quotes.csv
 *  - public/data/moex_2026_dividends_template.csv
 *
 * Note on TLS: On environments missing the Russian National CA root bundle,
 * you may pass NODE_TLS_REJECT_UNAUTHORIZED=0 when running this offline data-prep script.
 */
import fs from 'fs';
import path from 'path';

const OUT_JSON = path.resolve('src/data/moexReal2026.json');
const OUT_PUBLIC = path.resolve('public/data');

// Verified candidate mapping: 2-char FORTS prefix -> { ticker (TQBR), sector, marketCapBln }
// Every entry is double-checked against MOEX ISS /securities/{prefix}M6.json!
const CANDIDATES = [
  // Финансы
  { prefix: 'SR', ticker: 'SBER', name: 'Сбербанк (ао)', sector: 'Финансы', capBln: 6960 },
  { prefix: 'SP', ticker: 'SBERP', name: 'Сбербанк (ап)', sector: 'Финансы', capBln: 305 },
  { prefix: 'VB', ticker: 'VTBR', name: 'Банк ВТБ', sector: 'Финансы', capBln: 505 },
  { prefix: 'TB', ticker: 'T', name: 'Т-Технологии', sector: 'Финансы', capBln: 850 },
  { prefix: 'ME', ticker: 'MOEX', name: 'Московская биржа', sector: 'Финансы', capBln: 488 },
  { prefix: 'BS', ticker: 'BSPB', name: 'Банк Санкт-Петербург', sector: 'Финансы', capBln: 165 },
  { prefix: 'CB', ticker: 'CBOM', name: 'МКБ', sector: 'Финансы', capBln: 325 },
  { prefix: 'SC', ticker: 'SVCB', name: 'Совкомбанк', sector: 'Финансы', capBln: 322 },
  // Нефть и газ
  { prefix: 'LK', ticker: 'LKOH', name: 'ЛУКОЙЛ', sector: 'Нефть и газ', capBln: 4860 },
  { prefix: 'GZ', ticker: 'GAZP', name: 'Газпром', sector: 'Нефть и газ', capBln: 3360 },
  { prefix: 'RN', ticker: 'ROSN', name: 'Роснефть', sector: 'Нефть и газ', capBln: 5810 },
  { prefix: 'NV', ticker: 'NVTK', name: 'НОВАТЭК', sector: 'Нефть и газ', capBln: 3310 },
  { prefix: 'SO', ticker: 'SIBN', name: 'Газпром нефть', sector: 'Нефть и газ', capBln: 2960 },
  { prefix: 'TT', ticker: 'TATN', name: 'Татнефть (ао)', sector: 'Нефть и газ', capBln: 1475 },
  { prefix: 'SN', ticker: 'SNGS', name: 'Сургутнефтегаз (ао)', sector: 'Нефть и газ', capBln: 958 },
  { prefix: 'SG', ticker: 'SNGSP', name: 'Сургутнефтегаз (ап)', sector: 'Нефть и газ', capBln: 448 },
  { prefix: 'TN', ticker: 'TRNFP', name: 'Транснефть (ап)', sector: 'Нефть и газ', capBln: 890 },
  { prefix: 'BN', ticker: 'BANE', name: 'Башнефть (ао)', sector: 'Нефть и газ', capBln: 330 },
  // Металлургия
  { prefix: 'GK', ticker: 'GMKN', name: 'ГМК Норникель', sector: 'Металлургия', capBln: 1930 },
  { prefix: 'CH', ticker: 'CHMF', name: 'Северсталь', sector: 'Металлургия', capBln: 1085 },
  { prefix: 'NM', ticker: 'NLMK', name: 'НЛМК', sector: 'Металлургия', capBln: 887 },
  { prefix: 'MG', ticker: 'MAGN', name: 'ММК', sector: 'Металлургия', capBln: 440 },
  { prefix: 'AL', ticker: 'ALRS', name: 'АЛРОСА', sector: 'Металлургия', capBln: 423 },
  { prefix: 'RL', ticker: 'RUAL', name: 'РУСАЛ', sector: 'Металлургия', capBln: 580 },
  { prefix: 'MC', ticker: 'MTLR', name: 'Мечел (ао)', sector: 'Металлургия', capBln: 49 },
  { prefix: 'SE', ticker: 'SPBE', name: 'СПБ Биржа', sector: 'Финансы', capBln: 45 },
  // ИТ и телеком
  { prefix: 'YD', ticker: 'YDEX', name: 'Яндекс', sector: 'ИТ и телеком', capBln: 1610 },
  { prefix: 'MT', ticker: 'MTSS', name: 'МТС', sector: 'ИТ и телеком', capBln: 475 },
  { prefix: 'RT', ticker: 'RTKM', name: 'Ростелеком (ао)', sector: 'ИТ и телеком', capBln: 235 },
  { prefix: 'PS', ticker: 'POSI', name: 'Positive Technologies', sector: 'ИТ и телеком', capBln: 117 },
  { prefix: 'HD', ticker: 'HEAD', name: 'Хэдхантер', sector: 'ИТ и телеком', capBln: 192 },
  { prefix: 'VK', ticker: 'VKCO', name: 'ВК', sector: 'ИТ и телеком', capBln: 75 },
  { prefix: 'AS', ticker: 'ASTR', name: 'Группа Астра', sector: 'ИТ и телеком', capBln: 99 },
  // Потребительский и недвижимость
  { prefix: 'X5', ticker: 'X5', name: 'ИКС 5', sector: 'Потребительский', capBln: 845 },
  { prefix: 'MN', ticker: 'MGNT', name: 'Магнит', sector: 'Потребительский', capBln: 528 },
  { prefix: 'OZ', ticker: 'OZON', name: 'Озон', sector: 'Потребительский', capBln: 848 },
  { prefix: 'AK', ticker: 'AFKS', name: 'АФК Система', sector: 'Потребительский', capBln: 162 },
  { prefix: 'PI', ticker: 'PIKK', name: 'ГК ПИК', sector: 'Потребительский', capBln: 410 },
  { prefix: 'LE', ticker: 'LEAS', name: 'ЛК Европлан', sector: 'Финансы', capBln: 90 },
  { prefix: 'SM', ticker: 'SMLT', name: 'Самолет', sector: 'Потребительский', capBln: 95 },
  // Электроэнергетика
  { prefix: 'IR', ticker: 'IRAO', name: 'Интер РАО', sector: 'Электроэнергетика', capBln: 409 },
  { prefix: 'HY', ticker: 'HYDR', name: 'РусГидро', sector: 'Электроэнергетика', capBln: 246 },
  { prefix: 'FE', ticker: 'FESH', name: 'ДВМП', sector: 'Транспорт', capBln: 180 },
  { prefix: 'UP', ticker: 'UPRO', name: 'Юнипро', sector: 'Электроэнергетика', capBln: 125 },
  // Химия и транспорт
  { prefix: 'PH', ticker: 'PHOR', name: 'ФосАгро', sector: 'Химия и удобрения', capBln: 831 },
  { prefix: 'AF', ticker: 'AFLT', name: 'Аэрофлот', sector: 'Транспорт', capBln: 256 },
  { prefix: 'FL', ticker: 'FLOT', name: 'Совкомфлот', sector: 'Транспорт', capBln: 233 },
  { prefix: 'NM', ticker: 'NMTP', name: 'НМТП', sector: 'Транспорт', capBln: 186 }, // skipped if dup prefix
];

async function fetchJson(url, retries = 2) {
  for (let i = 0; i <= retries; i++) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(15000) });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return await r.json();
    } catch (e) {
      if (i === retries) throw e;
      await new Promise((res) => setTimeout(res, 400 * (i + 1)));
    }
  }
}

function parseCbrTable(html) {
  const map = new Map();
  const rowRe = /<tr>([\s\S]*?)<\/tr>/gi;
  let m;
  while ((m = rowRe.exec(html)) !== null) {
    const cells = [];
    const tdRe = /<td[^>]*>([\s\S]*?)<\/td>/gi;
    let c;
    while ((c = tdRe.exec(m[1])) !== null) {
      cells.push(c[1].replace(/<[^>]+>/g, '').trim());
    }
    if (cells.length >= 2) {
      const dm = cells[0].match(/^(\d{2})\.(\d{2})\.(\d{4})$/);
      if (dm) {
        const iso = `${dm[3]}-${dm[2]}-${dm[1]}`;
        const val = parseFloat(cells[1].replace(/\s+/g, '').replace(',', '.'));
        if (Number.isFinite(val)) map.set(iso, val / 100);
      }
    }
  }
  return map;
}

async function fetchPaginatedHistory(baseUrl) {
  const rows = [];
  for (let start = 0; start < 2000; start += 100) {
    const sep = baseUrl.includes('?') ? '&' : '?';
    const j = await fetchJson(`${baseUrl}${sep}start=${start}`);
    const data = j.history?.data ?? [];
    if (!data.length) break;
    rows.push(...data);
    if (data.length < 100) break;
  }
  return rows;
}

function writeCsv(filePath, headers, rows) {
  const esc = (v) => {
    if (v === null || v === undefined) return '';
    const s = String(v);
    return /[";\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = [headers.map(esc).join(';'), ...rows.map((r) => r.map(esc).join(';'))];
  fs.writeFileSync(filePath, '\uFEFF' + lines.join('\r\n'), 'utf8');
}

async function main() {
  fs.mkdirSync(path.dirname(OUT_JSON), { recursive: true });
  fs.mkdirSync(OUT_PUBLIC, { recursive: true });

  console.log('1) Fetching CBR Key Rate & RUONIA (2026)...');
  const [krHtml, ruHtml] = await Promise.all([
    fetch('https://www.cbr.ru/hd_base/KeyRate/?UniDbQuery.Posted=True&UniDbQuery.From=01.01.2026&UniDbQuery.To=25.12.2026').then((r) => r.text()),
    fetch('https://www.cbr.ru/hd_base/ruonia/dynamics/?UniDbQuery.Posted=True&UniDbQuery.From=01.01.2026&UniDbQuery.To=25.12.2026').then((r) => r.text()),
  ]);
  const keyRateMap = parseCbrTable(krHtml);
  const ruoniaMap = parseCbrTable(ruHtml);
  console.log(`   CBR dates: keyRate=${keyRateMap.size}, ruonia=${ruoniaMap.size}`);

  // Use SBER trading calendar for 2026 (plus Dec 2025 for initial RV20)
  console.log('2) Fetching MOEX 2026 trading calendar from SBER...');
  const sberHist = await fetchPaginatedHistory(
    'https://iss.moex.com/iss/history/engines/stock/markets/shares/boards/TQBR/securities/SBER.json?from=2026-01-01&till=2026-12-25&iss.meta=off&history.columns=TRADEDATE,CLOSE,VOLUME,VALUE',
  );
  const calendar = sberHist.filter((r) => r[1] !== null).map((r) => r[0]);
  console.log(`   Trading days in 2026: ${calendar.length} (${calendar[0]} .. ${calendar[calendar.length - 1]})`);

  // Build aligned macro array (carry forward last known CBR rate if holiday/lag)
  let lastKr = 0.16;
  let lastRu = 0.1575;
  const macro = calendar.map((date, idx) => {
    if (keyRateMap.has(date)) lastKr = keyRateMap.get(date);
    if (ruoniaMap.has(date)) lastRu = ruoniaMap.get(date);
    return {
      idx,
      date,
      label: `${date.slice(8, 10)}.${date.slice(5, 7)}`,
      keyRate: Number(lastKr.toFixed(4)),
      ruonia: Number(lastRu.toFixed(4)),
    };
  });

  // Deduplicate prefixes
  const seenPrefixes = new Set();
  const uniqueCandidates = CANDIDATES.filter((c) => {
    if (seenPrefixes.has(c.prefix)) return false;
    seenPrefixes.add(c.prefix);
    return true;
  });

  console.log(`3) Verifying ${uniqueCandidates.length} MOEX single-stock futures contracts & fetching history...`);
  const seriesCodes = ['H6', 'M6', 'U6', 'Z6'];
  const verifiedPairs = [];
  const contractsOut = [];
  const quotesCsvRows = [];
  const contractsCsvRows = [];

  for (const cand of uniqueCandidates) {
    try {
      const m6Code = `${cand.prefix}M6`;
      const descRes = await fetchJson(`https://iss.moex.com/iss/securities/${m6Code}.json?iss.meta=off&iss.only=description`);
      const descArr = descRes.description?.data ?? [];
      if (!descArr.length) continue;
      const desc = Object.fromEntries(descArr.map((r) => [r[0], r[2]]));
      if (desc.GROUPTYPE !== 'Акции') {
        console.log(`   skip ${m6Code}: GROUPTYPE=${desc.GROUPTYPE}`);
        continue;
      }
      const lotSize = Number(desc.LOTSIZE) || 1;
      const execType = desc.EXECTYPE || '';
      const contractName = desc.CONTRACTNAME || cand.name;

      // Verify spot history on TQBR (also fetch Dec 2025 for initial RV20? We store 2026 aligned + pre-RV)
      const spotRows = await fetchPaginatedHistory(
        `https://iss.moex.com/iss/history/engines/stock/markets/shares/boards/TQBR/securities/${cand.ticker}.json?from=2026-01-01&till=2026-12-25&iss.meta=off&history.columns=TRADEDATE,CLOSE,VOLUME,VALUE`,
      );
      const validSpot = spotRows.filter((r) => r[1] !== null && r[1] > 0);
      if (validSpot.length < 180) {
        console.log(`   skip ${cand.ticker}: only ${validSpot.length} spot days`);
        continue;
      }
      const spotMap = new Map(validSpot.map((r) => [r[0], { close: Number(r[1]), vol: Number(r[2] || 0), val: Number(r[3] || 0) }]));

      // Sanity check ratio of M6 futures price / lotSize vs spot price on a common date
      const m6Rows = await fetchPaginatedHistory(
        `https://iss.moex.com/iss/history/engines/futures/markets/forts/boards/RFUD/securities/${m6Code}.json?from=2026-01-01&till=2026-07-01&iss.meta=off&history.columns=TRADEDATE,CLOSE,SETTLEPRICE,VOLUME,VALUE,OPENPOSITION`,
      );
      const m6Check = m6Rows.find((r) => (r[1] || r[2]) && spotMap.has(r[0]));
      if (!m6Check) {
        console.log(`   skip ${m6Code}: no overlapping M6 quote`);
        continue;
      }
      const futPerShare = (m6Check[1] || m6Check[2]) / lotSize;
      const spotPx = spotMap.get(m6Check[0]).close;
      const ratio = futPerShare / spotPx;
      if (ratio < 0.7 || ratio > 1.45) {
        console.log(`   skip ${m6Code} <-> ${cand.ticker}: ratio mismatch ${ratio.toFixed(2)} (fut=${futPerShare.toFixed(2)}, spot=${spotPx.toFixed(2)})`);
        continue;
      }

      // Fetch all 4 quarterly series specs + history
      const pairSeries = {};
      for (const sCode of seriesCodes) {
        const secId = `${cand.prefix}${sCode}`;
        const fDescRes = await fetchJson(`https://iss.moex.com/iss/securities/${secId}.json?iss.meta=off&iss.only=description`);
        const fDesc = Object.fromEntries((fDescRes.description?.data ?? []).map((r) => [r[0], r[2]]));
        const expiryDate = fDesc.LSTTRADE || '';
        const shortName = fDesc.SHORTNAME || secId;
        const fLot = Number(fDesc.LOTSIZE) || lotSize;

        if (!expiryDate) continue;

        const fRows =
          sCode === 'M6'
            ? m6Rows
            : await fetchPaginatedHistory(
                `https://iss.moex.com/iss/history/engines/futures/markets/forts/boards/RFUD/securities/${secId}.json?from=2026-01-01&till=2026-12-25&iss.meta=off&history.columns=TRADEDATE,CLOSE,SETTLEPRICE,VOLUME,VALUE,OPENPOSITION`,
              );

        const cleanRows = [];
        for (const r of fRows) {
          const date = r[0];
          const closeRaw = r[1] ?? r[2];
          if (!closeRaw || closeRaw <= 0) continue;
          const sp = spotMap.get(date);
          if (!sp) continue;
          const settleRaw = r[2] ?? closeRaw;
          const volContracts = Number(r[3] || 0);
          const valRub = Number(r[4] || 0);
          const oi = Number(r[5] || 0);

          cleanRows.push([
            date,
            Number(sp.close.toFixed(4)),
            Number((closeRaw / fLot).toFixed(4)),
            Number((settleRaw / fLot).toFixed(4)),
            Number((valRub / 1e6).toFixed(3)),
            oi,
          ]);

          quotesCsvRows.push([
            date,
            cand.ticker,
            secId,
            shortName,
            sCode,
            fLot,
            sp.close.toFixed(4),
            (closeRaw / fLot).toFixed(4),
            (settleRaw / fLot).toFixed(4),
            sp.val.toFixed(0),
            valRub.toFixed(0),
            volContracts,
            oi,
          ]);
        }

        if (cleanRows.length >= 25) {
          pairSeries[sCode] = {
            secId,
            shortName,
            expiryDate,
            lotSize: fLot,
            // Compact array: [date, spot, futClosePerShare, futSettlePerShare, futValMln, openInt]
            rows: cleanRows,
          };
          contractsCsvRows.push([cand.ticker, secId, shortName, sCode, cand.sector, fLot, expiryDate, execType, cleanRows.length]);
        }
      }

      if (Object.keys(pairSeries).length >= 2) {
        const avgFutValMln =
          Object.values(pairSeries)
            .flatMap((s) => s.rows.map((r) => r[4]))
            .reduce((a, b) => a + b, 0) /
          Math.max(
            1,
            Object.values(pairSeries).reduce((a, s) => a + s.rows.length, 0),
          );

        verifiedPairs.push({
          ticker: cand.ticker,
          futuresPrefix: cand.prefix,
          name: cand.name,
          contractName,
          sector: cand.sector,
          lotSize,
          marketCapBln: cand.capBln,
          execType,
          avgFutValMln: Number(avgFutValMln.toFixed(2)),
          series: pairSeries,
        });
        console.log(`   OK ${cand.ticker} (${cand.prefix}): lot=${lotSize}, series=${Object.keys(pairSeries).join(',')}, avgVol=${avgFutValMln.toFixed(0)} mln ₽`);
      }
    } catch (e) {
      console.log(`   ERR ${cand.ticker}/${cand.prefix}: ${e.message}`);
    }
  }

  // Sort by average futures liquidity descending
  verifiedPairs.sort((a, b) => b.avgFutValMln - a.avgFutValMln);

  // Build final JSON bundle
  const payload = {
    source: 'MOEX ISS (iss.moex.com) + Банк России (cbr.ru)',
    fetchedAt: new Date().toISOString(),
    periodFrom: calendar[0],
    periodTo: calendar[calendar.length - 1],
    disclaimer:
      'Официальные дневные цены закрытия/расчёта и объёмы торгов Мосбиржи (TQBR, RFUD), ключевая ставка и RUONIA Банка России. Исторические стаканы bid/ask, брокерские тарифы и таблицы ГО не входят в открытый поток и задаются параметрами сценария.',
    macro,
    pairs: verifiedPairs,
  };

  fs.writeFileSync(OUT_JSON, JSON.stringify(payload), 'utf8');
  const sizeKb = (fs.statSync(OUT_JSON).size / 1024).toFixed(0);

  // Write downloadable CSV files for Excel / Python / R / user upload
  writeCsv(
    path.join(OUT_PUBLIC, 'moex_2026_macro.csv'),
    ['date', 'key_rate_pct', 'ruonia_pct'],
    macro.map((m) => [m.date, (m.keyRate * 100).toFixed(2), (m.ruonia * 100).toFixed(2)]),
  );

  writeCsv(
    path.join(OUT_PUBLIC, 'moex_2026_contracts.csv'),
    ['ticker', 'futures_secid', 'shortname', 'series', 'sector', 'lot_size', 'expiry_date', 'exec_type', 'trading_days'],
    contractsCsvRows,
  );

  writeCsv(
    path.join(OUT_PUBLIC, 'moex_2026_quotes.csv'),
    ['date', 'ticker', 'futures_secid', 'shortname', 'series', 'lot_size', 'spot_close', 'fut_close_per_share', 'fut_settle_per_share', 'spot_value_rub', 'fut_value_rub', 'fut_volume_contracts', 'open_interest'],
    quotesCsvRows,
  );

  writeCsv(
    path.join(OUT_PUBLIC, 'moex_2026_dividends_template.csv'),
    ['ticker', 'announce_date', 'ex_div_date', 'pay_date', 'expected_amount_rub', 'actual_amount_rub', 'source_note'],
    [
      ['SBER', '2026-04-22', '2026-07-17', '2026-07-31', '34.84', '34.84', 'Заполнить по раскрытию e-disclosure.ru'],
      ['LKOH', '2026-04-28', '2026-06-02', '2026-06-17', '541.00', '541.00', 'Пример формата — сверить фактические данные'],
    ],
  );

  console.log(`\nDONE! Verified pairs: ${verifiedPairs.length}, quotes rows: ${quotesCsvRows.length}, JSON size: ${sizeKb} KB`);
}

main().catch((err) => {
  console.error('Fatal:', err);
  process.exit(1);
});
