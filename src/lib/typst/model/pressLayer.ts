/*
 * Setting the Press on a document. A layer with no field, no sample and no image is dropped rather than kept empty,
 * so a document whose last field and last sample are deleted writes as payload version 1 again.
 */

// -- Type Imports --
import type { OperationResult, PressLayer, TypstDocument } from './types'

export const EMPTY_PRESS: PressLayer = { fields: [], samples: [] }

export function pressOf(document: TypstDocument): PressLayer {
   return document.press ?? EMPTY_PRESS
}

/** The document carrying `press`, or none when it is empty. */
export function withPress(document: TypstDocument, press: PressLayer): TypstDocument {
   if (press.fields.length === 0 && press.samples.length === 0 && (press.images ?? []).length === 0) {
      if (document.press === undefined) return document
      const { press: _dropped, ...rest } = document
      return rest
   }
   return press === document.press ? document : { ...document, press }
}

export function unchanged(document: TypstDocument): OperationResult {
   return { document, touched: [] }
}
