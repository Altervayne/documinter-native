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
import { useTypstInsertion } from './useTypstInsertion'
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
import { isSlotEligible } from '../lib/typst/model/slotSetting'
import { setTableLines } from '../lib/typst/model/tableLines'
import { typstPropertyUndoKind } from '../lib/typst/model/undoKinds'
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

// ########
// # HOOK #
// ########

export function useTypstNodeCommands(): NodeMenuCommands {
   const editing = useTypstEditing()
   // Read when a command needs words or a toast, not before: a surface may run without them.
   const lang = useLang()
   const toast = useToast()
   const insertBlock = useTypstInsertion()
   const shell = useTypstShell()
   const mode = canvasModeOf(editing.templateMode)

   const operationsOf = (nodeId: NodeId) => nodeOperationsOf(editing, lang, toast, nodeId)
   const commitProperty = (nodeId: NodeId, property: string, operation: (document: TypstDocument) => OperationResult, options?: TypstCommitOptions): void => {
      editing.commit(typstPropertyUndoKind(nodeId, property), operation, options)
   }
   const focusName = (nodeId: NodeId): void => {
      editing.focusName(nodeId)
      shell?.revealPanel('block')
   }

   return {
      openEditor: (nodeId, anchorRect) => {
         const node = findNode(editing.document, nodeId)?.node
         const target = node === undefined ? null : windowTargetOf(node)
         if (target !== null) editing.openEditor({ nodeId: target, anchorRect })
      },
      replaceImage: (imageId, anchorRect) => editing.openEditor({ nodeId: imageId, anchorRect }),
      focusName,
      duplicate: nodeId => operationsOf(nodeId)?.duplicate(),
      move: (nodeId, direction) => {
         const operations = operationsOf(nodeId)
         if (direction === 'up') operations?.moveUp()
         else operations?.moveDown()
      },
      remove: (nodeId, select = next => editing.select(next)) => {
         const operations = operationsOf(nodeId)
         if (operations === null) return 'none'
         if (!canDelete(editing.document, nodeId, mode)) {
            if (mode !== 'content' || !isTemplateNode(editing.document, nodeId)) return 'none'
            editing.noteDeleteRefused(nodeId)
            return 'refused'
         }
         const next = selectionAfterRemoval(operations.siblings, operations.location.index)
         operations.remove()
         select(next)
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
      previewRing: nodeId => editing.previewRing(nodeId),
      setImageAlign: (imageId, align) => commitProperty(imageId, 'align', document => updateLeaf(document, imageId, { align })),
      placeItemHere: (nodeId, anchorRect) => insertBlock('placed', { kind: 'anchored', anchorId: nodeId, dx: AT_ANCHOR, dy: AT_ANCHOR }, anchorRect, null),
      setLayer: (itemId, layer) => commitProperty(itemId, 'layer', document => setPlacedLayer(document, itemId, layer)),
      // The page runs the switch: it holds the item's drawn geometry.
      switchPosition: (itemId, to) => editing.requestPosition(itemId, to),
      fitFrame: frameId => commitProperty(frameId, 'fit-frame', document => fitFrameToImage(document, frameId), STRUCTURAL),
      setCellAlign: (cellId, change) => commitProperty(cellId, 'cell-align', document => setCellAlign(document, cellId, change), STRUCTURAL),
      setColumnAlign: (tableId, column, align) => commitProperty(tableId, `columnAlign:${column}`, document => setColumnAlign(document, tableId, column, align)),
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
   }
}
