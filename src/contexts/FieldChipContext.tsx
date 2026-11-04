/*
 * What an editable text needs to hold data chips, provided under a Typst document: how a chip shows (its path
 * split for display, relative inside a repeated row, and its tooltip with the active sample's value), which
 * paths can be a chip where the text sits, the values the field picker shows, and creating a field from the
 * picker. A text with no provider above it (a Documint document) keeps its plain behavior, and "{" types a
 * brace. Where a text sits is read from the DOM: a table row repeating over an array, and a text of a node of a
 * repeat's template (its editor window, the Block panel's Content field), carry it as `data-field-scope`, with
 * `data-field-scope-kind` saying what repeats there. The item number of an array only a Repeat or a grid row reads
 * is "Item number"; a table's, "Row number".
 */

/* eslint-disable react-refresh/only-export-components -- context + hook co-location is intentional */

// -- React Imports --
import { createContext, useContext, useState } from 'react'
import type { ReactNode } from 'react'

// -- Lib Imports --
import { LEVEL_KEY, arrayAncestors, fieldAt, itemValueArray, lastKey, reservedFieldOf, rowNumberArray } from '../lib/typst/model/dataPath'
import { addSeededField, newFieldPath } from '../lib/typst/model/pressFieldSeeding'
import { holdsFields } from '../lib/typst/model/pressFields'
import { isChipPath, isPathInScope, itemNumberedArrays } from '../lib/typst/model/pressScope'
import { pressLocaleOf } from '../lib/typst/model/pressFormat'
import { TYPST_STRUCTURE_UNDO_KIND } from '../lib/typst/model/undoKinds'
import { displayValueAt, itemCountAt, activeSampleOf } from '../lib/typst/press/sampleValues'
import { todayIso } from '../lib/today'
import { ruleSentence } from '../lib/typst/rules/ruleText'

// -- Context Imports --
import { useLang } from './LangContext'
import { useTypstDocument, useTypstEditingActions } from './TypstEditingContext'

// -- Type Imports --
import type { ChipView } from '../lib/inline'
import type { TargetRules } from '../lib/typst/model/ruleTypes'
import type { DataField, DataPath, PressLayer } from '../lib/typst/model/types'
import type { PressLocale } from '../lib/typst/model/pressFormat'
import type { Lang, T } from '../lib/i18n'
import type { TypstEditingActions } from './TypstEditingContext'
import type { FieldScopeKind } from '../lib/typst/press/fieldPicker'

// #########
// # TYPES #
// #########

export interface FieldChipSupport {
   /** At least one field exists: "{" opens the picker, pasted "{path}" can become a chip. */
   hasFields:  boolean
   fields:     readonly DataField[]
   /** How a chip shows; its tooltip also reads out the rules it carries. */
   chipView:   (path: DataPath, rules?: TargetRules) => ChipView
   /** Whether a chip naming `path` may sit where `scope` repeats (null outside every repeat). */
   canChip:    (path: DataPath, scope: DataPath | null) => boolean
   /** How the value at a path prints in the active sample (the first item's for an item field). */
   valueOf:    (path: DataPath) => string
   /** How many items an array holds in the active sample. */
   itemCount:  (arrayPath: DataPath) => number
   /** Declares a string field named `key` (in the repeated item where the text repeats, else at the root)
    *  with `firstValue` in the active sample, in one undo step, and returns its path. */
   createField: (key: string, scope: DataPath | null, firstValue: string | null) => DataPath
}

/** The event a field row dragged from the Data panel sends to what it is released on: an editable text takes a
 *  chip at the pointer, a table row marked `data-array-drop` repeats over an array. The drag is pointer-driven,
 *  so it works where the webview keeps native drag and drop for files. */
export const FIELD_DROP_EVENT = 'documinter:field-drop'

export interface FieldDropDetail {
   path:    DataPath
   clientX: number
   clientY: number
}

/** Calls `onDrop` for every field row released on `element`; returns the cleanup. */
export function listenForFieldDrop(element: HTMLElement, onDrop: (detail: FieldDropDetail) => void): () => void {
   const listener = (event: Event): void => {
      if (event instanceof CustomEvent) onDrop(event.detail as FieldDropDetail)
   }
   element.addEventListener(FIELD_DROP_EVENT, listener)
   return () => element.removeEventListener(FIELD_DROP_EVENT, listener)
}

export function dispatchFieldDrop(element: Element, detail: FieldDropDetail): void {
   element.dispatchEvent(new CustomEvent<FieldDropDetail>(FIELD_DROP_EVENT, { detail }))
}

const FieldChipContext = createContext<FieldChipSupport | null>(null)

export function useFieldChips(): FieldChipSupport | null {
   return useContext(FieldChipContext)
}

/** The array a text element repeats over, read from the closest table row or leaf editor naming one, or null. */
export function fieldScopeOf(element: Element | null): DataPath | null {
   return element?.closest('[data-field-scope]')?.getAttribute('data-field-scope') ?? null
}

/** What repeats over the array a text element reads (fieldScopeOf): a table row unless the element says otherwise. */
export function fieldScopeKindOf(element: Element | null): FieldScopeKind {
   const kind = element?.closest('[data-field-scope]')?.getAttribute('data-field-scope-kind')
   return kind === 'item' || kind === 'grid' ? kind : 'table'
}

// ############
// # PROVIDER #
// ############

/** What the chip support is built from: it keeps its identity while each of these does, so an edit of the text
 *  leaves every chip reader alone. */
interface ChipInputs {
   t:            T
   lang:         Lang
   press:        PressLayer | undefined
   locale:       PressLocale
   /** The arrays only a Repeat or a grid row reads, one per line. */
   itemNumbered: string
}

function sameInputs(first: ChipInputs, second: ChipInputs): boolean {
   return first.t === second.t && first.lang === second.lang && first.press === second.press && first.locale === second.locale
      && first.itemNumbered === second.itemNumbered
}

function chipSupportOf({ t, lang, press, locale, itemNumbered }: ChipInputs, editing: TypstEditingActions): FieldChipSupport {
   const fields = press?.fields ?? []
   const numbered = new Set(itemNumbered === '' ? [] : itemNumbered.split('\n'))

   function valueOf(path: DataPath): string {
      return press === undefined ? '' : displayValueAt(press, locale, path)
   }

   function chipView(path: DataPath, rules?: TargetRules): ChipView {
      const counted = rowNumberArray(path)
      const itself = itemValueArray(path)
      let prefix = ''
      let name = path
      // A tree's built-in fields are named by their keys, like the picker lists them.
      const reserved = counted === null ? reservedFieldOf(path) : null
      if (counted !== null) {
         name = numbered.has(counted) ? t.typstItemNumber : t.typstFieldRowNumber
      } else if (reserved !== null) {
         name = reserved.key === LEVEL_KEY ? 'level' : 'outline'
      } else if (itself !== null) {
         name = lastKey(itself)
      } else {
         // Inside a repeated row a path reads the item, so it shows relative to it.
         const arrays = arrayAncestors(path)
         const relative = arrays.length === 0 ? path : path.slice(`${arrays[arrays.length - 1]}[].`.length)
         const dot = relative.lastIndexOf('.')
         prefix = dot === -1 ? '' : relative.slice(0, dot + 1)
         name = dot === -1 ? relative : relative.slice(dot + 1)
      }
      const shownPath = prefix + name
      // A path the Press does not declare (a block pasted from another document keeps its chips) is marked as such.
      const isUnknown = !isChipPath(press, path)
      const title = isUnknown ? t.typstFieldChipUnknown : t.typstFieldChipTitle.replace('{path}', () => shownPath).replace('{value}', () => valueOf(path))
      const ruleLines = rules === undefined ? [] : [rules.visibility, ...(rules.styles ?? [])]
         .filter(rule => rule !== undefined)
         .map(rule => ruleSentence(fields, rule, true, t))
      return { prefix, name, title: [title, ...ruleLines].join('\n'), ...isUnknown ? { isUnknown } : {} }
   }

   function createField(key: string, scope: DataPath | null, firstValue: string | null): DataPath {
      const scopeField = scope === null ? null : fieldAt(fields, scope)
      const parentPath = scopeField !== null && holdsFields(scopeField) ? scope : null
      const siblings = parentPath === null ? fields : scopeField?.fields ?? []
      const path = newFieldPath(editing.readDocument(), parentPath, key)
      // A field of that name already sits there: the chip names it.
      if (siblings.some(sibling => sibling.key === key)) return path
      const sampleId = crypto.randomUUID()
      editing.commit(TYPST_STRUCTURE_UNDO_KIND, current => addSeededField(current, parentPath, siblings.length, { key, type: 'string' }, {
         today:           todayIso(),
         activeValueText: firstValue === null || firstValue === '' ? undefined : JSON.stringify(firstValue),
         firstSample:     { id: sampleId, name: t.typstDataDefaultSample },
         language:        lang,
      }), { coalesce: false })
      return path
   }

   return {
      hasFields: fields.length > 0,
      fields,
      chipView,
      canChip:   (path, scope) => isChipPath(press, path) && isPathInScope(path, scope),
      valueOf,
      itemCount: arrayPath => {
         const sample = activeSampleOf(press)
         return sample === null ? 0 : itemCountAt(sample.json, arrayPath)
      },
      createField,
   }
}

/** Supplies chip support for the active Typst document. */
export function FieldChipProvider({ children }: { children: ReactNode }) {
   const { t, lang } = useLang()
   const document = useTypstDocument()
   const editing = useTypstEditingActions()
   const inputs: ChipInputs = {
      t, lang, press: document.press, locale: pressLocaleOf(document.styles), itemNumbered: Array.from(itemNumberedArrays(document)).join('\n'),
   }
   const [held, setHeld] = useState(() => ({ inputs, support: chipSupportOf(inputs, editing) }))
   const shown = sameInputs(held.inputs, inputs) ? held : { inputs, support: chipSupportOf(inputs, editing) }
   if (shown !== held) setHeld(shown)
   return <FieldChipContext.Provider value={shown.support}>{children}</FieldChipContext.Provider>
}
