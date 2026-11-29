import sharp from 'sharp';
import QRCode from 'qrcode';
import path from 'path';
import fs from 'fs';
import {
  parseTemplateFile,
  selectTemplatePage,
  type ParsedTemplatePage,
  type TemplateLayer,
} from './template-parser.js';

export interface CompositeOptions {
  /** Path to either an XML (.xml) or editable JSON draft (.draft.json) template */
  templatePath?: string;
  /** Legacy alias for templatePath (supports both .xml and .json) */
  templateXmlPath?: string;
  capturedPhotos: string[]; // Paths to raw captured JPGs
  overlayPath?: string;
  qrUrl?: string;
  outputPath: string;
  backgroundColor?: string;
  orientation?: 'portrait' | 'landscape';
}

function escapeXmlText(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Render a JSON `shape` layer to a transparent PNG buffer via SVG.
 */
async function renderShapeToBuffer(layer: TemplateLayer, w: number, h: number, scale: number): Promise<Buffer> {
  const kind = layer.shapeKind || 'rect';
  const fill = layer.fillColor && layer.fillColor !== 'transparent' ? layer.fillColor : 'none';
  const stroke = layer.strokeColor && layer.strokeWidth ? layer.strokeColor : 'none';
  const strokeW = Math.round((layer.strokeWidth || 0) * scale);
  const opacity = layer.opacity != null ? Math.max(0, Math.min(1, layer.opacity)) : 1;

  let body = '';
  if (kind === 'line') {
    const lineColor = fill !== 'none' ? fill : stroke !== 'none' ? stroke : '#ffffff';
    body = `<line x1="0" y1="${h / 2}" x2="${w}" y2="${h / 2}" stroke="${lineColor}" stroke-width="${Math.max(1, h)}" stroke-linecap="round" />`;
  } else if (kind === 'ellipse') {
    const rx = Math.max(1, (w - strokeW) / 2);
    const ry = Math.max(1, (h - strokeW) / 2);
    body = `<ellipse cx="${w / 2}" cy="${h / 2}" rx="${rx}" ry="${ry}" fill="${fill}" stroke="${stroke}" stroke-width="${strokeW}" />`;
  } else {
    const r = Math.min(Math.round((layer.borderRadius || 0) * scale), w / 2, h / 2);
    const inset = strokeW / 2;
    body = `<rect x="${inset}" y="${inset}" width="${Math.max(1, w - strokeW)}" height="${Math.max(1, h - strokeW)}" rx="${r}" ry="${r}" fill="${fill}" stroke="${stroke}" stroke-width="${strokeW}" />`;
  }

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><g opacity="${opacity}">${body}</g></svg>`;
  return sharp(Buffer.from(svg)).png().toBuffer();
}

/**
 * Render a JSON `label` (static text) layer to a transparent PNG buffer via SVG.
 */
async function renderLabelToBuffer(layer: TemplateLayer, w: number, h: number, scale: number): Promise<Buffer> {
  const rawText = layer.text ?? '';
  const fontSize = Math.max(8, Math.round((layer.fontSize || 24) * scale));
  const fontFamily = escapeXmlText(layer.fontFamily || 'sans-serif');
  const fontWeight = escapeXmlText(layer.fontWeight || '400');
  const fontStyle = layer.fontStyle === 'italic' ? 'italic' : 'normal';
  const fill = escapeXmlText(layer.textColor || '#111827');
  const align = layer.textAlign || 'center';
  const lineHeight = fontSize * (layer.lineHeight || 1.2);
  const letterSpacing = (layer.letterSpacing || 0) * scale;
  const opacity = layer.opacity != null ? Math.max(0, Math.min(1, layer.opacity)) : 1;

  const lines = rawText.split('\n');
  const totalH = lines.length * lineHeight;
  const startY = (h - totalH) / 2 + fontSize * 0.8;
  const anchor = align === 'left' ? 'start' : align === 'right' ? 'end' : 'middle';
  const xPos = align === 'left' ? 0 : align === 'right' ? w : w / 2;

  const tspans = lines
    .map((line, i) => {
      const y = Math.round(startY + i * lineHeight);
      return `<text x="${xPos}" y="${y}" text-anchor="${anchor}" font-family="${fontFamily}" font-size="${fontSize}" font-weight="${fontWeight}" font-style="${fontStyle}" fill="${fill}" letter-spacing="${letterSpacing}">${escapeXmlText(line)}</text>`;
    })
    .join('');

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><g opacity="${opacity}">${tspans}</g></svg>`;
  return sharp(Buffer.from(svg)).png().toBuffer();
}

/**
 * Safely clip an overlay buffer to the canvas bounds so negative/overhanging coordinates
 * (e.g. rotated photos bleeding past the print edge) never throw in sharp.composite().
 */
async function clipOverlayToCanvas(
  buffer: Buffer,
  centerX: number,
  centerY: number,
  canvasWidth: number,
  canvasHeight: number
): Promise<sharp.OverlayOptions | null> {
  const meta = await sharp(buffer).metadata();
  const imgW = meta.width || 0;
  const imgH = meta.height || 0;
  if (imgW <= 0 || imgH <= 0) return null;

  const rawLeft = Math.round(centerX - imgW / 2);
  const rawTop = Math.round(centerY - imgH / 2);

  // Compute intersection with [0, canvasWidth) x [0, canvasHeight)
  const dstLeft = Math.max(0, rawLeft);
  const dstTop = Math.max(0, rawTop);
  const dstRight = Math.min(canvasWidth, rawLeft + imgW);
  const dstBottom = Math.min(canvasHeight, rawTop + imgH);

  const visibleW = dstRight - dstLeft;
  const visibleH = dstBottom - dstTop;
  if (visibleW <= 0 || visibleH <= 0) return null;

  const needsCrop = dstLeft !== rawLeft || dstTop !== rawTop || visibleW !== imgW || visibleH !== imgH;
  const finalBuffer = needsCrop
    ? await sharp(buffer)
        .extract({
          left: dstLeft - rawLeft,
          top: dstTop - rawTop,
          width: visibleW,
          height: visibleH,
        })
        .toBuffer()
    : buffer;

  return {
    input: finalBuffer,
    left: dstLeft,
    top: dstTop,
  };
}

/**
 * High-performance image compositor powered by Sharp.
 * Supports both draw.io XML templates (including embedded PNGs & rotations)
 * and Template Builder JSON drafts (.draft.json with shapes, static text & flips).
 */
export async function createCompositePhoto(options: CompositeOptions): Promise<string> {
  const count = options.capturedPhotos.length;
  const resolvedTemplatePath = options.templatePath || options.templateXmlPath;
  console.log(`[SharpCompositor] Generating composite for ${count} capture(s)...`);

  let targetPage: ParsedTemplatePage | null = null;

  // 1. Load XML or JSON template if provided
  if (resolvedTemplatePath && fs.existsSync(resolvedTemplatePath)) {
    try {
      const parsed = parseTemplateFile(resolvedTemplatePath);
      targetPage = selectTemplatePage(parsed, count, options.orientation);
    } catch (err) {
      console.warn('[SharpCompositor] Error parsing template, falling back to default layout:', err);
    }
  }

  // 2. Determine Canvas Dimensions (100 units/inch * dpi/100; default 600 DPI => 6px/unit)
  const scale = targetPage ? Math.max(1, Math.round((targetPage.dpi || 600) / 100)) : 6;
  const canvasWidth = targetPage ? Math.round(targetPage.pageWidth * scale) : 2400;
  const canvasHeight = targetPage ? Math.round(targetPage.pageHeight * scale) : 3600;
  const bgHex = options.backgroundColor || '#FFFFFF';

  const compositePipeline = sharp({
    create: {
      width: canvasWidth,
      height: canvasHeight,
      channels: 4,
      background: bgHex,
    },
  });

  const overlays: sharp.OverlayOptions[] = [];

  if (targetPage && targetPage.layers.length > 0) {
    // 3a. Render all layers in exact bottom-to-top z-order (backgrounds -> photos -> overlays)
    for (const layer of targetPage.layers) {
      if (layer.visible === false || layer.type === 'text') continue;

      const w = Math.max(1, Math.round(layer.width * scale));
      const h = Math.max(1, Math.round(layer.height * scale));
      const centerX = (layer.x + layer.width / 2) * scale;
      const centerY = (layer.y + layer.height / 2) * scale;

      let layerPipeline: sharp.Sharp | null = null;

      if (layer.type === 'photo') {
        const slotIdx = Math.max(0, (parseInt(layer.value, 10) || 1) - 1);
        const photoPath = options.capturedPhotos[slotIdx] || options.capturedPhotos[slotIdx % Math.max(1, count)];
        if (!photoPath || !fs.existsSync(photoPath)) continue;
        layerPipeline = sharp(photoPath).resize(w, h, { fit: 'cover' });
      } else if (layer.type === 'image' && layer.imageBuffer) {
        layerPipeline = sharp(layer.imageBuffer).resize(w, h, { fit: 'fill' });
      } else if (layer.type === 'shape') {
        const shapeBuf = await renderShapeToBuffer(layer, w, h, scale);
        layerPipeline = sharp(shapeBuf);
      } else if (layer.type === 'label') {
        const labelBuf = await renderLabelToBuffer(layer, w, h, scale);
        layerPipeline = sharp(labelBuf);
      }

      if (!layerPipeline) continue;

      if (layer.flipH) layerPipeline = layerPipeline.flop();
      if (layer.flipV) layerPipeline = layerPipeline.flip();
      if (layer.rotation) {
        layerPipeline = layerPipeline.rotate(layer.rotation, {
          background: { r: 0, g: 0, b: 0, alpha: 0 },
        });
      }

      const buf = await layerPipeline.png().toBuffer();
      const clipped = await clipOverlayToCanvas(buf, centerX, centerY, canvasWidth, canvasHeight);
      if (clipped) overlays.push(clipped);
    }
  } else {
    // 3b. Fallback default stacking when no template is provided
    for (let i = 0; i < count; i++) {
      const photoPath = options.capturedPhotos[i];
      if (!photoPath || !fs.existsSync(photoPath)) continue;

      const frameW = canvasWidth - 200 * scale;
      const frameH = 700 * scale;
      const centerX = canvasWidth / 2;
      const centerY = (100 + i * 800) * scale + frameH / 2;

      const buf = await sharp(photoPath).resize(frameW, frameH, { fit: 'cover' }).png().toBuffer();
      const clipped = await clipOverlayToCanvas(buf, centerX, centerY, canvasWidth, canvasHeight);
      if (clipped) overlays.push(clipped);
    }
  }

  // 4. Optional standalone Overlay Image (if provided separately)
  if (options.overlayPath && fs.existsSync(options.overlayPath)) {
    const overlayBuffer = await sharp(options.overlayPath)
      .resize(canvasWidth, canvasHeight, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
      .toBuffer();

    overlays.push({
      input: overlayBuffer,
      left: 0,
      top: 0,
    });
  }

  // 5. Generate and Layer QR Code (bottom right)
  if (options.qrUrl) {
    const qrSize = Math.round(300 * (scale / 6));
    const qrBuffer = await QRCode.toBuffer(options.qrUrl, {
      width: qrSize,
      margin: 1,
      color: { dark: '#000000', light: '#FFFFFF' },
    });

    overlays.push({
      input: qrBuffer,
      left: Math.max(0, canvasWidth - qrSize - Math.round(50 * (scale / 6))),
      top: Math.max(0, canvasHeight - qrSize - Math.round(50 * (scale / 6))),
    });
  }

  // Ensure target directory exists
  const dir = path.dirname(options.outputPath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }

  await compositePipeline.composite(overlays).jpeg({ quality: 95 }).toFile(options.outputPath);

  console.log(`[SharpCompositor] Composite created successfully: ${options.outputPath}`);
  return options.outputPath;
}
