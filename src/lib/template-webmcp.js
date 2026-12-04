/**
 * WebMCP (document.modelContext / navigator.modelContext) + window.templateEditor bridge
 * for live AI-assisted editing and one-shot JSON template generation.
 */

import { makeId, DEFAULT_DPI } from './template-xml.js';

/**
 * Strip large base64 `imageData` payloads from layer objects before returning them
 * to AI tools so model context isn't flooded with megabytes of base64 text.
 *
 * @param {import('./template-xml.js').TemplateLayer} layer
 * @param {number} zIndex
 */
export function summarizeLayer(layer, zIndex) {
	const { imageData, ...rest } = layer;
	return {
		...rest,
		zIndex,
		...(layer.type === 'image'
			? {
					hasImage: Boolean(imageData),
					imageKb: imageData ? Math.round((imageData.length * 3) / 4 / 1024) : 0
				}
			: {})
	};
}

/**
 * Normalize friendly AI property aliases into canonical TemplateLayer fields.
 * e.g. `fill` -> `fillColor`, `stroke` -> `strokeColor`, `radius` -> `borderRadius`,
 * `color` -> `textColor` (for label) or `fillColor` (for shape).
 *
 * @param {Record<string, any>} rawPatch
 * @param {import('./template-xml.js').LayerType} [layerType]
 * @returns {Partial<import('./template-xml.js').TemplateLayer>}
 */
export function normalizeLayerPatch(rawPatch, layerType) {
	/** @type {Record<string, any>} */
	const out = {};
	if (!rawPatch || typeof rawPatch !== 'object') return out;

	const directKeys = [
		'name',
		'value',
		'x',
		'y',
		'width',
		'height',
		'rotation',
		'visible',
		'lockAspect',
		'flipH',
		'flipV',
		'shapeKind',
		'fillColor',
		'strokeColor',
		'strokeWidth',
		'borderRadius',
		'opacity',
		'text',
		'fontFamily',
		'fontSize',
		'fontWeight',
		'fontStyle',
		'textColor',
		'textAlign',
		'lineHeight',
		'letterSpacing',
		'role'
	];

	for (const k of directKeys) {
		if (rawPatch[k] !== undefined) {
			out[k] = rawPatch[k];
		}
	}

	if (rawPatch.fill !== undefined && out.fillColor === undefined) out.fillColor = rawPatch.fill;
	if (rawPatch.stroke !== undefined && out.strokeColor === undefined) out.strokeColor = rawPatch.stroke;
	if (rawPatch.radius !== undefined && out.borderRadius === undefined) out.borderRadius = rawPatch.radius;
	if (rawPatch.color !== undefined) {
		if (layerType === 'label' && out.textColor === undefined) out.textColor = rawPatch.color;
		else if (out.fillColor === undefined) out.fillColor = rawPatch.color;
	}
	if (rawPatch.w !== undefined && out.width === undefined) out.width = Number(rawPatch.w);
	if (rawPatch.h !== undefined && out.height === undefined) out.height = Number(rawPatch.h);

	return out;
}

/**
 * Parse either:
 *  - A full `.draft.json` object/string (`{ doc: { pages: [...] } }`), OR
 *  - A flat single-page AI layout JSON (`{ pageWidth, pageHeight, dpi, layers: [...] }`).
 *
 * @param {string | Record<string, any>} input
 * @returns {{ kind: 'full', draft: any } | { kind: 'page', pageWidth: number, pageHeight: number, dpi: number, layers: import('./template-xml.js').TemplateLayer[] }}
 */
export function parseFlexibleTemplateJson(input) {
	const parsed = typeof input === 'string' ? JSON.parse(input) : input;
	if (!parsed || typeof parsed !== 'object') {
		throw new Error('Invalid JSON template payload.');
	}

	// Full .draft.json format
	if (parsed.doc && Array.isArray(parsed.doc.pages) && parsed.doc.pages.length === 8) {
		return { kind: 'full', draft: parsed };
	}

	// Flat single-page layout JSON (great for AI generation from scratch)
	if (Array.isArray(parsed.layers)) {
		const pageWidth = Number(parsed.pageWidth || parsed.width) || 600;
		const pageHeight = Number(parsed.pageHeight || parsed.height) || 400;
		const dpi = Number(parsed.dpi) || DEFAULT_DPI;

		/** @type {import('./template-xml.js').TemplateLayer[]} */
		const layers = parsed.layers.map((/** @type {any} */ raw, /** @type {number} */ idx) => {
			const rawType = String(raw.type || 'shape').toLowerCase();
			/** @type {import('./template-xml.js').LayerType} */
			const type =
				rawType === 'photo' || rawType === 'image' || rawType === 'text' || rawType === 'shape' || rawType === 'label'
					? rawType
					: raw.text !== undefined
						? 'label'
						: 'shape';

			const normalized = normalizeLayerPatch(raw, type);
			return {
				id: raw.id || makeId(type === 'photo' ? 'ph' : type === 'label' ? 'lbl' : type === 'shape' ? 'shp' : 'lyr'),
				type,
				name: normalized.name || (type === 'photo' ? `Photo ${normalized.value || idx + 1}` : type === 'label' ? 'Text' : 'Shape'),
				value: type === 'photo' ? String(normalized.value || idx + 1) : type === 'text' ? String(normalized.value || 'footer_text1') : '',
				x: Number(normalized.x) || 0,
				y: Number(normalized.y) || 0,
				width: Math.max(4, Number(normalized.width) || 100),
				height: Math.max(4, Number(normalized.height) || 100),
				rotation: Number(normalized.rotation) || 0,
				visible: normalized.visible !== false,
				...(type === 'photo' ? { lockAspect: normalized.lockAspect ?? true } : {}),
				...(type === 'shape'
					? {
							shapeKind: normalized.shapeKind || 'rect',
							fillColor: normalized.fillColor ?? '#ffffff',
							strokeColor: normalized.strokeColor || '#000000',
							strokeWidth: Number(normalized.strokeWidth) || 0,
							borderRadius: Number(normalized.borderRadius) || 0,
							opacity: normalized.opacity != null ? Number(normalized.opacity) : 1
						}
					: {}),
				...(type === 'label'
					? {
							text: String(normalized.text ?? 'Event Title'),
							fontFamily: normalized.fontFamily || '"Playfair Display", serif',
							fontSize: Number(normalized.fontSize) || 24,
							fontWeight: String(normalized.fontWeight || '700'),
							fontStyle: normalized.fontStyle === 'italic' ? 'italic' : 'normal',
							textColor: normalized.textColor || '#111827',
							textAlign: normalized.textAlign || 'center',
							lineHeight: Number(normalized.lineHeight) || 1.2,
							letterSpacing: Number(normalized.letterSpacing) || 0,
							opacity: normalized.opacity != null ? Number(normalized.opacity) : 1
						}
					: {}),
				...(raw.imageData ? { imageData: raw.imageData, role: normalized.role || 'graphic' } : {}),
				...(normalized.flipH ? { flipH: true } : {}),
				...(normalized.flipV ? { flipV: true } : {})
			};
		});

		return { kind: 'page', pageWidth, pageHeight, dpi, layers };
	}

	throw new Error('JSON must contain either `doc.pages` (.draft.json) or a `layers` array.');
}

/**
 * Schema prompt snippet users can copy into any AI chat for 1-shot template generation.
 */
export const AI_JSON_SCHEMA_PROMPT = `Generate a photobooth template layout as valid JSON matching this schema (100 units = 1 inch; 6x4 landscape = 600x400, 4x6 portrait = 400x600, 2x6 strip = 200x600):
{
  "pageWidth": 600,
  "pageHeight": 400,
  "dpi": 600,
  "layers": [
    { "type": "photo", "name": "Photo 1", "value": "1", "x": 30, "y": 20, "width": 540, "height": 300, "rotation": 0 },
    { "type": "shape", "name": "Bottom Bar", "shapeKind": "rect", "x": 0, "y": 330, "width": 600, "height": 70, "fillColor": "#08529d", "strokeColor": "#a5c8e9", "strokeWidth": 0, "borderRadius": 0, "opacity": 1 },
    { "type": "label", "name": "Title", "text": "Winter Wonderland\\nDec 11, 2026", "x": 40, "y": 335, "width": 520, "height": 60, "fontFamily": "Playfair Display", "fontSize": 24, "fontWeight": "700", "textColor": "#ffffff", "textAlign": "center", "lineHeight": 1.2 }
  ]
}
Layers are ordered bottom-to-top (first = background, last = foreground). Valid shapeKind: "rect" | "ellipse" | "line". Any Google Font name works in fontFamily.`;

/**
 * Register the deterministic `window.templateEditor` API and WebMCP tools
 * (supporting both `document.modelContext` in Chrome 150+ and `navigator.modelContext`).
 *
 * @param {{
 *   getState: () => any,
 *   listLayers: () => any[],
 *   updateLayer: (idOrName: string, patch: Record<string, any>) => any,
 *   addLayer: (spec: Record<string, any>) => any,
 *   deleteLayer: (idOrName: string) => any,
 *   reorderLayers: (orderedIds: string[]) => any,
 *   loadTemplateJson: (json: string | Record<string, any>) => any
 * }} api
 * @returns {() => void} cleanup function
 */
export function registerTemplateEditorBridge(api) {
	if (typeof window === 'undefined') return () => {};

	// 1. Expose deterministic window.templateEditor API
	// @ts-ignore - custom global API for WebMCP & browser automation
	window.templateEditor = api;

	// 2. Register WebMCP tools if supported by the browser (document.modelContext or navigator.modelContext)
	// @ts-ignore - experimental WebMCP browser API
	const modelContext = document?.modelContext || navigator?.modelContext;
	if (!modelContext || typeof modelContext.registerTool !== 'function') {
		return () => {
			// @ts-ignore
			if (window.templateEditor === api) delete window.templateEditor;
		};
	}

	const controller = new AbortController();

	const tools = [
		{
			name: 'get_template_state',
			title: 'Get Template State',
			description: 'Returns the active page dimensions, DPI, selected layer IDs, and all layers on the current photobooth template canvas.',
			inputSchema: { type: 'object', properties: {} },
			annotations: { readOnlyHint: true },
			execute: async () => JSON.stringify(api.getState())
		},
		{
			name: 'list_layers',
			title: 'List Canvas Layers',
			description: 'Lists every layer on the current photobooth template page in bottom-to-top z-order (id, name, type, x, y, width, height, rotation, fillColor, text, fontFamily, etc.).',
			inputSchema: { type: 'object', properties: {} },
			annotations: { readOnlyHint: true },
			execute: async () => JSON.stringify(api.listLayers())
		},
		{
			name: 'update_layer',
			title: 'Update Layer Properties',
			description: 'Updates properties of a layer (matched by id or case-insensitive name, e.g. "Circle" or "WINTER"). Supports x, y, width, height, rotation, visible, flipH, flipV, fillColor, strokeColor, strokeWidth, borderRadius, opacity, text, fontFamily, fontSize, fontWeight, fontStyle, textColor, textAlign, lineHeight, letterSpacing.',
			inputSchema: {
				type: 'object',
				properties: {
					id: { type: 'string', description: 'Layer id or name (e.g. "Circle", "Photo 1").' },
					patch: { type: 'object', description: 'Key/value properties to update on the layer.' }
				},
				required: ['id', 'patch']
			},
			execute: async (/** @type {any} */ input) =>
				JSON.stringify(api.updateLayer(input.id, input.patch))
		},
		{
			name: 'add_layer',
			title: 'Add Layer to Canvas',
			description: 'Adds a new photo, shape (rect/ellipse/line), static text (label with Google/system font), or pibooth footer text layer to the current page.',
			inputSchema: {
				type: 'object',
				properties: {
					type: { type: 'string', enum: ['photo', 'shape', 'label', 'text'] },
					name: { type: 'string' },
					value: { type: 'string', description: 'Photo number "1"-"4" or "footer_text1"/"footer_text2".' },
					x: { type: 'number' },
					y: { type: 'number' },
					width: { type: 'number' },
					height: { type: 'number' },
					rotation: { type: 'number' },
					shapeKind: { type: 'string', enum: ['rect', 'ellipse', 'line'] },
					fillColor: { type: 'string' },
					strokeColor: { type: 'string' },
					strokeWidth: { type: 'number' },
					borderRadius: { type: 'number' },
					opacity: { type: 'number' },
					text: { type: 'string' },
					fontFamily: { type: 'string' },
					fontSize: { type: 'number' },
					fontWeight: { type: 'string' },
					textColor: { type: 'string' },
					textAlign: { type: 'string', enum: ['left', 'center', 'right'] }
				},
				required: ['type']
			},
			execute: async (/** @type {any} */ input) => JSON.stringify(api.addLayer(input))
		},
		{
			name: 'delete_layer',
			title: 'Delete Layer',
			description: 'Removes a layer from the current page by id or name.',
			inputSchema: {
				type: 'object',
				properties: {
					id: { type: 'string', description: 'Layer id or name to delete.' }
				},
				required: ['id']
			},
			execute: async (/** @type {any} */ input) => JSON.stringify(api.deleteLayer(input.id))
		},
		{
			name: 'reorder_layers',
			title: 'Reorder Layers',
			description: 'Reorders the layers on the current page by providing an array of layer IDs from bottom (background) to top (foreground).',
			inputSchema: {
				type: 'object',
				properties: {
					orderedIds: {
						type: 'array',
						items: { type: 'string' },
						description: 'Layer IDs ordered from back to front.'
					}
				},
				required: ['orderedIds']
			},
			execute: async (/** @type {any} */ input) => JSON.stringify(api.reorderLayers(input.orderedIds))
		},
		{
			name: 'load_template_json',
			title: 'Load Template JSON',
			description: 'Loads a complete flat JSON template layout ({ pageWidth, pageHeight, dpi, layers }) or full .draft.json onto the canvas.',
			inputSchema: {
				type: 'object',
				properties: {
					json: { type: 'string', description: 'JSON string representing the template layout.' }
				},
				required: ['json']
			},
			execute: async (/** @type {any} */ input) => JSON.stringify(api.loadTemplateJson(input.json))
		}
	];

	for (const tool of tools) {
		try {
			Promise.resolve(modelContext.registerTool(tool, { signal: controller.signal })).catch(() => {
				// Ignore registration rejections on browsers with restricted tool permissions
			});
		} catch {
			// Ignore sync errors on non-standard implementations
		}
	}

	return () => {
		controller.abort();
		// @ts-ignore
		if (window.templateEditor === api) delete window.templateEditor;
	};
}
