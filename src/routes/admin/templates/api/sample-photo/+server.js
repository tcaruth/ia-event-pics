import { error } from '@sveltejs/kit';

/**
 * Same-origin proxy for Sanity CDN sample photos so Canvas rendering
 * (Copy Proof) works cleanly on localhost and production without CORS tainting.
 */
export async function GET({ url, cookies }) {
	if (cookies.get('session') !== 'master') {
		throw error(401, 'Unauthorized');
	}

	const target = url.searchParams.get('url');
	if (!target || !target.startsWith('https://cdn.sanity.io/images/')) {
		throw error(400, 'Invalid Sanity image URL');
	}

	const upstream = await fetch(target);
	if (!upstream.ok) {
		throw error(upstream.status, 'Failed to fetch image from Sanity CDN');
	}

	const contentType = upstream.headers.get('content-type') || 'image/jpeg';
	const body = await upstream.arrayBuffer();

	return new Response(body, {
		status: 200,
		headers: {
			'Content-Type': contentType,
			'Cache-Control': 'private, max-age=86400'
		}
	});
}
