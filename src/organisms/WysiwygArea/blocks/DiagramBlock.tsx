/*
 * The diagram block: inline it shows the read-only rendered SVG (doc-themed) plus a hover Edit pill;
 * node + edge editing lives in a floating, non-modal BlockEditorWindow (app chrome, --color-*). Draft
 * mirrors the graph + image-markup blocks: a `working` spec (also in `workingRef` so pointer handlers
 * read it mid-drag) drafts on live drag, commits on discrete actions via patch({ diagram }). The inline
 * block renders live `working`, so it updates behind the window. Deleting a node cascades to its edges.
 */

// -- React Imports --
import { useEffect, useRef, useState } from 'react'
import type React from 'react'

// -- Library Imports --
import {
   Workflow, Pencil, ZoomIn, ZoomOut, Maximize, Copy, Trash2,
   AlignHorizontalJustifyStart, AlignHorizontalJustifyCenter, AlignHorizontalJustifyEnd,
   AlignVerticalJustifyStart, AlignVerticalJustifyCenter, AlignVerticalJustifyEnd,
   AlignHorizontalSpaceAround, AlignVerticalSpaceAround,
} from 'lucide-react'

// -- Library / Hook Imports --
import { renderDiagramToSvg, LIGHT_DIAGRAM_THEME, DARK_DIAGRAM_THEME } from '../../../lib/diagram'
import {
   createNode, addNode, duplicateNode, removeNode, resizeNode, updateNodeLabel, updateNodeStyle,
   setNode, hitTestNode, hitTestNodeHandle, findNode, computeEditorCanvas,
   nodeBox, roundUnit, computeAlignmentSnaps, computeResizeSnaps, zoomViewToward, fitViewToContent,
   viewportViewBox, frameFromContainer, clampCanvasHeight, CANVAS_DEFAULT_HEIGHT,
   IDENTITY_VIEW_TRANSFORM, NODE_HANDLE_HIT_TOLERANCE,
   createEdge, addEdge, deleteEdge, findEdge, updateEdgeLabel, updateEdgeStyle,
   hitTestEdge, hitTestPort, PORT_HIT_TOLERANCE, PORT_GAP,
} from '../../../lib/diagram/edit'
import type {
   DiagramViewBox, NodeResizeHandle, NodeStylePatch, EdgeStylePatch, ViewTransform, AlignmentGuide,
   NodeBox,
} from '../../../lib/diagram/edit'
import {
   computeSpacingSnaps, nodesInRect, alignNodes, distributeNodes, translateNodes,
} from '../../../lib/diagram/align'
import type { SpacingBadge, AlignAxis, DistributeAxis, Rect } from '../../../lib/diagram/align'
import { edgePolyline, intersectNodeBoundary } from '../../../lib/diagram/geometry'
import type { Point } from '../../../lib/diagram/geometry'
import { ShapePalette } from '../../../molecules/ShapePalette'
import { DiagramInspector } from '../../../molecules/DiagramInspector'
import { DiagramCanvas } from '../../../molecules/DiagramCanvas'
import { ContextMenu } from '../../../molecules/ContextMenu'
import type { ContextMenuEntry } from '../../../molecules/ContextMenu'
import type { CanvasPointerInfo } from '../../../molecules/DiagramCanvas'
import { BlockEditorWindow } from '../../../molecules/BlockEditorWindow'
import { usePopAWindow } from 'react-pop-a-window'
import { useDocTheme } from '../../../contexts/DocThemeContext'
import { useLang } from '../../../contexts/LangContext'
import type { T } from '../../../lib/i18n'

// -- Type Imports --
import type { Block } from '../../../types'
import type { DiagramSpec, NodeShape } from '../../../lib/diagram'

// #############
// # CONSTANTS #
// #############

/** A safe fallback so the editor never operates on an undefined spec (mkBlock always sets one). */
const FALLBACK_SPEC: DiagramSpec = { nodes: [], edges: [], options: {} }

/** Per-node cascade offset (diagram units) so successively-added nodes don't stack exactly. */
const ADD_CASCADE_STEP = 16
const ADD_CASCADE_WRAP = 6

/** How far (diagram units) a duplicated node is nudged from its source, so it lands clear of the original. */
const DUPLICATE_OFFSET = 20

/** Zoom multipliers: a click of the +/- buttons, and one scroll-wheel notch. */
const ZOOM_BUTTON_STEP = 1.25
const WHEEL_ZOOM_STEP = 1.1

/** Alignment snap threshold in SCREEN pixels (converted to diagram units through the live zoom). */
const SNAP_THRESHOLD_PX = 7

/** How near (SCREEN pixels, converted through the live zoom) a click must be to an edge to select it. */
const EDGE_HIT_THRESHOLD_PX = 8

/** Arrow-key nudge amounts (diagram units): a plain tap, and the larger Shift+arrow step. */
const NUDGE_STEP = 1
const NUDGE_LARGE_STEP = 10

/** Which diagram-unit direction each arrow key nudges the whole selection. */
const ARROW_NUDGE: Record<string, { x: number; y: number }> = {
   ArrowLeft:  { x: -1, y:  0 },
   ArrowRight: { x:  1, y:  0 },
   ArrowUp:    { x:  0, y: -1 },
   ArrowDown:  { x:  0, y:  1 },
}

// ###########
// # HELPERS #
// ###########

/** The single node id when exactly one is selected, else null (resize / ports / inspector gate). */
function onlySelected(ids: ReadonlySet<string>): string | null {
   if (ids.size !== 1) return null
   return ids.values().next().value ?? null
}

/** The bounding box (x / y / width / height) enclosing every box in `boxes`; empty gives a zero box. */
function unionBox(boxes: NodeBox[]): NodeBox {
   let minX = Infinity
   let minY = Infinity
   let maxX = -Infinity
   let maxY = -Infinity
   for (const box of boxes) {
      if (box.x < minX) minX = box.x
      if (box.y < minY) minY = box.y
      if (box.x + box.width  > maxX) maxX = box.x + box.width
      if (box.y + box.height > maxY) maxY = box.y + box.height
   }
   if (boxes.length === 0) return { x: 0, y: 0, width: 0, height: 0 }
   return { x: minX, y: minY, width: maxX - minX, height: maxY - minY }
}

/**
 * Override the renderer output's root viewBox so the editor draws through its current viewport instead
 * of the renderer's autofit box. Editor-only + ephemeral; the read-only/export SVG keeps autofit, so
 * serialization stays byte-identical. Nodes draw at absolute coords, so this is the pan/zoom itself.
 */
function overrideSvgViewBox(svgMarkup: string, viewBox: DiagramViewBox): string {
   const value = `${viewBox.minX} ${viewBox.minY} ${viewBox.width} ${viewBox.height}`
   return svgMarkup.replace(/viewBox="[^"]*"/, `viewBox="${value}"`)
}

/** An edge's drawn polyline for the selection highlight, reusing the shared edgePolyline so it tracks
 *  exactly what the renderer draws. Null when no edge is selected or an endpoint node is missing. */
function edgePolylineFor(spec: DiagramSpec, edge: DiagramSpec['edges'][number] | null): Point[] | null {
   if (!edge) return null
   const fromNode = findNode(spec, edge.from)
   const toNode = findNode(spec, edge.to)
   if (!fromNode || !toNode) return null
   return edgePolyline(edge, fromNode, toNode)
}

// #########
// # TYPES #
// #########

interface DiagramBlockProps {
   block:     Block
   patch:     (partial: Partial<Block>) => void
   readOnly?: boolean
   /** Where the editor window opens when something outside the block opens it (the Typst leaf editor);
    *  the block's own Edit button measures the block instead. */
   initialAnchorRect?: DOMRect
}

/** A live pointer-drag session, kept in a ref (mutating it must not re-render). */
type Interaction =
   | { mode: 'move';    ids: ReadonlySet<string>; start: Point; originNodes: DiagramSpec['nodes'] }
   | { mode: 'resize';  id: string; handle: NodeResizeHandle }
   | { mode: 'connect'; from: string }
   | { mode: 'pan';     startFrame: Point; startView: ViewTransform }
   | { mode: 'marquee'; startPoint: Point; additive: boolean; baseIds: ReadonlySet<string> }

// #############
// # COMPONENT #
// #############

export function DiagramBlock({ block, patch, readOnly, initialAnchorRect }: DiagramBlockProps) {
   const { t }          = useLang()
   const docTheme       = useDocTheme()
   const diagramTheme   = docTheme === 'dark' ? DARK_DIAGRAM_THEME : LIGHT_DIAGRAM_THEME
   const editorWindow   = usePopAWindow()
   const isEditing      = !readOnly && editorWindow.isOpen(block.id)

   // Draft state: a working spec + refs so pointer handlers stay stale-closure-free mid-drag.
   const [working, setWorking] = useState<DiagramSpec>(block.diagram ?? FALLBACK_SPEC)
   const workingRef = useRef(working)
   const editing = useRef(false)
   const patchRef = useRef(patch)
   useEffect(() => { patchRef.current = patch })

   // Node selection is a SET (marquee / shift-click holds several); edge selection stays single. The
   // two are mutually exclusive so the inspector shows exactly one context. Ref mirrors for mid-drag.
   const [selectedIds, setSelectedIds] = useState<ReadonlySet<string>>(() => new Set())
   const selectedIdsRef = useRef<ReadonlySet<string>>(selectedIds)
   const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null)
   const selectedEdgeIdRef = useRef<string | null>(null)
   const [editingLabelId, setEditingLabelId] = useState<string | null>(null)
   const editingLabelIdRef = useRef<string | null>(null)

   // The hovered node (its ports show) + the live edge-connect drag (source node + preview cursor).
   const [hoveredId, setHoveredId] = useState<string | null>(null)
   const hoveredIdRef = useRef<string | null>(null)
   const [connectFromId, setConnectFromId] = useState<string | null>(null)
   const [connectCursor, setConnectCursor] = useState<Point | null>(null)
   const connectCursorRef = useRef<Point | null>(null)

   const [outputHovered, setOutputHovered] = useState(false)
   const [interacting, setInteracting] = useState(false)

   // The open node context menu (right-click on a node), at cursor client coords, or null.
   const [nodeMenu, setNodeMenu] = useState<{ x: number; y: number } | null>(null)

   const rootRef = useRef<HTMLDivElement>(null)
   const interactionRef = useRef<Interaction | null>(null)
   const [anchorRect, setAnchorRect] = useState<DOMRect>(() => initialAnchorRect ?? new DOMRect())

   // The fixed editor canvas extent (diagram units), captured on open so the coordinate frame stays
   // stable while nodes are dragged (unlike the read-only block, which autofits).
   const [editorCanvas, setEditorCanvas] = useState<{ width: number; height: number }>(
      () => computeEditorCanvas(block.diagram ?? FALLBACK_SPEC),
   )

   // Ephemeral view transform (zoom + pan) on TOP of the fixed frame, reset on window open.
   const [view, setView] = useState<ViewTransform>(IDENTITY_VIEW_TRANSFORM)
   const [alignmentGuides, setAlignmentGuides] = useState<AlignmentGuide[]>([])

   // Equal-gap distance ticks, shown alongside the alignment guides while a group drags.
   const [spacingBadges, setSpacingBadges] = useState<SpacingBadge[]>([])

   // The live marquee rectangle (diagram units, size may go negative when dragged up-left), or null.
   // Mirrored in a ref so pointer-up reads the final rect synchronously.
   const [marqueeRect, setMarqueeRectState] = useState<Rect | null>(null)
   const marqueeRectRef = useRef<Rect | null>(null)
   function setMarqueeRect(rect: Rect | null): void {
      marqueeRectRef.current = rect
      setMarqueeRectState(rect)
   }

   // While Space is held, an empty-canvas drag PANS instead of drawing a marquee (cursor reads "grab").
   const [spaceHeld, setSpaceHeld] = useState(false)
   const spaceHeldRef = useRef(false)

   // The user-resizable canvas height (screen px) + the measured container size. The frame aspect is
   // derived from the container (see `currentFrame`), so a taller canvas gives a taller viewport.
   const [canvasHeight, setCanvasHeight] = useState<number>(CANVAS_DEFAULT_HEIGHT)
   const [containerSize, setContainerSize] = useState<{ width: number; height: number }>({ width: 0, height: 0 })
   const resizeStartRef = useRef<{ pointerY: number; height: number } | null>(null)

   // External changes (undo, tab switch, load) sync in only when not actively editing.
   useEffect(() => {
      if (!editing.current) {
         const next = block.diagram ?? FALLBACK_SPEC
         workingRef.current = next
         setWorking(next)
      }
   }, [block.diagram])

   // ============
   //  Draft / commit levers
   // ============
   function setBoth(next: DiagramSpec): void {
      workingRef.current = next
      setWorking(next)
   }
   function draft(next: DiagramSpec): void {
      editing.current = true
      setBoth(next)
   }
   function commit(next: DiagramSpec): void {
      editing.current = false
      setBoth(next)
      patchRef.current({ diagram: next })
   }
   /**
    * Persist any pending inspector-field label draft. Called on the field's blur AND, critically, at the
    * top of a canvas pointer-down and on window close: a click that changes the selection unmounts the
    * field and swallows its blur, which would otherwise discard the in-flight draft. No-op when nothing
    * is pending (`editing.current` is true exactly then; a drag ends by committing on pointer-up).
    */
   function flushPendingEdit(): void {
      if (editing.current) commit(workingRef.current)
   }
   // Route every node-selection change through here so the ref mirror + the edge-clear stay in lockstep.
   function selectNodes(ids: ReadonlySet<string>): void {
      selectedIdsRef.current = ids
      setSelectedIds(ids)
      selectedEdgeIdRef.current = null
      setSelectedEdgeId(null)
   }
   /** Select exactly this one node (a plain click replaces the whole set). */
   function selectSingleNode(id: string): void {
      selectNodes(new Set([id]))
   }
   /** Toggle a node in / out of the current selection (a shift-click). */
   function toggleNodeInSelection(id: string): void {
      const next = new Set(selectedIdsRef.current)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      selectNodes(next)
   }
   /** Clear the node selection (click on empty canvas / after a delete). */
   function clearNodeSelection(): void {
      selectNodes(new Set())
   }
   function selectEdge(id: string | null): void {
      selectedEdgeIdRef.current = id
      setSelectedEdgeId(id)
      selectedIdsRef.current = new Set()
      setSelectedIds(new Set())
   }
   function setHovered(id: string | null): void {
      hoveredIdRef.current = id
      setHoveredId(id)
   }
   function setEditingLabel(id: string | null): void {
      editingLabelIdRef.current = id
      setEditingLabelId(id)
   }

   function openEditorWindow(): void {
      setAnchorRect(rootRef.current?.getBoundingClientRect() ?? new DOMRect())
      setEditorCanvas(computeEditorCanvas(workingRef.current))
      setView(IDENTITY_VIEW_TRANSFORM)
      setNodeMenu(null)
      setHovered(null)
      setConnectFromId(null)
      setConnectCursor(null)
      connectCursorRef.current = null
      setSpacingBadges([])
      setMarqueeRect(null)
      spaceHeldRef.current = false
      setSpaceHeld(false)
      editorWindow.open(block.id)
   }

   /** Cancel any in-flight edge-connect drag + clear its preview state. */
   function endConnect(): void {
      setConnectFromId(null)
      setConnectCursor(null)
      connectCursorRef.current = null
   }

   // ============
   //  Canvas frame + height resize
   // ============
   // The fixed reference frame: `editorCanvas.width` is the stable scale-1 horizontal extent; the height
   // is derived so the frame aspect matches the measured container (content extent when unmeasured).
   function currentFrame(): DiagramViewBox {
      if (containerSize.width > 0 && containerSize.height > 0) {
         return frameFromContainer(editorCanvas.width, containerSize.width, containerSize.height)
      }
      return { minX: 0, minY: 0, width: editorCanvas.width, height: editorCanvas.height }
   }
   function handleContainerResize(size: { width: number; height: number }): void {
      setContainerSize(previous =>
         Math.abs(previous.width - size.width) < 0.5 && Math.abs(previous.height - size.height) < 0.5
            ? previous : size)
   }
   function onCanvasResizeStart(event: React.PointerEvent): void {
      resizeStartRef.current = { pointerY: event.clientY, height: canvasHeight }
      event.currentTarget.setPointerCapture(event.pointerId)
      event.preventDefault()
   }
   function onCanvasResizeMove(event: React.PointerEvent): void {
      const start = resizeStartRef.current
      if (!start) return
      setCanvasHeight(clampCanvasHeight(start.height + (event.clientY - start.pointerY)))
   }
   function onCanvasResizeEnd(event: React.PointerEvent): void {
      if (!resizeStartRef.current) return
      resizeStartRef.current = null
      if (event.currentTarget.hasPointerCapture?.(event.pointerId)) {
         event.currentTarget.releasePointerCapture(event.pointerId)
      }
   }

   // ============
   //  Zoom / pan levers
   // ============
   function zoomBy(factor: number): void {
      // Zoom toward the frame center (the +/- buttons have no cursor to zoom toward).
      const frame = currentFrame()
      const center: Point = { x: frame.width / 2, y: frame.height / 2 }
      setView(current => zoomViewToward(current, center, current.scale * factor))
   }
   function handleWheelZoom(viewCursor: Point, deltaY: number): void {
      const factor = deltaY < 0 ? WHEEL_ZOOM_STEP : 1 / WHEEL_ZOOM_STEP
      setView(current => zoomViewToward(current, viewCursor, current.scale * factor))
   }
   function handleFitView(): void {
      setView(fitViewToContent(workingRef.current, currentFrame()))
   }

   // ============
   //  Add a node
   // ============
   function handleAddShape(shape: NodeShape): void {
      const current = workingRef.current
      const cascade = (current.nodes.length % ADD_CASCADE_WRAP) * ADD_CASCADE_STEP
      // Place at the center of what's CURRENTLY visible, so it lands in view at any zoom/pan/height.
      const visible = viewportViewBox(currentFrame(), view)
      const center: Point = {
         x: visible.minX + visible.width / 2 + cascade,
         y: visible.minY + visible.height / 2 + cascade,
      }
      const id = crypto.randomUUID()
      selectSingleNode(id)
      commit(addNode(current, createNode(shape, center, t.diagramDefaultNodeLabel, id)))
   }

   // ============
   //  Duplicate + the right-click node context menu
   // ============
   function duplicateSelectedNode(): void {
      const id = onlySelected(selectedIdsRef.current)
      if (!id) return
      const node = findNode(workingRef.current, id)
      if (!node) return
      const newId = crypto.randomUUID()
      selectSingleNode(newId)
      commit(addNode(workingRef.current, duplicateNode(node, () => newId, DUPLICATE_OFFSET)))
   }

   // Right-click a node selects it and opens the node menu; an empty-canvas right-click falls through
   // to the native menu.
   function onCanvasContextMenu(point: Point, event: React.MouseEvent): void {
      const hit = hitTestNode(workingRef.current, point)
      if (!hit) return
      event.preventDefault()
      flushPendingEdit()
      selectSingleNode(hit.id)
      setEditingLabel(null)
      setNodeMenu({ x: event.clientX, y: event.clientY })
   }

   function nodeMenuEntries(): ContextMenuEntry[] {
      return [
         { label: t.diagramDuplicateNode, icon: <Copy size={14} />, onSelect: duplicateSelectedNode },
         { type: 'separator' },
         { label: t.diagramDeleteNode, icon: <Trash2 size={14} />, danger: true, onSelect: handleDeleteSelected },
      ]
   }

   // ============
   //  Canvas pointer interactions (info arrives already mapped through the current zoom/pan)
   // ============
   function onCanvasPointerDown(info: CanvasPointerInfo, event: React.PointerEvent): void {
      // Persist any pending label draft BEFORE this click can change the selection and swallow its blur.
      flushPendingEdit()

      const current = workingRef.current
      const point = info.diagramPoint

      // (1) A press on a handle of the SINGLE selected node begins a resize (handles exist only then).
      // The grab tolerance widens as we zoom OUT so the handles stay grabbable on screen.
      const onlyId = onlySelected(selectedIdsRef.current)
      const selected = onlyId ? findNode(current, onlyId) : null
      if (selected) {
         const handle = hitTestNodeHandle(selected, point, NODE_HANDLE_HIT_TOLERANCE / view.scale)
         if (handle) {
            interactionRef.current = { mode: 'resize', id: selected.id, handle }
            event.currentTarget.setPointerCapture(event.pointerId)
            setInteracting(true)
            return
         }
      }

      // (2) A press on a port of the hovered node begins an edge-CONNECT drag (ports sit just outside
      // the border, so this never shadows a body move). Tolerance scales with zoom.
      const hovered = hoveredIdRef.current ? findNode(current, hoveredIdRef.current) : null
      if (hovered && hitTestPort(hovered, point, PORT_HIT_TOLERANCE / view.scale)) {
         interactionRef.current = { mode: 'connect', from: hovered.id }
         setConnectFromId(hovered.id)
         setConnectCursor(point)
         connectCursorRef.current = point
         event.currentTarget.setPointerCapture(event.pointerId)
         setInteracting(true)
         return
      }

      // (3) A node body hit. A shift-click toggles it in / out of the set (no move). Otherwise a hit
      // inside the selection group-moves the whole set; a hit outside it first selects just that node.
      const hit = hitTestNode(current, point)
      if (hit) {
         if (event.shiftKey) {
            toggleNodeInSelection(hit.id)
            return
         }
         let ids = selectedIdsRef.current
         if (!ids.has(hit.id)) {
            ids = new Set([hit.id])
            selectNodes(ids)
         }
         interactionRef.current = { mode: 'move', ids, start: point, originNodes: current.nodes }
         event.currentTarget.setPointerCapture(event.pointerId)
         setInteracting(true)
         return
      }

      // (4) Off every node: an edge close enough to the click selects it (waypoints honored by hitTestEdge).
      const edgeHit = hitTestEdge(current, point, EDGE_HIT_THRESHOLD_PX / info.pixelsPerDiagramUnit)
      if (edgeHit) {
         selectEdge(edgeHit.id)
         setEditingLabel(null)
         return
      }

      // (5) The empty background. Space held OR middle mouse begins a PAN; otherwise a MARQUEE (resolved
      // on pointer-up, so a plain click just clears the set).
      if (spaceHeldRef.current || event.button === 1) {
         event.preventDefault()
         interactionRef.current = { mode: 'pan', startFrame: info.framePoint, startView: view }
         event.currentTarget.setPointerCapture(event.pointerId)
         setInteracting(true)
         return
      }
      interactionRef.current = {
         mode: 'marquee', startPoint: point, additive: event.shiftKey, baseIds: selectedIdsRef.current,
      }
      setMarqueeRect({ x: point.x, y: point.y, width: 0, height: 0 })
      event.currentTarget.setPointerCapture(event.pointerId)
      setInteracting(true)
   }

   function onCanvasPointerMove(info: CanvasPointerInfo): void {
      const interaction = interactionRef.current
      const current = workingRef.current

      // No active drag: track the hovered node so its ports show. A generous tolerance (covering the
      // port ring just outside the border) keeps it hovered while the pointer reaches out to a port.
      if (!interaction) {
         const hovered = hitTestNode(current, info.diagramPoint, PORT_GAP + PORT_HIT_TOLERANCE)
         setHovered(hovered ? hovered.id : null)
         return
      }

      if (interaction.mode === 'connect') {
         setConnectCursor(info.diagramPoint)
         connectCursorRef.current = info.diagramPoint
         return
      }

      if (interaction.mode === 'pan') {
         // Pan by the view-space delta (transform-independent), applied to the view captured at start.
         setView({
            scale:      interaction.startView.scale,
            translateX: interaction.startView.translateX + (info.framePoint.x - interaction.startFrame.x),
            translateY: interaction.startView.translateY + (info.framePoint.y - interaction.startFrame.y),
         })
         return
      }

      if (interaction.mode === 'marquee') {
         const point = info.diagramPoint
         setMarqueeRect({
            x:      interaction.startPoint.x,
            y:      interaction.startPoint.y,
            width:  point.x - interaction.startPoint.x,
            height: point.y - interaction.startPoint.y,
         })
         return
      }

      if (interaction.mode === 'move') {
         const point = info.diagramPoint
         const deltaX = point.x - interaction.start.x
         const deltaY = point.y - interaction.start.y
         // Move the WHOLE selection from the ORIGIN nodes (captured at drag start), never accumulating.
         const movedNodes = translateNodes(interaction.originNodes, interaction.ids, deltaX, deltaY)

         // Alt held bypasses all snapping: free placement, no guides / badges.
         if (info.altKey) {
            setAlignmentGuides([])
            setSpacingBadges([])
            draft({ ...current, nodes: movedNodes })
            return
         }

         // Probe the selection's bounding box against the NON-selected nodes: run alignment (edge/center)
         // and spacing (equal-gap) snaps, apply alignment per axis if present else spacing, then shift
         // the whole group by the per-axis delta (members keep their relative offsets).
         const groupBox = unionBox(movedNodes.filter(node => interaction.ids.has(node.id)).map(nodeBox))
         const otherBoxes = movedNodes.filter(node => !interaction.ids.has(node.id)).map(nodeBox)
         const threshold = SNAP_THRESHOLD_PX / info.pixelsPerDiagramUnit
         const align = computeAlignmentSnaps(groupBox, otherBoxes, threshold)
         const spacing = computeSpacingSnaps(groupBox, otherBoxes, threshold)
         const snapX = align.snapX ?? spacing.snapX
         const snapY = align.snapY ?? spacing.snapY
         const shiftX = snapX !== undefined ? roundUnit(snapX) - groupBox.x : 0
         const shiftY = snapY !== undefined ? roundUnit(snapY) - groupBox.y : 0
         const snappedNodes = shiftX !== 0 || shiftY !== 0
            ? translateNodes(movedNodes, interaction.ids, shiftX, shiftY)
            : movedNodes
         // Drop the spacing badges for an axis alignment took, so the chrome never shows an overridden gap.
         const shownBadges = spacing.spacingBadges.filter(badge =>
            badge.orientation === 'horizontal' ? align.snapX === undefined : align.snapY === undefined)
         setAlignmentGuides(align.guides)
         setSpacingBadges(shownBadges)
         draft({ ...current, nodes: snappedNodes })
      } else if (interaction.mode === 'resize') {
         // Snap the MOVING edge(s) (per the active handle) to neighbor edges/centers, holding the pinned edge.
         const resized = resizeNode(current, interaction.id, interaction.handle, info.diagramPoint)
         const resizedNode = findNode(resized, interaction.id)
         if (!resizedNode) return
         const others = current.nodes.filter(other => other.id !== interaction.id).map(nodeBox)
         const threshold = SNAP_THRESHOLD_PX / info.pixelsPerDiagramUnit
         const snap = computeResizeSnaps(nodeBox(resizedNode), interaction.handle, others, threshold)
         setAlignmentGuides(snap.guides)
         draft(setNode(current, {
            ...resizedNode,
            x:      roundUnit(snap.rect.x),
            y:      roundUnit(snap.rect.y),
            width:  roundUnit(snap.rect.width),
            height: roundUnit(snap.rect.height),
         }))
      }
   }

   function onCanvasPointerUp(event: React.PointerEvent): void {
      const interaction = interactionRef.current
      interactionRef.current = null
      setAlignmentGuides([])
      setSpacingBadges([])
      if (!interaction) { setMarqueeRect(null); return }
      if (event.currentTarget.hasPointerCapture?.(event.pointerId)) {
         event.currentTarget.releasePointerCapture(event.pointerId)
      }
      setInteracting(false)

      // A marquee resolves to the nodes it intersected; Shift at start UNIONs with the prior selection,
      // else replaces it. A zero-ish drag grabs nothing, so a plain click clears the selection.
      if (interaction.mode === 'marquee') {
         const rect = marqueeRectRef.current
         setMarqueeRect(null)
         if (rect) {
            const hitIds = nodesInRect(workingRef.current.nodes, rect)
            const next = interaction.additive
               ? new Set([...interaction.baseIds, ...hitIds])
               : new Set(hitIds)
            selectNodes(next)
         }
         return
      }

      // A connect drag commits a new edge if released over a DIFFERENT node; else it cancels.
      if (interaction.mode === 'connect') {
         const dropPoint = connectCursorRef.current
         endConnect()
         if (dropPoint) {
            const target = hitTestNode(workingRef.current, dropPoint)
            if (target && target.id !== interaction.from) {
               const id = crypto.randomUUID()
               const next = addEdge(workingRef.current, createEdge(interaction.from, target.id, id))
               selectEdge(id)
               commit(next)
            }
         }
         return
      }

      // Persist only if the drag drafted: a select-click / pan sets an interaction but never drafts, so
      // committing here would spray a no-op undo entry.
      if (editing.current) commit(workingRef.current)
   }

   // Double-click a node to edit its label in place.
   function onCanvasDoubleClick(point: Point): void {
      const hit = hitTestNode(workingRef.current, point)
      if (hit) {
         selectSingleNode(hit.id)
         setEditingLabel(hit.id)
      }
   }

   function commitLabelEdit(value: string): void {
      const id = editingLabelIdRef.current
      setEditingLabel(null)
      if (!id) return
      if (!findNode(workingRef.current, id)) return
      commit(updateNodeLabel(workingRef.current, id, value))
   }

   // ============
   //  Inspector levers
   // ============
   // Label fields draft LIVE into `working` on each keystroke, so the text is never trapped in an
   // about-to-unmount field; the document write happens via flushPendingEdit.
   function handleLabelDraft(value: string): void {
      const id = onlySelected(selectedIdsRef.current)
      if (!id || !findNode(workingRef.current, id)) return
      draft(updateNodeLabel(workingRef.current, id, value))
   }
   function handleStyleChange(stylePatch: NodeStylePatch): void {
      const id = onlySelected(selectedIdsRef.current)
      if (!id || !findNode(workingRef.current, id)) return
      commit(updateNodeStyle(workingRef.current, id, stylePatch))
   }
   /** Delete every selected node (each cascades its incident edges via removeNode). */
   function handleDeleteSelected(): void {
      const ids = selectedIdsRef.current
      if (ids.size === 0) return
      let next = workingRef.current
      for (const id of ids) next = removeNode(next, id)
      clearNodeSelection()
      setEditingLabel(null)
      commit(next)
   }

   // ============
   //  Align / distribute (whole selection, one undo entry per action)
   // ============
   function applyAlign(alignment: AlignAxis): void {
      const nodes = alignNodes(workingRef.current.nodes, selectedIdsRef.current, alignment)
      commit({ ...workingRef.current, nodes })
   }
   function applyDistribute(axis: DistributeAxis): void {
      const nodes = distributeNodes(workingRef.current.nodes, selectedIdsRef.current, axis)
      commit({ ...workingRef.current, nodes })
   }
   function handleEdgeLabelDraft(value: string): void {
      const id = selectedEdgeIdRef.current
      if (!id || !findEdge(workingRef.current, id)) return
      draft(updateEdgeLabel(workingRef.current, id, value))
   }
   function handleEdgeStyleChange(edgePatch: EdgeStylePatch): void {
      const id = selectedEdgeIdRef.current
      if (!id || !findEdge(workingRef.current, id)) return
      commit(updateEdgeStyle(workingRef.current, id, edgePatch))
   }
   function handleDeleteEdge(): void {
      const id = selectedEdgeIdRef.current
      if (!id) return
      selectEdge(null)
      commit(deleteEdge(workingRef.current, id))
   }

   // Keyboard while the editor is open: Space toggles pan-on-empty-drag, Delete/Backspace removes the
   // selection (nodes cascade their edges, else the selected edge), Escape clears, arrows nudge the
   // selection (Shift = larger step), Ctrl/Cmd+A selects all. A focused form field bails first.
   useEffect(() => {
      if (!isEditing) return
      function inFormField(event: KeyboardEvent): boolean {
         const target = event.target as HTMLElement | null
         return !!target?.closest('input, textarea, select, [contenteditable="true"]')
      }
      function onKeyDown(event: KeyboardEvent): void {
         if (inFormField(event)) return

         // Swallow Space so it never scrolls the page or types.
         if (event.code === 'Space') {
            event.preventDefault()
            if (!spaceHeldRef.current) {
               spaceHeldRef.current = true
               setSpaceHeld(true)
            }
            return
         }

         if (event.key === 'Delete' || event.key === 'Backspace') {
            const ids = selectedIdsRef.current
            if (ids.size > 0) {
               event.preventDefault()
               let next = workingRef.current
               for (const id of ids) next = removeNode(next, id)
               clearNodeSelection()
               setEditingLabel(null)
               commit(next)
               return
            }
            const edgeId = selectedEdgeIdRef.current
            if (edgeId) {
               event.preventDefault()
               selectEdge(null)
               commit(deleteEdge(workingRef.current, edgeId))
            }
            return
         }

         if (event.key === 'Escape') {
            clearNodeSelection()
            selectedEdgeIdRef.current = null
            setSelectedEdgeId(null)
            setEditingLabel(null)
            return
         }

         if ((event.ctrlKey || event.metaKey) && (event.key === 'a' || event.key === 'A')) {
            event.preventDefault()
            selectNodes(new Set(workingRef.current.nodes.map(node => node.id)))
            return
         }

         const direction = ARROW_NUDGE[event.key]
         if (direction) {
            const ids = selectedIdsRef.current
            if (ids.size === 0) return
            event.preventDefault()
            const step = event.shiftKey ? NUDGE_LARGE_STEP : NUDGE_STEP
            const nodes = translateNodes(workingRef.current.nodes, ids, direction.x * step, direction.y * step)
            commit({ ...workingRef.current, nodes })
         }
      }
      function onKeyUp(event: KeyboardEvent): void {
         if (event.code === 'Space') {
            spaceHeldRef.current = false
            setSpaceHeld(false)
         }
      }
      document.addEventListener('keydown', onKeyDown)
      document.addEventListener('keyup', onKeyUp)
      return () => {
         document.removeEventListener('keydown', onKeyDown)
         document.removeEventListener('keyup', onKeyUp)
      }
      // commit / selectNodes read refs, so only the isEditing gate matters here.
      // eslint-disable-next-line react-hooks/exhaustive-deps
   }, [isEditing])

   // ============
   //  Read-only view (the canonical export-consistent renderer)
   // ============
   if (readOnly) {
      const spec = block.diagram
      if (!spec || spec.nodes.length === 0) return null
      const svg = renderDiagramToSvg(spec, diagramTheme)
      return <div className="doc-diagram" dangerouslySetInnerHTML={{ __html: svg }} />
   }

   // ============
   //  Inline output (live `working`): rendered diagram, or the empty-state invite.
   // ============
   const hasNodes = working.nodes.length > 0
   const inlineSvg = hasNodes ? renderDiagramToSvg(working, diagramTheme) : ''

   // ============
   //  Windowed editor: an UNBOUNDED canvas. Nodes render at absolute coords; the editor's viewBox is
   //  the viewport derived from the zoom/pan over them, so nothing is clipped and any node is reachable
   //  by panning. The interaction overlay shares the same viewport viewBox, lining up 1:1 with nodes.
   // ============
   const fixedFrame = currentFrame()
   const viewport = viewportViewBox(fixedFrame, view)
   const canvasSvg = working.nodes.length > 0
      ? overrideSvgViewBox(renderDiagramToSvg(working, diagramTheme), viewport)
      : ''
   // The selected nodes. One feeds the inspector's per-node panel + resize handles; 2+ shows the group
   // bounding box + the "N nodes selected" state instead.
   const selectedNodes = working.nodes.filter(node => selectedIds.has(node.id))
   const onlySelectedNode = selectedNodes.length === 1 ? selectedNodes[0] : null
   const groupBox = selectedNodes.length >= 2 ? unionBox(selectedNodes.map(nodeBox)) : null
   const editingLabelNode = editingLabelId ? findNode(working, editingLabelId) : null

   // ============
   //  Edge editor chrome (derived from the ephemeral selection / hover / connect state)
   // ============
   const selectedEdge = selectedEdgeId ? findEdge(working, selectedEdgeId) : null
   const selectedEdgePolyline = edgePolylineFor(working, selectedEdge)

   // Ports show on the hovered node while NOT mid-drag; a connect drag shows the preview instead.
   const portNode = !interacting && hoveredId ? findNode(working, hoveredId) : null

   let connectPreview: { start: Point; end: Point } | null = null
   let connectTargetNode = null
   if (connectFromId && connectCursor) {
      const fromNode = findNode(working, connectFromId)
      if (fromNode) {
         connectPreview = { start: intersectNodeBoundary(fromNode, connectCursor), end: connectCursor }
         const target = hitTestNode(working, connectCursor)
         connectTargetNode = target && target.id !== connectFromId ? target : null
      }
   }

   const inspectorLabel = selectedEdge ? t.diagramEdgeSection : t.diagramInspectorSection

   const editorBody = (
      <div className="diagram-editor">
         <section className="diagram-section">
            <span className="diagram-section-label">{t.diagramShapesSection}</span>
            <ShapePalette onAddShape={handleAddShape} />
            <p className="diagram-hint">{t.diagramCanvasHint}</p>
         </section>

         <section className="diagram-section diagram-section-canvas">
            <div className="diagram-canvas-wrap">
               <div className="diagram-canvas-stage">
                  <DiagramCanvas
                     svgMarkup={canvasSvg}
                     viewport={viewport}
                     frame={fixedFrame}
                     selectedNodes={selectedNodes}
                     groupBox={groupBox}
                     marqueeRect={marqueeRect}
                     spacingBadges={spacingBadges}
                     selectedEdgePolyline={selectedEdgePolyline}
                     portNode={portNode}
                     connectPreview={connectPreview}
                     connectTargetNode={connectTargetNode}
                     editingLabelNode={editingLabelNode}
                     alignmentGuides={alignmentGuides}
                     onPointerDownPoint={onCanvasPointerDown}
                     onPointerMovePoint={onCanvasPointerMove}
                     onPointerUp={onCanvasPointerUp}
                     onDoubleClickPoint={onCanvasDoubleClick}
                     onContextMenuPoint={onCanvasContextMenu}
                     onLabelCommit={commitLabelEdit}
                     onWheelZoom={handleWheelZoom}
                     heightPx={canvasHeight}
                     onContainerResize={handleContainerResize}
                     cursor={connectFromId ? 'crosshair' : interacting ? 'grabbing' : spaceHeld ? 'grab' : 'default'}
                  />
                  <AlignDistributeControls
                     count={selectedNodes.length}
                     onAlign={applyAlign}
                     onDistribute={applyDistribute}
                     t={t}
                  />
                  <div className="diagram-zoom-controls">
                     <button
                        type="button" className="diagram-zoom-btn"
                        aria-label={t.diagramZoomOut} title={t.diagramZoomOut}
                        onClick={() => zoomBy(1 / ZOOM_BUTTON_STEP)}
                     >
                        <ZoomOut size={14} />
                     </button>
                     <span className="diagram-zoom-readout">{Math.round(view.scale * 100)}%</span>
                     <button
                        type="button" className="diagram-zoom-btn"
                        aria-label={t.diagramZoomIn} title={t.diagramZoomIn}
                        onClick={() => zoomBy(ZOOM_BUTTON_STEP)}
                     >
                        <ZoomIn size={14} />
                     </button>
                     <button
                        type="button" className="diagram-zoom-btn"
                        aria-label={t.diagramFitView} title={t.diagramFitView}
                        onClick={handleFitView}
                     >
                        <Maximize size={14} />
                     </button>
                  </div>
               </div>
               <div
                  className="diagram-canvas-resize"
                  role="separator"
                  aria-orientation="horizontal"
                  onPointerDown={onCanvasResizeStart}
                  onPointerMove={onCanvasResizeMove}
                  onPointerUp={onCanvasResizeEnd}
                  onPointerCancel={onCanvasResizeEnd}
               >
                  <span className="diagram-canvas-resize-grip" aria-hidden="true" />
               </div>
            </div>
         </section>

         <section className="diagram-section">
            <span className="diagram-section-label">{inspectorLabel}</span>
            <DiagramInspector
               node={onlySelectedNode}
               edge={selectedEdge}
               multiSelectCount={selectedNodes.length}
               theme={diagramTheme}
               onLabelDraft={handleLabelDraft}
               onLabelCommit={flushPendingEdit}
               onStyleChange={handleStyleChange}
               onDelete={handleDeleteSelected}
               onEdgeLabelDraft={handleEdgeLabelDraft}
               onEdgeLabelCommit={flushPendingEdit}
               onEdgeStyleChange={handleEdgeStyleChange}
               onEdgeDelete={handleDeleteEdge}
            />
         </section>
      </div>
   )

   return (
      <div className="diagram-block" ref={rootRef}>
         <div
            className="diagram-block-output"
            onMouseEnter={() => setOutputHovered(true)}
            onMouseLeave={() => setOutputHovered(false)}
         >
            {hasNodes ? (
               <div className="doc-diagram" dangerouslySetInnerHTML={{ __html: inlineSvg }} />
            ) : (
               <div className="doc-diagram doc-diagram-empty" role="img" aria-label={t.diagramEmpty}>
                  <Workflow size={22} className="doc-diagram-empty-icon" aria-hidden="true" />
                  <span>{t.diagramEmpty}</span>
               </div>
            )}

            {!isEditing && (
               <button
                  type="button"
                  className={`diagram-edit-btn${outputHovered ? ' diagram-edit-btn-visible' : ''}`}
                  aria-label={t.diagramEdit}
                  title={t.diagramEdit}
                  onClick={openEditorWindow}
               >
                  <Pencil size={13} />
                  <span>{t.diagramEdit}</span>
               </button>
            )}
         </div>

         {isEditing && (
            <BlockEditorWindow
               title={t.diagramWindowTitle}
               icon={<Workflow size={15} />}
               anchorRect={anchorRect}
               onClose={() => { flushPendingEdit(); setNodeMenu(null); editorWindow.close() }}
            >
               {editorBody}
            </BlockEditorWindow>
         )}

         {isEditing && nodeMenu && (
            <ContextMenu
               position={nodeMenu}
               entries={nodeMenuEntries()}
               onClose={() => setNodeMenu(null)}
            />
         )}
      </div>
   )
}

// ####################
// # ALIGN / DISTRIBUTE TOOLBAR #
// ####################

interface AlignDistributeControlsProps {
   /** How many nodes are selected: the align buttons enable at 2+, the distribute buttons at 3+. */
   count:        number
   onAlign:      (alignment: AlignAxis) => void
   onDistribute: (axis: DistributeAxis) => void
   t:            T
}

/** The align + distribute cluster floated at the canvas top-left. Align buttons line the selection up
 *  on its bounding box edge / center; distribute buttons even out the edge-to-edge gaps. Aligns need
 *  two selected nodes, distributes three; below that they disable. */
function AlignDistributeControls({ count, onAlign, onDistribute, t }: AlignDistributeControlsProps) {
   const alignDisabled      = count < 2
   const distributeDisabled = count < 3
   return (
      <div className="diagram-align-controls">
         <button
            type="button" className="diagram-zoom-btn" disabled={alignDisabled}
            aria-label={t.diagramAlignLeft} title={t.diagramAlignLeft} onClick={() => onAlign('left')}
         >
            <AlignHorizontalJustifyStart size={14} />
         </button>
         <button
            type="button" className="diagram-zoom-btn" disabled={alignDisabled}
            aria-label={t.diagramAlignHCenter} title={t.diagramAlignHCenter} onClick={() => onAlign('hcenter')}
         >
            <AlignHorizontalJustifyCenter size={14} />
         </button>
         <button
            type="button" className="diagram-zoom-btn" disabled={alignDisabled}
            aria-label={t.diagramAlignRight} title={t.diagramAlignRight} onClick={() => onAlign('right')}
         >
            <AlignHorizontalJustifyEnd size={14} />
         </button>
         <button
            type="button" className="diagram-zoom-btn" disabled={alignDisabled}
            aria-label={t.diagramAlignTop} title={t.diagramAlignTop} onClick={() => onAlign('top')}
         >
            <AlignVerticalJustifyStart size={14} />
         </button>
         <button
            type="button" className="diagram-zoom-btn" disabled={alignDisabled}
            aria-label={t.diagramAlignVMiddle} title={t.diagramAlignVMiddle} onClick={() => onAlign('vmiddle')}
         >
            <AlignVerticalJustifyCenter size={14} />
         </button>
         <button
            type="button" className="diagram-zoom-btn" disabled={alignDisabled}
            aria-label={t.diagramAlignBottom} title={t.diagramAlignBottom} onClick={() => onAlign('bottom')}
         >
            <AlignVerticalJustifyEnd size={14} />
         </button>
         <span className="diagram-align-divider" aria-hidden="true" />
         <button
            type="button" className="diagram-zoom-btn" disabled={distributeDisabled}
            aria-label={t.diagramDistributeHorizontal} title={t.diagramDistributeHorizontal}
            onClick={() => onDistribute('horizontal')}
         >
            <AlignHorizontalSpaceAround size={14} />
         </button>
         <button
            type="button" className="diagram-zoom-btn" disabled={distributeDisabled}
            aria-label={t.diagramDistributeVertical} title={t.diagramDistributeVertical}
            onClick={() => onDistribute('vertical')}
         >
            <AlignVerticalSpaceAround size={14} />
         </button>
      </div>
   )
}
