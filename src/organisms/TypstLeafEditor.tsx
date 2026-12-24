// -- React Imports --
import { useEffect, useEffectEvent, useRef } from 'react'
import type { CSSProperties, ReactNode } from 'react'

// -- Library Imports --
import { PopAWindowProvider, usePopAWindow } from 'react-pop-a-window'
import { Code, Pencil } from 'lucide-react'

// -- Type Imports --
import type { Block, InlineContent, ListItem } from '../types'
import type { BlockNode, OperationResult, TypstDocument } from '../lib/typst/model/types'
import type { TypstEditorRequest } from '../contexts/TypstEditingContext'
import type { ListItemOperations } from './WysiwygArea/blocks/ListBlock'

// -- Lib Imports --
import * as listItemTree from '../lib/listItemTree'
import { collectLinkableTables, collectTableSources } from '../lib/graphTableData'
import { focusBlockSourceLine } from '../lib/treeNavigation'
import { findNode, walkDocument } from '../lib/typst/model/nodeIndex'
import { enclosingArray } from '../lib/typst/model/pressScope'
import { fieldScopeKindAt } from '../lib/typst/press/fieldPicker'
import { addAsset, insertNodes, updateLeaf, type LeafPatch } from '../lib/typst/model/operations'
import { assetRecordFor, computeAssetKey } from '../lib/typst/model/assetKeys'
import { reportError } from '../lib/errors'
import { leafAsBlock, leafPatchFromBlockPatch } from '../lib/typst/model/leafBlock'
import { TYPST_STRUCTURE_UNDO_KIND, typstPropertyUndoKind } from '../lib/typst/model/undoKinds'
import { typstNodeLabel } from '../lib/typst/nodeLabel'
import { appendTableColumn, appendTableRow, removeLastTableRow } from '../lib/typst/model/tableShape'
import { TYPST_DOCUMENT_LOOK } from '../lib/typst/emitDocument'
import { boundTextColor } from '../lib/typst/press/boundValue'
import { documentAccent, shownStyles, styleColorHex } from '../lib/typst/styles/accent'
import { useTableRowDecoration } from '../hooks/useTableRowDecoration'

// -- Context Imports --
import { useLang } from '../contexts/LangContext'
import { useTypstEditing, useTypstTabState } from '../contexts/TypstEditingContext'
import { DocThemeProvider } from '../contexts/DocThemeContext'
import { DocumentHandlesProvider } from '../contexts/DocumentHandlesContext'
import { DocumentTablesProvider, LinkableTablesProvider } from '../contexts/DocumentTablesContext'

// -- Component Imports --
import { BlockEditorWindow } from '../molecules/BlockEditorWindow'
import { ParagraphBlock } from './WysiwygArea/blocks/ParagraphBlock'
import { CalloutBlock } from './WysiwygArea/blocks/CalloutBlock'
import { QuoteBlock } from './WysiwygArea/blocks/QuoteBlock'
import { CodeBlock } from './WysiwygArea/blocks/CodeBlock'
import { MathBlock } from './WysiwygArea/blocks/MathBlock'
import { GraphBlock } from './WysiwygArea/blocks/GraphBlock'
import { DiagramBlock } from './WysiwygArea/blocks/DiagramBlock'
import { ListBlock } from './WysiwygArea/blocks/ListBlock'
import { ChecklistBlock } from './WysiwygArea/blocks/ChecklistBlock'
import { TableBlock } from './WysiwygArea/blocks/TableBlock'
import { ImageBlock } from './WysiwygArea/blocks/ImageBlock'
import { HrBlock } from './WysiwygArea/blocks/HrBlock'
import { TypstRawSourceEditor } from './TypstRawSourceEditor'
import { TypstTableCellRules } from './TypstTableCellRules'
import './WysiwygArea/doc.css'

// #############
// # CONSTANTS #
// #############

// Kept laid out but out of sight: a block that owns its own editor window still renders its inline preview,
// and only its window should show.
const OFFSCREEN_STYLE: CSSProperties = { position: 'fixed', left: -10000, top: 0, width: 640, visibility: 'hidden', pointerEvents: 'none' }

// #########
// # TYPES #
// #########

interface LeafWindowProps {
   request: TypstEditorRequest
}

// ###########
// # HELPERS #
// ###########

/** Whether a leaf edits in a window of its own (the graph, diagram and image-markup editors). */
function ownsWindow(leaf: BlockNode): boolean {
   return leaf.type === 'graph' || leaf.type === 'diagram' || (leaf.type === 'image' && leaf.imageMarkup !== undefined)
}

function leafBlocks(document: TypstDocument): Block[] {
   const blocks: Block[] = []
   walkDocument(document, ({ node }) => { if (node.kind === 'block') blocks.push(leafAsBlock(node, document.assets)) })
   return blocks
}

// #############
// # COMPONENT #
// #############

/** The editor window of one Typst node, by node id. A leaf is edited by the same block component the
 *  Documint editor uses, with its `patch` and item operations routed through node operations: a leaf with a
 *  window of its own (graph, diagram, image markup) opens that window, any other leaf opens in a block window
 *  around its component. A raw node edits its source in a block window. Closing the window, or the node
 *  leaving the document, closes the editor. The window shows the leaf in the look its page prints in. */
export function TypstLeafEditor() {
   const { editor } = useTypstTabState()
   if (editor === null) return null
   return (
      <PopAWindowProvider key={editor.nodeId} mode="single">
         <LeafWindow request={editor} />
      </PopAWindowProvider>
   )
}

function LeafWindow({ request }: LeafWindowProps) {
   const { t } = useLang()
   const editing = useTypstEditing()
   const editorWindow = usePopAWindow()
   const { nodeId } = request
   const node = findNode(editing.document, nodeId)?.node ?? null
   const isOpen = editorWindow.isOpen(nodeId)
   const { closeEditor } = editing

   // The window coordinator is this editor's own, so opening it once on mount is all it ever needs.
   const openWindow = useEffectEvent(() => editorWindow.open(nodeId))
   useEffect(() => { openWindow() }, [nodeId])

   // Closed by its own close button or Escape, or its node deleted (an undo, a delete elsewhere).
   const hasOpened = useRef(false)
   useEffect(() => {
      if (isOpen) hasOpened.current = true
      else if (hasOpened.current) closeEditor()
   }, [isOpen, closeEditor])
   const isGone = node === null
   useEffect(() => { if (isGone) closeEditor() }, [isGone, closeEditor])

   // A Go to error lands on the failing line of the source the window shows.
   const focusLine = request.focusLine ?? null
   useEffect(() => {
      if (isOpen && focusLine !== null) focusBlockSourceLine(nodeId, focusLine)
   }, [isOpen, focusLine, nodeId])

   if (node === null) return null

   // A leaf inside a Repeat's template reads the items of its array: its chips take that scope.
   const fieldScope = enclosingArray(editing.document, nodeId) ?? undefined
   const fieldScopeKind = fieldScope === undefined ? undefined : fieldScopeKindAt(editing.document, nodeId) ?? undefined
   const styles = shownStyles(editing.document.styles, editing.document.press)
   const frame = (content: ReactNode): ReactNode => (
      <div style={{
         '--doc-accent': documentAccent(styles), background: 'var(--doc-canvas-bg)', borderRadius: 6,
         color: node.kind !== 'block' ? undefined : boundTextColor(editing.document, node, editing.selectedCopy ?? null) ?? (node.color === undefined ? undefined : styleColorHex(styles, node.color)),
      } as CSSProperties}>
         <div className="doc-render" data-block-id={nodeId} data-field-scope={fieldScope} data-field-scope-kind={fieldScopeKind} style={{ padding: '0.75rem 1rem' }}>{content}</div>
      </div>
   )

   if (node.kind === 'raw') {
      if (!isOpen) return null
      return (
         <BlockEditorWindow title={typstNodeLabel(node, t)} icon={<Code size={15} />} anchorRect={request.anchorRect} onClose={() => editorWindow.close()}>
            <TypstRawSourceEditor node={node} />
         </BlockEditorWindow>
      )
   }
   if (node.kind !== 'block') return null

   const block = leafAsBlock(node, editing.document.assets)
   const leafBody = (
      <LeafContexts document={editing.document}>
         <LeafComponent leaf={node} block={block} anchorRect={request.anchorRect} />
      </LeafContexts>
   )

   if (ownsWindow(node)) return <div style={OFFSCREEN_STYLE} aria-hidden="true">{frame(leafBody)}</div>
   if (!isOpen) return null
   return (
      <BlockEditorWindow title={typstNodeLabel(node, t)} icon={<Pencil size={15} />} anchorRect={request.anchorRect} onClose={() => editorWindow.close()}>
         {frame(leafBody)}
      </BlockEditorWindow>
   )
}

/** The document-wide reads the block components expect from the Documint editor: the theme, every anchor
 *  handle, and the tables a graph can read. Only tables that already carry a handle are offered for linking:
 *  giving one a handle would edit another leaf behind the graph's back. */
function LeafContexts({ document, children }: { document: TypstDocument; children: ReactNode }) {
   const blocks = leafBlocks(document)
   const handles = blocks.map(block => block.handle).filter((handle): handle is string => handle !== undefined)
   const linkable = collectLinkableTables([{ id: 'flow', title: '', collapsed: false, blocks }]).filter(table => table.handle !== undefined)
   return (
      <DocumentHandlesProvider handles={handles}>
         <DocumentTablesProvider tables={collectTableSources(blocks)}>
            <LinkableTablesProvider tables={linkable}>
               <DocThemeProvider theme={TYPST_DOCUMENT_LOOK.docTheme}>{children}</DocThemeProvider>
            </LinkableTablesProvider>
         </DocumentTablesProvider>
      </DocumentHandlesProvider>
   )
}

// ###################
// # LEAF COMPONENTS #
// ###################

interface LeafComponentProps {
   leaf:       BlockNode
   block:      Block
   anchorRect: DOMRect
}

/** The leaf's block component, its edits routed to node operations. */
function LeafComponent({ leaf, block, anchorRect }: LeafComponentProps) {
   const { t } = useLang()
   const editing = useTypstEditing()
   const nodeId = leaf.id
   const rowDecoration = useTableRowDecoration(nodeId)

   function commitLeaf(property: string, patch: LeafPatch | ((current: BlockNode) => LeafPatch), coalesce = true): void {
      editing.commit(
         coalesce ? typstPropertyUndoKind(nodeId, property) : TYPST_STRUCTURE_UNDO_KIND,
         document => updateLeaf(document, nodeId, patch),
         { coalesce },
      )
   }

   // A new image comes in as a data URL: its bytes join the asset table under their hash in the same commit
   // that points the leaf at them, so one undo takes both back.
   function patch(partial: Partial<Block>): void {
      const { patch: leafPatch, source } = leafPatchFromBlockPatch(partial)
      const property = Object.keys(partial).sort().join(',')
      if (source === null) {
         commitLeaf(property, leafPatch)
         return
      }
      computeAssetKey(source).then(hash => {
         editing.commit(typstPropertyUndoKind(nodeId, property), document => {
            const withAsset = addAsset(document, hash, assetRecordFor(source))
            const result = updateLeaf(withAsset.document, nodeId, { ...leafPatch, asset: hash })
            return { document: result.document, touched: [nodeId] } satisfies OperationResult
         })
      }).catch(error => reportError('typst.image.insert', error, { documentKind: 'typst', surface: 'block-window' }, { shown: t.imageInsertFailed }))
   }

   function updateItems(update: (items: ListItem[]) => ListItem[], coalesce = false): void {
      commitLeaf('items', current => ({ items: update(current.items ?? []) }), coalesce)
   }

   const itemOps: ListItemOperations = {
      indent:         itemId => updateItems(items => listItemTree.indentListItem(items, itemId)),
      unindent:       itemId => updateItems(items => listItemTree.unindentListItem(items, itemId)),
      insertAfter:    (afterItemId, newItem) => updateItems(items => listItemTree.insertListItemAfter(items, afterItemId, newItem)),
      remove:         itemId => updateItems(items => listItemTree.removeListItemById(items, itemId)),
      updateRichText: (itemId, richText: InlineContent) => updateItems(items => listItemTree.updateListItemRichText(items, itemId, richText), true),
      reorder:        (parentItemId, oldIndex, newIndex) => updateItems(items => listItemTree.reorderListItemsUnderParent(items, parentItemId, oldIndex, newIndex)),
      toggle:         itemId => updateItems(items => listItemTree.mutateListItem(items, itemId, item => ({ ...item, checked: !item.checked }))),
   }

   function addListItem(): void {
      const item: ListItem = { id: crypto.randomUUID(), richText: [{ text: t.newItem }], children: [] }
      updateItems(items => [...items, item])
   }

   // Row and column edits go through the table shape operations, so row bindings, column alignment and cell
   // rules follow the rows and columns they index.
   function addTableRow(): void {
      editing.commit(TYPST_STRUCTURE_UNDO_KIND, document => appendTableRow(document, nodeId), { coalesce: false })
   }

   function removeTableRow(): void {
      editing.commit(TYPST_STRUCTURE_UNDO_KIND, document => removeLastTableRow(document, nodeId), { coalesce: false })
   }

   function addTableColumn(): void {
      editing.commit(TYPST_STRUCTURE_UNDO_KIND, document => appendTableColumn(document, nodeId, [{ text: t.newColumn }]), { coalesce: false })
   }

   // A block built by the editor (a chart made from a table) lands right after this leaf, in the same list.
   function insertBlockAfter(newBlock: Block): void {
      if (newBlock.type === 'container') return
      const { src: _src, left: _left, right: _right, ratio: _ratio, paragraphFragment: _fragment, spaceAbove: _above, spaceBelow: _below, type, ...fields } = newBlock
      const inserted: BlockNode = { kind: 'block', ...fields, type }
      editing.commit(TYPST_STRUCTURE_UNDO_KIND, document => {
         const location = findNode(document, nodeId)
         return location === null ? { document, touched: [] } : insertNodes(document, location.parent, location.index + 1, [inserted])
      }, { coalesce: false })
   }

   switch (block.type) {
      case 'p':
      case 'h2':
      case 'h3':
      case 'h4':      return <ParagraphBlock block={block} patch={patch} />
      case 'callout': return <CalloutBlock block={block} patch={patch} hideStylePicker />
      case 'quote':   return <QuoteBlock block={block} patch={patch} />
      case 'code':    return <CodeBlock block={block} patch={patch} />
      case 'math':    return <MathBlock block={block} patch={patch} />
      case 'graph':   return <GraphBlock block={block} patch={patch} onInsertBlockAfter={insertBlockAfter} />
      case 'diagram': return <DiagramBlock block={block} patch={patch} initialAnchorRect={anchorRect} />
      case 'list':    return <ListBlock block={block} itemOps={itemOps} onAddItem={addListItem} patch={patch} />
      case 'checklist': return <ChecklistBlock block={block} itemOps={itemOps} onAddItem={addListItem} />
      case 'table':
         return (
            <TypstTableCellRules tableId={nodeId}>
               <TableBlock block={block} patch={patch} onAddRow={addTableRow} onAddCol={addTableColumn} onRemoveRow={removeTableRow} onInsertBlockAfter={insertBlockAfter} rowDecoration={rowDecoration} showsHeader={leaf.headerRow !== false} />
            </TypstTableCellRules>
         )
      case 'image':   return <ImageBlock block={block} patch={patch} initialAnchorRect={anchorRect} />
      case 'hr':      return <HrBlock block={block} patch={patch} />
      case 'container': return null
   }
}
