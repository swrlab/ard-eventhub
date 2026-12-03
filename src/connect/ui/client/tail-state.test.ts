import { test } from '@cross/test'
import { assertEquals } from '@std/assert'
import { tailRoute } from './tail-state.ts'

test('tailRoute opens the tail on every radio event class of one livestream', () => {
	assertEquals(tailRoute('urn:ard:permanent-livestream:009bd9c1603de6ac'), {
		name: 'tail',
		query: { filter: 'radio/urn:ard:permanent-livestream:009bd9c1603de6ac/#' },
	})
})
