import fs from 'fs';

export type LayerType = 'photo' | 'image' | 'text' | 'shape' | 'label';

export interface TemplateFrame {
  id: number;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
}

export interface TemplateText {
  id: string; // 'footer_text1' | 'footer_text2'
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
}

export interface TemplateLayer {
  id: string;
  type: LayerType;
  value: string;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  visible?: boolean;
  flipH?: boolean;
  flipV?: boolean;
  // Image layer
  imageBuffer?: Buffer;
  // Shape layer (from .draft.json)
  shapeKind?: 'rect' | 'ellipse' | 'line';
  fillColor?: string;
  strokeColor?: string;
  strokeWidth?: number;
  borderRadius?: number;
  opacity?: number;
  // Static text layer (from .draft.json)
  text?: string;
  fontFamily?: string;
  fontSize?: number;
  fontWeight?: string;
  fontStyle?: 'normal' | 'italic';
  textColor?: string;
  textAlign?: 'left' | 'center' | 'right';
  lineHeight?: number;
  letterSpacing?: number;
}

export interface ParsedTemplatePage {
  name: string;
  pageWidth: number;
  pageHeight: number;
  dpi: number;
  orientation: 'portrait' | 'landscape';
  active: boolean;
  frames: TemplateFrame[];
  texts: TemplateText[];
  layers: TemplateLayer[];
}

export interface ParsedTemplate {
  format: 'xml' | 'json';
  pages: Record<number, ParsedTemplatePage>; // key is capture count (1, 2, 3, 4), preferring active pages
  allPages: ParsedTemplatePage[];
}

function decodeXmlEntities(str: string): string {
  return str
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

function getAttr(tag: string, attr: string): string | null {
  const match = new RegExp(`\\b${attr}="([^"]*)"`).exec(tag);
  return match ? decodeXmlEntities(match[1]) : null;
}

function parseMxStyle(styleStr: string): Record<string, string> {
  const result: Record<string, string> = {};
  if (!styleStr) return result;
  for (const part of styleStr.split(';')) {
    if (!part) continue;
    const eqIdx = part.indexOf('=');
    if (eqIdx === -1) {
      result[part] = '1';
    } else {
      result[part.slice(0, eqIdx)] = part.slice(eqIdx + 1);
    }
  }
  return result;
}

/**
 * Decode either draw.io style `data:image/png,<b64>` or standard `data:image/png;base64,<b64>` into a Buffer.
 */
function decodeDataUrlToBuffer(raw?: string): Buffer | undefined {
  if (!raw) return undefined;
  const commaIdx = raw.indexOf(',');
  if (commaIdx === -1) return undefined;
  const b64 = raw.slice(commaIdx + 1).trim();
  if (!b64) return undefined;
  return Buffer.from(b64, 'base64');
}

function buildPagesMap(allPages: ParsedTemplatePage[]): Record<number, ParsedTemplatePage> {
  const pages: Record<number, ParsedTemplatePage> = {};
  // First pass: populate all pages by frame count
  for (let i = 0; i < allPages.length; i++) {
    const p = allPages[i];
    const key = p.frames.length || (i % 4) + 1;
    if (!pages[key]) {
      pages[key] = p;
    }
  }
  // Second pass: active (customized) pages take priority over boilerplate pages
  for (let i = 0; i < allPages.length; i++) {
    const p = allPages[i];
    if (!p.active) continue;
    const key = p.frames.length || (i % 4) + 1;
    pages[key] = p;
  }
  return pages;
}

/**
 * Parses draw.io / diagrams.net XML layout templates used by pibooth,
 * including embedded base64 PNG layers, z-order, and style rotations.
 */
export function parseXmlTemplate(xmlFilePath: string): ParsedTemplate {
  const content = fs.readFileSync(xmlFilePath, 'utf-8');
  return parseXmlTemplateString(content);
}

export function parseXmlTemplateString(content: string): ParsedTemplate {
  const allPages: ParsedTemplatePage[] = [];
  const diagramRegex = /<diagram\b([^>]*)>([\s\S]*?)<\/diagram>/g;
  let diagramMatch;
  let pageIndex = 1;

  while ((diagramMatch = diagramRegex.exec(content)) !== null) {
    const diagramAttrs = diagramMatch[1];
    const pageContent = diagramMatch[2];
    const pageName = getAttr(diagramAttrs, 'name') || `Page-${pageIndex}`;

    const modelMatch = /<mxGraphModel\b([^>]*)>/.exec(pageContent);
    const modelAttrs = modelMatch ? modelMatch[1] : '';
    const pageWidth = Number(getAttr(modelAttrs, 'pageWidth')) || 400;
    const pageHeight = Number(getAttr(modelAttrs, 'pageHeight')) || 600;

    const objMatch = /<object\b([^>]*)>/.exec(pageContent);
    const dpi = Number(objMatch ? getAttr(objMatch[1], 'dpi') : null) || 600;

    const frames: TemplateFrame[] = [];
    const texts: TemplateText[] = [];
    const layers: TemplateLayer[] = [];

    const cellRegex = /<mxCell\b([^>]*?)(?:\/>|>([\s\S]*?)<\/mxCell>)/g;
    let cellMatch;
    let cellCounter = 0;

    while ((cellMatch = cellRegex.exec(pageContent)) !== null) {
      const cellAttrs = cellMatch[1];
      const cellInner = cellMatch[2] || '';
      if (getAttr(cellAttrs, 'vertex') !== '1') continue;

      const geoMatch = /<mxGeometry\b([^>]*?)\/>/.exec(cellInner);
      const geoAttrs = geoMatch ? geoMatch[1] : '';

      const id = getAttr(cellAttrs, 'id') || `cell-${++cellCounter}`;
      const value = getAttr(cellAttrs, 'value') || '';
      const style = parseMxStyle(getAttr(cellAttrs, 'style') || '');

      const x = Number(getAttr(geoAttrs, 'x')) || 0;
      const y = Number(getAttr(geoAttrs, 'y')) || 0;
      const width = Number(getAttr(geoAttrs, 'width')) || 100;
      const height = Number(getAttr(geoAttrs, 'height')) || 100;
      const rotation = Number(style.rotation) || 0;
      const flipH = style.flipH === '1';
      const flipV = style.flipV === '1';

      if (style.shape === 'image' || style.image) {
        const imageBuffer = decodeDataUrlToBuffer(style.image);
        if (imageBuffer) {
          layers.push({
            id,
            type: 'image',
            value: '',
            x,
            y,
            width,
            height,
            rotation,
            visible: true,
            flipH,
            flipV,
            imageBuffer,
          });
        }
      } else if (/^\d+$/.test(value.trim())) {
        const frameNumber = parseInt(value.trim(), 10);
        frames.push({ id: frameNumber, x, y, width, height, rotation });
        layers.push({
          id,
          type: 'photo',
          value: String(frameNumber),
          x,
          y,
          width,
          height,
          rotation,
          visible: true,
          flipH,
          flipV,
        });
      } else if (value === 'footer_text1' || value === 'footer_text2' || style.text === '1') {
        const textId = value || 'footer_text1';
        texts.push({ id: textId, x, y, width, height, rotation });
        layers.push({
          id,
          type: 'text',
          value: textId,
          x,
          y,
          width,
          height,
          rotation,
          visible: true,
        });
      }
    }

    frames.sort((a, b) => a.id - b.id);
    const hasImage = layers.some((l) => l.type === 'image');

    allPages.push({
      name: pageName,
      pageWidth,
      pageHeight,
      dpi,
      orientation: pageWidth > pageHeight ? 'landscape' : 'portrait',
      active: hasImage,
      frames,
      texts,
      layers,
    });

    pageIndex++;
  }

  return {
    format: 'xml',
    pages: buildPagesMap(allPages),
    allPages,
  };
}

/**
 * Parses an IA Event Pics Template Builder JSON draft (.draft.json)
 * supporting photo slots, embedded PNGs, shapes, static text layers, and flips.
 */
export function parseJsonTemplate(jsonFilePath: string): ParsedTemplate {
  const content = fs.readFileSync(jsonFilePath, 'utf-8');
  return parseJsonTemplateString(content);
}

export function parseJsonTemplateString(content: string): ParsedTemplate {
  const parsed = JSON.parse(content);
  const rawPages = Array.isArray(parsed?.doc?.pages)
    ? parsed.doc.pages
    : Array.isArray(parsed?.pages)
      ? parsed.pages
      : [];

  const allPages: ParsedTemplatePage[] = rawPages.map((p: any, idx: number) => {
    const pageWidth = Number(p.pageWidth) || 400;
    const pageHeight = Number(p.pageHeight) || 600;
    const dpi = Number(p.dpi) || 600;

    const frames: TemplateFrame[] = [];
    const texts: TemplateText[] = [];
    const layers: TemplateLayer[] = [];

    for (const rawLayer of Array.isArray(p.layers) ? p.layers : []) {
      if (rawLayer.visible === false) continue;

      const x = Number(rawLayer.x) || 0;
      const y = Number(rawLayer.y) || 0;
      const width = Number(rawLayer.width) || 100;
      const height = Number(rawLayer.height) || 100;
      const rotation = Number(rawLayer.rotation) || 0;
      const type = rawLayer.type as LayerType;

      if (type === 'photo') {
        const frameNumber = parseInt(String(rawLayer.value || '1'), 10) || 1;
        frames.push({ id: frameNumber, x, y, width, height, rotation });
        layers.push({
          id: rawLayer.id || `ph-${frameNumber}`,
          type: 'photo',
          value: String(frameNumber),
          x,
          y,
          width,
          height,
          rotation,
          visible: true,
          flipH: Boolean(rawLayer.flipH),
          flipV: Boolean(rawLayer.flipV),
        });
      } else if (type === 'image') {
        const imageBuffer = decodeDataUrlToBuffer(rawLayer.imageData);
        if (imageBuffer) {
          layers.push({
            id: rawLayer.id || `img-${layers.length}`,
            type: 'image',
            value: '',
            x,
            y,
            width,
            height,
            rotation,
            visible: true,
            flipH: Boolean(rawLayer.flipH),
            flipV: Boolean(rawLayer.flipV),
            imageBuffer,
          });
        }
      } else if (type === 'shape') {
        layers.push({
          id: rawLayer.id || `shp-${layers.length}`,
          type: 'shape',
          value: '',
          x,
          y,
          width,
          height,
          rotation,
          visible: true,
          flipH: Boolean(rawLayer.flipH),
          flipV: Boolean(rawLayer.flipV),
          shapeKind: rawLayer.shapeKind || 'rect',
          fillColor: rawLayer.fillColor ?? '#ffffff',
          strokeColor: rawLayer.strokeColor,
          strokeWidth: Number(rawLayer.strokeWidth) || 0,
          borderRadius: Number(rawLayer.borderRadius) || 0,
          opacity: rawLayer.opacity != null ? Number(rawLayer.opacity) : 1,
        });
      } else if (type === 'label') {
        layers.push({
          id: rawLayer.id || `lbl-${layers.length}`,
          type: 'label',
          value: '',
          x,
          y,
          width,
          height,
          rotation,
          visible: true,
          flipH: Boolean(rawLayer.flipH),
          flipV: Boolean(rawLayer.flipV),
          text: String(rawLayer.text ?? ''),
          fontFamily: rawLayer.fontFamily || 'sans-serif',
          fontSize: Number(rawLayer.fontSize) || 24,
          fontWeight: String(rawLayer.fontWeight || '400'),
          fontStyle: rawLayer.fontStyle === 'italic' ? 'italic' : 'normal',
          textColor: rawLayer.textColor || '#111827',
          textAlign: rawLayer.textAlign || 'center',
          lineHeight: Number(rawLayer.lineHeight) || 1.2,
          letterSpacing: Number(rawLayer.letterSpacing) || 0,
          opacity: rawLayer.opacity != null ? Number(rawLayer.opacity) : 1,
        });
      } else if (type === 'text') {
        const textId = String(rawLayer.value || 'footer_text1');
        texts.push({ id: textId, x, y, width, height, rotation });
        layers.push({
          id: rawLayer.id || `tx-${layers.length}`,
          type: 'text',
          value: textId,
          x,
          y,
          width,
          height,
          rotation,
          visible: true,
        });
      }
    }

    frames.sort((a, b) => a.id - b.id);

    return {
      name: p.name || `Page-${idx + 1}`,
      pageWidth,
      pageHeight,
      dpi,
      orientation: pageWidth > pageHeight ? 'landscape' : 'portrait',
      active: Boolean(p.active),
      frames,
      texts,
      layers,
    };
  });

  return {
    format: 'json',
    pages: buildPagesMap(allPages),
    allPages,
  };
}

/**
 * Auto-detect and parse either an XML (.xml) or JSON draft (.json) template file.
 */
export function parseTemplateFile(filePath: string): ParsedTemplate {
  const content = fs.readFileSync(filePath, 'utf-8');
  const trimmed = content.trimStart();
  if (filePath.toLowerCase().endsWith('.json') || trimmed.startsWith('{')) {
    return parseJsonTemplateString(content);
  }
  return parseXmlTemplateString(content);
}

/**
 * Select the best matching page for a given capture count (and optional preferred orientation),
 * always preferring pages marked `active`.
 */
export function selectTemplatePage(
  template: ParsedTemplate,
  captureCount: number,
  orientation?: 'portrait' | 'landscape'
): ParsedTemplatePage | null {
  const candidates = template.allPages.filter((p) => p.frames.length === captureCount);
  if (candidates.length > 0) {
    if (orientation) {
      const exactActive = candidates.find((p) => p.active && p.orientation === orientation);
      if (exactActive) return exactActive;
    }
    const activeMatch = candidates.find((p) => p.active);
    if (activeMatch) return activeMatch;
    if (orientation) {
      const orientMatch = candidates.find((p) => p.orientation === orientation);
      if (orientMatch) return orientMatch;
    }
    return candidates[0];
  }

  return template.pages[captureCount] || template.allPages.find((p) => p.active) || template.allPages[0] || null;
}
