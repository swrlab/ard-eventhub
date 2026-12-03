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

/**
 * Topic id of a tail frame: the livestream token of `radio.{livestreamId}.{eventClass}`.
 * `//` inside the token is a literal `.`.
 * @param subject - NATS subject the frame arrived on
 * @returns `urn:ard:permanent-livestream:…`, or a dash when the subject has no second token
 */
export const tailTopicId = (subject: string): string => {
	const token = subject.split('.')[1]
	return token ? token.replaceAll('//', '.') : MISSING
}
