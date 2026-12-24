/*
 * The Press edits of the active Typst document, each bound to the one commit path with its undo shape: fields
 * (add with their sample values, set properties, change shape, rename, move, delete), samples (new, duplicate, import,
 * rename, delete, a value or the whole text), the sample images (import, rename, remove), and the active sample,
 * which is a view choice outside the history. Reading a file is the only asynchronous step; the document changes in
 * one commit after it.
 */

// -- Context Imports --
import { useLang } from '../contexts/LangContext'
import { useToast } from '../contexts/ToastContext'
import { useTypstEditing } from '../contexts/TypstEditingContext'

// -- Lib Imports --
import { openTextFile, saveTextFile } from '../lib/platform/fileTransfer'
import { fillShown, reportError } from '../lib/errors'
import { slugify } from '../lib/text'
import { todayIso } from '../lib/today'
import { addInferredFields, removeField } from '../lib/typst/model/pressFieldOperations'
import { reparentField } from '../lib/typst/model/pressFieldMoves'
import { addSeededField, renameSeededField, uniqueFieldKey, updateSeededField } from '../lib/typst/model/pressFieldSeeding'
import { withDocumentLanguage } from '../lib/typst/model/documentLanguage'
import { readJsonObject } from '../lib/typst/model/jsonText'
import { siblingsAt } from '../lib/typst/model/pressFields'
import { pressOf } from '../lib/typst/model/pressLayer'
import { importSample, seededSampleJson, uniqueSampleName } from '../lib/typst/model/pressSampleImport'
import { treeStepMessage } from '../lib/typst/press/fieldMoveText'
import { addSample, removeSample, renameSample, replaceSampleJson, setActiveSample, setSampleValue } from '../lib/typst/model/pressSampleOperations'
import { addSampleImages } from '../lib/typst/model/sampleImageImport'
import { removeSampleImage, renameSampleImage } from '../lib/typst/model/sampleImages'
import { prepareSampleImage } from '../lib/typst/sampleImageFiles'
import { TYPST_STRUCTURE_UNDO_KIND, typstPressFieldUndoKind, typstPressSampleUndoKind } from '../lib/typst/model/undoKinds'

// -- Type Imports --
import type { FieldPropertiesPatch } from '../lib/typst/model/pressFieldOperations'
import type { JsonStep } from '../lib/typst/model/jsonText'
import type { SampleImageImportOptions } from '../lib/typst/model/sampleImageImport'
import type { SampleImageImport } from '../lib/typst/model/sampleImages'
import type { DataField, DataPath, OperationResult, SampleId, TypstDocument } from '../lib/typst/model/types'

const JSON_FILTERS = [{ name: 'JSON', extensions: ['json'] }]

/** What an image import did: the path each imported file landed at, how many large photos were scaled down. */
export interface SampleImagesImported {
   paths:  string[]
   scaled: number
}

export interface PressActions {
   /** Adds a string field under `parentPath` (the root for null) and returns its key. */
   addField:          (parentPath: DataPath | null) => string
   updateField:       (path: DataPath, patch: FieldPropertiesPatch, property: string) => void
   /** A change of shape with its cascade (retypeConsequences), in one structural step. */
   retypeField:       (path: DataPath, patch: FieldPropertiesPatch) => void
   /** Declares an array's items the same as the enclosing array's, or its own type again, in one structural step; the
    *  toast names the tables that stopped nesting, never the flag the choice itself cleared. */
   setFieldSame:      (path: DataPath, same: boolean) => void
   renameField:       (path: DataPath, key: string) => void
   /** Moves a field to `index` among the children of `parentPath` (null: the root), as planFieldMove counts it. */
   moveField:         (path: DataPath, parentPath: DataPath | null, index: number) => void
   deleteField:       (path: DataPath) => void
   /** Makes a sample the one the page shows; not an undo step. */
   showSample:        (sampleId: SampleId) => void
   /** Adds a sample shaped by the fields and returns its id. */
   newSample:         () => SampleId
   duplicateSample:   (sampleId: SampleId) => SampleId | null
   renameSample:      (sampleId: SampleId, name: string) => void
   deleteSample:      (sampleId: SampleId) => void
   /** `gesture` tells apart the picks that make their own undo step (a color picker's committed picks): writes with
    *  the same gesture coalesce, as a drag does. */
   setSampleValue:    (sampleId: SampleId, steps: readonly JsonStep[], valueText: string, gesture?: string) => void
   replaceSampleJson: (sampleId: SampleId, json: string) => void
   /** Declares the keys a sample holds that no field declares. */
   addSampleKeysAsFields: (sampleId: SampleId) => void
   /** Reads a JSON file into a new sample (and its fields, on a document with none); returns its id, or null
    *  when the pick is cancelled or the file could not be read (reported), or 'refused' when the file is not a
    *  JSON object. */
   importSampleFile:  (withFields: boolean) => Promise<SampleId | 'refused' | null>
   exportSampleFile:  (sampleId: SampleId) => Promise<void>
   /** Reads image files into the sample images in one step (a file that does not load is reported and left out) and
    *  returns where they landed. */
   importSampleImages: (files: readonly File[], options?: SampleImageImportOptions) => Promise<SampleImagesImported>
   renameSampleImage: (from: string, to: string) => void
   removeSampleImage: (path: string) => void
}

export function usePressActions(): PressActions {
   const { t, lang } = useLang()
   const editing = useTypstEditing()
   // Read when a toast is due, not before: a surface may run the actions without a toast host.
   const toast = useToast()
   const { document } = editing
   const structural = { coalesce: false }

   function commitStructure(operation: Parameters<typeof editing.commit>[1]): void {
      editing.commit(TYPST_STRUCTURE_UNDO_KIND, operation, structural)
   }

   /** One structural step that says what it did to the trees (the tables that stopped nesting, the "Same as"
    *  settings it cleared), counted, when it did any. */
   function commitStructureSaying(operation: (current: TypstDocument) => OperationResult, ownClears = 0): void {
      const planned = operation(document)
      const message = treeStepMessage({ ...planned, clearedRecursive: Math.max(0, (planned.clearedRecursive ?? 0) - ownClears) }, t)
      commitStructure(operation)
      if (message !== null) toast.showToast(message, { type: 'success' })
   }

   function addFieldAction(parentPath: DataPath | null): string {
      const siblings = siblingsAt(pressOf(document).fields, parentPath) ?? []
      const key = uniqueFieldKey(siblings, 'field')
      const field: DataField = { key, type: 'string' }
      const sampleId = crypto.randomUUID()
      const today = todayIso()
      commitStructure(current => addSeededField(current, parentPath, siblings.length, field, {
         today, firstSample: { id: sampleId, name: t.typstDataDefaultSample }, language: lang,
      }))
      return key
   }

   function newSample(): SampleId {
      const id = crypto.randomUUID()
      const name = uniqueSampleName(document, t.typstDataDefaultSample)
      const json = seededSampleJson(pressOf(document).fields, todayIso())
      commitStructure(current => addSample(current, { id, name, json }))
      return id
   }

   function duplicateSample(sampleId: SampleId): SampleId | null {
      const source = pressOf(document).samples.find(sample => sample.id === sampleId)
      if (source === undefined) return null
      const id = crypto.randomUUID()
      const name = uniqueSampleName(document, t.typstDataSampleCopyName.replace('{name}', () => source.name))
      const index = pressOf(document).samples.indexOf(source) + 1
      commitStructure(current => addSample(current, { id, name, json: source.json }, index))
      return id
   }

   async function importSampleFile(withFields: boolean): Promise<SampleId | 'refused' | null> {
      let picked
      try {
         picked = await openTextFile({ filters: JSON_FILTERS })
      } catch (error) {
         reportError('typst.sample.import', error, { documentKind: 'typst', fileExtension: '.json' }, { shown: t.sampleImportFailed })
         return null
      }
      if (picked === null) return null
      const id = crypto.randomUUID()
      const stem = picked.name.replace(/\.json$/i, '')
      const name = uniqueSampleName(document, stem === '' ? t.typstDataDefaultSample : stem)
      if (readJsonObject(picked.text) === null) return 'refused'
      editing.commit(TYPST_STRUCTURE_UNDO_KIND, current => importSample(current, { id, name, json: picked.text }, withFields, lang), structural)
      return id
   }

   async function exportSampleFile(sampleId: SampleId): Promise<void> {
      const sample = pressOf(document).samples.find(candidate => candidate.id === sampleId)
      if (sample === undefined) return
      const { name, json } = sample
      const suggestedName = `${slugify(name) || 'sample'}.json`
      const write = async (): Promise<void> => {
         try {
            await saveTextFile({ suggestedName, contents: json, filters: JSON_FILTERS })
         } catch (error) {
            reportError('typst.sample.export', error, { documentKind: 'typst', fileExtension: '.json' }, {
               shown: fillShown(t.sampleExportFailed, { name }),
               retry: () => { void write() },
            })
         }
      }
      await write()
   }

   async function importSampleImages(files: readonly File[], options?: SampleImageImportOptions): Promise<SampleImagesImported> {
      const prepared: SampleImageImport[] = []
      for (const file of files) {
         const image = await prepareSampleImage(file, t.imagePickFailed)
         if (image !== null) prepared.push(image)
      }
      if (prepared.length === 0) return { paths: [], scaled: 0 }
      const landed = addSampleImages(document, prepared, options)
      commitStructure(current => addSampleImages(current, prepared, options))
      return { paths: landed.paths, scaled: prepared.filter(image => image.originalWidthPx !== undefined).length }
   }

   return {
      addField:        addFieldAction,
      updateField:     (path, patch, property) => editing.commit(typstPressFieldUndoKind(path, property), current => updateSeededField(current, path, patch, todayIso())),
      retypeField:     (path, patch) => commitStructureSaying(current => updateSeededField(current, path, patch, todayIso())),
      renameField:     (path, key) => commitStructure(current => renameSeededField(current, path, key, todayIso())),
      setFieldSame:    (path, same) => commitStructureSaying(current => updateSeededField(current, path, same ? { recursive: true } : { recursive: undefined }, todayIso()), same ? 0 : 1),
      moveField:       (path, parentPath, index) => commitStructureSaying(current => reparentField(current, path, parentPath, index)),
      deleteField:     path => commitStructureSaying(current => removeField(current, path)),
      showSample:      sampleId => editing.applyView(current => setActiveSample(current, sampleId)),
      newSample,
      duplicateSample,
      renameSample:    (sampleId, name) => commitStructure(current => renameSample(current, sampleId, name)),
      deleteSample:    sampleId => commitStructure(current => removeSample(current, sampleId)),
      setSampleValue:  (sampleId, steps, valueText, gesture) => editing.commit(gesture === undefined ? typstPressSampleUndoKind(sampleId) : `${typstPressSampleUndoKind(sampleId)}:${gesture}`, current => setSampleValue(current, sampleId, steps, valueText)),
      replaceSampleJson: (sampleId, json) => editing.commit(typstPressSampleUndoKind(sampleId), current => replaceSampleJson(current, sampleId, json)),
      addSampleKeysAsFields: sampleId => commitStructure(current => {
         const result = addInferredFields(current, [sampleId])
         return { ...result, document: withDocumentLanguage(result.document, lang) }
      }),
      importSampleFile,
      exportSampleFile,
      importSampleImages,
      renameSampleImage: (from, to) => commitStructure(current => renameSampleImage(current, from, to)),
      removeSampleImage: path => commitStructure(current => removeSampleImage(current, path)),
   }
}

