/*
 * The Press edits of the active Typst document, each bound to the one commit path with its undo shape: fields
 * (add with their sample values, set properties, change shape, rename, move, delete), samples (new, duplicate, import,
 * rename, delete, a value or the whole text), and the active sample, which is a view choice outside the
 * history. Reading a file is the only asynchronous step; the document changes in one commit after it.
 */

// -- Context Imports --
import { useLang } from '../contexts/LangContext'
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
import { addSample, removeSample, renameSample, replaceSampleJson, setActiveSample, setSampleValue } from '../lib/typst/model/pressSampleOperations'
import { TYPST_STRUCTURE_UNDO_KIND, typstPressFieldUndoKind, typstPressSampleUndoKind } from '../lib/typst/model/undoKinds'

// -- Type Imports --
import type { FieldPropertiesPatch } from '../lib/typst/model/pressFieldOperations'
import type { JsonStep } from '../lib/typst/model/jsonText'
import type { DataField, DataPath, SampleId } from '../lib/typst/model/types'

const JSON_FILTERS = [{ name: 'JSON', extensions: ['json'] }]

export interface PressActions {
   /** Adds a string field under `parentPath` (the root for null) and returns its key. */
   addField:          (parentPath: DataPath | null) => string
   updateField:       (path: DataPath, patch: FieldPropertiesPatch, property: string) => void
   /** A change of shape with its cascade (retypeConsequences), in one structural step. */
   retypeField:       (path: DataPath, patch: FieldPropertiesPatch) => void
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
   setSampleValue:    (sampleId: SampleId, steps: readonly JsonStep[], valueText: string) => void
   replaceSampleJson: (sampleId: SampleId, json: string) => void
   /** Declares the keys a sample holds that no field declares. */
   addSampleKeysAsFields: (sampleId: SampleId) => void
   /** Reads a JSON file into a new sample (and its fields, on a document with none); returns its id, or null
    *  when the pick is cancelled or the file could not be read (reported), or 'refused' when the file is not a
    *  JSON object. */
   importSampleFile:  (withFields: boolean) => Promise<SampleId | 'refused' | null>
   exportSampleFile:  (sampleId: SampleId) => Promise<void>
}

export function usePressActions(): PressActions {
   const { t, lang } = useLang()
   const editing = useTypstEditing()
   const { document } = editing
   const structural = { coalesce: false }

   function commitStructure(operation: Parameters<typeof editing.commit>[1]): void {
      editing.commit(TYPST_STRUCTURE_UNDO_KIND, operation, structural)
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
      const write = async (): Promise<void> => {
         try {
            await saveTextFile({ suggestedName: `${slugify(name) || 'sample'}.json`, contents: json, filters: JSON_FILTERS })
         } catch (error) {
            reportError('typst.sample.export', error, { documentKind: 'typst', fileExtension: '.json' }, {
               shown: fillShown(t.sampleExportFailed, { name }),
               retry: () => { void write() },
            })
         }
      }
      await write()
   }

   return {
      addField:        addFieldAction,
      updateField:     (path, patch, property) => editing.commit(typstPressFieldUndoKind(path, property), current => updateSeededField(current, path, patch, todayIso())),
      retypeField:     (path, patch) => commitStructure(current => updateSeededField(current, path, patch, todayIso())),
      renameField:     (path, key) => commitStructure(current => renameSeededField(current, path, key, todayIso())),
      moveField:       (path, parentPath, index) => commitStructure(current => reparentField(current, path, parentPath, index)),
      deleteField:     path => commitStructure(current => removeField(current, path)),
      showSample:      sampleId => editing.applyView(current => setActiveSample(current, sampleId)),
      newSample,
      duplicateSample,
      renameSample:    (sampleId, name) => commitStructure(current => renameSample(current, sampleId, name)),
      deleteSample:    sampleId => commitStructure(current => removeSample(current, sampleId)),
      setSampleValue:  (sampleId, steps, valueText) => editing.commit(typstPressSampleUndoKind(sampleId), current => setSampleValue(current, sampleId, steps, valueText)),
      replaceSampleJson: (sampleId, json) => editing.commit(typstPressSampleUndoKind(sampleId), current => replaceSampleJson(current, sampleId, json)),
      addSampleKeysAsFields: sampleId => commitStructure(current => {
         const result = addInferredFields(current, [sampleId])
         return { ...result, document: withDocumentLanguage(result.document, lang) }
      }),
      importSampleFile,
      exportSampleFile,
   }
}

