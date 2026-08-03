<script lang="ts">
  let { eventTitle = 'IA Event Pics', primaryColor = '#0153A4', secondaryColor = '#fe6100', onStart } = $props<{
    eventTitle?: string;
    primaryColor?: string;
    secondaryColor?: string;
    onStart?: () => void;
  }>();
</script>

<div class="attract-container" onclick={onStart} style="--primary: {primaryColor}; --secondary: {secondaryColor}">
  <div class="glow-bg"></div>

  <div class="content">
    <span class="badge">PHOTOBOOTH READY</span>
    <h1 class="title">{eventTitle}</h1>
    <p class="subtitle">Touch screen or press the button to take a photo!</p>

    <button class="start-btn" onclick={onStart}>
      <span class="btn-text">TOUCH TO START</span>
      <span class="btn-pulse"></span>
    </button>
  </div>
</div>

<style>
  .attract-container {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    background: radial-gradient(circle at center, #111827 0%, #000000 100%);
    cursor: pointer;
    text-align: center;
    padding: 2rem;
  }

  .glow-bg {
    position: absolute;
    width: 600px;
    height: 600px;
    border-radius: 50%;
    background: var(--primary);
    filter: blur(120px);
    opacity: 0.25;
    animation: pulseGlow 4s ease-in-out infinite alternate;
  }

  @keyframes pulseGlow {
    0% { transform: scale(0.8); opacity: 0.2; }
    100% { transform: scale(1.2); opacity: 0.35; }
  }

  .content {
    position: relative;
    z-index: 10;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 1.5rem;
  }

  .badge {
    padding: 0.5rem 1.25rem;
    border-radius: 9999px;
    background: rgba(255, 255, 255, 0.1);
    border: 1px solid rgba(255, 255, 255, 0.2);
    font-size: 0.875rem;
    font-weight: 700;
    letter-spacing: 0.1em;
    color: var(--secondary);
  }

  .title {
    font-family: 'Outfit', sans-serif;
    font-size: 4.5rem;
    font-weight: 800;
    background: linear-gradient(135deg, #ffffff 0%, #d1d5db 100%);
    -webkit-background-clip: text;
    -webkit-text-fill-color: transparent;
    max-width: 900px;
    line-height: 1.1;
  }

  .subtitle {
    font-size: 1.5rem;
    color: #9ca3af;
    max-width: 600px;
  }

  .start-btn {
    position: relative;
    margin-top: 2rem;
    padding: 1.5rem 4rem;
    font-size: 1.75rem;
    font-weight: 800;
    border-radius: 9999px;
    border: none;
    background: linear-gradient(135deg, var(--primary) 0%, var(--secondary) 100%);
    color: white;
    box-shadow: 0 10px 30px rgba(0, 0, 0, 0.5);
    cursor: pointer;
    overflow: hidden;
    transition: transform 0.2s ease;
  }

  .start-btn:hover {
    transform: scale(1.05);
  }
</style>
