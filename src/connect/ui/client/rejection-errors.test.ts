import { test } from '@cross/test'
import { assertEquals } from '@std/assert'
import { errorKind, errorPath } from './rejection-errors.ts'

test('errorPath drops the implied body root and writes list indexes in brackets', () => {
	assertEquals(errorPath('.body.title'), 'title')
	assertEquals(errorPath('.body.services.0.institutionId'), 'services[0].institutionId')
	assertEquals(errorPath('.body.data.1.value'), 'data[1].value')
	assertEquals(errorPath('.body'), 'body')
})

test('errorPath keeps a root other than body and shows a dash for an empty path', () => {
	assertEquals(errorPath('.params.institutionId'), 'params.institutionId')
	assertEquals(errorPath(''), '—')
	assertEquals(errorPath('.'), '—')
})

test('errorKind is the first token of the error code', () => {
	assertEquals(errorKind('required.openapi.validation'), 'required')
	assertEquals(errorKind('notFound.eventhub.validation'), 'notFound')
	assertEquals(errorKind('custom'), 'custom')
	assertEquals(errorKind(''), '')
})
