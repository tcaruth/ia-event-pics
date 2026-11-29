import { client, urlFor } from '$lib/sanity';
import groq from 'groq';

/**
 * Strictly match raw (un-composited, no overlay) photobooth captures:
 * pibooth000.jpg, pibooth001.jpg, etc.
 * @param {string} [filename]
 * @returns {boolean}
 */
export function isRawCaptureFilename(filename) {
	if (!filename) return false;
	return /^pibooth\d+\.(jpg|jpeg|png|webp)$/i.test(filename.trim());
}

/**
 * Fisher-Yates in-place shuffle.
 * @template T
 * @param {T[]} arr
 * @returns {T[]}
 */
function shuffle(arr) {
	const copy = [...arr];
	for (let i = copy.length - 1; i > 0; i--) {
		const j = Math.floor(Math.random() * (i + 1));
		[copy[i], copy[j]] = [copy[j], copy[i]];
	}
	return copy;
}

/**
 * Fetch up to `count` diverse raw photobooth captures spread across different Sanity events.
 * Optionally excludes previously shown asset IDs so clicking "New Photos" always yields fresh ones.
 *
 * @param {{ count?: number, excludeIds?: string[] }} [options]
 * @returns {Promise<Array<{ id: string, name: string, url: string, eventTitle?: string, aspectRatio: number }>>}
 */
export async function fetchDiverseRawSamplePhotos(options = {}) {
	const count = options.count ?? 8;
	const excludeSet = new Set(options.excludeIds || []);

	// Fetch raw capture candidates grouped by event so we can pick across different events
	const events = await client.fetch(groq`*[_type == "event" && count(gallery) > 0] | order(_createdAt desc)[0...30] {
		_id,
		title,
		"rawPhotos": gallery[defined(asset->originalFilename) && asset->originalFilename match "pibooth*"][0...25]{
			"id": asset->_id,
			"name": asset->originalFilename,
			"aspectRatio": asset->metadata.dimensions.aspectRatio,
			"asset": asset
		}
	}`);

	/** @type {Array<{ eventTitle: string, photos: any[] }>} */
	const buckets = [];
	const seenIds = new Set();

	for (const ev of events || []) {
		const valid = (ev.rawPhotos || []).filter((/** @type {any} */ p) => {
			if (!p?.id || !isRawCaptureFilename(p.name)) return false;
			if (seenIds.has(p.id)) return false;
			seenIds.add(p.id);
			return true;
		});

		if (valid.length > 0) {
			buckets.push({
				eventTitle: ev.title || 'Event',
				photos: shuffle(valid)
			});
		}
	}

	// Shuffle event order, then pick round-robin (1 per event per pass) preferring non-excluded IDs
	const shuffledBuckets = shuffle(buckets);
	/** @type {Array<{ id: string, name: string, url: string, eventTitle?: string, aspectRatio: number }>} */
	const picked = [];

	/** @param {boolean} allowExcluded */
	function collectPass(allowExcluded) {
		let madeProgress = true;
		while (picked.length < count && madeProgress) {
			madeProgress = false;
			for (const bucket of shuffledBuckets) {
				if (picked.length >= count) break;
				const idx = bucket.photos.findIndex(
					(p) => (allowExcluded || !excludeSet.has(p.id)) && !picked.some((x) => x.id === p.id)
				);
				if (idx !== -1) {
					const [chosen] = bucket.photos.splice(idx, 1);
					const sanityUrl = urlFor(chosen.asset).width(800).auto('format').quality(82).url();
					picked.push({
						id: chosen.id,
						name: chosen.name,
						eventTitle: bucket.eventTitle,
						url: `/admin/templates/api/sample-photo?url=${encodeURIComponent(sanityUrl)}`,
						aspectRatio: chosen.aspectRatio || 1.5
					});
					madeProgress = true;
				}
			}
		}
	}

	collectPass(false);
	if (picked.length < count) {
		collectPass(true);
	}

	return picked;
}
