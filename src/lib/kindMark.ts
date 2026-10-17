// The kind mark's color rule, in one place (the drawing is atoms/KindMark).

import type { DocumentKind } from '../types'

/** Where the mark sits: the active tab, an idle tab, or a list / card / dialog. */
export type KindMarkTone = 'active' | 'idle' | 'list'

/** The hue on the active tab and in lists and cards; the idle tab's text color on an idle tab. */
export function kindMarkColored(tone: KindMarkTone): boolean {
   return tone !== 'idle'
}

/** The CSS color a mark takes. An idle mark names the idle tab's text color itself: inheriting would take the
 *  band's text color from the strip, white on a light idle tab. */
export function kindMarkColor(tone: KindMarkTone, kind: DocumentKind, press: boolean): string {
   return kindMarkColored(tone) ? `var(--color-${kindMarkHue(kind, press)})` : 'var(--color-tab-idle-text)'
}

/** The token a colored mark takes. Press wins over Typst. */
export function kindMarkHue(kind: DocumentKind, press: boolean): 'kind-documint' | 'kind-typst' | 'kind-press' {
   if (kind === 'documint') return 'kind-documint'
   return press ? 'kind-press' : 'kind-typst'
}
