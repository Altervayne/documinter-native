/*
 * The three density levels as a choice: their words, tooltips and icons, shared by the canvas bar's toggle and the
 * More menu row it moves into.
 */

// -- Icon Imports --
import { Braces, LayoutTemplate, Type } from 'lucide-react'

// -- Type Imports --
import type { SegmentedIconToggleOption } from '../../atoms/SegmentedIconToggle'
import type { CatalogDensity } from './blockKinds'
import type { T } from '../i18n'

const ICON = 12

/** The levels in order, each with the words and glyph the toggle shows. With the words drawn the tooltip says what
 *  the level hides; folded to icons it keeps the level's name. */
export function densityOptions(t: T, isFolded: boolean): SegmentedIconToggleOption<CatalogDensity>[] {
   const title = isFolded ? undefined : t.typstDensityTitle
   return [
      { value: 'focused',  label: t.typstDensityFocused,  title, icon: <Type size={ICON} /> },
      { value: 'standard', label: t.typstDensityStandard, title, icon: <LayoutTemplate size={ICON} /> },
      { value: 'pro',      label: t.typstDensityPro,      title, icon: <Braces size={ICON} /> },
   ]
}
