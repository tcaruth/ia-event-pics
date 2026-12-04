<script>
	import TemplateCanvas from '$lib/components/TemplateCanvas.svelte';
	import TemplateLibraryModal from '$lib/components/TemplateLibraryModal.svelte';
	import {
		createBlankTemplateDoc,
		parseTemplateXml,
		serializeTemplateXml,
		getActiveCaptureCounts,
		makeId
	} from '$lib/template-xml.js';
	import { TEMPLATE_PRESETS, applyPresetToDoc } from '$lib/template-presets.js';
	import {
		readImageFileAsDataUrl,
		prepareTemplateDocForExport,
		renderPageProofBlob
	} from '$lib/image-optimize.js';
	import {
		saveTemplateDraft,
		loadTemplateDraft,
		serializeDraftFile,
		parseDraftFile
	} from '$lib/template-draft.js';
	import {
		summarizeLayer,
		normalizeLayerPatch,
		parseFlexibleTemplateJson,
		registerTemplateEditorBridge
	} from '$lib/template-webmcp.js';

	let { data } = $props();

	// Initialize with the most common layout (2x6 3-photo strip, branding at bottom)
	function createInitialDoc() {
		const blank = createBlankTemplateDoc();
		const defaultPreset = TEMPLATE_PRESETS[0];
		return applyPresetToDoc(blank, defaultPreset);
	}

	const initial = createInitialDoc();
	let doc = $state(initial.doc);
	let currentPageIndex = $state(initial.pageIndex);
	let selectedLayerIds = $state(/** @type {string[]} */ ([]));

	// Editor UI state
	let showSamplePhotos = $state(true);
	let samplePhotoOffset = $state(0);
	let samplePhotos = $state(/** @type {Array<{ id: string, name: string, url: string, eventTitle?: string }>} */ ([]));
	let loadingSamples = $state(false);
	let showGuides = $state(true);
	let snapToGrid = $state(true);
	let clipOverflow = $state(false);
	let optimizeImages = $state(true);
	let flattenOnExport = $state(false);
	let zoom = $state(1);
	let panX = $state(0);
	let panY = $state(0);

	function resetView() {
		zoom = 1;
		panX = 0;
		panY = 0;
	}

	// Modals & notifications
	let libraryOpen = $state(false);
	let pagesMenuOpen = $state(false);
	let saveModalOpen = $state(false);
	let guideOpen = $state(false);
	let pendingXmlDrop = $state(/** @type {File | null} */ (null));
	let dragOverKind = $state(/** @type {null | 'image' | 'xml' | 'any'} */ (null));
	let dragDepth = $state(0);
	let draggedLayerId = $state(/** @type {string | null} */ (null));
	let dropTargetLayerId = $state(/** @type {string | null} */ (null));
	let dropTargetPos = $state(/** @type {'above' | 'below'} */ ('above'));
	let loadingEventId = $state(/** @type {string | null} */ (null));
	let saving = $state(false);
	let copyingProof = $state(false);
	let toast = $state(/** @type {{ type: 'success' | 'error' | 'info', message: string } | null} */ (null));

	// Sanity target event & draft state
	let eventsList = $state(/** @type {any[]} */ ([]));
	let targetEventId = $state('');
	let templateFilename = $state('picture_template.xml');
	let syncCaptures = $state(true);
	let saveMode = $state(/** @type {'draft' | 'publish'} */ ('draft'));
	let draftLabel = $state('Option 1');
	let activeDraftKey = $state(''); // '' = create new draft; otherwise overwrite selected draft
	let alsoSaveDraftOnPublish = $state(true);
	let sourceLabel = $state('2×6 Strip — Branding at Bottom');
	let draftReady = $state(false);

	let selectedTargetEvent = $derived(eventsList.find((e) => e._id === targetEventId) || null);

	$effect(() => {
		if (eventsList.length === 0 && data.events?.length) {
			eventsList = data.events;
		}
	});

	$effect(() => {
		if (typeof window !== 'undefined' && eventsList.length) {
			const queryEventId = new URLSearchParams(window.location.search).get('event');
			if (queryEventId && eventsList.some((e) => e._id === queryEventId)) {
				targetEventId = queryEventId;
				return;
			}
		}
		if (!targetEventId && eventsList.length) {
			targetEventId = eventsList[0]._id;
		}
	});

	$effect(() => {
		if (samplePhotos.length === 0 && data.samplePhotos?.length) {
			samplePhotos = data.samplePhotos;
		}
	});

	async function loadFreshSamplePhotos() {
		loadingSamples = true;
		try {
			const exclude = samplePhotos.map((p) => p.id).join(',');
			const res = await fetch(`/admin/templates/api/sample-photos?exclude=${encodeURIComponent(exclude)}`);
			if (!res.ok) throw new Error(`HTTP ${res.status}`);
			const payload = await res.json();
			if (Array.isArray(payload.samplePhotos) && payload.samplePhotos.length > 0) {
				samplePhotos = payload.samplePhotos;
				samplePhotoOffset = 0;
				showSamplePhotos = true;
			} else {
				showToast('info', 'No additional raw sample photos found in Sanity.');
			}
		} catch (err) {
			showToast('error', `Could not load new photos: ${/** @type {Error} */ (err).message}`);
		} finally {
			loadingSamples = false;
		}
	}

	// Restore any in-progress draft on mount
	$effect(() => {
		if (typeof window === 'undefined' || draftReady) return;
		loadTemplateDraft().then((draft) => {
			if (draft) {
				doc = draft.doc;
				currentPageIndex = Math.max(0, Math.min(7, draft.currentPageIndex ?? 2));
				sourceLabel = draft.sourceLabel || sourceLabel;
				templateFilename = draft.templateFilename || templateFilename;
				if (draft.targetEventId) targetEventId = draft.targetEventId;
				flattenOnExport = Boolean(draft.flattenOnExport);
				showToast('info', 'Resumed your last in-progress template');
			}
			draftReady = true;
		});
	});

	// Auto-save draft (debounced) whenever template state changes
	$effect(() => {
		if (!draftReady) return;
		const snapshot = {
			doc,
			currentPageIndex,
			sourceLabel,
			templateFilename,
			targetEventId,
			flattenOnExport,
			savedAt: Date.now()
		};
		const timer = setTimeout(() => {
			saveTemplateDraft(snapshot);
		}, 400);
		return () => clearTimeout(timer);
	});

	// Ctrl/Cmd + scroll wheel zooms the canvas (unlimited zoom-in) instead of the browser page
	$effect(() => {
		if (typeof window === 'undefined') return;
		/** @param {WheelEvent} e */
		function onWheel(e) {
			if (!e.ctrlKey && !e.metaKey) return;
			e.preventDefault();
			const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
			zoom = Math.max(0.15, Math.round(zoom * factor * 100) / 100);
		}
		window.addEventListener('wheel', onWheel, { passive: false });
		return () => window.removeEventListener('wheel', onWheel);
	});

	/**
	 * Resolve a layer on the current page by exact id or case-insensitive name.
	 * @param {string} idOrName
	 */
	function findLayerByIdOrName(idOrName) {
		if (!idOrName) return null;
		const exact = currentPage.layers.find((l) => l.id === idOrName);
		if (exact) return exact;
		const lower = idOrName.trim().toLowerCase();
		return currentPage.layers.find((l) => (l.name || '').trim().toLowerCase() === lower) || null;
	}

	/**
	 * Load either a full .draft.json or a flat single-page AI JSON layout onto the canvas.
	 * @param {string | Record<string, any>} input
	 */
	function handleLoadTemplateJson(input) {
		const res = parseFlexibleTemplateJson(input);
		if (res.kind === 'full') {
			doc = res.draft.doc;
			currentPageIndex = Math.max(0, Math.min(7, res.draft.currentPageIndex ?? 2));
			selectedLayerIds = [];
			sourceLabel = res.draft.sourceLabel || 'Imported JSON Draft';
			templateFilename = res.draft.templateFilename || templateFilename;
			libraryOpen = false;
			showToast('success', 'Loaded full JSON draft');
			return { ok: true, mode: 'full', pageIndex: currentPageIndex };
		}

		updateCurrentPage((page) => ({
			...page,
			pageWidth: res.pageWidth,
			pageHeight: res.pageHeight,
			orientation: res.pageWidth > res.pageHeight ? 'landscape' : 'portrait',
			dpi: res.dpi,
			active: true,
			layers: res.layers
		}));
		selectedLayerIds = [];
		sourceLabel = 'AI / JSON Layout';
		libraryOpen = false;
		showToast('success', `Loaded JSON layout (${res.layers.length} layers)`);
		return { ok: true, mode: 'page', layerCount: res.layers.length };
	}

	// Register WebMCP (document.modelContext / navigator.modelContext) + window.templateEditor API
	$effect(() => {
		return registerTemplateEditorBridge({
			getState: () => ({
				pageIndex: currentPageIndex,
				pageName: currentPage.name,
				pageWidth: currentPage.pageWidth,
				pageHeight: currentPage.pageHeight,
				dpi: currentPage.dpi,
				selectedLayerIds,
				activePages: activePages.map(({ page, idx }) => ({
					index: idx,
					name: page.name,
					size: `${page.pageWidth}x${page.pageHeight}`,
					captures: page.captures
				})),
				layers: currentPage.layers.map((l, idx) => summarizeLayer(l, idx))
			}),
			listLayers: () => currentPage.layers.map((l, idx) => summarizeLayer(l, idx)),
			updateLayer: (idOrName, rawPatch) => {
				const target = findLayerByIdOrName(idOrName);
				if (!target) return { ok: false, error: `Layer "${idOrName}" not found` };
				const patch = normalizeLayerPatch(rawPatch, target.type);
				if (patch.fontFamily) ensureGoogleFontLoaded(patch.fontFamily);
				updateLayer(target.id, patch);
				const updated = { ...target, ...patch };
				return { ok: true, layer: summarizeLayer(updated, currentPage.layers.findIndex((l) => l.id === target.id)) };
			},
			addLayer: (spec) => {
				const parsed = parseFlexibleTemplateJson({
					pageWidth: currentPage.pageWidth,
					pageHeight: currentPage.pageHeight,
					dpi: currentPage.dpi,
					layers: [spec]
				});
				if (parsed.kind !== 'page' || !parsed.layers[0]) {
					return { ok: false, error: 'Invalid layer specification' };
				}
				const newLayer = parsed.layers[0];
				if (newLayer.type === 'label' && newLayer.fontFamily) {
					ensureGoogleFontLoaded(newLayer.fontFamily);
				}
				updateCurrentPage((page) => ({
					...page,
					active: true,
					layers: [...page.layers, newLayer]
				}));
				selectedLayerIds = [newLayer.id];
				return { ok: true, layer: summarizeLayer(newLayer, currentPage.layers.length - 1) };
			},
			deleteLayer: (idOrName) => {
				const target = findLayerByIdOrName(idOrName);
				if (!target) return { ok: false, error: `Layer "${idOrName}" not found` };
				deleteLayer(target.id);
				return { ok: true, deletedId: target.id, name: target.name };
			},
			reorderLayers: (orderedIds) => {
				if (!Array.isArray(orderedIds)) return { ok: false, error: 'orderedIds must be an array' };
				updateCurrentPage((page) => {
					const byId = new Map(page.layers.map((l) => [l.id, l]));
					const reordered = [];
					const used = new Set();
					for (const id of orderedIds) {
						const layer = byId.get(id);
						if (layer && !used.has(id)) {
							reordered.push(layer);
							used.add(id);
						}
					}
					for (const layer of page.layers) {
						if (!used.has(layer.id)) reordered.push(layer);
					}
					return { ...page, active: true, layers: reordered };
				});
				return { ok: true, layers: currentPage.layers.map((l, idx) => summarizeLayer(l, idx)) };
			},
			loadTemplateJson: (json) => handleLoadTemplateJson(json)
		});
	});

	// Hidden file inputs for image uploads
	/** @type {HTMLInputElement | null} */
	let imageInput = $state(null);
	/** @type {HTMLInputElement | null} */
	let replaceImgInput = $state(null);

	let currentPage = $derived(doc.pages[currentPageIndex]);
	let activePages = $derived(
		doc.pages
			.map((p, idx) => ({ page: p, idx }))
			.filter((entry) => entry.page.active)
	);
	let selectedSet = $derived(new Set(selectedLayerIds));
	let selectedLayers = $derived(
		(currentPage?.layers || []).filter((l) => selectedSet.has(l.id))
	);
	let selectedLayer = $derived(selectedLayers.length === 1 ? selectedLayers[0] : null);
	let multiSelectionBounds = $derived.by(() => {
		if (selectedLayers.length < 2) return null;
		let minX = Infinity;
		let minY = Infinity;
		let maxX = -Infinity;
		let maxY = -Infinity;
		for (const l of selectedLayers) {
			minX = Math.min(minX, l.x);
			minY = Math.min(minY, l.y);
			maxX = Math.max(maxX, l.x + l.width);
			maxY = Math.max(maxY, l.y + l.height);
		}
		return {
			x: Math.round(minX),
			y: Math.round(minY),
			width: Math.max(10, Math.round(maxX - minX)),
			height: Math.max(10, Math.round(maxY - minY))
		};
	});
	let activeCaptureCounts = $derived(getActiveCaptureCounts(doc));

	/** @param {'success' | 'error' | 'info'} type @param {string} message */
	function showToast(type, message) {
		toast = { type, message };
		setTimeout(() => {
			if (toast?.message === message) toast = null;
		}, 4000);
	}

	/**
	 * Mutate current page safely.
	 * @param {(page: import('$lib/template-xml.js').TemplatePage) => import('$lib/template-xml.js').TemplatePage} updater
	 */
	function updateCurrentPage(updater) {
		doc = {
			...doc,
			pages: doc.pages.map((p, i) => (i === currentPageIndex ? updater(p) : p))
		};
	}

	/**
	 * Update a single layer on the current page.
	 * @param {string} layerId
	 * @param {Partial<import('$lib/template-xml.js').TemplateLayer>} patch
	 */
	function updateLayer(layerId, patch) {
		updateCurrentPage((page) => ({
			...page,
			active: true,
			layers: page.layers.map((l) => (l.id === layerId ? { ...l, ...patch } : l))
		}));
	}

	/**
	 * Batch-update multiple layers on the current page in one state update.
	 * @param {Array<{ id: string, patch: Partial<import('$lib/template-xml.js').TemplateLayer> }>} updates
	 */
	function updateLayers(updates) {
		if (!updates.length) return;
		const map = new Map(updates.map((u) => [u.id, u.patch]));
		updateCurrentPage((page) => ({
			...page,
			active: true,
			layers: page.layers.map((l) => {
				const patch = map.get(l.id);
				return patch ? { ...l, ...patch } : l;
			})
		}));
	}

	/** @param {string} layerId */
	function deleteLayer(layerId) {
		updateCurrentPage((page) => ({
			...page,
			layers: page.layers.filter((l) => l.id !== layerId)
		}));
		selectedLayerIds = selectedLayerIds.filter((id) => id !== layerId);
	}

	function deleteSelectedLayers() {
		if (selectedLayerIds.length === 0) return;
		const delSet = new Set(selectedLayerIds);
		updateCurrentPage((page) => ({
			...page,
			layers: page.layers.filter((l) => !delSet.has(l.id))
		}));
		selectedLayerIds = [];
	}

	/** @param {string} layerId @param {MouseEvent | KeyboardEvent} [e] */
	function handleSelectLayerFromList(layerId, e) {
		const isToggle = Boolean(e && (e.shiftKey || e.ctrlKey || e.metaKey));
		if (isToggle) {
			if (selectedSet.has(layerId)) {
				selectedLayerIds = selectedLayerIds.filter((id) => id !== layerId);
			} else {
				selectedLayerIds = [...selectedLayerIds, layerId];
			}
		} else {
			selectedLayerIds = [layerId];
		}
	}

	function duplicateSelectedLayers() {
		if (selectedLayers.length === 0) return;
		const clones = selectedLayers.map((orig) => ({
			...orig,
			id: makeId(orig.type === 'photo' ? 'ph' : orig.type === 'text' ? 'tx' : orig.type === 'shape' ? 'shp' : orig.type === 'label' ? 'lbl' : 'img'),
			name: `${orig.name} Copy`,
			x: orig.x + 15,
			y: orig.y + 15
		}));
		updateCurrentPage((page) => ({
			...page,
			active: true,
			layers: [...page.layers, ...clones]
		}));
		selectedLayerIds = clones.map((c) => c.id);
	}

	/** Shift all selected layers by (dx, dy) */
	/** @param {number} dx @param {number} dy */
	function shiftSelectedLayers(dx, dy) {
		updateLayers(
			selectedLayers.map((l) => ({
				id: l.id,
				patch: { x: l.x + dx, y: l.y + dy }
			}))
		);
	}

	/** Scale all selected layers to a new group width/height */
	/** @param {number} nextW @param {number} nextH */
	function scaleSelectedGroup(nextW, nextH) {
		if (!multiSelectionBounds) return;
		const sx = Math.max(10, nextW) / multiSelectionBounds.width;
		const sy = Math.max(10, nextH) / multiSelectionBounds.height;
		const fontScale = (sx + sy) / 2;
		updateLayers(
			selectedLayers.map((l) => {
				/** @type {Partial<import('$lib/template-xml.js').TemplateLayer>} */
				const patch = {
					x: Math.round(multiSelectionBounds.x + (l.x - multiSelectionBounds.x) * sx),
					y: Math.round(multiSelectionBounds.y + (l.y - multiSelectionBounds.y) * sy),
					width: Math.max(8, Math.round(l.width * sx)),
					height: Math.max(4, Math.round(l.height * sy))
				};
				if (l.type === 'label' && l.fontSize) {
					patch.fontSize = Math.max(6, Math.round(l.fontSize * fontScale));
				}
				return { id: l.id, patch };
			})
		);
	}

	/** Rotate all selected layers around their shared group center by deltaDeg */
	/** @param {number} deltaDeg */
	function rotateSelectedGroup(deltaDeg) {
		if (!multiSelectionBounds) return;
		const rad = (deltaDeg * Math.PI) / 180;
		const cos = Math.cos(rad);
		const sin = Math.sin(rad);
		const gcx = multiSelectionBounds.x + multiSelectionBounds.width / 2;
		const gcy = multiSelectionBounds.y + multiSelectionBounds.height / 2;
		updateLayers(
			selectedLayers.map((l) => {
				const icx = l.x + l.width / 2 - gcx;
				const icy = l.y + l.height / 2 - gcy;
				const rx = icx * cos - icy * sin + gcx;
				const ry = icx * sin + icy * cos + gcy;
				let rot = Math.round((l.rotation || 0) + deltaDeg);
				while (rot > 180) rot -= 360;
				while (rot < -180) rot += 360;
				return {
					id: l.id,
					patch: {
						x: Math.round(rx - l.width / 2),
						y: Math.round(ry - l.height / 2),
						rotation: rot
					}
				};
			})
		);
	}

	/** Align selected layers to each other */
	/** @param {'left' | 'centerH' | 'right' | 'top' | 'centerV' | 'bottom'} mode */
	function alignSelectedLayers(mode) {
		if (!multiSelectionBounds) return;
		const b = multiSelectionBounds;
		updateLayers(
			selectedLayers.map((l) => {
				if (mode === 'left') return { id: l.id, patch: { x: b.x } };
				if (mode === 'centerH') return { id: l.id, patch: { x: Math.round(b.x + (b.width - l.width) / 2) } };
				if (mode === 'right') return { id: l.id, patch: { x: Math.round(b.x + b.width - l.width) } };
				if (mode === 'top') return { id: l.id, patch: { y: b.y } };
				if (mode === 'centerV') return { id: l.id, patch: { y: Math.round(b.y + (b.height - l.height) / 2) } };
				return { id: l.id, patch: { y: Math.round(b.y + b.height - l.height) } };
			})
		);
	}

	/** Evenly distribute 3+ selected layers along an axis */
	/** @param {'horizontal' | 'vertical'} axis */
	function distributeSelectedLayers(axis) {
		if (selectedLayers.length < 3) return;
		const sorted = [...selectedLayers].sort((a, b) => (axis === 'horizontal' ? a.x - b.x : a.y - b.y));
		const first = sorted[0];
		const last = sorted[sorted.length - 1];

		if (axis === 'horizontal') {
			const totalWidth = sorted.reduce((acc, l) => acc + l.width, 0);
			const span = last.x + last.width - first.x;
			const gap = (span - totalWidth) / (sorted.length - 1);
			let cursor = first.x;
			updateLayers(
				sorted.map((l) => {
					const x = Math.round(cursor);
					cursor += l.width + gap;
					return { id: l.id, patch: { x } };
				})
			);
		} else {
			const totalHeight = sorted.reduce((acc, l) => acc + l.height, 0);
			const span = last.y + last.height - first.y;
			const gap = (span - totalHeight) / (sorted.length - 1);
			let cursor = first.y;
			updateLayers(
				sorted.map((l) => {
					const y = Math.round(cursor);
					cursor += l.height + gap;
					return { id: l.id, patch: { y } };
				})
			);
		}
	}

	/**
	 * Reorder layers via drag-and-drop in the visual (top-to-bottom = front-to-back) list.
	 * @param {string} sourceId
	 * @param {string} targetId
	 * @param {'above' | 'below'} position
	 */
	function reorderLayerVisual(sourceId, targetId, position) {
		if (!sourceId || !targetId || sourceId === targetId) return;
		updateCurrentPage((page) => {
			// Work in visual order (front-most first)
			const visual = [...page.layers].reverse();
			const fromIdx = visual.findIndex((l) => l.id === sourceId);
			if (fromIdx === -1) return page;
			const [moved] = visual.splice(fromIdx, 1);
			const targetIdx = visual.findIndex((l) => l.id === targetId);
			if (targetIdx === -1) return page;
			const insertAt = position === 'above' ? targetIdx : targetIdx + 1;
			visual.splice(insertAt, 0, moved);
			return { ...page, layers: visual.reverse() };
		});
	}

	/** @param {DragEvent} e @param {string} layerId */
	function handleLayerDragStart(e, layerId) {
		draggedLayerId = layerId;
		if (e.dataTransfer) {
			e.dataTransfer.effectAllowed = 'move';
			e.dataTransfer.setData('text/plain', layerId);
		}
	}

	/** @param {DragEvent} e @param {string} layerId */
	function handleLayerDragOver(e, layerId) {
		if (!draggedLayerId || draggedLayerId === layerId) return;
		e.preventDefault();
		if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
		const rect = /** @type {HTMLElement} */ (e.currentTarget).getBoundingClientRect();
		const midY = rect.top + rect.height / 2;
		dropTargetLayerId = layerId;
		dropTargetPos = e.clientY < midY ? 'above' : 'below';
	}

	/** @param {DragEvent} e @param {string} layerId */
	function handleLayerDrop(e, layerId) {
		if (!draggedLayerId) return;
		e.preventDefault();
		e.stopPropagation();
		reorderLayerVisual(draggedLayerId, layerId, dropTargetPos);
		draggedLayerId = null;
		dropTargetLayerId = null;
	}

	function handleLayerDragEnd() {
		draggedLayerId = null;
		dropTargetLayerId = null;
	}

	/** @param {string} layerId */
	function duplicateLayer(layerId) {
		const orig = currentPage.layers.find((l) => l.id === layerId);
		if (!orig) return;
		const nextId = makeId(orig.type === 'photo' ? 'ph' : orig.type === 'text' ? 'tx' : 'img');
		let nextValue = orig.value;
		let nextName = `${orig.name} Copy`;

		if (orig.type === 'photo') {
			const usedNums = new Set(currentPage.layers.filter((l) => l.type === 'photo').map((l) => Number(l.value)));
			const nextNum = [1, 2, 3, 4].find((n) => !usedNums.has(n)) || Math.min(4, Number(orig.value) + 1);
			nextValue = String(nextNum);
			nextName = `Photo ${nextNum}`;
		}

		const clone = {
			...orig,
			id: nextId,
			name: nextName,
			value: nextValue,
			x: orig.x + 15,
			y: orig.y + 15
		};

		updateCurrentPage((page) => ({
			...page,
			active: true,
			layers: [...page.layers, clone]
		}));
		selectedLayerIds = [nextId];
	}

	function addPhotoSlot() {
		const existingPhotos = currentPage.layers.filter((l) => l.type === 'photo');
		const usedNums = new Set(existingPhotos.map((l) => Number(l.value)));
		const nextNum = [1, 2, 3, 4].find((n) => !usedNums.has(n)) || 1;

		const defaultW = currentPage.pageWidth <= 250 ? 180 : 240;
		const defaultH = Math.round(defaultW / 1.5);
		const x = Math.round((currentPage.pageWidth - defaultW) / 2);
		const y = Math.min(
			currentPage.pageHeight - defaultH - 10,
			15 + existingPhotos.length * (defaultH + 12)
		);

		const newLayer = {
			id: makeId('ph'),
			type: /** @type {'photo'} */ ('photo'),
			name: `Photo ${nextNum}`,
			value: String(nextNum),
			x,
			y: Math.max(10, y),
			width: defaultW,
			height: defaultH,
			rotation: 0,
			visible: true,
			lockAspect: true
		};

		// Insert photo before any top overlay layers
		updateCurrentPage((page) => {
			const firstOverlayIdx = page.layers.findIndex((l) => l.type === 'image' && l.role === 'overlay');
			const nextLayers = [...page.layers];
			if (firstOverlayIdx === -1) {
				nextLayers.push(newLayer);
			} else {
				nextLayers.splice(firstOverlayIdx, 0, newLayer);
			}
			return { ...page, active: true, layers: nextLayers };
		});
		selectedLayerIds = [newLayer.id];
	}

	const FONT_GROUPS = [
		{
			label: 'Script & Wedding (Google)',
			google: true,
			fonts: ['Great Vibes', 'Alex Brush', 'Dancing Script', 'Pacifico', 'Sacramento']
		},
		{
			label: 'Serif (Google)',
			google: true,
			fonts: ['Playfair Display', 'Cormorant Garamond', 'Cinzel', 'Lora', 'Merriweather']
		},
		{
			label: 'Modern Sans & Display (Google)',
			google: true,
			fonts: ['Inter', 'Montserrat', 'Plus Jakarta Sans', 'Outfit', 'Oswald', 'Bebas Neue', 'Bungee']
		},
		{
			label: 'System Fonts',
			google: false,
			fonts: ['Georgia', 'Times New Roman', 'Arial', 'Helvetica', 'Trebuchet MS', 'Courier New']
		}
	];

	const SYSTEM_FONTS = new Set(
		FONT_GROUPS.filter((g) => !g.google).flatMap((g) => g.fonts.map((f) => f.toLowerCase()))
	);
	const loadedGoogleFonts = new Set();
	let customGoogleFont = $state('');

	/**
	 * Dynamically load a Google Font stylesheet into <head> if not a system font.
	 * @param {string} [fontFamily]
	 */
	function ensureGoogleFontLoaded(fontFamily) {
		if (typeof document === 'undefined' || !fontFamily) return;
		const clean = fontFamily.split(',')[0].replace(/['"]/g, '').trim();
		if (!clean || SYSTEM_FONTS.has(clean.toLowerCase()) || loadedGoogleFonts.has(clean)) return;

		loadedGoogleFonts.add(clean);
		const encoded = encodeURIComponent(clean).replace(/%20/g, '+');
		const link = document.createElement('link');
		link.rel = 'stylesheet';
		link.href = `https://fonts.googleapis.com/css2?family=${encoded}:ital,wght@0,400;0,600;0,700;0,800;1,400;1,700&display=swap`;
		document.head.appendChild(link);
	}

	// Automatically load any Google Fonts referenced by label layers (e.g. after restoring a draft)
	$effect(() => {
		for (const page of doc.pages) {
			for (const layer of page.layers) {
				if (layer.type === 'label' && layer.fontFamily) {
					ensureGoogleFontLoaded(layer.fontFamily);
				}
			}
		}
	});

	const SHAPE_SWATCHES = [
		{ label: 'White', color: '#ffffff' },
		{ label: 'Cream', color: '#faf8f5' },
		{ label: 'Black', color: '#000000' },
		{ label: 'Navy', color: '#0f172a' },
		{ label: 'Gold', color: '#d4af37' },
		{ label: 'None', color: 'transparent' }
	];

	let supportsEyeDropper = $derived(typeof window !== 'undefined' && 'EyeDropper' in window);

	/**
	 * Launch the browser's native EyeDropper API to sample any color on screen.
	 * @param {'fillColor' | 'strokeColor' | 'textColor'} field
	 */
	async function pickColorWithEyeDropper(field) {
		if (!selectedLayer || !supportsEyeDropper) return;
		try {
			// @ts-ignore - EyeDropper is available in Chromium browsers
			const dropper = new window.EyeDropper();
			const result = await dropper.open();
			if (result?.sRGBHex) {
				updateLayer(selectedLayer.id, { [field]: result.sRGBHex });
			}
		} catch {
			// User cancelled eyedropper (Escape) — ignore silently
		}
	}

	function addStaticTextLayer() {
		const w = Math.round(currentPage.pageWidth * 0.85);
		const h = 60;
		const defaultFont = 'Playfair Display';
		ensureGoogleFontLoaded(defaultFont);
		const newLayer = {
			id: makeId('lbl'),
			type: /** @type {'label'} */ ('label'),
			name: 'Event Title',
			value: '',
			x: Math.round((currentPage.pageWidth - w) / 2),
			y: Math.max(10, currentPage.pageHeight - h - 25),
			width: w,
			height: h,
			rotation: 0,
			visible: true,
			text: 'Event Title\n2026',
			fontFamily: `"${defaultFont}", serif`,
			fontSize: 22,
			fontWeight: '700',
			fontStyle: /** @type {'normal'} */ ('normal'),
			textColor: '#111827',
			textAlign: /** @type {'center'} */ ('center'),
			lineHeight: 1.2,
			letterSpacing: 0,
			opacity: 1
		};
		updateCurrentPage((page) => ({
			...page,
			active: true,
			layers: [...page.layers, newLayer]
		}));
		selectedLayerIds = [newLayer.id];
	}

	/**
	 * Format a font name into a CSS font-family string and load it if Google Font.
	 * @param {string} fontName
	 */
	function applyFontFamily(fontName) {
		if (!selectedLayer || !fontName.trim()) return;
		const clean = fontName.trim();
		ensureGoogleFontLoaded(clean);
		const fallback = clean.toLowerCase().includes('serif') || clean === 'Georgia' || clean === 'Times New Roman'
			? 'serif'
			: 'sans-serif';
		updateLayer(selectedLayer.id, { fontFamily: `"${clean}", ${fallback}` });
	}

	/** @param {string} [fontFamily] */
	function extractPrimaryFontName(fontFamily) {
		if (!fontFamily) return 'Inter';
		return fontFamily.split(',')[0].replace(/['"]/g, '').trim();
	}

	function addShapeLayer() {
		const shapeCount = currentPage.layers.filter((l) => l.type === 'shape').length;
		const w = Math.round(currentPage.pageWidth * 0.85);
		const h = Math.round(currentPage.pageHeight * 0.16);
		const newLayer = {
			id: makeId('shp'),
			type: /** @type {'shape'} */ ('shape'),
			name: shapeCount > 0 ? `Rectangle ${shapeCount + 1}` : 'Rectangle',
			value: '',
			x: Math.round((currentPage.pageWidth - w) / 2),
			y: Math.round((currentPage.pageHeight - h) / 2),
			width: w,
			height: h,
			rotation: 0,
			visible: true,
			shapeKind: /** @type {'rect'} */ ('rect'),
			fillColor: '#ffffff',
			strokeColor: '#000000',
			strokeWidth: 0,
			borderRadius: 0,
			opacity: 1
		};
		updateCurrentPage((page) => ({
			...page,
			active: true,
			layers: [...page.layers, newLayer]
		}));
		selectedLayerIds = [newLayer.id];
	}

	function addTextSlot() {
		const has1 = currentPage.layers.some((l) => l.value === 'footer_text1');
		const val = has1 ? 'footer_text2' : 'footer_text1';
		const w = Math.round(currentPage.pageWidth * 0.85);
		const h = 45;
		const newLayer = {
			id: makeId('tx'),
			type: /** @type {'text'} */ ('text'),
			name: val === 'footer_text1' ? 'Footer Text 1' : 'Footer Text 2',
			value: val,
			x: Math.round((currentPage.pageWidth - w) / 2),
			y: currentPage.pageHeight - h - 15,
			width: w,
			height: h,
			rotation: 0,
			visible: true
		};
		updateCurrentPage((page) => ({
			...page,
			active: true,
			layers: [...page.layers, newLayer]
		}));
		selectedLayerIds = [newLayer.id];
	}

	/**
	 * Add an uploaded or dropped image file as a new layer.
	 * Auto-fits full-bleed if its aspect ratio matches the page; otherwise preserves natural aspect ratio.
	 * @param {File} file
	 */
	async function addImageFile(file) {
		try {
			const targetMaxW = Math.round(currentPage.pageWidth * 3); // 300 DPI print crispness
			const targetMaxH = Math.round(currentPage.pageHeight * 3);
			const result = await readImageFileAsDataUrl(file, {
				optimize: optimizeImages,
				maxWidth: Math.max(targetMaxW, 1200),
				maxHeight: Math.max(targetMaxH, 1200)
			});

			const pageAspect = currentPage.pageWidth / currentPage.pageHeight;
			const imgAspect = result.height > 0 ? result.width / result.height : pageAspect;
			const matchesPageAspect = Math.abs(imgAspect - pageAspect) / pageAspect <= 0.06;

			let width = currentPage.pageWidth;
			let height = currentPage.pageHeight;
			let x = 0;
			let y = 0;
			/** @type {'overlay' | 'graphic'} */
			let role = 'overlay';

			if (!matchesPageAspect) {
				role = 'graphic';
				const maxGraphicW = Math.round(currentPage.pageWidth * 0.65);
				const maxGraphicH = Math.round(currentPage.pageHeight * 0.65);
				width = maxGraphicW;
				height = Math.round(width / imgAspect);
				if (height > maxGraphicH) {
					height = maxGraphicH;
					width = Math.round(height * imgAspect);
				}
				x = Math.round((currentPage.pageWidth - width) / 2);
				y = Math.round((currentPage.pageHeight - height) / 2);
			}

			const cleanName = file.name.replace(/\.[^.]+$/, '') || 'Image';
			const newLayer = {
				id: makeId('img'),
				type: /** @type {'image'} */ ('image'),
				name: cleanName,
				value: '',
				x,
				y,
				width,
				height,
				rotation: 0,
				visible: true,
				imageData: result.dataUrl,
				role
			};

			updateCurrentPage((page) => ({
				...page,
				active: true,
				layers: [...page.layers, newLayer]
			}));

			selectedLayerIds = [newLayer.id];
			showToast('success', `Added "${newLayer.name}" (${result.sizeKb} KB)`);
		} catch (err) {
			showToast('error', /** @type {Error} */ (err).message || 'Could not load image');
		}
	}

	/** @param {Event} e */
	async function handleImageInputChange(e) {
		const input = /** @type {HTMLInputElement} */ (e.currentTarget);
		const files = Array.from(input.files || []);
		input.value = '';
		for (const file of files) {
			await addImageFile(file);
		}
	}

	/** Global drag-and-drop handlers for images, editable drafts (.json), & XML files */
	/** @param {DragEvent} e */
	function handleWindowDragEnter(e) {
		if (!e.dataTransfer?.types?.includes('Files')) return;
		e.preventDefault();
		dragDepth += 1;
		const items = Array.from(e.dataTransfer.items || []);
		const hasProject = items.some(
			(it) => it.type === 'text/xml' || it.type === 'application/xml' || it.type === 'application/json'
		);
		const hasImg = items.some((it) => it.type.startsWith('image/'));
		dragOverKind = hasProject ? 'xml' : hasImg ? 'image' : 'any';
	}

	/** @param {DragEvent} e */
	function handleWindowDragOver(e) {
		if (!e.dataTransfer?.types?.includes('Files')) return;
		e.preventDefault();
	}

	/** @param {DragEvent} e */
	function handleWindowDragLeave(e) {
		if (!e.dataTransfer?.types?.includes('Files')) return;
		dragDepth = Math.max(0, dragDepth - 1);
		if (dragDepth === 0) {
			dragOverKind = null;
		}
	}

	/** @param {DragEvent} e */
	async function handleWindowDrop(e) {
		if (!e.dataTransfer?.files?.length) return;
		e.preventDefault();
		dragDepth = 0;
		dragOverKind = null;

		const files = Array.from(e.dataTransfer.files);
		const projectFile = files.find((f) => /\.(xml|json)$/i.test(f.name));
		if (projectFile) {
			pendingXmlDrop = projectFile;
			return;
		}

		const imageFiles = files.filter((f) => f.type.startsWith('image/') || /\.(png|jpe?g|webp|svg)$/i.test(f.name));
		if (imageFiles.length > 0) {
			for (const imgFile of imageFiles) {
				await addImageFile(imgFile);
			}
			return;
		}

		showToast('error', 'Unsupported file type. Drop an image, .draft.json, or .xml template.');
	}

	async function confirmPendingXmlDrop() {
		if (!pendingXmlDrop) return;
		const file = pendingXmlDrop;
		pendingXmlDrop = null;
		await handleImportXmlFile(file);
	}

	/** @param {Event} e */
	async function handleReplaceSelectedImage(e) {
		if (!selectedLayer || selectedLayer.type !== 'image') return;
		const input = /** @type {HTMLInputElement} */ (e.currentTarget);
		const file = input.files?.[0];
		if (!file) return;
		input.value = '';

		try {
			const targetMaxW = Math.round(currentPage.pageWidth * 3);
			const targetMaxH = Math.round(currentPage.pageHeight * 3);
			const result = await readImageFileAsDataUrl(file, {
				optimize: optimizeImages,
				maxWidth: Math.max(targetMaxW, 1200),
				maxHeight: Math.max(targetMaxH, 1200)
			});
			updateLayer(selectedLayer.id, { imageData: result.dataUrl });
			showToast('success', `Replaced image (${result.sizeKb} KB)`);
		} catch (err) {
			showToast('error', /** @type {Error} */ (err).message || 'Could not replace image');
		}
	}

	/** @param {number} w @param {number} h */
	function setCanvasSize(w, h) {
		updateCurrentPage((page) => ({
			...page,
			pageWidth: w,
			pageHeight: h,
			orientation: w > h ? 'landscape' : 'portrait',
			active: true
		}));
	}

	/** @param {import('$lib/template-presets.js').TemplatePreset} preset @param {'new' | 'add'} mode */
	function handleApplyPreset(preset, mode) {
		const baseDoc = mode === 'new' ? createBlankTemplateDoc() : doc;
		const applied = applyPresetToDoc(baseDoc, preset, { preserveImages: mode === 'add' });
		doc = applied.doc;
		currentPageIndex = applied.pageIndex;
		selectedLayerIds = [];
		if (mode === 'new') {
			sourceLabel = preset.name;
		}
		libraryOpen = false;
		showToast('info', `Loaded "${preset.name}"`);
	}

	/** @param {string} eventId @param {string} [draftKey] */
	async function handleCloneEvent(eventId, draftKey) {
		loadingEventId = draftKey ? `${eventId}:${draftKey}` : eventId;
		try {
			const qs = new URLSearchParams({ eventId });
			if (draftKey) qs.set('draftKey', draftKey);
			const res = await fetch(`/admin/templates/api/event-template?${qs.toString()}`);
			if (!res.ok) {
				const errText = await res.text();
				throw new Error(errText || `HTTP ${res.status}`);
			}
			const payload = await res.json();

			if (payload.kind === 'draft' && payload.draftJson) {
				const draft = parseDraftFile(payload.draftJson);
				doc = draft.doc;
				currentPageIndex = Math.max(0, Math.min(7, draft.currentPageIndex ?? 2));
				selectedLayerIds = [];
				targetEventId = payload.eventId;
				activeDraftKey = payload.draftKey || '';
				draftLabel = payload.draftLabel || 'Option 1';
				sourceLabel = `${payload.title} — ${draftLabel}`;
				templateFilename = draft.templateFilename || 'picture_template.xml';
				flattenOnExport = Boolean(draft.flattenOnExport);
				libraryOpen = false;
				showToast('success', `Opened editable draft "${draftLabel}" from ${payload.title}`);
				return;
			}

			const parsed = parseTemplateXml(payload.xml);
			doc = parsed;
			const firstActive = parsed.pages.findIndex((p) => p.active);
			currentPageIndex = firstActive >= 0 ? firstActive : 2;
			selectedLayerIds = [];
			targetEventId = payload.eventId;
			activeDraftKey = '';
			sourceLabel = `Cloned from ${payload.title}`;
			templateFilename = payload.filename || 'picture_template.xml';
			libraryOpen = false;
			showToast('success', `Loaded XML template from "${payload.title}"`);
		} catch (err) {
			showToast('error', `Could not load event template: ${/** @type {Error} */ (err).message}`);
		} finally {
			loadingEventId = null;
		}
	}

	/** @param {File} file */
	async function handleImportXmlFile(file) {
		try {
			const text = await file.text();
			if (file.name.toLowerCase().endsWith('.json')) {
				const draft = parseDraftFile(text);
				doc = draft.doc;
				currentPageIndex = Math.max(0, Math.min(7, draft.currentPageIndex ?? 2));
				selectedLayerIds = [];
				sourceLabel = file.name.replace(/\.draft\.json$/i, '').replace(/\.json$/i, '');
				templateFilename = draft.templateFilename || 'picture_template.xml';
				if (draft.targetEventId) targetEventId = draft.targetEventId;
				flattenOnExport = Boolean(draft.flattenOnExport);
				libraryOpen = false;
				showToast('success', `Opened editable draft "${file.name}"`);
				return;
			}

			const parsed = parseTemplateXml(text);
			doc = parsed;
			const firstActive = parsed.pages.findIndex((p) => p.active);
			currentPageIndex = firstActive >= 0 ? firstActive : 2;
			selectedLayerIds = [];
			sourceLabel = file.name;
			templateFilename = file.name;
			libraryOpen = false;
			showToast('success', `Imported ${file.name}`);
		} catch (err) {
			showToast('error', `Failed to open file: ${/** @type {Error} */ (err).message}`);
		}
	}

	async function handleCopyProof() {
		copyingProof = true;
		try {
			const blob = await renderPageProofBlob(currentPage, {
				samplePhotos,
				samplePhotoOffset,
				showSamplePhotos
			});

			if (typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
				await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
				showToast('success', 'Proof copied to clipboard — paste straight into an email!');
			} else {
				// Fallback: download proof PNG if Clipboard API is unavailable
				const url = URL.createObjectURL(blob);
				const a = document.createElement('a');
				a.href = url;
				a.download = `${(templateFilename || 'template').replace(/\.xml$/i, '')}-proof.png`;
				a.click();
				URL.revokeObjectURL(url);
				showToast('info', 'Clipboard image copy unavailable — downloaded proof PNG instead.');
			}
		} catch (err) {
			showToast('error', `Could not create proof: ${/** @type {Error} */ (err).message}`);
		} finally {
			copyingProof = false;
		}
	}

	function handleDownloadDraft() {
		try {
			const json = serializeDraftFile({
				doc,
				currentPageIndex,
				sourceLabel,
				templateFilename,
				targetEventId,
				flattenOnExport,
				savedAt: Date.now()
			});
			const baseName = (templateFilename || 'template')
				.replace(/\.xml$/i, '')
				.replace(/\.draft\.json$/i, '')
				.replace(/\.json$/i, '');
			const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
			const url = URL.createObjectURL(blob);
			const a = document.createElement('a');
			a.href = url;
			a.download = `${baseName}.draft.json`;
			a.click();
			URL.revokeObjectURL(url);
			showToast('success', `Saved editable draft "${a.download}"`);
		} catch (err) {
			showToast('error', `Could not save draft: ${/** @type {Error} */ (err).message}`);
		}
	}

	async function handleDownloadXml() {
		try {
			const exportDoc = await prepareTemplateDocForExport(doc, { flatten: flattenOnExport });
			const xml = serializeTemplateXml(exportDoc);
			const blob = new Blob([xml], { type: 'application/xml;charset=utf-8' });
			const url = URL.createObjectURL(blob);
			const a = document.createElement('a');
			a.href = url;
			a.download = templateFilename.endsWith('.xml') ? templateFilename : `${templateFilename}.xml`;
			a.click();
			URL.revokeObjectURL(url);
			showToast('success', `Downloaded ${a.download}${flattenOnExport ? ' (flattened)' : ''}`);
		} catch (err) {
			showToast('error', `Export failed: ${/** @type {Error} */ (err).message}`);
		}
	}

	/** Helper to update local eventsList after saving a draft or publishing XML */
	/** @param {string} eventId @param {{ draft?: any, publishedXml?: { filename: string, captures?: number[] } }} update */
	function updateLocalEventRecord(eventId, update) {
		eventsList = eventsList.map((ev) => {
			if (ev._id !== eventId) return ev;
			const next = { ...ev };
			if (update.draft) {
				const prevDrafts = Array.isArray(ev.templateDrafts) ? ev.templateDrafts : [];
				const idx = prevDrafts.findIndex((/** @type {any} */ d) => d._key === update.draft._key);
				next.templateDrafts =
					idx >= 0
						? prevDrafts.map((/** @type {any} */ d, /** @type {number} */ i) =>
								i === idx ? update.draft : d
							)
						: [...prevDrafts, update.draft];
			}
			if (update.publishedXml) {
				next.hasTemplate = true;
				next.templateFilename = update.publishedXml.filename;
				if (update.publishedXml.captures) next.captures = update.publishedXml.captures;
			}
			return next;
		});
	}

	async function handleSaveToSanity() {
		if (!targetEventId) {
			showToast('error', 'Please select a Sanity event first.');
			return;
		}
		saving = true;
		try {
			const ev = eventsList.find((e) => e._id === targetEventId);
			const draftJson = serializeDraftFile({
				doc,
				currentPageIndex,
				sourceLabel,
				templateFilename,
				targetEventId,
				flattenOnExport,
				savedAt: Date.now()
			});

			if (saveMode === 'draft') {
				const res = await fetch('/admin/templates/api/save', {
					method: 'POST',
					headers: { 'Content-Type': 'application/json' },
					body: JSON.stringify({
						mode: 'draft',
						eventId: targetEventId,
						draftJson,
						draftLabel: draftLabel.trim() || 'Draft',
						draftKey: activeDraftKey || undefined
					})
				});
				if (!res.ok) {
					const errText = await res.text();
					throw new Error(errText || `HTTP ${res.status}`);
				}
				const result = await res.json();
				if (result.draft) {
					activeDraftKey = result.draft._key;
					sourceLabel = `${ev?.title || 'Event'} — ${result.draft.label}`;
					updateLocalEventRecord(targetEventId, { draft: result.draft });
				}
				saveModalOpen = false;
				showToast('success', `Saved draft "${result.draft?.label || draftLabel}" to "${ev?.title || 'Event'}"!`);
				return;
			}

			// Publish final baked XML to event.template
			const exportDoc = await prepareTemplateDocForExport(doc, { flatten: flattenOnExport });
			const xml = serializeTemplateXml(exportDoc);
			const res = await fetch('/admin/templates/api/save', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					mode: 'xml',
					eventId: targetEventId,
					xml,
					filename: templateFilename,
					captures: activeCaptureCounts,
					syncCaptures
				})
			});
			if (!res.ok) {
				const errText = await res.text();
				throw new Error(errText || `HTTP ${res.status}`);
			}
			const xmlResult = await res.json();
			updateLocalEventRecord(targetEventId, {
				publishedXml: { filename: xmlResult.filename, captures: xmlResult.captures }
			});

			// Optionally also store an editable draft copy in a separate request (keeps payloads lean)
			if (alsoSaveDraftOnPublish) {
				const draftRes = await fetch('/admin/templates/api/save', {
					method: 'POST',
					headers: { 'Content-Type': 'application/json' },
					body: JSON.stringify({
						mode: 'draft',
						eventId: targetEventId,
						draftJson,
						draftLabel: draftLabel.trim() || 'Final (Editable)',
						draftKey: activeDraftKey || undefined
					})
				});
				if (draftRes.ok) {
					const draftResult = await draftRes.json();
					if (draftResult.draft) {
						activeDraftKey = draftResult.draft._key;
						updateLocalEventRecord(targetEventId, { draft: draftResult.draft });
					}
				}
			}

			saveModalOpen = false;
			showToast(
				'success',
				`Published XML to "${ev?.title || 'Event'}"${flattenOnExport ? ' (flattened)' : ''}!`
			);
		} catch (err) {
			showToast('error', `Save failed: ${/** @type {Error} */ (err).message}`);
		} finally {
			saving = false;
		}
	}

	/** @param {number} pageIdx */
	function togglePageActive(pageIdx) {
		const isCurrentlyActive = doc.pages[pageIdx].active;
		// Always keep at least one active page
		if (isCurrentlyActive && activePages.length <= 1) return;

		doc = {
			...doc,
			pages: doc.pages.map((p, i) => (i === pageIdx ? { ...p, active: !p.active } : p))
		};
		if (!isCurrentlyActive) {
			currentPageIndex = pageIdx;
			selectedLayerIds = [];
		} else if (currentPageIndex === pageIdx) {
			const fallback = doc.pages.findIndex((p) => p.active);
			currentPageIndex = fallback >= 0 ? fallback : 0;
			selectedLayerIds = [];
		}
	}

	/** Keyboard shortcuts for zooming, nudging, and deleting */
	/** @param {KeyboardEvent} e */
	function handleKeydown(e) {
		const tag = /** @type {HTMLElement} */ (e.target)?.tagName;
		const inInput = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';

		// Ctrl/Cmd + / - / 0 for canvas zoom
		if (e.ctrlKey || e.metaKey) {
			if (e.key === '=' || e.key === '+') {
				e.preventDefault();
				zoom = Math.round(zoom * 1.15 * 100) / 100;
				return;
			}
			if (e.key === '-') {
				e.preventDefault();
				zoom = Math.max(0.15, Math.round((zoom / 1.15) * 100) / 100);
				return;
			}
			if (e.key === '0') {
				e.preventDefault();
				resetView();
				return;
			}
			if (e.key.toLowerCase() === 'a' && !inInput) {
				e.preventDefault();
				selectedLayerIds = currentPage.layers.filter((l) => l.visible !== false).map((l) => l.id);
				return;
			}
		}

		if (selectedLayers.length === 0 || inInput) return;

		const step = e.shiftKey ? 10 : 1;
		if (e.key === 'ArrowLeft') {
			e.preventDefault();
			shiftSelectedLayers(-step, 0);
		} else if (e.key === 'ArrowRight') {
			e.preventDefault();
			shiftSelectedLayers(step, 0);
		} else if (e.key === 'ArrowUp') {
			e.preventDefault();
			shiftSelectedLayers(0, -step);
		} else if (e.key === 'ArrowDown') {
			e.preventDefault();
			shiftSelectedLayers(0, step);
		} else if (e.key === 'Delete' || e.key === 'Backspace') {
			e.preventDefault();
			deleteSelectedLayers();
		} else if (e.key === 'Escape') {
			selectedLayerIds = [];
		}
	}

	/** Quick alignment helpers */
	function alignCenterH() {
		if (!selectedLayer) return;
		updateLayer(selectedLayer.id, {
			x: Math.round((currentPage.pageWidth - selectedLayer.width) / 2)
		});
	}

	function alignCenterV() {
		if (!selectedLayer) return;
		updateLayer(selectedLayer.id, {
			y: Math.round((currentPage.pageHeight - selectedLayer.height) / 2)
		});
	}

	function fitToCanvas() {
		if (!selectedLayer) return;
		updateLayer(selectedLayer.id, {
			x: 0,
			y: 0,
			width: currentPage.pageWidth,
			height: currentPage.pageHeight,
			rotation: 0
		});
	}

	function snapTo32Ratio() {
		if (!selectedLayer) return;
		updateLayer(selectedLayer.id, {
			height: Math.round(selectedLayer.width / 1.5),
			lockAspect: true
		});
	}

	/** Helper for layer size in KB */
	/** @param {string} [dataUrl] */
	function estimateKb(dataUrl) {
		if (!dataUrl) return 0;
		return Math.round((dataUrl.length * 3) / 4 / 1024);
	}
</script>

<svelte:window
	onkeydown={handleKeydown}
	ondragenter={handleWindowDragEnter}
	ondragover={handleWindowDragOver}
	ondragleave={handleWindowDragLeave}
	ondrop={handleWindowDrop}
/>

<svelte:head>
	<title>Photo Template Builder — IA Event Pics</title>
</svelte:head>

<!-- Hidden file inputs -->
<input bind:this={imageInput} type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" multiple hidden onchange={handleImageInputChange} />
<input bind:this={replaceImgInput} type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" hidden onchange={handleReplaceSelectedImage} />

<div class="studio-shell">
	<!-- TOP BAR -->
	<header class="topbar">
		<div class="topbar-left">
			<a href="/admin" class="logo-mark" title="Back to Master Admin Hub" aria-label="Back to Master Admin Hub">
				<span class="material-symbols-outlined">dashboard_customize</span>
			</a>
			<div class="title-block">
				<span class="app-title">Template Builder</span>
				<span class="source-pill" title="Current template source">{sourceLabel}</span>
			</div>

			<button class="btn-secondary" onclick={() => (libraryOpen = true)}>
				<span class="material-symbols-outlined">collections_bookmark</span>
				Presets & Past Events
			</button>
		</div>

		<!-- Layout Selector: Pick Layouts -> Switch / Edit Active -->
		<div class="page-tabs">
			<div class="pages-dropdown-wrap">
				<button
					class="page-tab add-tab"
					class:open={pagesMenuOpen}
					onclick={() => (pagesMenuOpen = !pagesMenuOpen)}
					title="Choose which print sizes & photo counts this event uses"
				>
					<span class="material-symbols-outlined">tune</span>
					<span>Layouts ({activePages.length})</span>
					<span class="material-symbols-outlined caret">expand_more</span>
				</button>

				{#if pagesMenuOpen}
					<!-- svelte-ignore a11y_click_events_have_key_events -->
					<!-- svelte-ignore a11y_no_static_element_interactions -->
					<div class="dropdown-backdrop" onclick={() => (pagesMenuOpen = false)}></div>
					<div class="pages-popover">
						<div class="popover-title">Event Print Layouts</div>
						<p class="popover-hint">Check the 1–2 layouts this event uses, then click one to edit it. Unused pages are auto-filled for pibooth.</p>
						{#each doc.pages as p, idx}
							<div class="popover-row" class:current-row={idx === currentPageIndex}>
								<label class="popover-check">
									<input
										type="checkbox"
										checked={p.active}
										onchange={() => togglePageActive(idx)}
									/>
									<span>
										<strong>{p.pageWidth / 100}×{p.pageHeight / 100}″</strong> — {p.captures} {p.captures === 1 ? 'Photo' : 'Photos'}
										<small>({p.name})</small>
									</span>
								</label>
								<button
									class="edit-link"
									onclick={() => {
										if (!p.active) togglePageActive(idx);
										currentPageIndex = idx;
										selectedLayerIds = [];
										pagesMenuOpen = false;
									}}
								>
									{idx === currentPageIndex ? 'Editing' : 'Edit'}
								</button>
							</div>
						{/each}
					</div>
				{/if}
			</div>

			<span class="crumb-sep" aria-hidden="true">/</span>

			{#each activePages as { page, idx }}
				<button
					class="page-tab"
					class:active={idx === currentPageIndex}
					onclick={() => {
						currentPageIndex = idx;
						selectedLayerIds = [];
					}}
				>
					<span>{page.pageWidth / 100}×{page.pageHeight / 100}″</span>
					<span class="tab-cap">{page.captures}p</span>
				</button>
			{/each}
		</div>

		<!-- Right Actions -->
		<div class="topbar-right">
			<div class="toggle-group">
				<button
					class="icon-toggle"
					class:active={showSamplePhotos}
					onclick={() => (showSamplePhotos = !showSamplePhotos)}
					title="Toggle real Sanity sample photos"
				>
					<span class="material-symbols-outlined">photo_library</span>
				</button>
				<button
					class="icon-toggle"
					class:active={showGuides}
					onclick={() => (showGuides = !showGuides)}
					title="Toggle grid & print-safe guides"
				>
					<span class="material-symbols-outlined">grid_on</span>
				</button>
				<button
					class="icon-toggle"
					class:active={snapToGrid}
					onclick={() => (snapToGrid = !snapToGrid)}
					title="Snap to grid & center guides (hold Alt to bypass)"
					aria-label="Snap to grid and center guides"
				>
					<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
						<path d="M6 15V4h4v11a2 2 0 1 0 4 0V4h4v11a6 6 0 0 1-12 0Z" />
						<path d="M6 8h4" />
						<path d="M14 8h4" />
					</svg>
				</button>
				<button
					class="icon-toggle"
					class:active={clipOverflow}
					onclick={() => (clipOverflow = !clipOverflow)}
					title="Clip overhanging layers to print edge"
					aria-label="Clip overhanging layers to print edge"
				>
					<span class="material-symbols-outlined">crop</span>
				</button>
			</div>

			<button class="btn-secondary" onclick={() => (guideOpen = true)} title="Step-by-step refresher guide">
				<span class="material-symbols-outlined">help</span>
				Guide
			</button>

			<button
				class="btn-secondary"
				disabled={copyingProof}
				onclick={handleCopyProof}
				title="Copy a clean proof image cropped to the 0.1″ print-safe area to paste into an email"
			>
				<span class="material-symbols-outlined">content_copy</span>
				{copyingProof ? 'Copying...' : 'Copy Proof'}
			</button>

			<button
				class="btn-secondary"
				onclick={handleDownloadDraft}
				title="Download editable draft (.draft.json) keeping all fonts, shapes, and layers"
			>
				<span class="material-symbols-outlined">save</span>
				Draft
			</button>

			<button
				class="btn-secondary"
				onclick={handleDownloadXml}
				title="Export final pibooth XML (bakes text & shapes to PNG)"
			>
				<span class="material-symbols-outlined">download</span>
				XML
			</button>

			<button class="btn-primary" onclick={() => (saveModalOpen = true)}>
				<span class="material-symbols-outlined">cloud_upload</span>
				Save to Sanity
			</button>
		</div>
	</header>

	<!-- WORKSPACE -->
	<div class="workspace">
		<!-- LEFT SIDEBAR: Add Elements + Layers -->
		<aside class="sidebar left-sidebar">
			<section class="panel-section">
				<div class="section-heading">Add to Canvas</div>
				<div class="add-grid">
					<button class="add-btn" onclick={addPhotoSlot}>
						<span class="material-symbols-outlined">add_a_photo</span>
						Photo Slot
					</button>
					<button class="add-btn" onclick={() => imageInput?.click()}>
						<span class="material-symbols-outlined">add_photo_alternate</span>
						Add Image
					</button>
					<button class="add-btn" onclick={addShapeLayer}>
						<span class="material-symbols-outlined">category</span>
						Shape
					</button>
					<button class="add-btn" onclick={addStaticTextLayer}>
						<span class="material-symbols-outlined">text_fields</span>
						Text
					</button>
					<button class="add-btn full-span" onclick={addTextSlot}>
						<span class="material-symbols-outlined">title</span>
						pibooth Footer Placeholder
					</button>
				</div>
				<div class="option-checks">
					<label class="inline-check">
						<input type="checkbox" bind:checked={optimizeImages} />
						<span>Auto-optimize PNGs (300 DPI)</span>
					</label>
					<label
						class="inline-check"
						title="Merges stacked graphics behind photos into 1 background PNG and graphics in front of photos into 1 overlay PNG when exporting or saving"
					>
						<input type="checkbox" bind:checked={flattenOnExport} />
						<span>Flatten image layers</span>
					</label>
				</div>
			</section>

			<section class="panel-section layers-section">
				<div class="section-heading">
					<span>Layers</span>
					<span class="hint">Top → Front</span>
				</div>

				<div class="layer-list">
					{#each [...currentPage.layers].reverse() as layer (layer.id)}
						<div
							class="layer-item"
							class:selected={selectedSet.has(layer.id)}
							class:dragging={layer.id === draggedLayerId}
							class:drop-above={dropTargetLayerId === layer.id && dropTargetPos === 'above'}
							class:drop-below={dropTargetLayerId === layer.id && dropTargetPos === 'below'}
							data-testid="layer-item-{layer.id}"
							aria-label="Layer: {layer.name}"
							draggable="true"
							ondragstart={(e) => handleLayerDragStart(e, layer.id)}
							ondragover={(e) => handleLayerDragOver(e, layer.id)}
							ondrop={(e) => handleLayerDrop(e, layer.id)}
							ondragend={handleLayerDragEnd}
							onclick={(e) => handleSelectLayerFromList(layer.id, e)}
							role="button"
							tabindex="0"
							onkeydown={(e) => e.key === 'Enter' && handleSelectLayerFromList(layer.id, e)}
						>
							<span class="material-symbols-outlined drag-grip" aria-hidden="true">drag_indicator</span>
							<span class="material-symbols-outlined layer-icon">
								{#if layer.type === 'photo'}
									photo_camera
								{:else if layer.type === 'text'}
									title
								{:else if layer.type === 'label'}
									text_fields
								{:else if layer.type === 'shape'}
									{#if layer.shapeKind === 'ellipse'}
										circle
									{:else if layer.shapeKind === 'line'}
										horizontal_rule
									{:else}
										crop_square
									{/if}
								{:else if layer.role === 'background'}
									wallpaper
								{:else}
									layers
								{/if}
							</span>
							<div class="layer-meta">
								<span class="layer-name">{layer.name}</span>
								<span class="layer-sub">
									{#if layer.type === 'photo'}
										Slot #{layer.value} • {Math.round(layer.width)}×{Math.round(layer.height)}
									{:else if layer.type === 'image'}
										{layer.role || 'image'} • {estimateKb(layer.imageData)} KB
									{:else if layer.type === 'label'}
										{extractPrimaryFontName(layer.fontFamily)} • {layer.fontSize || 24}px
									{:else if layer.type === 'shape'}
										<span
											class="mini-swatch"
											style="background: {layer.fillColor && layer.fillColor !== 'transparent' ? layer.fillColor : 'transparent'};"
										></span>
										{layer.fillColor === 'transparent' ? 'No fill' : layer.fillColor || '#ffffff'}
									{:else}
										{layer.value}
									{/if}
								</span>
							</div>
							<div class="layer-actions">
								<button
									class="mini-icon"
									title={layer.visible === false ? 'Show' : 'Hide'}
									onclick={(e) => {
										e.stopPropagation();
										updateLayer(layer.id, { visible: layer.visible === false });
									}}
								>
									<span class="material-symbols-outlined">
										{layer.visible === false ? 'visibility_off' : 'visibility'}
									</span>
								</button>
								<button
									class="mini-icon danger"
									title="Delete Layer"
									onclick={(e) => {
										e.stopPropagation();
										deleteLayer(layer.id);
									}}
								>
									<span class="material-symbols-outlined">delete</span>
								</button>
							</div>
						</div>
					{/each}
				</div>
			</section>
		</aside>

		<!-- CENTER CANVAS -->
		<TemplateCanvas
			page={currentPage}
			{selectedLayerIds}
			{samplePhotos}
			{samplePhotoOffset}
			{showSamplePhotos}
			{showGuides}
			{snapToGrid}
			{clipOverflow}
			{zoom}
			{panX}
			{panY}
			onSelectLayers={(ids) => (selectedLayerIds = ids)}
			onUpdateLayers={updateLayers}
			onPanChange={(x, y) => {
				panX = x;
				panY = y;
			}}
			onResetView={resetView}
		/>

		<!-- RIGHT SIDEBAR: Inspector -->
		<aside class="sidebar right-sidebar">
			{#if multiSelectionBounds}
				<section class="panel-section">
					<div class="section-heading">
						<span>{selectedLayers.length} Layers Selected</span>
						<button class="text-btn" onclick={() => (selectedLayerIds = [])}>Clear</button>
					</div>

					<p class="muted-note">
						Drag, resize, or rotate the dashed group box on the canvas to transform all selected layers together.
					</p>

					<div class="coord-grid">
						<label class="num-field">
							<span>X</span>
							<input
								type="number"
								value={multiSelectionBounds.x}
								oninput={(e) => shiftSelectedLayers(Number(e.currentTarget.value) - multiSelectionBounds.x, 0)}
							/>
						</label>
						<label class="num-field">
							<span>Y</span>
							<input
								type="number"
								value={multiSelectionBounds.y}
								oninput={(e) => shiftSelectedLayers(0, Number(e.currentTarget.value) - multiSelectionBounds.y)}
							/>
						</label>
						<label class="num-field">
							<span>W</span>
							<input
								type="number"
								min="10"
								value={multiSelectionBounds.width}
								oninput={(e) => scaleSelectedGroup(Number(e.currentTarget.value), multiSelectionBounds.height)}
							/>
						</label>
						<label class="num-field">
							<span>H</span>
							<input
								type="number"
								min="10"
								value={multiSelectionBounds.height}
								oninput={(e) => scaleSelectedGroup(multiSelectionBounds.width, Number(e.currentTarget.value))}
							/>
						</label>
					</div>

					<div class="align-block">
						<div class="sub-label">Rotate Group</div>
						<div class="chip-row">
							{#each [-90, -15, 15, 90] as deg}
								<button class="btn-chip" onclick={() => rotateSelectedGroup(deg)}>
									{deg > 0 ? `+${deg}°` : `${deg}°`}
								</button>
							{/each}
						</div>
					</div>

					<div class="align-block">
						<div class="sub-label">Align Selection</div>
						<div class="chip-row" style="margin-bottom: 0.35rem;">
							<button class="btn-chip" onclick={() => alignSelectedLayers('left')}>Left</button>
							<button class="btn-chip" onclick={() => alignSelectedLayers('centerH')}>Center H</button>
							<button class="btn-chip" onclick={() => alignSelectedLayers('right')}>Right</button>
						</div>
						<div class="chip-row">
							<button class="btn-chip" onclick={() => alignSelectedLayers('top')}>Top</button>
							<button class="btn-chip" onclick={() => alignSelectedLayers('centerV')}>Center V</button>
							<button class="btn-chip" onclick={() => alignSelectedLayers('bottom')}>Bottom</button>
						</div>
					</div>

					{#if selectedLayers.length >= 3}
						<div class="align-block">
							<div class="sub-label">Distribute Evenly</div>
							<div class="chip-row">
								<button class="btn-chip" onclick={() => distributeSelectedLayers('horizontal')}>Horizontal</button>
								<button class="btn-chip" onclick={() => distributeSelectedLayers('vertical')}>Vertical</button>
							</div>
						</div>
					{/if}

					<div class="btn-row" style="margin-top: 0.9rem;">
						<button class="btn-secondary" style="flex: 1; justify-content: center;" onclick={duplicateSelectedLayers}>
							Duplicate
						</button>
						<button class="btn-secondary" style="flex: 1; justify-content: center; color: #f87171;" onclick={deleteSelectedLayers}>
							Delete All
						</button>
					</div>
				</section>
			{:else if selectedLayer}
				<section class="panel-section">
					<div class="section-heading">
						<span>{selectedLayer.name}</span>
						<button class="text-btn" onclick={() => duplicateLayer(selectedLayer.id)}>Duplicate</button>
					</div>

					{#if selectedLayer.type === 'photo'}
						<div class="field-row">
							<label for="slot-num">Capture #</label>
							<select
								id="slot-num"
								value={selectedLayer.value}
								onchange={(e) => {
									const v = e.currentTarget.value;
									updateLayer(selectedLayer.id, { value: v, name: `Photo ${v}` });
								}}
							>
								<option value="1">Photo 1</option>
								<option value="2">Photo 2</option>
								<option value="3">Photo 3</option>
								<option value="4">Photo 4</option>
							</select>
						</div>
					{:else if selectedLayer.type === 'text'}
						<div class="field-row">
							<label for="text-key">Text Slot</label>
							<select
								id="text-key"
								value={selectedLayer.value}
								onchange={(e) => {
									const v = e.currentTarget.value;
									updateLayer(selectedLayer.id, {
										value: v,
										name: v === 'footer_text1' ? 'Footer Text 1' : 'Footer Text 2'
									});
								}}
							>
								<option value="footer_text1">footer_text1</option>
								<option value="footer_text2">footer_text2</option>
							</select>
						</div>
					{:else if selectedLayer.type === 'image'}
						<div class="image-inspector-actions">
							<button class="btn-secondary full-width" onclick={() => replaceImgInput?.click()}>
								<span class="material-symbols-outlined">swap_horiz</span>
								Replace PNG
							</button>
							<div class="btn-row">
								<button
									class="btn-chip"
									onclick={() => {
										updateCurrentPage((page) => {
											const rest = page.layers.filter((l) => l.id !== selectedLayer.id);
											return { ...page, layers: [{ ...selectedLayer, role: 'background', name: 'Background' }, ...rest] };
										});
									}}
								>
									Send to Back
								</button>
								<button
									class="btn-chip"
									onclick={() => {
										updateCurrentPage((page) => {
											const rest = page.layers.filter((l) => l.id !== selectedLayer.id);
											return { ...page, layers: [...rest, { ...selectedLayer, role: 'overlay', name: 'Overlay' }] };
										});
									}}
								>
									Bring to Front
								</button>
							</div>
						</div>
					{:else if selectedLayer.type === 'label'}
						{@const activeFontName = extractPrimaryFontName(selectedLayer.fontFamily)}
						<div class="label-inspector">
							<div class="sub-label">Text Content</div>
							<textarea
								class="text-area-input"
								rows="3"
								value={selectedLayer.text ?? ''}
								oninput={(e) => {
									const val = e.currentTarget.value;
									const firstLine = val.split('\n')[0].trim();
									updateLayer(selectedLayer.id, {
										text: val,
										name: firstLine ? firstLine.slice(0, 24) : 'Text'
									});
								}}
								placeholder="Enter text..."
							></textarea>

							<div class="sub-label" style="margin-top: 0.65rem;">Font Family</div>
							<select
								class="font-select"
								value={activeFontName}
								onchange={(e) => applyFontFamily(e.currentTarget.value)}
							>
								{#each FONT_GROUPS as grp}
									<optgroup label={grp.label}>
										{#each grp.fonts as f}
											<option value={f}>{f}</option>
										{/each}
									</optgroup>
								{/each}
								{#if !FONT_GROUPS.some((g) => g.fonts.includes(activeFontName))}
									<optgroup label="Custom">
										<option value={activeFontName}>{activeFontName}</option>
									</optgroup>
								{/if}
							</select>

							<div class="custom-font-row">
								<input
									type="text"
									class="hex-input"
									bind:value={customGoogleFont}
									placeholder="Any Google Font (e.g. Pinyon Script)"
									onkeydown={(e) => {
										if (e.key === 'Enter' && customGoogleFont.trim()) {
											e.preventDefault();
											applyFontFamily(customGoogleFont);
											customGoogleFont = '';
										}
									}}
								/>
								<button
									class="btn-chip"
									style="flex: 0 0 auto; padding: 0.35rem 0.6rem;"
									disabled={!customGoogleFont.trim()}
									onclick={() => {
										applyFontFamily(customGoogleFont);
										customGoogleFont = '';
									}}
								>
									Load
								</button>
							</div>

							<div class="coord-grid" style="margin-top: 0.65rem;">
								<label class="num-field">
									<span>Size</span>
									<input
										type="number"
										min="6"
										max="200"
										value={selectedLayer.fontSize || 24}
										oninput={(e) =>
											updateLayer(selectedLayer.id, {
												fontSize: Math.max(6, Number(e.currentTarget.value))
											})}
									/>
								</label>
								<label class="num-field">
									<span>Track</span>
									<input
										type="number"
										step="0.5"
										min="-5"
										max="30"
										value={selectedLayer.letterSpacing || 0}
										oninput={(e) =>
											updateLayer(selectedLayer.id, {
												letterSpacing: Number(e.currentTarget.value)
											})}
									/>
								</label>
							</div>

							<div class="chip-row" style="margin-bottom: 0.65rem;">
								<button
									class="btn-chip"
									class:active={Number(selectedLayer.fontWeight || 400) >= 700}
									onclick={() =>
										updateLayer(selectedLayer.id, {
											fontWeight: Number(selectedLayer.fontWeight || 400) >= 700 ? '400' : '700'
										})}
									title="Bold"
								>
									<strong>B</strong>
								</button>
								<button
									class="btn-chip"
									class:active={selectedLayer.fontStyle === 'italic'}
									onclick={() =>
										updateLayer(selectedLayer.id, {
											fontStyle: selectedLayer.fontStyle === 'italic' ? 'normal' : 'italic'
										})}
									title="Italic"
								>
									<em>I</em>
								</button>
								<button
									class="btn-chip chip-with-icon"
									class:active={selectedLayer.textAlign === 'left'}
									onclick={() => updateLayer(selectedLayer.id, { textAlign: 'left' })}
									title="Align Left"
								>
									<span class="material-symbols-outlined">format_align_left</span>
								</button>
								<button
									class="btn-chip chip-with-icon"
									class:active={(selectedLayer.textAlign || 'center') === 'center'}
									onclick={() => updateLayer(selectedLayer.id, { textAlign: 'center' })}
									title="Align Center"
								>
									<span class="material-symbols-outlined">format_align_center</span>
								</button>
								<button
									class="btn-chip chip-with-icon"
									class:active={selectedLayer.textAlign === 'right'}
									onclick={() => updateLayer(selectedLayer.id, { textAlign: 'right' })}
									title="Align Right"
								>
									<span class="material-symbols-outlined">format_align_right</span>
								</button>
							</div>

							<div class="sub-label">Text Color</div>
							<div class="color-control-row">
								<input
									type="color"
									class="color-picker-input"
									value={selectedLayer.textColor || '#111827'}
									oninput={(e) => updateLayer(selectedLayer.id, { textColor: e.currentTarget.value })}
									title="Pick text color"
								/>
								<input
									type="text"
									class="hex-input"
									value={selectedLayer.textColor || '#111827'}
									oninput={(e) => updateLayer(selectedLayer.id, { textColor: e.currentTarget.value })}
									placeholder="#111827"
								/>
								<button
									class="eyedropper-btn"
									disabled={!supportsEyeDropper}
									onclick={() => pickColorWithEyeDropper('textColor')}
									title={supportsEyeDropper
										? 'Sample text color from screen'
										: 'Eyedropper requires Chrome or Edge'}
									aria-label="Text color eyedropper"
								>
									<span class="material-symbols-outlined">colorize</span>
								</button>
							</div>

							<div class="swatch-row">
								{#each SHAPE_SWATCHES.filter((s) => s.color !== 'transparent') as sw}
									<button
										class="swatch-btn"
										class:active={selectedLayer.textColor === sw.color}
										style="background: {sw.color};"
										title={sw.label}
										aria-label={sw.label}
										onclick={() => updateLayer(selectedLayer.id, { textColor: sw.color })}
									></button>
								{/each}
							</div>

							<div class="field-row" style="margin-top: 0.65rem; margin-bottom: 0.25rem;">
								<label for="lbl-line-height">Line Height ({(selectedLayer.lineHeight || 1.2).toFixed(2)})</label>
							</div>
							<input
								id="lbl-line-height"
								type="range"
								min="0.85"
								max="2.2"
								step="0.05"
								value={selectedLayer.lineHeight || 1.2}
								oninput={(e) =>
									updateLayer(selectedLayer.id, { lineHeight: Number(e.currentTarget.value) })}
								class="range-input"
							/>

							<div class="field-row" style="margin-top: 0.5rem; margin-bottom: 0.25rem;">
								<label for="lbl-opacity">Opacity ({Math.round((selectedLayer.opacity ?? 1) * 100)}%)</label>
							</div>
							<input
								id="lbl-opacity"
								type="range"
								min="0.05"
								max="1"
								step="0.05"
								value={selectedLayer.opacity ?? 1}
								oninput={(e) =>
									updateLayer(selectedLayer.id, { opacity: Number(e.currentTarget.value) })}
								class="range-input"
							/>

							<div class="btn-row" style="margin-top: 0.65rem; margin-bottom: 0.75rem;">
								<button
									class="btn-chip"
									onclick={() => {
										updateCurrentPage((page) => {
											const rest = page.layers.filter((l) => l.id !== selectedLayer.id);
											return { ...page, layers: [selectedLayer, ...rest] };
										});
									}}
								>
									Send to Back
								</button>
								<button
									class="btn-chip"
									onclick={() => {
										updateCurrentPage((page) => {
											const rest = page.layers.filter((l) => l.id !== selectedLayer.id);
											return { ...page, layers: [...rest, selectedLayer] };
										});
									}}
								>
									Bring to Front
								</button>
							</div>
						</div>
					{:else if selectedLayer.type === 'shape'}
						<div class="shape-inspector">
							<div class="sub-label">Shape Type</div>
							<div class="chip-row" style="margin-bottom: 0.75rem;">
								{#each [
									{ kind: 'rect', label: 'Rectangle' },
									{ kind: 'ellipse', label: 'Circle' },
									{ kind: 'line', label: 'Line' }
								] as opt}
									<button
										class="btn-chip"
										class:active={(selectedLayer.shapeKind || 'rect') === opt.kind}
										onclick={() => {
											const kind = /** @type {'rect' | 'ellipse' | 'line'} */ (opt.kind);
											const patch =
												kind === 'line'
													? { shapeKind: kind, name: 'Line', height: Math.min(selectedLayer.height, 8) }
													: {
															shapeKind: kind,
															name: opt.label,
															height: selectedLayer.height < 20 ? 80 : selectedLayer.height
														};
											updateLayer(selectedLayer.id, patch);
										}}
									>
										{opt.label}
									</button>
								{/each}
							</div>

							<div class="sub-label">Fill Color</div>
							<div class="color-control-row">
								<input
									type="color"
									class="color-picker-input"
									value={selectedLayer.fillColor && selectedLayer.fillColor !== 'transparent'
										? selectedLayer.fillColor
										: '#ffffff'}
									oninput={(e) => updateLayer(selectedLayer.id, { fillColor: e.currentTarget.value })}
									title="Pick fill color"
								/>
								<input
									type="text"
									class="hex-input"
									data-testid="layer-fill-input"
									aria-label="Layer fill color hex"
									value={selectedLayer.fillColor ?? '#ffffff'}
									oninput={(e) => updateLayer(selectedLayer.id, { fillColor: e.currentTarget.value })}
									placeholder="#ffffff"
								/>
								<button
									class="eyedropper-btn"
									disabled={!supportsEyeDropper}
									onclick={() => pickColorWithEyeDropper('fillColor')}
									title={supportsEyeDropper
										? 'Sample a color from anywhere on screen'
										: 'Eyedropper requires Chrome or Edge'}
									aria-label="Eyedropper tool"
								>
									<span class="material-symbols-outlined">colorize</span>
								</button>
							</div>

							<div class="swatch-row">
								{#each SHAPE_SWATCHES as sw}
									<button
										class="swatch-btn"
										class:active={selectedLayer.fillColor === sw.color}
										class:transparent-swatch={sw.color === 'transparent'}
										style={sw.color !== 'transparent' ? `background: ${sw.color};` : ''}
										title={sw.label}
										aria-label={sw.label}
										onclick={() => updateLayer(selectedLayer.id, { fillColor: sw.color })}
									></button>
								{/each}
							</div>

							{#if (selectedLayer.shapeKind || 'rect') !== 'line'}
								<div class="sub-label" style="margin-top: 0.75rem;">Border (Optional)</div>
								<div class="color-control-row">
									<input
										type="color"
										class="color-picker-input"
										value={selectedLayer.strokeColor || '#000000'}
										oninput={(e) =>
											updateLayer(selectedLayer.id, {
												strokeColor: e.currentTarget.value,
												strokeWidth: selectedLayer.strokeWidth || 2
											})}
										title="Pick border color"
									/>
									<input
										type="number"
										min="0"
										max="40"
										class="hex-input"
										value={selectedLayer.strokeWidth || 0}
										oninput={(e) =>
											updateLayer(selectedLayer.id, {
												strokeWidth: Math.max(0, Number(e.currentTarget.value))
											})}
										title="Border thickness"
									/>
									<button
										class="eyedropper-btn"
										disabled={!supportsEyeDropper}
										onclick={() => {
											if (!selectedLayer.strokeWidth) {
												updateLayer(selectedLayer.id, { strokeWidth: 2 });
											}
											pickColorWithEyeDropper('strokeColor');
										}}
										title={supportsEyeDropper
											? 'Sample border color from screen'
											: 'Eyedropper requires Chrome or Edge'}
										aria-label="Border eyedropper tool"
									>
										<span class="material-symbols-outlined">colorize</span>
									</button>
								</div>
							{/if}

							{#if (selectedLayer.shapeKind || 'rect') === 'rect'}
								<div class="field-row" style="margin-top: 0.65rem;">
									<label for="radius-input">Corner Radius</label>
									<input
										id="radius-input"
										type="number"
										min="0"
										max="200"
										class="small-num"
										value={selectedLayer.borderRadius || 0}
										oninput={(e) =>
											updateLayer(selectedLayer.id, {
												borderRadius: Math.max(0, Number(e.currentTarget.value))
											})}
									/>
								</div>
							{/if}

							<div class="field-row" style="margin-top: 0.4rem; margin-bottom: 0.25rem;">
								<label for="opacity-range">Opacity ({Math.round((selectedLayer.opacity ?? 1) * 100)}%)</label>
							</div>
							<input
								id="opacity-range"
								type="range"
								min="0.05"
								max="1"
								step="0.05"
								value={selectedLayer.opacity ?? 1}
								oninput={(e) =>
									updateLayer(selectedLayer.id, { opacity: Number(e.currentTarget.value) })}
								class="range-input"
							/>

							<div class="btn-row" style="margin-top: 0.65rem; margin-bottom: 0.75rem;">
								<button
									class="btn-chip"
									onclick={() => {
										updateCurrentPage((page) => {
											const rest = page.layers.filter((l) => l.id !== selectedLayer.id);
											return { ...page, layers: [selectedLayer, ...rest] };
										});
									}}
								>
									Send to Back
								</button>
								<button
									class="btn-chip"
									onclick={() => {
										updateCurrentPage((page) => {
											const rest = page.layers.filter((l) => l.id !== selectedLayer.id);
											return { ...page, layers: [...rest, selectedLayer] };
										});
									}}
								>
									Bring to Front
								</button>
							</div>
						</div>
					{/if}

					<div class="coord-grid">
						<label class="num-field">
							<span>X</span>
							<input
								type="number"
								value={selectedLayer.x}
								oninput={(e) => updateLayer(selectedLayer.id, { x: Number(e.currentTarget.value) })}
							/>
						</label>
						<label class="num-field">
							<span>Y</span>
							<input
								type="number"
								value={selectedLayer.y}
								oninput={(e) => updateLayer(selectedLayer.id, { y: Number(e.currentTarget.value) })}
							/>
						</label>
						<label class="num-field">
							<span>W</span>
							<input
								type="number"
								min="10"
								value={selectedLayer.width}
								oninput={(e) => {
									const w = Math.max(10, Number(e.currentTarget.value));
									const patch = selectedLayer.lockAspect
										? { width: w, height: Math.round(w / 1.5) }
										: { width: w };
									updateLayer(selectedLayer.id, patch);
								}}
							/>
						</label>
						<label class="num-field">
							<span>H</span>
							<input
								type="number"
								min="10"
								value={selectedLayer.height}
								oninput={(e) => {
									const h = Math.max(10, Number(e.currentTarget.value));
									const patch = selectedLayer.lockAspect
										? { height: h, width: Math.round(h * 1.5) }
										: { height: h };
									updateLayer(selectedLayer.id, patch);
								}}
							/>
						</label>
					</div>

					{#if selectedLayer.type === 'photo'}
						<div class="ratio-bar">
							<label class="inline-check">
								<input
									type="checkbox"
									checked={Boolean(selectedLayer.lockAspect)}
									onchange={(e) => updateLayer(selectedLayer.id, { lockAspect: e.currentTarget.checked })}
								/>
								<span>Lock 3:2 DSLR ratio</span>
							</label>
							<button class="text-btn" onclick={snapTo32Ratio}>Fix 3:2</button>
						</div>
					{/if}

					<div class="rotation-block">
						<div class="field-row">
							<label for="rot-input">Rotation (°)</label>
							<input
								id="rot-input"
								type="number"
								class="small-num"
								value={selectedLayer.rotation || 0}
								oninput={(e) => updateLayer(selectedLayer.id, { rotation: Number(e.currentTarget.value) })}
							/>
						</div>
						<div class="chip-row">
							{#each [-90, -15, 0, 15, 45] as deg}
								<button
									class="btn-chip"
									class:active={selectedLayer.rotation === deg}
									onclick={() => updateLayer(selectedLayer.id, { rotation: deg })}
								>
									{deg}°
								</button>
							{/each}
						</div>
					</div>

					<div class="align-block">
						<div class="sub-label">Flip</div>
						<div class="chip-row">
							<button
								class="btn-chip chip-with-icon"
								class:active={Boolean(selectedLayer.flipH)}
								onclick={() => updateLayer(selectedLayer.id, { flipH: !selectedLayer.flipH })}
							>
								<span class="material-symbols-outlined">flip</span>
								Flip H
							</button>
							<button
								class="btn-chip chip-with-icon"
								class:active={Boolean(selectedLayer.flipV)}
								onclick={() => updateLayer(selectedLayer.id, { flipV: !selectedLayer.flipV })}
							>
								<span class="material-symbols-outlined flip-v-icon">flip</span>
								Flip V
							</button>
						</div>
					</div>

					<div class="align-block">
						<div class="sub-label">Quick Align</div>
						<div class="chip-row">
							<button class="btn-chip" onclick={alignCenterH}>Center H</button>
							<button class="btn-chip" onclick={alignCenterV}>Center V</button>
							<button class="btn-chip" onclick={fitToCanvas}>Fit Canvas</button>
						</div>
					</div>
				</section>
			{:else}
				<section class="panel-section">
					<div class="section-heading">Page Settings ({currentPage.name})</div>

					<div class="sub-label">Print Size Preset</div>
					<div class="size-presets">
						<button
							class="size-btn"
							class:active={currentPage.pageWidth === 200 && currentPage.pageHeight === 600}
							onclick={() => setCanvasSize(200, 600)}
						>
							<strong>2×6″</strong>
							<span>Strip</span>
						</button>
						<button
							class="size-btn"
							class:active={currentPage.pageWidth === 600 && currentPage.pageHeight === 400}
							onclick={() => setCanvasSize(600, 400)}
						>
							<strong>4×6″</strong>
							<span>Landscape</span>
						</button>
						<button
							class="size-btn"
							class:active={currentPage.pageWidth === 400 && currentPage.pageHeight === 600}
							onclick={() => setCanvasSize(400, 600)}
						>
							<strong>4×6″</strong>
							<span>Portrait</span>
						</button>
					</div>

					<div class="field-row" style="margin-top: 0.9rem;">
						<label for="dpi-select">Print DPI</label>
						<select
							id="dpi-select"
							value={currentPage.dpi}
							onchange={(e) =>
								updateCurrentPage((p) => ({ ...p, dpi: Number(e.currentTarget.value) }))}
						>
							<option value={300}>300 DPI</option>
							<option value={600}>600 DPI (Standard)</option>
						</select>
					</div>
				</section>

				<section class="panel-section">
					<div class="section-heading">
						<span>Sample Preview Photos</span>
						<button
							class="inline-action-btn"
							disabled={loadingSamples}
							onclick={loadFreshSamplePhotos}
							title="Fetch 8 different raw photos from across your Sanity events"
						>
							<span class="material-symbols-outlined">refresh</span>
							{loadingSamples ? 'Loading...' : 'New Photos'}
						</button>
					</div>
					{#if samplePhotos.length}
						<p class="muted-note">
							Showing raw DSLR captures from across your events (no overlays attached).
						</p>
						<div class="sample-strip">
							{#each samplePhotos.slice(0, 8) as photo, i}
								<button
									class="sample-thumb"
									class:active={i === samplePhotoOffset}
									onclick={() => {
										samplePhotoOffset = i;
										showSamplePhotos = true;
									}}
									title={photo.eventTitle ? `${photo.eventTitle} — ${photo.name}` : photo.name}
								>
									<img src={photo.url} alt={photo.name} />
								</button>
							{/each}
						</div>
					{:else}
						<p class="muted-note">No raw sample captures found in Sanity yet.</p>
					{/if}
				</section>

				<section class="panel-section tips-section">
					<div class="section-heading">Shortcuts</div>
					<ul class="tips-list">
						<li><strong>Shift+Click</strong> (or <strong>Ctrl+A</strong>) selects multiple layers</li>
						<li><strong>Ctrl+Scroll</strong> (or <strong>Ctrl +/-/0</strong>) zooms canvas</li>
						<li><strong>Space+Drag</strong>, <strong>Middle-Drag</strong>, or <strong>Scroll</strong> pans canvas</li>
						<li><strong>Drag</strong> to move • <strong>Alt</strong> bypasses snap</li>
						<li><strong>Arrow keys</strong> nudge 1px • <strong>Shift+Arrow</strong> 10px</li>
						<li><strong>Shift+Rotate</strong> snaps to 15° steps</li>
						<li><strong>Delete</strong> removes selected layer</li>
					</ul>
				</section>
			{/if}
		</aside>
	</div>
</div>

<!-- Template Library & Past Events Modal -->
<TemplateLibraryModal
	open={libraryOpen}
	events={eventsList}
	{loadingEventId}
	onClose={() => (libraryOpen = false)}
	onApplyPreset={handleApplyPreset}
	onCloneEvent={handleCloneEvent}
	onImportXmlFile={handleImportXmlFile}
	onImportJsonText={(jsonText) => {
		try {
			handleLoadTemplateJson(jsonText);
		} catch (err) {
			showToast('error', `Invalid JSON: ${/** @type {Error} */ (err).message}`);
		}
	}}
/>

<!-- Save to Sanity Modal -->
{#if saveModalOpen}
	<!-- svelte-ignore a11y_click_events_have_key_events -->
	<!-- svelte-ignore a11y_no_static_element_interactions -->
	<div class="modal-backdrop" onclick={() => (saveModalOpen = false)}>
		<div class="save-modal" onclick={(e) => e.stopPropagation()}>
			<header class="save-header">
				<h2>Save to Sanity</h2>
				<button class="mini-icon" onclick={() => (saveModalOpen = false)}>
					<span class="material-symbols-outlined">close</span>
				</button>
			</header>

			<div class="save-mode-tabs">
				<button
					class="save-mode-tab"
					class:active={saveMode === 'draft'}
					onclick={() => (saveMode = 'draft')}
				>
					<span class="material-symbols-outlined">edit_document</span>
					Save Editable Draft
				</button>
				<button
					class="save-mode-tab"
					class:active={saveMode === 'publish'}
					onclick={() => (saveMode = 'publish')}
				>
					<span class="material-symbols-outlined">cloud_upload</span>
					Publish Final XML
				</button>
			</div>

			<div class="save-body">
				<label class="save-field">
					<span>Target Event</span>
					<select
						bind:value={targetEventId}
						onchange={() => {
							activeDraftKey = '';
						}}
					>
						{#each eventsList as ev}
							<option value={ev._id}>
								{ev.title} {ev.date ? `(${ev.date})` : ''}
								{ev.templateDrafts?.length ? `• ${ev.templateDrafts.length} draft${ev.templateDrafts.length === 1 ? '' : 's'}` : ''}
								{ev.hasTemplate ? '• XML' : ''}
							</option>
						{/each}
					</select>
				</label>

				{#if saveMode === 'draft'}
					{#if selectedTargetEvent?.templateDrafts?.length}
						<label class="save-field">
							<span>Save Slot</span>
							<select
								bind:value={activeDraftKey}
								onchange={() => {
									const found = selectedTargetEvent?.templateDrafts?.find(
										(/** @type {any} */ d) => d._key === activeDraftKey
									);
									if (found?.label) draftLabel = found.label;
								}}
							>
								<option value="">+ Create New Draft</option>
								{#each selectedTargetEvent.templateDrafts as d}
									<option value={d._key}>Overwrite "{d.label || d.filename || 'Draft'}"</option>
								{/each}
							</select>
						</label>
					{/if}

					<label class="save-field">
						<span>Draft Name</span>
						<input type="text" bind:value={draftLabel} placeholder="e.g. Option 1 — Floral Bottom" />
					</label>

					<p class="muted-note" style="margin: 0;">
						Stores a lossless editable draft on this event (keeps all fonts, shapes, and layers) without
						changing the live <code>pibooth</code> XML yet. Save as many options per event as you like.
					</p>
				{:else}
					<label class="save-field">
						<span>XML Filename</span>
						<input type="text" bind:value={templateFilename} placeholder="picture_template.xml" />
					</label>

					<label class="inline-check">
						<input type="checkbox" bind:checked={syncCaptures} />
						<span>
							Also update Event's <code>captures</code> to
							<strong>[{activeCaptureCounts.join(', ')}]</strong>
						</span>
					</label>

					<label class="inline-check">
						<input type="checkbox" bind:checked={flattenOnExport} />
						<span>Flatten image layers before uploading</span>
					</label>

					<label class="inline-check">
						<input type="checkbox" bind:checked={alsoSaveDraftOnPublish} />
						<span>Also save an editable draft copy on this event</span>
					</label>

					{#if alsoSaveDraftOnPublish}
						<label class="save-field">
							<span>Draft Name</span>
							<input type="text" bind:value={draftLabel} placeholder="e.g. Final — Approved" />
						</label>
					{/if}

					<p class="muted-note" style="margin: 0;">
						Bakes static text &amp; shapes to PNG and attaches the final <code>.xml</code> to the event's
						<code>template</code> field so the Pi booth downloads it on next sync.
					</p>
				{/if}
			</div>

			<footer class="save-footer">
				<button class="btn-secondary" onclick={() => (saveModalOpen = false)}>Cancel</button>
				<button class="btn-primary" disabled={saving || !targetEventId} onclick={handleSaveToSanity}>
					{#if saving}
						Uploading...
					{:else if saveMode === 'draft'}
						{activeDraftKey ? 'Update Draft' : 'Save Draft'}
					{:else}
						Publish Final XML
					{/if}
				</button>
			</footer>
		</div>
	</div>
{/if}

<!-- How-to Guide Modal -->
{#if guideOpen}
	<!-- svelte-ignore a11y_click_events_have_key_events -->
	<!-- svelte-ignore a11y_no_static_element_interactions -->
	<div class="modal-backdrop" onclick={() => (guideOpen = false)}>
		<div class="guide-modal" onclick={(e) => e.stopPropagation()}>
			<header class="save-header">
				<div class="guide-title-wrap">
					<span class="material-symbols-outlined guide-icon">menu_book</span>
					<div>
						<h2>Event Template Checklist</h2>
						<p class="guide-sub">Quick refresher for creating a new event's pibooth XML template</p>
					</div>
				</div>
				<button class="mini-icon" onclick={() => (guideOpen = false)} aria-label="Close guide">
					<span class="material-symbols-outlined">close</span>
				</button>
			</header>

			<div class="guide-body">
				<ol class="guide-steps">
					<li>
						<strong>Start from a preset or past event</strong>
						<p>
							Click <em>Presets &amp; Past Events</em> in the top bar. Pick a <strong>2×6</strong> or
							<strong>4×6</strong> preset, clone a similar past Sanity event, or drop in an existing
							<code>.xml</code> file.
						</p>
					</li>
					<li>
						<strong>Set up layout variations (if offering 2 choices)</strong>
						<p>
							Most events use 1 layout (e.g., 3-photo 2×6 strip) or 2 layouts (e.g., 1-photo 4×6 + 3-photo
							4×6). Use <em>Pages</em> in the top bar to enable/switch between the 8 <code>pibooth</code>
							slots—unused pages are auto-filled automatically.
						</p>
					</li>
					<li>
						<strong>Add your event graphics &amp; shapes (left panel or drag &amp; drop)</strong>
						<p>
							Click <strong>Add Image</strong> or drag PNG/JPG files straight into the browser to add
							backgrounds, overlays, logos, or clipart as new layers. Use <strong>Send to Back</strong> or
							the ↑/↓ arrows in <em>Layers</em> to place graphics behind or in front of photos, and use
							<strong>Shape</strong> for solid color bars, frames, or accents.
						</p>
					</li>
					<li>
						<strong>Fine-tune photo slots &amp; check cropping</strong>
						<p>
							Drag, resize, or rotate photo boxes directly on the canvas—or type exact numbers in the right
							panel. Leave <em>Lock 3:2 DSLR ratio</em> on to match the camera, keep key artwork inside the
							dashed 0.1″ safe margin, and use <em>Sample Preview Photos</em> (with <em>New Photos</em>) to
							verify how real captures look.
						</p>
					</li>
					<li>
						<strong>Save directly to Sanity (or download XML)</strong>
						<p>
							Click <strong>Save to Sanity</strong>, choose the event, and keep
							<em>Also update Event's captures</em> checked so <code>pibooth</code> matches the photo count
							you designed. The Pi booth will download the new template automatically on its next sync.
						</p>
					</li>
				</ol>

				<div class="guide-callout">
					<strong>Layer order tip:</strong> In the <em>Layers</em> panel on the left, items at the
					<strong>top</strong> sit in front (overlays) and items at the <strong>bottom</strong> sit behind
					(backgrounds). Drag and drop layers to reorder anytime.
				</div>
			</div>

			<footer class="save-footer">
				<button class="btn-primary" onclick={() => (guideOpen = false)}>Got it</button>
			</footer>
		</div>
	</div>
{/if}

<!-- Global Drag-and-Drop Overlay -->
{#if dragOverKind && !libraryOpen}
	<div class="drop-overlay">
		<div class="drop-overlay-card">
			<span class="material-symbols-outlined">
				{dragOverKind === 'xml' ? 'upload_file' : 'add_photo_alternate'}
			</span>
			<strong>
				{dragOverKind === 'xml'
					? 'Drop template or draft file to open'
					: 'Drop image to add as a new layer'}
			</strong>
			<span>
				{dragOverKind === 'xml'
					? "You'll be asked to confirm before replacing your current layout"
					: 'PNG, JPG, WebP, or SVG'}
			</span>
		</div>
	</div>
{/if}

<!-- Confirm XML / Draft Drop Modal -->
{#if pendingXmlDrop}
	<!-- svelte-ignore a11y_click_events_have_key_events -->
	<!-- svelte-ignore a11y_no_static_element_interactions -->
	<div class="modal-backdrop" onclick={() => (pendingXmlDrop = null)}>
		<div class="save-modal" onclick={(e) => e.stopPropagation()}>
			<header class="save-header">
				<h2>Open {pendingXmlDrop.name.toLowerCase().endsWith('.json') ? 'Editable Draft' : 'XML Template'}?</h2>
				<button class="mini-icon" onclick={() => (pendingXmlDrop = null)} aria-label="Cancel">
					<span class="material-symbols-outlined">close</span>
				</button>
			</header>
			<div class="save-body">
				<p class="muted-note" style="margin: 0; font-size: 0.86rem; color: #cbd5e1;">
					Opening <strong>{pendingXmlDrop.name}</strong> will replace your current template in the editor.
					Any unsaved changes will be lost.
				</p>
			</div>
			<footer class="save-footer">
				<button class="btn-secondary" onclick={() => (pendingXmlDrop = null)}>Keep Current</button>
				<button class="btn-primary" onclick={confirmPendingXmlDrop}>Open File</button>
			</footer>
		</div>
	</div>
{/if}

{#if toast}
	<div class="toast toast-{toast.type}">
		{toast.message}
	</div>
{/if}

<style>
	.studio-shell {
		height: 100vh;
		display: flex;
		flex-direction: column;
		background: #0b0e14;
		color: #e2e8f0;
		font-family: 'Inter', system-ui, sans-serif;
		overflow: hidden;
	}

	/* Topbar */
	.topbar {
		height: 58px;
		background: #141923;
		border-bottom: 1px solid #232c3d;
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding: 0 1rem;
		gap: 1rem;
		flex-shrink: 0;
	}

	.topbar-left,
	.topbar-right {
		display: flex;
		align-items: center;
		gap: 0.6rem;
	}

	.logo-mark {
		width: 34px;
		height: 34px;
		border-radius: 9px;
		background: linear-gradient(135deg, #2563eb, #7c3aed);
		display: flex;
		align-items: center;
		justify-content: center;
		color: white;
	}

	.logo-mark .material-symbols-outlined {
		font-size: 20px;
	}

	.title-block {
		display: flex;
		flex-direction: column;
		line-height: 1.15;
		margin-right: 0.4rem;
	}

	.app-title {
		font-weight: 700;
		font-size: 0.92rem;
		color: #f8fafc;
	}

	.source-pill {
		font-size: 0.72rem;
		color: #94a3b8;
		max-width: 180px;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	/* Page Tabs */
	.page-tabs {
		display: flex;
		align-items: center;
		gap: 0.35rem;
		background: #0b0e14;
		padding: 4px;
		border-radius: 10px;
		border: 1px solid #232c3d;
	}

	.page-tab {
		display: inline-flex;
		align-items: center;
		gap: 0.35rem;
		padding: 0.35rem 0.65rem;
		border-radius: 7px;
		border: none;
		background: transparent;
		color: #94a3b8;
		font-size: 0.8rem;
		font-weight: 600;
		cursor: pointer;
		white-space: nowrap;
	}

	.page-tab.active {
		background: #2563eb;
		color: white;
	}

	.page-tab:hover:not(.active) {
		background: #1e293b;
		color: #f8fafc;
	}

	.tab-cap {
		opacity: 0.75;
		font-size: 0.72rem;
	}

	.add-tab .material-symbols-outlined {
		font-size: 16px;
	}

	.add-tab.open {
		background: #1e293b;
		color: #f8fafc;
	}

	.caret {
		font-size: 16px;
		opacity: 0.7;
	}

	.crumb-sep {
		color: #334155;
		font-size: 0.85rem;
		padding: 0 0.15rem;
		user-select: none;
	}

	.popover-row.current-row {
		background: rgba(37, 99, 235, 0.1);
		margin: 0 -0.4rem;
		padding: 0.35rem 0.4rem;
		border-radius: 6px;
	}

	.pages-dropdown-wrap {
		position: relative;
	}

	.dropdown-backdrop {
		position: fixed;
		inset: 0;
		z-index: 70;
	}

	.pages-popover {
		position: absolute;
		top: calc(100% + 8px);
		left: 50%;
		transform: translateX(-50%);
		width: 330px;
		background: #141923;
		border: 1px solid #2d3748;
		border-radius: 12px;
		padding: 0.9rem;
		box-shadow: 0 20px 50px rgba(0, 0, 0, 0.6);
		z-index: 80;
	}

	.popover-title {
		font-weight: 700;
		font-size: 0.9rem;
		color: #f8fafc;
	}

	.popover-hint {
		font-size: 0.75rem;
		color: #94a3b8;
		margin: 0.25rem 0 0.75rem;
		line-height: 1.35;
	}

	.popover-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding: 0.35rem 0;
		border-top: 1px solid #1e293b;
		font-size: 0.8rem;
	}

	.popover-check {
		display: flex;
		align-items: center;
		gap: 0.45rem;
		cursor: pointer;
	}

	.popover-check small {
		color: #64748b;
	}

	.edit-link {
		background: transparent;
		border: none;
		color: #60a5fa;
		font-size: 0.78rem;
		font-weight: 600;
		cursor: pointer;
	}

	/* Buttons */
	.btn-primary,
	.btn-secondary {
		display: inline-flex;
		align-items: center;
		gap: 0.4rem;
		border-radius: 8px;
		padding: 0.45rem 0.8rem;
		font-size: 0.82rem;
		font-weight: 600;
		cursor: pointer;
		border: none;
		white-space: nowrap;
	}

	.btn-primary .material-symbols-outlined,
	.btn-secondary .material-symbols-outlined {
		font-size: 17px;
	}

	.btn-primary {
		background: #2563eb;
		color: white;
	}

	.btn-primary:hover:not(:disabled) {
		background: #1d4ed8;
	}

	.btn-primary:disabled {
		opacity: 0.55;
		cursor: not-allowed;
	}

	.btn-secondary {
		background: #1e293b;
		color: #e2e8f0;
		border: 1px solid #334155;
	}

	.btn-secondary:hover {
		background: #283548;
	}

	.toggle-group {
		display: flex;
		gap: 2px;
		background: #0b0e14;
		padding: 3px;
		border-radius: 8px;
		border: 1px solid #232c3d;
	}

	.icon-toggle {
		background: transparent;
		border: none;
		color: #64748b;
		width: 30px;
		height: 30px;
		border-radius: 6px;
		display: flex;
		align-items: center;
		justify-content: center;
		cursor: pointer;
	}

	.icon-toggle .material-symbols-outlined {
		font-size: 18px;
	}

	.icon-toggle.active {
		background: #1e293b;
		color: #60a5fa;
	}

	/* Main Workspace */
	.workspace {
		flex: 1;
		display: flex;
		min-height: 0;
	}

	.sidebar {
		width: 276px;
		background: #141923;
		border-right: 1px solid #232c3d;
		display: flex;
		flex-direction: column;
		overflow-y: auto;
		flex-shrink: 0;
	}

	.right-sidebar {
		border-right: none;
		border-left: 1px solid #232c3d;
	}

	.panel-section {
		padding: 1rem;
		border-bottom: 1px solid #232c3d;
	}

	.section-heading {
		display: flex;
		align-items: center;
		justify-content: space-between;
		font-size: 0.72rem;
		font-weight: 700;
		text-transform: uppercase;
		letter-spacing: 0.06em;
		color: #94a3b8;
		margin-bottom: 0.7rem;
	}

	.hint {
		font-weight: 500;
		text-transform: none;
		letter-spacing: 0;
		color: #64748b;
	}

	.add-grid {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 0.45rem;
		margin-bottom: 0.7rem;
	}

	.add-btn {
		display: flex;
		align-items: center;
		gap: 0.4rem;
		padding: 0.5rem 0.6rem;
		background: #0f131b;
		border: 1px solid #263042;
		border-radius: 8px;
		color: #e2e8f0;
		font-size: 0.78rem;
		font-weight: 600;
		cursor: pointer;
	}

	.add-btn:hover {
		border-color: #3b82f6;
		background: #182132;
	}

	.add-btn .material-symbols-outlined {
		font-size: 17px;
		color: #60a5fa;
	}

	.full-span {
		grid-column: 1 / -1;
		justify-content: center;
	}

	.option-checks {
		display: flex;
		flex-direction: column;
		gap: 0.45rem;
	}

	.inline-check {
		display: flex;
		align-items: center;
		gap: 0.45rem;
		font-size: 0.78rem;
		color: #cbd5e1;
		cursor: pointer;
	}

	/* Layers */
	.layers-section {
		flex: 1;
		border-bottom: none;
	}

	.layer-list {
		display: flex;
		flex-direction: column;
		gap: 0.35rem;
	}

	.layer-item {
		display: flex;
		align-items: center;
		gap: 0.45rem;
		padding: 0.45rem 0.5rem;
		border-radius: 8px;
		background: #0f131b;
		border: 1px solid transparent;
		cursor: grab;
		position: relative;
	}

	.layer-item:active {
		cursor: grabbing;
	}

	.layer-item.selected {
		background: rgba(37, 99, 235, 0.16);
		border-color: #3b82f6;
	}

	.layer-item.dragging {
		opacity: 0.4;
	}

	.layer-item.drop-above {
		box-shadow: inset 0 2px 0 0 #38bdf8;
	}

	.layer-item.drop-below {
		box-shadow: inset 0 -2px 0 0 #38bdf8;
	}

	.drag-grip {
		font-size: 16px;
		color: #475569;
		flex-shrink: 0;
	}

	.layer-item:hover .drag-grip {
		color: #94a3b8;
	}

	.layer-icon {
		font-size: 17px;
		color: #94a3b8;
	}

	.layer-meta {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
	}

	.layer-name {
		font-size: 0.8rem;
		font-weight: 600;
		color: #f8fafc;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.layer-sub {
		font-size: 0.68rem;
		color: #64748b;
	}

	.layer-actions {
		display: flex;
		gap: 2px;
	}

	.mini-icon {
		background: transparent;
		border: none;
		color: #64748b;
		width: 24px;
		height: 24px;
		border-radius: 5px;
		display: flex;
		align-items: center;
		justify-content: center;
		cursor: pointer;
	}

	.mini-icon .material-symbols-outlined {
		font-size: 15px;
	}

	.mini-icon:hover:not(:disabled) {
		background: #1e293b;
		color: #f8fafc;
	}

	.mini-icon:disabled {
		opacity: 0.25;
		cursor: default;
	}

	.mini-icon.danger:hover {
		color: #f87171;
	}

	/* Inspector */
	.field-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem;
		margin-bottom: 0.6rem;
		font-size: 0.8rem;
	}

	.field-row select,
	.small-num {
		background: #0b0e14;
		border: 1px solid #2d3748;
		border-radius: 6px;
		color: #f8fafc;
		padding: 0.35rem 0.5rem;
		font-size: 0.8rem;
	}

	.small-num {
		width: 72px;
		text-align: right;
	}

	.coord-grid {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 0.5rem;
		margin-bottom: 0.75rem;
	}

	.num-field {
		display: flex;
		align-items: center;
		background: #0b0e14;
		border: 1px solid #2d3748;
		border-radius: 7px;
		padding: 0.3rem 0.5rem;
		gap: 0.4rem;
	}

	.num-field span {
		font-size: 0.72rem;
		font-weight: 700;
		color: #64748b;
	}

	.num-field input {
		width: 100%;
		background: transparent;
		border: none;
		outline: none;
		color: #f8fafc;
		font-size: 0.82rem;
		font-family: ui-monospace, monospace;
	}

	.ratio-bar {
		display: flex;
		align-items: center;
		justify-content: space-between;
		margin-bottom: 0.8rem;
	}

	.text-btn {
		background: transparent;
		border: none;
		color: #60a5fa;
		font-size: 0.75rem;
		font-weight: 600;
		cursor: pointer;
	}

	.inline-action-btn {
		display: inline-flex;
		align-items: center;
		gap: 0.25rem;
		background: #0f131b;
		border: 1px solid #2d3748;
		border-radius: 6px;
		color: #93c5fd;
		padding: 0.2rem 0.5rem;
		font-size: 0.7rem;
		font-weight: 600;
		text-transform: none;
		letter-spacing: 0;
		cursor: pointer;
	}

	.inline-action-btn:hover {
		border-color: #3b82f6;
		background: #182132;
		color: #f8fafc;
	}

	.inline-action-btn .material-symbols-outlined {
		font-size: 14px;
	}

	/* Guide Modal */
	.guide-modal {
		width: 100%;
		max-width: 600px;
		max-height: 85vh;
		background: #141923;
		border: 1px solid #263042;
		border-radius: 16px;
		display: flex;
		flex-direction: column;
		overflow: hidden;
		box-shadow: 0 24px 60px rgba(0, 0, 0, 0.6);
	}

	.guide-title-wrap {
		display: flex;
		align-items: center;
		gap: 0.7rem;
	}

	.guide-icon {
		font-size: 24px;
		color: #60a5fa;
	}

	.guide-sub {
		margin: 0.15rem 0 0;
		font-size: 0.78rem;
		color: #94a3b8;
	}

	.guide-body {
		padding: 1.25rem 1.4rem;
		overflow-y: auto;
		display: flex;
		flex-direction: column;
		gap: 1rem;
	}

	.guide-steps {
		margin: 0;
		padding-left: 1.25rem;
		display: flex;
		flex-direction: column;
		gap: 0.85rem;
	}

	.guide-steps li {
		font-size: 0.85rem;
		color: #e2e8f0;
		line-height: 1.45;
	}

	.guide-steps li::marker {
		color: #60a5fa;
		font-weight: 700;
	}

	.guide-steps strong {
		color: #f8fafc;
	}

	.guide-steps p {
		margin: 0.2rem 0 0;
		color: #94a3b8;
		font-size: 0.82rem;
	}

	.guide-callout {
		background: rgba(37, 99, 235, 0.12);
		border: 1px solid rgba(59, 130, 246, 0.35);
		border-radius: 10px;
		padding: 0.75rem 0.9rem;
		font-size: 0.8rem;
		color: #cbd5e1;
		line-height: 1.45;
	}

	.guide-callout strong {
		color: #93c5fd;
	}

	.rotation-block,
	.align-block {
		margin-top: 0.75rem;
	}

	.sub-label {
		font-size: 0.72rem;
		color: #94a3b8;
		margin-bottom: 0.4rem;
		font-weight: 600;
	}

	.chip-row,
	.btn-row {
		display: flex;
		flex-wrap: wrap;
		gap: 0.35rem;
	}

	.btn-chip {
		flex: 1;
		background: #0f131b;
		border: 1px solid #2d3748;
		border-radius: 6px;
		color: #cbd5e1;
		padding: 0.35rem 0.45rem;
		font-size: 0.74rem;
		font-weight: 600;
		cursor: pointer;
	}

	.btn-chip.active,
	.btn-chip:hover {
		border-color: #3b82f6;
		color: #f8fafc;
		background: #182132;
	}

	.chip-with-icon {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: 0.3rem;
	}

	.chip-with-icon .material-symbols-outlined {
		font-size: 15px;
	}

	.flip-v-icon {
		transform: rotate(90deg);
	}

	.image-inspector-actions {
		display: flex;
		flex-direction: column;
		gap: 0.45rem;
		margin-bottom: 0.75rem;
	}

	.text-area-input {
		width: 100%;
		box-sizing: border-box;
		background: #0b0e14;
		border: 1px solid #2d3748;
		border-radius: 7px;
		padding: 0.45rem 0.55rem;
		color: #f8fafc;
		font-size: 0.84rem;
		font-family: inherit;
		resize: vertical;
		outline: none;
	}

	.text-area-input:focus {
		border-color: #3b82f6;
	}

	.font-select {
		width: 100%;
		background: #0b0e14;
		border: 1px solid #2d3748;
		border-radius: 6px;
		color: #f8fafc;
		padding: 0.4rem 0.5rem;
		font-size: 0.82rem;
		margin-bottom: 0.45rem;
	}

	.custom-font-row {
		display: flex;
		gap: 0.35rem;
		align-items: center;
	}

	.mini-swatch {
		display: inline-block;
		width: 9px;
		height: 9px;
		border-radius: 2px;
		border: 1px solid rgba(255, 255, 255, 0.35);
		vertical-align: middle;
		margin-right: 3px;
	}

	.color-control-row {
		display: flex;
		align-items: center;
		gap: 0.4rem;
		margin-bottom: 0.5rem;
	}

	.color-picker-input {
		width: 34px;
		height: 30px;
		padding: 2px;
		border: 1px solid #2d3748;
		border-radius: 6px;
		background: #0b0e14;
		cursor: pointer;
		flex-shrink: 0;
	}

	.hex-input {
		flex: 1;
		min-width: 0;
		background: #0b0e14;
		border: 1px solid #2d3748;
		border-radius: 6px;
		padding: 0.35rem 0.5rem;
		color: #f8fafc;
		font-size: 0.8rem;
		font-family: ui-monospace, monospace;
	}

	.eyedropper-btn {
		width: 30px;
		height: 30px;
		border-radius: 6px;
		border: 1px solid #2d3748;
		background: #0f131b;
		color: #cbd5e1;
		display: flex;
		align-items: center;
		justify-content: center;
		cursor: pointer;
		flex-shrink: 0;
	}

	.eyedropper-btn .material-symbols-outlined {
		font-size: 16px;
	}

	.eyedropper-btn:hover:not(:disabled) {
		border-color: #3b82f6;
		color: #f8fafc;
		background: #182132;
	}

	.eyedropper-btn:disabled {
		opacity: 0.35;
		cursor: not-allowed;
	}

	.swatch-row {
		display: flex;
		gap: 0.4rem;
		align-items: center;
	}

	.swatch-btn {
		width: 24px;
		height: 24px;
		border-radius: 6px;
		border: 2px solid #2d3748;
		cursor: pointer;
		padding: 0;
	}

	.swatch-btn.active {
		border-color: #3b82f6;
		box-shadow: 0 0 0 1px #3b82f6;
	}

	.swatch-btn.transparent-swatch {
		background:
			linear-gradient(45deg, #475569 25%, transparent 25%),
			linear-gradient(-45deg, #475569 25%, transparent 25%),
			linear-gradient(45deg, transparent 75%, #475569 75%),
			linear-gradient(-45deg, transparent 75%, #475569 75%);
		background-size: 8px 8px;
		background-position: 0 0, 0 4px, 4px -4px, -4px 0;
		background-color: #1e293b;
	}

	.full-width {
		width: 100%;
		justify-content: center;
	}

	.size-presets {
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		gap: 0.4rem;
	}

	.size-btn {
		display: flex;
		flex-direction: column;
		align-items: center;
		padding: 0.5rem 0.3rem;
		background: #0f131b;
		border: 1px solid #263042;
		border-radius: 8px;
		color: #cbd5e1;
		cursor: pointer;
		font-size: 0.75rem;
	}

	.size-btn span {
		font-size: 0.68rem;
		color: #64748b;
	}

	.size-btn.active {
		border-color: #3b82f6;
		background: rgba(37, 99, 235, 0.16);
		color: #f8fafc;
	}

	.range-input {
		width: 100%;
		accent-color: #2563eb;
	}

	.muted-note {
		font-size: 0.76rem;
		color: #94a3b8;
		line-height: 1.4;
		margin: 0 0 0.65rem;
	}

	.sample-strip {
		display: grid;
		grid-template-columns: repeat(4, 1fr);
		gap: 0.35rem;
	}

	.sample-thumb {
		aspect-ratio: 3 / 2;
		padding: 0;
		border: 2px solid transparent;
		border-radius: 6px;
		overflow: hidden;
		cursor: pointer;
		background: #0b0e14;
	}

	.sample-thumb.active {
		border-color: #3b82f6;
	}

	.sample-thumb img {
		width: 100%;
		height: 100%;
		object-fit: cover;
		display: block;
	}

	.tips-list {
		margin: 0;
		padding-left: 1rem;
		font-size: 0.75rem;
		color: #94a3b8;
		line-height: 1.65;
	}

	/* Save Modal */
	.modal-backdrop {
		position: fixed;
		inset: 0;
		background: rgba(5, 8, 14, 0.78);
		backdrop-filter: blur(6px);
		z-index: 100;
		display: flex;
		align-items: center;
		justify-content: center;
		padding: 1.5rem;
	}

	.save-modal {
		width: 100%;
		max-width: 460px;
		background: #141923;
		border: 1px solid #263042;
		border-radius: 14px;
		overflow: hidden;
		box-shadow: 0 24px 60px rgba(0, 0, 0, 0.6);
	}

	.save-header {
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding: 1rem 1.25rem;
		border-bottom: 1px solid #232c3d;
	}

	.save-header h2 {
		margin: 0;
		font-size: 1.05rem;
		color: #f8fafc;
	}

	.save-mode-tabs {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 0.4rem;
		padding: 0.65rem 1.25rem;
		background: #0f131b;
		border-bottom: 1px solid #232c3d;
	}

	.save-mode-tab {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: 0.4rem;
		padding: 0.5rem 0.65rem;
		border-radius: 8px;
		border: 1px solid transparent;
		background: transparent;
		color: #94a3b8;
		font-size: 0.8rem;
		font-weight: 600;
		cursor: pointer;
	}

	.save-mode-tab .material-symbols-outlined {
		font-size: 17px;
	}

	.save-mode-tab.active {
		background: #1e293b;
		border-color: #3b82f6;
		color: #f8fafc;
	}

	.save-body {
		padding: 1.25rem;
		display: flex;
		flex-direction: column;
		gap: 0.9rem;
	}

	.save-field {
		display: flex;
		flex-direction: column;
		gap: 0.35rem;
		font-size: 0.8rem;
		font-weight: 600;
		color: #cbd5e1;
	}

	.save-field select,
	.save-field input {
		background: #0b0e14;
		border: 1px solid #2d3748;
		border-radius: 8px;
		padding: 0.55rem 0.75rem;
		color: #f8fafc;
		font-size: 0.88rem;
	}

	.save-footer {
		display: flex;
		justify-content: flex-end;
		gap: 0.5rem;
		padding: 0.9rem 1.25rem;
		background: #0f131b;
		border-top: 1px solid #232c3d;
	}

	/* Global Drop Overlay */
	.drop-overlay {
		position: fixed;
		inset: 0;
		background: rgba(11, 14, 20, 0.72);
		backdrop-filter: blur(4px);
		z-index: 150;
		display: flex;
		align-items: center;
		justify-content: center;
		pointer-events: none;
	}

	.drop-overlay-card {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 0.5rem;
		padding: 2rem 3rem;
		border-radius: 18px;
		border: 2px dashed #3b82f6;
		background: rgba(20, 25, 35, 0.95);
		color: #f8fafc;
		box-shadow: 0 24px 60px rgba(0, 0, 0, 0.6);
	}

	.drop-overlay-card .material-symbols-outlined {
		font-size: 44px;
		color: #60a5fa;
	}

	.drop-overlay-card strong {
		font-size: 1.05rem;
	}

	.drop-overlay-card span:last-child {
		font-size: 0.82rem;
		color: #94a3b8;
	}

	/* Toast */
	.toast {
		position: fixed;
		bottom: 1.25rem;
		right: 1.25rem;
		padding: 0.7rem 1rem;
		border-radius: 10px;
		font-size: 0.84rem;
		font-weight: 600;
		z-index: 200;
		box-shadow: 0 12px 30px rgba(0, 0, 0, 0.45);
	}

	.toast-success {
		background: #065f46;
		color: #ecfdf5;
		border: 1px solid #10b981;
	}

	.toast-error {
		background: #7f1d1d;
		color: #fef2f2;
		border: 1px solid #ef4444;
	}

	.toast-info {
		background: #1e3a8a;
		color: #eff6ff;
		border: 1px solid #3b82f6;
	}
</style>
