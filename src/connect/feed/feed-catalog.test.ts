import type { ArdFeed, ArdLivestream } from '#types'
import { test } from '@cross/test'
import { assertEquals } from '@std/assert'
import { knownLivestreams, livestreamOverlayNote } from '../../utils/feed/known-livestreams.ts'
import { buildFeedCatalog, feedItemWithoutMedia } from './feed-catalog.ts'

test('buildFeedCatalog is the shared livestream list plus the overlay note', () => {
	const catalog = buildFeedCatalog(null)
	assertEquals(catalog.entries, knownLivestreams(null))
	assertEquals(catalog.note, livestreamOverlayNote)
	assertEquals(catalog.note.length > 0, true)
})

test('feedItemWithoutMedia returns the item by livestream URN without images and binaries', () => {
	const item = {
		id: 'urn:ard:permanent-livestream-fusion:abc123',
		externalId: 'urn:ard:permanent-livestream:abc123',
		title: 'Acme Radio',
		publisher: { id: 'urn:ard:publisher:acme', title: 'Acme', imageURL: 'https://example.com/p.png' },
		images: [{ id: 'img', url: 'https://example.com/i.png' }],
		image: { id: 'img', url: 'https://example.com/i.png' },
		binaries: [{ href: 'https://example.com/stream.mp3' }],
		keywords: ['pop'],
	} as unknown as ArdLivestream
	const feed = { items: [item] } as ArdFeed
	assertEquals(feedItemWithoutMedia(feed, 'urn:ard:permanent-livestream:abc123'), {
		id: 'urn:ard:permanent-livestream-fusion:abc123',
		externalId: 'urn:ard:permanent-livestream:abc123',
		title: 'Acme Radio',
		publisher: { id: 'urn:ard:publisher:acme', title: 'Acme', imageURL: 'https://example.com/p.png' },
		keywords: ['pop'],
	})
})

test('feedItemWithoutMedia is null without a feed or a matching item', () => {
	assertEquals(feedItemWithoutMedia(null, 'urn:ard:permanent-livestream:abc123'), null)
	assertEquals(feedItemWithoutMedia({ items: [] } as unknown as ArdFeed, 'urn:ard:permanent-livestream:abc123'), null)
})
