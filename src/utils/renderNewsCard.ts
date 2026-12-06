import {
  PRESET_BACKGROUNDS,
  THEME_PRESETS,
  type CardDesignState,
  type PresetBackground,
  type ThemePreset,
} from "../types";

export const CARD_CANVAS_WIDTH = 1080;
export const CARD_CANVAS_HEIGHT = 1350;

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const paragraphs = text.replace(/\r/g, "").split("\n");
  const lines: string[] = [];

  for (const para of paragraphs) {
    const words = para.trim().split(/\s+/).filter(Boolean);
    if (words.length === 0) continue;

    let currentLine = words[0];
    for (let i = 1; i < words.length; i++) {
      const testLine = `${currentLine} ${words[i]}`;
      if (ctx.measureText(testLine).width <= maxWidth) {
        currentLine = testLine;
      } else {
        lines.push(currentLine);
        currentLine = words[i];
        if (lines.length >= maxLines) break;
      }
    }
    if (lines.length < maxLines) {
      lines.push(currentLine);
    }
    if (lines.length >= maxLines) break;
  }

  return lines.slice(0, maxLines);
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number
) {
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + width - radius, y);
  ctx.quadraticCurveTo(x + width, y, x + width, y + radius);
  ctx.lineTo(x + width, y + height - radius);
  ctx.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
  ctx.lineTo(x + radius, y + height);
  ctx.quadraticCurveTo(x, y + height, x, y + height - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function drawCoverImageRegion(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  dx: number,
  dy: number,
  dw: number,
  dh: number,
  verticalFocus = 0.5
) {
  const imgRatio = img.naturalWidth / img.naturalHeight;
  const targetRatio = dw / dh;
  let sx = 0;
  let sy = 0;
  let sw = img.naturalWidth;
  let sh = img.naturalHeight;

  if (imgRatio > targetRatio) {
    sw = img.naturalHeight * targetRatio;
    sx = (img.naturalWidth - sw) / 2;
  } else {
    sh = img.naturalWidth / targetRatio;
    sy = Math.max(0, (img.naturalHeight - sh) * verticalFocus);
  }
  ctx.drawImage(img, sx, sy, sw, sh, dx, dy, dw, dh);
}

function drawFallbackGridBackground(
  ctx: CanvasRenderingContext2D,
  activePresetBg: PresetBackground,
  w: number,
  h: number
) {
  const fallbackGrad = ctx.createLinearGradient(0, 0, w, h);
  fallbackGrad.addColorStop(0, activePresetBg.fallbackGradient[0]);
  fallbackGrad.addColorStop(0.55, activePresetBg.fallbackGradient[1]);
  fallbackGrad.addColorStop(1, activePresetBg.fallbackGradient[2]);
  ctx.fillStyle = fallbackGrad;
  ctx.fillRect(0, 0, w, h);

  ctx.strokeStyle = "rgba(255, 255, 255, 0.04)";
  ctx.lineWidth = 2;
  for (let gx = 90; gx < w; gx += 90) {
    ctx.beginPath();
    ctx.moveTo(gx, 0);
    ctx.lineTo(gx, h);
    ctx.stroke();
  }
  for (let gy = 90; gy < h; gy += 90) {
    ctx.beginPath();
    ctx.moveTo(0, gy);
    ctx.lineTo(w, gy);
    ctx.stroke();
  }
}

export interface RenderCardOptions {
  cardDesign: CardDesignState;
  pageName: string;
  showWatermark: boolean;
  loadedImage?: HTMLImageElement | null;
}

export function drawNewsCardOnCanvas(
  canvas: HTMLCanvasElement,
  { cardDesign, pageName, showWatermark, loadedImage }: RenderCardOptions
) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const activeTheme: ThemePreset =
    THEME_PRESETS.find((t) => t.id === cardDesign.themeId) ?? THEME_PRESETS[0];
  const activePresetBg: PresetBackground =
    PRESET_BACKGROUNDS.find((bg) => bg.id === cardDesign.presetBgId) ?? PRESET_BACKGROUNDS[0];

  const cleanPageName = pageName.trim() || "Bihar Samvad";
  const cleanHandle = cardDesign.socialHandle.trim() || "@biharsamvad";
  const cleanHeadline =
    cardDesign.headline.trim() || "बिहार के 14 जिलों में भारी बारिश का अलर्ट, प्रशासन सतर्क";
  const cleanSubheadline = cardDesign.subheadline.trim();
  const cleanDateline = cardDesign.dateline.trim();
  const isSplitLayout = cardDesign.cardLayout === "split";
  const hasLoadedImage = Boolean(
    loadedImage && loadedImage.complete && loadedImage.naturalWidth > 0
  );

  ctx.clearRect(0, 0, CARD_CANVAS_WIDTH, CARD_CANVAS_HEIGHT);

  const scrimFactor = Math.max(0.55, Math.min(1, cardDesign.scrimStrength / 100));

  if (isSplitLayout) {
    // Broadcast Photo Frame: sharp story photo in upper 54%, clean dark newsroom typography below
    ctx.fillStyle = "#090C12";
    ctx.fillRect(0, 0, CARD_CANVAS_WIDTH, CARD_CANVAS_HEIGHT);

    const photoH = 720;
    if (hasLoadedImage && loadedImage) {
      drawCoverImageRegion(ctx, loadedImage, 0, 0, CARD_CANVAS_WIDTH, photoH, 0.32);
    } else {
      drawFallbackGridBackground(ctx, activePresetBg, CARD_CANVAS_WIDTH, photoH);
    }

    // Top scrim for badge + brand stamp legibility without darkening the center subject
    const topScrim = ctx.createLinearGradient(0, 0, 0, 220);
    topScrim.addColorStop(0, "rgba(6, 9, 14, 0.72)");
    topScrim.addColorStop(1, "rgba(6, 9, 14, 0)");
    ctx.fillStyle = topScrim;
    ctx.fillRect(0, 0, CARD_CANVAS_WIDTH, 220);

    // Smooth blend from photo bottom into lower headline panel
    const photoFade = ctx.createLinearGradient(0, photoH - 180, 0, photoH + 6);
    photoFade.addColorStop(0, "rgba(9, 12, 18, 0)");
    photoFade.addColorStop(0.65, "rgba(9, 12, 18, 0.78)");
    photoFade.addColorStop(1, "#090C12");
    ctx.fillStyle = photoFade;
    ctx.fillRect(0, photoH - 180, CARD_CANVAS_WIDTH, 186);

    // Crisp broadcast accent divider below the photo frame
    ctx.fillStyle = activeTheme.primary;
    ctx.fillRect(0, photoH - 4, CARD_CANVAS_WIDTH, 6);

    // Subtle lower-left editorial theme glow in typography panel
    const panelGlow = ctx.createRadialGradient(
      140,
      CARD_CANVAS_HEIGHT - 240,
      20,
      140,
      CARD_CANVAS_HEIGHT - 240,
      540
    );
    panelGlow.addColorStop(0, activeTheme.glow);
    panelGlow.addColorStop(1, "rgba(9, 12, 18, 0)");
    ctx.fillStyle = panelGlow;
    ctx.fillRect(0, photoH, CARD_CANVAS_WIDTH, CARD_CANVAS_HEIGHT - photoH);
  } else {
    // Classic Full-Bleed Overlay Layout
    if (hasLoadedImage && loadedImage) {
      drawCoverImageRegion(ctx, loadedImage, 0, 0, CARD_CANVAS_WIDTH, CARD_CANVAS_HEIGHT, 0.45);
    } else {
      drawFallbackGridBackground(ctx, activePresetBg, CARD_CANVAS_WIDTH, CARD_CANVAS_HEIGHT);
    }

    const topScrim = ctx.createLinearGradient(0, 0, 0, 340);
    topScrim.addColorStop(0, `rgba(6, 9, 14, ${0.72 * scrimFactor})`);
    topScrim.addColorStop(1, "rgba(6, 9, 14, 0)");
    ctx.fillStyle = topScrim;
    ctx.fillRect(0, 0, CARD_CANVAS_WIDTH, 340);

    const bottomScrim = ctx.createLinearGradient(
      0,
      CARD_CANVAS_HEIGHT * 0.32,
      0,
      CARD_CANVAS_HEIGHT
    );
    bottomScrim.addColorStop(0, "rgba(6, 9, 14, 0)");
    bottomScrim.addColorStop(0.32, `rgba(7, 10, 16, ${0.62 * scrimFactor})`);
    bottomScrim.addColorStop(0.62, `rgba(7, 10, 16, ${0.9 * scrimFactor})`);
    bottomScrim.addColorStop(1, "rgba(5, 7, 12, 0.98)");
    ctx.fillStyle = bottomScrim;
    ctx.fillRect(0, CARD_CANVAS_HEIGHT * 0.32, CARD_CANVAS_WIDTH, CARD_CANVAS_HEIGHT * 0.68);

    const themeGlow = ctx.createRadialGradient(
      140,
      CARD_CANVAS_HEIGHT - 280,
      20,
      140,
      CARD_CANVAS_HEIGHT - 280,
      540
    );
    themeGlow.addColorStop(0, activeTheme.glow);
    themeGlow.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = themeGlow;
    ctx.fillRect(0, CARD_CANVAS_HEIGHT * 0.45, CARD_CANVAS_WIDTH, CARD_CANVAS_HEIGHT * 0.55);
  }

  // Top Broadcast Accent Bar & Subtle Inner Broadcast Frame
  ctx.fillStyle = activeTheme.primary;
  ctx.fillRect(0, 0, CARD_CANVAS_WIDTH, 14);

  ctx.strokeStyle = "rgba(255, 255, 255, 0.14)";
  ctx.lineWidth = 2;
  ctx.strokeRect(32, 34, CARD_CANVAS_WIDTH - 64, CARD_CANVAS_HEIGHT - 68);

  // Top-Left Category Badge
  const padX = 64;
  const badgeTop = 64;
  ctx.font = '800 34px "Noto Sans Devanagari", "Plus Jakarta Sans", sans-serif';
  const badgeTextWidth = ctx.measureText(cardDesign.badge).width;
  const badgeW = Math.max(220, badgeTextWidth + 68);
  const badgeH = 66;

  ctx.save();
  ctx.shadowColor = "rgba(0, 0, 0, 0.55)";
  ctx.shadowBlur = 18;
  ctx.shadowOffsetY = 6;
  drawRoundedRect(ctx, padX, badgeTop, badgeW, badgeH, 10);
  ctx.fillStyle = activeTheme.badgeBg;
  ctx.fill();
  ctx.restore();

  ctx.fillStyle = activeTheme.accentLine;
  drawRoundedRect(ctx, padX, badgeTop, 10, badgeH, 4);
  ctx.fill();

  ctx.fillStyle = activeTheme.badgeText;
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  ctx.fillText(cardDesign.badge, padX + 32, badgeTop + badgeH / 2 + 2);

  // Top-Right Brand Watermark Stamp
  if (showWatermark) {
    ctx.font = '800 28px "Plus Jakarta Sans", "Noto Sans Devanagari", sans-serif';
    const brandWidth = ctx.measureText(cleanPageName).width;
    const boxW = Math.min(400, brandWidth + 92);
    const boxH = 64;
    const boxX = CARD_CANVAS_WIDTH - padX - boxW;
    const boxY = badgeTop;

    ctx.save();
    drawRoundedRect(ctx, boxX, boxY, boxW, boxH, 10);
    ctx.fillStyle = "rgba(9, 12, 18, 0.82)";
    ctx.fill();
    ctx.strokeStyle = "rgba(255, 255, 255, 0.22)";
    ctx.lineWidth = 2;
    ctx.stroke();

    drawRoundedRect(ctx, boxX + 12, boxY + 12, 40, 40, 6);
    ctx.fillStyle = activeTheme.primary;
    ctx.fill();

    ctx.fillStyle = "#FFFFFF";
    ctx.font = '800 20px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(cleanPageName.slice(0, 2).toUpperCase(), boxX + 32, boxY + 33);

    ctx.fillStyle = "#F8FAFC";
    ctx.font = '700 26px "Plus Jakarta Sans", "Noto Sans Devanagari", sans-serif';
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText(cleanPageName, boxX + 66, boxY + 33, boxW - 82);
    ctx.restore();
  }

  // Footer Bar Geometry
  const footerH = 114;
  const footerY = CARD_CANVAS_HEIGHT - footerH;

  ctx.fillStyle = "rgba(8, 11, 17, 0.98)";
  ctx.fillRect(0, footerY, CARD_CANVAS_WIDTH, footerH);

  ctx.fillStyle = activeTheme.primary;
  ctx.fillRect(0, footerY, CARD_CANVAS_WIDTH, 5);

  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  if (showWatermark) {
    ctx.fillStyle = "#FFFFFF";
    ctx.font = '800 32px "Plus Jakarta Sans", "Noto Sans Devanagari", sans-serif';
    ctx.fillText(cleanPageName, padX, footerY + 44, 520);

    ctx.fillStyle = "#94A3B8";
    ctx.font = '600 23px "JetBrains Mono", "Plus Jakarta Sans", monospace';
    ctx.fillText(cleanHandle, padX, footerY + 82, 520);
  } else {
    ctx.fillStyle = "#CBD5E1";
    ctx.font = '600 26px "JetBrains Mono", "Plus Jakarta Sans", monospace';
    ctx.fillText(cleanHandle, padX, footerY + 60, 520);
  }

  ctx.textAlign = "right";
  if (cleanDateline) {
    ctx.fillStyle = activeTheme.accentLine;
    ctx.font = '700 24px "Plus Jakarta Sans", "Noto Sans Devanagari", sans-serif';
    ctx.fillText(cleanDateline, CARD_CANVAS_WIDTH - padX, footerY + 44, 380);
  }
  ctx.fillStyle = "#94A3B8";
  ctx.font = '700 21px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(
    "FOLLOW FOR DAILY UPDATES",
    CARD_CANVAS_WIDTH - padX,
    cleanDateline ? footerY + 82 : footerY + 60
  );

  // Sub-headline Strip & Bold Devanagari Headline
  const contentMaxWidth = CARD_CANVAS_WIDTH - padX * 2;
  let cursorBottom = footerY - (isSplitLayout ? 32 : 46);

  if (cleanSubheadline) {
    ctx.font = '700 31px "Noto Sans Devanagari", "Plus Jakarta Sans", sans-serif';
    const subLines = wrapCanvasText(ctx, cleanSubheadline, contentMaxWidth - 52, 2);
    const subLineHeight = 42;
    const stripH = subLines.length * subLineHeight + 32;
    const stripY = cursorBottom - stripH;

    ctx.save();
    drawRoundedRect(ctx, padX, stripY, contentMaxWidth, stripH, 12);
    ctx.fillStyle = activeTheme.stripBg;
    ctx.fill();
    ctx.strokeStyle = "rgba(255, 255, 255, 0.16)";
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = "#FFFFFF";
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    subLines.forEach((line, index) => {
      ctx.fillText(line, padX + 26, stripY + 17 + index * subLineHeight);
    });
    ctx.restore();

    cursorBottom = stripY - (isSplitLayout ? 24 : 34);
  }

  // Compute safe headline font size so split layout never collides with photo frame (y: 720)
  let fontSize = isSplitLayout ? Math.min(cardDesign.headlineSize, 62) : cardDesign.headlineSize;
  const minHeadlineTop = isSplitLayout ? 758 : 260;
  let lineHeight = Math.round(fontSize * 1.24);
  ctx.font = `900 ${fontSize}px "Noto Sans Devanagari", "Plus Jakarta Sans", sans-serif`;
  let headlineLines = wrapCanvasText(ctx, cleanHeadline, contentMaxWidth, 4);

  while (
    cursorBottom - headlineLines.length * lineHeight < minHeadlineTop &&
    fontSize > 44
  ) {
    fontSize -= 4;
    lineHeight = Math.round(fontSize * 1.22);
    ctx.font = `900 ${fontSize}px "Noto Sans Devanagari", "Plus Jakarta Sans", sans-serif`;
    headlineLines = wrapCanvasText(ctx, cleanHeadline, contentMaxWidth, 4);
  }

  const headlineBlockHeight = headlineLines.length * lineHeight;
  const headlineStartY = cursorBottom - headlineBlockHeight;

  const ruleY = headlineStartY - 24;
  ctx.fillStyle = activeTheme.accentLine;
  drawRoundedRect(ctx, padX, ruleY, 124, 9, 4);
  ctx.fill();
  ctx.fillStyle = activeTheme.primary;
  drawRoundedRect(ctx, padX + 136, ruleY, 52, 9, 4);
  ctx.fill();

  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  const goldLineCount = headlineLines.length >= 3 ? 2 : 1;

  headlineLines.forEach((line, index) => {
    const yPos = headlineStartY + index * lineHeight;
    const isGoldLine = cardDesign.highlightColor === "gold" && index < goldLineCount;

    ctx.save();
    ctx.shadowColor = "rgba(0, 0, 0, 0.92)";
    ctx.shadowBlur = 22;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 6;
    ctx.fillStyle = isGoldLine ? "#FACC15" : "#FFFFFF";
    ctx.fillText(line, padX, yPos);

    ctx.shadowBlur = 4;
    ctx.shadowOffsetY = 2;
    ctx.fillText(line, padX, yPos);
    ctx.restore();
  });
}

function loadImageElement(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

export function resolveCardImageSrc(cardDesign: CardDesignState): string {
  const presetBg =
    PRESET_BACKGROUNDS.find((bg) => bg.id === cardDesign.presetBgId) ??
    PRESET_BACKGROUNDS[0];

  if (cardDesign.backgroundType === "upload" && cardDesign.uploadedImageUrl) {
    return cardDesign.uploadedImageUrl;
  }
  if (cardDesign.backgroundType === "news" && cardDesign.newsImageUrl) {
    return cardDesign.newsImageUrl;
  }
  return presetBg.imageUrl;
}

export async function renderNewsCardToDataUrl(
  options: Omit<RenderCardOptions, "loadedImage"> & {
    mimeType?: "image/png" | "image/jpeg";
    quality?: number;
  }
): Promise<string> {
  if (document.fonts && document.fonts.ready) {
    await document.fonts.ready;
  }

  const presetBg =
    PRESET_BACKGROUNDS.find((bg) => bg.id === options.cardDesign.presetBgId) ??
    PRESET_BACKGROUNDS[0];
  const imgSrc = resolveCardImageSrc(options.cardDesign);

  let loadedImage = imgSrc ? await loadImageElement(imgSrc) : null;
  // Fallback cleanly to preset studio/thematic backdrop if live news image fails to load
  if (!loadedImage && imgSrc !== presetBg.imageUrl) {
    loadedImage = await loadImageElement(presetBg.imageUrl);
  }

  const offscreen = document.createElement("canvas");
  offscreen.width = CARD_CANVAS_WIDTH;
  offscreen.height = CARD_CANVAS_HEIGHT;
  drawNewsCardOnCanvas(offscreen, { ...options, loadedImage });
  const mimeType = options.mimeType ?? "image/png";
  const quality = options.quality ?? 0.92;
  return offscreen.toDataURL(mimeType, quality);
}
