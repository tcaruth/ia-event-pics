<script>
	/**
	 * Interactive visual canvas for editing a single TemplatePage.
	 * Uses Svelte 5 runes and pointer events for smooth drag, resize, and rotate.
	 */

	/** @type {{
	 *   page: import('$lib/template-xml.js').TemplatePage,
	 *   selectedLayerIds: string[],
	 *   samplePhotos: Array<{ id: string, name: string, url: string }>,
	 *   samplePhotoOffset?: number,
	 *   showSamplePhotos?: boolean,
	 *   showGuides?: boolean,
	 *   snapToGrid?: boolean,
	 *   clipOverflow?: boolean,
	 *   zoom?: number,
	 *   panX?: number,
	 *   panY?: number,
	 *   onSelectLayers: (ids: string[]) => void,
	 *   onUpdateLayers: (updates: Array<{ id: string, patch: Partial<import('$lib/template-xml.js').TemplateLayer> }>) => void,
	 *   onPanChange?: (x: number, y: number) => void,
	 *   onResetView?: () => void
	 * }} */
	let {
		page,
		selectedLayerIds = [],
		samplePhotos = [],
		samplePhotoOffset = 0,
		showSamplePhotos = true,
		showGuides = true,
		snapToGrid = true,
		clipOverflow = false,
		zoom = 1,
		panX = 0,
		panY = 0,
		onSelectLayers,
		onUpdateLayers,
		onPanChange,
		onResetView
	} = $props();

	let selectedSet = $derived(new Set(selectedLayerIds));
	let selectedLayers = $derived(
		page.layers.filter((l) => l.visible !== false && selectedSet.has(l.id))
	);
	let groupBounds = $derived.by(() => {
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
			x: minX,
			y: minY,
			width: Math.max(10, maxX - minX),
			height: Math.max(10, maxY - minY)
		};
	});

	/** @type {HTMLDivElement | null} */
	let canvasEl = $state(null);

	let spacePressed = $state(false);
	let panState = $state(
		/** @type {null | { startX: number, startY: number, origPanX: number, origPanY: number }} */ (null)
	);

	// Track Spacebar for Photoshop/Figma-style Space+Drag panning
	$effect(() => {
		if (typeof window === 'undefined') return;
		/** @param {KeyboardEvent} e */
		function onKeyDown(e) {
			if (e.code !== 'Space' || e.repeat) return;
			const tag = /** @type {HTMLElement} */ (e.target)?.tagName;
			if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
			e.preventDefault();
			spacePressed = true;
		}
		/** @param {KeyboardEvent} e */
		function onKeyUp(e) {
			if (e.code === 'Space') {
				spacePressed = false;
			}
		}
		function onBlur() {
			spacePressed = false;
			panState = null;
		}
		window.addEventListener('keydown', onKeyDown);
		window.addEventListener('keyup', onKeyUp);
		window.addEventListener('blur', onBlur);
		return () => {
			window.removeEventListener('keydown', onKeyDown);
			window.removeEventListener('keyup', onKeyUp);
			window.removeEventListener('blur', onBlur);
		};
	});

	// Active alignment guides shown while dragging
	let guideX = $state(/** @type {number | null} */ (null));
	let guideY = $state(/** @type {number | null} */ (null));

	// Base display scale: fit nicely in ~540px tall viewport at zoom=1
	let baseScale = $derived(page.pageHeight > page.pageWidth ? 540 / page.pageHeight : 660 / page.pageWidth);
	let scale = $derived(baseScale * zoom);

	let dragState = $state(
		/** @type {null | {
			mode: 'move' | 'resize' | 'rotate',
			handle?: string,
			startClientX: number,
			startClientY: number,
			groupX: number,
			groupY: number,
			groupW: number,
			groupH: number,
			aspect: number,
			lockAspect: boolean,
			centerClientX?: number,
			centerClientY?: number,
			startAngleDeg?: number,
			items: Array<{
				id: string,
				origX: number,
				origY: number,
				origW: number,
				origH: number,
				origRot: number,
				origFontSize?: number
			}>
		}} */ (null)
	);

	/**
	 * Pick a raw Sanity sample photo for a given photo slot number ('1'..'4').
	 * @param {string} value
	 */
	function getSamplePhotoForSlot(value) {
		if (!samplePhotos.length) return null;
		const num = Math.max(1, parseInt(value, 10) || 1);
		const idx = (num - 1 + samplePhotoOffset) % samplePhotos.length;
		return samplePhotos[idx];
	}

	/**
	 * Snap value to 5-unit grid if enabled.
	 * @param {number} val
	 * @param {boolean} disableSnap
	 */
	function maybeSnap(val, disableSnap) {
		if (!snapToGrid || disableSnap) return Math.round(val);
		return Math.round(val / 5) * 5;
	}

	/**
	 * Start panning the stage (Middle-mouse drag, Space+drag, or dragging empty backdrop).
	 * @param {PointerEvent} e
	 */
	function handleStagePointerDown(e) {
		const isMiddleClick = e.button === 1;
		const isSpacePan = spacePressed && e.button === 0;
		const isBackdropDrag = e.button === 0 && e.target === e.currentTarget;

		if (isMiddleClick || isSpacePan || isBackdropDrag) {
			e.preventDefault();
			if (isBackdropDrag) {
				onSelectLayers([]);
			}
			/** @type {HTMLElement} */ (e.currentTarget).setPointerCapture(e.pointerId);
			panState = {
				startX: e.clientX,
				startY: e.clientY,
				origPanX: panX,
				origPanY: panY
			};
		}
	}

	/**
	 * Build snapshot items + enclosing bounds for one or more layers.
	 * @param {import('$lib/template-xml.js').TemplateLayer[]} layersToDrag
	 */
	function buildGroupSnapshot(layersToDrag) {
		let minX = Infinity;
		let minY = Infinity;
		let maxX = -Infinity;
		let maxY = -Infinity;
		const items = layersToDrag.map((l) => {
			minX = Math.min(minX, l.x);
			minY = Math.min(minY, l.y);
			maxX = Math.max(maxX, l.x + l.width);
			maxY = Math.max(maxY, l.y + l.height);
			return {
				id: l.id,
				origX: l.x,
				origY: l.y,
				origW: l.width,
				origH: l.height,
				origRot: l.rotation || 0,
				origFontSize: l.type === 'label' ? l.fontSize || 24 : undefined
			};
		});
		return {
			items,
			groupX: minX,
			groupY: minY,
			groupW: Math.max(10, maxX - minX),
			groupH: Math.max(10, maxY - minY)
		};
	}

	/**
	 * @param {PointerEvent} e
	 * @param {import('$lib/template-xml.js').TemplateLayer} layer
	 */
	function startMove(e, layer) {
		if (e.button !== 0 || spacePressed) return;
		e.stopPropagation();

		const isToggle = e.shiftKey || e.ctrlKey || e.metaKey;
		let nextIds = selectedLayerIds;
		if (isToggle) {
			if (selectedSet.has(layer.id)) {
				nextIds = selectedLayerIds.filter((id) => id !== layer.id);
				onSelectLayers(nextIds);
				return; // Don't drag when deselecting via Shift+Click
			} else {
				nextIds = [...selectedLayerIds, layer.id];
				onSelectLayers(nextIds);
			}
		} else if (!selectedSet.has(layer.id)) {
			nextIds = [layer.id];
			onSelectLayers(nextIds);
		}

		const nextSet = new Set(nextIds);
		const targetLayers = page.layers.filter((l) => l.visible !== false && nextSet.has(l.id));
		if (targetLayers.length === 0) return;

		const snap = buildGroupSnapshot(targetLayers);
		/** @type {HTMLElement} */ (e.currentTarget).setPointerCapture(e.pointerId);
		dragState = {
			mode: 'move',
			startClientX: e.clientX,
			startClientY: e.clientY,
			...snap,
			aspect: snap.groupW / snap.groupH,
			lockAspect: targetLayers.length === 1 ? Boolean(targetLayers[0].lockAspect) : false
		};
	}

	/**
	 * @param {PointerEvent} e
	 * @param {import('$lib/template-xml.js').TemplateLayer[]} targetLayers
	 * @param {string} handle
	 */
	function startResize(e, targetLayers, handle) {
		if (e.button !== 0 || targetLayers.length === 0) return;
		e.stopPropagation();
		const snap = buildGroupSnapshot(targetLayers);
		const isSingle = targetLayers.length === 1;
		/** @type {HTMLElement} */ (e.currentTarget).setPointerCapture(e.pointerId);
		dragState = {
			mode: 'resize',
			handle,
			startClientX: e.clientX,
			startClientY: e.clientY,
			...snap,
			aspect: isSingle && targetLayers[0].lockAspect ? 1.5 : snap.groupW / snap.groupH,
			lockAspect: isSingle ? Boolean(targetLayers[0].lockAspect) : true // Multi-select scales proportionally by default
		};
	}

	/**
	 * @param {PointerEvent} e
	 * @param {import('$lib/template-xml.js').TemplateLayer[]} targetLayers
	 */
	function startRotate(e, targetLayers) {
		if (e.button !== 0 || !canvasEl || targetLayers.length === 0) return;
		e.stopPropagation();
		const snap = buildGroupSnapshot(targetLayers);
		/** @type {HTMLElement} */ (e.currentTarget).setPointerCapture(e.pointerId);
		const rect = canvasEl.getBoundingClientRect();
		const centerClientX = rect.left + (snap.groupX + snap.groupW / 2) * scale;
		const centerClientY = rect.top + (snap.groupY + snap.groupH / 2) * scale;
		const startAngleDeg = (Math.atan2(e.clientY - centerClientY, e.clientX - centerClientX) * 180) / Math.PI;

		dragState = {
			mode: 'rotate',
			startClientX: e.clientX,
			startClientY: e.clientY,
			...snap,
			aspect: snap.groupW / snap.groupH,
			lockAspect: false,
			centerClientX,
			centerClientY,
			startAngleDeg
		};
	}

	/**
	 * @param {PointerEvent} e
	 */
	function handlePointerMove(e) {
		if (panState) {
			const nx = Math.round(panState.origPanX + (e.clientX - panState.startX));
			const ny = Math.round(panState.origPanY + (e.clientY - panState.startY));
			onPanChange?.(nx, ny);
			return;
		}
		if (!dragState) return;
		const dx = (e.clientX - dragState.startClientX) / scale;
		const dy = (e.clientY - dragState.startClientY) / scale;

		if (dragState.mode === 'move') {
			let nx = maybeSnap(dragState.groupX + dx, e.altKey);
			let ny = maybeSnap(dragState.groupY + dy, e.altKey);

			// Smart center snapping for the single layer or group bounding box
			const pageCenterX = page.pageWidth / 2;
			const pageCenterY = page.pageHeight / 2;
			const boxCenterX = nx + dragState.groupW / 2;
			const boxCenterY = ny + dragState.groupH / 2;

			if (!e.altKey && Math.abs(boxCenterX - pageCenterX) <= 5) {
				nx = Math.round(pageCenterX - dragState.groupW / 2);
				guideX = pageCenterX;
			} else {
				guideX = null;
			}

			if (!e.altKey && Math.abs(boxCenterY - pageCenterY) <= 5) {
				ny = Math.round(pageCenterY - dragState.groupH / 2);
				guideY = pageCenterY;
			} else {
				guideY = null;
			}

			const shiftX = nx - dragState.groupX;
			const shiftY = ny - dragState.groupY;
			onUpdateLayers(
				dragState.items.map((item) => ({
					id: item.id,
					patch: { x: item.origX + shiftX, y: item.origY + shiftY }
				}))
			);
		} else if (dragState.mode === 'resize' && dragState.handle) {
			const h = dragState.handle;
			let x = dragState.groupX;
			let y = dragState.groupY;
			let w = dragState.groupW;
			let height = dragState.groupH;

			const keepAspect = dragState.lockAspect !== e.shiftKey; // Shift temporarily flips lock

			if (h.includes('e')) w = Math.max(20, maybeSnap(dragState.groupW + dx, e.altKey));
			if (h.includes('s')) height = Math.max(20, maybeSnap(dragState.groupH + dy, e.altKey));
			if (h.includes('w')) {
				const nextW = Math.max(20, maybeSnap(dragState.groupW - dx, e.altKey));
				x = dragState.groupX + (dragState.groupW - nextW);
				w = nextW;
			}
			if (h.includes('n')) {
				const nextH = Math.max(20, maybeSnap(dragState.groupH - dy, e.altKey));
				y = dragState.groupY + (dragState.groupH - nextH);
				height = nextH;
			}

			// Enforce aspect ratio on corner handles
			if (keepAspect && h.length === 2) {
				const targetH = Math.round(w / dragState.aspect);
				if (h.includes('n')) {
					y = dragState.groupY + (dragState.groupH - targetH);
				}
				height = Math.max(14, targetH);
			}

			if (dragState.items.length === 1) {
				const only = dragState.items[0];
				/** @type {Partial<import('$lib/template-xml.js').TemplateLayer>} */
				const patch = { x, y, width: w, height };
				onUpdateLayers([{ id: only.id, patch }]);
			} else {
				const sx = w / dragState.groupW;
				const sy = height / dragState.groupH;
				const fontScale = (sx + sy) / 2;
				const baseX = dragState.groupX;
				const baseY = dragState.groupY;
				onUpdateLayers(
					dragState.items.map((item) => {
						/** @type {Partial<import('$lib/template-xml.js').TemplateLayer>} */
						const patch = {
							x: Math.round(x + (item.origX - baseX) * sx),
							y: Math.round(y + (item.origY - baseY) * sy),
							width: Math.max(8, Math.round(item.origW * sx)),
							height: Math.max(4, Math.round(item.origH * sy))
						};
						if (item.origFontSize != null) {
							patch.fontSize = Math.max(6, Math.round(item.origFontSize * fontScale));
						}
						return { id: item.id, patch };
					})
				);
			}
		} else if (
			dragState.mode === 'rotate' &&
			dragState.centerClientX != null &&
			dragState.centerClientY != null
		) {
			const angleRad = Math.atan2(
				e.clientY - dragState.centerClientY,
				e.clientX - dragState.centerClientX
			);
			const currentAngleDeg = (angleRad * 180) / Math.PI;

			if (dragState.items.length === 1) {
				let deg = Math.round(currentAngleDeg + 90);
				if (deg > 180) deg -= 360;
				if (deg < -180) deg += 360;
				if (e.shiftKey) deg = Math.round(deg / 15) * 15;
				onUpdateLayers([{ id: dragState.items[0].id, patch: { rotation: deg } }]);
			} else {
				let deltaDeg = Math.round(currentAngleDeg - (dragState.startAngleDeg ?? -90));
				if (e.shiftKey) deltaDeg = Math.round(deltaDeg / 15) * 15;
				const deltaRad = (deltaDeg * Math.PI) / 180;
				const cos = Math.cos(deltaRad);
				const sin = Math.sin(deltaRad);
				const gcx = dragState.groupX + dragState.groupW / 2;
				const gcy = dragState.groupY + dragState.groupH / 2;

				onUpdateLayers(
					dragState.items.map((item) => {
						const icx = item.origX + item.origW / 2 - gcx;
						const icy = item.origY + item.origH / 2 - gcy;
						const rx = icx * cos - icy * sin + gcx;
						const ry = icx * sin + icy * cos + gcy;
						let rot = Math.round(item.origRot + deltaDeg);
						while (rot > 180) rot -= 360;
						while (rot < -180) rot += 360;
						return {
							id: item.id,
							patch: {
								x: Math.round(rx - item.origW / 2),
								y: Math.round(ry - item.origH / 2),
								rotation: rot
							}
						};
					})
				);
			}
		}
	}

	function handlePointerUp() {
		panState = null;
		dragState = null;
		guideX = null;
		guideY = null;
	}

	/**
	 * Scroll wheel without Ctrl pans the stage cleanly.
	 * @param {WheelEvent} e
	 */
	function handleStageWheel(e) {
		if (e.ctrlKey || e.metaKey) return; // Handled by zoom listener
		e.preventDefault();
		onPanChange?.(Math.round(panX - e.deltaX), Math.round(panY - e.deltaY));
	}

	const HANDLES = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];
</script>

<!-- svelte-ignore a11y_click_events_have_key_events -->
<!-- svelte-ignore a11y_no_static_element_interactions -->
<div
	class="stage-backdrop"
	class:pan-ready={spacePressed}
	class:panning={Boolean(panState)}
	onpointerdown={handleStagePointerDown}
	onpointermove={handlePointerMove}
	onpointerup={handlePointerUp}
	onwheel={handleStageWheel}
>
	<div class="canvas-wrapper" style="transform: translate({panX}px, {panY}px);">
		<div class="dimension-pill">
			{(page.pageWidth / 100).toFixed(0)}″ × {(page.pageHeight / 100).toFixed(0)}″
			<span class="dim-sep">•</span>
			{page.pageWidth}×{page.pageHeight}
			<span class="dim-sep">•</span>
			{page.dpi} DPI
		</div>

		<div
			bind:this={canvasEl}
			class="page-canvas"
			class:clip-overflow={clipOverflow}
			style="width: {page.pageWidth * scale}px; height: {page.pageHeight * scale}px;"
		>
			<!-- Optional grid overlay -->
			{#if showGuides}
				<div
					class="grid-overlay"
					style="background-size: {10 * scale}px {10 * scale}px;"
				></div>
			{/if}

			<!-- Layers in exact XML z-order (bottom to top) -->
			{#each page.layers as layer (layer.id)}
				{#if layer.visible !== false}
					{@const isSelected = selectedSet.has(layer.id)}
					{@const isSingleSelected = isSelected && selectedLayers.length === 1}
					{@const sample = layer.type === 'photo' ? getSamplePhotoForSlot(layer.value) : null}
					{@const flipTransform = layer.flipH || layer.flipV ? `scale(${layer.flipH ? -1 : 1}, ${layer.flipV ? -1 : 1})` : ''}
					<div
						class="layer-box layer-{layer.type}"
						class:selected={isSelected}
						style="
							left: {layer.x * scale}px;
							top: {layer.y * scale}px;
							width: {layer.width * scale}px;
							height: {layer.height * scale}px;
							transform: rotate({layer.rotation || 0}deg);
						"
						onpointerdown={(e) => startMove(e, layer)}
						onclick={(e) => e.stopPropagation()}
					>
						{#if layer.type === 'image'}
							{#if layer.imageData}
								<img
									src={layer.imageData}
									alt={layer.name}
									class="layer-img"
									style={flipTransform ? `transform: ${flipTransform};` : ''}
									draggable="false"
								/>
							{:else}
								<div class="empty-img-slot">
									<span class="material-symbols-outlined">image</span>
									<span>{layer.name}</span>
								</div>
							{/if}
						{:else if layer.type === 'photo'}
							{#if showSamplePhotos && sample}
								<img
									src={sample.url}
									alt="Sample capture {layer.value}"
									class="photo-preview-img"
									style={flipTransform ? `transform: ${flipTransform};` : ''}
									draggable="false"
								/>
								<div class="photo-badge">#{layer.value}</div>
							{:else}
								<div class="photo-placeholder">
									<span class="photo-num">{layer.value}</span>
									<span class="photo-dims">{Math.round(layer.width)}×{Math.round(layer.height)}</span>
								</div>
							{/if}
						{:else if layer.type === 'text'}
							<div class="text-placeholder" style={flipTransform ? `transform: ${flipTransform};` : ''}>
								<span>{layer.value}</span>
							</div>
						{:else if layer.type === 'label'}
							{@const opacity = layer.opacity != null ? layer.opacity : 1}
							<div
								class="static-text-box"
								style="
									font-family: {layer.fontFamily || 'Inter, sans-serif'};
									font-size: {(layer.fontSize || 24) * scale}px;
									font-weight: {layer.fontWeight || '400'};
									font-style: {layer.fontStyle || 'normal'};
									color: {layer.textColor || '#111827'};
									text-align: {layer.textAlign || 'center'};
									line-height: {layer.lineHeight || 1.2};
									letter-spacing: {(layer.letterSpacing || 0) * scale}px;
									opacity: {opacity};
									{flipTransform ? `transform: ${flipTransform};` : ''}
								"
							>
								<span class="static-text-content">{layer.text ?? ''}</span>
							</div>
						{:else if layer.type === 'shape'}
							{@const kind = layer.shapeKind || 'rect'}
							{@const opacity = layer.opacity != null ? layer.opacity : 1}
							{#if kind === 'line'}
								<div class="shape-line-wrap" style="opacity: {opacity}; {flipTransform ? `transform: ${flipTransform};` : ''}">
									<div
										class="shape-line"
										style="
											background: {layer.fillColor || '#ffffff'};
											height: {Math.max(2, layer.height * scale)}px;
										"
									></div>
								</div>
							{:else}
								<div
									class="shape-fill"
									style="
										background: {layer.fillColor && layer.fillColor !== 'transparent' ? layer.fillColor : 'transparent'};
										border: {layer.strokeWidth ? `${layer.strokeWidth * scale}px solid ${layer.strokeColor || '#000000'}` : 'none'};
										border-radius: {kind === 'ellipse' ? '50%' : `${(layer.borderRadius || 0) * scale}px`};
										opacity: {opacity};
										{flipTransform ? `transform: ${flipTransform};` : ''}
									"
								></div>
							{/if}
						{/if}

						{#if isSingleSelected}
							<!-- Rotation handle -->
							<div
								class="rotate-stem"
								onpointerdown={(e) => startRotate(e, [layer])}
								title="Drag to rotate (hold Shift for 15° snap)"
							>
								<div class="rotate-knob">
									<span class="material-symbols-outlined">refresh</span>
								</div>
							</div>

							<!-- 8 resize handles -->
							{#each HANDLES as h}
								<div
									class="resize-handle handle-{h}"
									onpointerdown={(e) => startResize(e, [layer], h)}
								></div>
							{/each}
						{/if}
					</div>
				{/if}
			{/each}

			<!-- Multi-layer Group Bounding Box with Move/Scale/Rotate handles -->
			{#if groupBounds}
				<div
					class="group-selection-box"
					style="
						left: {groupBounds.x * scale}px;
						top: {groupBounds.y * scale}px;
						width: {groupBounds.width * scale}px;
						height: {groupBounds.height * scale}px;
					"
				>
					<div
						class="rotate-stem"
						onpointerdown={(e) => startRotate(e, selectedLayers)}
						title="Drag to rotate group (hold Shift for 15° snap)"
					>
						<div class="rotate-knob">
							<span class="material-symbols-outlined">refresh</span>
						</div>
					</div>
					{#each HANDLES as h}
						<div
							class="resize-handle handle-{h}"
							onpointerdown={(e) => startResize(e, selectedLayers, h)}
						></div>
					{/each}
				</div>
			{/if}

			<!-- Print-safe / bleed margin guide (0.1" = 10 units) -->
			{#if showGuides}
				<div
					class="safe-margin-guide"
					style="inset: {10 * scale}px;"
					title="0.1 inch print-safe margin"
				></div>
			{/if}

			<!-- Smart center snap guides -->
			{#if guideX !== null}
				<div class="snap-guide-v" style="left: {guideX * scale}px;"></div>
			{/if}
			{#if guideY !== null}
				<div class="snap-guide-h" style="top: {guideY * scale}px;"></div>
			{/if}
		</div>
	</div>

	<!-- Floating Zoom & Pan HUD -->
	<div class="view-hud" onpointerdown={(e) => e.stopPropagation()}>
		<span>{Math.round(zoom * 100)}%</span>
		{#if zoom !== 1 || panX !== 0 || panY !== 0}
			<button class="hud-reset-btn" onclick={() => onResetView?.()} title="Reset zoom & pan (Ctrl+0)">
				Reset View
			</button>
		{/if}
	</div>
</div>

<style>
	.stage-backdrop {
		flex: 1;
		overflow: hidden;
		display: flex;
		align-items: center;
		justify-content: center;
		padding: 2.5rem;
		background:
			radial-gradient(circle at 1px 1px, rgba(148, 163, 184, 0.12) 1px, transparent 0);
		background-size: 24px 24px;
		background-color: #0d1117;
		user-select: none;
		position: relative;
		cursor: default;
	}

	.stage-backdrop.pan-ready {
		cursor: grab;
	}

	.stage-backdrop.panning {
		cursor: grabbing;
	}

	.stage-backdrop.pan-ready .layer-box,
	.stage-backdrop.panning .layer-box {
		pointer-events: none;
	}

	.view-hud {
		position: absolute;
		bottom: 0.9rem;
		left: 0.9rem;
		display: inline-flex;
		align-items: center;
		gap: 0.5rem;
		background: rgba(20, 25, 35, 0.88);
		border: 1px solid #263042;
		border-radius: 999px;
		padding: 0.28rem 0.7rem;
		font-size: 0.74rem;
		font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
		color: #cbd5e1;
		backdrop-filter: blur(6px);
		z-index: 65;
	}

	.hud-reset-btn {
		background: #1e293b;
		border: 1px solid #334155;
		color: #93c5fd;
		border-radius: 999px;
		padding: 0.12rem 0.5rem;
		font-size: 0.7rem;
		font-family: 'Inter', system-ui, sans-serif;
		font-weight: 600;
		cursor: pointer;
	}

	.hud-reset-btn:hover {
		background: #2563eb;
		border-color: #2563eb;
		color: white;
	}

	.canvas-wrapper {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 0.75rem;
	}

	.dimension-pill {
		font-size: 0.75rem;
		color: #94a3b8;
		background: rgba(20, 25, 35, 0.85);
		border: 1px solid #232c3d;
		border-radius: 999px;
		padding: 0.25rem 0.75rem;
		font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
	}

	.dim-sep {
		margin: 0 0.35rem;
		opacity: 0.4;
	}

	.page-canvas {
		position: relative;
		background: #ffffff;
		box-shadow:
			0 24px 60px rgba(0, 0, 0, 0.6),
			0 0 0 1px rgba(255, 255, 255, 0.12);
		overflow: visible;
	}

	.page-canvas.clip-overflow {
		overflow: hidden;
	}

	.grid-overlay {
		position: absolute;
		inset: 0;
		pointer-events: none;
		background-image:
			linear-gradient(to right, rgba(59, 130, 246, 0.08) 1px, transparent 1px),
			linear-gradient(to bottom, rgba(59, 130, 246, 0.08) 1px, transparent 1px);
		z-index: 1;
	}

	.safe-margin-guide {
		position: absolute;
		border: 1px dashed rgba(56, 189, 248, 0.45);
		pointer-events: none;
		z-index: 40;
	}

	.snap-guide-v {
		position: absolute;
		top: 0;
		bottom: 0;
		width: 1px;
		background: #22d3ee;
		pointer-events: none;
		z-index: 60;
	}

	.snap-guide-h {
		position: absolute;
		left: 0;
		right: 0;
		height: 1px;
		background: #22d3ee;
		pointer-events: none;
		z-index: 60;
	}

	.layer-box {
		position: absolute;
		transform-origin: center center;
		cursor: grab;
		box-sizing: border-box;
		z-index: 10;
	}

	.layer-box:active {
		cursor: grabbing;
	}

	.layer-box.selected {
		outline: 2px solid #3b82f6;
		outline-offset: 0px;
	}

	.group-selection-box {
		position: absolute;
		border: 2px dashed #38bdf8;
		pointer-events: none;
		box-sizing: border-box;
		z-index: 45;
	}

	.group-selection-box .resize-handle,
	.group-selection-box .rotate-stem {
		pointer-events: auto;
	}

	.layer-box:hover:not(.selected) {
		outline: 1px dashed rgba(59, 130, 246, 0.65);
	}

	.layer-img {
		width: 100%;
		height: 100%;
		object-fit: fill;
		display: block;
		pointer-events: none;
	}

	.empty-img-slot {
		width: 100%;
		height: 100%;
		background: rgba(100, 116, 139, 0.15);
		border: 1px dashed #64748b;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		color: #475569;
		font-size: 0.75rem;
		gap: 0.25rem;
	}

	.photo-preview-img {
		width: 100%;
		height: 100%;
		object-fit: cover;
		display: block;
		pointer-events: none;
	}

	.photo-badge {
		position: absolute;
		top: 6px;
		left: 6px;
		background: rgba(15, 23, 42, 0.75);
		color: #f8fafc;
		font-size: 0.7rem;
		font-weight: 700;
		padding: 2px 6px;
		border-radius: 4px;
		pointer-events: none;
		backdrop-filter: blur(4px);
	}

	.photo-placeholder {
		width: 100%;
		height: 100%;
		background: #111827;
		color: #f8fafc;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 2px;
		pointer-events: none;
	}

	.photo-num {
		font-size: 1.5rem;
		font-weight: 800;
		line-height: 1;
	}

	.photo-dims {
		font-size: 0.68rem;
		opacity: 0.65;
		font-family: ui-monospace, monospace;
	}

	.text-placeholder {
		width: 100%;
		height: 100%;
		border: 1px dashed #0f172a;
		background: rgba(255, 255, 255, 0.45);
		color: #0f172a;
		display: flex;
		align-items: center;
		justify-content: center;
		font-size: 0.75rem;
		font-weight: 600;
		font-family: ui-monospace, monospace;
		pointer-events: none;
	}

	.static-text-box {
		width: 100%;
		height: 100%;
		display: flex;
		align-items: center;
		justify-content: center;
		overflow: visible;
		pointer-events: none;
		box-sizing: border-box;
	}

	.static-text-content {
		width: 100%;
		white-space: pre-wrap;
		word-break: break-word;
	}

	.shape-fill {
		width: 100%;
		height: 100%;
		box-sizing: border-box;
		pointer-events: none;
	}

	.shape-line-wrap {
		width: 100%;
		height: 100%;
		display: flex;
		align-items: center;
		pointer-events: none;
	}

	.shape-line {
		width: 100%;
		border-radius: 999px;
	}

	/* Resize Handles */
	.resize-handle {
		position: absolute;
		width: 10px;
		height: 10px;
		background: #ffffff;
		border: 2px solid #2563eb;
		border-radius: 2px;
		z-index: 50;
		box-sizing: border-box;
	}

	.handle-nw { top: -5px; left: -5px; cursor: nwse-resize; }
	.handle-n  { top: -5px; left: calc(50% - 5px); cursor: ns-resize; }
	.handle-ne { top: -5px; right: -5px; cursor: nesw-resize; }
	.handle-e  { top: calc(50% - 5px); right: -5px; cursor: ew-resize; }
	.handle-se { bottom: -5px; right: -5px; cursor: nwse-resize; }
	.handle-s  { bottom: -5px; left: calc(50% - 5px); cursor: ns-resize; }
	.handle-sw { bottom: -5px; left: -5px; cursor: nesw-resize; }
	.handle-w  { top: calc(50% - 5px); left: -5px; cursor: ew-resize; }

	/* Rotation Handle */
	.rotate-stem {
		position: absolute;
		top: -28px;
		left: 50%;
		transform: translateX(-50%);
		height: 28px;
		width: 2px;
		background: #3b82f6;
		cursor: grab;
		z-index: 50;
	}

	.rotate-knob {
		position: absolute;
		top: -10px;
		left: 50%;
		transform: translateX(-50%);
		width: 20px;
		height: 20px;
		border-radius: 50%;
		background: #2563eb;
		color: white;
		display: flex;
		align-items: center;
		justify-content: center;
		box-shadow: 0 2px 6px rgba(0, 0, 0, 0.35);
	}

	.rotate-knob .material-symbols-outlined {
		font-size: 13px;
	}
</style>
