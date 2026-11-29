<script>
	let { form } = $props();
</script>

<svelte:head>
	<title>Template Builder Login — IA Event Pics</title>
</svelte:head>

<div class="login-shell">
	<div class="login-card">
		<div class="brand-badge">
			<span class="material-symbols-outlined">dashboard_customize</span>
		</div>
		<h1>Photo Template Builder</h1>
		<p class="subtitle">Enter the master admin password to access the template studio.</p>

		<form method="POST">
			<label for="password">Master Password</label>
			<input
				id="password"
				name="password"
				type="password"
				required
				autocomplete="current-password"
				placeholder="••••••••••••"
			/>

			{#if form?.error}
				<p class="error-msg">{form.error}</p>
			{/if}

			<button type="submit">Unlock Studio</button>
		</form>
	</div>
</div>

<style>
	.login-shell {
		min-height: 100vh;
		display: flex;
		align-items: center;
		justify-content: center;
		background: #0b0e14;
		color: #e2e8f0;
		padding: 1.5rem;
		font-family: 'Inter', system-ui, sans-serif;
	}

	.login-card {
		width: 100%;
		max-width: 400px;
		background: #141923;
		border: 1px solid #232c3d;
		border-radius: 16px;
		padding: 2rem;
		box-shadow: 0 24px 60px rgba(0, 0, 0, 0.45);
	}

	.brand-badge {
		width: 48px;
		height: 48px;
		border-radius: 12px;
		background: linear-gradient(135deg, #2563eb, #7c3aed);
		display: flex;
		align-items: center;
		justify-content: center;
		margin-bottom: 1.25rem;
		color: white;
	}

	h1 {
		font-size: 1.4rem;
		font-weight: 700;
		margin: 0 0 0.4rem;
		color: #f8fafc;
	}

	.subtitle {
		font-size: 0.875rem;
		color: #94a3b8;
		margin: 0 0 1.5rem;
		line-height: 1.45;
	}

	form {
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
	}

	label {
		font-size: 0.8rem;
		font-weight: 600;
		color: #cbd5e1;
		text-transform: uppercase;
		letter-spacing: 0.04em;
	}

	input {
		background: #0b0e14;
		border: 1px solid #2d3748;
		border-radius: 8px;
		padding: 0.75rem 0.9rem;
		color: #f8fafc;
		font-size: 0.95rem;
		outline: none;
		transition: border-color 0.15s;
	}

	input:focus {
		border-color: #3b82f6;
	}

	.error-msg {
		color: #f87171;
		font-size: 0.85rem;
		margin: 0;
	}

	button {
		margin-top: 0.5rem;
		background: #2563eb;
		color: white;
		border: none;
		border-radius: 8px;
		padding: 0.8rem 1rem;
		font-weight: 600;
		font-size: 0.95rem;
		cursor: pointer;
		transition: background 0.15s;
	}

	button:hover {
		background: #1d4ed8;
	}
</style>
