import { describe, it, expect } from 'vitest'
import { closesAt, hoverLifetime, pinLifetime, restartLifetime, startLifetime } from './toastLifetime'

describe('toastLifetime', () => {
   it('closes after its duration when left alone', () => {
      expect(closesAt(startLifetime(10_000, 1_000))).toBe(11_000)
   })

   it('pauses while hovered and resumes with the time it had left', () => {
      let lifetime = startLifetime(10_000, 0)
      lifetime = hoverLifetime(lifetime, true, 4_000)
      expect(closesAt(lifetime)).toBeNull()
      lifetime = hoverLifetime(lifetime, false, 30_000)
      expect(closesAt(lifetime)).toBe(36_000)
   })

   it('stays once pinned, hovered or not', () => {
      let lifetime = pinLifetime(startLifetime(10_000, 0), 2_000)
      expect(closesAt(lifetime)).toBeNull()
      lifetime = hoverLifetime(lifetime, true, 3_000)
      lifetime = hoverLifetime(lifetime, false, 4_000)
      expect(closesAt(lifetime)).toBeNull()
   })

   it('restarts the full countdown on a repeat, unless held', () => {
      let lifetime = startLifetime(10_000, 0)
      lifetime = restartLifetime(lifetime, 10_000, 8_000)
      expect(closesAt(lifetime)).toBe(18_000)
      lifetime = hoverLifetime(lifetime, true, 9_000)
      lifetime = restartLifetime(lifetime, 10_000, 12_000)
      expect(closesAt(lifetime)).toBeNull()
      lifetime = hoverLifetime(lifetime, false, 20_000)
      expect(closesAt(lifetime)).toBe(30_000)
   })
})
