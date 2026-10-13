/*
 * The rule builder's state for the active Typst document: which rule the Rule window edits (one at a time, so
 * opening another replaces it), the field picker of a Show when or Hide when waiting for its field, and the
 * table cell holding the caret in a table window, which the cell's rule handle and the Block panel's column
 * alignment follow. Chrome state of the tab, never part of the document.
 */

// -- React Imports --
import { createContext, useContext } from 'react'

// -- Type Imports --
import type { RulePart, RuleSubject } from '../lib/typst/rules/ruleSubject'
import type { VisibilityMode } from '../lib/typst/model/ruleTypes'
import type { NodeId } from '../lib/typst/model/types'

// #########
// # TYPES #
// #########

export interface RuleWindowRequest {
   subject:        RuleSubject
   part:           RulePart
   /** The screen rect the window opens beside, or null for its default place. */
   anchorRect:     DOMRect | null
   /** Opens the field picker on the first condition (a new rule). */
   pickFirstField: boolean
   /** Tells a request apart from an earlier one, so opening a rule again remounts the window. */
   serial:         number
}

/** The field picker of the two-click path: Show when or Hide when, then a field, which sets "has a value". */
export interface VisibilityPickerRequest {
   subject:    RuleSubject
   mode:       VisibilityMode
   anchorRect: DOMRect
}

export interface FocusedCell {
   tableId: NodeId
   row:     number
   column:  number
   /** The table's shape when the caret entered the cell (tableShapeKey): once a row or a column comes or goes, the
    *  indexes may name another cell, and the cell is let go. */
   shape:   string | null
}

export interface RuleBuilder {
   request:               RuleWindowRequest | null
   openRule:              (subject: RuleSubject, part: RulePart, options?: { anchorRect?: DOMRect | null; pickFirstField?: boolean }) => void
   /** Follows the rule to the address its first write gave it (a new rule, a new range), keeping the window. */
   retarget:              (subject: RuleSubject, part: RulePart) => void
   closeRule:             () => void
   focusedCell:           FocusedCell | null
   setFocusedCell:        (cell: FocusedCell | null) => void
   visibilityPicker:      VisibilityPickerRequest | null
   openVisibilityPicker:  (request: VisibilityPickerRequest) => void
   closeVisibilityPicker: () => void
}

export const RuleBuilderContext = createContext<RuleBuilder | null>(null)

export function useRuleBuilder(): RuleBuilder {
   const value = useContext(RuleBuilderContext)
   if (value === null) throw new Error('useRuleBuilder is read outside a Typst document')
   return value
}
