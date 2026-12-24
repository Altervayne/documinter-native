/*
 * The commands every surface runs on Typst nodes: the node menu (nodeMenuEntries.tsx), the canvas toolbar and the
 * Block panel's fields, so each action has one implementation. Each takes the node it acts on, never the selection
 * at the time it runs, and each is the edit the app already had, with its undo step.
 */

// -- Context Imports --
import { useLang } from '../contexts/LangContext'
import { useToast } from '../contexts/ToastContext'
import { useTypstEditing } from '../contexts/TypstEditingContext'
import { useTypstShell } from '../contexts/typstShell'

// -- Hook Imports --
import { useTableRepeat } from './useTableRepeat'
import { useTypstClipboard } from './useTypstClipboard'
import { useTypstInsertion } from './useTypstInsertion'
import { useTypstRepeatCommands } from './useTypstRepeatCommands'
import { nodeOperationsOf } from './useTypstNodeOperations'

// -- Utils Imports --
import { besideHold, findCanvas } from '../organisms/TypstBlocksPanel/canvasGeometry'
import { newSlotSetting, windowTargetOf } from '../lib/typst/blockPanelSections'
import { canDelete } from '../lib/typst/editPermissions'
import { setColumnAlign } from '../lib/typst/model/bindingOperations'
import { setCellAlign } from '../lib/typst/model/cellAlign'
import { findNode } from '../lib/typst/model/nodeIndex'
import { updateLeaf } from '../lib/typst/model/operations'
import { setSlotKeepingName } from '../lib/typst/model/placedName'
import { fitFrameToImage, setPlacedLayer, setPlacedLock } from '../lib/typst/model/placedOperations'
import { restackPlaced } from '../lib/typst/model/placedStacking'
import { isSlotEligible } from '../lib/typst/model/slotSetting'
import { setTableLines } from '../lib/typst/model/tableLines'
import { insertTableColumn, insertTableRow, removeTableColumn, removeTableRow } from '../lib/typst/model/tableShape'
import { TYPST_STRUCTURE_UNDO_KIND, typstPropertyUndoKind } from '../lib/typst/model/undoKinds'
import { selectionAfterRemoval } from '../lib/typst/nodeDeleteKey'
import { canvasModeOf, isTemplateNode } from '../lib/typst/templateMode'

// -- Type Imports --
import type { TypstCommitOptions } from '../contexts/TypstEditingContext'
import type { NodeMenuCommands } from '../lib/typst/nodeMenuEntries'
import type { NodeId, OperationResult, TypstDocument } from '../lib/typst/model/types'

// #############
// # CONSTANTS #
// #############

const STRUCTURAL: TypstCommitOptions = { coalesce: false }

// A placed item made by Place an item here sits on its anchor.
const AT_ANCHOR = { unit: 'mm', value: 0 } as const

// ###########
// # HELPERS #
// ###########

/** Ends the typing in a text field holding the caret (a table cell in its window), so its text is written before
 *  the rows or columns move under it: a cell keeps its element by index, and would write its old text into the
 *  row that took its place. */
function finishTyping(): void {
   const active = globalThis.document?.activeElement
   if (active instanceof HTMLElement && (active.isContentEditable || active.getAttribute('contenteditable') === 'true')) active.blur()
}

// ########
// # HOOK #
// ########

export function useTypstNodeCommands(): NodeMenuCommands {
   const editing = useTypstEditing()
   // Read when a command needs words or a toast, not before: a surface may run without them.
   const lang = useLang()
   const toast = useToast()
   const insertBlock = useTypstInsertion()
   const tableRepeat = useTableRepeat()
   const repeatCommands = useTypstRepeatCommands()
   const shell = useTypstShell()
   const clipboard = useTypstClipboard()
   const mode = canvasModeOf(editing.templateMode)

   const operationsOf = (nodeId: NodeId) => nodeOperationsOf(editing, lang, toast, nodeId)
   const commitProperty = (nodeId: NodeId, property: string, operation: (document: TypstDocument) => OperationResult, options?: TypstCommitOptions): void => {
      editing.commit(typstPropertyUndoKind(nodeId, property), operation, options)
   }
   const commitShape = (operation: (document: TypstDocument) => OperationResult): void => {
      finishTyping()
      editing.commit(TYPST_STRUCTURE_UNDO_KIND, operation, STRUCTURAL)
   }
   const focusName = (nodeId: NodeId): void => {
      editing.focusName(nodeId)
      shell?.revealPanel('block')
   }

   return {
      ...repeatCommands,
      openEditor: (nodeId, anchorRect) => {
         const node = findNode(editing.document, nodeId)?.node
         const target = node === undefined ? null : windowTargetOf(node)
         if (target !== null) editing.openEditor({ nodeId: target, anchorRect })
      },
      replaceImage: (imageId, anchorRect) => editing.openEditor({ nodeId: imageId, anchorRect }),
      focusName,
      duplicate: nodeId => operationsOf(nodeId)?.duplicate(),
      copy: nodeId => clipboard.copy(nodeId),
      cut: nodeId => clipboard.cut(nodeId),
      paste: place => clipboard.paste(place),
      move: (nodeId, direction) => {
         const operations = operationsOf(nodeId)
         if (direction === 'up') operations?.moveUp()
         else operations?.moveDown()
      },
      remove: (nodeId, select) => {
         const operations = operationsOf(nodeId)
         if (operations === null) return 'none'
         if (!canDelete(editing.document, nodeId, mode)) {
            if (mode !== 'content' || !isTemplateNode(editing.document, nodeId)) return 'none'
            editing.noteDeleteRefused(nodeId)
            return 'refused'
         }
         const next = selectionAfterRemoval(operations.siblings, operations.location.index)
         operations.remove()
         if (select === undefined) editing.select(next)
         else select(next)
         return 'removed'
      },
      insert: (kind, place, anchorRect, beside) => {
         const canvas = findCanvas()
         insertBlock(kind, place, anchorRect, beside === undefined || canvas === null ? null : besideHold(canvas, beside.nodeId, beside.side))
      },
      revealCatalog: () => shell?.requestCatalogSearch(),
      showInStructure: nodeId => {
         if (editing.selectedId !== nodeId) editing.select(nodeId)
         shell?.revealPanel('structure')
      },
      select: nodeId => editing.select(nodeId),
      selectCandidate: (candidate, page) => {
         switch (candidate.kind) {
            case 'node':     return editing.select(candidate.nodeId, page, candidate.copy)
            case 'guide':    return editing.selectGuide({ masterId: candidate.masterId, guideId: candidate.guideId })
            case 'template': return editing.select(null)
         }
      },
      previewRing: nodeId => editing.previewRing(nodeId),
      setImageAlign: (imageId, align) => commitProperty(imageId, 'align', document => updateLeaf(document, imageId, { align })),
      placeItemHere: (nodeId, anchorRect) => insertBlock('placed', { kind: 'anchored', anchorId: nodeId, dx: AT_ANCHOR, dy: AT_ANCHOR }, anchorRect, null),
      setLayer: (itemId, layer) => commitProperty(itemId, 'layer', document => setPlacedLayer(document, itemId, layer)),
      restack: (itemId, step) => commitProperty(itemId, 'restack', document => restackPlaced(document, itemId, step), STRUCTURAL),
      // The page runs the switch: it holds the item's drawn geometry.
      switchPosition: (itemId, to) => editing.requestPosition(itemId, to),
      fitFrame: frameId => commitProperty(frameId, 'fit-frame', document => fitFrameToImage(document, frameId), STRUCTURAL),
      setCellAlign: (cellId, change) => commitProperty(cellId, 'cell-align', document => setCellAlign(document, cellId, change), STRUCTURAL),
      setColumnAlign: (tableId, column, align) => commitProperty(tableId, `columnAlign:${column}`, document => setColumnAlign(document, tableId, column, align)),
      bindFromData: (nodeId, target) => {
         if (editing.selectedId !== nodeId) editing.select(nodeId)
         shell?.revealPanel('block')
         editing.requestBind(target)
      },
      setSlot: (nodeId, on) => {
         const node = findNode(editing.document, nodeId)?.node
         if (node === undefined || !isSlotEligible(node)) return
         const slot = on ? newSlotSetting(editing.document, node, lang.t) : null
         const touched = editing.commit(typstPropertyUndoKind(nodeId, 'slot'), document => setSlotKeepingName(document, nodeId, slot), STRUCTURAL)
         if (on && touched.length > 0) focusName(nodeId)
      },
      setLock: (itemId, lock) => commitProperty(itemId, 'lock', document => setPlacedLock(document, itemId, lock === 'free' ? null : lock)),
      enterTemplate: (masterId, nodeId) => editing.enterTemplate(masterId, nodeId),
      leaveTemplate: () => editing.leaveTemplate(),
      enterLines: tableId => {
         commitProperty(tableId, 'lines', document => setTableLines(document, tableId, 'custom').result, STRUCTURAL)
         editing.enterLines(tableId)
      },
      insertRow: (tableId, at) => commitShape(document => insertTableRow(document, tableId, at)),
      removeRow: (tableId, row) => commitShape(document => removeTableRow(document, tableId, row)),
      insertColumn: (tableId, at) => commitShape(document => insertTableColumn(document, tableId, at, [{ text: lang.t.newColumn }])),
      removeColumn: (tableId, column) => commitShape(document => removeTableColumn(document, tableId, column)),
      repeatTableRow: (tableId, row, array) => tableRepeat.repeatRow(tableId, row, array),
      stopTableRepeat: tableId => tableRepeat.stopRepeating(tableId),
      nestTableItems: (tableId, row, path, column) => tableRepeat.nestItems(tableId, row, path, column),
      stopTableNesting: tableId => tableRepeat.stopNesting(tableId),
   }
}
