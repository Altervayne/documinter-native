/*
 * The elements of the canvas's pages drawn in full (TypstCanvasPage.tsx in its frame), each kept with the facts it
 * was made from. While text is typed on the page, a page whose facts did not change keeps the element it had, so a
 * key renders none of it: the echo and the edited page's pixel strip show the key, and nothing drawn over a page
 * prints the text. Its facts are what its chrome draws from (its regions, its guides, its selection, its marks), so
 * a landing that moved a region or a mark on it still draws it anew. Outside typing each render makes the elements
 * anew, so every edit reaches the chrome as it comes. The handlers a kept element calls go through the canvas's
 * handlers of its last render, never the ones of the render that made the element.
 */

// #########
// # TYPES #
// #########

export interface DrawnPageElements<Events> {
   /** A drawn page's element: the one made last while `keeps` holds and its facts equal `facts`, else `make()`. */
   elementOf: <Element>(pageIndex: number, facts: unknown, keeps: boolean, make: () => Element) => Element
   /** Takes the canvas's handlers as of its last render, after it commits. */
   setEvents: (events: Events) => void
   /** The canvas's handlers as of its last render: an element's handler runs only once the canvas has committed. */
   events:    () => Events
}

// ###########
// # HELPERS #
// ###########

/** Whether two facts hold the same data: plain objects, arrays, maps and sets compared by their content, anything
 *  else (a function, a class instance, a React element) by identity. */
export function sameFacts(first: unknown, second: unknown): boolean {
   if (Object.is(first, second)) return true
   if (typeof first !== 'object' || typeof second !== 'object' || first === null || second === null) return false
   if (Array.isArray(first)) {
      return Array.isArray(second) && first.length === second.length && first.every((item, index) => sameFacts(item, second[index]))
   }
   if (first instanceof Map) {
      return second instanceof Map && first.size === second.size && [...first].every(([key, value]) => second.has(key) && sameFacts(value, second.get(key)))
   }
   if (first instanceof Set) {
      return second instanceof Set && first.size === second.size && [...first].every(item => second.has(item))
   }
   // A React element carries its owner's fiber: it is the same element or another one.
   if (!isPlainObject(first) || !isPlainObject(second) || '$$typeof' in first || '$$typeof' in second) return false
   const keys = Object.keys(first)
   return keys.length === Object.keys(second).length
      && keys.every(key => Object.hasOwn(second, key) && sameFacts(first[key], second[key]))
}

function isPlainObject(value: object): value is Record<string, unknown> {
   const prototype: unknown = Object.getPrototypeOf(value)
   return prototype === Object.prototype || prototype === null
}

// ###########
// # FACTORY #
// ###########

export function createDrawnPageElements<Events>(): DrawnPageElements<Events> {
   const made = new Map<number, { facts: unknown; element: unknown }>()
   let events: Events | null = null

   return {
      elementOf: <Element>(pageIndex: number, facts: unknown, keeps: boolean, make: () => Element): Element => {
         const kept = made.get(pageIndex)
         if (keeps && kept !== undefined && sameFacts(kept.facts, facts)) return kept.element as Element
         const element = make()
         made.set(pageIndex, { facts, element })
         return element
      },
      setEvents: next => { events = next },
      events:    () => {
         if (events === null) throw new Error('a drawn page called the canvas before the canvas committed')
         return events
      },
   }
}
