import process from 'node:process'
import { logger } from '@frytg/logger'
import { natsPassword, natsUrl, natsUser } from '../connect/env.ts'
import { openArdFeedStore } from '../connect/feed/ard-feed-kv.ts'
import { refreshArdFeedOnce } from '../connect/feed/ard-feed-loader.ts'
import { natsAccess } from '../utils/nats/_client.ts'

const source = 'cli.update-feed'

export const UPDATE_FEED_USAGE = 'usage: bun ./src/cli/update-feed.ts'

/**
 * A fresh pod cannot reach NATS until k3s's kube-router adds its IP to the NetworkPolicy rules, and the
 * default-deny policy refuses the dial until then. Connect itself waits this out with a 3s loop.
 */
const CONNECT_ATTEMPTS = 5
const CONNECT_RETRY_MS = 3_000

/** Dependencies for {@link runUpdateFeed}. */
export type UpdateFeedDeps = {
	connect?: typeof natsAccess.connect
	drain?: typeof natsAccess.drain
	openStore?: typeof openArdFeedStore
	refresh?: typeof refreshArdFeedOnce
	sleep?: (ms: number) => Promise<void>
}

/**
 * Wait for a number of milliseconds.
 * @param ms - Delay in milliseconds
 * @returns Resolves after the delay
 */
const sleepMs = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

/**
 * Connect to NATS, refresh the ARD feed in JetStream KV once, and drain the connection.
 * @param deps - Optional overrides for testing
 * @returns Process exit code: 0 on stored or unchanged, 1 when rejected, unavailable, or NATS fails
 */
export const runUpdateFeed = async (deps: UpdateFeedDeps = {}): Promise<number> => {
	const connect = deps.connect ?? natsAccess.connect
	const drain = deps.drain ?? natsAccess.drain
	const openStore = deps.openStore ?? openArdFeedStore
	const refresh = deps.refresh ?? refreshArdFeedOnce
	const sleep = deps.sleep ?? sleepMs

	/**
	 * Dial NATS, retrying while the pod's network policy is not in place yet.
	 * @returns Open connection
	 */
	const connectWithRetry = async (): Promise<Awaited<ReturnType<typeof connect>>> => {
		for (let attempt = 1; ; attempt += 1) {
			try {
				return await connect({
					servers: natsUrl,
					...(natsUser ? { user: natsUser } : {}),
					...(natsPassword ? { password: natsPassword } : {}),
					name: 'eventhub-update-feed',
				})
			} catch (error) {
				if (attempt >= CONNECT_ATTEMPTS) throw error
				logger.warning({
					message: 'nats connect failed, retrying',
					source,
					error,
					data: { natsUrl, attempt, of: CONNECT_ATTEMPTS },
				})
				await sleep(CONNECT_RETRY_MS)
			}
		}
	}

	let nc: Awaited<ReturnType<typeof connect>> | null = null
	try {
		nc = await connectWithRetry()
		const store = await openStore(nc)
		const outcome = await refresh(store)
		return outcome === 'stored' || outcome === 'unchanged' ? 0 : 1
	} catch (error) {
		logger.error({
			message: 'ard feed update failed',
			source,
			error,
			data: { natsUrl },
		})
		return 1
	} finally {
		if (nc) {
			try {
				await drain(nc)
			} catch {
				// The connection is already gone.
			}
		}
	}
}

if (import.meta.main) {
	const argv = process.argv.slice(2)
	if (argv.includes('--help') || argv.includes('-h')) {
		console.error(UPDATE_FEED_USAGE)
		process.exit(0)
	}
	if (argv.length > 0) {
		console.error(UPDATE_FEED_USAGE)
		process.exit(1)
	}
	const code = await runUpdateFeed()
	process.exit(code)
}
