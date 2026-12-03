import type { Context } from 'hono'
import { getConnInfo, serveStatic } from '@hono/bun'
import { Hono } from 'hono'
import { cors } from 'hono/cors'
import { mcpHandler } from '../mcp/handler.ts'
import { api } from './api.ts'
import { availableZones, manifestPath, stage, staticRoot, uiAllowCidr, useHmr } from './env.ts'
import { readFavicons } from './favicon.ts'
import { ipAllowed, parseAllowCidrs, siblingOrigin } from './policy.ts'
import { readManifest, renderShell } from './shell.ts'

const cidrs = parseAllowCidrs(uiAllowCidr)

/** Stage-colored favicons, read once. dev red, test orange, prod green, otherwise ARD blue. */
const favicons = readFavicons(stage)

/** Browsers revalidate the favicon after this long. Seconds. */
const FAVICON_MAX_AGE_SEC = 3600

const app = new Hono()

/**
 * Socket peer, or an empty string when this fetch has no server (unit tests).
 * @param c - Request context
 * @returns Peer address
 */
const peerAddress = (c: Context): string => {
	try {
		return getConnInfo(c).remote.address ?? ''
	} catch {
		return ''
	}
}

app.use('*', async (c, next) => {
	if (cidrs.length > 0 && !ipAllowed(peerAddress(c), cidrs)) return c.text('forbidden', 403)
	await next()
	c.header('x-content-type-options', 'nosniff')
	c.header('referrer-policy', 'no-referrer')
	return c.res
})
// The connections board of every zone reads this zone's API from the browser. Only those origins get CORS.
app.use(
	'/api/*',
	cors({
		origin: (origin, c) => siblingOrigin(origin, new URL(c.req.url).hostname, availableZones, stage),
		allowMethods: ['GET', 'HEAD'],
	})
)
app.use('/api/*', async (c, next) => {
	await next()
	c.header('cache-control', 'no-store')
	return c.res
})

app.route('/api', api)

app.all('/mcp', (c) => mcpHandler.fetch(c.req.raw))

/**
 * Response headers for one favicon file.
 * @param type - Content type
 * @returns Headers with the favicon cache lifetime
 */
const iconHeaders = (type: string): Record<string, string> => ({
	'content-type': type,
	'cache-control': `public, max-age=${FAVICON_MAX_AGE_SEC}`,
})

app.get('/favicon.svg', (c) => c.body(favicons.svg, 200, iconHeaders('image/svg+xml')))
// Safari ignores SVG icons and also asks for /favicon.ico on its own. Browsers read PNG bytes there.
app.get('/favicon-32.png', (c) => c.body(favicons.png32, 200, iconHeaders('image/png')))
app.get('/favicon.ico', (c) => c.body(favicons.png32, 200, iconHeaders('image/png')))
app.get('/apple-touch-icon.png', (c) => c.body(favicons.png180, 200, iconHeaders('image/png')))

app.use('/static/*', serveStatic({ root: staticRoot }))
app.all('/static/*', (c) => c.text('not found', 404))

app.notFound((c) => {
	if (c.req.method !== 'GET' && c.req.method !== 'HEAD') return c.text('not found', 404)
	return c.html(renderShell(useHmr, readManifest(manifestPath)))
})

export { app }
