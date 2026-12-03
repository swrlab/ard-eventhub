import { test } from '@cross/test'
import { assertEquals } from '@std/assert'
import { natsUser } from '../env.ts'
import { serveTestFeed } from '../feed/test-feed.ts'
import { parseRejection } from './rejections.ts'
import { app } from './server.ts'
import { rejectionLog } from './session.ts'

test('stats routes answer without a websocket', async () => {
	const metaRes = await app.request('http://ui.test/api/meta')
	const feedRes = await app.request('http://ui.test/api/feed')
	const filtered = await app.request('http://ui.test/api/rejections?institution=urn:ard:institution:abc')
	const missing = await app.request('http://ui.test/api/nope')
	assertEquals(metaRes.status, 200)
	assertEquals(metaRes.headers.get('cache-control'), 'no-store')
	const metaBody = await metaRes.json()
	assertEquals(metaBody.user, natsUser)
	assertEquals(String(metaBody.natsUrl).includes('@'), false)
	assertEquals(JSON.stringify(metaBody).includes('password'), false)
	assertEquals(feedRes.status, 200)
	const feedBody = await feedRes.json()
	assertEquals(feedBody.staleness, 'never')
	assertEquals(JSON.stringify(feedBody).includes('password'), false)
	const catalogRes = await app.request('http://ui.test/api/feed/catalog')
	assertEquals(catalogRes.status, 200)
	const catalog = await catalogRes.json()
	assertEquals(
		catalog.entries.some((entry: { overlay: boolean }) => entry.overlay),
		true
	)
	assertEquals(JSON.stringify(catalog).includes('password'), false)
	const rejections = await filtered.json()
	assertEquals(rejections.institution, 'urn:ard:institution:abc')
	assertEquals(missing.status, 404)
	const page = await app.request('http://ui.test/on-air')
	assertEquals(page.status, 200)
	const html = await page.text()
	assertEquals(html.includes('id="app"') || html.includes('just ui-build'), true)
	assertEquals((await app.request('http://ui.test/static/missing.js')).status, 404)
	const icon = await app.request('http://ui.test/favicon.svg')
	assertEquals(icon.status, 200)
	assertEquals(icon.headers.get('content-type'), 'image/svg+xml')
	assertEquals((await icon.text()).startsWith('<svg'), true)
	for (const path of ['/favicon-32.png', '/favicon.ico', '/apple-touch-icon.png']) {
		const png = await app.request(`http://ui.test${path}`)
		assertEquals(png.status, 200)
		assertEquals(png.headers.get('content-type'), 'image/png')
		assertEquals(new Uint8Array(await png.arrayBuffer()).slice(0, 4), new Uint8Array([0x89, 0x50, 0x4e, 0x47]))
	}
	const tail = await app.request('http://ui.test/api/tail')
	assertEquals(tail.status, 404)
	assertEquals(typeof metaBody.wsUrl, 'string')
	assertEquals(String(metaBody.wsUrl).startsWith('ws'), true)
	assertEquals(typeof metaBody.zone, 'string')
	assertEquals(typeof metaBody.stage, 'string')
	assertEquals(Array.isArray(metaBody.zones), true)
	assertEquals(Array.isArray(metaBody.stages), true)
})

test('update-feed route is not exposed over HTTP', async () => {
	assertEquals((await app.request('http://ui.test/api/update-feed', { method: 'POST' })).status, 404)
	assertEquals((await app.request('http://ui.test/api/update-feed')).status, 404)
})

test('rejections carry the rejected event', async () => {
	const institution = 'urn:ard:institution:events-test'
	rejectionLog.push(
		parseRejection(
			JSON.stringify({ created: '2026-10-08T10:00:00.000Z', errors: [], event: { title: 'x' } }),
			`feedback.${institution}`,
			'2026-10-08T10:00:00.000Z'
		)
	)
	const body = await (await app.request(`http://ui.test/api/rejections?institution=${institution}`)).json()
	assertEquals(body.rejections[0].event, { title: 'x' })
})

test('api answers a foreign origin without a CORS header', async () => {
	const res = await app.request('http://ui.test/api/meta', { headers: { origin: 'https://evil.example' } })
	assertEquals(res.status, 200)
	assertEquals(res.headers.get('access-control-allow-origin'), null)
})

test('feed item route returns one feed item and answers 400 or 404 otherwise', async () => {
	const livestream = 'urn:ard:permanent-livestream:feeditem01'
	const restore = serveTestFeed({
		[livestream]: { publisherId: 'urn:ard:publisher:acme', institutionId: 'urn:ard:institution:acme' },
	})
	try {
		const found = await app.request(`http://ui.test/api/feed/item?id=${encodeURIComponent(livestream)}`)
		assertEquals(found.status, 200)
		const body = await found.json()
		assertEquals(body.externalId, livestream)
		assertEquals('images' in body || 'binaries' in body, false)
		assertEquals((await app.request('http://ui.test/api/feed/item')).status, 400)
		assertEquals((await app.request('http://ui.test/api/feed/item?id=urn:ard:permanent-livestream:none')).status, 404)
	} finally {
		restore()
	}
})
