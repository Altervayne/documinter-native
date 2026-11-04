/*
 * What the typing spike watches on the page, for its console log: each page image swapped in (the decoded image
 * replacing the shown one in a page box), each `typstpage` request the webview makes, and the stall, per painted
 * compile, between the characters of a field in the model and those on its painted page.
 */

// #########
// # TYPES #
// #########

export interface StallSample {
   atMs:          number
   modelChars:    number
   paintedChars:  number
}

// ###########
// # HELPERS #
// ###########

/** The page hash a page image URL names (`<hash>/<density>.png`, URL-encoded on Windows). */
export function pageHashOfUrl(url: string): string | null {
   let path = url
   try {
      path = decodeURIComponent(url)
   } catch {
      // A URL that does not decode is read as it is.
   }
   return /([^/]+)\/\d+\.png(?:$|\?)/.exec(path)?.[1] ?? null
}

/** Calls `onSwap` with the page index and hash each time a page box takes a new image. */
export function watchPageSwaps(root: HTMLElement, onSwap: (page: number, hash: string | null) => void): () => void {
   const observer = new MutationObserver(records => {
      for (const record of records) {
         for (const added of record.addedNodes) {
            if (!(added instanceof HTMLImageElement)) continue
            const page = added.closest<HTMLElement>('[data-page-index]')?.dataset.pageIndex
            if (page !== undefined) onSwap(Number(page), pageHashOfUrl(added.src))
         }
      }
   })
   observer.observe(root, { childList: true, subtree: true })
   return () => observer.disconnect()
}

/** Calls `onFetch` with the URL of each `typstpage` request the webview reports. */
export function watchPageFetches(onFetch: (url: string) => void): () => void {
   if (typeof PerformanceObserver === 'undefined') return () => {}
   const observer = new PerformanceObserver(list => {
      for (const entry of list.getEntries()) {
         if (entry.name.includes('typstpage')) onFetch(entry.name)
      }
   })
   observer.observe({ type: 'resource', buffered: false })
   return () => observer.disconnect()
}

/** The largest stall of a burst, its first second dropped: model characters minus painted ones. */
export function maximumStall(samples: readonly StallSample[], startedAtMs: number): number | null {
   const kept = samples.filter(sample => sample.atMs - startedAtMs >= 1000)
   return kept.length === 0 ? null : Math.max(...kept.map(sample => sample.modelChars - sample.paintedChars))
}
