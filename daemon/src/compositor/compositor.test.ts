import { describe, expect, test } from 'bun:test';
import path from 'path';
import fs from 'fs';
import sharp from 'sharp';
import {
  parseXmlTemplate,
  parseJsonTemplateString,
  parseTemplateFile,
  selectTemplatePage,
} from './template-parser.js';
import { createCompositePhoto } from './sharp-compositor.js';

describe('XML & JSON Template Parser + Sharp Compositor', () => {
  const sampleXmlPath = path.join(process.cwd(), '../templates/allie-ryan/template.xml');
  const fancyXmlPath = path.join(process.cwd(), '../templates/fancy.xml');

  test('parseXmlTemplate parses embedded PNG background and 3 photo slots from allie-ryan/template.xml', () => {
    if (!fs.existsSync(sampleXmlPath)) {
      console.warn('Sample template.xml not found, skipping XML test');
      return;
    }

    const template = parseXmlTemplate(sampleXmlPath);
    expect(template.format).toBe('xml');
    expect(template.allPages.length).toBe(8);

    const page3 = selectTemplatePage(template, 3);
    expect(page3).toBeDefined();
    expect(page3!.active).toBe(true);
    expect(page3!.pageWidth).toBe(200);
    expect(page3!.pageHeight).toBe(600);
    expect(page3!.frames.length).toBe(3);
    expect(page3!.layers[0].type).toBe('image');
    expect(page3!.layers[0].imageBuffer).toBeInstanceOf(Buffer);
  });

  test('parseXmlTemplate extracts style rotations and overlay PNGs from fancy.xml', () => {
    if (!fs.existsSync(fancyXmlPath)) return;

    const template = parseXmlTemplate(fancyXmlPath);
    const page7 = selectTemplatePage(template, 3, 'landscape');
    expect(page7).toBeDefined();
    expect(page7!.active).toBe(true);
    expect(page7!.frames[0].rotation).toBe(-15);
    // Overlay PNG sits after photos in z-order
    expect(page7!.layers[page7!.layers.length - 1].type).toBe('image');
  });

  test('parseJsonTemplateString parses Template Builder .draft.json with shapes, labels, and flips', () => {
    const sampleJson = JSON.stringify({
      format: 'ia-event-pics-template-draft',
      version: 1,
      doc: {
        pages: [
          {
            name: 'Page-3',
            pageWidth: 200,
            pageHeight: 600,
            dpi: 300,
            active: true,
            layers: [
              { id: 'bg', type: 'shape', shapeKind: 'rect', x: 0, y: 0, width: 200, height: 600, rotation: 0, fillColor: '#faf8f5' },
              { id: 'p1', type: 'photo', value: '1', x: 10, y: 10, width: 180, height: 120, rotation: 0, flipH: true },
              { id: 'lbl', type: 'label', x: 10, y: 450, width: 180, height: 80, rotation: 0, text: 'Allie & Ryan\n2026', fontFamily: 'Georgia, serif', fontSize: 22, textColor: '#111827' },
            ],
          },
        ],
      },
    });

    const parsed = parseJsonTemplateString(sampleJson);
    expect(parsed.format).toBe('json');
    const page = selectTemplatePage(parsed, 1);
    expect(page).toBeDefined();
    expect(page!.layers.map((l) => l.type)).toEqual(['shape', 'photo', 'label']);
    expect(page!.layers[1].flipH).toBe(true);
    expect(page!.layers[2].text).toBe('Allie & Ryan\n2026');
  });

  test('createCompositePhoto renders both XML (with negative rotated frames) and JSON draft templates', async () => {
    if (!fs.existsSync('./captures')) fs.mkdirSync('./captures', { recursive: true });

    const sampleInput = './captures/sample.jpg';
    await sharp({
      create: { width: 800, height: 600, channels: 3, background: '#3366CC' },
    })
      .jpeg()
      .toFile(sampleInput);

    // 1. Composite from XML (fancy.xml 3-photo tilted collage with negative coordinates & overlay PNG)
    if (fs.existsSync(fancyXmlPath)) {
      const xmlOut = './captures/test_composite_xml.jpg';
      const resultXml = await createCompositePhoto({
        templatePath: fancyXmlPath,
        capturedPhotos: [sampleInput, sampleInput, sampleInput],
        orientation: 'landscape',
        qrUrl: 'https://iaevent.pics/test',
        outputPath: xmlOut,
      });
      expect(fs.existsSync(resultXml)).toBe(true);
      const meta = await sharp(resultXml).metadata();
      expect(meta.width).toBe(3600);
      expect(meta.height).toBe(2400);
    }

    // 2. Composite from .draft.json (shape + photo + static text label)
    const draftPath = './captures/test_template.draft.json';
    fs.writeFileSync(
      draftPath,
      JSON.stringify({
        format: 'ia-event-pics-template-draft',
        version: 1,
        doc: {
          pages: [
            {
              name: 'Page-5',
              pageWidth: 600,
              pageHeight: 400,
              dpi: 300,
              active: true,
              layers: [
                { id: 'bg', type: 'shape', shapeKind: 'rect', x: 0, y: 0, width: 600, height: 400, rotation: 0, fillColor: '#111827' },
                { id: 'p1', type: 'photo', value: '1', x: 30, y: 20, width: 540, height: 300, rotation: 0 },
                { id: 'bar', type: 'shape', shapeKind: 'rect', x: 0, y: 330, width: 600, height: 70, rotation: 0, fillColor: '#ffffff' },
                { id: 'lbl', type: 'label', x: 20, y: 335, width: 560, height: 60, rotation: 0, text: 'IA EVENT PICS', fontFamily: 'Arial, sans-serif', fontSize: 28, fontWeight: '700', textColor: '#0f172a' },
              ],
            },
          ],
        },
      })
    );

    const parsedAuto = parseTemplateFile(draftPath);
    expect(parsedAuto.format).toBe('json');

    const jsonOut = './captures/test_composite_json.jpg';
    const resultJson = await createCompositePhoto({
      templatePath: draftPath,
      capturedPhotos: [sampleInput],
      outputPath: jsonOut,
    });
    expect(fs.existsSync(resultJson)).toBe(true);
    const jsonMeta = await sharp(resultJson).metadata();
    expect(jsonMeta.width).toBe(1800);
    expect(jsonMeta.height).toBe(1200);
  });
});
