/*
 * A document's density level: how much of the editor it shows. Standard is the absence of a stored level, so a
 * document that never chose one stores as it always did. The level is editor-only: it is never emitted, and it
 * moves no node, so every operation reports nothing touched.
 */

// -- Type Imports --
import type { CatalogDensity } from '../blockKinds'
import type { OperationResult, TypstDocument } from './types'

/** The level a document is at. */
export function densityOf(document: TypstDocument): CatalogDensity {
   return document.density ?? 'standard'
}

/** The document at a level; Standard drops the stored level. */
export function setDensity(document: TypstDocument, density: CatalogDensity): OperationResult {
   if (densityOf(document) === density) return { document, touched: [] }
   const { density: _previous, ...rest } = document
   return { document: density === 'standard' ? rest : { ...rest, density }, touched: [] }
}
