/*
 * Why a Binder flow failed, as the Binder list and the switcher show it. Kept as a code rather than a baked
 * string, so the message follows the active language.
 */

// -- Type Imports --
import type { T } from '../i18n'

export type BinderFlowError =
   | { kind: 'failed'; message: string }
   | { kind: 'not-a-binder' }

export function binderErrorText(error: BinderFlowError, t: T): string {
   return error.kind === 'not-a-binder' ? t.binderNotABinder : error.message
}
