// -- Utils Imports --
import { isPageTextInput } from './typst/canvasShortcuts'
import { isComposing } from './typst/fieldPages'

/** A block, a title or a panel field commits only on blur. Blurs the focused field, and says whether there was one. The
 *  page's text input commits each key, so it is blurred only to end a composition, and keeps the focus. */
export function blurFocusedField(): boolean {
   const active = document.activeElement
   if (!(active instanceof HTMLElement)) return false
   const isPageInput = isPageTextInput(active)
   if (isPageInput ? !isComposing() : !active.isContentEditable && active.tagName !== 'INPUT' && active.tagName !== 'TEXTAREA') return false
   active.blur()
   if (isPageInput) active.focus({ preventScroll: true })
   return true
}
