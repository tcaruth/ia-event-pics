import { describe, expect, test } from 'bun:test';
import path from 'path';
import fs from 'fs';
import { parseXmlTemplate } from './xml-template-parser.js';
import { createCompositePhoto } from './sharp-compositor.js';

describe('XML Template Parser & Sharp Compositor', () => {
  const sampleXmlPath = path.join(process.cwd(), '../templates/allie-ryan/template.xml');

  test('parseXmlTemplate parses template file correctly', () => {
    if (!fs.existsSync(sampleXmlPath)) {
      console.warn('Sample template.xml not found, skipping XML test');
      return;
    }

    const template = parseXmlTemplate(sampleXmlPath);
    expect(template).toBeDefined();
    expect(Object.keys(template.pages).length).toBeGreaterThan(0);

    const page1 = template.pages[1];
    expect(page1).toBeDefined();
    expect(page1.pageWidth).toBeGreaterThan(0);
    expect(page1.frames.length).toBeGreaterThan(0);
  });

  test('createCompositePhoto generates valid output image', async () => {
    const testOutputPath = './captures/test_composite.jpg';

    // Create a dummy source image
    const sampleInput = './captures/sample.jpg';
    if (!fs.existsSync('./captures')) fs.mkdirSync('./captures');

    const sharp = (await import('sharp')).default;
    await sharp({
      create: { width: 800, height: 600, channels: 3, background: '#FF0000' }
    }).jpeg().toFile(sampleInput);

    const result = await createCompositePhoto({
      templateXmlPath: sampleXmlPath,
      capturedPhotos: [sampleInput],
      qrUrl: 'https://iaevent.pics/test',
      outputPath: testOutputPath,
    });

    expect(fs.existsSync(result)).toBe(true);
  });
});
