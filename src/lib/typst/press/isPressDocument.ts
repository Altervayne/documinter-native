/*
 * Press is a Typst document filled from data: it holds at least one data field that carries a value of its own (a
 * group or an array of groups only lists fields, it fills nothing). This is the one rule; the tab reads it live and
 * the Binder record stores it, so the two cannot disagree on what Press means.
 */

// -- Utils Imports --
import { valueFieldCount } from './dataPanelRows'

// -- Type Imports --
import type { TypstDocument } from '../model/types'

export function isPressDocument(typst: TypstDocument): boolean {
   return valueFieldCount(typst.press?.fields ?? []) > 0
}
