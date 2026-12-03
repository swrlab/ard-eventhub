import type {
	ConnectionsReport,
	MetaReport,
	ZoneConnection,
	ZoneConnectionsBoard,
	ZoneStatus,
	ZoneUserRow,
} from '#types'
import { envSwitchUrl } from './env-switch'

/** A peer zone that has not answered by then counts as failed for this tick. Below the 8 s poll. */
export const PEER_TIMEOUT_MS = 5_000

const CONNECTIONS_PATH = '/api/connections'

/** Where one zone's connections report comes from. */
export type ZoneSource = { zone: string; url: string; local: boolean }

/** One zone's answer, or why it has none. */
export type ZoneResult = { source: ZoneSource; report: ConnectionsReport | null; error: string | null }

/**
 * The connections report of every configured zone on this stage, in `AVAILABLE_ZONES` order.
 * This page's own zone reads the relative path. Other zones swap the zone label in this host, so they stay on the
 * domain the operator is on. Without zone and stage (local runs) only the own report is read.
 * @param meta - This process's meta, or null before it loaded
 * @param location - Current page location
 * @returns Sources, the own zone always included
 */
export const zoneSources = (
	meta: MetaReport | null,
	location: Pick<Location, 'protocol' | 'hostname' | 'port'>
): ZoneSource[] => {
	const own: ZoneSource = { zone: meta?.zone ?? '', url: CONNECTIONS_PATH, local: true }
	if (!meta?.zone || !meta.stage) return [own]
	const sources: ZoneSource[] = []
	for (const zone of meta.zones) {
		if (zone === meta.zone) {
			sources.push(own)
			continue
		}
		const url = envSwitchUrl(meta.zone, meta.stage, zone, meta.stage, {
			...location,
			pathname: CONNECTIONS_PATH,
			search: '',
			hash: '',
		})
		if (url) sources.push({ zone, url, local: false })
	}
	return sources.includes(own) ? sources : [own, ...sources]
}

/**
 * Order users the way the server does: oldest issue date first, then by name.
 * @param a - Left row
 * @param b - Right row
 * @returns Sort order
 */
const byIssued = (a: ZoneUserRow, b: ZoneUserRow): number =>
	(a.issued ?? '9999').localeCompare(b.issued ?? '9999') || a.username.localeCompare(b.username)

/**
 * Merge the reports of every zone into one board. Every UI that reads the same zones shows the same rows.
 * A socket is keyed by server and cid, so a node that two zones both reported counts once.
 * User details come from the own zone first, then from the first peer that lists the user.
 * @param results - One entry per zone. The own zone must have a report.
 * @returns The merged board
 */
export const mergeZoneReports = (results: ZoneResult[]): ZoneConnectionsBoard => {
	const own = results.find((result) => result.source.local)?.report ?? null
	const ordered = results.toSorted((a, b) => Number(b.source.local) - Number(a.source.local))
	const zones: ZoneStatus[] = results.map(({ source, report, error }) => ({
		zone: source.zone,
		local: source.local,
		at: report?.at ?? null,
		error: error ?? report?.error ?? null,
	}))

	const seen = new Set<string>()
	const connections: ZoneConnection[] = []
	for (const { source, report } of ordered) {
		for (const connection of report?.connections ?? []) {
			const key = `${connection.server}\u0000${connection.cid}`
			if (seen.has(key)) continue
			seen.add(key)
			connections.push({ ...connection, zone: source.zone, local: source.local })
		}
	}
	connections.sort((a, b) => a.user.localeCompare(b.user) || a.server.localeCompare(b.server) || a.cid - b.cid)

	const rows = new Map<string, ZoneUserRow>()
	for (const { report } of ordered) {
		for (const user of report?.users ?? []) {
			if (rows.has(user.username)) continue
			rows.set(user.username, {
				username: user.username,
				issued: user.issued,
				institutions: user.institutions,
				allows: user.allows,
				connectionTypes: user.connectionTypes,
				local: 0,
				total: 0,
			})
		}
	}
	for (const connection of connections) {
		if (!connection.user) continue
		const row = rows.get(connection.user) ?? {
			username: connection.user,
			issued: null,
			institutions: [],
			allows: [],
			connectionTypes: [],
			local: 0,
			total: 0,
		}
		row.total += 1
		if (connection.local) row.local += 1
		rows.set(connection.user, row)
	}

	return {
		at: own?.at ?? new Date().toISOString(),
		error: own?.error ?? null,
		note: own?.note ?? null,
		zones,
		users: [...rows.values()].toSorted(byIssued),
		connections,
	}
}

/**
 * Read one zone. A peer is cut off after `PEER_TIMEOUT_MS`, so one dead zone does not stall the board.
 * @param source - Zone to read
 * @param fetchImpl - `fetch` or a test double
 * @returns The report, or the reason there is none
 */
const readZone = async (source: ZoneSource, fetchImpl: typeof fetch): Promise<ZoneResult> => {
	try {
		const init = source.local ? undefined : { signal: AbortSignal.timeout(PEER_TIMEOUT_MS) }
		const response = await fetchImpl(source.url, init)
		if (!response.ok) return { source, report: null, error: `${response.status}` }
		return { source, report: (await response.json()) as ConnectionsReport, error: null }
	} catch (caught) {
		return { source, report: null, error: caught instanceof Error ? caught.message : 'request failed' }
	}
}

/**
 * Read every zone in parallel and merge. A failed peer only shows in `zones`. A failed own zone throws,
 * so the poller keeps the last board and shows the error, the same as a single-zone board.
 * @param sources - From `zoneSources`
 * @param fetchImpl - `fetch` or a test double
 * @returns The merged board
 */
export const loadZoneBoard = async (
	sources: ZoneSource[],
	fetchImpl: typeof fetch = fetch
): Promise<ZoneConnectionsBoard> => {
	const results = await Promise.all(sources.map((source) => readZone(source, fetchImpl)))
	const own = results.find((result) => result.source.local)
	if (!own?.report) throw new Error(own?.error ?? 'request failed')
	return mergeZoneReports(results)
}
