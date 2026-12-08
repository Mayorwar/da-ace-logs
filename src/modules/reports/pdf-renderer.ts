import fs from "fs";
import path from "path";
import {
  PDFDocument,
  StandardFonts,
  rgb,
  type PDFFont,
  type PDFImage,
  type PDFPage,
  type RGB,
} from "pdf-lib";
import { formatNairaAsciiFromKobo } from "@/lib/currency";

let cachedLogoBytes: Uint8Array | null | undefined;

function loadCompanyLogoPng(): Uint8Array | null {
  if (cachedLogoBytes !== undefined) return cachedLogoBytes;
  try {
    const logoPath = path.join(
      process.cwd(),
      "public",
      "brand",
      "da-ace-cribs-logo.png"
    );
    cachedLogoBytes = fs.readFileSync(logoPath);
    return cachedLogoBytes;
  } catch {
    cachedLogoBytes = null;
    return null;
  }
}

export interface PdfReportLogItem {
  id: string;
  realtorName: string;
  realtorEmail: string;
  realtorPhone: string;
  logDate: string;
  dayOfWeek: string;
  displayDate: string;
  locations: string[];
  inspection: boolean;
  inspectionProperty: string | null;
  contacts: Array<{ name: string; phone: string }>;
}

export interface PdfReportFuelRow {
  entryDate: string;
  displayDate: string;
  amountKobo: number;
  note: string | null;
}

export interface PdfReportData {
  scopeLabel: string;
  rangeLabel: string;
  generatedAtLagos: string;
  summary: {
    logsCount: number;
    contactsCount: number;
    inspectionsCount: number;
    fuelTotalKobo: number;
  };
  logs: PdfReportLogItem[];
  fuelRecords: PdfReportFuelRow[];
}

// Liquid Glass Theme Palette — Matches globals.css (Emerald + Gold + Sky-Blue Ambient Glow)
const C_BG_BASE = rgb(238 / 255, 247 / 255, 243 / 255); // #eef7f3
const C_FOREST_DEEP = rgb(5 / 255, 62 / 255, 47 / 255); // #053e2f
const C_FOREST = rgb(6 / 255, 78 / 255, 59 / 255); // #064e3b
const C_EMERALD = rgb(5 / 255, 150 / 255, 105 / 255); // #059669
const C_EMERALD_GLOW = rgb(16 / 255, 185 / 255, 129 / 255); // #10b981
const C_EMERALD_TINT = rgb(219 / 255, 250 / 255, 236 / 255);

const C_GOLD = rgb(217 / 255, 119 / 255, 6 / 255); // #d97706
const C_GOLD_GLOW = rgb(245 / 255, 158 / 255, 11 / 255); // #f59e0b
const C_GOLD_LIGHT = rgb(253 / 255, 230 / 255, 138 / 255); // #fde68a
const C_GOLD_TINT = rgb(254 / 255, 243 / 255, 199 / 255);
const C_GOLD_DARK = rgb(146 / 255, 64 / 255, 14 / 255);

const C_SKY = rgb(14 / 255, 165 / 255, 233 / 255); // #0ea5e9
const C_SKY_GLOW = rgb(56 / 255, 189 / 255, 248 / 255); // #38bdf8

const C_INK = rgb(11 / 255, 31 / 255, 24 / 255); // #0b1f18
const C_TEXT_SEC = rgb(63 / 255, 90 / 255, 80 / 255); // #3f5a50
const C_TEXT_MUTED = rgb(95 / 255, 122 / 255, 112 / 255); // #5f7a70
const C_GLASS_EDGE = rgb(6 / 255, 78 / 255, 59 / 255);
const C_WHITE = rgb(1, 1, 1);

const PAGE_WIDTH = 595.28; // A4 portrait pt
const PAGE_HEIGHT = 841.89;
const MARGIN_X = 36;
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN_X * 2;
const FOOTER_HEIGHT = 48;

function safePdfText(input: string): string {
  return input
    .replace(/₦/g, "NGN ")
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/[–—]/g, "-")
    .replace(/•|·/g, "-")
    .replace(/[^\x20-\x7E]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function wrapText(
  text: string,
  font: PDFFont,
  fontSize: number,
  maxWidth: number
): string[] {
  const clean = safePdfText(text);
  if (!clean) return [""];

  const words = clean.split(" ");
  const lines: string[] = [];
  let current = "";

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (font.widthOfTextAtSize(candidate, fontSize) <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      if (font.widthOfTextAtSize(word, fontSize) > maxWidth) {
        let slice = "";
        for (const ch of word) {
          if (font.widthOfTextAtSize(slice + ch, fontSize) > maxWidth && slice) {
            lines.push(slice);
            slice = ch;
          } else {
            slice += ch;
          }
        }
        current = slice;
      } else {
        current = word;
      }
    }
  }
  if (current) lines.push(current);
  return lines;
}

/**
 * Generates an SVG path for a rounded rectangle of size (w x h) with corner radii.
 * In pdf-lib drawSvgPath, (x, topY) is the top-left corner and SVG +Y extends downward.
 */
function roundedRectPath(
  w: number,
  h: number,
  tl: number,
  tr = tl,
  br = tl,
  bl = tl
): string {
  const maxR = Math.min(w / 2, h / 2);
  const rTL = Math.min(tl, maxR);
  const rTR = Math.min(tr, maxR);
  const rBR = Math.min(br, maxR);
  const rBL = Math.min(bl, maxR);
  const k = 0.5522847498; // Bezier circle approximation

  return [
    `M ${rTL} 0`,
    `L ${w - rTR} 0`,
    rTR > 0
      ? `C ${w - rTR * (1 - k)} 0 ${w} ${rTR * (1 - k)} ${w} ${rTR}`
      : "",
    `L ${w} ${h - rBR}`,
    rBR > 0
      ? `C ${w} ${h - rBR * (1 - k)} ${w - rBR * (1 - k)} ${h} ${w - rBR} ${h}`
      : "",
    `L ${rBL} ${h}`,
    rBL > 0
      ? `C ${rBL * (1 - k)} ${h} 0 ${h - rBL * (1 - k)} 0 ${h - rBL}`
      : "",
    `L 0 ${rTL}`,
    rTL > 0
      ? `C 0 ${rTL * (1 - k)} ${rTL * (1 - k)} 0 ${rTL} 0`
      : "",
    "Z",
  ]
    .filter(Boolean)
    .join(" ");
}

/**
 * Draws a soft radial ambient color blob using layered concentric low-opacity circles.
 */
function drawAmbientBlob(
  page: PDFPage,
  cx: number,
  cy: number,
  maxRadius: number,
  color: RGB,
  peakOpacity: number
) {
  const rings = 9;
  for (let i = rings; i >= 1; i--) {
    const ratio = i / rings;
    const radius = maxRadius * ratio;
    const opacity = (peakOpacity / rings) * (1.25 - ratio * 0.55);
    page.drawCircle({
      x: cx,
      y: cy,
      size: radius,
      color,
      opacity: Math.max(0.008, opacity),
    });
  }
}

/**
 * Paints the fixed ambient liquid glass canvas with emerald, gold, and sky-blue blobs.
 */
function paintLiquidGlassBackdrop(page: PDFPage) {
  page.drawRectangle({
    x: 0,
    y: 0,
    width: PAGE_WIDTH,
    height: PAGE_HEIGHT,
    color: C_BG_BASE,
  });

  // Top-left Emerald ambient glow
  drawAmbientBlob(page, 65, PAGE_HEIGHT - 135, 220, C_EMERALD_GLOW, 0.2);
  // Right-center Warm Gold glow
  drawAmbientBlob(page, PAGE_WIDTH - 45, PAGE_HEIGHT - 360, 210, C_GOLD_GLOW, 0.17);
  // Lower-left Sky-Blue secondary glow
  drawAmbientBlob(page, 145, 175, 225, C_SKY_GLOW, 0.18);
  // Soft bottom-right Emerald wash
  drawAmbientBlob(page, PAGE_WIDTH - 80, 95, 165, C_EMERALD_GLOW, 0.12);
}

/**
 * Draws a frosted Liquid Glass card:
 * - Soft layered ambient shadow
 * - Translucent frosted white body (ambient blobs softly tint through)
 * - Crisp 1pt translucent glass border + subtle outer rim
 * - Inner top specular highlight line
 */
function drawLiquidGlassCard(
  page: PDFPage,
  x: number,
  topY: number,
  w: number,
  h: number,
  radius = 16,
  options?: {
    fillColor?: RGB;
    fillOpacity?: number;
    borderOpacity?: number;
    shadow?: boolean;
  }
) {
  const fillColor = options?.fillColor ?? C_WHITE;
  const fillOpacity = options?.fillOpacity ?? 0.78;
  const showShadow = options?.shadow ?? true;
  const path = roundedRectPath(w, h, radius);

  // 1. Soft layered glass shadow
  if (showShadow) {
    page.drawSvgPath(path, {
      x: x + 0.5,
      y: topY - 4.5,
      color: C_FOREST_DEEP,
      opacity: 0.055,
    });
    page.drawSvgPath(path, {
      x: x + 0.25,
      y: topY - 2,
      color: C_FOREST_DEEP,
      opacity: 0.045,
    });
  }

  // 2. Frosted translucent body + subtle outer emerald rim
  page.drawSvgPath(path, {
    x,
    y: topY,
    color: fillColor,
    opacity: fillOpacity,
    borderColor: C_GLASS_EDGE,
    borderOpacity: 0.14,
    borderWidth: 0.9,
  });

  // 3. Crisp inner white luminous glass border
  const innerPath = roundedRectPath(w - 1.6, h - 1.6, Math.max(0, radius - 0.8));
  page.drawSvgPath(innerPath, {
    x: x + 0.8,
    y: topY - 0.8,
    borderColor: C_WHITE,
    borderOpacity: options?.borderOpacity ?? 0.9,
    borderWidth: 0.9,
  });

  // 4. Inner top specular highlight sheen
  const sheenInset = Math.min(radius, 18);
  page.drawLine({
    start: { x: x + sheenInset, y: topY - 1.4 },
    end: { x: x + w - sheenInset, y: topY - 1.4 },
    thickness: 1.2,
    color: C_WHITE,
    opacity: 0.95,
  });
}

/**
 * Draws a full pill badge with optional glass sheen.
 */
function drawGlassPill(
  page: PDFPage,
  text: string,
  x: number,
  topY: number,
  font: PDFFont,
  fontSize: number,
  bgColor: RGB,
  bgOpacity: number,
  textColor: RGB,
  borderColor?: RGB,
  borderOpacity = 0.25
): number {
  const safe = safePdfText(text);
  const padX = 8;
  const textW = font.widthOfTextAtSize(safe, fontSize);
  const boxW = textW + padX * 2;
  const boxH = fontSize + 8;
  const pillPath = roundedRectPath(boxW, boxH, boxH / 2);

  page.drawSvgPath(pillPath, {
    x,
    y: topY,
    color: bgColor,
    opacity: bgOpacity,
    ...(borderColor
      ? { borderColor, borderOpacity, borderWidth: 0.65 }
      : {}),
  });

  // Subtle top highlight inside pill
  page.drawLine({
    start: { x: x + boxH / 2, y: topY - 1 },
    end: { x: x + boxW - boxH / 2, y: topY - 1 },
    thickness: 0.7,
    color: C_WHITE,
    opacity: 0.7,
  });

  page.drawText(safe, {
    x: x + padX,
    y: topY - boxH + 4.3,
    size: fontSize,
    font,
    color: textColor,
  });

  return boxW;
}

/**
 * Draws the official Da Ace Cribs company logo inside a frosted liquid-glass badge pill
 * so the teal-emerald mark pops cleanly over the dark-green header band.
 */
function drawGlassBrandLogo(
  page: PDFPage,
  logoImage: PDFImage | null,
  x: number,
  topY: number,
  boxWidth: number,
  boxHeight: number
) {
  const r = Math.min(13, boxHeight * 0.3);
  const badgePath = roundedRectPath(boxWidth, boxHeight, r);

  // Subtle shadow behind glass logo badge
  page.drawSvgPath(badgePath, {
    x: x + 0.5,
    y: topY - 2,
    color: C_FOREST_DEEP,
    opacity: 0.35,
  });

  // Frosted white liquid glass pill container
  page.drawSvgPath(badgePath, {
    x,
    y: topY,
    color: C_WHITE,
    opacity: 0.94,
    borderColor: C_WHITE,
    borderOpacity: 0.85,
    borderWidth: 1,
  });

  // Specular top sheen line
  page.drawLine({
    start: { x: x + r, y: topY - 1.1 },
    end: { x: x + boxWidth - r, y: topY - 1.1 },
    thickness: 0.9,
    color: C_WHITE,
    opacity: 0.98,
  });

  if (logoImage) {
    const padX = Math.max(5, boxWidth * 0.08);
    const padY = Math.max(4, boxHeight * 0.1);
    const maxW = boxWidth - padX * 2;
    const maxH = boxHeight - padY * 2;
    const dims = logoImage.scale(1);
    const scale = Math.min(maxW / dims.width, maxH / dims.height);
    const drawW = dims.width * scale;
    const drawH = dims.height * scale;

    page.drawImage(logoImage, {
      x: x + (boxWidth - drawW) / 2,
      y: topY - boxHeight + (boxHeight - drawH) / 2,
      width: drawW,
      height: drawH,
    });
  }
}

function layoutLocationPills(
  locations: string[],
  font: PDFFont,
  fontSize: number,
  maxWidth: number
): Array<Array<{ label: string; width: number }>> {
  const safeList = locations.length > 0 ? locations : ["None"];
  const gapX = 5;
  const padX = 8;
  const rows: Array<Array<{ label: string; width: number }>> = [];
  let currentRow: Array<{ label: string; width: number }> = [];
  let rowW = 0;

  for (const raw of safeList) {
    let label = safePdfText(raw);
    if (label.length > 36) label = `${label.slice(0, 33)}...`;
    const pillW = Math.min(
      maxWidth,
      font.widthOfTextAtSize(label, fontSize) + padX * 2
    );

    if (currentRow.length > 0 && rowW + gapX + pillW > maxWidth) {
      rows.push(currentRow);
      currentRow = [{ label, width: pillW }];
      rowW = pillW;
    } else {
      currentRow.push({ label, width: pillW });
      rowW = currentRow.length === 1 ? pillW : rowW + gapX + pillW;
    }
  }
  if (currentRow.length > 0) rows.push(currentRow);
  return rows;
}

export async function renderDaAceCribsReportPdf(
  data: PdfReportData
): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.setTitle(`Da Ace Cribs Logs Report - ${safePdfText(data.scopeLabel)}`);
  doc.setAuthor("Da Ace Cribs");
  doc.setSubject(`Daily Logs & Fuel Report (${safePdfText(data.rangeLabel)})`);
  doc.setCreator("Da Ace Cribs Logs Platform");

  const fontRegular = await doc.embedFont(StandardFonts.Helvetica);
  const fontBold = await doc.embedFont(StandardFonts.HelveticaBold);
  const logoBytes = loadCompanyLogoPng();
  const logoImage = logoBytes ? await doc.embedPng(logoBytes) : null;

  let page: PDFPage = doc.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
  paintLiquidGlassBackdrop(page);
  let y = PAGE_HEIGHT;

  const drawContinuationHeader = (p: PDFPage): number => {
    paintLiquidGlassBackdrop(p);

    // Floating dark-emerald liquid glass header pill bar
    const barTop = PAGE_HEIGHT - 16;
    const barH = 40;
    const barPath = roundedRectPath(CONTENT_WIDTH, barH, 16);
    p.drawSvgPath(barPath, {
      x: MARGIN_X,
      y: barTop,
      color: C_FOREST_DEEP,
      opacity: 0.94,
      borderColor: C_WHITE,
      borderOpacity: 0.35,
      borderWidth: 0.9,
    });
    p.drawLine({
      start: { x: MARGIN_X + 18, y: barTop - 1.2 },
      end: { x: MARGIN_X + CONTENT_WIDTH - 18, y: barTop - 1.2 },
      thickness: 0.9,
      color: C_WHITE,
      opacity: 0.35,
    });

    drawGlassBrandLogo(p, logoImage, MARGIN_X + 9, barTop - 5.5, 52, 29);

    p.drawText("DA ACE CRIBS", {
      x: MARGIN_X + 70,
      y: barTop - 18,
      size: 9.5,
      font: fontBold,
      color: C_WHITE,
    });
    p.drawText("DAILY LOGS REPORT", {
      x: MARGIN_X + 70,
      y: barTop - 29,
      size: 6.5,
      font: fontBold,
      color: C_GOLD_LIGHT,
    });

    const rightText = safePdfText(`${data.scopeLabel}  |  ${data.rangeLabel}`);
    const rightW = fontRegular.widthOfTextAtSize(rightText, 7.8);
    p.drawText(rightText, {
      x: MARGIN_X + CONTENT_WIDTH - 14 - rightW,
      y: barTop - 23,
      size: 7.8,
      font: fontRegular,
      color: C_EMERALD_TINT,
    });

    return barTop - barH - 18;
  };

  const ensureSpace = (neededHeight: number) => {
    if (y - neededHeight < FOOTER_HEIGHT + 16) {
      page = doc.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
      y = drawContinuationHeader(page);
    }
  };

  // === 1. DARK GREEN LIQUID GLASS HEADER BAND (Page 1) ===
  const headerH = 128;
  page.drawRectangle({
    x: 0,
    y: PAGE_HEIGHT - headerH,
    width: PAGE_WIDTH,
    height: headerH,
    color: C_FOREST_DEEP,
  });

  // Soft liquid glowing orbs inside the dark green header band
  drawAmbientBlob(page, 95, PAGE_HEIGHT - 30, 110, C_EMERALD_GLOW, 0.32);
  drawAmbientBlob(page, PAGE_WIDTH - 75, PAGE_HEIGHT - 45, 120, C_GOLD_GLOW, 0.25);
  drawAmbientBlob(page, PAGE_WIDTH * 0.56, PAGE_HEIGHT - 110, 95, C_SKY_GLOW, 0.16);

  // Subtle gold hairline along bottom of header band
  page.drawRectangle({
    x: 0,
    y: PAGE_HEIGHT - headerH - 2.5,
    width: PAGE_WIDTH,
    height: 2.5,
    color: C_GOLD_GLOW,
    opacity: 0.85,
  });

  // Official Company Logo in Frosted Glass Crest Pill + Wordmark
  drawGlassBrandLogo(page, logoImage, MARGIN_X, PAGE_HEIGHT - 16, 86, 48);

  const titleX = MARGIN_X + 98;
  page.drawText("DA ACE CRIBS", {
    x: titleX,
    y: PAGE_HEIGHT - 36,
    size: 20,
    font: fontBold,
    color: C_WHITE,
  });

  // Gold "LOGS" glass pill beside wordmark (matches BrandHeader in UI!)
  const titleW = fontBold.widthOfTextAtSize("DA ACE CRIBS", 20);
  drawGlassPill(
    page,
    "LOGS",
    titleX + titleW + 9,
    PAGE_HEIGHT - 21,
    fontBold,
    7.8,
    C_GOLD_GLOW,
    0.26,
    C_GOLD_LIGHT,
    C_GOLD_LIGHT,
    0.45
  );

  page.drawText("DAILY ACTIVITY & OPERATIONS REPORT", {
    x: titleX,
    y: PAGE_HEIGHT - 53,
    size: 8.4,
    font: fontBold,
    color: C_EMERALD_TINT,
  });

  // Translucent Frosted Glass Metadata Pill Bar inside the dark header
  const metaTop = PAGE_HEIGHT - 74;
  const metaH = 38;
  const metaPath = roundedRectPath(CONTENT_WIDTH, metaH, 14);
  page.drawSvgPath(metaPath, {
    x: MARGIN_X,
    y: metaTop,
    color: C_WHITE,
    opacity: 0.11,
    borderColor: C_WHITE,
    borderOpacity: 0.28,
    borderWidth: 0.8,
  });
  page.drawLine({
    start: { x: MARGIN_X + 16, y: metaTop - 1.1 },
    end: { x: MARGIN_X + CONTENT_WIDTH - 16, y: metaTop - 1.1 },
    thickness: 0.8,
    color: C_WHITE,
    opacity: 0.35,
  });

  const metaCols = [
    { label: "SCOPE", value: safePdfText(data.scopeLabel), x: MARGIN_X + 14, maxLen: 24 },
    { label: "DATE RANGE", value: safePdfText(data.rangeLabel), x: MARGIN_X + 180, maxLen: 34 },
    {
      label: "GENERATED (WAT)",
      value: safePdfText(data.generatedAtLagos),
      x: MARGIN_X + 388,
      maxLen: 24,
    },
  ];

  metaCols.forEach((col, i) => {
    if (i > 0) {
      page.drawLine({
        start: { x: col.x - 12, y: metaTop - 8 },
        end: { x: col.x - 12, y: metaTop - metaH + 8 },
        thickness: 0.6,
        color: C_WHITE,
        opacity: 0.22,
      });
    }
    page.drawText(col.label, {
      x: col.x,
      y: metaTop - 13.5,
      size: 6.4,
      font: fontBold,
      color: C_GOLD_LIGHT,
    });
    const trimmed =
      col.value.length > col.maxLen
        ? `${col.value.slice(0, col.maxLen - 3)}...`
        : col.value;
    page.drawText(trimmed, {
      x: col.x,
      y: metaTop - 27.5,
      size: 8.4,
      font: fontBold,
      color: C_WHITE,
    });
  });

  y = PAGE_HEIGHT - headerH - 22;

  // === 2. FROSTED LIQUID GLASS KPI STAT TILES ===
  const statGap = 10;
  const statW = (CONTENT_WIDTH - statGap * 3) / 4;
  const statH = 70;
  const stats = [
    {
      label: "LOGS",
      value: String(data.summary.logsCount),
      sub: "Daily entries",
      dotColor: C_EMERALD,
      dotBg: C_EMERALD_TINT,
    },
    {
      label: "CONTACTS",
      value: String(data.summary.contactsCount),
      sub: "Prospects met",
      dotColor: C_SKY,
      dotBg: rgb(224 / 255, 242 / 255, 254 / 255),
    },
    {
      label: "INSPECTIONS",
      value: String(data.summary.inspectionsCount),
      sub: "Properties toured",
      dotColor: C_GOLD,
      dotBg: C_GOLD_TINT,
    },
    {
      label: "FUEL TOTAL",
      value: formatNairaAsciiFromKobo(data.summary.fuelTotalKobo),
      sub: "Company spend",
      dotColor: C_FOREST,
      dotBg: C_EMERALD_TINT,
    },
  ];

  stats.forEach((stat, i) => {
    const bx = MARGIN_X + i * (statW + statGap);
    drawLiquidGlassCard(page, bx, y, statW, statH, 16, { fillOpacity: 0.78 });

    // Glowing accent indicator orb (top-right of stat tile, matching StatTile UI)
    page.drawCircle({
      x: bx + statW - 18,
      y: y - 18,
      size: 9,
      color: stat.dotBg,
      opacity: 0.9,
    });
    page.drawCircle({
      x: bx + statW - 18,
      y: y - 18,
      size: 4,
      color: stat.dotColor,
    });

    page.drawText(stat.label, {
      x: bx + 12,
      y: y - 19,
      size: 7.2,
      font: fontBold,
      color: C_TEXT_SEC,
    });

    const valText = safePdfText(stat.value);
    const valSize = valText.length > 13 ? 11.2 : valText.length > 9 ? 13.5 : 19;
    page.drawText(valText, {
      x: bx + 12,
      y: y - 45,
      size: valSize,
      font: fontBold,
      color: C_INK,
    });

    page.drawText(stat.sub, {
      x: bx + 12,
      y: y - 59.5,
      size: 7.1,
      font: fontRegular,
      color: C_TEXT_MUTED,
    });
  });

  y -= statH + 22;

  // Section pill header helper
  const drawGlassSectionHeading = (title: string, countText: string) => {
    // Segmented-style glass section header
    page.drawCircle({
      x: MARGIN_X + 5,
      y: y - 6,
      size: 3.5,
      color: C_EMERALD,
    });
    page.drawText(title, {
      x: MARGIN_X + 14,
      y: y - 9.5,
      size: 10.5,
      font: fontBold,
      color: C_FOREST_DEEP,
    });

    const pillW = fontBold.widthOfTextAtSize(safePdfText(countText), 7.4) + 16;
    drawGlassPill(
      page,
      countText,
      PAGE_WIDTH - MARGIN_X - pillW,
      y - 1,
      fontBold,
      7.4,
      C_WHITE,
      0.72,
      C_FOREST,
      C_GLASS_EDGE,
      0.16
    );

    y -= 24;
  };

  // === 3. LIQUID GLASS DAILY LOG CARDS (One Card per Log) ===
  drawGlassSectionHeading(
    "DAILY ACTIVITY LOGS",
    `${data.logs.length} ${data.logs.length === 1 ? "LOG" : "LOGS"}`
  );

  if (data.logs.length === 0) {
    ensureSpace(54);
    drawLiquidGlassCard(page, MARGIN_X, y, CONTENT_WIDTH, 44, 16);
    page.drawText(
      "No daily logs recorded for the selected scope and date range.",
      {
        x: MARGIN_X + 16,
        y: y - 26,
        size: 9.2,
        font: fontRegular,
        color: C_TEXT_SEC,
      }
    );
    y -= 58;
  } else {
    const innerW = CONTENT_WIDTH - 32;
    const pillFontSize = 7.6;
    const pillRowH = 19;
    const textLineH = 12;

    for (const log of data.logs) {
      const locRows = layoutLocationPills(
        log.locations,
        fontBold,
        pillFontSize,
        innerW
      );
      const inspText = log.inspection
        ? safePdfText(log.inspectionProperty ?? "Property inspected")
        : "No inspection conducted";
      const inspLines = wrapText(inspText, fontRegular, 8.6, innerW - 14);

      const contactRawLines =
        log.contacts.length > 0
          ? log.contacts.map((c) => safePdfText(`${c.name}  -  ${c.phone}`))
          : ["No contacts added"];
      const contactLines: string[] = [];
      for (const line of contactRawLines) {
        contactLines.push(...wrapText(line, fontRegular, 8.4, innerW));
      }

      const headerHInner = 34;
      const locBlockH = 13 + locRows.length * pillRowH + 4;
      const inspBoxH = 14 + inspLines.length * textLineH + 10;
      const contactBlockH = 13 + contactLines.length * textLineH + 6;
      const cardH =
        headerHInner + 12 + locBlockH + inspBoxH + 10 + contactBlockH + 8;

      ensureSpace(cardH + 12);

      // Main Frosted Liquid Glass Card
      drawLiquidGlassCard(page, MARGIN_X, y, CONTENT_WIDTH, cardH, 18, {
        fillOpacity: 0.78,
      });

      // Soft frosted mint top header section inside the glass card
      const topStripPath = roundedRectPath(CONTENT_WIDTH - 2, headerHInner, 17, 17, 0, 0);
      page.drawSvgPath(topStripPath, {
        x: MARGIN_X + 1,
        y: y - 1,
        color: C_EMERALD_TINT,
        opacity: 0.48,
      });
      page.drawLine({
        start: { x: MARGIN_X + 1, y: y - headerHInner - 1 },
        end: { x: MARGIN_X + CONTENT_WIDTH - 1, y: y - headerHInner - 1 },
        thickness: 0.6,
        color: C_GLASS_EDGE,
        opacity: 0.12,
      });

      // Header Left: Realtor Name + Contact Info
      page.drawText(safePdfText(log.realtorName), {
        x: MARGIN_X + 16,
        y: y - 15.5,
        size: 10.2,
        font: fontBold,
        color: C_INK,
      });
      page.drawText(safePdfText(`${log.realtorPhone}  -  ${log.realtorEmail}`), {
        x: MARGIN_X + 16,
        y: y - 27,
        size: 7.4,
        font: fontRegular,
        color: C_TEXT_SEC,
      });

      // Header Right: Frosted Date Pill + Inspection Glass Pill
      const inspPillLabel = log.inspection ? "INSPECTION: YES" : "NO INSPECTION";
      const inspPillW = fontBold.widthOfTextAtSize(inspPillLabel, 7) + 16;
      const dateLabel = safePdfText(`${log.dayOfWeek}, ${log.displayDate}`);
      const datePillW = fontBold.widthOfTextAtSize(dateLabel, 7.4) + 16;

      drawGlassPill(
        page,
        inspPillLabel,
        MARGIN_X + CONTENT_WIDTH - 14 - inspPillW,
        y - 10.5,
        fontBold,
        7,
        log.inspection ? C_GOLD_TINT : C_WHITE,
        log.inspection ? 0.92 : 0.72,
        log.inspection ? C_GOLD_DARK : C_TEXT_MUTED,
        log.inspection ? C_GOLD : C_GLASS_EDGE,
        log.inspection ? 0.45 : 0.15
      );

      drawGlassPill(
        page,
        dateLabel,
        MARGIN_X + CONTENT_WIDTH - 14 - inspPillW - 6 - datePillW,
        y - 10.5,
        fontBold,
        7.4,
        C_WHITE,
        0.78,
        C_FOREST,
        C_GLASS_EDGE,
        0.16
      );

      // Card Body: Marketing Locations Pill Chips
      let cursorY = y - headerHInner - 14;
      page.drawText("MARKETING LOCATIONS", {
        x: MARGIN_X + 16,
        y: cursorY,
        size: 6.8,
        font: fontBold,
        color: C_TEXT_MUTED,
      });
      cursorY -= 7;

      for (const row of locRows) {
        let px = MARGIN_X + 16;
        for (const pill of row) {
          drawGlassPill(
            page,
            pill.label,
            px,
            cursorY,
            fontBold,
            pillFontSize,
            C_EMERALD_TINT,
            0.78,
            C_FOREST_DEEP,
            C_EMERALD,
            0.22
          );
          px += pill.width + 5;
        }
        cursorY -= pillRowH;
      }

      // Frosted Recessed Sub-Pill for Inspection (matches LogSummaryCard UI!)
      cursorY -= 4;
      const inspSubPath = roundedRectPath(innerW, inspBoxH, 11);
      page.drawSvgPath(inspSubPath, {
        x: MARGIN_X + 16,
        y: cursorY,
        color: log.inspection ? C_GOLD_TINT : C_FOREST_DEEP,
        opacity: log.inspection ? 0.42 : 0.045,
        borderColor: log.inspection ? C_GOLD : C_GLASS_EDGE,
        borderOpacity: log.inspection ? 0.3 : 0.1,
        borderWidth: 0.6,
      });

      page.drawText("PROPERTY INSPECTION", {
        x: MARGIN_X + 24,
        y: cursorY - 11.5,
        size: 6.6,
        font: fontBold,
        color: log.inspection ? C_GOLD_DARK : C_TEXT_MUTED,
      });

      let inspLineY = cursorY - 23;
      for (const line of inspLines) {
        page.drawText(line, {
          x: MARGIN_X + 24,
          y: inspLineY,
          size: 8.6,
          font: log.inspection ? fontBold : fontRegular,
          color: log.inspection ? C_INK : C_TEXT_SEC,
        });
        inspLineY -= textLineH;
      }

      cursorY -= inspBoxH + 12;

      // Contacts Met
      page.drawText(`CONTACTS MET (${log.contacts.length})`, {
        x: MARGIN_X + 16,
        y: cursorY,
        size: 6.8,
        font: fontBold,
        color: C_TEXT_MUTED,
      });
      cursorY -= 12;

      for (const line of contactLines) {
        page.drawText(line, {
          x: MARGIN_X + 16,
          y: cursorY,
          size: 8.4,
          font: fontRegular,
          color: log.contacts.length > 0 ? C_INK : C_TEXT_MUTED,
        });
        cursorY -= textLineH;
      }

      y -= cardH + 12;
    }
  }

  // === 4. LIQUID GLASS COMPANY FUEL RECORD TABLE ===
  ensureSpace(120);
  y -= 4;
  drawGlassSectionHeading(
    "COMPANY FUEL RECORD TABLE",
    `${data.fuelRecords.length} ${data.fuelRecords.length === 1 ? "DAY" : "DAYS"}`
  );

  const colDateW = 136;
  const colAmountW = 132;
  const colNoteW = CONTENT_WIDTH - colDateW - colAmountW;
  const rowH = 26;

  if (data.fuelRecords.length === 0) {
    drawLiquidGlassCard(page, MARGIN_X, y, CONTENT_WIDTH, 44, 16);
    page.drawText("No company fuel entries recorded for this date range.", {
      x: MARGIN_X + 16,
      y: y - 26,
      size: 9.2,
      font: fontRegular,
      color: C_TEXT_SEC,
    });
    y -= 56;
  } else {
    const drawFuelHeaderBar = () => {
      const hdrPath = roundedRectPath(CONTENT_WIDTH, rowH, 14, 14, 0, 0);
      page.drawSvgPath(hdrPath, {
        x: MARGIN_X,
        y,
        color: C_FOREST_DEEP,
        opacity: 0.94,
      });
      page.drawLine({
        start: { x: MARGIN_X + 14, y: y - 1.2 },
        end: { x: MARGIN_X + CONTENT_WIDTH - 14, y: y - 1.2 },
        thickness: 0.8,
        color: C_WHITE,
        opacity: 0.3,
      });
      page.drawRectangle({
        x: MARGIN_X,
        y: y - rowH,
        width: CONTENT_WIDTH,
        height: 1.8,
        color: C_GOLD_GLOW,
        opacity: 0.85,
      });

      page.drawText("DATE", {
        x: MARGIN_X + 14,
        y: y - 16,
        size: 7.8,
        font: fontBold,
        color: C_WHITE,
      });
      page.drawText("NOTE", {
        x: MARGIN_X + colDateW + 10,
        y: y - 16,
        size: 7.8,
        font: fontBold,
        color: C_WHITE,
      });
      const amtHdr = "AMOUNT (NGN)";
      const amtHdrW = fontBold.widthOfTextAtSize(amtHdr, 7.8);
      page.drawText(amtHdr, {
        x: PAGE_WIDTH - MARGIN_X - 14 - amtHdrW,
        y: y - 16,
        size: 7.8,
        font: fontBold,
        color: C_GOLD_LIGHT,
      });
      y -= rowH;
    };

    drawFuelHeaderBar();

    data.fuelRecords.forEach((row, idx) => {
      if (y - rowH < FOOTER_HEIGHT + 36) {
        page = doc.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
        y = drawContinuationHeader(page);
        drawFuelHeaderBar();
      }

      page.drawRectangle({
        x: MARGIN_X,
        y: y - rowH,
        width: CONTENT_WIDTH,
        height: rowH,
        color: C_WHITE,
        opacity: idx % 2 === 1 ? 0.62 : 0.82,
        borderColor: C_GLASS_EDGE,
        borderOpacity: 0.11,
        borderWidth: 0.5,
      });

      page.drawText(safePdfText(row.displayDate), {
        x: MARGIN_X + 14,
        y: y - 16,
        size: 8.5,
        font: fontBold,
        color: C_INK,
      });

      const noteLines = wrapText(row.note ?? "-", fontRegular, 8.3, colNoteW - 18);
      page.drawText(noteLines[0] ?? "-", {
        x: MARGIN_X + colDateW + 10,
        y: y - 16,
        size: 8.3,
        font: fontRegular,
        color: C_TEXT_SEC,
      });

      const amtText = formatNairaAsciiFromKobo(row.amountKobo);
      const amtW = fontBold.widthOfTextAtSize(amtText, 8.8);
      page.drawText(amtText, {
        x: PAGE_WIDTH - MARGIN_X - 14 - amtW,
        y: y - 16,
        size: 8.8,
        font: fontBold,
        color: C_FOREST_DEEP,
      });

      y -= rowH;
    });

    // Glossy Dark Emerald + Gold Rounded Total Bar
    if (y - 32 < FOOTER_HEIGHT + 12) {
      page = doc.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
      y = drawContinuationHeader(page);
    }
    const totH = 32;
    const totPath = roundedRectPath(CONTENT_WIDTH, totH, 0, 0, 14, 14);
    page.drawSvgPath(totPath, {
      x: MARGIN_X,
      y,
      color: C_FOREST,
      opacity: 0.94,
      borderColor: C_WHITE,
      borderOpacity: 0.3,
      borderWidth: 0.7,
    });
    page.drawText("TOTAL COMPANY FUEL SPEND", {
      x: MARGIN_X + 14,
      y: y - 19.5,
      size: 9,
      font: fontBold,
      color: C_WHITE,
    });
    const totalText = formatNairaAsciiFromKobo(data.summary.fuelTotalKobo);
    const totalW = fontBold.widthOfTextAtSize(totalText, 11);
    page.drawText(totalText, {
      x: PAGE_WIDTH - MARGIN_X - 14 - totalW,
      y: y - 20,
      size: 11,
      font: fontBold,
      color: C_GOLD_LIGHT,
    });
  }

  // === 5. FROSTED GLASS CONFIDENTIAL FOOTER & PAGE PILL ON EVERY PAGE ===
  const pages = doc.getPages();
  const totalPages = pages.length;

  pages.forEach((p, idx) => {
    const footerTop = 34;
    const footerH = 22;
    const footerPath = roundedRectPath(CONTENT_WIDTH, footerH, 11);

    p.drawSvgPath(footerPath, {
      x: MARGIN_X,
      y: footerTop,
      color: C_WHITE,
      opacity: 0.68,
      borderColor: C_GLASS_EDGE,
      borderOpacity: 0.14,
      borderWidth: 0.6,
    });
    p.drawLine({
      start: { x: MARGIN_X + 12, y: footerTop - 1 },
      end: { x: MARGIN_X + CONTENT_WIDTH - 12, y: footerTop - 1 },
      thickness: 0.8,
      color: C_WHITE,
      opacity: 0.9,
    });

    p.drawText(
      "CONFIDENTIAL  -  DA ACE CRIBS INTERNAL REPORT  -  DO NOT DISTRIBUTE",
      {
        x: MARGIN_X + 12,
        y: footerTop - 14,
        size: 7.2,
        font: fontBold,
        color: C_TEXT_SEC,
      }
    );

    const pageLabel = `Page ${idx + 1} of ${totalPages}`;
    const pillW = fontBold.widthOfTextAtSize(pageLabel, 7.4) + 16;
    drawGlassPill(
      p,
      pageLabel,
      MARGIN_X + CONTENT_WIDTH - pillW - 3,
      footerTop - 3.3,
      fontBold,
      7.4,
      C_EMERALD_TINT,
      0.85,
      C_FOREST_DEEP,
      C_EMERALD,
      0.24
    );
  });

  return doc.save();
}
