/*
 * What an open style card shows: the fields its style prints, all but the first three left out in Focused, and in Pro
 * the Typst rule they come to.
 */

// -- Context / Lib Imports --
import { useLang } from '../../contexts/LangContext'
import { useTypstDensity, useTypstDocument, useTypstEditingActions, useTypstShownStyles, useTypstStyles } from '../../contexts/TypstEditingContext'
import { resolveColors } from '../../lib/typst/documintStyle'
import { TYPST_DOCUMENT_LOOK } from '../../lib/typst/emitDocument'
import { customStyleUses } from '../../lib/typst/model/customStyles'
import { namedStyleFields, TEXT_LOOK_FIELDS } from '../../lib/typst/model/styleFields'
import { setCaptionNumbers, setHeadingNumbering } from '../../lib/typst/model/styleOperations'
import { TYPST_CAPTION_NUMBERS_UNDO_KIND, TYPST_HEADING_NUMBERING_UNDO_KIND } from '../../lib/typst/model/undoKinds'
import { styleRuleSource } from '../../lib/typst/styles/emitStyles'
import { paragraphStyleSource } from '../../lib/typst/styles/paragraphStyles'
import { customStyleIdOf, isCustomCard, type CustomCardId } from '../../lib/typst/styles/resolve'
import { isNumbered } from '../../lib/typst/styles/styleEntries'
import { bodyField, namedField, type EditedField } from './styleEdits'
import { countText, usesText, type StyleCardId } from './styleLabels'

// -- Component Imports --
import { SegmentedIconToggle } from '../../atoms/SegmentedIconToggle'
import { ColorControl, FontControl, LineSpacingControl, PointsControl, WeightControl } from './StyleControls'
import { StyleCheckField, StyleField } from './StyleField'

// -- Type Imports --
import type { NamedStyleField } from '../../lib/typst/model/styleFields'
import type { NamedStyleId, TypstStyles } from '../../lib/typst/model/types'

type Numbering = NonNullable<TypstStyles['headingNumbering']>

// ########
// # BODY #
// ########

function NumberingField() {
   const { t } = useLang()
   const styles = useTypstStyles()
   const { commit } = useTypstEditingActions()
   const write = (numbering: Numbering): void => {
      const stored = numbering === 'none' ? undefined : numbering
      commit(TYPST_HEADING_NUMBERING_UNDO_KIND, document => setHeadingNumbering(document, stored), { coalesce: false })
   }
   const names: Record<Numbering, string> = {
      none: t.typstStyleNumberingNone, 'documint-sections': t.typstStyleNumberingFirst, all: t.typstStyleNumberingAll,
   }
   const field: EditedField<Numbering> = {
      name:    'headingNumbering',
      shown:   { value: styles.headingNumbering ?? 'none', source: isNumbered(styles) ? 'set' : 'default' },
      follows: { value: 'none', source: 'default' },
      set:     write,
      reset:   () => write('none'),
   }
   return (
      <StyleField label={t.typstStyleNumbering} field={field} valueText={numbering => names[numbering]}>
         <SegmentedIconToggle
            options={(['none', 'documint-sections', 'all'] as const).map(value => ({ value, label: names[value] }))}
            value={field.shown.value}
            onChange={write}
            ariaLabel={t.typstStyleNumbering}
         />
      </StyleField>
   )
}

function BodyFields() {
   const { t } = useLang()
   const styles = useTypstStyles()
   const shown = useTypstShownStyles()
   const isFocused = useTypstDensity() === 'focused'
   const { commit } = useTypstEditingActions()
   return (
      <>
         <FontControl field={bodyField(styles, commit, 'font')} />
         <PointsControl label={t.typstStyleSize} field={bodyField(styles, commit, 'sizePt')} isSize />
         {!isFocused && <LineSpacingControl field={bodyField(styles, commit, 'lineSpacing')} />}
         <ColorControl field={bodyField(styles, commit, 'color')} styles={shown} />
         {!isFocused && (
            <>
               <PointsControl label={t.typstStyleParagraphSpacing} field={bodyField(styles, commit, 'paragraphSpacingPt')} />
               <div className="flex flex-col gap-[7px]">
                  <StyleCheckField label={t.typstCanvasAlignJustify} field={bodyField(styles, commit, 'justify')} />
                  <StyleCheckField label={t.typstStyleHyphenate} field={bodyField(styles, commit, 'hyphenate')} />
               </div>
               <NumberingField />
            </>
         )}
      </>
   )
}

// ################
// # NAMED STYLES #
// ################

/** The one switch of every caption's number: off is what a document stores. */
function CaptionNumbersField() {
   const { t } = useLang()
   const styles = useTypstStyles()
   const { commit } = useTypstEditingActions()
   const write = (isNumbered: boolean): void => {
      commit(TYPST_CAPTION_NUMBERS_UNDO_KIND, document => setCaptionNumbers(document, isNumbered ? undefined : false), { coalesce: false })
   }
   const isOff = styles.captionNumbers === false
   return (
      <div className="flex flex-col gap-1">
         <StyleCheckField
            label={t.typstStyleCaptionNumbers}
            field={{
               name:    'captionNumbers',
               shown:   { value: !isOff, source: isOff ? 'set' : 'default' },
               follows: { value: true, source: 'default' },
               set:     write,
               reset:   () => write(true),
            }}
         />
         <span className="text-[11px] leading-[15px] text-muted">{t.typstStyleCaptionNumbersHelp}</span>
      </div>
   )
}

function NamedFields({ styleId }: { styleId: NamedStyleId | CustomCardId }) {
   const { t } = useLang()
   const styles = useTypstStyles()
   const shown = useTypstShownStyles()
   const isFocused = useTypstDensity() === 'focused'
   const { commit } = useTypstEditingActions()
   const printed: readonly NamedStyleField[] = isCustomCard(styleId) ? TEXT_LOOK_FIELDS : namedStyleFields(styleId, styles.base)
   const font = namedField(styles, commit, styleId, 'font')
   const color = <ColorControl field={namedField(styles, commit, styleId, 'color')} styles={shown} />
   return (
      <>
         <FontControl field={font} />
         <PointsControl label={t.typstStyleSize} field={namedField(styles, commit, styleId, 'sizePt')} isSize />
         {isFocused ? color : (
            <>
               <WeightControl field={namedField(styles, commit, styleId, 'weight')} font={font.shown.value} />
               <StyleCheckField label={t.typstStyleItalic} field={namedField(styles, commit, styleId, 'italic')} />
               {color}
               <div className="style-pair">
                  <PointsControl label={t.typstStyleSpaceAbove} field={namedField(styles, commit, styleId, 'spaceAbovePt')} />
                  <PointsControl label={t.typstStyleSpaceBelow} field={namedField(styles, commit, styleId, 'spaceBelowPt')} />
               </div>
               {printed.includes('lineBelow') && (
                  <div className="flex flex-col gap-[7px]">
                     <StyleCheckField label={t.typstStyleLineBelow} field={namedField(styles, commit, styleId, 'lineBelow')} />
                     {printed.includes('sideBar') && <StyleCheckField label={t.typstStyleSideBar} field={namedField(styles, commit, styleId, 'sideBar')} />}
                     {printed.includes('capitals') && <StyleCheckField label={t.typstStyleCapitals} field={namedField(styles, commit, styleId, 'capitals')} />}
                  </div>
               )}
               {styleId === 'caption' && <CaptionNumbersField />}
            </>
         )}
      </>
   )
}

/** How many paragraphs print in a custom style. It alone reads the document, so the panel never renders for typing. */
function CustomUses({ styleId }: { styleId: string }) {
   const { t } = useLang()
   return countText(t.typstStyleUsedByOne, t.typstStyleUsedBy, customStyleUses(useTypstDocument(), styleId))
}

// #############
// # COMPONENT #
// #############

export function StyleEditor({ styleId }: { styleId: StyleCardId }) {
   const { t } = useLang()
   const styles = useTypstStyles()
   const density = useTypstDensity()
   const colors = resolveColors(TYPST_DOCUMENT_LOOK.docTheme)
   const rule = density !== 'pro' ? null : isCustomCard(styleId) ? paragraphStyleSource(styles, customStyleIdOf(styleId), colors) : styleRuleSource(styles, styleId, colors)
   return (
      <>
         <span className="text-[11px] leading-[15px] text-muted">{isCustomCard(styleId) ? <CustomUses styleId={customStyleIdOf(styleId)} /> : usesText(t, styleId, styles)}</span>
         {styleId === 'body' ? <BodyFields /> : <NamedFields styleId={styleId} />}
         {rule !== null && (
            <div className="flex flex-col gap-1">
               <span className="text-[11.5px] leading-[18px] font-medium text-muted">{t.typstStyleRule}</span>
               <pre data-style-rule="" className="style-rule">{rule === '' ? t.typstStyleNoRule : rule}</pre>
            </div>
         )}
      </>
   )
}
