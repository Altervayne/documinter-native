/*
 * The tabs whose file another program changed, from the moment the change is looked at to the answer of the writer. A
 * save waits for the look, and writes nothing over the other version while its tab is asked about.
 */

export interface DiskQuestions {
   /** Follows a look at the file of a tab. */
   look:    (tabKey: string, looked: Promise<void>) => void
   /** Resolves once the looks under way for the tab are over; null at once when there is none. */
   looking: (tabKey: string) => Promise<unknown> | null
   ask:     (tabKey: string) => void
   isAsked: (tabKey: string) => boolean
   answer:  (tabKey: string) => void
}

export function createDiskQuestions(): DiskQuestions {
   const looks = new Map<string, Promise<unknown>>()
   const asked = new Set<string>()
   return {
      look: (tabKey, looked) => {
         const all = Promise.allSettled([looks.get(tabKey), looked]).then(() => { if (looks.get(tabKey) === all) looks.delete(tabKey) })
         looks.set(tabKey, all)
      },
      looking: tabKey => looks.get(tabKey) ?? null,
      ask:     tabKey => { asked.add(tabKey) },
      isAsked: tabKey => asked.has(tabKey),
      answer:  tabKey => { asked.delete(tabKey) },
   }
}
