<script lang="ts">
  let { countdown = 3, isRecording = false, primaryColor = '#0153A4' } = $props<{
    countdown?: number;
    isRecording?: boolean;
    primaryColor?: string;
  }>();
</script>

<div class="countdown-container" class:flash={isRecording} style="--primary: {primaryColor}">
  {#if isRecording}
    <div class="flash-overlay"></div>
    <h1 class="action-text">SMILE! 📸</h1>
  {:else}
    <div class="countdown-circle">
      <span class="number">{countdown}</span>
    </div>
    <h2 class="get-ready">GET READY!</h2>
  {/if}
</div>

<style>
  .countdown-container {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    background: #000;
  }

  .countdown-circle {
    width: 260px;
    height: 260px;
    border-radius: 50%;
    border: 8px solid var(--primary);
    display: flex;
    align-items: center;
    justify-content: center;
    box-shadow: 0 0 50px rgba(1, 83, 164, 0.5);
    animation: scalePulse 1s ease-in-out infinite;
  }

  .number {
    font-family: 'Outfit', sans-serif;
    font-size: 8rem;
    font-weight: 900;
    color: #fff;
  }

  .get-ready {
    margin-top: 2rem;
    font-size: 2.5rem;
    font-weight: 800;
    letter-spacing: 0.1em;
    color: #d1d5db;
  }

  .action-text {
    font-family: 'Outfit', sans-serif;
    font-size: 6rem;
    font-weight: 900;
    color: #fff;
    z-index: 10;
  }

  .flash-overlay {
    position: absolute;
    inset: 0;
    background: white;
    animation: flashAnim 0.3s ease-out forwards;
  }

  @keyframes scalePulse {
    0% { transform: scale(0.95); }
    50% { transform: scale(1.05); }
    100% { transform: scale(0.95); }
  }

  @keyframes flashAnim {
    0% { opacity: 1; }
    100% { opacity: 0; }
  }
</style>
