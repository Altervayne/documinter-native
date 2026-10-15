/*
 * The repeating group's entries in a node's context menu (nodeMenuEntries.tsx). On a node that can start repeating,
 * Repeat for each item of: a block is wrapped in a Repeat, a grid row repeats in place with its columns shared, and
 * a block in a cell of a grid row asks first whether the block or the whole row repeats (never guessed). The submenu's
 * first line says the outcome. Where a repeat cannot start, the entry stays disabled with its reason. A Repeat and a
 * repeated row have their own Data (the array, Only items where..., Item style rule..., the group's visibility, Stop
 * repeating), which a node of their template reaches as "For each: {array}". A Repeat's Layout holds Copies per line,
 * and the note under a template node's title names the copy the menu was opened on.
 *
 * Pure: every entry acts through the commands and rule actions it is given, on the ids captured when it was built.
 */

// -- Icon Imports --
import { Brackets, ListFilter, Paintbrush, Plus, Repeat, X } from 'lucide-react'

// -- Lib Imports --
import { kindOfNode, nodeKindLabel } from './blockKinds'
import { cellOfNode } from './model/cellAlign'
import { ownRepeatSource } from './model/pressScope'
import { canEverWrap, gridRepeatRefusal, wrapRefusal, type RepeatRefusal } from './model/repeatOperations'
import { itemCountLabel } from './press/dataLabels'
import { copyStatusOf, copyStatusText } from './press/repeatChrome'
import { repeatableArraysOf } from './repeatArrayMenu'
import { ruleMenuEntries } from './rules/ruleMenuEntries'

// -- Component Imports --
import { TypstBlockIcon } from '../../atoms/TypstBlockIcon'

// -- Type Imports --
import type { CopyTrail } from './copyRegions'
import type { DataPath, FlowNode, GridNode, NodeId, RepeatNode, TypstDocument } from './model/types'
import type { RuleActions } from '../../hooks/useRuleActions'
import type { ContextMenuEntry, ContextMenuSubmenuEntry } from '../../molecules/ContextMenu'
import type { T } from '../i18n'

// #########
// # TYPES #
// #########

/** The repeat edits a menu runs. An array left null is a new Array field, made and chosen in the same step. */
export interface RepeatMenuCommands {
   wrapInRepeat:     (nodeId: NodeId, array: DataPath | null) => void
   repeatGridRow:    (gridId: NodeId, array: DataPath | null) => void
   setRepeatArray:   (nodeId: NodeId, array: DataPath | null) => void
   stopRepeating:    (nodeId: NodeId) => void
   setCopiesPerLine: (repeatId: NodeId, count: number) => void
}

export interface RepeatMenuInput {
   t:          T
   document:   TypstDocument
   itemCount:  (array: DataPath) => number
   /** Where a rule window opens once the menu has closed. */
   anchorRect: DOMRect
   commands:   RepeatMenuCommands
   rules:      RuleActions
   /** The copy the menu was opened on, for the note under the title; null off the page or outside a repeat. */
   copy?:      CopyTrail | null
}

/** A Repeat, or a grid repeating its row: what holds a template. */
export type RepeatHolder = RepeatNode | GridNode

// #############
// # CONSTANTS #
// #############

const ICON = 13

const COPIES_PER_LINE = ['1', '2', '3', '4']

// ###########
// # HELPERS #
// ###########

function refusalText(refusal: RepeatRefusal, t: T): string {
   switch (refusal) {
      case 'insideRepeat': return t.typstMenuInsideRepeat
      case 'pageTemplate': return t.typstMenuInTemplate
      case 'holdsRepeat':  return t.typstMenuHoldsRepeat
      case 'shape':        return t.typstMenuRowShape
   }
}

function repeatSubmenu(t: T, entries: ContextMenuEntry[]): ContextMenuSubmenuEntry {
   return { type: 'submenu', id: 'repeat', label: t.typstRepeatForEach, icon: <Repeat size={ICON} />, entries }
}

function refusedSubmenu(base: ContextMenuSubmenuEntry, refusal: RepeatRefusal, t: T): ContextMenuSubmenuEntry {
   const reason = refusalText(refusal, t)
   return { ...base, entries: [], disabled: true, hint: reason, title: reason }
}

/** The document's arrays, each with its item count in the sample shown and `current` checked, then New Array
 *  field.... `choose` takes null for the new field. */
export function arrayChoiceEntries(input: RepeatMenuInput, current: DataPath | null, choose: (array: DataPath | null) => void): ContextMenuEntry[] {
   const { t, document, itemCount } = input
   const arrays: ContextMenuEntry[] = repeatableArraysOf(document).map(array => ({
      id:           `repeat:${array}`,
      label:        array,
      labelContent: <code className="font-mono text-[11.5px]">{array}</code>,
      icon:         <Brackets size={ICON} />,
      hint:         itemCountLabel(itemCount(array), t),
      checked:      current === array,
      onSelect:     () => choose(array),
   }))
   return [
      ...arrays,
      ...arrays.length === 0 ? [] : [{ type: 'separator' } as const],
      { id: 'newArray', label: t.typstNewArrayField, icon: <Plus size={ICON} />, onSelect: () => choose(null) },
   ]
}

/** The node as what holds a template (a Repeat, a grid repeating its row), or null. */
export function repeatHolderOf(node: FlowNode | null): RepeatHolder | null {
   if (node?.kind === 'repeat') return node
   return node?.kind === 'grid' && node.repeat !== undefined ? node : null
}

function arrayOf(holder: RepeatHolder): DataPath | null {
   return ownRepeatSource(holder)?.array ?? null
}

// ##############
// # PUBLIC API #
// ##############

/**
 * Repeat for each item of, on a node outside every template: a grid repeats its row, a block in a grid cell offers
 * This block and This row, any other node a template can hold is wrapped. Disabled with its reason where a repeat
 * cannot start; left out for a placed item, a title, a page number and a page break.
 */
export function startRepeatEntries(input: RepeatMenuInput, node: FlowNode): ContextMenuEntry[] {
   const { t, document, commands } = input
   const nodeId = node.id
   const base = repeatSubmenu(t, [])
   if (node.kind === 'grid') {
      const refusal = gridRepeatRefusal(document, nodeId)
      if (refusal !== null) return [refusedSubmenu(base, refusal, t)]
      return [{ ...base, entries: [{ type: 'header', label: t.typstWrapRowHeader }, ...arrayChoiceEntries(input, null, array => commands.repeatGridRow(nodeId, array))] }]
   }
   if (!canEverWrap(node)) return []
   const refusal = wrapRefusal(document, nodeId)
   if (refusal !== null) return [refusedSubmenu(base, refusal, t)]
   const wrapEntries: ContextMenuEntry[] = [{ type: 'header', label: t.typstWrapBlockHeader }, ...arrayChoiceEntries(input, null, array => commands.wrapInRepeat(nodeId, array))]
   const home = cellOfNode(document, nodeId)
   if (home === null) return [{ ...base, entries: wrapEntries }]
   const gridId = home.grid.id
   const rowRefusal = gridRepeatRefusal(document, gridId)
   const rowReason = rowRefusal === null ? undefined : refusalText(rowRefusal, t)
   return [{
      ...base,
      entries: [
         { type: 'submenu', id: 'repeatBlock', label: t.typstWrapThisBlock, icon: <TypstBlockIcon kind={kindOfNode(node)} size={ICON} />, entries: wrapEntries },
         {
            type:     'submenu',
            id:       'repeatRow',
            label:    t.typstWrapThisRow,
            icon:     <TypstBlockIcon kind="grid-row" size={ICON} />,
            entries:  rowRefusal === null ? [{ type: 'header', label: t.typstWrapRowHeader }, ...arrayChoiceEntries(input, null, array => commands.repeatGridRow(gridId, array))] : [],
            disabled: rowRefusal !== null,
            hint:     rowReason,
            title:    rowReason,
         },
         { type: 'note', label: t.typstWrapCellHint },
      ],
   }]
}

/** A Repeat's or a repeated row's own Data: its array (the current one checked, another changes it), Only items
 *  where... and Item style rule... once it has one, the group's visibility (and a grid's style rule), then Stop
 *  repeating. */
export function repeatDataEntries(input: RepeatMenuInput, holder: RepeatHolder): ContextMenuEntry[] {
   const { t, anchorRect, commands, rules } = input
   const holderId = holder.id
   const array = arrayOf(holder)
   const items = { kind: 'target', target: { kind: 'items', nodeId: holderId } } as const
   // A Repeat's own look is its copies': its style rules are the item style rules.
   const ownRules = ruleMenuEntries(t, { kind: 'target', target: { kind: 'node', nodeId: holderId } }, anchorRect, rules)
      .filter(entry => holder.kind === 'grid' || 'type' in entry || entry.label !== t.typstStyleRuleMenu)
   const itemEntries: ContextMenuEntry[] = array === null ? [] : [
      {
         id:       'itemsWhere',
         label:    t.typstMenuItemsWhere,
         icon:     <ListFilter size={ICON} />,
         checked:  rules.visibilityModeOf(items) === 'showWhen',
         onSelect: () => rules.startVisibility(items, 'showWhen', anchorRect),
      },
      { id: 'itemStyle', label: t.typstMenuItemStyle, icon: <Paintbrush size={ICON} />, onSelect: () => rules.startStyleRule(items, anchorRect) },
   ]
   return [
      repeatSubmenu(t, arrayChoiceEntries(input, array, next => commands.setRepeatArray(holderId, next))),
      ...itemEntries,
      ...ownRules,
      { type: 'separator' },
      { id: 'stopRepeat', label: t.typstRepeatStop, icon: <X size={ICON} />, onSelect: () => commands.stopRepeating(holderId) },
   ]
}

/** "For each: {array}" from a node of a template: the holder's own Data in a submenu. */
export function forEachEntry(input: RepeatMenuInput, holder: RepeatHolder): ContextMenuEntry {
   const { t } = input
   const array = arrayOf(holder)
   return {
      type:    'submenu',
      id:      'forEach',
      label:   array === null ? nodeKindLabel(holder, false, t) : t.typstRepeatBracket.replace('{array}', () => array),
      icon:    <Repeat size={ICON} />,
      entries: repeatDataEntries(input, holder),
   }
}

/** Copies per line of a Repeat, 1 to 4, the menu staying open. */
export function copiesPerLineEntry(input: RepeatMenuInput, repeat: RepeatNode): ContextMenuEntry {
   const { t, commands } = input
   const repeatId = repeat.id
   return {
      type:     'segmented',
      label:    t.typstCopiesPerLine,
      value:    String(repeat.columns ?? 1),
      options:  COPIES_PER_LINE.map(count => ({ value: count, label: count })),
      onChange: value => commands.setCopiesPerLine(repeatId, Number(value)),
   }
}

/** The note under the title of a node of a template: every copy changes, and which copy this is. */
export function copyNoteEntries(input: RepeatMenuInput, nodeId: NodeId): ContextMenuEntry[] {
   const status = copyStatusOf(input.document, nodeId, input.copy ?? null)
   return status === null ? [] : [{ type: 'note', label: copyStatusText(status, input.t) }]
}
