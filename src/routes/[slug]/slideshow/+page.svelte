<script lang="ts">
  import { onMount } from 'svelte';

  let { data } = $props();
  let event = $derived(data.event);
  let gallery = $derived(event.gallery || []);

  let currentIndex = $state(0);
  let intervalSeconds = $derived(event.slideshowIntervalSeconds || 6);

  let currentItem = $derived.by(() => {
    if (gallery.length === 0) {
      return {
        src: event.primaryImage || '/images/default_poster.jpg',
        title: event.title,
        isPromo: true,
      };
    }
    return gallery[currentIndex % gallery.length];
  });

  onMount(() => {
    const timer = setInterval(() => {
      if (gallery.length > 0) {
        currentIndex = (currentIndex + 1) % gallery.length;
      }
    }, intervalSeconds * 1000);

    return () => clearInterval(timer);
  });
</script>

<div class="slideshow-container" style="--primary: {event.colors?.primary || '#0153A4'}; --secondary: {event.colors?.secondary || '#fe6100'}">
  <div class="media-frame">
    {#if currentItem.waveformUrl || currentItem.mediaType === 'video'}
      <img src={currentItem.waveformUrl || currentItem.src} alt="Slingshot GIF" class="slide-media" />
    {:else if currentItem.src}
      <img src={currentItem.src} alt={currentItem.title || event.title} class="slide-media" />
    {/if}
  </div>

  <div class="cta-banner">
    <div class="cta-left">
      <span class="cta-badge">LIVE EVENT GALLERY</span>
      <h1 class="event-title">{event.title}</h1>
      <p class="cta-sub">Visit <strong>iaevent.pics/{event.slug?.current || ''}</strong> or scan to view!</p>
    </div>

    <div class="cta-right">
      <div class="qr-placeholder">
        <span class="qr-text">SCAN QR</span>
      </div>
    </div>
  </div>
</div>

<style>
  .slideshow-container {
    position: fixed;
    inset: 0;
    width: 100vw;
    height: 100vh;
    background: #000;
    display: flex;
    flex-direction: column;
    overflow: hidden;
    color: white;
    font-family: 'Inter', sans-serif;
  }

  .media-frame {
    flex: 1;
    width: 100%;
    height: 85vh;
    display: flex;
    align-items: center;
    justify-content: center;
    background: #05070d;
    position: relative;
  }

  .slide-media {
    width: 100%;
    height: 100%;
    object-fit: contain;
    animation: fadeIn 0.8s ease-in-out;
  }

  .cta-banner {
    height: 15vh;
    background: linear-gradient(135deg, var(--primary) 0%, #000000 100%);
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 1.5rem 3rem;
    border-top: 2px solid var(--secondary);
    box-shadow: 0 -10px 30px rgba(0, 0, 0, 0.7);
  }

  .cta-badge {
    background: var(--secondary);
    color: black;
    font-weight: 900;
    font-size: 0.875rem;
    padding: 0.25rem 0.75rem;
    border-radius: 9999px;
    letter-spacing: 0.1em;
  }

  .event-title {
    font-size: 2.25rem;
    font-weight: 900;
    line-height: 1.1;
  }

  .cta-sub {
    font-size: 1.25rem;
    color: #d1d5db;
  }

  .qr-placeholder {
    width: 100px;
    height: 100px;
    background: white;
    color: black;
    display: flex;
    align-items: center;
    justify-content: center;
    font-weight: 900;
    font-size: 0.875rem;
    border-radius: 0.5rem;
  }

  @keyframes fadeIn {
    from { opacity: 0; transform: scale(0.98); }
    to { opacity: 1; transform: scale(1); }
  }
</style>
