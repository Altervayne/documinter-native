/*
 * The Layout section of a Repeat: the space above and below the whole group, in em as on a block, the flow's own
 * spacing while empty. It prints only with a copy.
 */

// -- Context Imports --
import { useLang } from '../../contexts/LangContext'
import { useTypstEditing } from '../../contexts/TypstEditingContext'

// -- Lib Imports --
import { setRepeatSpace } from '../../lib/typst/model/repeatOperations'
import { typstPropertyUndoKind } from '../../lib/typst/model/undoKinds'

// -- Component Imports --
import { NumberField } from '../../atoms/NumberField'
import { TypstInspectorField } from '../../molecules/TypstInspectorField'

// -- Type Imports --
import type { RepeatNode } from '../../lib/typst/model/types'

type Side = 'spaceAbove' | 'spaceBelow'

export function RepeatLayoutFields({ repeat }: { repeat: RepeatNode }) {
   const { t } = useLang()
   const editing = useTypstEditing()
   const repeatId = repeat.id
   const auto = t.typstCanvasImageHeightAuto
   const setSpace = (side: Side, em: number | null): void => {
      editing.commit(typstPropertyUndoKind(repeatId, side), document => setRepeatSpace(document, repeatId, side, em))
   }
   const spaceField = (label: string, side: Side) => (
      <TypstInspectorField label={label} reset={repeat[side] === undefined ? null : { to: auto, onReset: () => setSpace(side, null) }}>
         <NumberField
            value={repeat[side] ?? null}
            min={0}
            step={0.25}
            allowEmpty
            liveCommit
            placeholder={auto}
            ariaLabel={label}
            invalidHint={t.fieldNotANumber}
            onCommit={next => setSpace(side, next)}
            className="w-full"
         />
      </TypstInspectorField>
   )
   return (
      <div className="flex gap-2">
         {spaceField(t.typstCanvasSpaceAbove, 'spaceAbove')}
         {spaceField(t.typstCanvasSpaceBelow, 'spaceBelow')}
      </div>
   )
}
