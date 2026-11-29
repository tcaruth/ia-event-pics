import { client } from '$lib/sanity';
import { fetchDiverseRawSamplePhotos } from '$lib/sample-photos.server.js';
import groq from 'groq';

export async function load() {
	try {
		const [events, samplePhotos] = await Promise.all([
			client.fetch(groq`*[_type == "event"] | order(_createdAt desc) {
				_id,
				title,
				"slug": slug.current,
				date,
				location,
				captures,
				"templateUrl": template.asset->url,
				"templateFilename": template.asset->originalFilename,
				"templateSize": template.asset->size,
				"hasTemplate": defined(template.asset),
				"templateDrafts": coalesce(templateDrafts[defined(asset)]{
					_key,
					label,
					savedAt,
					"url": asset->url,
					"filename": asset->originalFilename
				}, [])
			}`),
			fetchDiverseRawSamplePhotos({ count: 8 })
		]);

		return {
			events: events || [],
			samplePhotos
		};
	} catch (error) {
		console.error('Error loading template builder data from Sanity:', error);
		return {
			events: [],
			samplePhotos: [],
			loadError: 'Could not connect to Sanity. You can still build and download XML templates locally.'
		};
	}
}
