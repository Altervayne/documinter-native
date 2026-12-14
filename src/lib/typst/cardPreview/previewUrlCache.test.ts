import { describe, expect, it, vi } from 'vitest'

import { createPreviewUrlCache } from './previewUrlCache'

describe('the page image URL cache', () => {
   it('revokes the oldest URL nobody holds once it is over its limit', () => {
      const revoke = vi.fn()
      const cache = createPreviewUrlCache(2, revoke)
      for (const key of ['a', 'b', 'c']) {
         cache.put(key, `blob:${key}`)
         cache.release(key)
      }
      expect(revoke).toHaveBeenCalledTimes(1)
      expect(revoke).toHaveBeenCalledWith('blob:a')
      expect(cache.acquire('a')).toBeNull()
      expect(cache.acquire('b')).toBe('blob:b')
   })

   it('never revokes a URL a card still holds, and revokes it once it is let go', () => {
      const revoke = vi.fn()
      const cache = createPreviewUrlCache(1, revoke)
      cache.put('a', 'blob:a')
      cache.put('b', 'blob:b')
      expect(revoke).not.toHaveBeenCalled()
      cache.release('a')
      expect(revoke).toHaveBeenCalledWith('blob:a')
      expect(cache.size()).toBe(1)
   })

   it('keeps a recently used URL over an older one', () => {
      const revoke = vi.fn()
      const cache = createPreviewUrlCache(2, revoke)
      cache.put('a', 'blob:a'); cache.release('a')
      cache.put('b', 'blob:b'); cache.release('b')
      cache.acquire('a'); cache.release('a')
      cache.put('c', 'blob:c'); cache.release('c')
      expect(revoke).toHaveBeenCalledWith('blob:b')
      expect(cache.acquire('a')).toBe('blob:a')
   })

   it('revokes the new URL when the key is already cached, and hands back the cached one', () => {
      const revoke = vi.fn()
      const cache = createPreviewUrlCache(2, revoke)
      cache.put('a', 'blob:first')
      expect(cache.put('a', 'blob:second')).toBe('blob:first')
      expect(revoke).toHaveBeenCalledWith('blob:second')
      expect(cache.size()).toBe(1)
   })
})
