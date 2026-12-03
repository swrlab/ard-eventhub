import { test } from '@cross/test'
import { assertEquals } from '@std/assert'
import { tailLine, tailTopicId } from './tail-line.ts'

test('tailLine joins type, title, and artist of a track frame', () => {
	assertEquals(
		tailLine({ type: 'music', title: 'Song', artist: 'Band', start: '2026-10-08T12:00:00+02:00' }),
		'music · Song · Band'
	)
})

test('tailLine shows a dash for each missing or empty field', () => {
	assertEquals(tailLine({ type: 'news', title: '' }), 'news · — · —')
	assertEquals(tailLine({ name: 'ad', state: { isActive: true } }), '— · — · —')
})

test('tailLine shows dashes for non-object frames', () => {
	assertEquals(tailLine('plain text'), '— · — · —')
	assertEquals(tailLine([{ type: 'music' }]), '— · — · —')
	assertEquals(tailLine(null), '— · — · —')
})

test('tailTopicId takes the livestream token from a radio subject', () => {
	assertEquals(
		tailTopicId('radio.urn:ard:permanent-livestream:abc123.track.playing'),
		'urn:ard:permanent-livestream:abc123'
	)
	assertEquals(tailTopicId('radio.urn:ard:permanent-livestream:a//b.control'), 'urn:ard:permanent-livestream:a.b')
	assertEquals(tailTopicId('radio'), '—')
})
