/*
 * Where the canvas's text chrome draws: each drawn page's element and its pt->px scale, by page index. A page writes
 * its entry when it mounts and whenever its scale changes, and a layer mounted once for the whole canvas (the caret,
 * the text selection) reads the entries outside React's props, so it draws on whichever page it needs at that page's
 * scale without every page subscribing to it.
 */

// #########
// # TYPES #
// #########

export interface PageHost {
   element: HTMLElement
   scale:   number
}

export interface PageHostStore {
   /** The drawn pages by index; a new map after every change. */
   get:       () => ReadonlyMap<number, PageHost>
   set:       (pageIndex: number, host: PageHost) => void
   /** Drops a page's entry, unless another element has taken that index since. */
   remove:    (pageIndex: number, element: HTMLElement) => void
   subscribe: (listener: () => void) => () => void
}

// ###########
// # FACTORY #
// ###########

export function createPageHostStore(): PageHostStore {
   let hosts: ReadonlyMap<number, PageHost> = new Map()
   const listeners = new Set<() => void>()

   function replace(next: ReadonlyMap<number, PageHost>): void {
      hosts = next
      listeners.forEach(listener => listener())
   }

   return {
      get:       () => hosts,
      set:       (pageIndex, host) => {
         const current = hosts.get(pageIndex)
         if (current?.element === host.element && current.scale === host.scale) return
         replace(new Map(hosts).set(pageIndex, host))
      },
      remove:    (pageIndex, element) => {
         if (hosts.get(pageIndex)?.element !== element) return
         const next = new Map(hosts)
         next.delete(pageIndex)
         replace(next)
      },
      subscribe: listener => {
         listeners.add(listener)
         return () => { listeners.delete(listener) }
      },
   }
}
