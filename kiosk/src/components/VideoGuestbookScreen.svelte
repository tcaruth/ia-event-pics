<script lang="ts">
  let {
    status = 'idle',
    eventTitle = 'IA Event Pics',
    primaryColor = '#0153A4',
    secondaryColor = '#fe6100',
    durationMode = 'set_duration',
    recordingSeconds = 0,
    videoUrl = '',
    onStartRecording,
    onStopRecording,
    onReRecord,
    onSubmit,
  } = $props<{
    status?: string;
    eventTitle?: string;
    primaryColor?: string;
    secondaryColor?: string;
    durationMode?: 'set_duration' | 'unlimited';
    recordingSeconds?: number;
    videoUrl?: string;
    onStartRecording?: () => void;
    onStopRecording?: () => void;
    onReRecord?: () => void;
    onSubmit?: () => void;
  }>();

  function formatTime(secs: number): string {
    const m = Math.floor(secs / 60).toString().padStart(2, '0');
    const s = (secs % 60).toString().padStart(2, '0');
    return `${m}:${s}`;
  }
</script>

<div class="video-container" style="--primary: {primaryColor}; --secondary: {secondaryColor}">
  <div class="video-preview-box">
    {#if status === 'review'}
      <!-- Video Review Mode -->
      {#if videoUrl}
        <video src={videoUrl} controls autoplay loop class="preview-media"></video>
      {:else}
        <div class="media-placeholder">VIDEO PREVIEW</div>
      {/if}
    {:else}
      <!-- Live Camera Stream -->
      <div class="live-stream-placeholder">
        <span class="live-dot">● LIVE</span>
      </div>
    {/if}
  </div>

  <div class="video-controls">
    {#if status === 'idle'}
      <span class="badge">VIDEO GUESTBOOK</span>
      <h1 class="title">{eventTitle}</h1>
      <p class="instruction">Leave a video message for the hosts!</p>
      <button class="record-start-btn" onclick={onStartRecording}>START RECORDING 🎥</button>
    {:else if status === 'recording'}
      <div class="timer-display" class:pulse={durationMode === 'unlimited' && recordingSeconds > 0 && recordingSeconds % 60 === 0}>
        <span class="timer-text">{formatTime(recordingSeconds)}</span>
      </div>
      <button class="stop-btn" onclick={onStopRecording}>STOP RECORDING 🛑</button>
    {:else if status === 'review'}
      <h2 class="review-title">REVIEW YOUR MESSAGE</h2>
      <div class="action-row">
        <button class="rerecord-btn" onclick={onReRecord}>RE-RECORD 🔄</button>
        <button class="submit-btn" onclick={onSubmit}>SUBMIT & GET QR 🚀</button>
      </div>
    {:else if status === 'processing'}
      <h2 class="review-title">PROCESSING VIDEO...</h2>
      <p class="instruction">Rendering Slingshot GIF & Poster for web gallery...</p>
    {/if}
  </div>
</div>

<style>
  .video-container {
    position: absolute;
    inset: 0;
    display: flex;
    padding: 3rem;
    gap: 3rem;
    background: #060911;
    align-items: center;
    justify-content: center;
  }

  .video-preview-box {
    flex: 1;
    height: 100%;
    max-width: 60%;
    background: #000;
    border-radius: 1.5rem;
    overflow: hidden;
    position: relative;
    box-shadow: 0 20px 50px rgba(0, 0, 0, 0.8);
    border: 2px solid rgba(255, 255, 255, 0.1);
  }

  .preview-media, .live-stream-placeholder {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  .live-stream-placeholder {
    display: flex;
    align-items: flex-start;
    padding: 1.5rem;
    background: radial-gradient(circle at center, #111827 0%, #000 100%);
  }

  .live-dot {
    background: rgba(239, 68, 68, 0.2);
    border: 1px solid #ef4444;
    color: #f87171;
    padding: 0.5rem 1rem;
    border-radius: 9999px;
    font-weight: 800;
    font-size: 0.875rem;
  }

  .video-controls {
    width: 380px;
    display: flex;
    flex-direction: column;
    gap: 1.5rem;
  }

  .badge {
    padding: 0.5rem 1.25rem;
    border-radius: 9999px;
    background: rgba(255, 255, 255, 0.1);
    border: 1px solid rgba(255, 255, 255, 0.2);
    font-size: 0.875rem;
    font-weight: 700;
    color: var(--secondary);
    width: fit-content;
  }

  .title {
    font-family: 'Outfit', sans-serif;
    font-size: 3rem;
    font-weight: 800;
    color: white;
  }

  .instruction {
    font-size: 1.25rem;
    color: #9ca3af;
  }

  .record-start-btn {
    padding: 1.5rem;
    border-radius: 1rem;
    border: none;
    background: linear-gradient(135deg, var(--primary) 0%, var(--secondary) 100%);
    color: white;
    font-size: 1.5rem;
    font-weight: 800;
    cursor: pointer;
  }

  .timer-display {
    padding: 1.5rem;
    background: rgba(255, 255, 255, 0.05);
    border-radius: 1rem;
    text-align: center;
    border: 1px solid rgba(255, 255, 255, 0.1);
  }

  .timer-display.pulse {
    animation: alertPulse 1s ease-in-out 3;
  }

  @keyframes alertPulse {
    0% { border-color: var(--secondary); transform: scale(1); }
    50% { border-color: #ef4444; transform: scale(1.05); }
    100% { border-color: var(--secondary); transform: scale(1); }
  }

  .timer-text {
    font-family: 'Outfit', sans-serif;
    font-size: 4rem;
    font-weight: 900;
    color: white;
  }

  .stop-btn {
    padding: 1.25rem;
    border-radius: 1rem;
    border: none;
    background: #ef4444;
    color: white;
    font-size: 1.25rem;
    font-weight: 800;
    cursor: pointer;
  }

  .action-row {
    display: flex;
    flex-direction: column;
    gap: 1rem;
  }

  .rerecord-btn {
    padding: 1rem;
    border-radius: 0.75rem;
    border: 1px solid rgba(255, 255, 255, 0.2);
    background: rgba(255, 255, 255, 0.08);
    color: white;
    font-weight: 700;
    cursor: pointer;
  }

  .submit-btn {
    padding: 1.25rem;
    border-radius: 0.75rem;
    border: none;
    background: var(--primary);
    color: white;
    font-size: 1.25rem;
    font-weight: 800;
    cursor: pointer;
  }
</style>
