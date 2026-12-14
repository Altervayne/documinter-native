// -- React Imports --
import { useEffect, useRef, useState } from 'react'
import type { RefObject } from 'react'

// -- Lib Imports --
import { createPreviewUrlCache, PREVIEW_URL_CACHE_LIMIT } from '../lib/typst/cardPreview/previewUrlCache'
import { useBinderBackend } from '../contexts/BinderBackendContext'

// -- Type Imports --
import type { DocumentPreviewFacts } from '../types'

// A card starts loading this far before it scrolls into view.
const VIEWPORT_MARGIN_PX = 200

/** One cache for the whole Binder, so a card and its drag clone share a URL. */
const urlCache = createPreviewUrlCache(PREVIEW_URL_CACHE_LIMIT, url => URL.revokeObjectURL(url))

/** idle: not near the viewport or not asked; loading: the read is out; ready: `url` is set; missing: the read gave
 *  no image (kept with none, or it failed). */
export type PreviewUrlStatus = 'idle' | 'loading' | 'ready' | 'missing'

interface LoadState {
   key:    string
   status: PreviewUrlStatus
   url:    string | null
}

/**
 * The blob URL of a document's stored page one, read only while the element behind `ref` is near the viewport (the
 * Binder grid is not virtualized, so every card mounting must not mean a read). Null facts ask for nothing. The URL
 * is held in a bounded cache and revoked when it is evicted, never while a card still shows it.
 */
export function useDocumentPreviewUrl(documentId: string, facts: DocumentPreviewFacts | undefined): {
   ref: RefObject<HTMLDivElement | null>
   status: PreviewUrlStatus
   url: string | null
} {
   const backend = useBinderBackend()
   const ref = useRef<HTMLDivElement | null>(null)
   // Without an observer (a test host), the element counts as in view.
   const [isNear, setIsNear] = useState(() => typeof IntersectionObserver === 'undefined')
   const [loaded, setLoaded] = useState<LoadState | null>(null)

   const key = facts === undefined ? null : `${documentId}:${facts.hash}:${facts.renderVersion}`

   useEffect(() => {
      const element = ref.current
      if (element === null || typeof IntersectionObserver === 'undefined') return
      const observer = new IntersectionObserver(
         entries => { for (const entry of entries) setIsNear(entry.isIntersecting) },
         { rootMargin: `${VIEWPORT_MARGIN_PX}px` },
      )
      observer.observe(element)
      return () => observer.disconnect()
   }, [])

   useEffect(() => {
      if (key === null || !isNear) return
      let active = true
      let held = false
      async function load(cacheKey: string): Promise<void> {
         const cached = urlCache.acquire(cacheKey)
         if (cached !== null) {
            held = true
            setLoaded({ key: cacheKey, status: 'ready', url: cached })
            return
         }
         setLoaded({ key: cacheKey, status: 'loading', url: null })
         let bytes: Uint8Array | null = null
         try {
            bytes = await backend.readDocumentPreview(documentId)
         } catch {
            bytes = null
         }
         if (!active) return
         if (bytes === null) {
            setLoaded({ key: cacheKey, status: 'missing', url: null })
            return
         }
         const url = urlCache.put(cacheKey, URL.createObjectURL(new Blob([bytes as BlobPart], { type: 'image/png' })))
         held = true
         setLoaded({ key: cacheKey, status: 'ready', url })
      }
      void load(key)
      return () => {
         active = false
         if (held) urlCache.release(key)
      }
   }, [backend, documentId, key, isNear])

   if (key === null || !isNear || loaded === null || loaded.key !== key) return { ref, status: 'idle', url: null }
   return { ref, status: loaded.status, url: loaded.url }
}
