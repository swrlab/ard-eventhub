import type { NatsConnection, Subscription } from '@nats-io/transport-node'
import type { KnownLivestream, Rejection, RejectionLog, ValidationErrorItem } from '#types'
import { errorMessage, isRecord, stringField } from './json.ts'

const MAX_REJECTIONS = 200

/** Prefix of radio event types. The board shows the rest, as the tail and on-air boards do. */
const RADIO_EVENT_PREFIX = /^de\.ard\.eventhub\.v\d+\.radio\./

/**
 * In-memory ring of feedback seen while this process is up. Not a history store.
 * @returns A log capped at 200 rows
 */
export const createRejectionLog = (): RejectionLog => {
	const rows: Rejection[] = []
	let liveError: string | null = null
	return {
		push: (row) => {
			rows.push(row)
			if (rows.length > MAX_REJECTIONS) rows.shift()
		},
		list: () => rows.slice(),
		setLiveError: (message) => {
			liveError = message
		},
		liveError: () => liveError,
	}
}

/**
 * `errors[]` items that have the HTTPS API shape. Anything else is dropped.
 * @param value - `errors` from the feedback body
 * @returns Error items
 */
const feedbackErrors = (value: unknown): ValidationErrorItem[] => {
	if (!Array.isArray(value)) return []
	return value.flatMap((item) => {
		if (!isRecord(item)) return []
		const path = stringField(item, 'path')
		const message = stringField(item, 'message')
		const errorCode = stringField(item, 'errorCode')
		return path && message && errorCode ? [{ path, message, errorCode }] : []
	})
}

/**
 * Station and track fields of the rejected event. Every field is null when the event is not an object.
 * @param event - `event` from the feedback body
 * @returns Livestream, publisher, short event type, title, and artist
 */
const eventDetails = (
	event: unknown
): Pick<Rejection, 'livestreamId' | 'publisherId' | 'eventType' | 'title' | 'artist'> => {
	const record = isRecord(event) ? event : null
	const services = Array.isArray(record?.services) ? record.services : []
	const service = isRecord(services[0]) ? services[0] : null
	return {
		livestreamId: stringField(service, 'id'),
		publisherId: stringField(service, 'publisherId'),
		eventType: stringField(record, 'event')?.replace(RADIO_EVENT_PREFIX, '') ?? null,
		title: stringField(record, 'title'),
		artist: stringField(record, 'artist'),
	}
}

/**
 * Normalize one feedback payload. Institution falls back to the subject token.
 * @param text - Payload bytes decoded as UTF-8
 * @param subject - Subject the message arrived on
 * @param receivedAt - ISO time to use when the payload has no `created`
 * @returns A rejection row
 */
export const parseRejection = (text: string, subject: string, receivedAt: string): Rejection => {
	let parsed: unknown = null
	try {
		parsed = JSON.parse(text) as unknown
	} catch {
		parsed = null
	}
	const record = isRecord(parsed) ? parsed : null
	const fromSubject = subject.startsWith('feedback.') ? subject.slice('feedback.'.length) : null
	return {
		created: stringField(record, 'created') ?? receivedAt,
		institutionId: stringField(record, 'institutionId') ?? fromSubject,
		subject: stringField(record, 'subject') ?? subject,
		errors: feedbackErrors(record?.errors),
		playlistItemId: stringField(record, 'playlistItemId'),
		...eventDetails(record?.event),
		publisherTitle: null,
		institutionTitle: null,
		event: record?.event ?? null,
	}
}

/**
 * Copy publisher and institution titles from the feed onto each rejection, as `nameOnAirStations` does.
 * A row without a livestream, or with one the feed does not list, keeps null titles.
 * @param rows - Merged rejections
 * @param catalog - Feed plus overlay
 * @returns Rows with titles filled in
 */
export const nameRejections = (rows: readonly Rejection[], catalog: readonly KnownLivestream[]): Rejection[] => {
	const byId = new Map(catalog.map((entry) => [entry.id, entry]))
	return rows.map((row) => {
		const entry = row.livestreamId ? byId.get(row.livestreamId) : undefined
		return {
			...row,
			institutionTitle: entry?.institution?.title || null,
			publisherTitle: entry?.publisher.title || null,
		}
	})
}

/**
 * Newest first, duplicates removed, capped.
 * @param rows - Live ring plus retained feedback
 * @returns Rows for the board
 */
export const mergeRejections = (rows: Rejection[]): Rejection[] => {
	const sorted = rows.toSorted((a, b) => b.created.localeCompare(a.created))
	const seen = new Set<string>()
	const merged: Rejection[] = []
	for (const row of sorted) {
		const key = `${row.created}|${row.subject ?? ''}|${JSON.stringify(row.errors)}`
		if (seen.has(key)) continue
		seen.add(key)
		merged.push(row)
		if (merged.length >= MAX_REJECTIONS) break
	}
	return merged
}

/**
 * Keep rejections for one institution. A null filter returns every row.
 * @param rows - Merged rejections
 * @param institution - Institution URN, or null
 * @returns Filtered rows
 */
export const filterRejections = (rows: Rejection[], institution: string | null): Rejection[] =>
	institution ? rows.filter((row) => row.institutionId === institution) : rows

/**
 * Subscribe to `feedback.>` for the life of this connection. One process-level sub, not one per browser.
 * @param nc - Open NATS connection
 * @param log - Ring buffer
 * @returns Unsubscribe
 */
export const attachFeedback = (nc: NatsConnection, log: RejectionLog): (() => void) => {
	let sub: Subscription
	try {
		sub = nc.subscribe('feedback.>')
	} catch (error) {
		log.setLiveError(errorMessage(error))
		return () => undefined
	}
	const task = (async () => {
		for await (const msg of sub) {
			const text = new TextDecoder().decode(msg.data)
			log.push(parseRejection(text, msg.subject, new Date().toISOString()))
		}
	})()
	task.catch((error: unknown) => {
		log.setLiveError(errorMessage(error))
	})
	return () => {
		sub.unsubscribe()
	}
}
