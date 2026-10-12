/*
 * The Paper field of a page template's settings: the compact trigger opening the paper cards, and while the paper
 * is custom its Width and Height under it. Each change is one undo step; picking Custom focuses Width, already
 * filled from the page as it printed.
 */

// -- React Imports --
import { useEffect, useId, useRef } from 'react'

// -- Context Imports --
import { useLang } from '../contexts/LangContext'
import { useTypstEditing } from '../contexts/TypstEditingContext'

// -- Lib Imports --
import { typstMasterUndoKind } from '../lib/typst/model/undoKinds'
import { masterShape, setMasterCustomSide, setMasterPaper } from '../lib/typst/model/templateOperations'
import { enteredMillimetres, storedMillimetres } from '../lib/lengthUnits'
import { CUSTOM_PAPER_RANGE, isCustomPaper } from '../lib/typst/paperCatalog'

// -- Component Imports --
import { LengthField } from '../atoms/LengthField'
import { PaperPicker } from '../molecules/PaperCards/PaperPicker'
import { TypstInspectorField } from '../molecules/TypstInspectorField'

// -- Type Imports --
import type { NodeId, PageMaster } from '../lib/typst/model/types'
import type { PaperChoiceId, PaperDimensions } from '../lib/typst/paperCatalog'

export function TypstTemplatePaperField({ master }: { master: PageMaster }) {
   const { t } = useLang()
   const editing = useTypstEditing()
   const focusWidthRef = useRef(false)
   const widthId = useId()
   const masterId: NodeId = master.id
   const isCustom = isCustomPaper(master.paper)

   const focusWidth = (): void => {
      const input = document.getElementById(widthId)
      if (input instanceof HTMLInputElement) {
         input.focus()
         input.select()
      }
   }

   useEffect(() => {
      if (!isCustom || !focusWidthRef.current) return
      focusWidthRef.current = false
      focusWidth()
   })

   const pick = (id: PaperChoiceId): void => {
      if (id === 'custom' && isCustom) {
         focusWidth()
         return
      }
      if (id === 'custom') focusWidthRef.current = true
      editing.commit(typstMasterUndoKind(masterId, 'paper'), document => setMasterPaper(document, masterId, id), { coalesce: false })
   }

   const sideField = (side: keyof PaperDimensions, label: string, id?: string) => isCustomPaper(master.paper) && (
      <TypstInspectorField label={label}>
         <LengthField
            id={id}
            value={storedMillimetres(master.paper[side])}
            range={CUSTOM_PAPER_RANGE}
            ariaLabel={`${t.typstTemplatePaper}: ${label}`}
            onCommit={value => {
               if (value === null) return
               const millimetres = enteredMillimetres(value)
               editing.commit(typstMasterUndoKind(masterId, 'paper'), document => setMasterCustomSide(document, masterId, side, millimetres), { coalesce: false })
            }}
            className="w-full"
         />
      </TypstInspectorField>
   )

   return (
      <TypstInspectorField label={t.typstTemplatePaper}>
         <PaperPicker page={masterShape(master)} onPick={pick} ariaLabel={t.typstTemplatePaper} />
         {isCustom && (
            <div className="mt-1 flex gap-2">
               {sideField('width', t.typstPaperWidth, widthId)}
               {sideField('height', t.typstPaperHeight)}
            </div>
         )}
      </TypstInspectorField>
   )
}
