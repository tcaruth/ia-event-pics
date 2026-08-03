import sharp from 'sharp';
import QRCode from 'qrcode';
import path from 'path';
import fs from 'fs';
import { parseXmlTemplate, type ParsedTemplatePage } from './xml-template-parser.js';

export interface CompositeOptions {
  templateXmlPath?: string;
  capturedPhotos: string[]; // Paths to raw captured JPGs
  overlayPath?: string;
  qrUrl?: string;
  outputPath: string;
  backgroundColor?: string;
}

/**
 * High-performance image compositor powered by Sharp
 */
export async function createCompositePhoto(options: CompositeOptions): Promise<string> {
  const count = options.capturedPhotos.length;
  console.log(`[SharpCompositor] Generating composite for ${count} capture(s)...`);

  let targetPage: ParsedTemplatePage | null = null;

  // 1. Try to load XML template
  if (options.templateXmlPath && fs.existsSync(options.templateXmlPath)) {
    try {
      const parsed = parseXmlTemplate(options.templateXmlPath);
      targetPage = parsed.pages[count] || Object.values(parsed.pages)[0] || null;
    } catch (err) {
      console.warn('[SharpCompositor] Error parsing XML template, falling back to default layout:', err);
    }
  }

  // 2. Default 4x6 Canvas (2400x3600 @ 600 DPI scale)
  const canvasWidth = targetPage ? targetPage.pageWidth * 6 : 2400;
  const canvasHeight = targetPage ? targetPage.pageHeight * 6 : 3600;
  const scale = targetPage ? canvasWidth / targetPage.pageWidth : 6;

  const bgHex = options.backgroundColor || '#FFFFFF';

  // Base background
  let compositePipeline = sharp({
    create: {
      width: canvasWidth,
      height: canvasHeight,
      channels: 4,
      background: bgHex,
    },
  });

  const layers: sharp.OverlayOptions[] = [];

  // 3. Process Captured Photos into Frame Slots
  for (let i = 0; i < count; i++) {
    const photoPath = options.capturedPhotos[i];
    if (!fs.existsSync(photoPath)) continue;

    let frameX = 100 * scale;
    let frameY = (100 + i * 800) * scale;
    let frameWidth = (canvasWidth - 200 * scale);
    let frameHeight = (700 * scale);
    let rotation = 0;

    if (targetPage && targetPage.frames[i]) {
      const f = targetPage.frames[i];
      frameX = Math.round(f.x * scale);
      frameY = Math.round(f.y * scale);
      frameWidth = Math.round(f.width * scale);
      frameHeight = Math.round(f.height * scale);
      rotation = f.rotation;
    }

    let processedPhoto = sharp(photoPath).resize(frameWidth, frameHeight, { fit: 'cover' });

    if (rotation !== 0) {
      processedPhoto = processedPhoto.rotate(rotation);
    }

    const photoBuffer = await processedPhoto.toBuffer();
    layers.push({
      input: photoBuffer,
      left: Math.max(0, frameX),
      top: Math.max(0, frameY),
    });
  }

  // 4. Process Overlay Image (if exists)
  if (options.overlayPath && fs.existsSync(options.overlayPath)) {
    const overlayBuffer = await sharp(options.overlayPath)
      .resize(canvasWidth, canvasHeight, { fit: 'contain' })
      .toBuffer();

    layers.push({
      input: overlayBuffer,
      left: 0,
      top: 0,
    });
  }

  // 5. Generate and Layer QR Code (bottom right)
  if (options.qrUrl) {
    const qrBuffer = await QRCode.toBuffer(options.qrUrl, {
      width: Math.round(300 * (scale / 6)),
      margin: 1,
      color: { dark: '#000000', light: '#FFFFFF' },
    });

    layers.push({
      input: qrBuffer,
      left: canvasWidth - Math.round(350 * (scale / 6)),
      top: canvasHeight - Math.round(350 * (scale / 6)),
    });
  }

  // Ensure target directory exists
  const dir = path.dirname(options.outputPath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }

  // Render final composite image
  await compositePipeline.composite(layers).jpeg({ quality: 95 }).toFile(options.outputPath);

  console.log(`[SharpCompositor] Composite created successfully: ${options.outputPath}`);
  return options.outputPath;
}
