import { json, error } from '@sveltejs/kit';
import { client } from '$lib/sanity';

/**
 * Upload either:
 *  - mode === 'draft': an editable .draft.json into `event.templateDrafts[]` (add new or update existing by draftKey)
 *  - mode === 'xml' (default): a final pibooth .xml into `event.template` (and optionally sync `captures`)
 */
export async function POST({ request, cookies }) {
	if (cookies.get('session') !== 'master') {
		throw error(401, 'Unauthorized');
	}

	let body;
	try {
		body = await request.json();
	} catch {
		throw error(400, 'Invalid JSON body');
	}

	const { mode = 'xml', eventId, xml, draftJson, draftLabel, draftKey, filename, captures, syncCaptures } =
		body || {};

	if (!eventId || typeof eventId !== 'string') {
		throw error(400, 'eventId is required');
	}

	if (mode === 'draft') {
		if (!draftJson || typeof draftJson !== 'string') {
			throw error(400, 'draftJson is required');
		}

		const label = (draftLabel || 'Draft').trim() || 'Draft';
		const slugified = label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'draft';
		const safeFilename = `${slugified}.draft.json`;
		const nowIso = new Date().toISOString();

		try {
			const buffer = Buffer.from(draftJson, 'utf-8');
			const asset = await client.assets.upload('file', buffer, {
				filename: safeFilename,
				contentType: 'application/json'
			});

			const key = draftKey || `draft_${Math.random().toString(36).slice(2, 10)}`;
			const draftItem = {
				_type: 'file',
				_key: key,
				label,
				savedAt: nowIso,
				asset: {
					_type: 'reference',
					_ref: asset._id
				}
			};

			if (draftKey) {
				// Update existing draft entry in-place if present, otherwise append
				const existing = await client.fetch(
					`*[_type == "event" && _id == $eventId][0]{ "hasKey": count(templateDrafts[_key == $draftKey]) > 0 }`,
					{ eventId, draftKey }
				);
				if (existing?.hasKey) {
					await client
						.patch(eventId)
						.set({ [`templateDrafts[_key=="${draftKey}"]`]: draftItem })
						.commit();
				} else {
					await client
						.patch(eventId)
						.setIfMissing({ templateDrafts: [] })
						.append('templateDrafts', [draftItem])
						.commit();
				}
			} else {
				await client
					.patch(eventId)
					.setIfMissing({ templateDrafts: [] })
					.append('templateDrafts', [draftItem])
					.commit();
			}

			return json({
				ok: true,
				mode: 'draft',
				draft: {
					_key: key,
					label,
					savedAt: nowIso,
					url: asset.url,
					filename: safeFilename
				}
			});
		} catch (err) {
			const e = /** @type {Error} */ (err);
			console.error('Failed to save draft to Sanity:', e);
			throw error(500, `Failed to save draft to Sanity: ${e.message}`);
		}
	}

	// Default mode: 'xml' — publish final pibooth XML to event.template
	if (!xml || typeof xml !== 'string' || !xml.includes('<mxfile')) {
		throw error(400, 'Valid mxfile XML content is required');
	}

	const safeFilename = (filename || 'picture_template.xml')
		.replace(/[^a-zA-Z0-9._-]/g, '-')
		.replace(/(\.xml)?$/i, '.xml')
		.replace(/\.xml\.xml$/i, '.xml');

	try {
		const buffer = Buffer.from(xml, 'utf-8');
		const asset = await client.assets.upload('file', buffer, {
			filename: safeFilename,
			contentType: 'application/xml'
		});

		/** @type {Record<string, any>} */
		const patchFields = {
			template: {
				_type: 'file',
				asset: {
					_type: 'reference',
					_ref: asset._id
				}
			}
		};

		if (syncCaptures && Array.isArray(captures) && captures.length > 0) {
			// Sanity schema allows max 2 unique capture counts
			const uniqueCaptures = Array.from(
				new Set(captures.map(Number).filter((n) => n >= 1 && n <= 4))
			).slice(0, 2);
			if (uniqueCaptures.length > 0) {
				patchFields.captures = uniqueCaptures;
			}
		}

		await client.patch(eventId).set(patchFields).commit();

		return json({
			ok: true,
			mode: 'xml',
			assetId: asset._id,
			templateUrl: asset.url,
			filename: safeFilename,
			captures: patchFields.captures
		});
	} catch (err) {
		const e = /** @type {Error} */ (err);
		console.error('Failed to save template to Sanity:', e);
		throw error(500, `Failed to save template to Sanity: ${e.message}`);
	}
}
