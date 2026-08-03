import fs from 'fs';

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

export interface ParsedTemplatePage {
  name: string;
  pageWidth: number;
  pageHeight: number;
  dpi: number;
  frames: TemplateFrame[];
  texts: TemplateText[];
}

export interface ParsedTemplate {
  pages: Record<number, ParsedTemplatePage>; // key is capture count (1, 2, 3, 4)
}

/**
 * Parses draw.io / diagrams.net XML layout templates used by pibooth
 */
export function parseXmlTemplate(xmlFilePath: string): ParsedTemplate {
  const content = fs.readFileSync(xmlFilePath, 'utf-8');
  const result: ParsedTemplate = { pages: {} };

  // Extract diagram pages
  const diagramRegex = /<diagram[^>]*name="([^"]*)"[^>]*>([\s\S]*?)<\/diagram>/g;
  let diagramMatch;

  let pageIndex = 1;
  while ((diagramMatch = diagramRegex.exec(content)) !== null) {
    const pageName = diagramMatch[1];
    const pageContent = diagramMatch[2];

    // Extract page dimensions and DPI
    const modelMatch = /pageWidth="(\d+)"\s+pageHeight="(\d+)"/.exec(pageContent);
    const dpiMatch = /dpi="(\d+)"/.exec(pageContent);

    const pageWidth = modelMatch ? parseInt(modelMatch[1], 10) : 400;
    const pageHeight = modelMatch ? parseInt(modelMatch[2], 10) : 600;
    const dpi = dpiMatch ? parseInt(dpiMatch[1], 10) : 600;

    const frames: TemplateFrame[] = [];
    const texts: TemplateText[] = [];

    // Extract mxCells
    const cellRegex = /<mxCell[^>]*value="([^"]*)"[^>]*>[\s\S]*?<mxGeometry\s+([^>]+)\/>/g;
    let cellMatch;

    while ((cellMatch = cellRegex.exec(pageContent)) !== null) {
      const value = cellMatch[1];
      const geometryAttr = cellMatch[2];

      const xMatch = /x="(-?\d+(?:\.\d+)?)"/.exec(geometryAttr);
      const yMatch = /y="(-?\d+(?:\.\d+)?)"/.exec(geometryAttr);
      const widthMatch = /width="(\d+(?:\.\d+)?)"/.exec(geometryAttr);
      const heightMatch = /height="(\d+(?:\.\d+)?)"/.exec(geometryAttr);
      const rotationMatch = /rotation="(-?\d+(?:\.\d+)?)"/.exec(cellMatch[0]);

      const x = xMatch ? parseFloat(xMatch[1]) : 0;
      const y = yMatch ? parseFloat(yMatch[1]) : 0;
      const width = widthMatch ? parseFloat(widthMatch[1]) : 100;
      const height = heightMatch ? parseFloat(heightMatch[1]) : 100;
      const rotation = rotationMatch ? parseFloat(rotationMatch[1]) : 0;

      const frameNumber = parseInt(value, 10);
      if (!isNaN(frameNumber)) {
        frames.push({ id: frameNumber, x, y, width, height, rotation });
      } else if (value === 'footer_text1' || value === 'footer_text2') {
        texts.push({ id: value, x, y, width, height, rotation });
      }
    }

    // Sort frames by ID (1, 2, 3, 4)
    frames.sort((a, b) => a.id - b.id);

    result.pages[frames.length || pageIndex] = {
      name: pageName,
      pageWidth,
      pageHeight,
      dpi,
      frames,
      texts,
    };

    pageIndex++;
  }

  return result;
}
