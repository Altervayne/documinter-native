/*
 * What a property read from the data reads right now, for the line under its chip in the Block panel: the value in
 * the copy picked on the page ("This copy: #6a4c93") for a field of the item a Repeat's template or a repeated row
 * prints, the value in the active sample ("In this sample: #1f3b5c") for any other field, "empty, prints the fallback"
 * when the value is missing or empty, and the value quoted in a warning when it is one the page cannot use as a color.
 * A repeated table row reads the line picked, else the first that prints. A data URI shows only its type. A style rule
 * coloring the same text prints over the data, so its color is read here too.
 */

// -- Utils Imports --
import { arrayAncestors, itemValueArray } from '../model/dataPath'
import { hexColorOf, imageValueLabel, safeImagePath } from '../model/dataValues'
import { isJsonObject } from '../model/jsonText'
import { findNode } from '../model/nodeIndex'
import { valueAtPath } from '../model/pressData'
import { enclosingArray, rowRepeatSource } from '../model/pressScope'
import { bindingProblem } from '../model/propertyBindings'
import { propertyFieldType } from '../model/propertyFrom'
import { isRuleComplete } from '../model/ruleChecks'
import { evaluateCondition, printedItems, siteInstances } from '../model/ruleEvaluation'
import { nodeRuleSites } from '../model/ruleSites'
import { sameCopy } from '../copyRegions'
import { activeSampleOf, firstValueAt, sampleRoot } from './sampleValues'
import { copyItemOf } from './repeatChrome'

// -- Type Imports --
import type { JsonValue } from '../model/jsonText'
import type { BindingTarget } from '../model/propertyBindings'
import type { EvaluationContext } from '../model/ruleEvaluation'
import type { CopyTrail } from '../copyRegions'
import type { BlockNode, DataPath, TitleNode, TypstDocument } from '../model/types'
import type { T } from '../../i18n'

// #########
// # TYPES #
// #########

/** What a bound property reads, as the Block panel says it under its chip. */
export interface BoundValue {
   text:       string
   /** The hex a color reads, null for an image and for no color. */
   swatch:     string | null
   /** The value is there and is not a color: the fallback prints. */
   isUnusable: boolean
}

// A longer value is cut where a warning quotes it.
const QUOTED_LENGTH = 40

// ###########
// # HELPERS #
// ###########

/** The value at `relative` ("brand", "style.accent") inside an item. */
function valueInItem(item: JsonValue | undefined, relative: string): JsonValue | undefined {
   let value: JsonValue | undefined = item
   for (const key of relative.split('.')) {
      value = isJsonObject(value) && Object.hasOwn(value, key) ? value[key] : undefined
   }
   return value
}

/** Whether the page can use a value for a property of `type`. */
function isUsable(value: JsonValue | undefined, type: 'color' | 'image'): boolean {
   return type === 'color' ? hexColorOf(value) !== null : safeImagePath(value) !== null
}

function activeRoot(document: TypstDocument): JsonValue | null {
   return sampleRoot(activeSampleOf(document.press)?.json ?? '')
}

/** The instance of the copy picked, else the first; a copy is picked by its trail, or by its outermost item. */
function shownContext(instances: readonly EvaluationContext[], copy: CopyTrail | null): EvaluationContext | undefined {
   return instances.find(context => copy !== null && sameCopy(context.trail, copy))
      ?? instances.find(context => copy !== null && context.trail?.[0] === copy[0])
      ?? instances[0]
}

/** The value `path` reads for a property, and whether it is read from the copy picked. */
function valueRead(document: TypstDocument, target: BindingTarget, path: DataPath, copy: CopyTrail | null): { value: JsonValue | undefined; inCopy: boolean } {
   const arrays = arrayAncestors(path)
   const root = activeRoot(document)
   if (arrays.length === 0) return { value: root !== null && isJsonObject(root) ? valueAtPath(root, path) : undefined, inCopy: false }
   const array = arrays[arrays.length - 1]
   const inItem = (item: JsonValue | undefined): JsonValue | undefined => (itemValueArray(path) !== null ? item : valueInItem(item, path.slice(`${array}[].`.length)))
   if (target.nodeId !== null && target.row !== undefined) {
      const node = findNode(document, target.nodeId)?.node
      const source = node?.kind === 'block' ? rowRepeatSource(node, target.row) : null
      const lines = source === null || root === null ? [] : printedItems(document.press?.fields ?? [], source, root)
      return { value: inItem(shownContext(lines, copy)?.item), inCopy: false }
   }
   const picked = target.nodeId === null ? null : copyItemOf(document, target.nodeId, copy)
   if (picked !== null && picked.array === array) return { value: inItem(picked.item), inCopy: true }
   return { value: firstValueAt(root, path), inCopy: false }
}

function isBlank(value: JsonValue | undefined): boolean {
   return value === undefined || value === null || (typeof value === 'string' && value.trim() === '')
}

/** A value as a warning quotes it: a text as it is, anything else as its JSON, on one line and cut short. */
function quotedValue(value: JsonValue | undefined): string {
   const text = (typeof value === 'string' ? value : JSON.stringify(value) ?? '').trim().replace(/\s+/g, ' ')
   return text.length > QUOTED_LENGTH ? `${text.slice(0, QUOTED_LENGTH)}...` : text
}

// ##############
// # PUBLIC API #
// ##############

/** The value `path` reads for the property `target` names, as the line under its chip says it. */
export function boundValueOf(document: TypstDocument, target: BindingTarget, path: DataPath, copy: CopyTrail | null, t: T): BoundValue {
   const type = propertyFieldType(target.property)
   const { value, inCopy } = valueRead(document, target, path, copy)
   if (type === 'color' && !isBlank(value) && !isUsable(value, type)) {
      return { text: t.typstBoundNotHex.replace('{value}', () => quotedValue(value)), swatch: null, isUnusable: true }
   }
   const shown = isUsable(value, type) && typeof value === 'string' ? imageValueLabel(value.trim()) : t.typstNoValue
   return {
      text:       (inCopy ? t.typstThisCopyValue : t.typstThisDocumentValue).replace('{value}', () => shown),
      swatch:     type === 'color' ? hexColorOf(value) : null,
      isUnusable: false,
   }
}

/** The color a text block or the title prints in from the data, in the copy picked: null when it reads none, or none
 *  the page can use. */
export function boundTextColor(document: TypstDocument, node: BlockNode | TitleNode, copy: CopyTrail | null): string | null {
   const path = node.from?.color
   if (path === undefined || bindingProblem(document, { nodeId: node.id, property: 'color', path }) !== null) return null
   return hexColorOf(valueRead(document, { nodeId: node.id, property: 'color' }, path, copy).value)
}

/** The color the style rules of a node, or of its repeated range at body `row`, print over the data in the copy picked;
 *  null when none that holds sets one. */
export function ruleTextColor(document: TypstDocument, nodeId: string, row: number | undefined, copy: CopyTrail | null): string | null {
   const node = findNode(document, nodeId)?.node
   const root = activeRoot(document)
   const site = node === undefined ? undefined : nodeRuleSites(node, enclosingArray(document, nodeId))
      .find(({ target }) => (row === undefined ? target.kind === 'node' : target.kind === 'rows' && target.row === row))
   if (site === undefined || root === null) return null
   const fields = document.press?.fields ?? []
   const context = shownContext(siteInstances(document, fields, site, site.scope, root), copy)
   const winning = context === undefined ? undefined : (site.rules.styles ?? [])
      .filter(rule => rule.effects.color !== undefined && isRuleComplete(fields, rule, site.scope) && evaluateCondition(fields, rule.condition, context))
      .at(-1)
   return winning?.effects.color ?? null
}
