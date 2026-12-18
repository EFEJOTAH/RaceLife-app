import 'fake-indexeddb/auto'
import { expect, test } from 'vitest'
import { findLapVideo, save } from './onboard'

const video = (ms: number, at: number) => ({ ms, at, offsetMs: 0, blob: new Blob(['x']) })

test('encuentra el vídeo de su vuelta y solo guarda los últimos', async () => {
  for (let i = 0; i < 10; i++) await save(video(90_000 + i * 100, 1_000_000 + i))
  expect((await findLapVideo(90_900, 1_000_009))?.ms).toBe(90_900)
  expect(await findLapVideo(90_000, 1_000_000)).toBeUndefined() // ya se borró
  expect(await findLapVideo(90_900, 9_000_000)).toBeUndefined() // mismo tiempo, otro día
})
