import React from 'react';

export function GuideView() {
  return (
    <div className="space-y-8 max-w-[980px]">
      {/* Section 1: Quick Start */}
      <section className="space-y-3 border-b border-[#d4d4d4] pb-6">
        <h2 className="font-serif text-[20px] font-semibold text-[#0a0a0a]">
          1. Порядок работы с симулятором
        </h2>
        <p className="font-serif text-[14.5px] leading-relaxed text-[#262626]">
          Все расчёты выполняются локально в браузере на детерминированном наборе из 48 пар «акция — поставочный фьючерс» Московской биржи за 2026 год (квартальные серии H6, M6, U6 и Z6). Изменение любого параметра в верхней панели мгновенно обновляет графики и таблицы во всех разделах.
        </p>
        <div className="overflow-x-auto pt-1">
          <table className="booktabs">
            <thead>
              <tr>
                <th className="w-[180px]">Раздел</th>
                <th>Назначение и ключевые результаты</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td className="font-medium">Кейсы</td>
                <td>
                  Четыре типовых сценария (выгодный, поглощение издержками, дивидендный сюрприз, маржин-колл) и ручной выбор любой из 48 пар. Рисунки 1–2 и декомпозиция денежных потоков.
                </td>
              </tr>
              <tr>
                <td className="font-medium">Портфели</td>
                <td>
                  Сравнение правил взвешивания EW, VW и IVOL на единой базе 100 млн ₽. Кривые избыточной доходности к RUONIA, просадки, отраслевая структура, оценки Newey–West, Шарп (Lo) и бутстрэп Ledoit–Wolf.
                </td>
              </tr>
              <tr>
                <td className="font-medium">Издержки и маржа</td>
                <td>
                  Тепловая карта c × λ с перекрёстной штриховкой зон маржин-колла (≥ 10%), порог безубыточности c* по ликвидным парам и чувствительность к плечу L = 0,5·Q·S.
                </td>
              </tr>
              <tr>
                <td className="font-medium">Факторы</td>
                <td>
                  Оценка панельной модели Mundlak (формула 10) с кластеризованными по эмитенту стандартными ошибками, диаграмма рассеяния, гистограмма и коробчатые диаграммы по кварталам.
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      {/* Section 2: Parameters */}
      <section className="space-y-3 border-b border-[#d4d4d4] pb-6">
        <h2 className="font-serif text-[20px] font-semibold text-[#0a0a0a]">
          2. Параметры сценария и формулы модели
        </h2>
        <div className="overflow-x-auto">
          <table className="booktabs">
            <thead>
              <tr>
                <th className="w-[210px]">Параметр</th>
                <th className="w-[160px]">Диапазон</th>
                <th>Экономический смысл</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td className="font-medium">Финансирование</td>
                <td className="font-mono text-[12px]">L = 0 / L = 0,5·Q·S</td>
                <td>Покупка акций за собственные средства или с привлечением займа на половину спот-номинала.</td>
              </tr>
              <tr>
                <td className="font-medium">Надбавка к RUONIA</td>
                <td className="font-mono text-[12px]">+0 / +2 / +5 п.п.</td>
                <td>Спред ставки заимствования r^b сверх индикатора RUONIA при включённом плече.</td>
              </tr>
              <tr>
                <td className="font-medium">Издержки исполнения c</td>
                <td className="font-mono text-[12px]">0–40 б.п. (круг)</td>
                <td>Дополнительное проскальзывание и комиссии поверх базовых издержек входа/выхода (половина на вход, половина на выход).</td>
              </tr>
              <tr>
                <td className="font-medium">Обеспечение M_req</td>
                <td className="font-mono text-[12px]">10% / 20% / 30%</td>
                <td>Уровень гарантийного обеспечения в долях от спот-номинала позиции.</td>
              </tr>
              <tr>
                <td className="font-medium">Резерв λ</td>
                <td className="font-mono text-[12px]">0 / 0,5 / 1 / 2</td>
                <td>Буфер денежных средств под вариационную маржу: B = λ · M_req. При λ = 0 риск маржин-колла максимален.</td>
              </tr>
              <tr>
                <td className="font-medium">Серия 2026 г.</td>
                <td className="font-mono text-[12px]">H6 / M6 / U6 / Z6</td>
                <td>Фильтрация квартальных контрактов: март, июнь, сентябрь или декабрь 2026 года.</td>
              </tr>
            </tbody>
          </table>
        </div>
        <div className="bg-[#f7f7f7] border border-[#d4d4d4] px-4 py-3 font-mono text-[12px] text-[#171717] space-y-1.5">
          <div>F^fair_t = (S_t − D_t) / P_t(T),   G⁰_t = F_t − F^fair_t − C⁰_t</div>
          <div>K = Q · S + C^entry + M + B,   c* = 10 000 · H(B, L) / (N^in · A^c)</div>
          <div>y_it = H_it / (E_it · τ_it),   τ_it = (T_it − t) / 365</div>
        </div>
        <p className="font-serif text-[12.5px] italic text-[#525252]">
          Примечание: макрокривая 2026 г. соответствует траектории ключевой ставки Банка России (16,0% → 14,0%) и RUONIA; котировки акций и фьючерсов представляют собой воспроизводимое сценарное моделирование (фиксированный seed) для иллюстрации методологии и не заменяют исторические биржевые стаканы bid/ask.
        </p>
      </section>

      {/* Section 3: Exporting Charts */}
      <section className="space-y-3 border-b border-[#d4d4d4] pb-6">
        <h2 className="font-serif text-[20px] font-semibold text-[#0a0a0a]">
          3. Вставка графиков и таблиц в научную статью
        </h2>
        <ol className="list-decimal list-inside space-y-2 font-serif text-[14.5px] leading-relaxed text-[#262626]">
          <li>
            <strong>Word / LibreOffice Writer:</strong> нажмите кнопку <span className="font-mono text-[12px]">PNG</span> над рисунком (или откройте «Экспорт пакета» в шапке и выберите ширину колонки — <span className="font-mono text-[12px]">85 мм</span> или <span className="font-mono text-[12px]">170 мм</span>). Файл выгружается в разрешении 300 dpi на белом фоне.
          </li>
          <li>
            <strong>LaTeX / типографская вёрстка:</strong> скачайте векторный <span className="font-mono text-[12px]">SVG</span> (при необходимости конвертируется в PDF в Inkscape) и нажмите <span className="font-mono text-[12px]">LaTeX</span> для копирования готового блока <span className="font-mono text-[12px]">\begin{'{figure}'}</span>.
          </li>
          <li>
            <strong>Проверка чисел и собственные графики:</strong> кнопка <span className="font-mono text-[12px]">CSV</span> сохраняет исходные ряды в кодировке UTF-8 с разделителем «;» — файл корректно открывается в русском Excel без искажения кириллицы.
          </li>
        </ol>
      </section>

      {/* Section 4: GitHub Publishing */}
      <section className="space-y-3">
        <h2 className="font-serif text-[20px] font-semibold text-[#0a0a0a]">
          4. Как выложить проект на GitHub
        </h2>
        <p className="font-serif text-[14.5px] leading-relaxed text-[#262626]">
          Есть два способа публикации исходного кода в репозиторий GitHub:
        </p>

        <div className="space-y-2 pt-1">
          <h3 className="font-serif text-[16px] font-semibold text-[#0a0a0a]">
            Способ А — напрямую из среды разработки (рекомендуется)
          </h3>
          <ol className="list-decimal list-inside space-y-1.5 font-serif text-[14px] leading-relaxed text-[#262626]">
            <li>Нажмите кнопку открытия панели GitHub (иконка GitHub в верхней панели инструментов или кнопка в чате).</li>
            <li>Подключите свой аккаунт GitHub и выберите существующий репозиторий или создайте новый (публичный или приватный).</li>
            <li>Выполните синхронизацию (Push) — все файлы приложения, включая <span className="font-mono text-[12px]">README.md</span>, отправятся в выбранную ветку.</li>
          </ol>
        </div>

        <div className="space-y-2 pt-2">
          <h3 className="font-serif text-[16px] font-semibold text-[#0a0a0a]">
            Способ Б — через терминал локально
          </h3>
          <p className="font-serif text-[14px] text-[#262626]">
            После скачивания архива проекта распакуйте его и выполните команды:
          </p>
          <pre className="bg-[#f7f7f7] border border-[#d4d4d4] p-4 font-mono text-[12px] leading-relaxed text-[#0a0a0a] overflow-x-auto">
{`git init
git add .
git commit -m "Initial commit: MOEX synthetic bonds 2026 simulator"
git branch -M main
git remote add origin https://github.com/<ВАШ_ЛОГИН>/<ИМЯ_РЕПОЗИТОРИЯ>.git
git push -u origin main`}
          </pre>
          <p className="font-serif text-[13.5px] text-[#404040] leading-relaxed">
            Для локального запуска после клонирования достаточно установить зависимости командой <span className="font-mono text-[12px]">npm install</span> и запустить <span className="font-mono text-[12px]">npm run dev</span>. Приложение полностью автономно и не требует API-ключей.
          </p>
        </div>
      </section>
    </div>
  );
}
