import type { NatsConnection } from '@nats-io/transport-node'
import type { ArdFeedStore, FeedOutcome } from '#types'
import { test } from '@cross/test'
import { assertEquals } from '@std/assert'
import { runUpdateFeed } from './update-feed.ts'

const stubStore = {} as ArdFeedStore
const stubNc = {} as NatsConnection

/**
 * Run {@link runUpdateFeed} with stubbed NATS and refresh steps.
 * @param outcome - Outcome returned by refresh
 * @returns Exit code and drain count
 */
const runWithOutcome = async (outcome: FeedOutcome): Promise<{ code: number; drained: number }> => {
	let drained = 0
	const code = await runUpdateFeed({
		connect: () => Promise.resolve(stubNc),
		drain: () => {
			drained += 1
			return Promise.resolve()
		},
		openStore: () => Promise.resolve(stubStore),
		refresh: () => Promise.resolve(outcome),
	})
	return { code, drained }
}

test('runUpdateFeed exits 0 on stored or unchanged and drains NATS', async () => {
	assertEquals(await runWithOutcome('stored'), { code: 0, drained: 1 })
	assertEquals(await runWithOutcome('unchanged'), { code: 0, drained: 1 })
})

test('runUpdateFeed exits 1 on rejected or unavailable and drains NATS', async () => {
	assertEquals(await runWithOutcome('rejected'), { code: 1, drained: 1 })
	assertEquals(await runWithOutcome('unavailable'), { code: 1, drained: 1 })
})

test('runUpdateFeed exits 1 when connect keeps failing without draining', async () => {
	let drained = 0
	let dials = 0
	const code = await runUpdateFeed({
		connect: () => {
			dials += 1
			return Promise.reject(new Error('connection refused'))
		},
		drain: () => {
			drained += 1
			return Promise.resolve()
		},
		sleep: () => Promise.resolve(),
	})
	assertEquals(code, 1)
	assertEquals(dials, 5)
	assertEquals(drained, 0)
})

test('runUpdateFeed retries a refused dial until the pod network policy is in place', async () => {
	let dials = 0
	const waits: number[] = []
	const code = await runUpdateFeed({
		connect: () => {
			dials += 1
			return dials < 3 ? Promise.reject(new Error('connection refused')) : Promise.resolve(stubNc)
		},
		drain: () => Promise.resolve(),
		openStore: () => Promise.resolve(stubStore),
		refresh: () => Promise.resolve('stored' as FeedOutcome),
		sleep: (ms) => {
			waits.push(ms)
			return Promise.resolve()
		},
	})
	assertEquals(code, 0)
	assertEquals(dials, 3)
	assertEquals(waits, [3_000, 3_000])
})

test('runUpdateFeed exits 1 when opening the store fails and still drains NATS', async () => {
	let drained = 0
	const code = await runUpdateFeed({
		connect: () => Promise.resolve(stubNc),
		drain: () => {
			drained += 1
			return Promise.resolve()
		},
		openStore: () => Promise.reject(new Error('permissions violation')),
	})
	assertEquals(code, 1)
	assertEquals(drained, 1)
})
