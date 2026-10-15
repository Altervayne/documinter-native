/*
 * The Columns section of a Repeat: how many copies sit side by side on a line (1 to 4, one under the other by
 * default), and the gap between the copies both ways (the flow's block spacing by default). Copies per line is one
 * undo step a click; the gap coalesces while it is typed.
 */

// -- Context / Hook Imports --
import { useLang } from '../../contexts/LangContext'
import { useTypstEditing } from '../../contexts/TypstEditingContext'
import { useTypstRepeatCommands } from '../../hooks/useTypstRepeatCommands'

// -- Lib Imports --
import { enteredLength } from '../../lib/lengthUnits'
import { setCopiesGap } from '../../lib/typst/model/repeatOperations'
import { typstPropertyUndoKind } from '../../lib/typst/model/undoKinds'
import { storedLengthOf } from '../../lib/typst/panelLengths'
import { CUSTOM_PAPER_MAX_MM } from '../../lib/typst/paperCatalog'

// -- Component Imports --
import { LengthField } from '../../atoms/LengthField'
import { SegmentedIconToggle } from '../../atoms/SegmentedIconToggle'
import { TypstInspectorField } from '../../molecules/TypstInspectorField'

// -- Type Imports --
import type { Length, RepeatNode } from '../../lib/typst/model/types'

// #############
// # CONSTANTS #
// #############

const COPIES_PER_LINE = ['1', '2', '3', '4']

const GAP_RANGE = { minMm: 0, maxMm: CUSTOM_PAPER_MAX_MM }

// #############
// # COMPONENT #
// #############

export function RepeatColumnsFields({ repeat }: { repeat: RepeatNode }) {
   const { t } = useLang()
   const editing = useTypstEditing()
   const commands = useTypstRepeatCommands()
   const repeatId = repeat.id
   const perLine = String(repeat.columns ?? 1)
   const auto = t.typstCanvasImageHeightAuto
   const setGap = (gap: Length | null): void => {
      editing.commit(typstPropertyUndoKind(repeatId, 'gap'), document => setCopiesGap(document, repeatId, gap))
   }
   return (
      <>
         <TypstInspectorField
            label={t.typstCopiesPerLine}
            help={t.typstCopiesPerLineHint}
            reset={repeat.columns === undefined ? null : { to: '1', onReset: () => commands.setCopiesPerLine(repeatId, 1) }}
         >
            <SegmentedIconToggle
               options={COPIES_PER_LINE.map(count => ({ value: count, label: count }))}
               value={perLine}
               onChange={value => commands.setCopiesPerLine(repeatId, Number(value))}
               ariaLabel={t.typstCopiesPerLine}
            />
         </TypstInspectorField>
         <TypstInspectorField label={t.typstCopiesGap} reset={repeat.gap === undefined ? null : { to: auto, onReset: () => setGap(null) }}>
            <LengthField
               value={storedLengthOf(repeat.gap)}
               range={GAP_RANGE}
               allowEmpty
               placeholder={auto}
               ariaLabel={t.typstCopiesGap}
               onCommit={next => setGap(next === null ? null : enteredLength(next))}
               className="w-full"
            />
         </TypstInspectorField>
      </>
   )
}
