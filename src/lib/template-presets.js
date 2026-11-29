import { DEFAULT_DPI, makeId } from './template-xml.js';

/**
 * @typedef {Object} TemplatePreset
 * @property {string} id
 * @property {string} name
 * @property {string} category - '2x6' | '4x6-landscape' | '4x6-portrait'
 * @property {string} description
 * @property {number} pageIndex - Target pibooth page slot (0..7)
 * @property {number} pageWidth
 * @property {number} pageHeight
 * @property {number} captures
 * @property {Array<Omit<import('./template-xml.js').TemplateLayer, 'id'>>} layers
 */

/** @type {TemplatePreset[]} */
export const TEMPLATE_PRESETS = [
	{
		id: '2x6-3-bottom-brand',
		name: '2×6 Strip — Branding at Bottom',
		category: '2x6',
		description: '3 stacked 3:2 photos on top with generous bottom space for event logo/names (Allie & Ryan, Kara & Drew style).',
		pageIndex: 2, // Page-3
		pageWidth: 200,
		pageHeight: 600,
		captures: 3,
		layers: [
			{ type: 'photo', name: 'Photo 1', value: '1', x: 10, y: 10, width: 180, height: 120, rotation: 0, visible: true, lockAspect: true },
			{ type: 'photo', name: 'Photo 2', value: '2', x: 10, y: 148, width: 180, height: 120, rotation: 0, visible: true, lockAspect: true },
			{ type: 'photo', name: 'Photo 3', value: '3', x: 10, y: 285, width: 180, height: 120, rotation: 0, visible: true, lockAspect: true }
		]
	},
	{
		id: '2x6-3-top-brand',
		name: '2×6 Strip — Branding at Top',
		category: '2x6',
		description: 'Header branding area at top followed by 3 stacked 3:2 photos (Allie & Cade, Royal Gala style).',
		pageIndex: 2, // Page-3
		pageWidth: 200,
		pageHeight: 600,
		captures: 3,
		layers: [
			{ type: 'photo', name: 'Photo 1', value: '1', x: 10, y: 206, width: 180, height: 120, rotation: 0, visible: true, lockAspect: true },
			{ type: 'photo', name: 'Photo 2', value: '2', x: 10, y: 338, width: 180, height: 120, rotation: 0, visible: true, lockAspect: true },
			{ type: 'photo', name: 'Photo 3', value: '3', x: 10, y: 469, width: 180, height: 120, rotation: 0, visible: true, lockAspect: true }
		]
	},
	{
		id: '2x6-4-strip',
		name: '2×6 Strip — 4 Photos',
		category: '2x6',
		description: '4 stacked 3:2 photos with compact bottom branding strip.',
		pageIndex: 3, // Page-4
		pageWidth: 200,
		pageHeight: 600,
		captures: 4,
		layers: [
			{ type: 'photo', name: 'Photo 1', value: '1', x: 10, y: 12, width: 180, height: 120, rotation: 0, visible: true, lockAspect: true },
			{ type: 'photo', name: 'Photo 2', value: '2', x: 10, y: 142, width: 180, height: 120, rotation: 0, visible: true, lockAspect: true },
			{ type: 'photo', name: 'Photo 3', value: '3', x: 10, y: 272, width: 180, height: 120, rotation: 0, visible: true, lockAspect: true },
			{ type: 'photo', name: 'Photo 4', value: '4', x: 10, y: 402, width: 180, height: 120, rotation: 0, visible: true, lockAspect: true }
		]
	},
	{
		id: '4x6-land-1-full',
		name: '4×6 Landscape — Single Full-Frame',
		category: '4x6-landscape',
		description: 'Single large 3:2 photo framed for a transparent border overlay (Fancy, Heartland style).',
		pageIndex: 4, // Page-5
		pageWidth: 600,
		pageHeight: 400,
		captures: 1,
		layers: [
			{ type: 'photo', name: 'Photo 1', value: '1', x: 30, y: 20, width: 540, height: 360, rotation: 0, visible: true, lockAspect: true }
		]
	},
	{
		id: '4x6-land-3-tilted',
		name: '4×6 Landscape — 3-Photo Tilted Collage',
		category: '4x6-landscape',
		description: '3 angled (-15°) photos with open bottom-right corner for event logo or overlay (Fancy, Heartland style).',
		pageIndex: 6, // Page-7
		pageWidth: 600,
		pageHeight: 400,
		captures: 3,
		layers: [
			{ type: 'photo', name: 'Photo 1', value: '1', x: -19, y: -2, width: 280, height: 180, rotation: -15, visible: true, lockAspect: false },
			{ type: 'photo', name: 'Photo 2', value: '2', x: 290, y: -10, width: 300, height: 200, rotation: -15, visible: true, lockAspect: true },
			{ type: 'photo', name: 'Photo 3', value: '3', x: 15, y: 191, width: 300, height: 200, rotation: -15, visible: true, lockAspect: true }
		]
	},
	{
		id: '4x6-land-4-grid',
		name: '4×6 Landscape — 2×2 Grid',
		category: '4x6-landscape',
		description: '4 balanced 3:2 photos arranged in a clean 2×2 grid with side or bottom branding room.',
		pageIndex: 7, // Page-8
		pageWidth: 600,
		pageHeight: 400,
		captures: 4,
		layers: [
			{ type: 'photo', name: 'Photo 1', value: '1', x: 20, y: 20, width: 240, height: 160, rotation: 0, visible: true, lockAspect: true },
			{ type: 'photo', name: 'Photo 2', value: '2', x: 280, y: 20, width: 240, height: 160, rotation: 0, visible: true, lockAspect: true },
			{ type: 'photo', name: 'Photo 3', value: '3', x: 20, y: 200, width: 240, height: 160, rotation: 0, visible: true, lockAspect: true },
			{ type: 'photo', name: 'Photo 4', value: '4', x: 280, y: 200, width: 240, height: 160, rotation: 0, visible: true, lockAspect: true }
		]
	},
	{
		id: '4x6-port-1-classic',
		name: '4×6 Portrait — Single Classic',
		category: '4x6-portrait',
		description: 'Large single photo on 4×6 portrait canvas with bottom branding footer.',
		pageIndex: 0, // Page-1
		pageWidth: 400,
		pageHeight: 600,
		captures: 1,
		layers: [
			{ type: 'photo', name: 'Photo 1', value: '1', x: 30, y: 20, width: 340, height: 470, rotation: 0, visible: true, lockAspect: false }
		]
	},
	{
		id: '4x6-port-4-hero',
		name: '4×6 Portrait — Hero + 3 Strip',
		category: '4x6-portrait',
		description: '1 large feature photo on top with 3 smaller photos across the bottom.',
		pageIndex: 3, // Page-4
		pageWidth: 400,
		pageHeight: 600,
		captures: 4,
		layers: [
			{ type: 'photo', name: 'Photo 1', value: '1', x: 20, y: 420, width: 110, height: 160, rotation: 0, visible: true, lockAspect: false },
			{ type: 'photo', name: 'Photo 2', value: '2', x: 145, y: 420, width: 110, height: 160, rotation: 0, visible: true, lockAspect: false },
			{ type: 'photo', name: 'Photo 3', value: '3', x: 270, y: 420, width: 110, height: 160, rotation: 0, visible: true, lockAspect: false },
			{ type: 'photo', name: 'Photo 4', value: '4', x: 20, y: 20, width: 280, height: 350, rotation: 0, visible: true, lockAspect: false }
		]
	}
];

/**
 * Apply a preset onto a TemplateDoc's matching page slot, preserving existing image layers if desired.
 * @param {import('./template-xml.js').TemplateDoc} doc
 * @param {TemplatePreset} preset
 * @param {{ preserveImages?: boolean }} [options]
 * @returns {{ doc: import('./template-xml.js').TemplateDoc, pageIndex: number }}
 */
export function applyPresetToDoc(doc, preset, options = {}) {
	const preserveImages = options.preserveImages ?? false;
	const nextPages = doc.pages.map((page, idx) => {
		if (idx !== preset.pageIndex) return page;

		const existingImages = preserveImages
			? page.layers.filter((l) => l.type === 'image')
			: [];
		const bgImages = existingImages.filter((l) => l.role === 'background');
		const fgImages = existingImages.filter((l) => l.role !== 'background');

		const presetLayers = preset.layers.map((l) => ({
			...l,
			id: makeId(l.type === 'photo' ? 'ph' : l.type === 'text' ? 'tx' : 'img')
		}));

		return {
			...page,
			pageWidth: preset.pageWidth,
			pageHeight: preset.pageHeight,
			orientation: /** @type {'portrait' | 'landscape'} */ (
				preset.pageWidth > preset.pageHeight ? 'landscape' : 'portrait'
			),
			dpi: page.dpi || DEFAULT_DPI,
			active: true,
			layers: [...bgImages, ...presetLayers, ...fgImages]
		};
	});

	return {
		doc: { ...doc, pages: nextPages },
		pageIndex: preset.pageIndex
	};
}
