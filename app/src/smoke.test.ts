import { expect, test } from 'vitest'

test('el entorno de pruebas tiene IndexedDB y crypto.subtle', () => {
  expect(indexedDB).toBeDefined()
  expect(crypto.subtle).toBeDefined()
})
