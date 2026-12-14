/*
 * The blob URLs of the page images the Binder cards draw: a bounded cache, so a long Binder does not hold every
 * decoded page. A URL a card is showing is never revoked; the oldest URL nobody holds goes first once the cache is
 * over its limit.
 */

/** How many URLs are kept; the ones cards still hold stay past it until they are let go. */
export const PREVIEW_URL_CACHE_LIMIT = 80

interface CacheEntry {
   url:   string
   users: number
}

export interface PreviewUrlCache {
   /** The cached URL, held for the caller, or null when there is none. */
   acquire(key: string): string | null
   /** Stores a new URL held for the caller. When the key is already cached, the new URL is revoked and the cached
    *  one is returned held instead. */
   put(key: string, url: string): string
   /** Lets go of one hold taken by `acquire` or `put`. */
   release(key: string): void
   size(): number
}

export function createPreviewUrlCache(limit: number, revoke: (url: string) => void): PreviewUrlCache {
   // Insertion order is age: a use moves the entry to the end.
   const entries = new Map<string, CacheEntry>()

   function trim(): void {
      for (const [key, entry] of entries) {
         if (entries.size <= limit) return
         if (entry.users > 0) continue
         revoke(entry.url)
         entries.delete(key)
      }
   }

   function touch(key: string, entry: CacheEntry): void {
      entries.delete(key)
      entries.set(key, entry)
   }

   return {
      acquire(key) {
         const entry = entries.get(key)
         if (entry === undefined) return null
         entry.users += 1
         touch(key, entry)
         return entry.url
      },
      put(key, url) {
         const existing = entries.get(key)
         if (existing !== undefined) {
            revoke(url)
            existing.users += 1
            touch(key, existing)
            return existing.url
         }
         entries.set(key, { url, users: 1 })
         trim()
         return url
      },
      release(key) {
         const entry = entries.get(key)
         if (entry === undefined) return
         entry.users = Math.max(0, entry.users - 1)
         trim()
      },
      size: () => entries.size,
   }
}
