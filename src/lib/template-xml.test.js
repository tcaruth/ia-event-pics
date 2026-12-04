import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
	createBlankTemplateDoc,
	parseTemplateXml,
	serializeTemplateXml,
	mxImageToDataUrl,
	dataUrlToMxImage,
	getActiveCaptureCounts
} from './template-xml.js';
import { TEMPLATE_PRESETS, applyPresetToDoc } from './template-presets.js';
import { groupConsecutiveImageRuns } from './image-optimize.js';
import { serializeDraftFile, parseDraftFile } from './template-draft.js';
import { normalizeLayerPatch, parseFlexibleTemplateJson } from './template-webmcp.js';

describe('template-xml utilities', () => {
	it('converts between mxGraph image strings and browser data URLs', () => {
		const mx = 'data:image/png,iVBORw0KGgoAAAANSUhEUg==';
		const dataUrl = mxImageToDataUrl(mx);
		expect(dataUrl).toBe('data:image/png;base64,iVBORw0KGgoAAAANSUhEUg==');
		expect(dataUrlToMxImage(dataUrl)).toBe(mx);
	});

	it('creates a valid 8-page blank doc and round-trips through XML', () => {
		const doc = createBlankTemplateDoc();
		expect(doc.pages).toHaveLength(8);

		const xml = serializeTemplateXml(doc);
		expect(xml).toContain('<mxfile');
		expect(xml).toContain('pages="8"');
		expect(xml).toContain('dpi="600"');

		const parsed = parseTemplateXml(xml);
		expect(parsed.pages).toHaveLength(8);
		expect(parsed.pages[2].pageWidth).toBe(200);
		expect(parsed.pages[2].pageHeight).toBe(600);
		expect(parsed.pages[4].pageWidth).toBe(600);
		expect(parsed.pages[4].pageHeight).toBe(400);
	});

	it('parses real allie-cade/template.xml with background image behind 3 photos on Page-3', () => {
		const xmlPath = path.resolve(process.cwd(), 'templates/allie-cade/template.xml');
		const xml = fs.readFileSync(xmlPath, 'utf-8');
		const doc = parseTemplateXml(xml);

		const page3 = doc.pages[2];
		expect(page3.active).toBe(true);
		expect(page3.pageWidth).toBe(200);
		expect(page3.pageHeight).toBe(600);
		expect(page3.layers[0].type).toBe('image');
		expect(page3.layers[0].role).toBe('background');
		expect(page3.layers[0].imageData?.startsWith('data:image/png;base64,')).toBe(true);

		const photos = page3.layers.filter((l) => l.type === 'photo');
		expect(photos).toHaveLength(3);
		expect(photos.map((p) => p.y)).toEqual([206, 338, 469]);

		// Serialize back and ensure draw.io image format (no ;base64,)
		const outXml = serializeTemplateXml(doc);
		expect(outXml).toContain('image=data:image/png,iVBOR');
		expect(outXml).not.toContain('image=data:image/png;base64,');
	});

	it('parses real fancy.xml with overlay image in front of photos on Page-5 and Page-7', () => {
		const xmlPath = path.resolve(process.cwd(), 'templates/fancy.xml');
		const xml = fs.readFileSync(xmlPath, 'utf-8');
		const doc = parseTemplateXml(xml);

		const page5 = doc.pages[4];
		expect(page5.active).toBe(true);
		expect(page5.layers[0].type).toBe('photo');
		expect(page5.layers[1].type).toBe('image');
		expect(page5.layers[1].role).toBe('overlay');

		const page7 = doc.pages[6];
		expect(page7.active).toBe(true);
		const photos7 = page7.layers.filter((l) => l.type === 'photo');
		expect(photos7).toHaveLength(3);
		expect(photos7[0].rotation).toBe(-15);
		expect(page7.layers[page7.layers.length - 1].role).toBe('overlay');

		expect(getActiveCaptureCounts(doc)).toEqual([1, 3]);
	});

	it('applies presets cleanly onto matching page slots', () => {
		const blank = createBlankTemplateDoc();
		const preset = TEMPLATE_PRESETS.find((p) => p.id === '2x6-3-bottom-brand');
		expect(preset).toBeTruthy();

		const { doc, pageIndex } = applyPresetToDoc(blank, /** @type {any} */ (preset));
		expect(pageIndex).toBe(2);
		expect(doc.pages[2].active).toBe(true);
		expect(doc.pages[2].pageWidth).toBe(200);
		expect(doc.pages[2].pageHeight).toBe(600);
		expect(doc.pages[2].layers.filter((l) => l.type === 'photo')).toHaveLength(3);
	});

	it('groups consecutive image layers before and after photos for smart flattening', () => {
		const layers = [
			{ id: 'bg1', type: /** @type {'image'} */ ('image'), name: 'Gradient', value: '', x: 0, y: 0, width: 200, height: 600, rotation: 0, visible: true, imageData: 'data:image/png;base64,AAA' },
			{ id: 'bg2', type: /** @type {'image'} */ ('image'), name: 'Pattern', value: '', x: 0, y: 0, width: 200, height: 600, rotation: 0, visible: true, imageData: 'data:image/png;base64,BBB' },
			{ id: 'ph1', type: /** @type {'photo'} */ ('photo'), name: 'Photo 1', value: '1', x: 10, y: 10, width: 180, height: 120, rotation: 0, visible: true },
			{ id: 'ov1', type: /** @type {'image'} */ ('image'), name: 'Border', value: '', x: 0, y: 0, width: 200, height: 600, rotation: 0, visible: true, imageData: 'data:image/png;base64,CCC' },
			{ id: 'sh1', type: /** @type {'shape'} */ ('shape'), name: 'White Bar', value: '', x: 0, y: 440, width: 200, height: 160, rotation: 0, visible: true, shapeKind: /** @type {'rect'} */ ('rect'), fillColor: '#ffffff' },
			{ id: 'tx1', type: /** @type {'label'} */ ('label'), name: 'Event Title', value: '', x: 10, y: 460, width: 180, height: 60, rotation: 0, visible: true, text: 'ALLIE & RYAN', fontFamily: 'Playfair Display', fontSize: 22, textColor: '#111827' },
			{ id: 'ov2', type: /** @type {'image'} */ ('image'), name: 'Logo', value: '', x: 20, y: 450, width: 160, height: 100, rotation: 0, visible: true, imageData: 'data:image/png;base64,DDD' },
			{ id: 'hid', type: /** @type {'image'} */ ('image'), name: 'Hidden', value: '', x: 0, y: 0, width: 50, height: 50, rotation: 0, visible: false, imageData: 'data:image/png;base64,EEE' }
		];

		const groups = groupConsecutiveImageRuns(layers);
		expect(groups).toHaveLength(3);
		expect(groups[0].kind).toBe('images');
		expect(groups[0].kind === 'images' ? groups[0].layers.map((l) => l.id) : []).toEqual(['bg1', 'bg2']);
		expect(groups[1].kind).toBe('other');
		expect(groups[2].kind).toBe('images');
		expect(groups[2].kind === 'images' ? groups[2].layers.map((l) => l.id) : []).toEqual(['ov1', 'sh1', 'tx1', 'ov2']);
	});

	it('round-trips a lossless editable draft file with fonts, shapes, and flips intact', () => {
		const doc = createBlankTemplateDoc();
		doc.pages[2].active = true;
		doc.pages[2].layers.push({
			id: 'lbl-1',
			type: 'label',
			name: 'Title',
			value: '',
			x: 10,
			y: 450,
			width: 180,
			height: 60,
			rotation: 0,
			visible: true,
			text: 'Allie & Ryan',
			fontFamily: '"Great Vibes", serif',
			fontSize: 28,
			textColor: '#ffffff',
			flipH: true
		});

		const json = serializeDraftFile({
			doc,
			currentPageIndex: 2,
			sourceLabel: 'Option 1',
			templateFilename: 'allie-ryan.xml',
			targetEventId: 'ev-123',
			flattenOnExport: true,
			savedAt: 1700000000000
		});

		const restored = parseDraftFile(json);
		expect(restored.currentPageIndex).toBe(2);
		expect(restored.templateFilename).toBe('allie-ryan.xml');
		expect(restored.flattenOnExport).toBe(true);
		const labelLayer = restored.doc.pages[2].layers.find((l) => l.id === 'lbl-1');
		expect(labelLayer?.type).toBe('label');
		expect(labelLayer?.fontFamily).toBe('"Great Vibes", serif');
		expect(labelLayer?.text).toBe('Allie & Ryan');
		expect(labelLayer?.flipH).toBe(true);
	});

	it('normalizes WebMCP patch aliases and parses flat AI JSON layouts', () => {
		const shapePatch = normalizeLayerPatch({ fill: '#08529d', stroke: '#a5c8e9', radius: 12 }, 'shape');
		expect(shapePatch).toEqual({ fillColor: '#08529d', strokeColor: '#a5c8e9', borderRadius: 12 });

		const labelPatch = normalizeLayerPatch({ color: '#ffffff', fontSize: 26 }, 'label');
		expect(labelPatch).toEqual({ textColor: '#ffffff', fontSize: 26 });

		const flat = parseFlexibleTemplateJson(
			JSON.stringify({
				pageWidth: 600,
				pageHeight: 400,
				dpi: 600,
				layers: [
					{ type: 'photo', value: '1', x: 30, y: 20, width: 540, height: 300 },
					{ type: 'shape', name: 'Circle', shapeKind: 'ellipse', x: 250, y: 280, width: 100, height: 100, fill: '#08529d' },
					{ type: 'label', name: 'WINTER', text: 'WINTER', x: 100, y: 340, width: 400, height: 50, fontFamily: 'Playfair Display', color: '#ffffff' }
				]
			})
		);

		expect(flat.kind).toBe('page');
		if (flat.kind === 'page') {
			expect(flat.pageWidth).toBe(600);
			expect(flat.layers).toHaveLength(3);
			expect(flat.layers[1].fillColor).toBe('#08529d');
			expect(flat.layers[2].textColor).toBe('#ffffff');
		}
	});
});
