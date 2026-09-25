/*
 * What is selected in a rich text element, in the model's units: a character per UTF-16 unit, a line break one,
 * a chip one whatever it shows. The rule builder reads it to set a rule on the chip, or on a span of text that
 * becomes a text range. Reads the live DOM, never writes it.
 */

// -- Utils Imports --
import { domToInlineContent } from '../../inline'

// -- Type Imports --
import type { InlineRun } from '../../../types'
import type { DataPath } from '../model/types'
import type { TextRangeId } from '../model/ruleTypes'

// #########
// # TYPES #
// #########

/** A selection in a rich text: one chip, a span of text (possibly the whole of an existing range), or none. */
export type RichSelection =
   | { kind: 'chip'; offset: number; path: DataPath }
   | { kind: 'text'; start: number; end: number; text: string; range: TextRangeId | null }

// ###########
// # OFFSETS #
// ###########

function isChipElement(node: Node): node is HTMLElement {
   return node.nodeType === Node.ELEMENT_NODE && (node as HTMLElement).dataset.field !== undefined
}

function unitsOf(node: Node): number {
   if (node.nodeType === Node.TEXT_NODE) return node.textContent?.length ?? 0
   if (node.nodeType !== Node.ELEMENT_NODE) return 0
   if (isChipElement(node) || (node as Element).tagName === 'BR') return 1
   let total = 0
   for (const child of Array.from(node.childNodes)) total += unitsOf(child)
   return total
}

/** The units of a rich text element before a boundary point, or null when the point is not inside it. A point
 *  inside a chip stands before it. */
export function unitOffset(host: HTMLElement, container: Node, offset: number): number | null {
   if (!host.contains(container)) return null
   let count = 0
   function visit(node: Node): number | null {
      if (node === container) {
         if (node.nodeType === Node.TEXT_NODE) return count + offset
         const children = Array.from(node.childNodes).slice(0, offset)
         return count + children.reduce((total, child) => total + unitsOf(child), 0)
      }
      if (isChipElement(node) && node.contains(container)) return count
      if (node.nodeType === Node.TEXT_NODE || isChipElement(node) || (node as Element).tagName === 'BR') {
         count += unitsOf(node)
         return null
      }
      for (const child of Array.from(node.childNodes)) {
         const found = visit(child)
         if (found !== null) return found
      }
      return null
   }
   if (container === host) return Array.from(host.childNodes).slice(0, offset).reduce((total, child) => total + unitsOf(child), 0)
   for (const child of Array.from(host.childNodes)) {
      const found = visit(child)
      if (found !== null) return found
   }
   return null
}

/** The runs covering [start, end) of a content, cut at the edges. */
function runsIn(content: readonly InlineRun[], start: number, end: number): InlineRun[] {
   const runs: InlineRun[] = []
   let position = 0
   for (const run of content) {
      const runEnd = position + run.text.length
      if (runEnd > start && position < end) {
         runs.push({ ...run, text: run.text.slice(Math.max(0, start - position), Math.min(run.text.length, end - position)) })
      }
      position = runEnd
   }
   return runs
}

/** What the window's selection holds inside a rich text element, or null when it holds nothing there. */
export function richSelectionIn(host: HTMLElement): RichSelection | null {
   const selection = window.getSelection()
   if (selection === null || selection.rangeCount === 0 || selection.isCollapsed) return null
   const range = selection.getRangeAt(0)
   const start = unitOffset(host, range.startContainer, range.startOffset)
   const end = unitOffset(host, range.endContainer, range.endOffset)
   if (start === null || end === null || end <= start) return null
   const runs = runsIn(domToInlineContent(host), start, end)
   if (runs.length === 1 && runs[0].field !== undefined && end - start === 1) return { kind: 'chip', offset: start, path: runs[0].field }
   const ranges = new Set(runs.map(run => run.range ?? null))
   const text = runs.map(run => (run.field !== undefined ? `{${run.field}}` : run.text)).join('').replace(/\s+/g, ' ').trim()
   return { kind: 'text', start, end, text, range: ranges.size === 1 ? [...ranges][0] : null }
}

/** Selects one chip element whole, as Shift and the arrows would. */
export function selectChipElement(chip: HTMLElement): void {
   const range = document.createRange()
   range.selectNode(chip)
   const selection = window.getSelection()
   selection?.removeAllRanges()
   selection?.addRange(range)
}

/** The offset a chip element sits at in its rich text element. */
export function chipOffsetIn(host: HTMLElement, chip: HTMLElement): number | null {
   const parent = chip.parentNode
   if (parent === null) return null
   return unitOffset(host, parent, Array.from(parent.childNodes).indexOf(chip))
}

