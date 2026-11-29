import { json, error } from '@sveltejs/kit';
import { fetchDiverseRawSamplePhotos } from '$lib/sample-photos.server.js';

/**
 * Fetch 8 fresh raw sample photobooth captures from different Sanity events.
 */
export async function GET({ url, cookies }) {
	if (cookies.get('session') !== 'master') {
		throw error(401, 'Unauthorized');
	}

	const excludeParam = url.searchParams.get('exclude') || '';
	const excludeIds = excludeParam
		.split(',')
		.map((s) => s.trim())
		.filter(Boolean);

	try {
		const samplePhotos = await fetchDiverseRawSamplePhotos({ count: 8, excludeIds });
		return json({ samplePhotos });
	} catch (err) {
		const e = /** @type {Error} */ (err);
		console.error('Failed to fetch sample photos:', e);
		throw error(500, `Failed to load sample photos: ${e.message}`);
	}
}
