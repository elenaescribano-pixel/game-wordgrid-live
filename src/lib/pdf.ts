import { PDFDocument, StandardFonts, rgb, type PDFPage, type PDFFont } from "pdf-lib";
import type { WordPack } from "@shared/types";
import { uniqueNormalizedWords } from "@shared/packs";
import { shuffleInPlace } from "@shared/rng";

const MM = 72 / 25.4;
const A4_LANDSCAPE = { width: 297 * MM, height: 210 * MM };
const CARD_W = 44 * MM;
const CARD_H = 67 * MM;
const COLS = 6;
const ROWS = 3;
const PER_SHEET = COLS * ROWS;

const ink = rgb(0.11, 0.08, 0.05);
const paper = rgb(0.95, 0.77, 0.23);
const cream = rgb(1, 0.99, 0.97);
const red = rgb(0.84, 0.15, 0.24);
const blue = rgb(0.12, 0.37, 0.6);
const neutral = rgb(0.85, 0.78, 0.63);

export async function exportPackPdf(pack: WordPack): Promise<Uint8Array> {
  const words = uniqueNormalizedWords(pack.words);
  const doc = await PDFDocument.create();
  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);

  drawRulesPage(doc.addPage([A4_LANDSCAPE.width, A4_LANDSCAPE.height]), pack, words.length, bold, regular);
  drawKeyPage(doc.addPage([A4_LANDSCAPE.width, A4_LANDSCAPE.height]), bold, regular);

  for (let offset = 0; offset < words.length; offset += PER_SHEET) {
    const slice = words.slice(offset, offset + PER_SHEET);
    drawCardSheet(
      doc.addPage([A4_LANDSCAPE.width, A4_LANDSCAPE.height]),
      slice,
      "front",
      pack.name,
      bold,
      regular,
    );
    drawCardSheet(
      doc.addPage([A4_LANDSCAPE.width, A4_LANDSCAPE.height]),
      slice,
      "back",
      pack.name,
      bold,
      regular,
    );
  }

  return doc.save();
}

export function downloadPdf(bytes: Uint8Array, filename: string): void {
  const copy = new Uint8Array(bytes);
  const blob = new Blob([copy], { type: "application/pdf" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

function drawRulesPage(
  page: PDFPage,
  pack: WordPack,
  wordCount: number,
  bold: PDFFont,
  regular: PDFFont,
): void {
  page.drawRectangle({ x: 0, y: 0, width: page.getWidth(), height: page.getHeight(), color: paper });
  page.drawText("WORDGRID LIVE", { x: 36, y: page.getHeight() - 52, size: 28, font: bold, color: ink });
  page.drawText("Rules sheet", { x: 36, y: page.getHeight() - 74, size: 14, font: regular, color: ink });
  page.drawText(`${pack.name}  ·  ${wordCount} words  ·  Mini Euro 44 × 67 mm`, {
    x: 36,
    y: page.getHeight() - 94,
    size: 11,
    font: regular,
    color: ink,
  });

  const rules = [
    "1. Split into two teams, Red and Blue. Each team chooses a spymaster and operatives.",
    "2. Deal 25 word cards. The starting team has 9 cards, the other team 8, with 7 neutrals and 1 hazard.",
    "3. Spymasters take turns giving a one-word clue and a number. The clue cannot be a word on the board.",
    "4. Operatives may reveal up to that number plus one extra card. A correct team card lets them continue.",
    "5. A neutral or opposing card ends the turn. Revealing the hazard card loses immediately.",
    "6. The first team to reveal all of its cards wins. Captains keep a straight face. Inside jokes stay off the table.",
    "7. Print fronts, then print matching backs on the reverse. Cut along the crop marks.",
  ];

  rules.forEach((line, index) => {
    page.drawText(line, {
      x: 36,
      y: page.getHeight() - 130 - index * 22,
      size: 12,
      font: regular,
      color: ink,
    });
  });

  page.drawText("Colorblind aid: Red uses diagonal stripes and a circle. Blue uses dots and a triangle.", {
    x: 36,
    y: 48,
    size: 11,
    font: regular,
    color: ink,
  });
}

function drawKeyPage(page: PDFPage, bold: PDFFont, regular: PDFFont): void {
  page.drawRectangle({ x: 0, y: 0, width: page.getWidth(), height: page.getHeight(), color: cream });
  page.drawText("SAMPLE KEY CARDS", { x: 36, y: page.getHeight() - 48, size: 22, font: bold, color: ink });
  page.drawText("Use one key per round. The starting team is the side with nine marks.", {
    x: 36,
    y: page.getHeight() - 70,
    size: 11,
    font: regular,
    color: ink,
  });

  drawSampleKey(page, 48, 70, "red", bold);
  drawSampleKey(page, 430, 70, "blue", bold);
}

function drawSampleKey(page: PDFPage, originX: number, originY: number, starting: "red" | "blue", bold: PDFFont): void {
  const cell = 28;
  const kinds: Array<"red" | "blue" | "neutral" | "hazard"> = [];
  const other = starting === "red" ? "blue" : "red";
  for (let i = 0; i < 9; i += 1) kinds.push(starting);
  for (let i = 0; i < 8; i += 1) kinds.push(other);
  for (let i = 0; i < 7; i += 1) kinds.push("neutral");
  kinds.push("hazard");
  shuffleInPlace(kinds, Math.random);

  page.drawText(`${starting.toUpperCase()} STARTS`, {
    x: originX,
    y: originY + 5 * (cell + 4) + 8,
    size: 12,
    font: bold,
    color: ink,
  });

  kinds.forEach((kind, index) => {
    const col = index % 5;
    const row = Math.floor(index / 5);
    const x = originX + col * (cell + 4);
    const y = originY + (4 - row) * (cell + 4);
    const color = kind === "red" ? red : kind === "blue" ? blue : kind === "hazard" ? ink : neutral;
    page.drawRectangle({ x, y, width: cell, height: cell, color, borderColor: ink, borderWidth: 1 });
  });
}

function drawCardSheet(
  page: PDFPage,
  words: string[],
  side: "front" | "back",
  packName: string,
  bold: PDFFont,
  regular: PDFFont,
): void {
  page.drawRectangle({ x: 0, y: 0, width: page.getWidth(), height: page.getHeight(), color: cream });
  const gridW = COLS * CARD_W;
  const gridH = ROWS * CARD_H;
  const originX = (page.getWidth() - gridW) / 2;
  const originY = (page.getHeight() - gridH) / 2;

  page.drawText(`${packName}  ·  ${side === "front" ? "card fronts" : "card backs"}`, {
    x: originX,
    y: page.getHeight() - 22,
    size: 10,
    font: regular,
    color: ink,
  });

  for (let i = 0; i < PER_SHEET; i += 1) {
    const col = i % COLS;
    const row = Math.floor(i / COLS);
    const x = originX + col * CARD_W;
    const y = originY + (ROWS - 1 - row) * CARD_H;
    drawCropMarks(page, x, y);
    if (side === "front") {
      const word = words[i];
      page.drawRectangle({
        x: x + 2,
        y: y + 2,
        width: CARD_W - 4,
        height: CARD_H - 4,
        color: cream,
        borderColor: ink,
        borderWidth: 1.2,
      });
      if (word) {
        const size = word.length > 12 ? 9 : 12;
        const textWidth = bold.widthOfTextAtSize(word, size);
        page.drawText(word, {
          x: x + (CARD_W - textWidth) / 2,
          y: y + CARD_H / 2 - 4,
          size,
          font: bold,
          color: ink,
        });
      }
    } else {
      page.drawRectangle({
        x: x + 2,
        y: y + 2,
        width: CARD_W - 4,
        height: CARD_H - 4,
        color: paper,
        borderColor: ink,
        borderWidth: 1.2,
      });
      const label = "WORDGRID";
      const textWidth = bold.widthOfTextAtSize(label, 11);
      page.drawText(label, {
        x: x + (CARD_W - textWidth) / 2,
        y: y + CARD_H / 2 - 2,
        size: 11,
        font: bold,
        color: ink,
      });
    }
  }
}

function drawCropMarks(page: PDFPage, x: number, y: number): void {
  const mark = 6;
  const gap = 2;
  const corners = [
    [x, y],
    [x + CARD_W, y],
    [x, y + CARD_H],
    [x + CARD_W, y + CARD_H],
  ] as const;
  for (const [cx, cy] of corners) {
    page.drawLine({ start: { x: cx - mark, y: cy }, end: { x: cx - gap, y: cy }, thickness: 0.6, color: ink });
    page.drawLine({ start: { x: cx + gap, y: cy }, end: { x: cx + mark, y: cy }, thickness: 0.6, color: ink });
    page.drawLine({ start: { x: cx, y: cy - mark }, end: { x: cx, y: cy - gap }, thickness: 0.6, color: ink });
    page.drawLine({ start: { x: cx, y: cy + gap }, end: { x: cx, y: cy + mark }, thickness: 0.6, color: ink });
  }
}
