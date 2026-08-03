<script>
  let {
    items = [],
    eventTitle = 'Event Gallery',
    filterMode = 'tabs',
    sortOrder = 'newest_first',
    audioPrivacyMode = 'public'
  } = $props();

  let selectedCategory = $state('All');
  let autoRefresh = $state(false);
  let activeLightboxItem = $state(null);
  let activeVideoModalItem = $state(null);

  // Compute available categories with non-empty items
  let availableCategories = $derived.by(() => {
    const cats = new Set();
    items.forEach((item) => {
      const type = item.mediaType || 'photo';
      if (type === 'photo') cats.add('Photos');
      if (type === 'audio' && audioPrivacyMode === 'public') cats.add('Audio Voicemails');
      if (type === 'video') cats.add('Video Messages');
    });
    return Array.from(cats);
  });

  // Filter items
  let filteredItems = $derived.by(() => {
    let list = [...items];

    // Filter audio privacy
    if (audioPrivacyMode === 'host_only') {
      list = list.filter((i) => (i.mediaType || 'photo') !== 'audio');
    }

    // Filter by category tab
    if (selectedCategory === 'Photos') {
      list = list.filter((i) => (i.mediaType || 'photo') === 'photo');
    } else if (selectedCategory === 'Audio Voicemails') {
      list = list.filter((i) => i.mediaType === 'audio');
    } else if (selectedCategory === 'Video Messages') {
      list = list.filter((i) => i.mediaType === 'video');
    }

    // Sort order
    if (sortOrder === 'newest_first') {
      list.sort((a, b) => new Date(b.created || 0).getTime() - new Date(a.created || 0).getTime());
    } else {
      list.sort((a, b) => new Date(a.created || 0).getTime() - new Date(b.created || 0).getTime());
    }

    return list;
  });

  function openItem(item) {
    if (item.mediaType === 'video') {
      activeVideoModalItem = item;
    } else {
      activeLightboxItem = item;
    }
  }

  function closeModals() {
    activeLightboxItem = null;
    activeVideoModalItem = null;
  }
</script>

<section class="gallery" id="gallery">
  <div class="container">
    <div class="header">
      <div>
        <h2 class="title">{eventTitle}</h2>
        <p class="subtitle">Scan QR code or refresh to see real-time event captures!</p>
      </div>

      <!-- Hide category filter tabs if only 1 category exists or filterMode is feed -->
      {#if filterMode === 'tabs' && availableCategories.length > 1}
        <div class="category-tabs">
          <button
            class="tab"
            class:active={selectedCategory === 'All'}
            onclick={() => (selectedCategory = 'All')}
          >
            All ({filteredItems.length})
          </button>
          {#each availableCategories as cat}
            <button
              class="tab"
              class:active={selectedCategory === cat}
              onclick={() => (selectedCategory = cat)}
            >
              {cat}
            </button>
          {/each}
        </div>
      {/if}
    </div>

    <div class="grid">
      {#each filteredItems as item}
        <button class="gallery-item" onclick={() => openItem(item)} aria-label="View {item.alt || 'capture'}">
          {#if item.mediaType === 'video'}
            <!-- Render Slingshot GIF preview if available, otherwise poster -->
            <img src={item.waveformUrl || item.src} alt={item.alt} class="image" loading="lazy" />
            <div class="media-icon-badge">🎥 SLINGSHOT</div>
          {:else if item.mediaType === 'audio'}
            <div class="audio-card">
              <span class="audio-icon">🎙️</span>
              <span class="audio-label">Voicemail</span>
            </div>
          {:else}
            <img src={item.src} alt={item.alt} class="image" loading="lazy" />
          {/if}

          <div class="overlay">
            <div class="overlay-content">
              <span class="category-badge">{item.mediaType || 'Photo'}</span>
              <span class="overlay-title">{new Date(item.created || Date.now()).toLocaleTimeString()}</span>
              <span class="click-hint">Tap to play / expand</span>
            </div>
          </div>
        </button>
      {/each}
    </div>
  </div>
</section>

<!-- Lightbox Modal -->
{#if activeLightboxItem}
  <div class="lightbox-backdrop" onclick={closeModals} role="dialog" aria-modal="true">
    <div class="lightbox-modal" onclick={(e) => e.stopPropagation()} role="document">
      <button class="close-button" onclick={closeModals} aria-label="Close preview">✕</button>

      <div class="lightbox-content">
        {#if activeLightboxItem.mediaType === 'audio'}
          <div class="audio-player-modal">
            <h3>🎙️ Audio Voicemail</h3>
            <audio src={activeLightboxItem.audioUrl} controls autoplay class="modal-audio"></audio>
            <a href={activeLightboxItem.audioUrl} download class="download-btn">DOWNLOAD WAV ⬇️</a>
          </div>
        {:else}
          <img src={activeLightboxItem.src} alt={activeLightboxItem.alt} class="lightbox-img" />
          <div class="lightbox-details">
            <span class="category-badge">PHOTO</span>
            <h3>{new Date(activeLightboxItem.created || Date.now()).toLocaleString()}</h3>
            <a href={activeLightboxItem.src} download class="download-btn">DOWNLOAD PHOTO ⬇️</a>
          </div>
        {/if}
      </div>
    </div>
  </div>
{/if}

<!-- Video Modal -->
{#if activeVideoModalItem}
  <div class="lightbox-backdrop" onclick={closeModals} role="dialog" aria-modal="true">
    <div class="lightbox-modal video-modal-size" onclick={(e) => e.stopPropagation()} role="document">
      <button class="close-button" onclick={closeModals} aria-label="Close video">✕</button>
      <video src={activeVideoModalItem.videoUrl} controls autoplay loop class="modal-video"></video>
      <div class="lightbox-details">
        <span class="category-badge">VIDEO MESSAGE</span>
        <h3>{new Date(activeVideoModalItem.created || Date.now()).toLocaleString()}</h3>
        <a href={activeVideoModalItem.videoUrl} download class="download-btn">DOWNLOAD MP4 ⬇️</a>
      </div>
    </div>
  </div>
{/if}

<style>
  .gallery {
    padding: 4rem 0;
    color: var(--text-color);
  }

  .container {
    max-width: 80rem;
    margin: 0 auto;
    padding: 0 1.5rem;
  }

  .header {
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    align-items: flex-start;
    margin-bottom: 2.5rem;
    gap: 1.5rem;
  }

  @media (min-width: 1024px) {
    .header {
      flex-direction: row;
      align-items: flex-end;
    }
  }

  .title {
    font-size: 2.5rem;
    font-weight: 800;
    margin-bottom: 0.5rem;
  }

  .subtitle {
    font-size: 1.125rem;
    color: var(--text-muted);
  }

  .category-tabs {
    display: flex;
    gap: 0.5rem;
    flex-wrap: wrap;
  }

  .tab {
    background-color: var(--surface-color);
    color: var(--text-color);
    border: 1px solid var(--border-color);
    padding: 0.5rem 1rem;
    border-radius: 9999px;
    font-size: 0.875rem;
    font-weight: 600;
    cursor: pointer;
    transition: all 0.25s ease;
  }

  .tab.active,
  .tab:hover {
    background-color: var(--primary);
    color: white;
    border-color: var(--primary);
  }

  .grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
    gap: 1.5rem;
  }

  .gallery-item {
    position: relative;
    overflow: hidden;
    border-radius: 1rem;
    aspect-ratio: 1 / 1;
    border: none;
    padding: 0;
    cursor: pointer;
    background-color: #111827;
    box-shadow: var(--shadow-md);
  }

  .image {
    width: 100%;
    height: 100%;
    object-fit: cover;
    transition: transform 0.5s ease;
  }

  .gallery-item:hover .image {
    transform: scale(1.08);
  }

  .media-icon-badge {
    position: absolute;
    top: 0.75rem;
    right: 0.75rem;
    background: rgba(0, 0, 0, 0.6);
    backdrop-filter: blur(4px);
    color: white;
    font-size: 0.75rem;
    font-weight: 800;
    padding: 0.25rem 0.6rem;
    border-radius: 9999px;
    border: 1px solid rgba(255, 255, 255, 0.2);
  }

  .audio-card {
    width: 100%;
    height: 100%;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    background: linear-gradient(135deg, #1e293b 0%, #0f172a 100%);
    gap: 0.5rem;
  }

  .audio-icon {
    font-size: 3rem;
  }

  .audio-label {
    font-weight: 700;
    color: #94a3b8;
  }

  .overlay {
    position: absolute;
    inset: 0;
    background: linear-gradient(to top, rgba(0, 0, 0, 0.85) 0%, transparent 100%);
    opacity: 0;
    transition: opacity 0.3s ease;
    display: flex;
    align-items: flex-end;
    padding: 1.25rem;
  }

  .gallery-item:hover .overlay {
    opacity: 1;
  }

  .category-badge {
    background: rgba(255, 255, 255, 0.2);
    color: white;
    font-size: 0.75rem;
    font-weight: 700;
    padding: 0.2rem 0.6rem;
    border-radius: 9999px;
    text-transform: uppercase;
  }

  .overlay-title {
    color: white;
    font-size: 1.125rem;
    font-weight: 800;
  }

  .click-hint {
    color: #9ca3af;
    font-size: 0.75rem;
  }

  /* Lightbox / Video Modal */
  .lightbox-backdrop {
    position: fixed;
    inset: 0;
    background-color: rgba(0, 0, 0, 0.85);
    backdrop-filter: blur(8px);
    z-index: 100;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 1.5rem;
  }

  .lightbox-modal {
    position: relative;
    max-width: 50rem;
    width: 100%;
    background-color: #0f172a;
    border-radius: 1rem;
    overflow: hidden;
    border: 1px solid rgba(255, 255, 255, 0.1);
  }

  .close-button {
    position: absolute;
    top: 1rem;
    right: 1rem;
    background: rgba(0, 0, 0, 0.5);
    color: white;
    border: none;
    width: 2.5rem;
    height: 2.5rem;
    border-radius: 50%;
    cursor: pointer;
    z-index: 10;
  }

  .lightbox-content {
    display: flex;
    flex-direction: column;
  }

  .lightbox-img, .modal-video {
    width: 100%;
    max-height: 28rem;
    object-fit: contain;
    background: black;
  }

  .lightbox-details, .audio-player-modal {
    padding: 2rem;
    display: flex;
    flex-direction: column;
    gap: 1rem;
  }

  .modal-audio {
    width: 100%;
  }

  .download-btn {
    display: inline-block;
    padding: 0.75rem 1.5rem;
    background: var(--primary, #0153A4);
    color: white;
    font-weight: 800;
    border-radius: 0.5rem;
    text-decoration: none;
    text-align: center;
    margin-top: 0.5rem;
  }
</style>
