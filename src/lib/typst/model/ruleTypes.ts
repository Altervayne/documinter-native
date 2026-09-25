/*
 * Conditional rules: what a target of the tree (a node, a table row range, a table body cell, a chip, a range of
 * text) shows or looks like depending on the data. A target holds one visibility (absent = always shown) and an
 * ordered list of style rules. A condition is a root joined by all or any, holding comparisons and groups of
 * comparisons; a group holds comparisons only, so no condition can nest deeper than one level. A comparison
 * stores no type: the declared field it reads owns the type, and the operator and operand are checked against it
 * on read. This module imports nothing, so the shared inline run type can name a chip's rules without a cycle.
 */

/** A path into the data: keys joined by '.', an array's item marked by '[]' after its key ('client.name',
 *  'items[].qty'). The key '#' after an array's '[]' is the 1-based row number of the item ('items[].#'); a path
 *  ending with '[]' is the item itself of an array of plain values ('tags[]'). */
export type DataPath = string

export type ConditionJoin = 'all' | 'any'

export type ComparisonOperator =
   | 'present' | 'absent'
   | 'equals' | 'notEquals'
   | 'oneOf' | 'notOneOf'
   | 'greater' | 'greaterOrEqual' | 'less' | 'lessOrEqual'
   | 'on' | 'notOn' | 'before' | 'after' | 'onOrBefore' | 'onOrAfter'
   | 'isTrue' | 'isFalse'
   | 'contains' | 'notContains'

/** The right-hand side: a literal, a list of strings, or another declared field of the same type. A date literal
 *  is an ISO calendar date ('2026-10-14'); a number literal is a finite JSON number. */
export type ComparisonOperand =
   | { value: string | number | boolean }
   | { values: string[] }
   | { field: DataPath }

export interface Comparison {
   path:     DataPath
   operator: ComparisonOperator
   /** Absent for present, absent, isTrue and isFalse; required for every other operator. */
   operand?: ComparisonOperand
}

export interface ComparisonGroup {
   join:        ConditionJoin
   /** Never empty. */
   comparisons: Comparison[]
}

/** A term is a group when it has `comparisons`, a comparison when it has `path`. */
export type ConditionTerm = Comparison | ComparisonGroup

export interface Condition {
   join:  ConditionJoin
   /** Never empty; a single comparison is a condition of one term. */
   terms: ConditionTerm[]
}

export type VisibilityMode = 'showWhen' | 'hideWhen'

export interface Visibility {
   /** The developer's name for the condition, the name it is defined under in the exported source. */
   name?:     string
   mode:      VisibilityMode
   condition: Condition
}

/** Set, never toggled off: a flag is present only as true. Colors are '#rrggbb'. */
export interface StyleEffects {
   bold?:          true
   italic?:        true
   underline?:     true
   strikethrough?: true
   color?:         string
   /** A node's box fill, a row's or a cell's fill, a highlight behind a chip or a range of text. */
   background?:    string
}

export interface StyleRule {
   name?:     string
   condition: Condition
   /** Never empty. */
   effects:   StyleEffects
}

/** Never an empty object: a target with neither key carries no rules. */
export interface TargetRules {
   visibility?: Visibility
   /** Never empty. In application order: for a color, the last matching rule wins. */
   styles?:     StyleRule[]
}

/** The rules of one table body cell. */
export interface CellRules {
   row:    number
   column: number
   rules:  TargetRules
}

/** An id unique among one node's text ranges. */
export type TextRangeId = string

/** A span of text inside a node, carrying rules: the runs it covers name it by `range`. */
export interface TextRange {
   id:    TextRangeId
   rules: TargetRules
}
