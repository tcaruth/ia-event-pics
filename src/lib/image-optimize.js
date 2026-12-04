import { makeId } from './template-xml.js';

/**
 * Read a File as a PNG data URL, optionally downscaling to target print pixel dimensions
 * while preserving full alpha transparency.
 *
 * @param {File} file
 * @param {{ optimize?: boolean, maxWidth?: number, maxHeight?: number }} [options]
 * @returns {Promise<{ dataUrl: string, width: number, height: number, sizeKb: number }>}
 */
export async function readImageFileAsDataUrl(file, options = {}) {
	const optimize = options.optimize ?? true;
	const maxWidth = options.maxWidth ?? 1800;
	const maxHeight = options.maxHeight ?? 1800;

	const rawDataUrl = await new Promise((resolve, reject) => {
		const reader = new FileReader();
		reader.onload = () => resolve(String(reader.result || ''));
		reader.onerror = () => reject(new Error('Failed to read image file'));
		reader.readAsDataURL(file);
	});

	const img = await new Promise((resolve, reject) => {
		const el = new Image();
		el.onload = () => resolve(el);
		el.onerror = () => reject(new Error('Invalid image file'));
		el.src = rawDataUrl;
	});

	const origW = img.naturalWidth || img.width;
	const origH = img.naturalHeight || img.height;

	// If not optimizing and already a PNG, return as-is
	if (!optimize && file.type === 'image/png') {
		return {
			dataUrl: rawDataUrl,
			width: origW,
			height: origH,
			sizeKb: Math.round((rawDataUrl.length * 3) / 4 / 1024)
		};
	}

	// Calculate scaled dimensions keeping aspect ratio
	let targetW = origW;
	let targetH = origH;
	if (optimize && (origW > maxWidth || origH > maxHeight)) {
		const ratio = Math.min(maxWidth / origW, maxHeight / origH);
		targetW = Math.max(1, Math.round(origW * ratio));
		targetH = Math.max(1, Math.round(origH * ratio));
	}

	const canvas = document.createElement('canvas');
	canvas.width = targetW;
	canvas.height = targetH;
	const ctx = canvas.getContext('2d');
	if (!ctx) {
		return {
			dataUrl: rawDataUrl,
			width: origW,
			height: origH,
			sizeKb: Math.round((rawDataUrl.length * 3) / 4 / 1024)
		};
	}

	ctx.clearRect(0, 0, targetW, targetH);
	ctx.drawImage(img, 0, 0, targetW, targetH);

	const outDataUrl = canvas.toDataURL('image/png');
	return {
		dataUrl: outDataUrl,
		width: targetW,
		height: targetH,
		sizeKb: Math.round((outDataUrl.length * 3) / 4 / 1024)
	};
}

/**
 * Partition visible layers into contiguous z-order groups:
 * consecutive `image` and `shape` layers are grouped together so behind-photo and
 * in-front-of-photo graphics can be flattened independently without covering photos.
 *
 * @param {import('./template-xml.js').TemplateLayer[]} layers
 * @returns {Array<{ kind: 'images', layers: import('./template-xml.js').TemplateLayer[] } | { kind: 'other', layer: import('./template-xml.js').TemplateLayer }>}
 */
export function groupConsecutiveImageRuns(layers) {
	/** @type {Array<{ kind: 'images', layers: import('./template-xml.js').TemplateLayer[] } | { kind: 'other', layer: import('./template-xml.js').TemplateLayer }>} */
	const groups = [];

	for (const layer of layers) {
		if (layer.visible === false) continue;

		const isGraphic =
			(layer.type === 'image' && Boolean(layer.imageData)) ||
			layer.type === 'shape' ||
			layer.type === 'label';

		if (isGraphic) {
			const prev = groups[groups.length - 1];
			if (prev && prev.kind === 'images') {
				prev.layers.push(layer);
			} else {
				groups.push({ kind: 'images', layers: [layer] });
			}
		} else if (layer.type !== 'image') {
			groups.push({ kind: 'other', layer });
		}
	}

	return groups;
}

/**
 * Load an HTMLImageElement from a data URL or remote URL.
 * When `useCors` is true, fetches as a Blob with `cache: 'no-store'` to avoid
 * Chromium's cached non-CORS image response rejection when drawing to Canvas.
 * @param {string} src
 * @param {boolean} [useCors=false]
 * @returns {Promise<HTMLImageElement>}
 */
async function loadImage(src, useCors = false) {
	if (useCors && /^https?:\/\//i.test(src)) {
		const res = await fetch(src, { mode: 'cors', cache: 'no-store' });
		if (!res.ok) throw new Error(`Failed to fetch image (${res.status})`);
		const blob = await res.blob();
		const objectUrl = URL.createObjectURL(blob);
		try {
			return await new Promise((resolve, reject) => {
				const img = new Image();
				img.onload = () => resolve(img);
				img.onerror = () => reject(new Error('Failed to decode fetched image'));
				img.src = objectUrl;
			});
		} finally {
			URL.revokeObjectURL(objectUrl);
		}
	}

	return new Promise((resolve, reject) => {
		const img = new Image();
		if (useCors) {
			img.crossOrigin = 'anonymous';
		}
		img.onload = () => resolve(img);
		img.onerror = () => reject(new Error('Failed to decode layer image'));
		img.src = src;
	});
}

/**
 * Draw a rounded rectangle path centered at (0, 0).
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} x
 * @param {number} y
 * @param {number} w
 * @param {number} h
 * @param {number} r
 */
function roundedRectPath(ctx, x, y, w, h, r) {
	const radius = Math.max(0, Math.min(r, w / 2, h / 2));
	ctx.beginPath();
	ctx.moveTo(x + radius, y);
	ctx.lineTo(x + w - radius, y);
	ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
	ctx.lineTo(x + w, y + h - radius);
	ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
	ctx.lineTo(x + radius, y + h);
	ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
	ctx.lineTo(x, y + radius);
	ctx.quadraticCurveTo(x, y, x + radius, y);
	ctx.closePath();
}

/**
 * Draw a shape layer onto a 2D canvas context centered at (0, 0) with pixel dimensions (w, h).
 * @param {CanvasRenderingContext2D} ctx
 * @param {import('./template-xml.js').TemplateLayer} layer
 * @param {number} w
 * @param {number} h
 * @param {number} ppu
 */
function drawShapeCentered(ctx, layer, w, h, ppu) {
	const kind = layer.shapeKind || 'rect';
	const fill = layer.fillColor ?? '#ffffff';
	const stroke = layer.strokeColor || '';
	const strokeW = (layer.strokeWidth || 0) * ppu;
	const opacity = layer.opacity != null ? layer.opacity : 1;

	ctx.globalAlpha = Math.max(0, Math.min(1, opacity));

	if (kind === 'line') {
		ctx.beginPath();
		ctx.moveTo(-w / 2, 0);
		ctx.lineTo(w / 2, 0);
		ctx.strokeStyle = fill !== 'transparent' ? fill : stroke || '#ffffff';
		ctx.lineWidth = Math.max(1, h);
		ctx.lineCap = 'round';
		ctx.stroke();
		return;
	}

	const inset = strokeW > 0 ? strokeW / 2 : 0;
	const innerW = Math.max(1, w - inset * 2);
	const innerH = Math.max(1, h - inset * 2);

	if (kind === 'ellipse') {
		ctx.beginPath();
		ctx.ellipse(0, 0, innerW / 2, innerH / 2, 0, 0, Math.PI * 2);
		ctx.closePath();
	} else {
		const radius = (layer.borderRadius || 0) * ppu;
		roundedRectPath(ctx, -innerW / 2, -innerH / 2, innerW, innerH, radius);
	}

	if (fill && fill !== 'transparent') {
		ctx.fillStyle = fill;
		ctx.fill();
	}

	if (stroke && stroke !== 'transparent' && strokeW > 0) {
		ctx.strokeStyle = stroke;
		ctx.lineWidth = strokeW;
		ctx.stroke();
	}
}

/**
 * Rasterize a single shape layer into a standalone transparent PNG image layer
 * so pibooth-picture-template always renders it accurately even without flattening.
 *
 * @param {import('./template-xml.js').TemplateLayer} layer
 * @param {number} [ppu=3]
 * @returns {import('./template-xml.js').TemplateLayer}
 */
export function rasterizeShapeLayer(layer, ppu = 3) {
	const w = Math.max(1, Math.round(layer.width * ppu));
	const h = Math.max(1, Math.round(layer.height * ppu));
	const canvas = document.createElement('canvas');
	canvas.width = w;
	canvas.height = h;
	const ctx = canvas.getContext('2d');
	if (ctx) {
		ctx.clearRect(0, 0, w, h);
		ctx.save();
		ctx.translate(w / 2, h / 2);
		ctx.scale(layer.flipH ? -1 : 1, layer.flipV ? -1 : 1);
		drawShapeCentered(ctx, layer, w, h, ppu);
		ctx.restore();
	}

	return {
		id: layer.id,
		type: 'image',
		name: layer.name,
		value: '',
		x: layer.x,
		y: layer.y,
		width: layer.width,
		height: layer.height,
		rotation: layer.rotation || 0,
		visible: layer.visible,
		role: 'graphic',
		imageData: canvas.toDataURL('image/png')
	};
}

/**
 * Wrap a single paragraph of text to fit within `maxWidth` pixels on a 2D canvas context.
 * @param {CanvasRenderingContext2D} ctx
 * @param {string} paragraph
 * @param {number} maxWidth
 * @returns {string[]}
 */
function wrapParagraph(ctx, paragraph, maxWidth) {
	if (!paragraph) return [''];
	const words = paragraph.split(/\s+/);
	/** @type {string[]} */
	const lines = [];
	let current = words[0] || '';

	for (let i = 1; i < words.length; i++) {
		const test = `${current} ${words[i]}`;
		if (ctx.measureText(test).width <= maxWidth) {
			current = test;
		} else {
			lines.push(current);
			current = words[i];
		}
	}
	lines.push(current);
	return lines;
}

/**
 * Draw a static text (`label`) layer onto a 2D canvas context centered at (0, 0).
 * @param {CanvasRenderingContext2D} ctx
 * @param {import('./template-xml.js').TemplateLayer} layer
 * @param {number} w
 * @param {number} h
 * @param {number} ppu
 */
function drawLabelCentered(ctx, layer, w, h, ppu) {
	const rawText = layer.text ?? '';
	if (!rawText) return;

	const fontSizePx = (layer.fontSize || 24) * ppu;
	const fontWeight = layer.fontWeight || '400';
	const fontStyle = layer.fontStyle || 'normal';
	const fontFamily = layer.fontFamily || 'Inter, sans-serif';
	const lineHeightMult = layer.lineHeight || 1.2;
	const lineHeightPx = fontSizePx * lineHeightMult;
	const align = layer.textAlign || 'center';
	const opacity = layer.opacity != null ? layer.opacity : 1;

	ctx.globalAlpha = Math.max(0, Math.min(1, opacity));
	ctx.font = `${fontStyle} ${fontWeight} ${fontSizePx}px ${fontFamily}`;
	ctx.fillStyle = layer.textColor || '#111827';
	ctx.textBaseline = 'middle';
	ctx.textAlign = align;

	if ('letterSpacing' in ctx && layer.letterSpacing) {
		// @ts-ignore - letterSpacing is supported in modern Chromium/Firefox Canvas2D
		ctx.letterSpacing = `${layer.letterSpacing * ppu}px`;
	}

	const paragraphs = rawText.split('\n');
	/** @type {string[]} */
	const lines = [];
	for (const p of paragraphs) {
		lines.push(...wrapParagraph(ctx, p, Math.max(10, w)));
	}

	const totalH = lines.length * lineHeightPx;
	const startY = -totalH / 2 + lineHeightPx / 2;
	const drawX = align === 'left' ? -w / 2 : align === 'right' ? w / 2 : 0;

	for (let i = 0; i < lines.length; i++) {
		ctx.fillText(lines[i], drawX, startY + i * lineHeightPx);
	}
}

/**
 * Ensure any Google/web fonts used by label layers are loaded before rasterizing to PNG.
 * @param {import('./template-xml.js').TemplateLayer[]} layers
 */
async function ensureFontsReady(layers) {
	if (typeof document === 'undefined' || !document.fonts) return;
	const fontPromises = [];
	for (const l of layers) {
		if (l.type === 'label' && l.fontFamily) {
			const weight = l.fontWeight || '400';
			const style = l.fontStyle || 'normal';
			fontPromises.push(
				document.fonts.load(`${style} ${weight} 24px ${l.fontFamily}`).catch(() => {})
			);
		}
	}
	await Promise.all(fontPromises);
	await document.fonts.ready;
}

/**
 * Rasterize a static text (`label`) layer into a crisp transparent PNG image layer
 * so pibooth renders it without requiring any font files on the Raspberry Pi.
 *
 * @param {import('./template-xml.js').TemplateLayer} layer
 * @param {number} [ppu=3]
 * @returns {Promise<import('./template-xml.js').TemplateLayer>}
 */
export async function rasterizeLabelLayer(layer, ppu = 3) {
	await ensureFontsReady([layer]);
	const w = Math.max(1, Math.round(layer.width * ppu));
	const h = Math.max(1, Math.round(layer.height * ppu));
	const canvas = document.createElement('canvas');
	canvas.width = w;
	canvas.height = h;
	const ctx = canvas.getContext('2d');
	if (ctx) {
		ctx.clearRect(0, 0, w, h);
		ctx.save();
		ctx.translate(w / 2, h / 2);
		ctx.scale(layer.flipH ? -1 : 1, layer.flipV ? -1 : 1);
		drawLabelCentered(ctx, layer, w, h, ppu);
		ctx.restore();
	}

	return {
		id: layer.id,
		type: 'image',
		name: layer.name,
		value: '',
		x: layer.x,
		y: layer.y,
		width: layer.width,
		height: layer.height,
		rotation: layer.rotation || 0,
		visible: layer.visible,
		role: 'graphic',
		imageData: canvas.toDataURL('image/png')
	};
}

/**
 * Bake horizontal/vertical flips into a standalone image layer's PNG data URL
 * so pibooth renders the flipped graphic identically without relying on mxGraph flipH/flipV.
 *
 * @param {import('./template-xml.js').TemplateLayer} layer
 * @returns {Promise<import('./template-xml.js').TemplateLayer>}
 */
async function bakeFlippedImageLayer(layer) {
	if (!layer.imageData || (!layer.flipH && !layer.flipV)) return layer;
	const img = await loadImage(layer.imageData);
	const w = img.naturalWidth || img.width || 1;
	const h = img.naturalHeight || img.height || 1;
	const canvas = document.createElement('canvas');
	canvas.width = w;
	canvas.height = h;
	const ctx = canvas.getContext('2d');
	if (!ctx) return layer;

	ctx.clearRect(0, 0, w, h);
	ctx.save();
	ctx.translate(w / 2, h / 2);
	ctx.scale(layer.flipH ? -1 : 1, layer.flipV ? -1 : 1);
	ctx.drawImage(img, -w / 2, -h / 2, w, h);
	ctx.restore();

	return {
		...layer,
		imageData: canvas.toDataURL('image/png'),
		flipH: false,
		flipV: false
	};
}

/**
 * Flatten consecutive image & shape layers on a page into single full-canvas transparent PNGs
 * per z-group (e.g. 1 Background PNG behind photos + 1 Overlay PNG in front of photos).
 *
 * @param {import('./template-xml.js').TemplatePage} page
 * @param {{ pixelsPerUnit?: number }} [options] - Default 3 (300 DPI for 100 units/inch)
 * @returns {Promise<import('./template-xml.js').TemplatePage>}
 */
export async function flattenPageImages(page, options = {}) {
	const ppu = options.pixelsPerUnit ?? 3;
	const groups = groupConsecutiveImageRuns(page.layers);

	/** @type {import('./template-xml.js').TemplateLayer[]} */
	const nextLayers = [];
	let seenNonImage = false;

	for (const group of groups) {
		if (group.kind === 'other') {
			seenNonImage = true;
			nextLayers.push(group.layer);
			continue;
		}

		// Single already-full-bleed, unrotated, unflipped PNG image doesn't need re-compositing
		if (group.layers.length === 1 && group.layers[0].type === 'image') {
			const only = group.layers[0];
			const isFullBleed =
				only.x === 0 &&
				only.y === 0 &&
				Math.abs(only.width - page.pageWidth) <= 1 &&
				Math.abs(only.height - page.pageHeight) <= 1 &&
				!only.rotation &&
				!only.flipH &&
				!only.flipV;
			if (isFullBleed) {
				nextLayers.push(only);
				continue;
			}
		}

		// Composite all image/shape layers in this z-group onto a single transparent canvas
		const canvas = document.createElement('canvas');
		canvas.width = Math.round(page.pageWidth * ppu);
		canvas.height = Math.round(page.pageHeight * ppu);
		const ctx = canvas.getContext('2d');
		if (!ctx) {
			nextLayers.push(...group.layers);
			continue;
		}

		ctx.clearRect(0, 0, canvas.width, canvas.height);
		await ensureFontsReady(group.layers);

		for (const layer of group.layers) {
			const cx = (layer.x + layer.width / 2) * ppu;
			const cy = (layer.y + layer.height / 2) * ppu;
			const w = layer.width * ppu;
			const h = layer.height * ppu;

			ctx.save();
			ctx.translate(cx, cy);
			if (layer.rotation) {
				ctx.rotate((layer.rotation * Math.PI) / 180);
			}
			if (layer.flipH || layer.flipV) {
				ctx.scale(layer.flipH ? -1 : 1, layer.flipV ? -1 : 1);
			}
			if (layer.type === 'shape') {
				drawShapeCentered(ctx, layer, w, h, ppu);
			} else if (layer.type === 'label') {
				drawLabelCentered(ctx, layer, w, h, ppu);
			} else if (layer.imageData) {
				const img = await loadImage(layer.imageData);
				ctx.drawImage(img, -w / 2, -h / 2, w, h);
			}
			ctx.restore();
		}

		const role = seenNonImage ? 'overlay' : 'background';
		nextLayers.push({
			id: makeId('flat'),
			type: 'image',
			name: role === 'background' ? 'Background' : 'Overlay',
			value: '',
			x: 0,
			y: 0,
			width: page.pageWidth,
			height: page.pageHeight,
			rotation: 0,
			visible: true,
			role,
			imageData: canvas.toDataURL('image/png')
		});
	}

	return {
		...page,
		layers: nextLayers
	};
}

/**
 * Prepare a TemplateDoc for XML export/save:
 * - If `flatten` is true, merges consecutive image & shape runs per active page.
 * - If `flatten` is false, rasterizes any vector `shape` layers into standalone PNGs
 *   so pibooth renders them cleanly while keeping other image layers separate.
 *
 * @param {import('./template-xml.js').TemplateDoc} doc
 * @param {{ flatten?: boolean }} [options]
 * @returns {Promise<import('./template-xml.js').TemplateDoc>}
 */
export async function prepareTemplateDocForExport(doc, options = {}) {
	if (options.flatten) {
		const pages = await Promise.all(
			doc.pages.map((page) => (page.active ? flattenPageImages(page) : Promise.resolve(page)))
		);
		return { ...doc, pages };
	}

	const pages = await Promise.all(
		doc.pages.map(async (page) => {
			const needsTransform = page.layers.some(
				(l) =>
					l.type === 'shape' ||
					l.type === 'label' ||
					(l.type === 'image' && (l.flipH || l.flipV))
			);
			if (!needsTransform) return page;
			const nextLayers = await Promise.all(
				page.layers.map((layer) => {
					if (layer.type === 'shape') return Promise.resolve(rasterizeShapeLayer(layer));
					if (layer.type === 'label') return rasterizeLabelLayer(layer);
					if (layer.type === 'image' && (layer.flipH || layer.flipV)) {
						return bakeFlippedImageLayer(layer);
					}
					return Promise.resolve(layer);
				})
			);
			return { ...page, layers: nextLayers };
		})
	);

	return { ...doc, pages };
}

/**
 * Draw an image with CSS `object-fit: cover` center-cropping inside (-w/2, -h/2, w, h).
 * @param {CanvasRenderingContext2D} ctx
 * @param {HTMLImageElement} img
 * @param {number} w
 * @param {number} h
 */
function drawImageCoverCentered(ctx, img, w, h) {
	const imgW = img.naturalWidth || img.width || 1;
	const imgH = img.naturalHeight || img.height || 1;
	const targetAspect = w / h;
	const imgAspect = imgW / imgH;

	let sx = 0;
	let sy = 0;
	let sw = imgW;
	let sh = imgH;

	if (imgAspect > targetAspect) {
		sw = imgH * targetAspect;
		sx = (imgW - sw) / 2;
	} else {
		sh = imgW / targetAspect;
		sy = (imgH - sh) / 2;
	}

	ctx.drawImage(img, sx, sy, sw, sh, -w / 2, -h / 2, w, h);
}

/**
 * Render a clean, print-cropped customer proof PNG Blob of the current page
 * (cropped to the 0.1" safe print area by default so it closely matches physical dye-sub output,
 * with no selection handles or guides).
 *
 * @param {import('./template-xml.js').TemplatePage} page
 * @param {{
 *   samplePhotos?: Array<{ url: string }>,
 *   samplePhotoOffset?: number,
 *   showSamplePhotos?: boolean,
 *   pixelsPerUnit?: number,
 *   safeMargin?: number
 * }} [options]
 * @returns {Promise<Blob>}
 */
export async function renderPageProofBlob(page, options = {}) {
	const ppu = options.pixelsPerUnit ?? 2; // Crisp resolution for email proofs
	const safeMargin = options.safeMargin ?? 10; // 0.1" inset matching the canvas safe-margin guide
	const samplePhotos = options.samplePhotos || [];
	const samplePhotoOffset = options.samplePhotoOffset || 0;
	const showSamplePhotos = options.showSamplePhotos ?? true;

	await ensureFontsReady(page.layers);

	const cropW = Math.max(20, page.pageWidth - safeMargin * 2);
	const cropH = Math.max(20, page.pageHeight - safeMargin * 2);
	const canvas = document.createElement('canvas');
	canvas.width = Math.round(cropW * ppu);
	canvas.height = Math.round(cropH * ppu);
	const ctx = canvas.getContext('2d');
	if (!ctx) throw new Error('Could not initialize canvas for proof rendering');

	// White print paper base
	ctx.fillStyle = '#ffffff';
	ctx.fillRect(0, 0, canvas.width, canvas.height);

	// Shift coordinate origin by -safeMargin so only the safe print area is captured
	ctx.save();
	ctx.translate(-safeMargin * ppu, -safeMargin * ppu);

	for (const layer of page.layers) {
		if (layer.visible === false) continue;

		const cx = (layer.x + layer.width / 2) * ppu;
		const cy = (layer.y + layer.height / 2) * ppu;
		const w = layer.width * ppu;
		const h = layer.height * ppu;

		ctx.save();
		ctx.translate(cx, cy);
		if (layer.rotation) {
			ctx.rotate((layer.rotation * Math.PI) / 180);
		}
		if (layer.flipH || layer.flipV) {
			ctx.scale(layer.flipH ? -1 : 1, layer.flipV ? -1 : 1);
		}

		if (layer.type === 'image' && layer.imageData) {
			const img = await loadImage(layer.imageData);
			ctx.drawImage(img, -w / 2, -h / 2, w, h);
		} else if (layer.type === 'shape') {
			drawShapeCentered(ctx, layer, w, h, ppu);
		} else if (layer.type === 'label') {
			drawLabelCentered(ctx, layer, w, h, ppu);
		} else if (layer.type === 'photo') {
			let drawnSample = false;
			if (showSamplePhotos && samplePhotos.length > 0) {
				const num = Math.max(1, parseInt(layer.value, 10) || 1);
				const idx = (num - 1 + samplePhotoOffset) % samplePhotos.length;
				const sample = samplePhotos[idx];
				if (sample?.url) {
					try {
						const img = await loadImage(sample.url, true);
						drawImageCoverCentered(ctx, img, w, h);
						drawnSample = true;
					} catch {
						// Fallback to clean placeholder if remote image fails CORS
					}
				}
			}
			if (!drawnSample) {
				ctx.fillStyle = '#111827';
				ctx.fillRect(-w / 2, -h / 2, w, h);
				ctx.fillStyle = '#f8fafc';
				ctx.font = `700 ${Math.round(Math.min(w, h) * 0.28)}px Inter, sans-serif`;
				ctx.textAlign = 'center';
				ctx.textBaseline = 'middle';
				ctx.fillText(layer.value || '1', 0, 0);
			}
		} else if (layer.type === 'text') {
			ctx.strokeStyle = '#0f172a';
			ctx.lineWidth = Math.max(1, ppu);
			ctx.setLineDash([4 * ppu, 4 * ppu]);
			ctx.strokeRect(-w / 2, -h / 2, w, h);
			ctx.setLineDash([]);
			ctx.fillStyle = '#0f172a';
			ctx.font = `600 ${Math.round(12 * ppu)}px monospace`;
			ctx.textAlign = 'center';
			ctx.textBaseline = 'middle';
			ctx.fillText(layer.value || 'footer_text1', 0, 0);
		}

		ctx.restore();
	}

	ctx.restore();

	return await new Promise((resolve, reject) => {
		canvas.toBlob((blob) => {
			if (blob) resolve(blob);
			else reject(new Error('Failed to encode proof PNG'));
		}, 'image/png');
	});
}
