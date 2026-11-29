# IA Event Pics (iaevent.pics)

A custom-built photo gallery and distribution platform for an Iowa-based physical photobooth. This project provides a seamless bridge between a physical camera capture and an instant digital delivery for event attendees.

## 📸 How it Works

1.  **Capture:** A physical photobooth (running [pibooth](https://github.com/pibooth/pibooth)) captures a photo during an event.
2.  **Process:** The booth generates two versions:
    *   An **Overlay Version** (with event-specific branding).
    *   An **Original Version** (the original high-quality capture for organizers).
3. **Upload:** Images are immediately uploaded to **Sanity.io** using a custom uploader script (`scripts/sanity-uploader.js`).
4. **Instant Delivery:** The booth optimistically displays a QR code to `https://iaevent.pics/[event-slug]/[filename]` before the upload even finishes. The frontend uses an automated polling mechanism until the image appears in Sanity.

## 🚀 Key Features

*   **Svelte 5 Powered:** Built with SvelteKit 5 utilizing runes for high performance.
*   **Unified CMS & Storage:** Both event metadata and high-resolution image assets are hosted on Sanity.io.
*   **Event-Specific Branding:** Real-time styling updates (colors, fonts) driven by Sanity data.
*   **Sanity Image Pipeline:** High-performance, optimized image delivery (WebP, auto-resize).
*   **Admin Dashboard & Capture Analytics:** Per-event admin pages (`/[slug]/admin`) with capture statistics, 15-minute time-series visualizations with automatic outlier filtering (>4-hour setup/teardown gaps), remote print queue management, and batch photo deletion/ZIP downloading.
*   **Batch Photo Deletion:** Multi-photo selection and deletion with granular controls to delete composite photos, associated raw camera frames, and standalone raw photos.
*   **Custom Batch Download:** Flexible ZIP generation for organizers to download selected photos or the entire event gallery, with options to include or exclude raw camera captures.
*   **Batch Remote Printing:** Queue multiple selected photos directly to the physical photobooth printer from a sticky unified action toolbar.
*   **Smooth View Transitions:** Native browser View Transitions API integration providing seamless morphing animations between gallery grid thumbnails and full-screen photo views.
*   **Master Admin Hub (`/admin`) & Photo Template Builder (`/admin/templates`):** Master-password-protected hub with quick access to all event admin dashboards, public galleries, and the visual `pibooth` XML/JSON template designer (4×6 & 2×6 strips, presets, Sanity multi-drafts, raw capture proofs, shapes, static text with Google Fonts, and direct save-to-Sanity upload).

## 🛠️ Tech Stack

*   **Framework:** SvelteKit (Svelte 5)
*   **CMS & Storage:** Sanity.io
*   **Styling:** Vanilla CSS
*   **Deployment:** Netlify (Frontend) & Sanity.studio (CMS)
*   **Barcode Gen:** `qrcode` for in-browser generation.

## 📂 Project Structure

- `/src`: SvelteKit application source.
- `/studio`: Sanity Studio (Schema definitions and CMS UI).
- `/scripts`: Utility scripts for photobooth integration.

## ⚙️ Configuration

Copy `.env.example` to `.env` and configure the following:

```env
# Sanity.io Config
VITE_SANITY_PROJECT_ID="your-project-id"
VITE_SANITY_DATASET="production"
SANITY_API_TOKEN="your-write-token"

# Admin Login
MASTER_ADMIN_PASSWORD="your-master-admin-password"
```

### Managing Events & Studio

Events are managed via **Sanity Studio**. To add or update an event:
1.  Log in to your Sanity Studio instance.
2.  Create or Edit an "Event" document.
3.  Configure the slug, title, colors, and fonts.
4.  The frontend will automatically reflect these changes.

## 🧪 Testing

The repository features comprehensive unit, server loader, daemon script, and Playwright E2E integration test suites.

```bash
# Type check Svelte components and JavaScript files
bun run check

# Run all Vitest unit tests (server loaders, API endpoints, daemon utilities)
bun run test:unit

# Run unit tests with code coverage (v8)
bun run test:coverage

# Run Playwright E2E integration tests
bun run test:integration

# Run full test suite (E2E + unit)
bun run test
```

## 🗺️ Roadmap (TODO)

- [x] **Consolidate Storage:** Migrate from OCI to Sanity.io.
- [x] **Monorepo:** Consolidate Sanity Studio into the main repository.
- [x] **CMS Integration:** Replace hardcoded events with Sanity CMS.
- [x] **Batch Download:** Allow event organizers to download all images in one click.
- [x] **Comprehensive Testing:** Fixed 50+ type-check errors and established unit, API, daemon, and Playwright E2E test suites.
- [ ] **Multi-booth Capability:** Allow multiple booths (e.g., codename "MOOSE") to be configured via Sanity.
