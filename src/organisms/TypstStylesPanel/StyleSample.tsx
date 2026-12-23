/*
 * A text style's name in its own look, on paper: white in both themes like the page, so its colors read as they print.
 */

// -- React Imports --
import type { CSSProperties } from 'react'

// -- Context / Lib Imports --
import { useLang } from '../../contexts/LangContext'
import { customStyleOf } from '../../lib/typst/model/customStyles'
import { documentAccent, styleColorHex } from '../../lib/typst/styles/accent'
import { WEIGHT_VALUES } from '../../lib/typst/styles/fontFaces'
import { customStyleIdOf, isCustomCard, resolvedBody, resolvedCustomLook, resolvedStyle } from '../../lib/typst/styles/resolve'
import { cssFamily, styleName, type StyleCardId } from './styleLabels'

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

// ###########
// # HELPERS #
// ###########

function sampleLook(styles: TypstStyles, styleId: StyleCardId, name: string): CSSProperties {
   const maxPx = name.length > LONG_NAME ? LONG_SAMPLE_MAX_PX : SAMPLE_MAX_PX
   const sizePx = (points: number): number => Math.max(SAMPLE_MIN_PX, Math.min(maxPx, points * SAMPLE_SCALE))
   if (styleId === 'body') {
      const body = resolvedBody({ styles })
      return { fontFamily: cssFamily(body.font.value), fontSize: sizePx(body.sizePt.value), fontWeight: WEIGHT_VALUES.regular, color: styleColorHex(styles, body.color.value) }
   }
   const look = isCustomCard(styleId)
      ? resolvedCustomLook({ styles }, customStyleOf(styles, customStyleIdOf(styleId))?.look ?? {})
      : resolvedStyle({ styles }, styleId)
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

// #############
// # COMPONENT #
// #############

/** `styles` are the shown ones, an accent read from the data included. */
export function StyleSample({ styles, styleId }: { styles: TypstStyles; styleId: StyleCardId }) {
   const { t } = useLang()
   const name = styleName(t, styleId, styles)
   return <span className="style-paper"><span className="min-w-0 truncate leading-[1.35]" style={sampleLook(styles, styleId, name)}>{name}</span></span>
}
