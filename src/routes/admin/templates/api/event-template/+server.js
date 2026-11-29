import { json, error } from '@sveltejs/kit';
import { client } from '$lib/sanity';
import groq from 'groq';

/**
 * Fetch an event's editable draft (.draft.json) or final XML template from Sanity server-side.
 */
export async function GET({ url, cookies }) {
	if (cookies.get('session') !== 'master') {
		throw error(401, 'Unauthorized');
	}

	const eventId = url.searchParams.get('eventId');
	const draftKey = url.searchParams.get('draftKey');
	if (!eventId) {
		throw error(400, 'eventId is required');
	}

	const event = await client.fetch(
		groq`*[_type == "event" && _id == $eventId][0]{
			_id,
			title,
			"slug": slug.current,
			captures,
			"templateUrl": template.asset->url,
			"templateFilename": template.asset->originalFilename,
			"templateDrafts": coalesce(templateDrafts[defined(asset)]{
				_key,
				label,
				savedAt,
				"url": asset->url,
				"filename": asset->originalFilename
			}, [])
		}`,
		{ eventId }
	);

	if (!event) {
		throw error(404, 'Event not found');
	}

	// Load a specific editable JSON draft if requested
	if (draftKey) {
		const draft = (event.templateDrafts || []).find((/** @type {any} */ d) => d._key === draftKey);
		if (!draft || !draft.url) {
			throw error(404, 'Draft not found on this event');
		}
		const res = await fetch(draft.url);
		if (!res.ok) {
			throw error(502, `Failed to fetch draft JSON from Sanity CDN (${res.status})`);
		}
		const draftJson = await res.text();
		return json({
			kind: 'draft',
			eventId: event._id,
			title: event.title,
			slug: event.slug,
			draftKey: draft._key,
			draftLabel: draft.label || draft.filename || 'Draft',
			filename: draft.filename || 'template.draft.json',
			draftJson
		});
	}

	// Otherwise load the event's final XML template
	if (!event.templateUrl) {
		throw error(404, 'Event does not have an XML template attached');
	}

	const res = await fetch(event.templateUrl);
	if (!res.ok) {
		throw error(502, `Failed to fetch template XML from Sanity CDN (${res.status})`);
	}

	const xml = await res.text();
	return json({
		kind: 'xml',
		eventId: event._id,
		title: event.title,
		slug: event.slug,
		captures: event.captures || [],
		filename: event.templateFilename || 'template.xml',
		xml
	});
}
