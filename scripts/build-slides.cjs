// Сборка презентации для защиты: docs/report/presentation.pptx
// Запуск: npm run slides
// Тексты слайдов — здесь; тезисы и вопросы к защите — docs/report/presentation.md.
const path = require("node:path");
const fs = require("node:fs");
const pptxgen = require("pptxgenjs");

const ROOT = path.resolve(__dirname, "..");
const ASSETS = path.join(ROOT, "docs/report/slides-assets");
const IMG = path.join(ROOT, "docs/report/img");
const OUT = path.join(ROOT, "docs/report/presentation.pptx");

// Тема: одна точка для смены цветов и шрифтов
const THEME = {
  name: "PayFlow Chain",
  headFontFace: "Cambria",
  bodyFontFace: "Calibri",
  colors: {
    dk1: "1A2230", // основной текст
    lt1: "FFFFFF",
    dk2: "12303F", // тёмный фон
    lt2: "EEF4F2", // светлые карточки
    accent1: "1FA67F", // мята — решение, рост
    accent2: "E8A23A", // янтарь — внимание
    accent3: "D9573B", // красно-оранжевый — проблемы
    accent4: "2D6C80", // сине-зелёный — вторичный
    accent5: "8A9AA6", // серый — AS-IS
    accent6: "A9DCCB", // светлая мята
    hlink: "1F7A9E",
    folHlink: "5E6B78",
  },
};
fs.writeFileSync(path.join(ASSETS, "theme.json"), JSON.stringify(THEME, null, 2));
const K = THEME.colors;
const MUTED = "5E6B78";

const pres = new pptxgen();
pres.layout = "LAYOUT_WIDE"; // 13,33 × 7,5 дюйма
pres.title = "PayFlow Chain — защита проекта";
pres.theme = { headFontFace: THEME.headFontFace, bodyFontFace: THEME.bodyFontFace };

const W = 13.333;
const M = 0.6; // поля
const CW = W - 2 * M;

// ---------------------------------------------------------------------------
// Макеты
// ---------------------------------------------------------------------------

pres.defineSlideMaster({
  title: "TITLE_DARK",
  background: { color: K.dk2 },
  objects: [
    { placeholder: { options: { name: "title", type: "title", x: M, y: 2.2, w: CW, h: 1.3, fontFace: THEME.headFontFace, fontSize: 48, bold: true, color: K.lt1, valign: "bottom" }, text: "" } },
    { placeholder: { options: { name: "subtitle", type: "body", x: M, y: 3.6, w: CW, h: 0.9, fontFace: THEME.bodyFontFace, fontSize: 24, color: K.accent6, valign: "top" }, text: "" } },
    { placeholder: { options: { name: "team", type: "body", x: M, y: 5.4, w: CW, h: 1.4, fontFace: THEME.bodyFontFace, fontSize: 16, color: "C9D6DC", valign: "top" }, text: "" } },
  ],
});

pres.defineSlideMaster({
  title: "CONTENT",
  background: { color: K.lt1 },
  margin: [0.5, M, 0.6, M],
  objects: [
    { placeholder: { options: { name: "title", type: "title", x: M, y: 0.35, w: CW, h: 0.9, fontFace: THEME.headFontFace, fontSize: 36, bold: true, color: K.dk1, valign: "middle" }, text: "" } },
    { text: { text: "PayFlow Chain · защита проекта", options: { x: M, y: 7.0, w: 6, h: 0.3, fontFace: THEME.bodyFontFace, fontSize: 10, color: MUTED, margin: 0 } } },
  ],
  slideNumber: { x: W - M - 0.6, y: 7.0, w: 0.6, h: 0.3, fontFace: THEME.bodyFontFace, fontSize: 10, color: MUTED, align: "right" },
});

pres.defineSlideMaster({
  title: "CLOSING_DARK",
  background: { color: K.dk2 },
  objects: [
    { placeholder: { options: { name: "title", type: "title", x: M, y: 0.35, w: CW, h: 0.9, fontFace: THEME.headFontFace, fontSize: 36, bold: true, color: K.lt1, valign: "middle" }, text: "" } },
  ],
  slideNumber: { x: W - M - 0.6, y: 7.0, w: 0.6, h: 0.3, fontFace: THEME.bodyFontFace, fontSize: 10, color: "C9D6DC", align: "right" },
});

// ---------------------------------------------------------------------------
// Помощники
// ---------------------------------------------------------------------------

const icon = (name) => path.join(ASSETS, `${name}.png`);

/** Мотив презентации: белая иконка в цветном круге. */
function badge(slide, name, x, y, d, color, objectName) {
  slide.addShape(pres.shapes.OVAL, { x, y, w: d, h: d, fill: { color }, line: { color, width: 0 }, objectName: `${objectName} circle` });
  const p = d * 0.24;
  slide.addImage({ path: icon(name), x: x + p, y: y + p, w: d - 2 * p, h: d - 2 * p, altText: objectName, objectName: `${objectName} icon` });
}

/** Номер в круге (шаги, спринты). */
function numberBadge(slide, n, x, y, d, color, objectName) {
  slide.addText(String(n), {
    shape: pres.shapes.OVAL, x, y, w: d, h: d, fill: { color }, line: { color, width: 0 },
    fontFace: THEME.headFontFace, fontSize: Math.round(d * 26), bold: true, color: K.lt1, align: "center", valign: "middle", margin: 0, isTextBox: true, objectName,
  });
}

function card(slide, x, y, w, h, objectName, fill = K.lt2) {
  slide.addShape(pres.shapes.ROUNDED_RECTANGLE, { x, y, w, h, rectRadius: 0.12, fill: { color: fill }, line: { color: fill, width: 0 }, objectName });
}

function text(slide, value, opts) {
  slide.addText(value, { fontFace: THEME.bodyFontFace, fontSize: 16, color: K.dk1, valign: "top", margin: 0, isTextBox: true, ...opts });
}

const SECTIONS = { intro: "Вступление", problem: "Проблема", solution: "Решение", results: "Результаты", process: "Процесс", close: "Итоги" };
for (const title of Object.values(SECTIONS)) pres.addSection({ title });
const content = (section) => pres.addSlide({ masterName: "CONTENT", sectionTitle: section });

// ---------------------------------------------------------------------------
// 1. Титульный
// ---------------------------------------------------------------------------
{
  const s = pres.addSlide({ masterName: "TITLE_DARK", sectionTitle: SECTIONS.intro });
  s.addText("PayFlow Chain", { placeholder: "title" });
  s.addText("Блокчейн-реестр микрозаймов для фрилансеров · Agile/Scrum", { placeholder: "subtitle" });
  s.addText(
    [
      { text: "Иванушкин Алексей Павлович — Product Owner, Scrum Master, аналитик и разработчик", options: { breakLine: true } },
      { text: "Преподаватель: ст. преп. Моршнев Александр Юрьевич · СГУГиБИ им. Н. И. Вавилова, группа М-БИ-201 · 15.12.2026" },
    ],
    { placeholder: "team" },
  );
  badge(s, "link", W - M - 1.6, 0.8, 1.6, K.accent1, "Chain");
  s.addNotes("Представиться; сказать, что роли Scrum совмещены (проект выполнен одним студентом). Одна фраза о проекте: блокчейн-реестр, который снижает издержки микрозаймов и делает невозможным двойное кредитование.");
}

// ---------------------------------------------------------------------------
// 2. Проблема
// ---------------------------------------------------------------------------
{
  const s = content(SECTIONS.problem);
  s.addText("Банк в каждом займе делает микрокредиты убыточными", { placeholder: "title" });
  const items = [
    ["coins", "8–12%", "издержки на займ через банк-партнёр"],
    ["clone", "1 → N", "один будущий доход — залог для займов в разных сервисах"],
    ["eyeslash", "0", "данных в реальном времени у инвесторов пула"],
    ["hourglasshalf", "2–5 дней", "на погашение и ручную сверку платежей"],
  ];
  const gap = 0.3;
  const cw = (CW - gap * 3) / 4;
  items.forEach(([ic, big, label], i) => {
    const x = M + i * (cw + gap);
    card(s, x, 1.6, cw, 4.3, `Problem ${i + 1} card`);
    badge(s, ic, x + 0.35, 1.95, 0.9, K.accent3, `Problem ${i + 1}`);
    text(s, big, { x: x + 0.35, y: 3.1, w: cw - 0.7, h: 1.0, fontFace: THEME.headFontFace, fontSize: 40, bold: true, color: K.accent3, valign: "middle", fit: "shrink" });
    text(s, label, { x: x + 0.35, y: 4.2, w: cw - 0.7, h: 1.5, fontSize: 16 });
  });
  text(s, "Займы 50–500 USD под будущие доходы фрилансеров в странах с нестабильной банковской системой", { x: M, y: 6.2, w: CW, h: 0.5, fontSize: 16, color: MUTED, italic: true });
  s.addNotes(
    "P1: комиссии и задержки банка съедают 8–12% суммы. P2: фрилансер берёт займы в нескольких сервисах под один и тот же доход, PayFlow этого не видит. P3: инвесторы пула не видят, куда ушли деньги. P4: погашение идёт 2–5 рабочих дней, сверка ручная.",
  );
}

// ---------------------------------------------------------------------------
// 3. Почему блокчейн
// ---------------------------------------------------------------------------
{
  const s = content(SECTIONS.problem);
  s.addText("Нужен реестр, которому доверяют все стороны, а не только PayFlow", { placeholder: "title" });
  const hdr = (t, fill, color) => ({ text: t, options: { bold: true, fill: { color: fill }, color, fontSize: 16 } });
  const rows = [
    [hdr("Вопрос", K.lt2, K.dk1), hdr("База данных PayFlow", K.lt2, K.dk1), hdr("Блокчейн-реестр", K.accent1, K.lt1)],
    ["Кто может проверить историю займов", "Только PayFlow", "Любой: инвестор, аудитор, другой кредитор"],
    ["Можно ли незаметно изменить запись", "Да, администратор БД", "Нет: история неизменяема"],
    ["Кто исполняет правила выдачи", "Сотрудники и банк", "Код смарт-контракта"],
    ["Нужен ли банк в каждом займе", "Да", "Нет — только на входе и выходе фиата"],
  ].map((r, i) => (i === 0 ? r : r.map((c, j) => ({ text: c, options: { bold: j === 0, fill: { color: j === 2 ? "E3F3EE" : K.lt1 } } }))));
  s.addTable(rows, {
    x: M, y: 1.65, w: CW, colW: [3.9, 3.5, CW - 7.4], rowH: 0.85,
    fontFace: THEME.bodyFontFace, fontSize: 16, color: K.dk1, valign: "middle", margin: [0.08, 0.15, 0.08, 0.15],
    border: { type: "solid", pt: 1, color: "D5DEDB" }, objectName: "Comparison table",
  });
  badge(s, "shieldhalved", M, 6.15, 0.55, K.accent1, "Trust");
  text(s, "Блокчейн оправдан там, где несколько независимых сторон должны доверять одной истории", { x: M + 0.75, y: 6.15, w: CW - 0.75, h: 0.55, fontSize: 16, color: MUTED, italic: true, valign: "middle" });
  s.addNotes("Ключевой аргумент против вопроса «почему не обычная БД»: инвесторы и другие кредиторы не должны доверять PayFlow, история неизменяема, правила исполняются кодом.");
}

// ---------------------------------------------------------------------------
// 4. Было → стало
// ---------------------------------------------------------------------------
{
  const s = content(SECTIONS.solution);
  s.addText("Смарт-контракт убирает банк и ручную сверку из процесса", { placeholder: "title" });
  function flow(label, y, steps) {
    text(s, label, { x: M, y, w: CW, h: 0.4, fontSize: 18, bold: true, color: K.dk1 });
    const gap = 0.32;
    const bw = (CW - gap * (steps.length - 1)) / steps.length;
    steps.forEach(([t, kind], i) => {
      const x = M + i * (bw + gap);
      const fill = kind === "bank" ? "F6DDD6" : kind === "chain" ? "D7EFE7" : K.lt2;
      const line = kind === "bank" ? K.accent3 : kind === "chain" ? K.accent1 : "C5CFCC";
      s.addText(t, {
        shape: pres.shapes.ROUNDED_RECTANGLE, rectRadius: 0.08, x, y: y + 0.5, w: bw, h: 1.25,
        fill: { color: fill }, line: { color: line, width: 1 }, fontFace: THEME.bodyFontFace, fontSize: 14, color: K.dk1,
        align: "center", valign: "middle", margin: 0.06, isTextBox: true, objectName: `${label} step ${i + 1}`,
      });
      if (i < steps.length - 1) {
        s.addShape(pres.shapes.RIGHT_ARROW, { x: x + bw + 0.05, y: y + 1.0, w: gap - 0.1, h: 0.25, fill: { color: "9AA7AD" }, line: { color: "9AA7AD", width: 0 }, objectName: `${label} arrow ${i + 1}` });
      }
    });
  }
  flow("Сейчас (AS-IS)", 1.45, [
    ["Заявка фрилансера", ""],
    ["Проверка в PayFlow", ""],
    ["Повторная проверка банком", "bank"],
    ["Перевод займа, 1–3 дня", "bank"],
    ["Межбанковское погашение, 2–5 дней", "bank"],
    ["Ручная сверка платежей", "bank"],
    ["Отчёт инвесторам раз в период", "bank"],
  ]);
  flow("С блокчейн-реестром (TO-BE)", 3.65, [
    ["Заявка фрилансера", ""],
    ["KYC в PayFlow — один раз", ""],
    ["Контракт проверяет историю и лимиты", "chain"],
    ["Средства на кошельке за секунды", "chain"],
    ["Погашение в один блок", "chain"],
    ["Статистика для инвесторов всегда", "chain"],
  ]);
  const legend = (x, fill, line, t) => {
    s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x, y: 6.25, w: 0.35, h: 0.3, rectRadius: 0.05, fill: { color: fill }, line: { color: line, width: 1 }, objectName: `Legend ${t}` });
    text(s, t, { x: x + 0.5, y: 6.2, w: 5, h: 0.4, fontSize: 14, color: MUTED, valign: "middle" });
  };
  legend(M, "F6DDD6", K.accent3, "банк и ручная работа: издержки и задержки");
  legend(M + 6.3, "D7EFE7", K.accent1, "выполняет смарт-контракт автоматически");
  s.addNotes("Пять шагов с банком и ручной работой заменяются вызовами смарт-контракта. Банк остаётся только на границе: инвестор вносит деньги, фрилансер выводит в местную валюту.");
}

// ---------------------------------------------------------------------------
// 5. Архитектура
// ---------------------------------------------------------------------------
{
  const s = content(SECTIONS.solution);
  s.addText("Два контракта: реестр хранит правила, пул — деньги", { placeholder: "title" });
  const ih = 5.3;
  const iw = ih * (1274 / 1308);
  s.addImage({ path: path.join(IMG, "architecture.png"), x: M, y: 1.45, w: iw, h: ih, altText: "Схема архитектуры PayFlow Chain", objectName: "Architecture diagram" });
  const x = M + iw + 0.6;
  const w = W - M - x;
  const items = [
    ["database", "LoanRegistry + LendingPool", "Реестр — общая кредитная история и правила. Пул — средства инвесторов. Реестр можно открыть другим кредиторам."],
    ["usersecret", "Приватность", "В блокчейне только хеш ID клиента. Персональные данные и KYC остаются у PayFlow."],
    ["bolt", "L2-сеть Ethereum", "Транзакция стоит центы. В проекте — Sepolia; код переносится в Arbitrum или Base без изменений."],
  ];
  items.forEach(([ic, h, d], i) => {
    const y = 1.55 + i * 1.75;
    badge(s, ic, x, y, 0.75, K.accent1, h);
    text(s, h, { x: x + 1.0, y: y - 0.02, w: w - 1.0, h: 0.45, fontSize: 20, bold: true, fontFace: THEME.headFontFace });
    text(s, d, { x: x + 1.0, y: y + 0.45, w: w - 1.0, h: 1.15, fontSize: 15, color: "3A4452" });
  });
  s.addNotes("Разделение правил и денег: при добавлении пула реестр не пришлось менять. Банк и обменники — пунктиром: только ввод и вывод фиата.");
}

// ---------------------------------------------------------------------------
// 6. Смарт-контракты
// ---------------------------------------------------------------------------
{
  const s = content(SECTIONS.solution);
  s.addText("Правила выдачи зашиты в код и проверяются по клиенту", { placeholder: "title" });
  // Схема статусов займа
  card(s, M, 1.5, 5.4, 5.1, "Status diagram card");
  text(s, "Жизненный цикл займа", { x: M + 0.35, y: 1.7, w: 4.7, h: 0.4, fontSize: 18, bold: true, fontFace: THEME.headFontFace });
  const st = (t, x, y, fill, name) =>
    s.addText(t, { shape: pres.shapes.ROUNDED_RECTANGLE, rectRadius: 0.1, x, y, w: 1.9, h: 0.75, fill: { color: fill }, line: { color: fill, width: 0 }, fontFace: THEME.bodyFontFace, fontSize: 16, bold: true, color: K.lt1, align: "center", valign: "middle", margin: 0, isTextBox: true, objectName: name });
  st("Активен", M + 0.4, 2.6, K.accent4, "Status Active");
  st("Погашен", M + 3.1, 2.6, K.accent1, "Status Repaid");
  st("Дефолт", M + 0.4, 4.9, K.accent3, "Status Defaulted");
  const arrow = (x, y, w, h, name, flipV = false) => s.addShape(pres.shapes.LINE, { x, y, w, h, flipV, line: { color: "6B7A84", width: 2, endArrowType: "triangle" }, objectName: name });
  arrow(M + 2.3, 2.975, 0.8, 0, "Arrow active-repaid");
  arrow(M + 1.35, 3.35, 0, 1.55, "Arrow active-default");
  arrow(M + 2.3, 3.35, 1.75, 1.55, "Arrow default-repaid", true);
  text(s, "погашение", { x: M + 2.2, y: 2.3, w: 1.1, h: 0.3, fontSize: 12, color: MUTED, align: "center" });
  text(s, "просрочка", { x: M + 1.45, y: 3.95, w: 1.2, h: 0.3, fontSize: 12, color: MUTED });
  text(s, "взыскание", { x: M + 3.3, y: 4.1, w: 1.3, h: 0.3, fontSize: 12, color: MUTED });
  text(s, "Открытый займ — «Активен» или «Дефолт»: оба блокируют новые займы клиента", { x: M + 0.35, y: 5.85, w: 4.7, h: 0.65, fontSize: 14, color: "3A4452" });
  // Правила
  const x = M + 5.8;
  const w = W - M - x;
  const rules = [
    ["lock", "Один открытый займ на клиента", "Проверка по хешу клиента: новый кошелёк или другой кредитор правило не обходят"],
    ["scalebalanced", "Лимит долга", "Режим «несколько займов в пределах суммы» включается параметром, без изменения кода"],
    ["triangleexclamation", "Дефолт блокирует клиента", "До взыскания долга новых займов нет; убыток виден инвесторам сразу"],
    ["coins", "Доли инвесторов (ERC-4626)", "Комиссии повышают цену доли, дефолты снижают — без ручных расчётов"],
  ];
  rules.forEach(([ic, h, d], i) => {
    const y = 1.5 + i * 1.3;
    badge(s, ic, x, y + 0.05, 0.65, K.accent1, h);
    text(s, h, { x: x + 0.9, y, w: w - 0.9, h: 0.4, fontSize: 18, bold: true, fontFace: THEME.headFontFace });
    text(s, d, { x: x + 0.9, y: y + 0.42, w: w - 0.9, h: 0.8, fontSize: 15, color: "3A4452" });
  });
  s.addNotes("Главное правило — в функции registerLoan: проверка открытых займов и лимита по borrowerHash. Удаления и изменения займа в контракте нет — это защита от подделки.");
}

// ---------------------------------------------------------------------------
// 7. Экономика
// ---------------------------------------------------------------------------
{
  const s = content(SECTIONS.results);
  s.addText("Издержки падают в 2–3 раза для займов от 100–150 USD", { placeholder: "title" });
  s.addChart(
    pres.charts.BAR,
    [
      { name: "Сейчас: банк-партнёр", labels: ["Займ 50 USD", "Займ 250 USD", "Займ 500 USD"], values: [10, 10, 10] },
      { name: "Блокчейн-реестр", labels: ["Займ 50 USD", "Займ 250 USD", "Займ 500 USD"], values: [6.0, 3.8, 3.6] },
    ],
    {
      x: M, y: 1.45, w: 7.6, h: 5.25, barDir: "col", barGrouping: "clustered", barGapWidthPct: 60,
      chartColors: [K.accent5, K.accent1],
      showTitle: true, title: "Издержки на займ, % от суммы (реалистичный сценарий)", titleFontFace: THEME.bodyFontFace, titleFontSize: 14, titleColor: K.dk1,
      showValue: true, dataLabelPosition: "outEnd", dataLabelFormatCode: '0.0"%"', dataLabelFontFace: THEME.bodyFontFace, dataLabelFontSize: 14, dataLabelColor: K.dk1,
      catAxisLabelFontFace: THEME.bodyFontFace, catAxisLabelFontSize: 14, catAxisLabelColor: K.dk1,
      valAxisHidden: true, valAxisMinVal: 0, valAxisMaxVal: 12, valGridLine: { style: "none" }, catGridLine: { style: "none" },
      showLegend: true, legendPos: "b", legendFontFace: THEME.bodyFontFace, legendFontSize: 14, legendColor: K.dk1,
      objectName: "Cost chart", altText: "Издержки на займ: сейчас 10% (середина диапазона 8–12%), с блокчейн-реестром 6,0% / 3,8% / 3,6% для займов 50 / 250 / 500 USD",
    },
  );
  const x = M + 8.0;
  const w = W - M - x;
  text(s, "−62%", { x, y: 1.5, w, h: 1.1, fontFace: THEME.headFontFace, fontSize: 66, bold: true, color: K.accent1 });
  text(s, "издержек для займа 250 USD — требование «не меньше −40%» выполнено", { x, y: 2.65, w, h: 0.9, fontSize: 16, color: "3A4452" });
  card(s, x, 3.75, w, 1.3, "Insight gas");
  text(s, [{ text: "Газ — меньше 3% затрат. ", options: { bold: true } }, { text: "Главная статья — обмен фиата на стейблкоин у заёмщика" }], { x: x + 0.25, y: 3.9, w: w - 0.5, h: 1.05, fontSize: 15 });
  card(s, x, 5.25, w, 1.45, "Insight small loans", "FBEFD9");
  text(s, [{ text: "Займы ~50 USD — зона риска: ", options: { bold: true } }, { text: "фиксированные комиссии обменников съедают экономию. Решение — партнёрские обменники, минимум ~100 USD" }], { x: x + 0.25, y: 5.4, w: w - 0.5, h: 1.2, fontSize: 15 });
  s.addNotes("Сейчас — середина диапазона 8–12% из условия кейса. Блокчейн: газ L2, обмен фиата, KYC, операционные расходы, стоимость капитала. Три сценария и источники — в документе A-02.");
}

// ---------------------------------------------------------------------------
// 8. Демо
// ---------------------------------------------------------------------------
{
  const s = content(SECTIONS.results);
  s.addText("Демо: от депозита инвестора до дохода за пять шагов", { placeholder: "title" });
  const ih = 5.3;
  const iw = ih * (1200 / 1430);
  s.addImage({ path: path.join(IMG, "frontend-demo.png"), x: M, y: 1.45, w: iw, h: ih, altText: "Веб-интерфейс PayFlow Chain после сквозного сценария", objectName: "Demo screenshot" });
  const x = M + iw + 0.6;
  const w = W - M - x;
  const steps = [
    ["Инвестор вносит 1000 tUSD в пул", "получает 1000 долей pfUSD"],
    ["PayFlow выдаёт займ 300 tUSD", "деньги у фрилансера за один блок"],
    ["Второй займ тому же клиенту", "отказ: двойное кредитование заблокировано"],
    ["Фрилансер гасит 315 tUSD", "займ закрыт, деньги снова в пуле"],
    ["Инвестор смотрит статистику", "цена доли 1,015 — доход 1,5%"],
  ];
  steps.forEach(([h, d], i) => {
    const y = 1.5 + i * 0.98;
    numberBadge(s, i + 1, x, y + 0.05, 0.6, i === 2 ? K.accent3 : K.accent1, `Step ${i + 1}`);
    text(s, h, { x: x + 0.85, y, w: w - 0.85, h: 0.4, fontSize: 18, bold: true });
    text(s, d, { x: x + 0.85, y: y + 0.4, w: w - 0.85, h: 0.4, fontSize: 15, color: "3A4452" });
  });
  text(s, "Попробовать: apivanushkin.github.io/payflow · видео: […ссылка…]", { x, y: 6.4, w, h: 0.35, fontSize: 14, color: MUTED, italic: true });
  s.addNotes("Показать видео или вживую по сценарию docs/report/demo-script.md. Запасной вариант без сети: npx hardhat run scripts/demo.ts.");
}

// ---------------------------------------------------------------------------
// 9. Качество
// ---------------------------------------------------------------------------
{
  const s = content(SECTIONS.results);
  s.addText("Каждое бизнес-правило подтверждено автотестом", { placeholder: "title" });
  const stats = [
    ["50", "автотестов — все проходят"],
    ["25", "тест-кейсов в отчёте"],
    ["9", "бизнес-правил покрыто"],
    ["3", "смарт-контракта"],
  ];
  const gap = 0.3;
  const cw = (CW - gap * 3) / 4;
  stats.forEach(([n, l], i) => {
    const x = M + i * (cw + gap);
    text(s, n, { x, y: 1.5, w: cw, h: 1.2, fontFace: THEME.headFontFace, fontSize: 66, bold: true, color: K.accent1 });
    text(s, l, { x, y: 2.7, w: cw, h: 0.5, fontSize: 16, color: "3A4452" });
  });
  const boxes = [
    ["flask", "Что проверяют тесты", "Границы сумм и сроков · второй займ с другого кошелька и от другого кредитора · лимит долга · дефолт и взыскание · роли · доходность и вывод средств пула · сквозной сценарий"],
    ["shieldhalved", "Как защищён код", "Роли доступа (AccessControl) · защита от повторного входа · нет функций удаления займа · автотесты в GitHub Actions на каждый pull request"],
  ];
  const bw = (CW - gap) / 2;
  boxes.forEach(([ic, h, d], i) => {
    const x = M + i * (bw + gap);
    card(s, x, 3.6, bw, 3.1, `${h} card`);
    badge(s, ic, x + 0.35, 3.9, 0.75, K.accent4, h);
    text(s, h, { x: x + 1.3, y: 4.0, w: bw - 1.6, h: 0.5, fontSize: 20, bold: true, fontFace: THEME.headFontFace });
    text(s, d, { x: x + 0.35, y: 4.9, w: bw - 0.7, h: 1.65, fontSize: 16, color: "3A4452" });
  });
  s.addNotes("Тесты написаны прямо из таблицы бизнес-правил спецификации — один к одному. Таблица из 25 тест-кейсов (сценарий, ожидаемый, фактический результат) — в отчёте, раздел 5.3.");
}

// ---------------------------------------------------------------------------
// 10. Scrum
// ---------------------------------------------------------------------------
{
  const s = content(SECTIONS.process);
  s.addText("Четыре спринта: Scrum удержал фокус на главном", { placeholder: "title" });
  const sprints = [
    ["Дизайн", "19 SP", "Процессы, экономика, архитектура; прототип нашёл 5 ошибок спецификации"],
    ["MVP реестра", "30 SP", "33 теста по бизнес-правилам; дефолт и статистику взяли раньше плана"],
    ["Пул инвесторов", "16 SP", "ERC-4626, погашение заёмщиком, сквозной тест"],
    ["Финализация", "19 SP", "Веб-интерфейс, тест-кейсы, отчёт, демо"],
  ];
  const gap = 0.3;
  const cw = (CW - gap * 3) / 4;
  s.addShape(pres.shapes.LINE, { x: M + cw / 2, y: 1.85, w: CW - cw, h: 0, line: { color: "C5CFCC", width: 2 }, objectName: "Timeline" });
  sprints.forEach(([h, sp, d], i) => {
    const x = M + i * (cw + gap);
    numberBadge(s, i + 1, x + cw / 2 - 0.35, 1.5, 0.7, K.accent1, `Sprint ${i + 1}`);
    text(s, h, { x, y: 2.35, w: cw, h: 0.4, fontSize: 18, bold: true, align: "center", fontFace: THEME.headFontFace });
    text(s, sp, { x, y: 2.75, w: cw, h: 0.35, fontSize: 14, color: MUTED, align: "center" });
    text(s, d, { x: x + 0.1, y: 3.15, w: cw - 0.2, h: 1.0, fontSize: 14, color: "3A4452", align: "center" });
  });
  const bw = (CW - gap) / 2;
  card(s, M, 4.45, bw, 2.25, "Helped card", "E3F3EE");
  badge(s, "circlecheck", M + 0.3, 4.7, 0.6, K.accent1, "Helped");
  text(s, "Что помогло", { x: M + 1.1, y: 4.75, w: bw - 1.4, h: 0.45, fontSize: 18, bold: true, fontFace: THEME.headFontFace });
  text(s, "Бэклог с MoSCoW: интерфейс остался «Could» и не мешал главному · правила спецификации стали тестами · ретро нашли системную проблему", { x: M + 0.3, y: 5.35, w: bw - 0.6, h: 1.25, fontSize: 15, color: "3A4452" });
  const x2 = M + bw + gap;
  card(s, x2, 4.45, bw, 2.25, "Failed card", "FBEFD9");
  badge(s, "rotate", x2 + 0.3, 4.7, 0.6, K.accent2, "Improve");
  text(s, "Что улучшали", { x: x2 + 1.1, y: 4.75, w: bw - 1.4, h: 0.45, fontSize: 18, bold: true, fontFace: THEME.headFontFace });
  text(s, "Daily и Burndown велись нерегулярно · внешние доступы (GitHub, тестовая сеть) тормозили три спринта → решать в первый день", { x: x2 + 0.3, y: 5.35, w: bw - 0.6, h: 1.25, fontSize: 15, color: "3A4452" });
  s.addNotes("Бэклог 84 SP, 8 эпиков. Velocity и все ретро — в docs/scrum. Честно сказать, что не получилось: Daily, Burndown, внешние зависимости — и какие действия приняли.");
}

// ---------------------------------------------------------------------------
// 11. Итоги
// ---------------------------------------------------------------------------
{
  const s = pres.addSlide({ masterName: "CLOSING_DARK", sectionTitle: SECTIONS.close });
  s.addText("Каждая проблема PayFlow закрыта элементом решения", { placeholder: "title" });
  const hdr = (t) => ({ text: t, options: { bold: true, color: K.accent6, fill: { color: "1B4152" } } });
  const row = (a, b, c) => [a, b, c].map((t, j) => ({ text: t, options: { color: K.lt1, bold: j === 0, fill: { color: "173A4A" } } }));
  s.addTable(
    [
      [hdr("Проблема"), hdr("Элемент решения"), hdr("Подтверждение")],
      row("Издержки 8–12%", "Нет банка в каждом займе, L2-сеть", "−50–70% для займов ≥ 100–150 USD"),
      row("Двойное кредитование", "Реестр по хешу клиента, правила в контракте", "Тест-кейсы TC-04, TC-05, TC-10"),
      row("Непрозрачность для инвесторов", "Статистика пула, события, Etherscan", "TC-17, TC-21, интерфейс"),
      row("Погашение 2–5 дней", "Погашение on-chain за один блок", "TC-19, TC-25"),
    ],
    { x: M, y: 1.5, w: CW, colW: [3.4, 4.9, CW - 8.3], rowH: 0.7, fontFace: THEME.bodyFontFace, fontSize: 16, valign: "middle", margin: [0.06, 0.15, 0.06, 0.15], border: { type: "solid", pt: 1, color: "2C5466" }, objectName: "Traceability table" },
  );
  badge(s, "rocket", M, 5.4, 0.7, K.accent1, "Next steps");
  text(s, "Дальше", { x: M + 0.95, y: 5.35, w: 3, h: 0.4, fontSize: 18, bold: true, color: K.lt1, fontFace: THEME.headFontFace });
  text(s, "Консорциум кредиторов на общем реестре · zk-подтверждение KYC · оракул доходов с фриланс-платформ · запуск в L2 с USDC", { x: M + 0.95, y: 5.8, w: CW - 0.95, h: 0.8, fontSize: 16, color: "C9D6DC" });
  s.addNotes(
    "Ограничения назвать самим: защита от двойного кредитования полная, только если реестр проверяют все кредиторы; хеш с секретом PayFlow не позволяет другому кредитору самому вычислить ID клиента. " +
      "Вопросы: другой документ при KYC — уровень KYC, не блокчейна; почему не БД — доверие и неизменяемость; видны ли данные — только хеш и суммы; что при неплатеже — дефолт, убыток через цену доли; почему Sepolia — требование задания, код переносится в L2.",
  );
}

pres.writeFile({ fileName: OUT }).then(() => console.log(`Готово: ${OUT}`));
