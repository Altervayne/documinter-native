/*
 * The cells of the Cases view as they are edited: which one holds an input, the writes of its values into the draft,
 * and the images an Image value imports. All that is written from one opening of a cell is one step of undo.
 */

// -- React Imports --
import { useRef, useState } from 'react'
import type { ChangeEvent } from 'react'

// -- Context Imports --
import { useLang } from '../../../contexts/LangContext'
import { useToast } from '../../../contexts/ToastContext'

// -- Utils Imports --
import { addSampleImages } from '../../../lib/typst/model/sampleImageImport'
import { addSample } from '../../../lib/typst/model/pressSampleOperations'
import { pressOf } from '../../../lib/typst/model/pressLayer'
import { sampleColorsOf } from '../../../lib/typst/press/sampleColors'
import { sampleImagesImportedText } from '../../../lib/typst/press/sampleImageToast'
import { cellKey } from '../../SampleDataWindow/cellTools'
import { prepareSampleImage } from '../../../lib/typst/sampleImageFiles'
import { writeCase } from '../../../lib/typst/schemas/caseTable'
import { withDocument } from '../../../lib/typst/schemas/schemaDraft'
import { stepsKey } from '../../../lib/typst/press/sampleValues'

// -- Hook Imports --
import { isImportableImage } from '../../../hooks/useSampleImageImport'

// -- Type Imports --
import type { OpenSchema, SchemaSession } from '../../../lib/schemaSession'
import type { JsonStep } from '../../../lib/typst/model/jsonText'
import type { SampleImageImportOptions } from '../../../lib/typst/model/sampleImageImport'
import type { SampleImageImport } from '../../../lib/typst/model/sampleImages'
import type { DataSample, PressLayer } from '../../../lib/typst/model/types'
import type { CellTools } from '../../SampleDataWindow/cellTools'

interface EditedCell {
   key:      string
   step:     string
   /** An undo closes the input (OpenSchema.replaced). */
   replaced: number
   picker:   string | null
}

export function useCaseCells(session: SchemaSession, open: OpenSchema, press: PressLayer) {
   const { t } = useLang()
   const { showToast } = useToast()
   const [state, setState] = useState<EditedCell | null>(null)
   const [restingKey, setRestingKey] = useState<string | null>(null)
   const edited = state !== null && state.replaced === open.replaced ? state : null
   const inputRef = useRef<HTMLInputElement>(null)
   const importRef = useRef<{ sample: DataSample; options?: SampleImageImportOptions } | null>(null)

   function write(sample: DataSample, steps: readonly JsonStep[], valueText: string, step: string): void {
      session.edit(draft => withDocument(draft, writeCase(draft.document, sample, steps.map(String), valueText)), step)
   }

   /** `isImage` opens the picker along with the cell. */
   function openCell(key: string, steps: readonly JsonStep[], isImage: boolean): void {
      setRestingKey(null)
      setState({ key, step: `case:${crypto.randomUUID()}`, replaced: open.replaced, picker: isImage ? cellKey('image', stepsKey(steps)) : null })
   }

   function closeCell(key: string, focusBack: boolean): void {
      setState(current => (current?.key === key ? null : current))
      if (focusBack) setRestingKey(key)
   }

   async function importImages(files: File[]): Promise<void> {
      const target = importRef.current
      const id = open.record.id
      const images: SampleImageImport[] = []
      for (const file of files.filter(isImportableImage)) {
         const image = await prepareSampleImage(file, t.imagePickFailed)
         if (image !== null) images.push(image)
      }
      // Another schema may be open by the time the files are read.
      if (target === null || images.length === 0 || session.getOpen()?.record.id !== id) return
      const outcome = session.edit(draft => {
         const held = pressOf(draft.document).samples.some(({ id }) => id === target.sample.id)
         const document = held ? draft.document : addSample(draft.document, target.sample).document
         return withDocument(draft, addSampleImages(document, images, target.options).document)
      })
      const scaled = images.filter(image => image.originalWidthPx !== undefined).length
      if (outcome === 'changed') showToast(sampleImagesImportedText(images.length, scaled, t), { type: 'success' })
   }

   /** What the input of the edited cell shares with the sample data form. */
   function toolsOf(sample: DataSample): CellTools {
      return {
         sampleId:   sample.id,
         swatches:   sampleColorsOf(press, sample.json),
         images:     (press.images ?? []).flatMap(image => {
            const src = open.draft.document.assets[image.asset]?.src
            return src === undefined ? [] : [{ path: image.path, src }]
         }),
         openCell:   edited?.picker ?? null,
         // A picker that closes takes its cell with it.
         onOpenCell: picker => setState(current => (current === null || picker === null ? null : { ...current, picker })),
         onImport:   options => {
            importRef.current = { sample, options }
            inputRef.current?.click()
         },
      }
   }

   return {
      edited, restingKey, write, openCell, closeCell, toolsOf,
      /** The props of the hidden file input the view renders. */
      fileInputProps: {
         ref:      inputRef,
         onChange: (event: ChangeEvent<HTMLInputElement>) => {
            const files = Array.from(event.target.files ?? [])
            event.target.value = ''
            void importImages(files)
         },
      },
   }
}
