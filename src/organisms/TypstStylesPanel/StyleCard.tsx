/*
 * One card of the Styles panel: a row naming a style, opening its fields under it on the same surface. The row of a
 * text style is a sample of it on paper, white in both themes like the page, so its colors read as they print.
 */

// -- React Imports --
import type { CSSProperties, ReactNode } from 'react'

// -- Icon Imports --
import { ChevronDown, Database } from 'lucide-react'

// -- Context / Lib Imports --
import { useLang } from '../../contexts/LangContext'
import { useTypstShownStyles, useTypstStyles } from '../../contexts/TypstEditingContext'
import { documentAccent, styleColorHex } from '../../lib/typst/styles/accent'
import { WEIGHT_VALUES } from '../../lib/typst/styles/fontFaces'
import { resolvedBody, resolvedStyle } from '../../lib/typst/styles/resolve'
import { isStyleChanged } from '../../lib/typst/styles/styleEntries'
import { cssFamily, followedPoints, styleName, type StyleCardId } from './styleLabels'

// -- Component Imports --
import { SetDot } from '../../atoms/SetDot'
import { StyleEditor } from './StyleEditor'

// -- Type Imports --
import type { TypstStyles } from '../../lib/typst/model/types'

// #############
// # CONSTANTS #
// #############

/** A sample is drawn a little over its point size, inside what a row holds; a long name smaller before it is cut. */
const SAMPLE_SCALE = 1.25
const SAMPLE_MIN_PX = 10.5
const SAMPLE_MAX_PX = 18
const LONG_SAMPLE_MAX_PX = 12
const LONG_NAME = 14

// ##########
// # SAMPLE #
// ##########

function sampleLook(styles: TypstStyles, styleId: StyleCardId, name: string): CSSProperties {
   const maxPx = name.length > LONG_NAME ? LONG_SAMPLE_MAX_PX : SAMPLE_MAX_PX
   const sizePx = (points: number): number => Math.max(SAMPLE_MIN_PX, Math.min(maxPx, points * SAMPLE_SCALE))
   if (styleId === 'body') {
      const body = resolvedBody({ styles })
      return { fontFamily: cssFamily(body.font.value), fontSize: sizePx(body.sizePt.value), color: styleColorHex(styles, body.color.value) }
   }
   const look = resolvedStyle({ styles }, styleId)
   return {
      fontFamily: cssFamily(look.font.value),
      fontSize:   sizePx(look.sizePt.value),
      fontWeight: WEIGHT_VALUES[look.weight.value],
      fontStyle:  look.italic.value ? 'italic' : 'normal',
      color:      styleColorHex(styles, look.color.value),
      ...(look.capitals.value ? { textTransform: 'uppercase', letterSpacing: '0.08em' } : {}),
      ...(look.sideBar.value ? { borderLeft: `3px solid ${documentAccent(styles)}`, paddingLeft: 6 } : {}),
   }
}

// ##############
// # COMPONENTS #
// ##############

interface CardShellProps {
   cardId:    string
   isOpen:    boolean
   isChanged: boolean
   /** The value is read from the data, said in place of the changed dot. */
   isFromData?: boolean
   /** The row's name, as it says it to a screen reader. */
   name:      string
   sample:    ReactNode
   /** The size or the hex at the end of the row. */
   value:     string
   onToggle:  () => void
   children:  ReactNode
}

export function CardShell({ cardId, isOpen, isChanged, isFromData, name, sample, value, onToggle, children }: CardShellProps) {
   return (
      <div className="style-card" data-style-card={cardId} data-open={isOpen ? '' : undefined}>
         <button type="button" className="style-row" aria-expanded={isOpen} aria-label={`${name}, ${value}`} title={name} onClick={onToggle}>
            {sample}
            {isFromData === true
               ? <Database size={12} data-style-bound="" className="shrink-0 text-data" />
               : <span className="flex w-1.5 shrink-0">{isChanged && <SetDot />}</span>}
            <span className="style-row-value">{value}</span>
            <ChevronDown size={13} className="style-row-chevron" />
         </button>
         {isOpen && <div role="group" aria-label={name} className="flex flex-col gap-3 px-2.5 pt-[5px] pb-3">{children}</div>}
      </div>
   )
}

export function StyleCard({ styleId, isOpen, onToggle }: { styleId: StyleCardId; isOpen: boolean; onToggle: () => void }) {
   const { t } = useLang()
   const styles = useTypstStyles()
   const shown = useTypstShownStyles()
   const name = styleName(t, styleId)
   const size = styleId === 'body' ? resolvedBody({ styles }).sizePt.value : resolvedStyle({ styles }, styleId).sizePt.value
   return (
      <CardShell
         cardId={styleId}
         isOpen={isOpen}
         isChanged={isStyleChanged(styles, styleId)}
         name={name}
         sample={<span className="style-paper"><span className="min-w-0 truncate leading-[1.35]" style={sampleLook(shown, styleId, name)}>{name}</span></span>}
         value={`${followedPoints(size)} pt`}
         onToggle={onToggle}
      >
         <StyleEditor styleId={styleId} />
      </CardShell>
   )
}
