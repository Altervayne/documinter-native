/*
 * The kind mark: the one small drawing that says what a document is. Documint (the Documinter logo), Typst (a dog-eared page
 * with a serif T) and Press, a Typst document filled from data (the Typst page with a solid back page offset 3 px
 * and a heavier front). Every tab, list row, card and dialog draws it from here, so the look and the color rule
 * live in one place.
 *
 * Color rule: the mark takes the kind's hue on the active tab and in lists and cards; on an idle tab it takes the
 * idle tab's text color, so a strip of twelve idle tabs stays quiet.
 */

// -- React Imports --
import { useId } from 'react'

// -- Type Imports --
import type { DocumentKind } from '../types'

// -- Component Imports --
import { LogoMono } from './Logo'

// -- Context Imports --
import { useLang } from '../contexts/LangContext'

// -- Lib Imports --
import { kindMarkColor, type KindMarkTone } from '../lib/kindMark'

// #########
// # TYPES #
// #########

interface KindMarkProps {
   kind:   DocumentKind
   /** A Typst document filled from data. Only a Typst document can be Press. */
   press?: boolean
   tone?:  KindMarkTone
   /** The glyph, in px. */
   size?:  number
   /** The tooltip. Defaults to the kind's name; null draws none (the caller carries its own). */
   title?: string | null
}

// ###########
// # DRAWING #
// ###########

const STROKE = { fill: 'none', stroke: 'currentColor', strokeLinejoin: 'round', strokeLinecap: 'round' } as const

// The back page of Press and the front page that hides its overlap. The back page is masked by the front page
// (stroke included) so it shows as an L behind it whatever the surface under the mark is.
const PRESS_BACK_PAGE  = 'M5.4 0.7h6.1l3 3V12.4H5.4z'
const PRESS_FRONT_PAGE = 'M1.4 4.2h6.1l3 3v8.1H1.4z'

// #############
// # COMPONENT #
// #############

export function KindMark({ kind, press = false, tone = 'list', size = 16, title }: KindMarkProps) {
   const { t } = useLang()
   const identifier = useId()
   const maskId = `kind-mark-${identifier.replace(/:/g, '')}`
   const isPress = kind === 'typst' && press
   const resolvedTitle = title === undefined
      ? (kind === 'documint' ? t.kindDocumint : isPress ? t.kindPress : t.kindTypst)
      : title ?? undefined

   return (
      <span
         data-kind-mark={isPress ? 'press' : kind}
         data-tone={tone}
         title={resolvedTitle}
         style={{ width: size, height: size, color: kindMarkColor(tone, kind, isPress) }}
         className="inline-grid place-items-center shrink-0"
      >
         {kind === 'documint' ? (
            <LogoMono className="block" style={{ width: size, height: size }} />
         ) : (
            <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden="true" className="block">
               {!isPress && (
                  <g {...STROKE} strokeWidth="1.35">
                     <path d="M3.3 1.5h6.2l3.2 3.2v9.8H3.3z" />
                     <path d="M9.5 1.5v3.2h3.2" />
                     <path d="M5.6 7.4h4.4M7.8 7.4v5M6.9 12.4h1.8" />
                  </g>
               )}
               {isPress && (
                  <>
                     <mask id={maskId}>
                        <rect width="16" height="16" fill="white" />
                        <path d={PRESS_FRONT_PAGE} fill="black" stroke="black" strokeWidth="1.7" strokeLinejoin="round" />
                     </mask>
                     <path d={PRESS_BACK_PAGE} fill="currentColor" opacity=".5" mask={`url(#${maskId})`} />
                     <g {...STROKE} strokeWidth="1.7">
                        <path d={PRESS_FRONT_PAGE} />
                        <path d="M3.7 9.4h4.4M5.9 9.4v3.7" strokeWidth="1.45" />
                     </g>
                  </>
               )}
            </svg>
         )}
      </span>
   )
}
