<script>
	import { TEMPLATE_PRESETS } from '$lib/template-presets.js';
	import { AI_JSON_SCHEMA_PROMPT } from '$lib/template-webmcp.js';

	/** @type {{
	 *   open: boolean,
	 *   events: Array<{
	 *     _id: string,
	 *     title: string,
	 *     slug: string,
	 *     date?: string,
	 *     captures?: number[],
	 *     hasTemplate?: boolean,
	 *     templateFilename?: string,
	 *     templateDrafts?: Array<{ _key: string, label?: string, savedAt?: string, filename?: string }>
	 *   }>,
	 *   loadingEventId?: string | null,
	 *   onClose: () => void,
	 *   onApplyPreset: (preset: import('$lib/template-presets.js').TemplatePreset, mode: 'new' | 'add') => void,
	 *   onCloneEvent: (eventId: string, draftKey?: string) => void,
	 *   onImportXmlFile: (file: File) => void,
	 *   onImportJsonText?: (jsonText: string) => void
	 * }} */
	let {
		open,
		events = [],
		loadingEventId = null,
		onClose,
		onApplyPreset,
		onCloneEvent,
		onImportXmlFile,
		onImportJsonText
	} = $props();

	let activeTab = $state(/** @type {'presets' | 'events' | 'import'} */ ('presets'));
	let eventSearch = $state('');
	let isDraggingFile = $state(false);
	let pastedJson = $state('');
	let copiedPrompt = $state(false);

	async function copyAiPrompt() {
		try {
			await navigator.clipboard.writeText(AI_JSON_SCHEMA_PROMPT);
			copiedPrompt = true;
			setTimeout(() => (copiedPrompt = false), 2200);
		} catch {
			// ignore
		}
	}

	let eventsWithTemplates = $derived(
		events
			.filter((e) => e.hasTemplate || (e.templateDrafts && e.templateDrafts.length > 0))
			.filter((e) => {
				if (!eventSearch.trim()) return true;
				const q = eventSearch.toLowerCase();
				return (
					(e.title || '').toLowerCase().includes(q) ||
					(e.slug || '').toLowerCase().includes(q) ||
					(e.date || '').toLowerCase().includes(q) ||
					(e.templateDrafts || []).some((d) => (d.label || '').toLowerCase().includes(q))
				);
			})
	);

	/** @param {Event} e */
	function handleFileChange(e) {
		const input = /** @type {HTMLInputElement} */ (e.currentTarget);
		const file = input.files?.[0];
		if (file) {
			onImportXmlFile(file);
			input.value = '';
		}
	}

	/** @param {DragEvent} e */
	function handleDrop(e) {
		e.preventDefault();
		isDraggingFile = false;
		const file = e.dataTransfer?.files?.[0];
		if (file && /\.(xml|json)$/i.test(file.name)) {
			onImportXmlFile(file);
		}
	}
</script>

{#if open}
	<!-- svelte-ignore a11y_click_events_have_key_events -->
	<!-- svelte-ignore a11y_no_static_element_interactions -->
	<div class="modal-backdrop" onclick={onClose}>
		<div class="modal-panel" onclick={(e) => e.stopPropagation()}>
			<header class="modal-header">
				<div>
					<h2>Template Library</h2>
					<p>Start from a proven photobooth layout, clone a past Sanity event, or import an existing XML.</p>
				</div>
				<button class="icon-btn" onclick={onClose} aria-label="Close">
					<span class="material-symbols-outlined">close</span>
				</button>
			</header>

			<div class="tab-bar">
				<button
					class="tab-btn"
					class:active={activeTab === 'presets'}
					onclick={() => (activeTab = 'presets')}
				>
					<span class="material-symbols-outlined">grid_view</span>
					Default Presets ({TEMPLATE_PRESETS.length})
				</button>
				<button
					class="tab-btn"
					class:active={activeTab === 'events'}
					onclick={() => (activeTab = 'events')}
				>
					<span class="material-symbols-outlined">history</span>
					Past Sanity Events ({events.filter((e) => e.hasTemplate || (e.templateDrafts && e.templateDrafts.length > 0)).length})
				</button>
				<button
					class="tab-btn"
					class:active={activeTab === 'import'}
					onclick={() => (activeTab = 'import')}
				>
					<span class="material-symbols-outlined">upload_file</span>
					Import XML / Draft
				</button>
			</div>

			<div class="modal-body">
				{#if activeTab === 'presets'}
					<div class="preset-grid">
						{#each TEMPLATE_PRESETS as preset}
							{@const scale = preset.pageHeight > preset.pageWidth ? 110 / preset.pageHeight : 130 / preset.pageWidth}
							<div class="preset-card">
								<div class="preset-thumb-wrap">
									<svg
										width={preset.pageWidth * scale}
										height={preset.pageHeight * scale}
										viewBox="0 0 {preset.pageWidth} {preset.pageHeight}"
										class="preset-svg"
									>
										<rect width={preset.pageWidth} height={preset.pageHeight} fill="#ffffff" />
										{#each preset.layers as layer}
											{#if layer.type === 'photo'}
												<g
													transform="rotate({layer.rotation || 0} {layer.x + layer.width / 2} {layer.y + layer.height / 2})"
												>
													<rect
														x={layer.x}
														y={layer.y}
														width={layer.width}
														height={layer.height}
														fill="#1e293b"
														stroke="#3b82f6"
														stroke-width="4"
													/>
													<text
														x={layer.x + layer.width / 2}
														y={layer.y + layer.height / 2 + 12}
														text-anchor="middle"
														fill="#94a3b8"
														font-size="38"
														font-weight="700"
													>
														{layer.value}
													</text>
												</g>
											{/if}
										{/each}
									</svg>
								</div>
								<div class="preset-info">
									<div class="preset-meta">
										<span class="badge">{preset.pageWidth / 100}×{preset.pageHeight / 100}″</span>
										<span class="badge">{preset.captures} {preset.captures === 1 ? 'Photo' : 'Photos'}</span>
									</div>
									<h3>{preset.name}</h3>
									<p>{preset.description}</p>
									<div class="preset-actions">
										<button
											class="btn-primary-sm"
											onclick={() => onApplyPreset(preset, 'new')}
										>
											Start Fresh
										</button>
										<button
											class="btn-ghost-sm"
											onclick={() => onApplyPreset(preset, 'add')}
											title="Add this variation alongside your current active pages"
										>
											Add to Template
										</button>
									</div>
								</div>
							</div>
						{/each}
					</div>
				{:else if activeTab === 'events'}
					<div class="events-toolbar">
						<span class="material-symbols-outlined">search</span>
						<input
							type="text"
							placeholder="Search past events by name or date..."
							bind:value={eventSearch}
						/>
					</div>

					{#if eventsWithTemplates.length === 0}
						<div class="empty-state">
							<span class="material-symbols-outlined">folder_off</span>
							<p>No Sanity events with templates or drafts found{eventSearch ? ` matching "${eventSearch}"` : ''}.</p>
						</div>
					{:else}
						<div class="event-list">
							{#each eventsWithTemplates as ev}
								<div class="event-card">
									<div class="event-row-top">
										<div class="event-details">
											<div class="event-title">{ev.title}</div>
											<div class="event-sub">
												{#if ev.date}<span>{ev.date}</span><span>•</span>{/if}
												<span>/{ev.slug}</span>
												{#if ev.captures?.length}
													<span>•</span>
													<span>Captures: {ev.captures.join(', ')}</span>
												{/if}
												{#if ev.templateFilename}
													<span>•</span>
													<span class="mono">{ev.templateFilename}</span>
												{/if}
											</div>
										</div>
										{#if ev.hasTemplate}
											<button
												class="btn-ghost-sm"
												disabled={loadingEventId === ev._id}
												onclick={() => onCloneEvent(ev._id)}
												title="Import the published pibooth XML"
											>
												{loadingEventId === ev._id ? 'Loading...' : 'Clone Final XML'}
											</button>
										{/if}
									</div>

									{#if ev.templateDrafts && ev.templateDrafts.length > 0}
										<div class="draft-chips">
											<span class="draft-chips-label">Editable Drafts:</span>
											{#each ev.templateDrafts as d}
												{@const loadKey = `${ev._id}:${d._key}`}
												<button
													class="draft-chip-btn"
													disabled={loadingEventId === loadKey}
													onclick={() => onCloneEvent(ev._id, d._key)}
													title="Open lossless editable draft (keeps fonts, shapes & layers)"
												>
													<span class="material-symbols-outlined">edit_document</span>
													{loadingEventId === loadKey ? 'Loading...' : d.label || d.filename || 'Draft'}
												</button>
											{/each}
										</div>
									{/if}
								</div>
							{/each}
						</div>
					{/if}
				{:else}
					<div
						class="dropzone"
						class:dragging={isDraggingFile}
						ondragover={(e) => {
							e.preventDefault();
							isDraggingFile = true;
						}}
						ondragleave={() => (isDraggingFile = false)}
						ondrop={handleDrop}
					>
						<span class="material-symbols-outlined drop-icon">upload_file</span>
						<h3>Drop an editable Draft (.json) or pibooth XML (.xml)</h3>
						<p>Supports lossless <code>.draft.json</code> project files and draw.io <code>.xml</code> templates.</p>
						<label class="btn-primary-sm file-label">
							Choose .json or .xml File
							<input type="file" accept=".xml,.json,text/xml,application/xml,application/json" onchange={handleFileChange} hidden />
						</label>
					</div>

					<div class="paste-json-section">
						<div class="paste-header">
							<div>
								<h4>Paste JSON Layout (AI / From Scratch)</h4>
								<p>Paste a flat JSON layout or <code>.draft.json</code> generated in chat to load it in one click.</p>
							</div>
							<button class="btn-ghost-sm" onclick={copyAiPrompt}>
								{copiedPrompt ? 'Copied Schema!' : 'Copy AI Schema Prompt'}
							</button>
						</div>
						<textarea
							class="paste-textarea"
							rows="5"
							bind:value={pastedJson}
							placeholder={`{"pageWidth": 600, "pageHeight": 400, "dpi": 600, "layers": [...]}`}
							data-testid="paste-json-textarea"
						></textarea>
						<div class="paste-footer">
							<button
								class="btn-primary-sm"
								disabled={!pastedJson.trim()}
								data-testid="btn-load-pasted-json"
								onclick={() => {
									if (pastedJson.trim()) {
										onImportJsonText?.(pastedJson);
										pastedJson = '';
									}
								}}
							>
								Load Pasted JSON
							</button>
						</div>
					</div>
				{/if}
			</div>
		</div>
	</div>
{/if}

<style>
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

	.modal-panel {
		width: 100%;
		max-width: 920px;
		max-height: 86vh;
		background: #141923;
		border: 1px solid #263042;
		border-radius: 16px;
		display: flex;
		flex-direction: column;
		overflow: hidden;
		box-shadow: 0 28px 70px rgba(0, 0, 0, 0.6);
		color: #e2e8f0;
	}

	.modal-header {
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		padding: 1.25rem 1.5rem 1rem;
		border-bottom: 1px solid #232c3d;
	}

	.modal-header h2 {
		margin: 0;
		font-size: 1.2rem;
		font-weight: 700;
		color: #f8fafc;
	}

	.modal-header p {
		margin: 0.25rem 0 0;
		font-size: 0.85rem;
		color: #94a3b8;
	}

	.icon-btn {
		background: transparent;
		border: 1px solid #2d3748;
		color: #94a3b8;
		border-radius: 8px;
		width: 34px;
		height: 34px;
		display: flex;
		align-items: center;
		justify-content: center;
		cursor: pointer;
	}

	.icon-btn:hover {
		color: #f8fafc;
		border-color: #475569;
	}

	.tab-bar {
		display: flex;
		gap: 0.5rem;
		padding: 0.75rem 1.5rem;
		background: #0f131b;
		border-bottom: 1px solid #232c3d;
	}

	.tab-btn {
		display: inline-flex;
		align-items: center;
		gap: 0.4rem;
		padding: 0.5rem 0.9rem;
		border-radius: 8px;
		border: 1px solid transparent;
		background: transparent;
		color: #94a3b8;
		font-size: 0.85rem;
		font-weight: 600;
		cursor: pointer;
	}

	.tab-btn .material-symbols-outlined {
		font-size: 18px;
	}

	.tab-btn.active {
		background: #1e293b;
		border-color: #334155;
		color: #f8fafc;
	}

	.modal-body {
		padding: 1.25rem 1.5rem 1.5rem;
		overflow-y: auto;
		flex: 1;
	}

	.preset-grid {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
		gap: 1rem;
	}

	.preset-card {
		background: #0f131b;
		border: 1px solid #232c3d;
		border-radius: 12px;
		overflow: hidden;
		display: flex;
		flex-direction: column;
	}

	.preset-thumb-wrap {
		height: 140px;
		background: #090c12;
		display: flex;
		align-items: center;
		justify-content: center;
		padding: 0.75rem;
		border-bottom: 1px solid #1e293b;
	}

	.preset-svg {
		box-shadow: 0 6px 18px rgba(0, 0, 0, 0.5);
	}

	.preset-info {
		padding: 0.9rem;
		display: flex;
		flex-direction: column;
		gap: 0.45rem;
		flex: 1;
	}

	.preset-meta {
		display: flex;
		gap: 0.35rem;
	}

	.badge {
		font-size: 0.7rem;
		font-weight: 600;
		padding: 2px 7px;
		border-radius: 999px;
		background: #1e293b;
		color: #93c5fd;
	}

	.preset-info h3 {
		margin: 0;
		font-size: 0.95rem;
		font-weight: 600;
		color: #f8fafc;
	}

	.preset-info p {
		margin: 0;
		font-size: 0.78rem;
		color: #94a3b8;
		line-height: 1.4;
		flex: 1;
	}

	.preset-actions {
		display: flex;
		gap: 0.5rem;
		margin-top: 0.4rem;
	}

	.btn-primary-sm {
		background: #2563eb;
		color: white;
		border: none;
		border-radius: 7px;
		padding: 0.45rem 0.75rem;
		font-size: 0.8rem;
		font-weight: 600;
		cursor: pointer;
	}

	.btn-primary-sm:hover:not(:disabled) {
		background: #1d4ed8;
	}

	.btn-primary-sm:disabled {
		opacity: 0.6;
		cursor: wait;
	}

	.btn-ghost-sm {
		background: transparent;
		color: #cbd5e1;
		border: 1px solid #334155;
		border-radius: 7px;
		padding: 0.45rem 0.75rem;
		font-size: 0.8rem;
		font-weight: 600;
		cursor: pointer;
	}

	.btn-ghost-sm:hover {
		background: #1e293b;
	}

	.events-toolbar {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		background: #0b0e14;
		border: 1px solid #2d3748;
		border-radius: 8px;
		padding: 0.5rem 0.75rem;
		margin-bottom: 1rem;
		color: #94a3b8;
	}

	.events-toolbar input {
		background: transparent;
		border: none;
		outline: none;
		color: #f8fafc;
		font-size: 0.9rem;
		width: 100%;
	}

	.event-list {
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
	}

	.event-card {
		display: flex;
		flex-direction: column;
		gap: 0.6rem;
		padding: 0.85rem 1rem;
		background: #0f131b;
		border: 1px solid #232c3d;
		border-radius: 10px;
	}

	.event-row-top {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 1rem;
	}

	.draft-chips {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.4rem;
		padding-top: 0.5rem;
		border-top: 1px solid #1e293b;
	}

	.draft-chips-label {
		font-size: 0.72rem;
		font-weight: 600;
		color: #64748b;
		margin-right: 0.15rem;
	}

	.draft-chip-btn {
		display: inline-flex;
		align-items: center;
		gap: 0.3rem;
		background: rgba(37, 99, 235, 0.14);
		border: 1px solid rgba(59, 130, 246, 0.4);
		color: #93c5fd;
		border-radius: 7px;
		padding: 0.3rem 0.6rem;
		font-size: 0.76rem;
		font-weight: 600;
		cursor: pointer;
	}

	.draft-chip-btn:hover:not(:disabled) {
		background: #2563eb;
		border-color: #2563eb;
		color: #ffffff;
	}

	.draft-chip-btn:disabled {
		opacity: 0.6;
		cursor: wait;
	}

	.draft-chip-btn .material-symbols-outlined {
		font-size: 15px;
	}

	.event-title {
		font-weight: 600;
		color: #f8fafc;
		font-size: 0.95rem;
	}

	.event-sub {
		display: flex;
		flex-wrap: wrap;
		gap: 0.4rem;
		font-size: 0.78rem;
		color: #94a3b8;
		margin-top: 0.2rem;
	}

	.mono {
		font-family: ui-monospace, monospace;
		color: #93c5fd;
	}

	.empty-state {
		text-align: center;
		padding: 3rem 1rem;
		color: #64748b;
	}

	.empty-state .material-symbols-outlined {
		font-size: 40px;
		margin-bottom: 0.5rem;
	}

	.dropzone {
		border: 2px dashed #334155;
		border-radius: 14px;
		padding: 3rem 1.5rem;
		text-align: center;
		background: #0f131b;
		transition: border-color 0.15s, background 0.15s;
	}

	.dropzone.dragging {
		border-color: #3b82f6;
		background: rgba(37, 99, 235, 0.08);
	}

	.drop-icon {
		font-size: 44px;
		color: #3b82f6;
		margin-bottom: 0.5rem;
	}

	.dropzone h3 {
		margin: 0 0 0.4rem;
		color: #f8fafc;
	}

	.dropzone p {
		margin: 0 0 1.25rem;
		font-size: 0.85rem;
		color: #94a3b8;
	}

	.file-label {
		display: inline-block;
	}

	.paste-json-section {
		margin-top: 1.25rem;
		padding-top: 1.25rem;
		border-top: 1px solid #232c3d;
		display: flex;
		flex-direction: column;
		gap: 0.65rem;
	}

	.paste-header {
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		gap: 1rem;
	}

	.paste-header h4 {
		margin: 0;
		font-size: 0.92rem;
		color: #f8fafc;
	}

	.paste-header p {
		margin: 0.2rem 0 0;
		font-size: 0.78rem;
		color: #94a3b8;
	}

	.paste-textarea {
		width: 100%;
		box-sizing: border-box;
		background: #0b0e14;
		border: 1px solid #2d3748;
		border-radius: 10px;
		padding: 0.7rem 0.85rem;
		color: #e2e8f0;
		font-size: 0.8rem;
		font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
		resize: vertical;
		outline: none;
	}

	.paste-textarea:focus {
		border-color: #3b82f6;
	}

	.paste-footer {
		display: flex;
		justify-content: flex-end;
	}
</style>
