/*
 * Which drop line a catalog card held over the Documint canvas lights: the key of one block, or of the end of one
 * list, or none. Kept outside React state so a pointer move renders only the blocks whose line turns on or off, never
 * the app around them. Framework free.
 */

export interface DropLineStore {
   read:      () => string | null
   /** Lights the line of `lineKey`, or none with null; listeners hear only a change. */
   show:      (lineKey: string | null) => void
   subscribe: (listener: () => void) => () => void
}

export function createDropLineStore(): DropLineStore {
   let current: string | null = null
   const listeners = new Set<() => void>()
   return {
      read: () => current,
      show: lineKey => {
         if (lineKey === current) return
         current = lineKey
         for (const listener of listeners) listener()
      },
      subscribe: listener => {
         listeners.add(listener)
         return () => { listeners.delete(listener) }
      },
   }
}
