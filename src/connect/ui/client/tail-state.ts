import { ref } from 'vue'

/** Tail phase shown in the shell. The socket is not how the boards stay current. */
export const tailPhase = ref<'closed' | 'live'>('closed')

/** Route to the tail board, filtered to one topic. */
export type TailRoute = { name: 'tail'; query: { filter: string } }

/**
 * Tail for one livestream: every radio event class on its topic.
 * @param livestreamId - Livestream URN, the topic token publishers send
 * @returns Route to the live tail with `radio/{livestreamId}/#`
 */
export const tailRoute = (livestreamId: string): TailRoute => ({
	name: 'tail',
	query: { filter: `radio/${livestreamId}/#` },
})
