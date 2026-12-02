#!/usr/bin/env node
/**
 * Minimal, styled Markdown -> DOCX renderer for the interview portfolio.
 * Supports: frontmatter, headings, paragraphs, bold/italic/code/links,
 * bullet & numbered lists, tables, fenced code, blockquote callouts,
 * images, horizontal rules, page breaks.
 */
const fs = require("fs");
const path = require("path");
const {
  Document, Packer, Paragraph, TextRun, HeadingLevel, AlignmentType,
  Table, TableRow, TableCell, WidthType, ShadingType, BorderStyle,
  ImageRun, PageBreak, Header, Footer, PageNumber, ExternalHyperlink,
  LevelFormat, convertInchesToTwip,
} = require("docx");

const INK = "1B2A3A";
const BLUE = "123B5D";
const ACCENT = "B23A2E";
const GOLD = "9A6B1F";
const MUTED = "5B6773";
const LINE = "D8DEE6";
const PAPER = "F7F6F1";
const CODE_BG = "F2F4F6";
const CALLOUT_BG = "FBF4E4";

function parseFrontmatter(src) {
  if (!src.startsWith("---")) return [{}, src];
  const end = src.indexOf("\n---", 3);
  if (end === -1) return [{}, src];
  const head = src.slice(3, end).trim();
  const body = src.slice(end + 4).replace(/^\n+/, "");
  const meta = {};
  for (const line of head.split(/\r?\n/)) {
    const m = line.match(/^([A-Za-z0-9_一-龥-]+)\s*:\s*(.*)$/);
    if (m) meta[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
  return [meta, body];
}

function splitBlocks(md) {
  const lines = md.replace(/\r\n/g, "\n").split("\n");
  const blocks = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) { i++; continue; }

    if (line.trim() === "<!-- pagebreak -->") { blocks.push({ type: "pagebreak" }); i++; continue; }
    if (/^---+$/.test(line.trim())) { blocks.push({ type: "rule" }); i++; continue; }

    const fence = line.match(/^```(.*)$/);
    if (fence) {
      const lang = fence[1].trim();
      const buf = []; i++;
      while (i < lines.length && !/^```/.test(lines[i])) { buf.push(lines[i]); i++; }
      i++;
      blocks.push({ type: "code", lang, text: buf.join("\n") });
      continue;
    }

    const h = line.match(/^(#{1,4})\s+(.*)$/);
    if (h) { blocks.push({ type: "heading", level: h[1].length, text: h[2].trim() }); i++; continue; }

    if (/^\s*>\s?/.test(line)) {
      const buf = [];
      while (i < lines.length && /^\s*>\s?/.test(lines[i])) { buf.push(lines[i].replace(/^\s*>\s?/, "")); i++; }
      blocks.push({ type: "callout", text: buf.join("\n") });
      continue;
    }

    if (/^\s*[-*+]\s+/.test(line)) {
      const items = [];
      while (i < lines.length && /^\s*[-*+]\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*[-*+]\s+/, "")); i++;
      }
      blocks.push({ type: "bullets", items });
      continue;
    }

    if (/^\s*\d+[.)]\s+/.test(line)) {
      const items = [];
      while (i < lines.length && /^\s*\d+[.)]\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*\d+[.)]\s+/, "")); i++;
      }
      blocks.push({ type: "numbers", items });
      continue;
    }

    if (/^\s*\|.*\|\s*$/.test(line)) {
      const rows = [];
      while (i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i])) {
        const raw = lines[i].trim();
        const cells = raw.slice(1, -1).split("|").map(s => s.trim());
        rows.push(cells); i++;
      }
      if (rows.length >= 2 && rows[1].every(c => /^:?-{2,}:?$/.test(c))) rows.splice(1, 1);
      blocks.push({ type: "table", rows });
      continue;
    }

    const img = line.match(/^!\[(.*?)\]\((.*?)\)\s*$/);
    if (img) { blocks.push({ type: "image", alt: img[1], src: img[2] }); i++; continue; }

    const buf = [];
    while (i < lines.length && lines[i].trim() &&
      !/^(#{1,4})\s+/.test(lines[i]) &&
      !/^```/.test(lines[i]) &&
      !/^\s*>\s?/.test(lines[i]) &&
      !/^\s*[-*+]\s+/.test(lines[i]) &&
      !/^\s*\d+[.)]\s+/.test(lines[i]) &&
      !/^\s*\|.*\|\s*$/.test(lines[i]) &&
      !/^!\[.*?\]\(.*?\)\s*$/.test(lines[i]) &&
      !/^---+$/.test(lines[i].trim())) {
      buf.push(lines[i]); i++;
    }
    blocks.push({ type: "para", text: buf.join("\n") });
  }
  return blocks;
}

function inlineRuns(text, opts = {}) {
  const base = { font: "微软雅黑", size: opts.size || 21, color: opts.color || INK, ...opts };
  const runs = [];
  const re = /(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`|\[[^\]]+\]\([^)]+\))/g;
  let last = 0, m;
  const pushText = (t, extra = {}) => {
    if (!t) return;
    runs.push(new TextRun({ text: t, ...base, ...extra }));
  };
  while ((m = re.exec(text)) !== null) {
    pushText(text.slice(last, m.index));
    const tok = m[0];
    if (tok.startsWith("**")) pushText(tok.slice(2, -2), { bold: true, color: opts.boldColor || base.color });
    else if (tok.startsWith("`")) runs.push(new TextRun({ text: tok.slice(1, -1), font: "Consolas", size: (opts.size || 21) - 1, color: "8A3B2E", shading: { type: ShadingType.CLEAR, fill: "F3F0EA" } }));
    else if (tok.startsWith("[")) {
      const mm = tok.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
      runs.push(new ExternalHyperlink({
        children: [new TextRun({ text: mm[1], ...base, color: "1F5C8B", underline: {} })],
        link: mm[2],
      }));
    } else pushText(tok.slice(1, -1), { italics: true });
    last = re.lastIndex;
  }
  pushText(text.slice(last));
  return runs.length ? runs : [new TextRun({ text: "", ...base })];
}

function heading(level, text) {
  const map = { 1: HeadingLevel.HEADING_1, 2: HeadingLevel.HEADING_2, 3: HeadingLevel.HEADING_3, 4: HeadingLevel.HEADING_4 };
  const size = { 1: 32, 2: 25, 3: 22, 4: 21 }[level];
  const color = { 1: BLUE, 2: "23425F", 3: INK, 4: MUTED }[level];
  return new Paragraph({
    heading: map[level],
    spacing: { before: level === 1 ? 360 : 240, after: 140, line: 300 },
    border: level === 1 ? { bottom: { style: BorderStyle.SINGLE, size: 10, color: BLUE, space: 6 } } : undefined,
    children: inlineRuns(text, { size, color, bold: true, boldColor: color, font: "微软雅黑" }),
  });
}

function makeTable(rows, width = 9000) {
  const cols = Math.max(...rows.map(r => r.length));
  let widths;
  if (cols === 2) {
    widths = [Math.round(width * 0.26), Math.round(width * 0.74)];
  } else if (cols === 3) {
    widths = [Math.round(width * 0.22), Math.round(width * 0.46), Math.round(width * 0.32)];
  } else {
    const base = Math.floor(width / cols);
    widths = Array.from({ length: cols }, () => base);
    widths[cols - 1] += width - base * cols;
  }

  const border = { style: BorderStyle.SINGLE, size: 4, color: LINE };
  const borders = { top: border, bottom: border, left: border, right: border };
  return new Table({
    width: { size: width, type: WidthType.DXA },
    columnWidths: widths,
    rows: rows.map((row, ri) => new TableRow({
      tableHeader: ri === 0,
      cantSplit: true,
      children: Array.from({ length: cols }, (_, ci) => new TableCell({
        width: { size: widths[ci], type: WidthType.DXA },
        borders,
        shading: { type: ShadingType.CLEAR, fill: ri === 0 ? BLUE : (ri % 2 === 0 ? "F7F8FA" : "FFFFFF") },
        margins: { top: 90, bottom: 90, left: 110, right: 110 },
        children: [new Paragraph({
          spacing: { before: 0, after: 0, line: 280 },
          children: inlineRuns(row[ci] || "", { size: 18, color: ri === 0 ? "FFFFFF" : INK, bold: ri === 0 }),
        })],
      })),
    })),
  });
}

function codeBlock(text) {
  const lines = text.split("\n");
  return new Table({
    width: { size: 9000, type: WidthType.DXA },
    columnWidths: [9000],
    rows: [new TableRow({
      children: [new TableCell({
        width: { size: 9000, type: WidthType.DXA },
        shading: { type: ShadingType.CLEAR, fill: CODE_BG },
        borders: {
          top: { style: BorderStyle.SINGLE, size: 4, color: "E1E5EA" },
          bottom: { style: BorderStyle.SINGLE, size: 4, color: "E1E5EA" },
          left: { style: BorderStyle.SINGLE, size: 12, color: "C9A24A" },
          right: { style: BorderStyle.SINGLE, size: 4, color: "E1E5EA" },
        },
        margins: { top: 140, bottom: 140, left: 180, right: 160 },
        children: lines.map(l => new Paragraph({
          spacing: { before: 0, after: 0, line: 250 },
          children: [new TextRun({ text: l || " ", font: "Consolas", size: 17, color: "2E3A46" })],
        })),
      })],
    })],
  });
}

function callout(text) {
  return text.split("\n").map((line, idx) => new Paragraph({
    spacing: { before: idx === 0 ? 80 : 0, after: idx === text.split("\n").length - 1 ? 120 : 0, line: 300 },
    shading: { type: ShadingType.CLEAR, fill: CALLOUT_BG },
    border: { left: { style: BorderStyle.SINGLE, size: 18, color: "C9A24A", space: 6 } },
    indent: { left: 120, right: 120 },
    children: inlineRuns(line, { size: 20, color: "5A4A2A" }),
  }));
}

function imageBlock(src, alt, baseDir) {
  const abs = path.isAbsolute(src) ? src : path.resolve(baseDir, src);
  const ext = path.extname(abs).toLowerCase().replace(".", "");
  const type = ext === "jpg" ? "jpg" : ext;
  const data = fs.readFileSync(abs);
  const width = 620;
  let height = 300;
  try {
    // PNG dimensions
    if (ext === "png") {
      height = Math.round(width * (data.readUInt32BE(20) / data.readUInt32BE(16)));
    }
  } catch (e) {}
  return [
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 160, after: 60 },
      children: [new ImageRun({ type, data, transformation: { width, height } })],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 0, after: 200 },
      children: [new TextRun({ text: alt || "", font: "微软雅黑", size: 18, color: MUTED })],
    }),
  ];
}

function buildNumbering(blockList) {
  const configs = [{
    reference: "bullet-list",
    levels: [{
      level: 0, format: LevelFormat.BULLET, text: "•", alignment: AlignmentType.LEFT,
      style: { paragraph: { indent: { left: 480, hanging: 240 } } },
    }],
  }];
  let n = 0;
  for (const b of blockList) {
    if (b.type === "numbers") {
      configs.push({
        reference: `num-list-${n++}`,
        levels: [{
          level: 0, format: LevelFormat.DECIMAL, text: "%1.", alignment: AlignmentType.LEFT,
          style: { paragraph: { indent: { left: 480, hanging: 260 } } },
        }],
      });
    }
  }
  return configs;
}

function renderBlocks(blocks, baseDir) {
  const out = [];
  let numIdx = 0;
  for (const b of blocks) {
    if (b.type === "heading") out.push(heading(b.level, b.text));
    else if (b.type === "para") out.push(new Paragraph({
      spacing: { before: 60, after: 120, line: 330 },
      children: inlineRuns(b.text.replace(/\n/g, " ")),
    }));
    else if (b.type === "bullets") out.push(...b.items.map(it => new Paragraph({
      numbering: { reference: "bullet-list", level: 0 },
      spacing: { before: 30, after: 60, line: 320 },
      children: inlineRuns(it),
    })));
    else if (b.type === "numbers") {
      const ref = `num-list-${numIdx++}`;
      out.push(...b.items.map(it => new Paragraph({
        numbering: { reference: ref, level: 0 },
        spacing: { before: 30, after: 60, line: 320 },
        children: inlineRuns(it),
      })));
    }
    else if (b.type === "table") out.push(makeTable(b.rows), new Paragraph({ spacing: { after: 120 }, children: [] }));
    else if (b.type === "code") out.push(codeBlock(b.text), new Paragraph({ spacing: { after: 120 }, children: [] }));
    else if (b.type === "callout") out.push(...callout(b.text));
    else if (b.type === "rule") out.push(new Paragraph({
      spacing: { before: 120, after: 120 },
      border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: LINE, space: 1 } },
      children: [],
    }));
    else if (b.type === "pagebreak") out.push(new Paragraph({ children: [new PageBreak()] }));
    else if (b.type === "image") out.push(...imageBlock(b.src, b.alt, baseDir));
  }
  return out;
}

function cover(meta) {
  const title = meta.title || "文档";
  const subtitle = meta.subtitle || "";
  const items = [];
  items.push(new Paragraph({ spacing: { before: 2400, after: 0 }, children: [] }));
  items.push(new Paragraph({
    spacing: { after: 120 },
    children: [new TextRun({ text: meta.kicker || "AI 产品经理作品集", font: "微软雅黑", size: 20, color: ACCENT, bold: true, spacing: 80 })],
  }));
  items.push(new Paragraph({
    spacing: { after: 180, line: 520 },
    border: { bottom: { style: BorderStyle.SINGLE, size: 18, color: BLUE, space: 10 } },
    children: [new TextRun({ text: title, font: "微软雅黑", size: 44, bold: true, color: BLUE })],
  }));
  if (subtitle) items.push(new Paragraph({
    spacing: { before: 160, after: 400, line: 360 },
    children: [new TextRun({ text: subtitle, font: "微软雅黑", size: 24, color: "3B4B5B" })],
  }));
  const metaRows = [
    ["文档版本", meta.version || "V1.0"],
    ["编制", meta.author || "AI 产品经理"],
    ["日期", meta.date || "2026 年 11 月"],
    ["项目", meta.project || "AI 投标技术方案生成工作台"],
  ];
  items.push(new Table({
    width: { size: 7200, type: WidthType.DXA },
    columnWidths: [1800, 5400],
    rows: metaRows.map(([k, v]) => new TableRow({
      children: [
        new TableCell({
          width: { size: 1800, type: WidthType.DXA },
          shading: { type: ShadingType.CLEAR, fill: "EDF1F5" },
          borders: { top: { style: BorderStyle.NONE }, bottom: { style: BorderStyle.NONE }, left: { style: BorderStyle.NONE }, right: { style: BorderStyle.NONE } },
          margins: { top: 70, bottom: 70, left: 120, right: 120 },
          children: [new Paragraph({ children: [new TextRun({ text: k, font: "微软雅黑", size: 19, color: MUTED })] })],
        }),
        new TableCell({
          width: { size: 5400, type: WidthType.DXA },
          borders: { top: { style: BorderStyle.NONE }, bottom: { style: BorderStyle.SINGLE, size: 4, color: LINE }, left: { style: BorderStyle.NONE }, right: { style: BorderStyle.NONE } },
          margins: { top: 70, bottom: 70, left: 120, right: 120 },
          children: [new Paragraph({ children: [new TextRun({ text: v, font: "微软雅黑", size: 19, color: INK })] })],
        }),
      ],
    })),
  }));
  items.push(new Paragraph({ spacing: { before: 600 }, children: [] }));
  if (meta.note) items.push(new Paragraph({
    spacing: { line: 300 },
    children: [new TextRun({ text: meta.note, font: "微软雅黑", size: 17, color: MUTED })],
  }));
  return items;
}

function sectionHeaderFooter(meta) {
  return {
    headers: {
      default: new Header({
        children: [new Paragraph({
          alignment: AlignmentType.RIGHT,
          border: { bottom: { style: BorderStyle.SINGLE, size: 4, color: LINE, space: 4 } },
          children: [new TextRun({ text: meta.title || "", font: "微软雅黑", size: 16, color: MUTED })],
        })],
      }),
    },
    footers: {
      default: new Footer({
        children: [new Paragraph({
          alignment: AlignmentType.CENTER,
          children: [
            new TextRun({ text: "AI 产品经理作品集 · ", font: "微软雅黑", size: 15, color: MUTED }),
            new TextRun({ children: [PageNumber.CURRENT], font: "微软雅黑", size: 15, color: MUTED }),
            new TextRun({ text: " / ", font: "微软雅黑", size: 15, color: MUTED }),
            new TextRun({ children: [PageNumber.TOTAL_PAGES], font: "微软雅黑", size: 15, color: MUTED }),
          ],
        })],
      }),
    },
  };
}

async function main() {
  const input = process.argv[2];
  const output = process.argv[3];
  const src = fs.readFileSync(input, "utf8");
  const [meta, body] = parseFrontmatter(src);
  const blocks = splitBlocks(body);
  const numbering = { config: buildNumbering(blocks) };
  const doc = new Document({
    creator: meta.author || "AI 产品经理",
    title: meta.title || "文档",
    description: meta.subtitle || "",
    styles: {
      default: {
        document: {
          run: { font: "微软雅黑", size: 21, color: INK },
          paragraph: { spacing: { line: 330, after: 120 } },
        },
        heading1: { run: { font: "微软雅黑", size: 32, bold: true, color: BLUE }, paragraph: { spacing: { before: 360, after: 160 }, keepNext: true } },
        heading2: { run: { font: "微软雅黑", size: 25, bold: true, color: "23425F" }, paragraph: { spacing: { before: 240, after: 120 }, keepNext: true } },
        heading3: { run: { font: "微软雅黑", size: 22, bold: true, color: INK }, paragraph: { spacing: { before: 200, after: 100 }, keepNext: true } },
      },
    },
    numbering,
    sections: [{
      properties: {
        page: { size: { width: 11906, height: 16838 }, margin: { top: 1300, right: 1250, bottom: 1250, left: 1250 } },
        titlePage: true,
      },
      headers: {
        first: new Header({ children: [new Paragraph({ children: [] })] }),
        ...sectionHeaderFooter(meta).headers,
      },
      footers: {
        first: new Footer({ children: [new Paragraph({ children: [] })] }),
        ...sectionHeaderFooter(meta).footers,
      },
      children: [
        ...cover(meta),
        new Paragraph({ children: [new PageBreak()] }),
        ...renderBlocks(blocks, path.dirname(input)),
      ],
    }],
  });
  const buf = await Packer.toBuffer(doc);
  fs.writeFileSync(output, buf);
  console.log("OK", output, buf.length);
}

main().catch(err => { console.error(err); process.exit(1); });
