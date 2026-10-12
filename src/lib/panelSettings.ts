/*
 * The choices made inside the dock panels that outlive the session: the Blocks catalog's category, the folded
 * sections of the Typst Structure panel, the collapsed sections of the Block panel and the folded fields of the Data
 * panel, the Conditionals panel's grouping, the Presentation panel's linked spacing, and the Rule window's Typst
 * disclosure. One localStorage key per choice, global to every document; a missing, unreadable or invalid stored
 * value reads as the default. A fold list keeps only its most recent entries, since fold keys name nodes and
 * fields of many documents over time.
 */

// -- Lib Imports --
import { CATALOG_CATEGORIES, type CatalogCategory } from './typst/blockKinds'

// #########
// # TYPES #
// #########

export interface StoredChoice<T> {
   key:       string
   fallback:  T
   /** The stored value as a choice, or null when it is not a valid one. */
   parse:     (raw: unknown) => T | null
   serialize: (value: T) => unknown
}

export type ConditionalsGrouping = 'target' | 'field'

// #############
// # CONSTANTS #
// #############

/** How many folded entries a fold list keeps; the oldest go first. */
export const MAX_STORED_FOLDS = 200

// ###########
// # HELPERS #
// ###########

function oneOf<T extends string>(values: readonly T[]): (raw: unknown) => T | null {
   return raw => (values as readonly unknown[]).includes(raw) ? raw as T : null
}

function asBoolean(raw: unknown): boolean | null {
   return typeof raw === 'boolean' ? raw : null
}

function identity<T>(value: T): unknown {
   return value
}

function foldList(key: string): StoredChoice<ReadonlySet<string>> {
   return {
      key,
      fallback:  new Set(),
      parse:     raw => Array.isArray(raw) ? new Set(raw.filter((entry): entry is string => typeof entry === 'string').slice(-MAX_STORED_FOLDS)) : null,
      serialize: value => [...value].slice(-MAX_STORED_FOLDS),
   }
}

// ###########
// # CHOICES #
// ###########

export const BLOCKS_CATEGORY_CHOICE: StoredChoice<CatalogCategory | 'all'> = {
   key:       'documinter-panel-blocks-category',
   fallback:  'all',
   parse:     oneOf<CatalogCategory | 'all'>(['all', ...CATALOG_CATEGORIES]),
   serialize: identity,
}

/** Keys of the folded template sections of the Typst Structure panel (`masterId:showsOn`). */
export const STRUCTURE_FOLDS_CHOICE = foldList('documinter-panel-structure-folds')

/** Paths of the folded fields of the Data panel. */
export const DATA_FOLDS_CHOICE = foldList('documinter-panel-data-folds')

/** Ids of the collapsed sections of the Block panel, the same for every node it shows. */
export const BLOCK_PANEL_FOLDS_CHOICE = foldList('documinter-panel-block-folds')

export const CONDITIONALS_GROUPING_CHOICE: StoredChoice<ConditionalsGrouping> = {
   key:       'documinter-panel-conditionals-grouping',
   fallback:  'target',
   parse:     oneOf<ConditionalsGrouping>(['target', 'field']),
   serialize: identity,
}

/** Whether the Presentation panel's watermark spacing is one linked slider. */
export const PRESENTATION_SPACING_LINKED_CHOICE: StoredChoice<boolean> = {
   key:       'documinter-panel-presentation-spacing-linked',
   fallback:  true,
   parse:     asBoolean,
   serialize: identity,
}

/** Whether the Rule window's Typst disclosure is open. */
export const RULE_TYPST_OPEN_CHOICE: StoredChoice<boolean> = {
   key:       'documinter-rule-typst-open',
   fallback:  false,
   parse:     asBoolean,
   serialize: identity,
}

// ###########
// # STORAGE #
// ###########

export function readStoredChoice<T>(choice: StoredChoice<T>): T {
   try {
      const raw = localStorage.getItem(choice.key)
      if (raw === null) return choice.fallback
      return choice.parse(JSON.parse(raw)) ?? choice.fallback
   } catch {
      // Malformed or unreadable storage: the default choice.
      return choice.fallback
   }
}

export function writeStoredChoice<T>(choice: StoredChoice<T>, value: T): void {
   try {
      localStorage.setItem(choice.key, JSON.stringify(choice.serialize(value)))
   } catch {
      // Storage unavailable or full: the choice holds for this session only.
   }
}
