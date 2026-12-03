import type { Rejection } from '#types'
import { test } from '@cross/test'
import { assertEquals } from '@std/assert'
import { filterRejections, mergeRejections, nameRejections, parseRejection } from './rejections.ts'

const LIVESTREAM = 'urn:ard:permanent-livestream:aaaaaaaaaaaaaaaa'

const titleError = {
	path: '.body.title',
	message: "should have required property 'title'",
	errorCode: 'required.openapi.validation',
}

test('a feedback payload keeps its errors and created, and the institution from the subject', () => {
	const row = parseRejection(
		JSON.stringify({
			created: '2026-10-08T09:00:00.000Z',
			errors: [titleError, { path: '.body', message: 'no errorCode' }],
			playlistItemId: 'swr3-1',
			event: { playlistItemId: 'swr3-1', services: [] },
		}),
		'feedback.urn:ard:institution:a3004ff924ece1a2',
		'2026-10-08T10:00:00.000Z'
	)
	assertEquals(row.created, '2026-10-08T09:00:00.000Z')
	assertEquals(row.institutionId, 'urn:ard:institution:a3004ff924ece1a2')
	assertEquals(row.errors, [titleError])
	assertEquals(row.playlistItemId, 'swr3-1')
	assertEquals(row.event, { playlistItemId: 'swr3-1', services: [] })
})

test('feedback without an event, or not JSON at all, has no errors and a null event', () => {
	const empty = parseRejection('{}', 'feedback.x', '2026-10-08T08:00:00.000Z')
	const text = parseRejection('nope', 'feedback.x', '2026-10-08T08:00:00.000Z')
	assertEquals(empty.created, '2026-10-08T08:00:00.000Z')
	assertEquals([empty.errors, empty.event], [[], null])
	assertEquals([text.errors, text.event], [[], null])
})

test('station and track fields come from the first service of the rejected event', () => {
	const row = parseRejection(
		JSON.stringify({
			errors: [titleError],
			event: {
				event: 'de.ard.eventhub.v1.radio.track.playing',
				title: 'Song',
				artist: 'Band',
				services: [
					{ id: LIVESTREAM, publisherId: 'urn:ard:publisher:1', institutionId: 'urn:ard:institution:house' },
					{ id: 'urn:ard:permanent-livestream:bbbbbbbbbbbbbbbb' },
				],
			},
		}),
		'feedback.urn:ard:institution:house',
		'2026-10-08T10:00:00.000Z'
	)
	assertEquals(
		[row.livestreamId, row.publisherId, row.eventType, row.title, row.artist],
		[LIVESTREAM, 'urn:ard:publisher:1', 'track.playing', 'Song', 'Band']
	)
	assertEquals([row.publisherTitle, row.institutionTitle], [null, null])
})

test('a text event or one without services has no station fields', () => {
	const text = parseRejection(JSON.stringify({ event: 'not json' }), 'feedback.x', '2026-10-08T10:00:00.000Z')
	const bare = parseRejection(
		JSON.stringify({ event: { event: 'custom.type', services: 'nope' } }),
		'feedback.x',
		'2026-10-08T10:00:00.000Z'
	)
	assertEquals([text.livestreamId, text.eventType, text.title], [null, null, null])
	assertEquals([bare.livestreamId, bare.eventType], [null, 'custom.type'])
})

/**
 * Rejection whose event names one livestream, or none.
 * @param livestreamId - Livestream URN on the first service, or null for no event
 * @returns A parsed rejection
 */
const rejection = (livestreamId: string | null): Rejection =>
	parseRejection(
		JSON.stringify({ event: livestreamId ? { services: [{ id: livestreamId }] } : null }),
		'feedback.urn:ard:institution:house',
		'2026-10-08T10:00:00.000Z'
	)

test('feed titles land on rejections for a known livestream and stay empty otherwise', () => {
	const named = nameRejections(
		[rejection(LIVESTREAM), rejection('urn:ard:permanent-livestream:bbbbbbbbbbbbbbbb'), rejection(null)],
		[
			{
				id: LIVESTREAM,
				title: 'SWR3',
				publisher: { id: 'urn:ard:publisher:1', title: 'SWR3' },
				institution: { id: 'urn:ard:institution:house', title: 'Südwestrundfunk' },
				overlay: false,
			},
		]
	)
	assertEquals(
		named.map((row) => [row.publisherTitle, row.institutionTitle]),
		[
			['SWR3', 'Südwestrundfunk'],
			[null, null],
			[null, null],
		]
	)
})

test('rejections merge newest first and filter to one institution', () => {
	const older = parseRejection(
		JSON.stringify({ errors: [titleError], playlistItemId: 'old' }),
		'feedback.urn:ard:institution:one',
		'2026-10-08T08:00:00.000Z'
	)
	const newer = parseRejection(
		JSON.stringify({ errors: [titleError], playlistItemId: 'new' }),
		'feedback.urn:ard:institution:two',
		'2026-10-08T10:00:00.000Z'
	)
	const merged = mergeRejections([older, newer, newer])
	assertEquals(
		merged.map((row) => row.playlistItemId),
		['new', 'old']
	)
	assertEquals(
		filterRejections(merged, 'urn:ard:institution:one').map((row) => row.playlistItemId),
		['old']
	)
	assertEquals(filterRejections(merged, null).length, 2)
})
