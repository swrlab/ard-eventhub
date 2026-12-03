import { test } from '@cross/test'
import { assertEquals } from '@std/assert'
import { ageStatus } from './format.ts'

const NOW = Date.parse('2026-12-03T12:00:00.000Z')

/**
 * ISO time a number of seconds before `NOW`.
 * @param sec - Seconds ago
 * @returns ISO timestamp
 */
const ago = (sec: number): string => new Date(NOW - sec * 1000).toISOString()

test('ageStatus is ok up to 5 minutes, stale up to 30 minutes, then silent', () => {
	assertEquals(ageStatus(ago(0), NOW), 'ok')
	assertEquals(ageStatus(ago(5 * 60), NOW), 'ok')
	assertEquals(ageStatus(ago(5 * 60 + 1), NOW), 'stale')
	assertEquals(ageStatus(ago(30 * 60), NOW), 'stale')
	assertEquals(ageStatus(ago(30 * 60 + 1), NOW), 'silent')
})

test('ageStatus is idle without a usable event time', () => {
	assertEquals(ageStatus(null, NOW), 'idle')
	assertEquals(ageStatus('not a date', NOW), 'idle')
})
