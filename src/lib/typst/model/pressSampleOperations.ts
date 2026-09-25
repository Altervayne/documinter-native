/*
 * Pure operations on the Press samples. A sample is the developer's JSON text kept verbatim: an edit to one
 * value rewrites only that value's bytes. Every text stored must read as a JSON object.
 *
 * Which sample is active is saved with the document but is a view choice, not an edit: switching it is not
 * an undo step. setActiveSample is applied outside the history, and keepActiveSample carries the current
 * choice onto a document an undo or redo restores, so stepping through history never switches the sample.
 */

// -- Utils Imports --
import { readJsonObject, readJsonText, setJsonValue } from './jsonText'
import { pressOf, unchanged, withPress } from './pressLayer'

// -- Type Imports --
import type { JsonStep } from './jsonText'
import type { DataSample, OperationResult, PressLayer, SampleId, TypstDocument } from './types'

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

/** `restored` (a document an undo or redo brings back) showing the sample `current` shows, when `restored`
 *  still holds it. Returns `restored` itself when nothing needs carrying. */
export function keepActiveSample(restored: TypstDocument, current: TypstDocument): TypstDocument {
   const active = current.press?.activeSample
   if (restored.press === undefined || restored.press.activeSample === active) return restored
   return setActiveSample(restored, active === undefined ? null : active).document
}
