<script lang="ts">
  let { status = 'idle', eventTitle = 'IA Event Pics', primaryColor = '#0153A4', secondaryColor = '#fe6100' } = $props<{
    status?: string;
    eventTitle?: string;
    primaryColor?: string;
    secondaryColor?: string;
  }>();
</script>

<div class="audio-container" style="--primary: {primaryColor}; --secondary: {secondaryColor}">
  <div class="phone-card">
    <div class="handset-icon" class:recording={status === 'recording'} class:off-hook={status === 'recording' || status === 'countdown'}>
      📞
    </div>

    {#if status === 'idle'}
      <span class="badge">AUDIO GUESTBOOK</span>
      <h1 class="title">{eventTitle}</h1>
      <p class="instruction">Pick up the payphone receiver to leave a voicemail for the host!</p>
    {:else if status === 'countdown'}
      <h2 class="status-title">PLAYING GREETING...</h2>
      <p class="instruction">Listen to the host message, then leave your voicemail after the beep!</p>
    {:else if status === 'recording'}
      <div class="recording-badge">🔴 RECORDING VOICEMAIL</div>
      <h2 class="status-title">SPEAK YOUR MESSAGE</h2>
      <p class="instruction">Hang up the payphone receiver when you are finished!</p>
    {:else if status === 'processing'}
      <h2 class="status-title">SAVING VOICEMAIL...</h2>
      <p class="instruction">Rendering audio visualizer for web gallery...</p>
    {/if}
  </div>
</div>

<style>
  .audio-container {
    position: absolute;
    inset: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    background: radial-gradient(circle at center, #0f172a 0%, #000000 100%);
    padding: 3rem;
  }

  .phone-card {
    display: flex;
    flex-direction: column;
    align-items: center;
    text-align: center;
    max-width: 700px;
    gap: 1.5rem;
  }

  .handset-icon {
    font-size: 8rem;
    transition: transform 0.5s ease;
  }

  .handset-icon.off-hook {
    transform: rotate(-30deg) translateY(-20px);
  }

  .handset-icon.recording {
    animation: bounceRec 1.5s infinite alternate;
  }

  @keyframes bounceRec {
    0% { transform: scale(1) rotate(-30deg); }
    100% { transform: scale(1.15) rotate(-30deg); }
  }

  .badge {
    padding: 0.5rem 1.25rem;
    border-radius: 9999px;
    background: rgba(255, 255, 255, 0.1);
    border: 1px solid rgba(255, 255, 255, 0.2);
    font-size: 0.875rem;
    font-weight: 700;
    color: var(--secondary);
  }

  .title {
    font-family: 'Outfit', sans-serif;
    font-size: 4rem;
    font-weight: 800;
    color: white;
  }

  .status-title {
    font-family: 'Outfit', sans-serif;
    font-size: 3rem;
    font-weight: 800;
    color: var(--secondary);
  }

  .instruction {
    font-size: 1.5rem;
    color: #9ca3af;
    line-height: 1.4;
  }

  .recording-badge {
    padding: 0.75rem 1.5rem;
    background: rgba(239, 68, 68, 0.2);
    border: 1px solid #ef4444;
    color: #f87171;
    font-weight: 800;
    border-radius: 9999px;
    letter-spacing: 0.05em;
  }
</style>
