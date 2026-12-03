import type { ArdFeed, KnownLivestream } from '#types'
import { knownLivestreams, livestreamOverlayNote } from '../../utils/feed/known-livestreams.ts'

/**
 * Rows for the feed board. The list itself is `knownLivestreams`.
 * @param feed - Snapshot this process is serving, or null
 * @returns Overlay note and the combined rows
 */
export const buildFeedCatalog = (feed: ArdFeed | null): { note: string; entries: KnownLivestream[] } => ({
	note: livestreamOverlayNote,
	entries: knownLivestreams(feed),
})

/** Item fields the JSON view leaves out: artwork and stream files. */
const MEDIA_FIELDS: ReadonlySet<string> = new Set(['images', 'image', 'binaries'])

/**
 * One feed item as JSON for the feed board, without images and binaries.
 * Matches on `externalId`, the livestream URN the board lists. The first item wins, as in `knownLivestreams`.
 * @param feed - Snapshot this process is serving, or null
 * @param livestreamId - Livestream URN
 * @returns The item without media fields, or null when the feed has no such item
 */
export const feedItemWithoutMedia = (feed: ArdFeed | null, livestreamId: string): Record<string, unknown> | null => {
	const item = feed?.items.find((entry) => entry.externalId === livestreamId)
	if (!item) return null
	return Object.fromEntries(Object.entries(item).filter(([key]) => !MEDIA_FIELDS.has(key)))
}
