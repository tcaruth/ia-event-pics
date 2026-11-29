/**
 * Auto-save & resume helper for in-progress templates.
 * Uses localStorage for small drafts and transparently falls back to IndexedDB
 * when embedded PNGs exceed localStorage's ~5 MB quota.
 */

const STORAGE_KEY = 'ia-event-pics:template-draft:v1';
const IDB_POINTER = '__IDB__';
const DB_NAME = 'ia-event-pics-template-builder';
const STORE_NAME = 'drafts';

/**
 * @typedef {Object} TemplateDraft
 * @property {import('./template-xml.js').TemplateDoc} doc
 * @property {number} currentPageIndex
 * @property {string} sourceLabel
 * @property {string} templateFilename
 * @property {string} targetEventId
 * @property {boolean} flattenOnExport
 * @property {number} savedAt
 */

/** @returns {Promise<IDBDatabase>} */
function openDb() {
	return new Promise((resolve, reject) => {
		const req = indexedDB.open(DB_NAME, 1);
		req.onupgradeneeded = () => {
			if (!req.result.objectStoreNames.contains(STORE_NAME)) {
				req.result.createObjectStore(STORE_NAME);
			}
		};
		req.onsuccess = () => resolve(req.result);
		req.onerror = () => reject(req.error);
	});
}

/** @param {string} serialized */
async function idbPut(serialized) {
	const db = await openDb();
	try {
		await new Promise((resolve, reject) => {
			const tx = db.transaction(STORE_NAME, 'readwrite');
			tx.objectStore(STORE_NAME).put(serialized, STORAGE_KEY);
			tx.oncomplete = () => resolve(undefined);
			tx.onerror = () => reject(tx.error);
		});
	} finally {
		db.close();
	}
}

/** @returns {Promise<string | null>} */
async function idbGet() {
	const db = await openDb();
	try {
		return await new Promise((resolve, reject) => {
			const tx = db.transaction(STORE_NAME, 'readonly');
			const req = tx.objectStore(STORE_NAME).get(STORAGE_KEY);
			req.onsuccess = () => resolve(typeof req.result === 'string' ? req.result : null);
			req.onerror = () => reject(req.error);
		});
	} finally {
		db.close();
	}
}

async function idbDelete() {
	const db = await openDb();
	try {
		await new Promise((resolve, reject) => {
			const tx = db.transaction(STORE_NAME, 'readwrite');
			tx.objectStore(STORE_NAME).delete(STORAGE_KEY);
			tx.oncomplete = () => resolve(undefined);
			tx.onerror = () => reject(tx.error);
		});
	} finally {
		db.close();
	}
}

/**
 * Save a template draft to localStorage (with IndexedDB fallback for large PNGs).
 * @param {TemplateDraft} draft
 * @returns {Promise<boolean>}
 */
export async function saveTemplateDraft(draft) {
	if (typeof window === 'undefined') return false;
	try {
		const serialized = JSON.stringify(draft);
		try {
			window.localStorage.setItem(STORAGE_KEY, serialized);
			return true;
		} catch {
			// QuotaExceededError — fall back to IndexedDB
			await idbPut(serialized);
			window.localStorage.setItem(STORAGE_KEY, IDB_POINTER);
			return true;
		}
	} catch (err) {
		console.warn('Could not save template draft:', err);
		return false;
	}
}

/**
 * Load the last saved template draft, if any.
 * @returns {Promise<TemplateDraft | null>}
 */
export async function loadTemplateDraft() {
	if (typeof window === 'undefined') return null;
	try {
		const raw = window.localStorage.getItem(STORAGE_KEY);
		if (!raw) return null;

		const jsonStr = raw === IDB_POINTER ? await idbGet() : raw;
		if (!jsonStr) return null;

		const parsed = JSON.parse(jsonStr);
		if (!parsed || !parsed.doc || !Array.isArray(parsed.doc.pages) || parsed.doc.pages.length !== 8) {
			return null;
		}
		return parsed;
	} catch (err) {
		console.warn('Could not restore template draft:', err);
		return null;
	}
}

/**
 * Clear any saved template draft.
 */
export async function clearTemplateDraft() {
	if (typeof window === 'undefined') return;
	try {
		window.localStorage.removeItem(STORAGE_KEY);
		await idbDelete();
	} catch {
		// ignore cleanup errors
	}
}

/**
 * Serialize a lossless editable draft project file (.draft.json)
 * preserving editable static text, Google Fonts, shapes, flips, and unflattened images.
 *
 * @param {TemplateDraft} draft
 * @returns {string}
 */
export function serializeDraftFile(draft) {
	return JSON.stringify(
		{
			format: 'ia-event-pics-template-draft',
			version: 1,
			...draft,
			savedAt: draft.savedAt || Date.now()
		},
		null,
		2
	);
}

/**
 * Parse and validate an exported .draft.json project file.
 *
 * @param {string} jsonText
 * @returns {TemplateDraft}
 */
export function parseDraftFile(jsonText) {
	const parsed = JSON.parse(jsonText);
	if (!parsed || !parsed.doc || !Array.isArray(parsed.doc.pages) || parsed.doc.pages.length !== 8) {
		throw new Error('Not a valid IA Event Pics template draft file.');
	}
	return {
		doc: parsed.doc,
		currentPageIndex: typeof parsed.currentPageIndex === 'number' ? parsed.currentPageIndex : 2,
		sourceLabel: parsed.sourceLabel || 'Imported Draft',
		templateFilename: parsed.templateFilename || 'picture_template.xml',
		targetEventId: parsed.targetEventId || '',
		flattenOnExport: Boolean(parsed.flattenOnExport),
		savedAt: parsed.savedAt || Date.now()
	};
}
