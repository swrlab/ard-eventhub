import { isRecord, stringField } from '../json.ts'

/** Placeholder for a field the frame does not carry. */
const MISSING = '—'

/**
 * One-line summary of a tail frame: type, title, artist.
 * Frames without those fields (control, data, non-JSON) show a dash in their place.
 * @param payload - Parsed frame body
 * @returns `music · Song · Artist`
 */
export const tailLine = (payload: unknown): string => {
	const record = isRecord(payload) ? payload : null
	return [stringField(record, 'type'), stringField(record, 'title'), stringField(record, 'artist')]
		.map((value) => value ?? MISSING)
		.join(' · ')
}
