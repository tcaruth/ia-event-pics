<script>
	let { data } = $props();

	let search = $state('');

	let events = $derived(data.events || []);
	let photobooths = $derived(data.photobooths || []);
	let sanityUsage = $derived(data.sanityUsage || null);

	/** @param {number} bytes */
	function formatBytes(bytes) {
		if (!bytes || bytes <= 0) return '0 MB';
		const gb = bytes / (1024 * 1024 * 1024);
		if (gb >= 1) return `${gb.toFixed(2)} GB`;
		const mb = bytes / (1024 * 1024);
		return `${mb.toFixed(1)} MB`;
	}

	/** @param {number} pct */
	function meterLevel(pct) {
		if (pct >= 90) return 'danger';
		if (pct >= 70) return 'warn';
		return 'ok';
	}

	let totalPhotos = $derived(
		events.reduce((/** @type {number} */ sum, /** @type {any} */ ev) => sum + (Number(ev.photoCount) || 0), 0)
	);
	let assignedBoothCount = $derived(
		photobooths.filter((/** @type {any} */ b) => Boolean(b.activeEvent)).length
	);

	let filteredEvents = $derived(
		events.filter((/** @type {any} */ ev) => {
			if (!search.trim()) return true;
			const q = search.toLowerCase();
			return (
				(ev.title || '').toLowerCase().includes(q) ||
				(ev.slug || '').toLowerCase().includes(q) ||
				(ev.date || '').toLowerCase().includes(q) ||
				(ev.location || '').toLowerCase().includes(q) ||
				(ev.assignedBooths || []).some((/** @type {string} */ name) => name.toLowerCase().includes(q))
			);
		})
	);
</script>

<svelte:head>
	<title>Master Dashboard — IA Event Pics</title>
</svelte:head>

<div class="admin-shell">
	<header class="admin-header">
		<div class="brand">
			<div class="brand-icon">
				<span class="material-symbols-outlined">admin_panel_settings</span>
			</div>
			<div>
				<h1>IA Event Pics</h1>
				<p>Master Dashboard</p>
			</div>
		</div>

		<div class="header-actions">
			<a href="/admin/templates" class="btn-primary-hdr">
				<span class="material-symbols-outlined">dashboard_customize</span>
				Template Builder
			</a>
			<a href="/" class="btn-ghost">
				<span class="material-symbols-outlined">public</span>
				Public Site
			</a>
			<form method="POST" action="?/logout">
				<button type="submit" class="btn-ghost">
					<span class="material-symbols-outlined">logout</span>
					Sign Out
				</button>
			</form>
		</div>
	</header>

	<main class="admin-main">
		{#if data.loadError}
			<div class="error-banner">{data.loadError}</div>
		{/if}

		<!-- Overview Stats -->
		<section class="stats-grid">
			<div class="stat-card">
				<span class="stat-label">Total Events</span>
				<span class="stat-value">{events.length}</span>
			</div>
			<div class="stat-card">
				<span class="stat-label">Total Photos</span>
				<span class="stat-value">{totalPhotos.toLocaleString()}</span>
			</div>
			<div class="stat-card">
				<span class="stat-label">Photobooths Assigned</span>
				<span class="stat-value">{assignedBoothCount} <small>/ {photobooths.length}</small></span>
			</div>
		</section>

		<!-- Sanity Free-Tier Usage & Storage -->
		{#if sanityUsage}
			{@const storageLvl = meterLevel(sanityUsage.storagePercent)}
			{@const docsLvl = meterLevel(sanityUsage.docsPercent)}
			<section class="usage-section">
				<div class="usage-grid">
					<div class="usage-card">
						<div class="usage-header">
							<span class="stat-label">Sanity Asset Storage (Free Tier)</span>
							<span class="usage-pct level-{storageLvl}">
								{sanityUsage.storagePercent.toFixed(1)}%
							</span>
						</div>
						<div class="usage-main-val">
							{formatBytes(sanityUsage.totalBytes)}
							<small>/ {formatBytes(sanityUsage.limitBytes)}</small>
						</div>
						<div class="progress-track">
							<div
								class="progress-fill level-{storageLvl}"
								style="width: {Math.max(1.5, sanityUsage.storagePercent)}%;"
							></div>
						</div>
						<div class="usage-breakdown">
							<span>
								<strong>{sanityUsage.imageCount.toLocaleString()}</strong> images ({formatBytes(sanityUsage.imageBytes)})
							</span>
							<span>•</span>
							<span>
								<strong>{sanityUsage.fileCount.toLocaleString()}</strong> files/templates ({formatBytes(sanityUsage.fileBytes)})
							</span>
						</div>
					</div>

					<div class="usage-card">
						<div class="usage-header">
							<span class="stat-label">Sanity Documents (Free Tier)</span>
							<span class="usage-pct level-{docsLvl}">
								{sanityUsage.docsPercent.toFixed(1)}%
							</span>
						</div>
						<div class="usage-main-val">
							{sanityUsage.totalDocs.toLocaleString()}
							<small>/ {sanityUsage.docsLimit.toLocaleString()}</small>
						</div>
						<div class="progress-track">
							<div
								class="progress-fill level-{docsLvl}"
								style="width: {Math.max(1.5, sanityUsage.docsPercent)}%;"
							></div>
						</div>
						<div class="usage-breakdown">
							<span>
								<strong>{(sanityUsage.docsLimit - sanityUsage.totalDocs).toLocaleString()}</strong> remaining before 10k free limit
							</span>
						</div>
					</div>
				</div>
			</section>
		{/if}

		<!-- Photobooth Aliases & Assigned Events -->
		<section class="booths-section">
			<div class="section-bar">
				<div>
					<h2>Photobooths ({photobooths.length})</h2>
					<p class="section-sub">Active booth aliases and the event each booth is currently synced to.</p>
				</div>
			</div>

			{#if photobooths.length === 0}
				<div class="empty-card compact">
					<p>No photobooth aliases configured in Sanity yet.</p>
				</div>
			{:else}
				<div class="booths-grid">
					{#each photobooths as booth (booth._id)}
						<div class="booth-card" class:assigned={Boolean(booth.activeEvent)}>
							<div class="booth-header">
								<div class="booth-name-wrap">
									<span class="material-symbols-outlined booth-icon">photo_camera</span>
									<span class="booth-name">{booth.name}</span>
								</div>
								<span class="status-dot" class:live={Boolean(booth.activeEvent)}>
									{booth.activeEvent ? 'Assigned' : 'Idle'}
								</span>
							</div>

							{#if booth.activeEvent}
								<div class="booth-event">
									<div class="booth-event-title">{booth.activeEvent.title}</div>
									<div class="booth-event-meta">
										{#if booth.activeEvent.date}<span>{booth.activeEvent.date}</span><span>•</span>{/if}
										<span class="mono">/{booth.activeEvent.slug}</span>
									</div>
								</div>
								<div class="booth-actions">
									<a href="/{booth.activeEvent.slug}/admin" class="btn-primary-sm">
										<span class="material-symbols-outlined">tune</span>
										Event Admin
									</a>
									<a href="/{booth.activeEvent.slug}" class="btn-ghost-sm" target="_blank" rel="noreferrer">
										<span class="material-symbols-outlined">open_in_new</span>
										Gallery
									</a>
								</div>
							{:else}
								<p class="booth-unassigned">No active event assigned in Sanity.</p>
							{/if}
						</div>
					{/each}
				</div>
			{/if}
		</section>

		<!-- Events Directory -->
		<section class="events-section">
			<div class="section-bar">
				<div>
					<h2>Events ({filteredEvents.length})</h2>
					<p class="section-sub">Manage all events and jump into per-event analytics, print queues, and galleries.</p>
				</div>
				<div class="search-box">
					<span class="material-symbols-outlined">search</span>
					<input
						type="text"
						placeholder="Filter by event, date, or booth..."
						bind:value={search}
					/>
				</div>
			</div>

			{#if filteredEvents.length === 0}
				<div class="empty-card">
					<span class="material-symbols-outlined">event_busy</span>
					<p>No events found{search ? ` matching "${search}"` : ''}.</p>
				</div>
			{:else}
				<div class="events-grid">
					{#each filteredEvents as ev (ev._id)}
						<div class="event-card" class:active-booth={ev.assignedBooths?.length > 0}>
							<div class="event-top">
								<div class="event-title-row">
									<h3>{ev.title}</h3>
									{#if ev.assignedBooths?.length > 0}
										<span class="pill pill-live">{ev.assignedBooths.join(', ')}</span>
									{/if}
								</div>
								<div class="event-meta">
									{#if ev.date}<span>{ev.date}</span><span>•</span>{/if}
									{#if ev.location}<span>{ev.location}</span><span>•</span>{/if}
									<span class="mono">/{ev.slug}</span>
								</div>
							</div>

							<div class="event-stats">
								<span class="stat-chip">
									<span class="material-symbols-outlined">photo_library</span>
									{(ev.photoCount || 0).toLocaleString()} photos
								</span>
								{#if ev.captures?.length}
									<span class="stat-chip">
										<span class="material-symbols-outlined">burst_mode</span>
										{ev.captures.join(' / ')} captures
									</span>
								{/if}
							</div>

							<div class="event-actions">
								<a href="/{ev.slug}/admin" class="btn-primary-sm">
									<span class="material-symbols-outlined">tune</span>
									Event Admin
								</a>
								<a href="/{ev.slug}" class="btn-ghost-sm" target="_blank" rel="noreferrer">
									<span class="material-symbols-outlined">open_in_new</span>
									Gallery
								</a>
							</div>
						</div>
					{/each}
				</div>
			{/if}
		</section>
	</main>
</div>

<style>
	.admin-shell {
		min-height: 100vh;
		background: #0b0e14;
		color: #e2e8f0;
		font-family: 'Inter', system-ui, sans-serif;
	}

	.admin-header {
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding: 1rem 2rem;
		background: #141923;
		border-bottom: 1px solid #232c3d;
		flex-wrap: wrap;
		gap: 1rem;
	}

	.brand {
		display: flex;
		align-items: center;
		gap: 0.85rem;
	}

	.brand-icon {
		width: 40px;
		height: 40px;
		border-radius: 10px;
		background: linear-gradient(135deg, #2563eb, #7c3aed);
		display: flex;
		align-items: center;
		justify-content: center;
		color: white;
	}

	.brand h1 {
		margin: 0;
		font-size: 1.05rem;
		font-weight: 700;
		color: #f8fafc;
	}

	.brand p {
		margin: 0;
		font-size: 0.78rem;
		color: #94a3b8;
	}

	.header-actions {
		display: flex;
		align-items: center;
		gap: 0.6rem;
		flex-wrap: wrap;
	}

	.btn-primary-hdr {
		display: inline-flex;
		align-items: center;
		gap: 0.4rem;
		padding: 0.45rem 0.85rem;
		border-radius: 8px;
		background: #2563eb;
		color: white;
		font-size: 0.82rem;
		font-weight: 600;
		text-decoration: none;
	}

	.btn-primary-hdr:hover {
		background: #1d4ed8;
	}

	.btn-primary-hdr .material-symbols-outlined {
		font-size: 17px;
	}

	.btn-ghost {
		display: inline-flex;
		align-items: center;
		gap: 0.4rem;
		padding: 0.45rem 0.8rem;
		border-radius: 8px;
		border: 1px solid #2d3748;
		background: transparent;
		color: #cbd5e1;
		font-size: 0.82rem;
		font-weight: 600;
		text-decoration: none;
		cursor: pointer;
	}

	.btn-ghost:hover {
		background: #1e293b;
		color: #f8fafc;
	}

	.btn-ghost .material-symbols-outlined {
		font-size: 17px;
	}

	.admin-main {
		max-width: 1120px;
		margin: 0 auto;
		padding: 2rem 1.5rem 4rem;
		display: flex;
		flex-direction: column;
		gap: 2rem;
	}

	/* Overview Stats */
	.stats-grid {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(210px, 1fr));
		gap: 1rem;
	}

	.stat-card {
		background: #141923;
		border: 1px solid #232c3d;
		border-radius: 14px;
		padding: 1.15rem 1.25rem;
		display: flex;
		flex-direction: column;
		gap: 0.35rem;
	}

	.stat-label {
		font-size: 0.75rem;
		font-weight: 600;
		text-transform: uppercase;
		letter-spacing: 0.05em;
		color: #94a3b8;
	}

	.stat-value {
		font-size: 1.85rem;
		font-weight: 800;
		color: #f8fafc;
		line-height: 1.1;
	}

	.stat-value small {
		font-size: 1rem;
		font-weight: 600;
		color: #64748b;
	}

	/* Sanity Usage Cards */
	.usage-grid {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(320px, 1fr));
		gap: 1rem;
	}

	.usage-card {
		background: #141923;
		border: 1px solid #232c3d;
		border-radius: 14px;
		padding: 1.15rem 1.25rem;
		display: flex;
		flex-direction: column;
		gap: 0.55rem;
	}

	.usage-header {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem;
	}

	.usage-pct {
		font-size: 0.78rem;
		font-weight: 700;
		padding: 0.14rem 0.5rem;
		border-radius: 999px;
		font-family: ui-monospace, monospace;
	}

	.usage-pct.level-ok {
		background: rgba(16, 185, 129, 0.14);
		color: #34d399;
	}

	.usage-pct.level-warn {
		background: rgba(245, 158, 11, 0.16);
		color: #fbbf24;
	}

	.usage-pct.level-danger {
		background: rgba(239, 68, 68, 0.18);
		color: #f87171;
	}

	.usage-main-val {
		font-size: 1.45rem;
		font-weight: 800;
		color: #f8fafc;
	}

	.usage-main-val small {
		font-size: 0.9rem;
		font-weight: 600;
		color: #64748b;
	}

	.progress-track {
		height: 8px;
		border-radius: 999px;
		background: #0b0e14;
		border: 1px solid #1e293b;
		overflow: hidden;
	}

	.progress-fill {
		height: 100%;
		border-radius: 999px;
		transition: width 0.25s ease;
	}

	.progress-fill.level-ok {
		background: linear-gradient(90deg, #10b981, #34d399);
	}

	.progress-fill.level-warn {
		background: linear-gradient(90deg, #d97706, #fbbf24);
	}

	.progress-fill.level-danger {
		background: linear-gradient(90deg, #dc2626, #f87171);
	}

	.usage-breakdown {
		display: flex;
		flex-wrap: wrap;
		gap: 0.4rem;
		font-size: 0.78rem;
		color: #94a3b8;
	}

	.usage-breakdown strong {
		color: #cbd5e1;
	}

	/* Section Headers */
	.section-bar {
		display: flex;
		align-items: flex-end;
		justify-content: space-between;
		gap: 1rem;
		flex-wrap: wrap;
		margin-bottom: 1rem;
	}

	.section-bar h2 {
		margin: 0;
		font-size: 1.1rem;
		color: #f8fafc;
	}

	.section-sub {
		margin: 0.2rem 0 0;
		font-size: 0.84rem;
		color: #94a3b8;
	}

	/* Photobooths Grid */
	.booths-grid {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(290px, 1fr));
		gap: 1rem;
	}

	.booth-card {
		background: #141923;
		border: 1px solid #232c3d;
		border-radius: 14px;
		padding: 1.1rem 1.2rem;
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
	}

	.booth-card.assigned {
		border-color: rgba(16, 185, 129, 0.45);
	}

	.booth-header {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem;
	}

	.booth-name-wrap {
		display: flex;
		align-items: center;
		gap: 0.5rem;
	}

	.booth-icon {
		color: #60a5fa;
		font-size: 20px;
	}

	.booth-name {
		font-size: 1rem;
		font-weight: 700;
		color: #f8fafc;
		letter-spacing: 0.02em;
	}

	.status-dot {
		font-size: 0.7rem;
		font-weight: 700;
		text-transform: uppercase;
		letter-spacing: 0.04em;
		padding: 0.16rem 0.5rem;
		border-radius: 999px;
		background: #1e293b;
		color: #94a3b8;
	}

	.status-dot.live {
		background: rgba(16, 185, 129, 0.16);
		color: #34d399;
		border: 1px solid rgba(16, 185, 129, 0.4);
	}

	.booth-event-title {
		font-size: 0.94rem;
		font-weight: 600;
		color: #e2e8f0;
	}

	.booth-event-meta {
		display: flex;
		flex-wrap: wrap;
		gap: 0.35rem;
		font-size: 0.76rem;
		color: #94a3b8;
		margin-top: 0.15rem;
	}

	.booth-unassigned {
		margin: 0;
		font-size: 0.82rem;
		color: #64748b;
	}

	.booth-actions {
		display: flex;
		gap: 0.45rem;
		padding-top: 0.45rem;
		border-top: 1px solid #1e293b;
	}

	/* Search */
	.search-box {
		display: flex;
		align-items: center;
		gap: 0.45rem;
		background: #141923;
		border: 1px solid #263042;
		border-radius: 9px;
		padding: 0.45rem 0.75rem;
		color: #94a3b8;
		min-width: 250px;
	}

	.search-box input {
		background: transparent;
		border: none;
		outline: none;
		color: #f8fafc;
		font-size: 0.88rem;
		width: 100%;
	}

	.error-banner {
		background: rgba(239, 68, 68, 0.14);
		border: 1px solid rgba(239, 68, 68, 0.4);
		color: #fca5a5;
		padding: 0.85rem 1rem;
		border-radius: 10px;
		font-size: 0.88rem;
	}

	.empty-card {
		text-align: center;
		padding: 3rem 1rem;
		background: #141923;
		border: 1px solid #232c3d;
		border-radius: 14px;
		color: #64748b;
	}

	.empty-card.compact {
		padding: 1.5rem 1rem;
	}

	.empty-card p {
		margin: 0;
	}

	.empty-card .material-symbols-outlined {
		font-size: 40px;
		margin-bottom: 0.5rem;
	}

	/* Events Grid */
	.events-grid {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(320px, 1fr));
		gap: 1rem;
	}

	.event-card {
		background: #141923;
		border: 1px solid #232c3d;
		border-radius: 14px;
		padding: 1.15rem;
		display: flex;
		flex-direction: column;
		gap: 0.8rem;
	}

	.event-card.active-booth {
		border-color: rgba(16, 185, 129, 0.45);
	}

	.event-title-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem;
	}

	.event-card h3 {
		margin: 0;
		font-size: 1rem;
		font-weight: 700;
		color: #f8fafc;
	}

	.pill-live {
		font-size: 0.68rem;
		font-weight: 700;
		text-transform: uppercase;
		letter-spacing: 0.04em;
		padding: 0.18rem 0.5rem;
		border-radius: 999px;
		background: rgba(16, 185, 129, 0.16);
		color: #34d399;
		border: 1px solid rgba(16, 185, 129, 0.4);
		white-space: nowrap;
	}

	.event-meta {
		display: flex;
		flex-wrap: wrap;
		gap: 0.35rem;
		font-size: 0.78rem;
		color: #94a3b8;
		margin-top: 0.25rem;
	}

	.mono {
		font-family: ui-monospace, monospace;
		color: #93c5fd;
	}

	.event-stats {
		display: flex;
		flex-wrap: wrap;
		gap: 0.4rem;
	}

	.stat-chip {
		display: inline-flex;
		align-items: center;
		gap: 0.3rem;
		font-size: 0.74rem;
		font-weight: 600;
		padding: 0.2rem 0.55rem;
		border-radius: 999px;
		background: #0f131b;
		border: 1px solid #232c3d;
		color: #cbd5e1;
	}

	.stat-chip .material-symbols-outlined {
		font-size: 14px;
	}

	.event-actions {
		display: flex;
		flex-wrap: wrap;
		gap: 0.45rem;
		margin-top: auto;
		padding-top: 0.45rem;
		border-top: 1px solid #1e293b;
	}

	.btn-primary-sm,
	.btn-ghost-sm {
		display: inline-flex;
		align-items: center;
		gap: 0.3rem;
		padding: 0.42rem 0.72rem;
		border-radius: 7px;
		font-size: 0.78rem;
		font-weight: 600;
		text-decoration: none;
		white-space: nowrap;
	}

	.btn-primary-sm .material-symbols-outlined,
	.btn-ghost-sm .material-symbols-outlined {
		font-size: 15px;
	}

	.btn-primary-sm {
		background: #2563eb;
		color: white;
	}

	.btn-primary-sm:hover {
		background: #1d4ed8;
	}

	.btn-ghost-sm {
		background: transparent;
		color: #94a3b8;
		border: 1px solid #263042;
	}

	.btn-ghost-sm:hover {
		color: #f8fafc;
		border-color: #475569;
	}
</style>
