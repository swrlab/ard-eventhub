/**
 * Field path of a rejection error as the board shows it.
 * `.body.` is implied, so `.body.services.0.id` reads `services[0].id`. Other roots such as `.params` stay.
 * @param path - `path` of an HTTPS-shaped error item
 * @returns `services[0].id`, `body` for the whole body, or a dash when empty
 */
export const errorPath = (path: string): string => {
	const segments = path.split('.').filter((segment) => segment.length > 0)
	if (segments.length === 0) return '—'
	const shown = segments[0] === 'body' && segments.length > 1 ? segments.slice(1) : segments
	return shown.reduce(
		(out, segment) => (/^\d+$/.test(segment) ? `${out}[${segment}]` : out ? `${out}.${segment}` : segment),
		''
	)
}

/**
 * Kind of a rejection error: the first token of its code, such as `required` or `notFound`.
 * The `.openapi.validation` / `.eventhub.validation` suffix only says who checked it.
 * @param errorCode - `errorCode` of an HTTPS-shaped error item
 * @returns The first token, or the whole code when it has no dot
 */
export const errorKind = (errorCode: string): string => errorCode.split('.')[0] || errorCode
