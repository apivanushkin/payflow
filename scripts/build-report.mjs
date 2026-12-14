// Сборка отчёта в Word: docs/report/report.md → docs/report/report.docx
// Запуск: npm run report
// Оформление близко к ГОСТ 7.32: A4, Times New Roman 14, интервал 1,5, поля 30/15/20 мм,
// абзацный отступ 1,25 см, нумерация страниц, содержание. Незаполненные места […] подсвечены жёлтым.
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import {
  AlignmentType,
  BorderStyle,
  Document,
  ExternalHyperlink,
  Footer,
  HeadingLevel,
  ImageRun,
  LevelFormat,
  Packer,
  PageBreak,
  PageNumber,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableOfContents,
  TableRow,
  TextRun,
  WidthType,
} from "docx";

const SRC = resolve("docs/report/report.md");
const OUT = resolve("docs/report/report.docx");
const BASE = dirname(SRC);

const FONT = "Times New Roman";
const MONO = "Courier New";
const MM = 56.7; // твипов в миллиметре
const PAGE = { width: 11906, height: 16838 };
const MARGIN = { left: Math.round(30 * MM), right: Math.round(15 * MM), top: Math.round(20 * MM), bottom: Math.round(20 * MM) };
const CONTENT_WIDTH = PAGE.width - MARGIN.left - MARGIN.right;
const BODY = 28; // 14 pt в полупунктах
const SMALL = 22; // 11 pt — таблицы и код
const INDENT = 709; // 1,25 см

const md = readFileSync(SRC, "utf8").replace(/\r/g, "");

// ---------------------------------------------------------------------------
// Строчная разметка: **жирный**, `код`, [текст](ссылка), […] — плейсхолдер
// ---------------------------------------------------------------------------

let inAppendix = false;

function toRepoPath(rel) {
  return join("docs/report", rel).replace(/\\/g, "/");
}

function inline(text, base = {}) {
  const runs = [];
  const re = /(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\([^)]+\)|\[…[^\]]*\])/g;
  let last = 0;
  for (const m of text.matchAll(re)) {
    if (m.index > last) runs.push(new TextRun({ ...base, text: text.slice(last, m.index) }));
    const t = m[0];
    if (t.startsWith("**")) {
      runs.push(...inline(t.slice(2, -2), { ...base, bold: true }));
    } else if (t.startsWith("`")) {
      runs.push(new TextRun({ ...base, text: t.slice(1, -1), font: MONO, size: base.size ? base.size - 2 : BODY - 4 }));
    } else if (t.startsWith("[…")) {
      runs.push(new TextRun({ ...base, text: t, highlight: "yellow" }));
    } else {
      const [, label, href] = t.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
      if (/^https?:/.test(href)) {
        runs.push(
          new ExternalHyperlink({ link: href, children: [new TextRun({ ...base, text: label, style: "Hyperlink" })] }),
        );
      } else {
        runs.push(new TextRun({ ...base, text: label }));
        if (inAppendix && !href.startsWith("#")) {
          runs.push(new TextRun({ ...base, text: ` (${toRepoPath(href.split("#")[0])})`, font: MONO, size: SMALL }));
        }
      }
    }
    last = m.index + t.length;
  }
  if (last < text.length) runs.push(new TextRun({ ...base, text: text.slice(last) }));
  return runs;
}

// ---------------------------------------------------------------------------
// Блоки
// ---------------------------------------------------------------------------

const body = (text, opts = {}) =>
  new Paragraph({ children: inline(text), alignment: AlignmentType.JUSTIFIED, indent: { firstLine: INDENT }, ...opts });

function table(rows) {
  const cells = rows.map((r) => r.replace(/^\||\|$/g, "").split("|").map((c) => c.trim()));
  const header = cells[0];
  const data = cells.slice(2);
  const n = header.length;
  // Ширина колонок — по длине содержимого, с ограничениями
  const len = header.map((_, i) => Math.max(...cells.filter((_, j) => j !== 1).map((r) => (r[i] ?? "").length)));
  // Колонка не уже самого длинного слова (иначе «TC-01» переносится посреди слова)
  const longestWord = header.map((_, i) =>
    Math.max(...cells.filter((_, j) => j !== 1).map((r) => Math.max(0, ...(r[i] ?? "").replace(/[*`]/g, "").split(/\s+/).map((w) => w.length)))),
  );
  const weight = len.map((l, i) => Math.min(Math.max(l, 4, Math.min(longestWord[i], 14) * 3), 60));
  const total = weight.reduce((a, b) => a + b, 0);
  const widths = weight.map((w) => Math.floor((w / total) * CONTENT_WIDTH));
  widths[n - 1] += CONTENT_WIDTH - widths.reduce((a, b) => a + b, 0);

  const border = { style: BorderStyle.SINGLE, size: 4, color: "808080" };
  const borders = { top: border, bottom: border, left: border, right: border };
  const cell = (text, i, isHeader) =>
    new TableCell({
      width: { size: widths[i], type: WidthType.DXA },
      borders,
      shading: isHeader ? { type: ShadingType.CLEAR, color: "auto", fill: "E7E9EE" } : undefined,
      margins: { top: 40, bottom: 40, left: 80, right: 80 },
      children: [
        new Paragraph({
          spacing: { line: 240, before: 0, after: 0 },
          children: inline(text, { size: SMALL, bold: isHeader || undefined }),
        }),
      ],
    });
  return new Table({
    width: { size: CONTENT_WIDTH, type: WidthType.DXA },
    columnWidths: widths,
    rows: [
      new TableRow({ tableHeader: true, children: header.map((t, i) => cell(t, i, true)) }),
      ...data.map((r) => new TableRow({ children: header.map((_, i) => cell(r[i] ?? "", i, false)) })),
    ],
  });
}

let figure = 0;
function image(alt, src) {
  const file = readFileSync(join(BASE, src));
  // размеры PNG из заголовка IHDR
  const w = file.readUInt32BE(16);
  const h = file.readUInt32BE(20);
  const maxW = 600; // px при 96 dpi ≈ 15,9 см
  const maxH = 620;
  const scale = Math.min(maxW / w, maxH / h);
  figure += 1;
  const caption = alt.replace(/^Рисунок\s*\d*\.\s*/, "");
  return [
    new Paragraph({
      alignment: AlignmentType.CENTER,
      keepNext: true,
      children: [new ImageRun({ type: "png", data: file, transformation: { width: Math.round(w * scale), height: Math.round(h * scale) } })],
    }),
    new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: `Рисунок ${figure} — ${caption}` })] }),
  ];
}

// ---------------------------------------------------------------------------
// Титульный лист: значения из таблицы раздела «Титульный лист»
// ---------------------------------------------------------------------------

const titleMatch = md.match(/## Титульный лист\n([\s\S]*?)\n---\n/);
const fields = Object.fromEntries(
  [...titleMatch[1].matchAll(/^\| \*\*(.+?)\*\* \| (.*) \|$/gm)].map((m) => [m[1], m[2]]),
);
const center = (text, opts = {}) =>
  new Paragraph({ alignment: AlignmentType.CENTER, children: inline(text, opts.run ?? {}), spacing: opts.spacing });

const titlePage = [
  center(fields["Вуз, факультет, группа"] ?? "[…]"),
  ...Array.from({ length: 7 }, () => new Paragraph({})),
  center("ОТЧЁТ ПО ПРОЕКТУ", { run: { bold: true, size: 32 } }),
  center("по учебному заданию «Разработка и управление блокчейн-проектом для сервиса микрокредитования (Agile/Scrum)»"),
  new Paragraph({}),
  center(fields["Название проекта"] ?? "", { run: { bold: true, size: 30 } }),
  ...Array.from({ length: 5 }, () => new Paragraph({})),
  new Paragraph({ indent: { left: 4500 }, children: [new TextRun({ text: "Выполнили:", bold: true })] }),
  ...(fields["Команда и роли"] ?? "[…]")
    .split(";")
    .map((s) => new Paragraph({ indent: { left: 4500 }, spacing: { line: 300 }, children: inline(s.trim()) })),
  new Paragraph({}),
  new Paragraph({ indent: { left: 4500 }, children: [new TextRun({ text: "Преподаватель:", bold: true })] }),
  new Paragraph({ indent: { left: 4500 }, children: inline(fields["Преподаватель"] ?? "[…]") }),
  new Paragraph({}),
  new Paragraph({ indent: { left: 4500 }, children: [new TextRun({ text: "Репозиторий: " }), ...inline(fields["Репозиторий"] ?? "[…]")] }),
  ...Array.from({ length: 4 }, () => new Paragraph({})),
  center(`Дата сдачи: ${fields["Дата сдачи"] ?? "[…]"}`),
  new Paragraph({ children: [new PageBreak()] }),
  new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: "СОДЕРЖАНИЕ", bold: true })] }),
  new TableOfContents("Содержание", { hyperlink: true, headingStyleRange: "1-2" }),
];

// ---------------------------------------------------------------------------
// Основной текст: всё после титульного листа
// ---------------------------------------------------------------------------

const lines = md.slice(titleMatch.index + titleMatch[0].length).split("\n");
const out = [];
let numberingInstance = 0;
let i = 0;

while (i < lines.length) {
  const line = lines[i];

  if (!line.trim() || line.trim() === "---") {
    i++;
    continue;
  }

  let m;
  if ((m = line.match(/^## (.+)/))) {
    inAppendix = /Приложения/.test(m[1]);
    out.push(new Paragraph({ heading: HeadingLevel.HEADING_1, pageBreakBefore: true, children: inline(m[1]) }));
    i++;
    continue;
  }
  if ((m = line.match(/^###+ (.+)/))) {
    out.push(new Paragraph({ heading: HeadingLevel.HEADING_2, children: inline(m[1]) }));
    i++;
    continue;
  }
  if (line.startsWith("```")) {
    const code = [];
    i++;
    while (i < lines.length && !lines[i].startsWith("```")) code.push(lines[i++]);
    i++;
    code.forEach((c, k) =>
      out.push(
        new Paragraph({
          spacing: { line: 240, before: k === 0 ? 120 : 0, after: k === code.length - 1 ? 120 : 0 },
          indent: { left: INDENT },
          shading: { type: ShadingType.CLEAR, color: "auto", fill: "F2F3F5" },
          children: [new TextRun({ text: c || " ", font: MONO, size: SMALL })],
        }),
      ),
    );
    continue;
  }
  if (line.startsWith("|")) {
    const rows = [];
    while (i < lines.length && lines[i].startsWith("|")) rows.push(lines[i++]);
    out.push(table(rows), new Paragraph({ spacing: { after: 0 }, children: [] }));
    continue;
  }
  if ((m = line.match(/^!\[([^\]]*)\]\(([^)]+)\)/))) {
    out.push(...image(m[1], m[2]));
    i++;
    continue;
  }
  if (line.startsWith(">")) {
    const q = [];
    while (i < lines.length && lines[i].startsWith(">")) q.push(lines[i++].replace(/^>\s?/, ""));
    out.push(new Paragraph({ indent: { left: INDENT }, children: inline(q.join(" "), { italics: true }) }));
    continue;
  }
  if (/^\s*([-*]|\d+\.) /.test(line)) {
    const ordered = /^\s*\d+\. /.test(line);
    const instance = ++numberingInstance;
    while (i < lines.length && /^\s*([-*]|\d+\.) /.test(lines[i])) {
      const item = lines[i++];
      const level = Math.min(Math.floor(item.match(/^\s*/)[0].length / 2), 2);
      const isOrdered = /^\s*\d+\. /.test(item);
      const text = item.replace(/^\s*([-*]|\d+\.) /, "");
      out.push(
        new Paragraph({
          alignment: AlignmentType.JUSTIFIED,
          // Маркированным спискам перезапуск не нужен — один общий экземпляр; нумерованные начинаются с 1
          numbering: isOrdered && ordered ? { reference: "numbers", level, instance } : { reference: "bullets", level },
          children: inline(text),
        }),
      );
      // строки-продолжения пункта (с отступом, без маркера)
      while (i < lines.length && /^\s{2,}\S/.test(lines[i]) && !/^\s*([-*]|\d+\.) /.test(lines[i]) && !lines[i].trim().startsWith("```")) {
        out.push(new Paragraph({ indent: { left: 720 }, children: inline(lines[i++].trim()) }));
      }
    }
    continue;
  }

  const para = [];
  while (i < lines.length && lines[i].trim() && !/^(#|\||```|>|!\[|\s*([-*]|\d+\.) |---)/.test(lines[i])) para.push(lines[i++].trim());
  out.push(body(para.join(" ")));
}

// ---------------------------------------------------------------------------
// Документ
// ---------------------------------------------------------------------------

const heading = (size) => ({
  run: { font: FONT, size, bold: true, color: "000000" },
  paragraph: { spacing: { before: 240, after: 120, line: 360 }, keepNext: true, keepLines: true },
});

const bulletLevels = [0, 1, 2].map((level) => ({
  level,
  format: LevelFormat.BULLET,
  text: ["–", "◦", "▪"][level],
  alignment: AlignmentType.LEFT,
  style: { paragraph: { indent: { left: INDENT + 360 * (level + 1), hanging: 360 } } },
}));
const numberLevels = [0, 1, 2].map((level) => ({
  level,
  format: LevelFormat.DECIMAL,
  text: `%${level + 1})`,
  alignment: AlignmentType.LEFT,
  style: { paragraph: { indent: { left: INDENT + 360 * (level + 1), hanging: 360 } } },
}));

const doc = new Document({
  creator: "PayFlow Chain team",
  title: "Отчёт по проекту PayFlow Chain",
  features: { updateFields: true },
  styles: {
    default: {
      document: { run: { font: FONT, size: BODY }, paragraph: { spacing: { line: 360, before: 0, after: 0 } } },
      heading1: heading(32),
      heading2: heading(28),
    },
    characterStyles: [{ id: "Hyperlink", name: "Hyperlink", run: { color: "1F4E9E", underline: {} } }],
  },
  numbering: {
    config: [
      { reference: "bullets", levels: bulletLevels },
      { reference: "numbers", levels: numberLevels },
    ],
  },
  sections: [
    {
      properties: { titlePage: true, page: { size: PAGE, margin: MARGIN } },
      footers: {
        default: new Footer({
          children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ children: [PageNumber.CURRENT] })] })],
        }),
        first: new Footer({ children: [new Paragraph({})] }),
      },
      children: [...titlePage, ...out],
    },
  ],
});

writeFileSync(OUT, await Packer.toBuffer(doc));
console.log(`Готово: ${OUT} (рисунков: ${figure})`);
