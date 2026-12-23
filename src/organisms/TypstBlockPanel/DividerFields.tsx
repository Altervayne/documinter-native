/*
 * The Divider section: its form, an ornament's mark, the weight and dash of a drawn line, and its color. A choice, a
 * released color and a reset are one undo step each; a held arrow key on the weight is one step. Resetting the color
 * stores the color a new divider has. A divider with a look is centered by default and one without is not, so a narrow
 * one with no side of its own is given the left it prints on with its first look.
 */

// -- React Imports --
import type { ReactNode } from 'react'

// -- Context / Lib Imports --
import { useLang } from '../../contexts/LangContext'
import { useTypstEditing } from '../../contexts/TypstEditingContext'
import { MAX_DIVIDER_WEIGHT_PT, MIN_DIVIDER_WEIGHT_PT } from '../../lib/typst/model/styleFields'
import { updateLeaf } from '../../lib/typst/model/operations'
import { typstPropertyUndoKind } from '../../lib/typst/model/undoKinds'
import { shownStyles } from '../../lib/typst/styles/accent'
import { NEW_DIVIDER_COLOR, resolvedDivider, storedDivider, type ResolvedDivider } from '../../lib/typst/styles/divider'

// -- Component Imports --
import { SegmentedIconToggle } from '../../atoms/SegmentedIconToggle'
import { ColorControl, PointsControl } from '../TypstStylesPanel/StyleControls'
import { StyleField } from '../TypstStylesPanel/StyleField'

// -- Type Imports --
import type { EditedField } from '../TypstStylesPanel/styleEdits'
import type { BlockNode, DividerDash, DividerForm, DividerOrnament } from '../../lib/typst/model/types'

// -- Style Imports --
import '../TypstStylesPanel/stylesPanel.css'

// ##########
// # GLYPHS #
// ##########

function Glyph({ children }: { children: ReactNode }) {
   return <svg width="18" height="14" viewBox="0 0 18 14" fill="currentColor" stroke="currentColor">{children}</svg>
}

const LINE_GLYPH = <Glyph><path d="M1 7h16" strokeWidth="1.5" /></Glyph>
const DIAMOND_GLYPH = <Glyph><path d="M0 7h5M13 7h5" strokeWidth="1.2" /><path d="M9 3.6 12.4 7 9 10.4 5.6 7z" stroke="none" /></Glyph>
const FORM_GLYPHS: Record<DividerForm, ReactNode> = {
   line:     LINE_GLYPH,
   double:   <Glyph><path d="M1 5h16M1 9h16" strokeWidth="1.3" /></Glyph>,
   ornament: DIAMOND_GLYPH,
}
const ORNAMENT_GLYPHS: Record<DividerOrnament, ReactNode> = {
   dots:    <Glyph><g stroke="none"><circle cx="3" cy="7" r="1.6" /><circle cx="9" cy="7" r="1.6" /><circle cx="15" cy="7" r="1.6" /></g></Glyph>,
   diamond: DIAMOND_GLYPH,
   stars:   <Glyph><g stroke="none"><path d="M9 2.6l1.3 2.9 3.1.3-2.35 2.05.7 3.05L9 9.3l-2.75 1.6.7-3.05L4.6 5.8l3.1-.3z" /><circle cx="1.8" cy="7" r="1.2" /><circle cx="16.2" cy="7" r="1.2" /></g></Glyph>,
}
const DASH_GLYPHS: Record<DividerDash, ReactNode> = {
   solid:  LINE_GLYPH,
   dashed: <Glyph><path d="M1 7h16" strokeWidth="1.5" strokeDasharray="4 2" /></Glyph>,
   dotted: <Glyph><path d="M2 7h15" strokeWidth="2" strokeLinecap="round" strokeDasharray="0 3.4" /></Glyph>,
}

// #############
// # COMPONENT #
// #############

export function DividerFields({ node }: { node: BlockNode }) {
   const { t } = useLang()
   const editing = useTypstEditing()
   const resolved = resolvedDivider(node.divider)
   const defaults = resolvedDivider({ color: NEW_DIVIDER_COLOR })

   function edited<Key extends keyof ResolvedDivider>(key: Key): EditedField<ResolvedDivider[Key]['value']> {
      // Undefined takes the field off, back to its default; the color's default is stored.
      const write = (value: ResolvedDivider[Key]['value'] | undefined): void => {
         editing.commit(
            typstPropertyUndoKind(node.id, `divider:${key}`),
            document => updateLeaf(document, node.id, leaf => {
               const staysLeft = leaf.divider === undefined && leaf.align === undefined && (leaf.blockWidth ?? 100) < 100
               return { divider: storedDivider({ ...leaf.divider, [key]: value }), ...(staysLeft ? { align: 'left' } : {}) }
            }),
            { coalesce: key === 'weightPt' && value !== undefined },
         )
      }
      return {
         name:    key,
         shown:   resolved[key] as EditedField<ResolvedDivider[Key]['value']>['shown'],
         follows: defaults[key] as EditedField<ResolvedDivider[Key]['value']>['follows'],
         set:     write,
         reset:   () => write((key === 'color' ? NEW_DIVIDER_COLOR : undefined) as ResolvedDivider[Key]['value'] | undefined),
      }
   }

   function choice<Value extends string>(label: string, field: EditedField<Value>, names: Record<Value, string>, glyphs: Record<Value, ReactNode>): ReactNode {
      return (
         <StyleField label={label} field={field} valueText={value => names[value]}>
            <SegmentedIconToggle<Value>
               options={(Object.keys(names) as Value[]).map(value => ({ value, label: names[value], icon: glyphs[value] }))}
               value={field.shown.value}
               onChange={field.set}
               ariaLabel={label}
            />
         </StyleField>
      )
   }

   const form = resolved.form.value
   const hasWeight = form !== 'ornament' || resolved.ornament.value === 'diamond'

   return (
      <>
         {choice<DividerForm>(t.typstDividerForm, edited('form'), { line: t.typstDividerLine, double: t.typstDividerDouble, ornament: t.typstDividerOrnament }, FORM_GLYPHS)}
         {form === 'ornament' && choice<DividerOrnament>(t.typstDividerOrnament, edited('ornament'), { dots: t.typstDividerDots, diamond: t.typstDividerDiamond, stars: t.typstDividerStars }, ORNAMENT_GLYPHS)}
         {hasWeight && <PointsControl label={t.typstDividerWeight} field={edited('weightPt')} range={{ min: MIN_DIVIDER_WEIGHT_PT, max: MAX_DIVIDER_WEIGHT_PT, step: 0.1 }} />}
         {form === 'line' && choice<DividerDash>(t.typstShapeDash, edited('dash'), { solid: t.typstShapeDashSolid, dashed: t.typstShapeDashDashed, dotted: t.typstShapeDashDotted }, DASH_GLYPHS)}
         <ColorControl field={edited('color')} styles={shownStyles(editing.document.styles, editing.document.press)} />
      </>
   )
}
