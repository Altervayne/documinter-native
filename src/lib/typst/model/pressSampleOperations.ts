/*
 * Pure operations on the Press samples. A sample is the developer's JSON text kept verbatim: an edit to one
 * value rewrites only that value's bytes. Every text stored must read as a JSON object.
 *
 * Which sample is active, and how the window lays out its tables, are saved with the document but are view
 * choices, not edits: neither is an undo step. setActiveSample and setSampleTableLayout are applied outside the
 * history, and keepPressView carries the current choices onto a document an undo or redo restores, so stepping
 * through history never switches the sample or resets a table.
 */

// -- Utils Imports --
import { readJsonObject, readJsonText, setJsonValue } from './jsonText'
import { fieldAt } from './dataPath'
import { pressOf, unchanged, withPress } from './pressLayer'
import { tidiedLayout, withTables } from './sampleTables'

// -- Type Imports --
import type { JsonStep } from './jsonText'
import type { DataPath, DataSample, OperationResult, PressLayer, SampleId, SampleTableLayout, TypstDocument } from './types'

function sampleIndex(press: PressLayer, id: SampleId): number {
   return press.samples.findIndex(sample => sample.id === id)
}

function replaceSample(document: TypstDocument, index: number, sample: DataSample): OperationResult {
   const press = pressOf(document)
   const samples = press.samples.slice()
   samples[index] = sample
   return { document: withPress(document, { ...press, samples }), touched: [] }
}

/** Adds a sample at `index` (default: last). The first sample of a document with none active becomes the
 *  active one. Refused for a taken or empty id and for text that is not a JSON object. Undo: structural. */
export function addSample(document: TypstDocument, sample: DataSample, index?: number): OperationResult {
   const press = pressOf(document)
   const at = index ?? press.samples.length
   if (sample.id.trim() === '' || sampleIndex(press, sample.id) !== -1 || readJsonObject(sample.json) === null) return unchanged(document)
   if (!Number.isInteger(at) || at < 0 || at > press.samples.length) return unchanged(document)
   const next: PressLayer = { ...press, samples: [...press.samples.slice(0, at), sample, ...press.samples.slice(at)] }
   if (next.activeSample === undefined) next.activeSample = sample.id
   return { document: withPress(document, next), touched: [] }
}

/** Undo: structural. */
export function renameSample(document: TypstDocument, id: SampleId, name: string): OperationResult {
   const press = pressOf(document)
   const index = sampleIndex(press, id)
   if (index === -1 || press.samples[index].name === name) return unchanged(document)
   return replaceSample(document, index, { ...press.samples[index], name })
}

/** Replaces a sample's whole text (the JSON window, an import over it). Refused for text that is not a JSON
 *  object, so the page always keeps the last valid data. Undo: coalesces per sample. */
export function replaceSampleJson(document: TypstDocument, id: SampleId, json: string): OperationResult {
   const press = pressOf(document)
   const index = sampleIndex(press, id)
   if (index === -1 || press.samples[index].json === json || readJsonObject(json) === null) return unchanged(document)
   return replaceSample(document, index, { ...press.samples[index], json })
}

/** Sets one value of a sample, located by keys and item indices from the root, to `valueText` (a JSON
 *  value's text); a missing last key is appended to its object. Only those bytes of the sample change.
 *  Refused when `valueText` is not one JSON value or the location cannot be reached. Undo: coalesces per
 *  sample. */
export function setSampleValue(document: TypstDocument, id: SampleId, steps: readonly JsonStep[], valueText: string): OperationResult {
   const press = pressOf(document)
   const index = sampleIndex(press, id)
   if (index === -1 || !readJsonText(valueText).ok) return unchanged(document)
   const json = setJsonValue(press.samples[index].json, steps, valueText.trim())
   if (json === null || json === press.samples[index].json || readJsonObject(json) === null) return unchanged(document)
   return replaceSample(document, index, { ...press.samples[index], json })
}

/** Removes a sample. When it was active, the next one becomes active (the previous one for the last), or
 *  none when no sample is left. Undo: structural. */
export function removeSample(document: TypstDocument, id: SampleId): OperationResult {
   const press = pressOf(document)
   const index = sampleIndex(press, id)
   if (index === -1) return unchanged(document)
   const samples = press.samples.filter(sample => sample.id !== id)
   const next: PressLayer = { ...press, samples }
   if (press.activeSample === id) {
      const neighbour = samples[index] ?? samples[index - 1]
      if (neighbour === undefined) delete next.activeSample
      else next.activeSample = neighbour.id
   }
   return { document: withPress(document, next), touched: [] }
}

/** Moves a sample to `index` in the switcher's order. Undo: structural. */
export function moveSample(document: TypstDocument, id: SampleId, index: number): OperationResult {
   const press = pressOf(document)
   const from = sampleIndex(press, id)
   if (from === -1 || !Number.isInteger(index) || index < 0 || index >= press.samples.length || index === from) return unchanged(document)
   const samples = press.samples.slice()
   const [moved] = samples.splice(from, 1)
   samples.splice(index, 0, moved)
   return { document: withPress(document, { ...press, samples }), touched: [] }
}

/** Makes a sample the active one, or none (null). Not an undo step: apply it without recording history. */
export function setActiveSample(document: TypstDocument, id: SampleId | null): OperationResult {
   const press = document.press
   if (press === undefined) return unchanged(document)
   if (id === null) {
      if (press.activeSample === undefined) return unchanged(document)
      const { activeSample: _cleared, ...rest } = press
      return { document: { ...document, press: rest }, touched: [] }
   }
   if (press.activeSample === id || sampleIndex(press, id) === -1) return unchanged(document)
   return { document: { ...document, press: { ...press, activeSample: id } }, touched: [] }
}

/** Remembers the layout of the table of the array field at `path`, or forgets it (null or an empty layout). Refused for
 *  a path naming no field. Not an undo step: apply it without recording history. */
export function setSampleTableLayout(document: TypstDocument, path: DataPath, layout: SampleTableLayout | null): OperationResult {
   const press = document.press
   if (press === undefined || fieldAt(press.fields, path) === null) return unchanged(document)
   const tidy = layout === null ? null : tidiedLayout(layout)
   const current = press.sampleTables?.[path]
   if (tidy === null ? current === undefined : current !== undefined && sameLayout(current, tidy)) return unchanged(document)
   const { [path]: _replaced, ...others } = press.sampleTables ?? {}
   const sampleTables = tidy === null ? others : { ...others, [path]: tidy }
   return { document: withPress(document, withTables(press, sampleTables)), touched: [] }
}

function sameLayout(first: SampleTableLayout, second: SampleTableLayout): boolean {
   return JSON.stringify(first) === JSON.stringify(second)
}

/** `restored` (a document an undo or redo brings back) showing the sample and the table layouts `current` shows, as far
 *  as `restored` still holds them: a sample it lacks is not carried, nor the layout of a field it lacks. Returns
 *  `restored` itself when nothing needs carrying. */
export function keepPressView(restored: TypstDocument, current: TypstDocument): TypstDocument {
   if (restored.press === undefined) return restored
   const active = current.press?.activeSample
   let kept = restored
   if (restored.press.activeSample !== active) kept = setActiveSample(kept, active === undefined ? null : active).document
   return keepTableLayouts(kept, current.press?.sampleTables)
}

function keepTableLayouts(restored: TypstDocument, tables: PressLayer['sampleTables']): TypstDocument {
   const press = restored.press
   if (press === undefined) return restored
   const carried = Object.fromEntries(Object.entries(tables ?? {}).filter(([path]) => fieldAt(press.fields, path) !== null))
   const same = JSON.stringify(carried) === JSON.stringify(press.sampleTables ?? {})
   return same ? restored : { ...restored, press: withTables(press, carried) }
}
