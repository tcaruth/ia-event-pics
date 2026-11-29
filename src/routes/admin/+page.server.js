import { client } from '$lib/sanity';
import { redirect } from '@sveltejs/kit';
import groq from 'groq';

const SANITY_FREE_ASSETS_BYTES = 10 * 1024 * 1024 * 1024; // 10 GB Free Plan asset storage limit
const SANITY_FREE_DOCUMENTS_LIMIT = 10000; // 10,000 documents Free Plan limit

export async function load() {
	try {
		const [events, photobooths, assetStats] = await Promise.all([
			client.fetch(groq`*[_type == "event"] | order(_createdAt desc) {
				_id,
				title,
				"slug": slug.current,
				date,
				location,
				captures,
				"photoCount": coalesce(count(gallery), 0),
				"assignedBooths": *[_type == "photobooth" && activeEvent._ref == ^._id].name
			}`),
			client.fetch(groq`*[_type == "photobooth"] | order(name asc) {
				_id,
				name,
				"activeEvent": activeEvent->{
					_id,
					title,
					"slug": slug.current,
					date
				}
			}`),
			client.fetch(groq`{
				"imageSizes": *[_type == "sanity.imageAsset"].size,
				"fileSizes": *[_type == "sanity.fileAsset"].size,
				"totalDocs": count(*[!(_id in path("_.**"))])
			}`)
		]);

		const imageSizes = Array.isArray(assetStats?.imageSizes) ? assetStats.imageSizes : [];
		const fileSizes = Array.isArray(assetStats?.fileSizes) ? assetStats.fileSizes : [];

		const imageBytes = imageSizes.reduce((/** @type {number} */ sum, /** @type {any} */ s) => sum + (Number(s) || 0), 0);
		const fileBytes = fileSizes.reduce((/** @type {number} */ sum, /** @type {any} */ s) => sum + (Number(s) || 0), 0);
		const totalBytes = imageBytes + fileBytes;
		const totalDocs = Number(assetStats?.totalDocs) || 0;

		return {
			events: events || [],
			photobooths: photobooths || [],
			sanityUsage: {
				imageCount: imageSizes.length,
				imageBytes,
				fileCount: fileSizes.length,
				fileBytes,
				totalBytes,
				limitBytes: SANITY_FREE_ASSETS_BYTES,
				storagePercent: Math.min(100, (totalBytes / SANITY_FREE_ASSETS_BYTES) * 100),
				totalDocs,
				docsLimit: SANITY_FREE_DOCUMENTS_LIMIT,
				docsPercent: Math.min(100, (totalDocs / SANITY_FREE_DOCUMENTS_LIMIT) * 100)
			}
		};
	} catch (err) {
		console.error('Error loading dashboard data for /admin:', err);
		return {
			events: [],
			photobooths: [],
			sanityUsage: null,
			loadError: 'Could not load dashboard data from Sanity.'
		};
	}
}

export const actions = {
	logout: async ({ cookies }) => {
		cookies.delete('session', { path: '/' });
		throw redirect(303, '/admin/login');
	}
};
