/**
 * Parser, serializer, and helpers for pibooth-picture-template (draw.io / mxfile) XML files.
 *
 * Coordinate space: 100 units = 1 inch at the page's DPI (default 600).
 *   - 4x6 Portrait:  400 x 600
 *   - 4x6 Landscape: 600 x 400
 *   - 2x6 Strip:     200 x 600
 *
 * Note on embedded images:
 *   draw.io / mxGraph uses `;` to delimit style properties, so embedded PNGs use
 *   `image=data:image/png,<base64>` (no `;base64`). When converting to browser `src`
 *   data URLs, we normalize to `data:image/png;base64,<base64>`.
 */

export const DEFAULT_DPI = 600;

export const PAGE_SLOTS = [
	{ index: 0, name: 'Page-1', orientation: 'portrait', captures: 1, defaultWidth: 400, defaultHeight: 600, label: 'Portrait — 1 Photo' },
	{ index: 1, name: 'Page-2', orientation: 'portrait', captures: 2, defaultWidth: 400, defaultHeight: 600, label: 'Portrait — 2 Photos' },
	{ index: 2, name: 'Page-3', orientation: 'portrait', captures: 3, defaultWidth: 200, defaultHeight: 600, label: 'Portrait / 2×6 — 3 Photos' },
	{ index: 3, name: 'Page-4', orientation: 'portrait', captures: 4, defaultWidth: 400, defaultHeight: 600, label: 'Portrait — 4 Photos' },
	{ index: 4, name: 'Page-5', orientation: 'landscape', captures: 1, defaultWidth: 600, defaultHeight: 400, label: 'Landscape — 1 Photo' },
	{ index: 5, name: 'Page-6', orientation: 'landscape', captures: 2, defaultWidth: 600, defaultHeight: 400, label: 'Landscape — 2 Photos' },
	{ index: 6, name: 'Page-7', orientation: 'landscape', captures: 3, defaultWidth: 600, defaultHeight: 400, label: 'Landscape — 3 Photos' },
	{ index: 7, name: 'Page-8', orientation: 'landscape', captures: 4, defaultWidth: 600, defaultHeight: 400, label: 'Landscape — 4 Photos' }
];

/**
 * @typedef {'photo' | 'image' | 'text' | 'shape' | 'label'} LayerType
 */

/**
 * @typedef {Object} TemplateLayer
 * @property {string} id
 * @property {LayerType} type
 * @property {string} name
 * @property {string} value - '1'..'4' for photo, 'footer_text1'/'footer_text2' for text, '' for image/shape/label
 * @property {number} x
 * @property {number} y
 * @property {number} width
 * @property {number} height
 * @property {number} rotation
 * @property {boolean} [visible]
 * @property {boolean} [lockAspect]
 * @property {string} [imageData] - Browser data URL (data:image/png;base64,...)
 * @property {'background' | 'overlay' | 'graphic'} [role]
 * @property {'rect' | 'ellipse' | 'line'} [shapeKind]
 * @property {string} [fillColor]
 * @property {string} [strokeColor]
 * @property {number} [strokeWidth]
 * @property {number} [borderRadius]
 * @property {number} [opacity]
 * @property {boolean} [flipH]
 * @property {boolean} [flipV]
 * @property {string} [text]
 * @property {string} [fontFamily]
 * @property {number} [fontSize]
 * @property {string} [fontWeight]
 * @property {'normal' | 'italic'} [fontStyle]
 * @property {string} [textColor]
 * @property {'left' | 'center' | 'right'} [textAlign]
 * @property {number} [lineHeight]
 * @property {number} [letterSpacing]
 */

/**
 * @typedef {Object} TemplatePage
 * @property {string} id
 * @property {string} name - Page-1 .. Page-8
 * @property {string} label
 * @property {'portrait' | 'landscape'} orientation
 * @property {number} captures - 1..4
 * @property {number} pageWidth
 * @property {number} pageHeight
 * @property {number} dpi
 * @property {boolean} active
 * @property {TemplateLayer[]} layers
 */

/**
 * @typedef {Object} TemplateDoc
 * @property {TemplatePage[]} pages
 */

/**
 * Generate a short random ID compatible with mxGraph cell IDs.
 * @param {string} [prefix='cell']
 * @returns {string}
 */
export function makeId(prefix = 'cell') {
	const rand = Math.random().toString(36).slice(2, 10);
	return `${prefix}-${rand}`;
}

/**
 * Convert draw.io style image value (`data:image/png,<b64>`) to a standard browser data URL.
 * @param {string} raw
 * @returns {string}
 */
export function mxImageToDataUrl(raw) {
	if (!raw) return '';
	if (raw.includes(';base64,')) return raw;
	const match = raw.match(/^(data:image\/[a-zA-Z0-9.+-]+),(.*)$/s);
	if (match) {
		return `${match[1]};base64,${match[2]}`;
	}
	return raw;
}

/**
 * Convert a standard browser data URL (`data:image/png;base64,<b64>`) to draw.io style image value.
 * @param {string} dataUrl
 * @returns {string}
 */
export function dataUrlToMxImage(dataUrl) {
	if (!dataUrl) return '';
	return dataUrl.replace(/^(data:image\/[a-zA-Z0-9.+-]+);base64,/, '$1,');
}

/**
 * Create default boilerplate layers for each of the 8 pibooth pages.
 * Matches the standard pibooth-picture-template structure.
 * @returns {TemplateDoc}
 */
export function createBlankTemplateDoc() {
	/** @type {TemplatePage[]} */
	const pages = [
		{
			id: makeId('p1'),
			name: 'Page-1',
			label: 'Portrait — 1 Photo',
			orientation: 'portrait',
			captures: 1,
			pageWidth: 400,
			pageHeight: 600,
			dpi: DEFAULT_DPI,
			active: false,
			layers: [
				{ id: makeId('ph'), type: 'photo', name: 'Photo 1', value: '1', x: 50, y: 20, width: 330, height: 470, rotation: 0, visible: true, lockAspect: false },
				{ id: makeId('tx'), type: 'text', name: 'Footer Text 1', value: 'footer_text1', x: 20, y: 510, width: 360, height: 70, rotation: 0, visible: true },
				{ id: makeId('tx'), type: 'text', name: 'Footer Text 2', value: 'footer_text2', x: -205, y: 245, width: 470, height: 20, rotation: -90, visible: true }
			]
		},
		{
			id: makeId('p2'),
			name: 'Page-2',
			label: 'Portrait — 2 Photos',
			orientation: 'portrait',
			captures: 2,
			pageWidth: 400,
			pageHeight: 600,
			dpi: DEFAULT_DPI,
			active: false,
			layers: [
				{ id: makeId('ph'), type: 'photo', name: 'Photo 1', value: '1', x: 200, y: 0, width: 210, height: 300, rotation: 0, visible: true, lockAspect: false },
				{ id: makeId('ph'), type: 'photo', name: 'Photo 2', value: '2', x: -10, y: 300, width: 210, height: 300, rotation: 0, visible: true, lockAspect: false },
				{ id: makeId('tx'), type: 'text', name: 'Footer Text 1', value: 'footer_text1', x: 20, y: 70, width: 160, height: 140, rotation: 0, visible: true },
				{ id: makeId('tx'), type: 'text', name: 'Footer Text 2', value: 'footer_text2', x: 220, y: 390, width: 160, height: 140, rotation: 0, visible: true }
			]
		},
		{
			id: makeId('p3'),
			name: 'Page-3',
			label: 'Portrait / 2×6 — 3 Photos',
			orientation: 'portrait',
			captures: 3,
			pageWidth: 200,
			pageHeight: 600,
			dpi: DEFAULT_DPI,
			active: false,
			layers: [
				{ id: makeId('ph'), type: 'photo', name: 'Photo 1', value: '1', x: 10, y: 10, width: 180, height: 120, rotation: 0, visible: true, lockAspect: true },
				{ id: makeId('ph'), type: 'photo', name: 'Photo 2', value: '2', x: 10, y: 148, width: 180, height: 120, rotation: 0, visible: true, lockAspect: true },
				{ id: makeId('ph'), type: 'photo', name: 'Photo 3', value: '3', x: 10, y: 285, width: 180, height: 120, rotation: 0, visible: true, lockAspect: true }
			]
		},
		{
			id: makeId('p4'),
			name: 'Page-4',
			label: 'Portrait — 4 Photos',
			orientation: 'portrait',
			captures: 4,
			pageWidth: 400,
			pageHeight: 600,
			dpi: DEFAULT_DPI,
			active: false,
			layers: [
				{ id: makeId('ph'), type: 'photo', name: 'Photo 1', value: '1', x: 20, y: 420, width: 110, height: 160, rotation: 0, visible: true, lockAspect: false },
				{ id: makeId('ph'), type: 'photo', name: 'Photo 2', value: '2', x: 145, y: 420, width: 110, height: 160, rotation: 0, visible: true, lockAspect: false },
				{ id: makeId('ph'), type: 'photo', name: 'Photo 3', value: '3', x: 270, y: 420, width: 110, height: 160, rotation: 0, visible: true, lockAspect: false },
				{ id: makeId('ph'), type: 'photo', name: 'Photo 4', value: '4', x: 20, y: 20, width: 280, height: 350, rotation: 0, visible: true, lockAspect: false },
				{ id: makeId('tx'), type: 'text', name: 'Footer Text 1', value: 'footer_text1', x: 170, y: 160, width: 350, height: 70, rotation: -90, visible: true },
				{ id: makeId('tx'), type: 'text', name: 'Footer Text 2', value: 'footer_text2', x: 20, y: 380, width: 360, height: 30, rotation: 0, visible: true }
			]
		},
		{
			id: makeId('p5'),
			name: 'Page-5',
			label: 'Landscape — 1 Photo',
			orientation: 'landscape',
			captures: 1,
			pageWidth: 600,
			pageHeight: 400,
			dpi: DEFAULT_DPI,
			active: false,
			layers: [
				{ id: makeId('ph'), type: 'photo', name: 'Photo 1', value: '1', x: 30, y: 20, width: 540, height: 360, rotation: 0, visible: true, lockAspect: true }
			]
		},
		{
			id: makeId('p6'),
			name: 'Page-6',
			label: 'Landscape — 2 Photos',
			orientation: 'landscape',
			captures: 2,
			pageWidth: 600,
			pageHeight: 400,
			dpi: DEFAULT_DPI,
			active: false,
			layers: [
				{ id: makeId('ph'), type: 'photo', name: 'Photo 1', value: '1', x: 20, y: 20, width: 330, height: 200, rotation: 0, visible: true, lockAspect: false },
				{ id: makeId('ph'), type: 'photo', name: 'Photo 2', value: '2', x: 220, y: 150, width: 360, height: 230, rotation: 0, visible: true, lockAspect: false },
				{ id: makeId('tx'), type: 'text', name: 'Footer Text 1', value: 'footer_text1', x: 20, y: 240, width: 180, height: 140, rotation: 0, visible: true },
				{ id: makeId('tx'), type: 'text', name: 'Footer Text 2', value: 'footer_text2', x: 370, y: 70, width: 210, height: 40, rotation: 0, visible: true }
			]
		},
		{
			id: makeId('p7'),
			name: 'Page-7',
			label: 'Landscape — 3 Photos',
			orientation: 'landscape',
			captures: 3,
			pageWidth: 600,
			pageHeight: 400,
			dpi: DEFAULT_DPI,
			active: false,
			layers: [
				{ id: makeId('ph'), type: 'photo', name: 'Photo 1', value: '1', x: -19, y: -2, width: 280, height: 180, rotation: -15, visible: true, lockAspect: false },
				{ id: makeId('ph'), type: 'photo', name: 'Photo 2', value: '2', x: 290, y: -10, width: 300, height: 200, rotation: -15, visible: true, lockAspect: true },
				{ id: makeId('ph'), type: 'photo', name: 'Photo 3', value: '3', x: 15, y: 191, width: 300, height: 200, rotation: -15, visible: true, lockAspect: true },
				{ id: makeId('tx'), type: 'text', name: 'Footer Text 1', value: 'footer_text1', x: 350, y: 230, width: 240, height: 100, rotation: 0, visible: true },
				{ id: makeId('tx'), type: 'text', name: 'Footer Text 2', value: 'footer_text2', x: 350, y: 340, width: 240, height: 30, rotation: 0, visible: true }
			]
		},
		{
			id: makeId('p8'),
			name: 'Page-8',
			label: 'Landscape — 4 Photos',
			orientation: 'landscape',
			captures: 4,
			pageWidth: 600,
			pageHeight: 400,
			dpi: DEFAULT_DPI,
			active: false,
			layers: [
				{ id: makeId('ph'), type: 'photo', name: 'Photo 1', value: '1', x: 20, y: 260, width: 170, height: 120, rotation: 0, visible: true, lockAspect: false },
				{ id: makeId('ph'), type: 'photo', name: 'Photo 2', value: '2', x: 215, y: 260, width: 170, height: 120, rotation: 0, visible: true, lockAspect: false },
				{ id: makeId('ph'), type: 'photo', name: 'Photo 3', value: '3', x: 410, y: 260, width: 170, height: 120, rotation: 0, visible: true, lockAspect: false },
				{ id: makeId('ph'), type: 'photo', name: 'Photo 4', value: '4', x: 240, y: 20, width: 340, height: 220, rotation: 0, visible: true, lockAspect: false },
				{ id: makeId('tx'), type: 'text', name: 'Footer Text 1', value: 'footer_text1', x: 20, y: 60, width: 200, height: 100, rotation: 0, visible: true },
				{ id: makeId('tx'), type: 'text', name: 'Footer Text 2', value: 'footer_text2', x: 20, y: 170, width: 200, height: 30, rotation: 0, visible: true }
			]
		}
	];

	return { pages };
}

/**
 * Parse key=value; style string from mxCell.
 * @param {string} styleStr
 * @returns {Record<string, string>}
 */
export function parseMxStyle(styleStr) {
	/** @type {Record<string, string>} */
	const result = {};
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
 * Extract XML attribute value from a tag string.
 * @param {string} tag
 * @param {string} attr
 * @returns {string | null}
 */
function getAttr(tag, attr) {
	const regex = new RegExp(`\\b${attr}="([^"]*)"`);
	const match = tag.match(regex);
	return match ? decodeXmlEntities(match[1]) : null;
}

/**
 * Escape XML attribute values.
 * @param {string | number} str
 * @returns {string}
 */
function escapeXml(str) {
	return String(str)
		.replace(/&/g, '&amp;')
		.replace(/"/g, '&quot;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;');
}

/**
 * Decode basic XML entities.
 * @param {string} str
 * @returns {string}
 */
function decodeXmlEntities(str) {
	return str
		.replace(/&quot;/g, '"')
		.replace(/&lt;/g, '<')
		.replace(/&gt;/g, '>')
		.replace(/&amp;/g, '&');
}

/**
 * Round coordinate values cleanly to 2 decimal places max.
 * @param {number} n
 * @returns {number}
 */
function roundCoord(n) {
	return Math.round((Number(n) || 0) * 100) / 100;
}

/**
 * Parse a draw.io / pibooth-picture-template XML string into a TemplateDoc.
 * Works in both Node/Bun and browser environments (no DOMParser dependency).
 * @param {string} xmlString
 * @returns {TemplateDoc}
 */
export function parseTemplateXml(xmlString) {
	const blank = createBlankTemplateDoc();
	if (!xmlString || typeof xmlString !== 'string') {
		return blank;
	}

	const diagramRegex = /<diagram\b([^>]*)>([\s\S]*?)<\/diagram>/g;
	let match;
	let diagramIdx = 0;

	while ((match = diagramRegex.exec(xmlString)) !== null) {
		const diagramAttrs = match[1];
		const diagramBody = match[2];

		const diagramId = getAttr(diagramAttrs, 'id') || makeId(`p${diagramIdx + 1}`);
		const diagramName = getAttr(diagramAttrs, 'name') || `Page-${diagramIdx + 1}`;

		// Map diagram to slot by Page-N name if possible, else by order
		const nameNumMatch = diagramName.match(/Page-(\d+)/i);
		const slotIndex = nameNumMatch ? Number(nameNumMatch[1]) - 1 : diagramIdx;
		diagramIdx++;

		if (slotIndex < 0 || slotIndex >= 8) continue;

		const slot = PAGE_SLOTS[slotIndex];
		const modelMatch = diagramBody.match(/<mxGraphModel\b([^>]*)>/);
		const modelAttrs = modelMatch ? modelMatch[1] : '';
		const pageWidth = Number(getAttr(modelAttrs, 'pageWidth')) || slot.defaultWidth;
		const pageHeight = Number(getAttr(modelAttrs, 'pageHeight')) || slot.defaultHeight;

		const objMatch = diagramBody.match(/<object\b([^>]*)>/);
		const dpi = Number(objMatch ? getAttr(objMatch[1], 'dpi') : null) || DEFAULT_DPI;

		/** @type {TemplateLayer[]} */
		const layers = [];
		const cellRegex = /<mxCell\b([^>]*?)(?:\/>|>([\s\S]*?)<\/mxCell>)/g;
		let cellMatch;
		let imageCounter = 0;

		while ((cellMatch = cellRegex.exec(diagramBody)) !== null) {
			const cellAttrs = cellMatch[1];
			const cellInner = cellMatch[2] || '';
			if (getAttr(cellAttrs, 'vertex') !== '1') continue;

			const geoMatch = cellInner.match(/<mxGeometry\b([^>]*?)\/>/);
			const geoAttrs = geoMatch ? geoMatch[1] : '';

			const x = Number(getAttr(geoAttrs, 'x')) || 0;
			const y = Number(getAttr(geoAttrs, 'y')) || 0;
			const width = Number(getAttr(geoAttrs, 'width')) || 100;
			const height = Number(getAttr(geoAttrs, 'height')) || 100;

			const id = getAttr(cellAttrs, 'id') || makeId('cell');
			const value = getAttr(cellAttrs, 'value') || '';
			const style = parseMxStyle(getAttr(cellAttrs, 'style') || '');
			const rotation = Number(style.rotation) || 0;

			if (style.shape === 'image' || style.image) {
				imageCounter++;
				const imageData = mxImageToDataUrl(style.image || '');
				const isFullPage = Math.abs(width - pageWidth) <= 10 && Math.abs(height - pageHeight) <= 10;
				const hasPhotosBefore = layers.some((l) => l.type === 'photo');
				/** @type {'background' | 'overlay' | 'graphic'} */
				const role = isFullPage ? (hasPhotosBefore ? 'overlay' : 'background') : 'graphic';
				const name =
					role === 'background'
						? 'Background'
						: role === 'overlay'
							? 'Overlay'
							: `Graphic ${imageCounter}`;

				layers.push({
					id,
					type: 'image',
					name,
					value: '',
					x: roundCoord(x),
					y: roundCoord(y),
					width: roundCoord(width),
					height: roundCoord(height),
					rotation: roundCoord(rotation),
					visible: true,
					imageData,
					role
				});
			} else if (value.startsWith('footer_text') || style.text === '1') {
				const textLabel =
					value === 'footer_text1'
						? 'Footer Text 1'
						: value === 'footer_text2'
							? 'Footer Text 2'
							: value || 'Text';
				layers.push({
					id,
					type: 'text',
					name: textLabel,
					value: value || 'footer_text1',
					x: roundCoord(x),
					y: roundCoord(y),
					width: roundCoord(width),
					height: roundCoord(height),
					rotation: roundCoord(rotation),
					visible: true
				});
			} else if (/^\d+$/.test(value.trim())) {
				const num = value.trim();
				const aspect = height > 0 ? width / height : 1.5;
				const is32 = Math.abs(aspect - 1.5) < 0.04;
				layers.push({
					id,
					type: 'photo',
					name: `Photo ${num}`,
					value: num,
					x: roundCoord(x),
					y: roundCoord(y),
					width: roundCoord(width),
					height: roundCoord(height),
					rotation: roundCoord(rotation),
					visible: true,
					lockAspect: is32
				});
			}
			// Ignore stray empty placeholder cells (like PHOTO() with empty value)
		}

		// Mark page active if it contains an image layer (most reliable signal of customized event page)
		const hasImage = layers.some((l) => l.type === 'image');

		blank.pages[slotIndex] = {
			id: diagramId,
			name: slot.name,
			label: slot.label,
			orientation: pageWidth > pageHeight ? 'landscape' : 'portrait',
			captures: slot.captures,
			pageWidth,
			pageHeight,
			dpi,
			active: hasImage,
			layers
		};
	}

	// Ensure at least one page is marked active
	if (!blank.pages.some((p) => p.active)) {
		blank.pages[2].active = true; // Default to Page-3 (2x6 3-photo strip)
	}

	return blank;
}

/**
 * Serialize a TemplateDoc into a valid draw.io / pibooth-picture-template XML string.
 * @param {TemplateDoc} doc
 * @returns {string}
 */
export function serializeTemplateXml(doc) {
	const pages = doc?.pages || createBlankTemplateDoc().pages;
	const lines = [
		`<mxfile host="app.diagrams.net" agent="IA-Event-Pics-Template-Builder/1.0" pages="${pages.length}">`
	];

	for (const page of pages) {
		const rootObjId = `${page.id}-0`;
		const rootLayerId = `${page.id}-1`;

		lines.push(`  <diagram id="${escapeXml(page.id)}" name="${escapeXml(page.name)}">`);
		lines.push(
			`    <mxGraphModel dx="800" dy="600" grid="1" gridSize="10" guides="1" tooltips="1" connect="1" arrows="1" fold="1" page="1" pageScale="1" pageWidth="${roundCoord(page.pageWidth)}" pageHeight="${roundCoord(page.pageHeight)}" math="0" shadow="0">`
		);
		lines.push(`      <root>`);
		lines.push(`        <object label="" dpi="${page.dpi || DEFAULT_DPI}" id="${escapeXml(rootObjId)}">`);
		lines.push(`          <mxCell />`);
		lines.push(`        </object>`);
		lines.push(`        <mxCell id="${escapeXml(rootLayerId)}" parent="${escapeXml(rootObjId)}" />`);

		for (const layer of page.layers) {
			if (layer.visible === false) continue;

			const rotPart = layer.rotation ? `rotation=${roundCoord(layer.rotation)};` : '';
			const xAttr = roundCoord(layer.x) !== 0 ? ` x="${roundCoord(layer.x)}"` : '';
			const yAttr = roundCoord(layer.y) !== 0 ? ` y="${roundCoord(layer.y)}"` : '';
			const geo = `<mxGeometry${xAttr}${yAttr} width="${roundCoord(layer.width)}" height="${roundCoord(layer.height)}" as="geometry" />`;

			if (layer.type === 'image') {
				const mxImg = dataUrlToMxImage(layer.imageData || '');
				const style = `shape=image;imageAspect=0;aspect=fixed;verticalLabelPosition=bottom;verticalAlign=top;${rotPart}image=${mxImg}`;
				lines.push(
					`        <mxCell id="${escapeXml(layer.id)}" style="${escapeXml(style)}" parent="${escapeXml(rootLayerId)}" vertex="1">`
				);
				lines.push(`          ${geo}`);
				lines.push(`        </mxCell>`);
			} else if (layer.type === 'text') {
				const style = `text;html=1;strokeColor=#000000;fillColor=none;align=center;verticalAlign=middle;whiteSpace=wrap;rounded=0;${rotPart}`;
				lines.push(
					`        <mxCell id="${escapeXml(layer.id)}" value="${escapeXml(layer.value)}" style="${escapeXml(style)}" parent="${escapeXml(rootLayerId)}" vertex="1">`
				);
				lines.push(`          ${geo}`);
				lines.push(`        </mxCell>`);
			} else {
				const style = `rounded=0;whiteSpace=wrap;html=1;fillColor=#000000;fontColor=#FFFFFF;${rotPart}`;
				lines.push(
					`        <mxCell id="${escapeXml(layer.id)}" value="${escapeXml(layer.value)}" style="${escapeXml(style)}" parent="${escapeXml(rootLayerId)}" vertex="1">`
				);
				lines.push(`          ${geo}`);
				lines.push(`        </mxCell>`);
			}
		}

		lines.push(`      </root>`);
		lines.push(`    </mxGraphModel>`);
		lines.push(`  </diagram>`);
	}

	lines.push(`</mxfile>`);
	return lines.join('\n');
}

/**
 * Get the distinct capture counts configured across active pages (e.g. [1, 3] or [3]).
 * @param {TemplateDoc} doc
 * @returns {number[]}
 */
export function getActiveCaptureCounts(doc) {
	const counts = new Set();
	for (const page of doc.pages) {
		if (!page.active) continue;
		const photoCount = page.layers.filter((l) => l.type === 'photo' && l.visible !== false).length;
		if (photoCount > 0) {
			counts.add(photoCount);
		} else {
			counts.add(page.captures);
		}
	}
	return Array.from(counts).sort((a, b) => a - b);
}
