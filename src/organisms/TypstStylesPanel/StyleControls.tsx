/* The controls of a style's fields: the face, a number of points, the weight, the line spacing and the color. */

// -- Context Imports --
import { useLang } from '../../contexts/LangContext'

// -- Lib Imports --
import { MIN_LINE_SPACING } from '../../lib/typst/model/styleFields'
import { documentAccent, STYLE_SWATCHES, styleColorHex } from '../../lib/typst/styles/accent'
import { FONT_FACES, WEIGHT_VALUES, type StyleFont, type StyleWeight } from '../../lib/typst/styles/fontFaces'
import { cssFamily, followedPoints, fontName, spacingText, weightName } from './styleLabels'

// -- Component Imports --
import { AccentChoice } from '../../molecules/AccentChoice'
import { NumberField } from '../../atoms/NumberField'
import { SegmentedIconToggle } from '../../atoms/SegmentedIconToggle'
import { ColorSwatchField } from '../../molecules/ColorSwatchField'
import { InsideSource, StyleField } from './StyleField'

// -- Type Imports --
import type { TypstStyles } from '../../lib/typst/model/types'
import type { FieldBinding } from '../../molecules/TypstInspectorField'
import type { EditedField } from './styleEdits'

// #############
// # CONSTANTS #
// #############

const STYLE_FONTS: readonly StyleFont[] = ['serif', 'sans', 'mono']
const LINE_SPACINGS = [1, 1.15, 1.5]

const MIN_SIZE_PT = 1
const MAX_POINTS = 500

// ########
// # TEXT #
// ########

export function FontControl({ field }: { field: EditedField<StyleFont> }) {
   const { t } = useLang()
   return (
      <StyleField label={t.typstStyleFont} field={field} valueText={font => fontName(t, font)}>
         <SegmentedIconToggle
            options={STYLE_FONTS.map(font => ({ value: font, label: fontName(t, font), labelStyle: { fontFamily: cssFamily(font) } }))}
            value={field.shown.value}
            onChange={field.set}
            ariaLabel={t.typstStyleFont}
         />
      </StyleField>
   )
}

/** The weights the face really has, each drawn in its own. */
export function WeightControl({ field, font }: { field: EditedField<StyleWeight>; font: StyleFont }) {
   const { t } = useLang()
   return (
      <StyleField label={t.typstStyleWeight} field={field} valueText={weight => weightName(t, weight)}>
         <SegmentedIconToggle
            options={FONT_FACES[font].weights.map(weight => ({ value: weight, label: weightName(t, weight), labelStyle: { fontWeight: WEIGHT_VALUES[weight] } }))}
            value={field.shown.value}
            onChange={field.set}
            ariaLabel={t.typstStyleWeight}
         />
      </StyleField>
   )
}

// ###########
// # NUMBERS #
// ###########

export function PointsControl({ label, field, isSize, range }: {
   label:   string
   field:   EditedField<number>
   isSize?: boolean
   /** Bounds and arrow step of a number that is neither a size nor a space. */
   range?:  { min: number; max: number; step: number }
}) {
   const { t } = useLang()
   return (
      <StyleField label={label} field={field} valueText={points => `${followedPoints(points)} pt`} namesSource>
         <span className="flex min-w-0 items-center gap-[5px]">
            <span className="style-number">
               <InsideSource field={field.shown} followedName={field.followedName} />
               <NumberField
                  unstyled
                  value={field.shown.source === 'set' ? field.shown.value : followedPoints(field.shown.value)}
                  onCommit={points => { if (points !== null) field.set(points) }}
                  min={range?.min ?? (isSize ? MIN_SIZE_PT : 0)}
                  max={range?.max ?? MAX_POINTS}
                  step={range?.step ?? (isSize ? 0.5 : 1)}
                  revertsInvalid
                  invalidHint={t.fieldNotANumber}
                  ariaLabel={`${label} (pt)`}
               />
            </span>
            <span className="shrink-0 text-[11.5px] leading-4 text-muted">pt</span>
         </span>
      </StyleField>
   )
}

export function LineSpacingControl({ field }: { field: EditedField<number> }) {
   const { t } = useLang()
   const spacing = field.shown.value
   return (
      <StyleField label={t.typstStyleLineSpacing} field={field} valueText={spacingText}>
         <div className="style-spacing flex items-center gap-2">
            <SegmentedIconToggle
               options={LINE_SPACINGS.map(multiple => ({ value: String(multiple), label: spacingText(multiple) }))}
               value={String(spacing)}
               onChange={multiple => field.set(Number(multiple))}
               ariaLabel={t.typstStyleLineSpacing}
            />
            <span className="style-number">
               <NumberField
                  unstyled
                  value={spacing}
                  rawText={spacingText(spacing)}
                  onCommit={multiple => { if (multiple !== null) field.set(multiple) }}
                  min={MIN_LINE_SPACING}
                  step={0.05}
                  revertsInvalid
                  invalidHint={t.fieldNotANumber}
                  ariaLabel={t.typstStyleLineSpacing}
               />
            </span>
         </div>
      </StyleField>
   )
}

// #########
// # COLOR #
// #########

/** A swatch with its color written out. With `accent`, the color can also be the word for it, picked by its chip;
 *  `styles` are the ones the page shows (accent.ts shownStyles). */
export function ColorControl({ field, styles, isAccentItself, label, setTag, resetLabel, binding }: {
   field:           EditedField<string>
   styles:          TypstStyles
   isAccentItself?: boolean
   label?:          string
   setTag?:         string
   /** Offers the way back to the followed color inside the picker too, under this name, while a color is set. */
   resetLabel?:     string
   binding?:        FieldBinding
}) {
   const { t } = useLang()
   const accent = documentAccent(styles)
   const color = field.shown.value
   const isAccent = color === 'accent'
   const colorText = (value: string): string => (value === 'accent' ? t.accent : value)
   const name = label ?? t.typstStyleColor
   const canReset = resetLabel !== undefined && field.shown.source === 'set'
   return (
      <StyleField label={name} field={field} valueText={colorText} setTag={setTag} binding={binding} keepsFallback={isAccentItself}>
         <div className="flex items-center gap-2">
            <ColorSwatchField
               value={styleColorHex(styles, color)}
               title={isAccentItself ? t.accent : name}
               ariaLabel={name}
               onReset={canReset ? field.reset : undefined}
               resetLabel={canReset ? resetLabel : undefined}
               onChange={field.set}
               commitsOnRelease
               following={field.shown.source !== 'set'}
               swatches={STYLE_SWATCHES}
               swatchesLabel={t.typstStyleSwatches}
               lead={isAccentItself ? undefined : close => (
                  <AccentChoice accent={accent} isOn={isAccent} onPick={() => { close(); field.set('accent') }} />
               )}
            />
            <span data-style-color="" className="style-color-text min-w-0 flex-1 truncate font-mono text-xs">{colorText(color)}</span>
            {!isAccentItself && (
               <button type="button" data-style-accent-chip="" aria-pressed={isAccent} className="style-accent-chip" onClick={() => field.set('accent')}>
                  <span className="style-accent-square h-3 w-3 rounded-[3px]" style={{ background: accent }} />
                  {t.accent}
               </button>
            )}
         </div>
      </StyleField>
   )
}
