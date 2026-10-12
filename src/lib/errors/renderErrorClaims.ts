/*
 * Render failures a surface boundary has taken. A boundary reports its own failure, with the surface it
 * guards and the words the writer saw; React then also hands the same error to the root's `onCaughtError`.
 * The boundary claims the error while it renders its fallback (before React calls the root option), and the
 * root option skips a claimed error, so one failure leaves one entry.
 */

// ####################
// # CLAIMS           #
// ####################

// A thrown value that is not an object (a string, a number) cannot key a WeakSet; those few are held until
// the root option reads them, and the set is capped so an unread claim never grows it.
const MAX_VALUE_CLAIMS = 50

/** Claims for one root: a boundary marks an error, the root option takes the mark. */
export interface RenderErrorClaims {
   claim(error: unknown): void
   /** True when `error` was claimed; a claim on a non-object value is used up by the read. */
   take(error: unknown): boolean
}

export function createRenderErrorClaims(): RenderErrorClaims {
   const objects = new WeakSet<object>()
   const values: unknown[] = []
   return {
      claim(error) {
         if (typeof error === 'object' && error !== null) {
            objects.add(error)
            return
         }
         values.push(error)
         if (values.length > MAX_VALUE_CLAIMS) values.shift()
      },
      take(error) {
         if (typeof error === 'object' && error !== null) return objects.has(error)
         const index = values.indexOf(error)
         if (index === -1) return false
         values.splice(index, 1)
         return true
      },
   }
}
