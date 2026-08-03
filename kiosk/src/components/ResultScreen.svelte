<script lang="ts">
  let {
    captureUrl = '',
    qrUrl = '',
    primaryColor = '#0153A4',
    secondaryColor = '#fe6100',
    onPrint,
    onDone
  } = $props<{
    captureUrl?: string;
    qrUrl?: string;
    primaryColor?: string;
    secondaryColor?: string;
    onPrint?: (copies: number) => void;
    onDone?: () => void;
  }>();

  let copies = $state(1);
  let isPrintQueued = $state(false);

  function handlePrint() {
    if (onPrint) onPrint(copies);
    isPrintQueued = true;
  }
</script>

<div class="result-container" style="--primary: {primaryColor}; --secondary: {secondaryColor}">
  <div class="preview-card">
    {#if captureUrl}
      <img src={captureUrl} alt="Captured Photo" class="photo-img" />
    {:else}
      <div class="photo-placeholder">PHOTO COMPOSITE</div>
    {/if}
  </div>

  <div class="sidebar">
    <div class="qr-section">
      <h3>GET YOUR DIGITAL COPY</h3>
      <p>Scan with your phone camera:</p>
      {#if qrUrl}
        <div class="qr-box">
          <!-- Render QR Code or placeholder -->
          <div class="qr-code-display">{qrUrl}</div>
        </div>
      {/if}
    </div>

    <div class="print-section">
      <h3>PRINT YOUR PHOTO</h3>
      {#if isPrintQueued}
        <div class="queued-badge">✓ {copies} COPY/COPIES QUEUED TO PRINT!</div>
      {:else}
        <div class="qty-selector">
          <button class="qty-btn" onclick={() => copies = Math.max(1, copies - 1)}>-</button>
          <span class="qty-number">{copies}</span>
          <button class="qty-btn" onclick={() => copies = Math.min(10, copies + 1)}>+</button>
        </div>
        <button class="print-btn" onclick={handlePrint}>PRINT NOW 🖨️</button>
      {/if}
    </div>

    <button class="done-btn" onclick={onDone}>DONE / BACK TO START</button>
  </div>
</div>

<style>
  .result-container {
    position: absolute;
    inset: 0;
    display: flex;
    padding: 3rem;
    gap: 3rem;
    background: #090d16;
    align-items: center;
    justify-content: center;
  }

  .preview-card {
    flex: 1;
    height: 100%;
    max-width: 60%;
    background: #000;
    border-radius: 1.5rem;
    overflow: hidden;
    display: flex;
    align-items: center;
    justify-content: center;
    box-shadow: 0 20px 50px rgba(0, 0, 0, 0.7);
    border: 2px solid rgba(255, 255, 255, 0.1);
  }

  .photo-img {
    width: 100%;
    height: 100%;
    object-fit: contain;
  }

  .photo-placeholder {
    font-size: 2rem;
    font-weight: 800;
    color: #4b5563;
  }

  .sidebar {
    width: 380px;
    display: flex;
    flex-direction: column;
    gap: 2rem;
  }

  .qr-section, .print-section {
    background: rgba(255, 255, 255, 0.05);
    padding: 1.5rem;
    border-radius: 1rem;
    border: 1px solid rgba(255, 255, 255, 0.1);
  }

  h3 {
    font-size: 1.25rem;
    font-weight: 800;
    color: #fff;
    margin-bottom: 0.5rem;
  }

  p {
    font-size: 0.875rem;
    color: #9ca3af;
    margin-bottom: 1rem;
  }

  .qty-selector {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 1.5rem;
    margin-bottom: 1rem;
  }

  .qty-btn {
    width: 48px;
    height: 48px;
    border-radius: 50%;
    border: 1px solid rgba(255, 255, 255, 0.2);
    background: rgba(255, 255, 255, 0.1);
    color: white;
    font-size: 1.5rem;
    font-weight: 700;
    cursor: pointer;
  }

  .qty-number {
    font-size: 2rem;
    font-weight: 900;
    color: white;
  }

  .print-btn {
    width: 100%;
    padding: 1rem;
    border-radius: 0.75rem;
    border: none;
    background: var(--primary);
    color: white;
    font-size: 1.25rem;
    font-weight: 800;
    cursor: pointer;
  }

  .queued-badge {
    padding: 1rem;
    background: rgba(16, 185, 129, 0.2);
    border: 1px solid #10b981;
    color: #34d399;
    border-radius: 0.75rem;
    font-weight: 700;
    text-align: center;
  }

  .done-btn {
    width: 100%;
    padding: 1.25rem;
    border-radius: 1rem;
    border: 1px solid rgba(255, 255, 255, 0.2);
    background: rgba(255, 255, 255, 0.08);
    color: white;
    font-size: 1.125rem;
    font-weight: 700;
    cursor: pointer;
  }
</style>
