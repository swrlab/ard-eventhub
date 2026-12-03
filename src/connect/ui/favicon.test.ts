import { test } from '@cross/test'
import { assertEquals } from '@std/assert'
import { faviconVariant, readFavicons } from './favicon.ts'

/** First bytes of every PNG file. */
const PNG_SIGNATURE = new Uint8Array([0x89, 0x50, 0x4e, 0x47])

/**
 * Width and height from a PNG IHDR chunk.
 * @param png - PNG bytes
 * @returns `[width, height]`
 */
const pngSize = (png: Uint8Array): [number, number] => {
	const view = new DataView(png.buffer, png.byteOffset, png.byteLength)
	return [view.getUint32(16), view.getUint32(20)]
}

test('faviconVariant maps dev, test, and prod to their own icon', () => {
	assertEquals(faviconVariant('dev'), 'dev')
	assertEquals(faviconVariant('test'), 'test')
	assertEquals(faviconVariant('prod'), 'prod')
})

test('faviconVariant falls back to local for an empty or unknown stage', () => {
	assertEquals(faviconVariant(''), 'local')
	assertEquals(faviconVariant('staging'), 'local')
	assertEquals(faviconVariant('../dev'), 'local')
})

test('readFavicons returns the stage color as SVG', () => {
	assertEquals(readFavicons('dev').svg.includes('fill="#D92D20"'), true)
	assertEquals(readFavicons('test').svg.includes('fill="#E8730C"'), true)
	assertEquals(readFavicons('prod').svg.includes('fill="#15803D"'), true)
	assertEquals(readFavicons('').svg.includes('fill="#003480"'), true)
	assertEquals(readFavicons('prod').svg.startsWith('<svg'), true)
})

test('readFavicons returns a 32px and a 180px PNG for every variant', () => {
	for (const stage of ['dev', 'test', 'prod', '']) {
		const files = readFavicons(stage)
		assertEquals(files.png32.slice(0, 4), PNG_SIGNATURE)
		assertEquals(files.png180.slice(0, 4), PNG_SIGNATURE)
		assertEquals(pngSize(files.png32), [32, 32])
		assertEquals(pngSize(files.png180), [180, 180])
	}
})
