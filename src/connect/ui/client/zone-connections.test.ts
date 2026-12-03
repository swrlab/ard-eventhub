import type { ConnectionsReport, LiveConnection, MetaReport } from '#types'
import { test } from '@cross/test'
import { assertEquals, assertRejects } from '@std/assert'
import { loadZoneBoard, mergeZoneReports, zoneSources, type ZoneSource } from './zone-connections.ts'

const location = { protocol: 'https:', hostname: 'eventhub-connect-mnz-dev.swr.cn.ard.de', port: '' }

const meta = (over: Partial<MetaReport> = {}): MetaReport => ({
	pollMs: 8000,
	tailIdleMs: 0,
	tailCapMs: 0,
	tailPerSecond: 0,
	defaultFilter: '',
	monitor: '',
	natsUrl: '',
	wsUrl: '',
	user: '',
	zone: 'mnz',
	stage: 'dev',
	zones: ['bad', 'mnz', 'stg'],
	stages: ['dev'],
	...over,
})

const socket = (server: string, cid: number, user: string): LiveConnection => ({
	server,
	cid,
	ip: '192.0.2.1',
	user,
	name: '',
	connectedAt: null,
	lastActivity: null,
	subscriptions: [],
	type: 'MQTT',
	mqttClient: null,
})

const user = (username: string, connections: number, issued: string | null = null) => ({
	username,
	issued,
	institutions: [],
	allows: [],
	connectionTypes: [],
	connections,
})

const report = (connections: LiveConnection[], users = [user('pub-acme-2026-01-01', 0, '2026-01-01')]) =>
	({ at: '2026-12-03T10:00:00.000Z', error: null, note: null, users, connections }) as ConnectionsReport

/** A successful JSON reply. */
const ok = (body: unknown) => ({ ok: true, status: 200, json: async () => body }) as unknown as Response

const own: ZoneSource = { zone: 'mnz', url: '/api/connections', local: true }
const bad: ZoneSource = {
	zone: 'bad',
	url: 'https://eventhub-connect-bad-dev.swr.cn.ard.de/api/connections',
	local: false,
}
const stg: ZoneSource = {
	zone: 'stg',
	url: 'https://eventhub-connect-stg-dev.swr.cn.ard.de/api/connections',
	local: false,
}

test('zoneSources lists every configured zone in config order with the own zone relative', () => {
	assertEquals(zoneSources(meta(), location), [bad, own, stg])
})

test('zoneSources reads only the own zone without zone, stage, or meta', () => {
	const alone = { ...own, zone: '' }
	assertEquals(zoneSources(null, location), [alone])
	assertEquals(zoneSources(meta({ zone: '', stage: '' }), location), [alone])
	assertEquals(zoneSources(meta({ zones: [] }), location), [own])
	assertEquals(zoneSources(meta(), { protocol: 'http:', hostname: 'localhost', port: '4173' }), [own])
})

test('mergeZoneReports splits local and total and keeps one row per socket', () => {
	const pub = 'pub-acme-2026-01-01'
	const board = mergeZoneReports([
		{ source: bad, report: report([socket('eventhub-connect-bad-dev', 7, pub)]), error: null },
		{
			source: own,
			report: report([socket('eventhub-connect-mnz-dev', 3, pub), socket('eventhub-connect-mnz-dev', 4, '')]),
			error: null,
		},
		{
			source: stg,
			report: report(
				[socket('eventhub-connect-bad-dev', 7, pub), socket('eventhub-connect-stg-dev', 1, 'sub-new')],
				[user(pub, 1, '2026-01-01'), user('sub-new', 1)]
			),
			error: null,
		},
	])
	assertEquals(
		board.users.map((row) => [row.username, row.local, row.total]),
		[
			[pub, 1, 2],
			['sub-new', 0, 1],
		]
	)
	assertEquals(board.connections.length, 4)
	assertEquals(board.connections.filter((row) => row.local).length, 2)
	const shared = board.connections.find((row) => row.cid === 7)
	assertEquals([shared?.zone, shared?.local], ['bad', false])
	assertEquals(
		board.zones.map((zone) => [zone.zone, zone.local, zone.error]),
		[
			['bad', false, null],
			['mnz', true, null],
			['stg', false, null],
		]
	)
})

test('loadZoneBoard keeps a board when a peer fails and throws when the own zone fails', async () => {
	const peerDown = (async (url: string) => {
		if (url === bad.url) throw new Error('timed out')
		if (url === stg.url) return { ok: false, status: 403 } as unknown as Response
		return ok(report([socket('eventhub-connect-mnz-dev', 1, 'pub-acme-2026-01-01')]))
	}) as typeof fetch
	const board = await loadZoneBoard([bad, own, stg], peerDown)
	assertEquals(
		board.zones.map((zone) => zone.error),
		['timed out', null, '403']
	)
	assertEquals(board.users[0]?.total, 1)

	const ownDown = (async (url: string) => {
		if (url === own.url) return { ok: false, status: 502 } as unknown as Response
		return ok(report([]))
	}) as typeof fetch
	await assertRejects(() => loadZoneBoard([bad, own, stg], ownDown), Error, '502')
})
