// -- React Imports --
import { useEffect, useRef, useState } from 'react'
import type { PointerEvent, ReactNode } from 'react'

// -- Icon Imports --
import {
   RefreshCw, ScanEye, MousePointerClick, GripVertical,
   ArrowUp, ArrowDown, Copy, Trash2, AlignLeft, AlignCenter, AlignRight,
} from 'lucide-react'

// -- Type Imports --
import type { Block, BlockType, DocMeta, Section } from '../types'
import type { DocFormat } from '../lib/format'

// -- Lib / Context / Hook Imports --
import { NOT_TAURI_SENTINEL, type ClickRegion, type TypstPageDescriptor } from '../lib/typst/compilePreview'
import {
   diagnosticLines, errorStripOf, quarantineById, type QuarantineSummary,
} from '../lib/typst/blockDiagnostics'
import { paddedRegionBox, REGION_PADDING_PX } from '../lib/typst/svgMetrics'
import { createPageLoadScheduler, type PageLoadScheduler } from '../lib/typst/pageLoadScheduler'
import { resolveBlockSelection, type ResolvedBlockSelection } from '../lib/typst/resolveBlockSelection'
import { focusBlockSourceLine, scrollAndFlash, scrollToCenterWithin } from '../lib/treeNavigation'
import { blockTypeLabel } from '../lib/blockTypeLabel'
import { useLang } from '../contexts/LangContext'
import { useDocumentMutations } from '../contexts/DocumentMutationsContext'
import { useTypstCompile } from '../hooks/useTypstCompile'
import { SegmentedIconToggle } from '../atoms/SegmentedIconToggle'
import { RichEditable } from '../atoms/RichEditable'
import { TypstPageImage } from '../molecules/TypstPageImage'
import { TypstCompileStatus } from '../molecules/TypstCompileStatus'
import { TypstDiagnosticsStrip } from '../molecules/TypstDiagnosticsStrip'
import { TypstQuarantineFrame } from '../molecules/TypstQuarantineFrame'

// #########
// # TYPES #
// #########

interface TypstCanvasEditorProps {
   /** The open tab's key, so compiled pages stay with the document they came from. */
   documentKey: string
   meta:      DocMeta
   sections:  Section[]
   format?:   DocFormat
   docTheme:  'light' | 'dark'
   docAccent: string
}

/** The structural operations the floating toolbar drives, bound to the selected block. Present only for a
 *  top-level block; a block nested in a container column is select-only in this increment (its structural
 *  edits still live in the editor pane), so a nested selection carries a null `ops`. */
interface BlockOps {
   moveUp:    () => void
   moveDown:  () => void
   duplicate: () => void
   remove:    () => void
   patch:     (patch: Partial<Block>) => void
}

/** A candidate drop position while reordering: a top-level block and its on-screen vertical extent, in
 *  viewport coordinates captured at drag start. The dragged block is excluded from the list. */
interface DropTarget {
   sectionId:  string
   blockId:    string
   midY:       number
   rectTop:    number
   rectBottom: number
}

/** An in-progress reorder: the dragged block and its section, the drop candidates, the canvas column's
 *  horizontal extent (for the drop line), the live indicator y, and the resolved landing spot. */
interface ReorderDrag {
   blockId:     string
   sectionId:   string
   targets:     DropTarget[]
   canvasLeft:  number
   canvasWidth: number
   indicatorY:  number | null
   drop:        { sectionId: string; beforeBlockId: string | null } | null
}

// ###########
// # HELPERS #
// ###########

// The single-`richText` text blocks whose content is editable in the inspector. Structured blocks (list,
// table, container) are handled separately.
const INSPECTOR_TEXT_TYPES: ReadonlySet<BlockType> = new Set<BlockType>(['p', 'h3', 'h4', 'callout'])

/** The raw block id behind a `blk-`-prefixed click-map region id. */
function blockIdFromRegion(regionId: string): string {
   return regionId.replace(/^blk-/, '')
}

// #################
// # PAGE COMPONENT #
// #################

interface CanvasPageProps {
   page:       TypstPageDescriptor
   docTheme:   'light' | 'dark'
   pageLoads:  PageLoadScheduler
   regions:    ClickRegion[]
   selectedId: string | null
   /** Select a region on click. */
   onSelect:   (regionId: string) => void
   /** The floating toolbar for the currently selected block, positioned above its region when that region
    *  is on this page. Null when nothing is selected or the selection is not editable here. */
   toolbar:    ReactNode
   /** The selected block's current width percentage (`blockWidth ?? 100`), or null when the selection is
    *  not width-editable here (nothing selected, or a nested / non-editable block). Enables the handles. */
   selectedWidthPct: number | null
   /** Commit a new width percentage for the selected block (fires on drag release, not per frame). */
   onResizeWidth:    (percent: number) => void
   /** The shown compile's quarantined blocks by bare block id, framed over their regions. */
   quarantine:       ReadonlyMap<string, QuarantineSummary>
   onGoToError:      (blockId: string) => void
}

/** An in-progress width resize: which side is dragged, the pointer's start x, the block's rendered px width
 *  and width percentage at grab time, and the live preview percentage the box follows. */
interface ResizeDrag {
   side:       'east' | 'west'
   startX:     number
   blockPx:    number
   startPct:   number
   previewPct: number
}

// Percentage bounds a width resize clamps to, matching the inspector slider.
const MIN_WIDTH_PERCENT = 10
const MAX_WIDTH_PERCENT = 100

/** One rendered page: the compiled page image plus a transparent overlay of selectable regions keyed to the
 *  model blocks. The image sits in its own clipped box (for its rounded corners) while the overlay, the
 *  floating toolbar and the resize handles live in an unclipped outer wrapper, so they can float past the
 *  page edge without being cut off. A ResizeObserver tracks the rendered width so the pt->px scale follows
 *  the pane. A width resize previews as a dashed box and commits once on release (the render reflows then,
 *  not per frame), the same defer-heavy-reflow pattern the pane sash uses. */
function CanvasPage({ page, docTheme, pageLoads, regions, selectedId, onSelect, toolbar, selectedWidthPct, onResizeWidth, quarantine, onGoToError }: CanvasPageProps) {
   const wrapperRef = useRef<HTMLDivElement>(null)
   const [renderedWidth, setRenderedWidth] = useState(0)
   const [resize, setResize] = useState<ResizeDrag | null>(null)

   useEffect(() => {
      const element = wrapperRef.current
      if (!element || typeof ResizeObserver === 'undefined') return
      const observer = new ResizeObserver(entries => {
         const width = entries[0]?.contentRect.width
         if (width === undefined) return
         setRenderedWidth(width)
      })
      observer.observe(element)
      return () => observer.disconnect()
   }, [])

   // Aspect is preserved between pt and px, so one scale maps a region's x, y, width, and height alike.
   const scale = renderedWidth > 0 ? renderedWidth / page.widthPt : 0

   const selectedRegion = selectedId === null ? null : regions.find(region => region.id === selectedId) ?? null

   // The padded selection box, shared by the ring overlay, the handles and the resize preview.
   const box = scale > 0 && selectedRegion !== null
      ? {
         left:   selectedRegion.x * scale - REGION_PADDING_PX,
         top:    selectedRegion.y * scale - REGION_PADDING_PX,
         width:  selectedRegion.width * scale + REGION_PADDING_PX * 2,
         height: selectedRegion.height * scale + REGION_PADDING_PX * 2,
      }
      : null
   // A quarantined block, pending or in error, stands in for content that does not compile: it takes no layout
   // or formatting tools until it compiles again; an error keeps only its "Go to error" button.
   const isSelectedQuarantined = selectedRegion !== null && quarantine.has(blockIdFromRegion(selectedRegion.id))
   const canResize = box !== null && selectedRegion !== null && selectedWidthPct !== null && !isSelectedQuarantined

   function startResize(side: 'east' | 'west', event: PointerEvent): void {
      if (selectedRegion === null || selectedWidthPct === null) return
      event.stopPropagation()
      event.preventDefault()
      event.currentTarget.setPointerCapture(event.pointerId)
      setResize({ side, startX: event.clientX, blockPx: selectedRegion.width * scale, startPct: selectedWidthPct, previewPct: selectedWidthPct })
   }

   function moveResize(event: PointerEvent): void {
      const clientX = event.clientX
      setResize(current => {
         if (current === null || current.blockPx <= 0) return current
         const signedDelta = current.side === 'east' ? clientX - current.startX : current.startX - clientX
         const factor      = (current.blockPx + signedDelta) / current.blockPx
         const previewPct  = Math.max(MIN_WIDTH_PERCENT, Math.min(MAX_WIDTH_PERCENT, Math.round(current.startPct * factor)))
         return { ...current, previewPct }
      })
   }

   function endResize(event: PointerEvent): void {
      if (resize !== null) {
         event.currentTarget.releasePointerCapture?.(event.pointerId)
         onResizeWidth(resize.previewPct)
      }
      setResize(null)
   }

   // The dashed preview box: the block scaled to the live percentage, anchored on the side NOT being dragged.
   const previewCoreWidth = resize !== null && box !== null && selectedRegion !== null
      ? selectedRegion.width * scale * (resize.previewPct / resize.startPct)
      : 0
   const previewWidth = previewCoreWidth + REGION_PADDING_PX * 2

   return (
      <div ref={wrapperRef} className="relative w-full max-w-[760px]">
         <TypstPageImage page={page} renderedWidthPx={renderedWidth} docTheme={docTheme} pageLoads={pageLoads} />
         {scale > 0 && regions.map(region => {
            const isSelected = selectedId === region.id
            // An error panel keeps its own tint; the accent ring alone marks it as selected or hovered.
            const isErrorPanel = quarantine.get(region.id.replace(/^blk-/, ''))?.state === 'error'
            return (
               <button
                  key={region.id}
                  type="button"
                  data-region-id={region.id}
                  onClick={event => { event.stopPropagation(); onSelect(region.id) }}
                  // Inset box-shadow rings, not borders, so selection never shifts the region box.
                  className={`absolute cursor-pointer rounded-[2px] transition-[background-color,box-shadow] ${
                     isSelected
                        ? `${isErrorPanel ? 'bg-transparent' : 'bg-accent/10'} shadow-[inset_0_0_0_2px_var(--color-accent)]`
                        : `bg-transparent ${isErrorPanel ? '' : 'hover:bg-accent/8'} hover:shadow-[inset_0_0_0_1.5px_var(--color-accent)]`
                  }`}
                  style={{
                     left:   region.x * scale - REGION_PADDING_PX,
                     top:    region.y * scale - REGION_PADDING_PX,
                     width:  region.width * scale + REGION_PADDING_PX * 2,
                     height: region.height * scale + REGION_PADDING_PX * 2,
                  }}
               />
            )
         })}
         {scale > 0 && regions.map(region => {
            const blockId = blockIdFromRegion(region.id)
            const summary = quarantine.get(blockId)
            if (summary === undefined) return null
            return (
               <TypstQuarantineFrame
                  key={`quarantine-${region.id}`}
                  box={paddedRegionBox(region, scale)}
                  state={summary.state}
                  onGoToError={() => onGoToError(blockId)}
               />
            )
         })}
         {box !== null && toolbar !== null && !isSelectedQuarantined && (
            <div className="absolute z-20 -translate-y-full" style={{ left: box.left, top: box.top - 6 }}>
               {toolbar}
            </div>
         )}
         {canResize && box !== null && (
            <>
               <ResizeHandle side="west" x={box.left}             y={box.top + box.height / 2} onPointerDown={startResize} onPointerMove={moveResize} onPointerUp={endResize} />
               <ResizeHandle side="east" x={box.left + box.width} y={box.top + box.height / 2} onPointerDown={startResize} onPointerMove={moveResize} onPointerUp={endResize} />
            </>
         )}
         {resize !== null && box !== null && (
            <div
               className="pointer-events-none absolute z-10 rounded-[2px] border-2 border-dashed border-accent bg-accent/5"
               style={{
                  left:   resize.side === 'east' ? box.left : box.left + box.width - previewWidth,
                  top:    box.top,
                  width:  previewWidth,
                  height: box.height,
               }}
            >
               <span className="absolute -top-6 right-0 rounded bg-accent px-1.5 py-0.5 text-[0.65rem] font-semibold text-on-accent">
                  {resize.previewPct}%
               </span>
            </div>
         )}
      </div>
   )
}

interface ResizeHandleProps {
   side:          'east' | 'west'
   x:             number
   y:             number
   onPointerDown: (side: 'east' | 'west', event: PointerEvent) => void
   onPointerMove: (event: PointerEvent) => void
   onPointerUp:   (event: PointerEvent) => void
}

/** A width-resize grab handle centred on the east or west edge of the selection box. Width is the only
 *  freely resizable axis in Typst's flow layout (height is intrinsic), so the selection carries just the
 *  two side handles. */
function ResizeHandle({ side, x, y, onPointerDown, onPointerMove, onPointerUp }: ResizeHandleProps) {
   return (
      <div
         onPointerDown={event => onPointerDown(side, event)}
         onPointerMove={onPointerMove}
         onPointerUp={onPointerUp}
         className="absolute z-30 h-3 w-3 -translate-x-1/2 -translate-y-1/2 cursor-ew-resize rounded-full border-2 border-accent bg-canvas shadow-sm"
         style={{ left: x, top: y }}
      />
   )
}

// ####################
// # FLOATING TOOLBAR #
// ####################

interface FloatingBlockToolbarProps {
   block: Block
   ops:   BlockOps
   /** Pointer handlers for the drag grip that reorders the block on the canvas. */
   reorder: {
      onPointerDown: (event: PointerEvent) => void
      onPointerMove: (event: PointerEvent) => void
      onPointerUp:   (event: PointerEvent) => void
   }
}

/** The contextual toolbar that floats above the selected block: a drag grip to reorder, move up/down,
 *  duplicate, delete, and (for an image) alignment. Actions run against the live model through the block
 *  mutations, so the render recompiles a beat later and the selection ring lands on the block's new
 *  position. */
function FloatingBlockToolbar({ block, ops, reorder }: FloatingBlockToolbarProps) {
   const { t } = useLang()
   const isImage = block.type === 'image'
   const align   = block.align ?? 'center'

   return (
      <div
         onClick={event => event.stopPropagation()}
         className="flex items-center gap-0.5 rounded-lg border border-border bg-raised px-1 py-1 shadow-xl"
      >
         <div
            onPointerDown={reorder.onPointerDown}
            onPointerMove={reorder.onPointerMove}
            onPointerUp={reorder.onPointerUp}
            title={t.typstCanvasDrag}
            aria-label={t.typstCanvasDrag}
            className="flex h-7 w-5 cursor-grab items-center justify-center rounded-md text-muted/70 transition-colors hover:bg-accent/10 hover:text-accent active:cursor-grabbing"
         >
            <GripVertical size={14} />
         </div>
         <span className="mx-0.5 h-4 w-px bg-border" />
         <ToolbarButton icon={<ArrowUp size={14} />}   label={t.typstCanvasMoveUp}   onClick={ops.moveUp} />
         <ToolbarButton icon={<ArrowDown size={14} />} label={t.typstCanvasMoveDown} onClick={ops.moveDown} />
         {isImage && (
            <>
               <span className="mx-0.5 h-4 w-px bg-border" />
               <ToolbarButton icon={<AlignLeft size={14} />}   label={t.typstCanvasAlignLeft}   active={align === 'left'}   onClick={() => ops.patch({ align: 'left' })} />
               <ToolbarButton icon={<AlignCenter size={14} />} label={t.typstCanvasAlignCenter} active={align === 'center'} onClick={() => ops.patch({ align: 'center' })} />
               <ToolbarButton icon={<AlignRight size={14} />}  label={t.typstCanvasAlignRight}  active={align === 'right'}  onClick={() => ops.patch({ align: 'right' })} />
            </>
         )}
         <span className="mx-0.5 h-4 w-px bg-border" />
         <ToolbarButton icon={<Copy size={14} />}   label={t.typstCanvasDuplicate} onClick={ops.duplicate} />
         <ToolbarButton icon={<Trash2 size={14} />} label={t.typstCanvasDelete}    danger onClick={ops.remove} />
      </div>
   )
}

interface ToolbarButtonProps {
   icon:    ReactNode
   label:   string
   onClick: () => void
   active?: boolean
   danger?: boolean
}

function ToolbarButton({ icon, label, onClick, active = false, danger = false }: ToolbarButtonProps) {
   const tone = danger
      ? 'text-muted hover:text-red hover:bg-red/10'
      : active
         ? 'text-accent bg-accent/12'
         : 'text-muted hover:text-accent hover:bg-accent/10'
   return (
      <button
         type="button"
         onClick={onClick}
         title={label}
         aria-label={label}
         className={`flex h-7 w-7 items-center justify-center rounded-md transition-colors cursor-pointer ${tone}`}
      >
         {icon}
      </button>
   )
}

// #############
// # INSPECTOR #
// #############

interface BlockInspectorProps {
   selection: ResolvedBlockSelection | null
   ops:       BlockOps | null
}

/** The right-hand inspector: the selected block's editable properties, on-selection. This increment
 *  exposes the properties the model already carries and emits to Typst (an image's alignment, height,
 *  caption and alt; a container's column ratio; any block's anchor). Width, spacing and text-wrap are not
 *  yet model fields and arrive with the direct-manipulation increment. */
function BlockInspector({ selection, ops }: BlockInspectorProps) {
   const { t } = useLang()

   if (selection === null) {
      return (
         <div className="flex h-full flex-col items-center justify-center gap-2 px-4 text-center">
            <MousePointerClick size={20} className="text-muted/40" />
            <span className="text-xs text-muted/60">{t.typstCanvasInspectorEmpty}</span>
         </div>
      )
   }

   const { block, container } = selection
   const typeLabel = blockTypeLabel(block.type, t)

   return (
      <div className="flex h-full flex-col overflow-y-auto">
         <div className="shrink-0 border-b border-border px-3 py-2.5">
            <span className="text-[0.65rem] font-semibold uppercase tracking-wider text-muted/60">{t.typstCanvasInspectorTitle}</span>
            <div className="mt-0.5 text-sm font-semibold text-text">{typeLabel}</div>
         </div>

         <div className="flex flex-col gap-4 px-3 py-3">
            {container !== null ? (
               <p className="rounded-md border border-border bg-el/50 px-2.5 py-2 text-[0.7rem] leading-relaxed text-muted/70">
                  {t.typstCanvasNestedNote}
               </p>
            ) : ops !== null && (
               <>
                  {INSPECTOR_TEXT_TYPES.has(block.type) && <ContentInspector block={block} ops={ops} />}
                  <LayoutInspector block={block} ops={ops} />
                  <SpacingInspector block={block} ops={ops} />
                  {block.type === 'image' && <ImageInspector block={block} ops={ops} />}
                  {block.type === 'container' && <ContainerInspector block={block} ops={ops} />}
                  <InspectorField label={t.typstCanvasAnchor}>
                     <input
                        type="text"
                        value={block.handle ?? ''}
                        spellCheck={false}
                        placeholder={t.typstCanvasAnchorPlaceholder}
                        onChange={event => {
                           const next = event.target.value.trim()
                           ops.patch({ handle: next === '' ? undefined : next })
                        }}
                        className="w-full rounded-md border border-border bg-el px-2 py-1 text-xs text-text outline-none focus:border-accent/60"
                     />
                  </InspectorField>
               </>
            )}
         </div>
      </div>
   )
}

interface InspectorBlockProps {
   block: Block
   ops:   BlockOps
}

/** The block's text content, edited here in the inspector (a `RichEditable` styled as an app field) rather
 *  than on the render, so there is no paper to mismatch. Commits on blur, then the canvas recompiles. Rich
 *  marks (bold / italic) come from `RichEditable`. */
function ContentInspector({ block, ops }: InspectorBlockProps) {
   const { t } = useLang()
   return (
      <InspectorField label={t.typstCanvasContent}>
         <RichEditable
            content={block.richText ?? []}
            onCommit={content => ops.patch({ richText: content })}
            placeholder={t.typstCanvasContentPlaceholder}
            spellCheck
            className="min-h-[4rem] w-full rounded-md border border-border bg-el px-2 py-1.5 text-xs leading-relaxed text-text outline-none focus:border-accent/60"
         />
      </InspectorField>
   )
}

/** Layout properties (any block): display width as a percentage of the content area, and alignment. */
function LayoutInspector({ block, ops }: InspectorBlockProps) {
   const { t } = useLang()
   const width = block.blockWidth ?? 100
   const align = block.align ?? (block.type === 'image' ? 'center' : 'left')
   return (
      <>
         <InspectorField label={`${t.typstCanvasWidth} (${width}%)`}>
            <input
               type="range"
               min={10}
               max={100}
               step={5}
               value={width}
               onChange={event => {
                  const next = Number.parseInt(event.target.value, 10)
                  ops.patch({ blockWidth: next >= 100 ? undefined : next })
               }}
               className="w-full accent-accent"
            />
         </InspectorField>
         <InspectorField label={t.typstCanvasImageAlign}>
            <SegmentedIconToggle
               options={[
                  { value: 'left',   label: t.typstCanvasAlignLeft,   icon: <AlignLeft size={13} /> },
                  { value: 'center', label: t.typstCanvasAlignCenter, icon: <AlignCenter size={13} /> },
                  { value: 'right',  label: t.typstCanvasAlignRight,  icon: <AlignRight size={13} /> },
               ]}
               value={align}
               onChange={value => ops.patch({ align: value })}
               ariaLabel={t.typstCanvasImageAlign}
            />
         </InspectorField>
      </>
   )
}

/** Spacing properties (any block): the space above and below the block, in em. */
function SpacingInspector({ block, ops }: InspectorBlockProps) {
   const { t } = useLang()
   return (
      <>
         <InspectorField label={t.typstCanvasSpaceAbove}>
            <input
               type="number"
               min={0}
               step={0.25}
               value={block.spaceAbove ?? ''}
               placeholder={t.typstCanvasImageHeightAuto}
               onChange={event => {
                  const parsed = Number.parseFloat(event.target.value)
                  ops.patch({ spaceAbove: Number.isFinite(parsed) && parsed >= 0 ? parsed : undefined })
               }}
               className="w-full rounded-md border border-border bg-el px-2 py-1 text-xs text-text outline-none focus:border-accent/60"
            />
         </InspectorField>
         <InspectorField label={t.typstCanvasSpaceBelow}>
            <input
               type="number"
               min={0}
               step={0.25}
               value={block.spaceBelow ?? ''}
               placeholder={t.typstCanvasImageHeightAuto}
               onChange={event => {
                  const parsed = Number.parseFloat(event.target.value)
                  ops.patch({ spaceBelow: Number.isFinite(parsed) && parsed >= 0 ? parsed : undefined })
               }}
               className="w-full rounded-md border border-border bg-el px-2 py-1 text-xs text-text outline-none focus:border-accent/60"
            />
         </InspectorField>
      </>
   )
}

/** Image properties: display height, caption and alt text. */
function ImageInspector({ block, ops }: InspectorBlockProps) {
   const { t } = useLang()
   return (
      <>
         <InspectorField label={t.typstCanvasImageHeight}>
            <input
               type="number"
               min={0}
               value={block.imageHeight ?? ''}
               placeholder={t.typstCanvasImageHeightAuto}
               onChange={event => {
                  const parsed = Number.parseInt(event.target.value, 10)
                  ops.patch({ imageHeight: Number.isFinite(parsed) && parsed > 0 ? parsed : undefined })
               }}
               className="w-full rounded-md border border-border bg-el px-2 py-1 text-xs text-text outline-none focus:border-accent/60"
            />
         </InspectorField>
         <InspectorField label={t.typstCanvasImageCaption}>
            <input
               type="text"
               value={block.caption ?? ''}
               onChange={event => {
                  const next = event.target.value
                  ops.patch({ caption: next === '' ? undefined : next })
               }}
               className="w-full rounded-md border border-border bg-el px-2 py-1 text-xs text-text outline-none focus:border-accent/60"
            />
         </InspectorField>
      </>
   )
}

/** Container properties: the left column width ratio. */
function ContainerInspector({ block, ops }: InspectorBlockProps) {
   const { t } = useLang()
   const ratio = block.ratio ?? 0.5
   return (
      <InspectorField label={`${t.typstCanvasContainerRatio} (${Math.round(ratio * 100)}%)`}>
         <input
            type="range"
            min={10}
            max={90}
            step={5}
            value={Math.round(ratio * 100)}
            onChange={event => ops.patch({ ratio: Number.parseInt(event.target.value, 10) / 100 })}
            className="w-full accent-accent"
         />
      </InspectorField>
   )
}

interface InspectorFieldProps {
   label:    string
   children: ReactNode
}

function InspectorField({ label, children }: InspectorFieldProps) {
   return (
      <label className="flex flex-col gap-1">
         <span className="text-[0.68rem] font-medium uppercase tracking-wide text-muted/60">{label}</span>
         {children}
      </label>
   )
}

// #############
// # COMPONENT #
// #############

/** The Typst canvas editor: the authoring surface for a Typst document, where the compiled render itself
 *  is the editing surface. Selecting a block on the page draws a selection ring, floats a contextual
 *  toolbar above it and fills the inspector, all wired to the live model. This increment builds the
 *  selection-first shell (selection, toolbar, inspector); direct manipulation (resize handles, drag, the
 *  insert palette) and on-canvas text editing arrive next, with the editor co-pane covering text entry in
 *  the meantime. Native-only: off-desktop the compiler is absent and a desktop-only note stands in. */
export function TypstCanvasEditor({ documentKey, meta, sections, format, docTheme, docAccent }: TypstCanvasEditorProps) {
   const { t } = useLang()
   const mutations = useDocumentMutations()
   const { result, lastGoodResult, isCompileSlow, recompile } = useTypstCompile(documentKey, meta, sections, format, docTheme, docAccent)

   // The selected block's `blk-`-prefixed region id, held across recompiles so the ring survives an edit.
   const [selectedId, setSelectedId] = useState<string | null>(null)


   // The scrolling canvas column (for the reorder drop line's horizontal extent) and the active reorder.
   const scrollRef = useRef<HTMLDivElement>(null)
   const [reorder, setReorder] = useState<ReorderDrag | null>(null)

   // Which page images load now and which wait for idle, measured against the scrolling column.
   const [pageLoads] = useState(createPageLoadScheduler)
   useEffect(() => {
      const scroller = scrollRef.current
      if (scroller === null) return
      pageLoads.attach(scroller)
      return () => pageLoads.detach()
   }, [pageLoads])

   // Resolve the selection against the live model (not the click-map), so an edit is reflected at once. A
   // selection whose block no longer exists (for example right after a delete) resolves to null on its own,
   // so the toolbar and inspector clear and no region matches the stale id until the next click replaces it.
   const selection = selectedId === null
      ? null
      : resolveBlockSelection(sections, blockIdFromRegion(selectedId))

   // A selection jumps the editor co-pane to the same block, so the two surfaces stay in step.
   function handleSelect(regionId: string): void {
      setSelectedId(regionId)
      scrollAndFlash(`[data-block-id="${blockIdFromRegion(regionId)}"]`, 'nearest')
   }

   // A block missing from the last good render (added since) has no region to select or scroll to, so only
   // the editor co-pane, where every block type is edited, reveals it.
   function handleGoToError(blockId: string): void {
      const regionId = `blk-${blockId}`
      const scroller = scrollRef.current
      const region   = scroller?.querySelector(`[data-region-id="${regionId}"]`) ?? null
      if (scroller && region !== null) {
         setSelectedId(regionId)
         scrollToCenterWithin(scroller, region)
      }
      scrollAndFlash(`[data-block-id="${blockId}"]`, 'nearest')
      focusBlockSourceLine(blockId, quarantineById(lastGoodResult).get(blockId)?.blockLine ?? null)
   }

   // Structural operations for a top-level block; a nested (container-column) selection gets none, so its
   // toolbar and property controls stay out of this increment. Move up/down reinsert the block through the
   // relocate mutation and no-op at the section's ends.
   const ops: BlockOps | null =
      selection !== null && selection.container === null
         ? (() => {
            const sectionId = selection.sectionId
            const blockId   = selection.block.id
            const loc       = { kind: 'section', sectionId } as const
            return {
               moveUp: () => {
                  const body  = bodyOf(sections, sectionId)
                  const index = body.findIndex(block => block.id === blockId)
                  if (index <= 0) return
                  mutations.moveBlockAcross(loc, blockId, loc, body[index - 1].id)
               },
               moveDown: () => {
                  const body  = bodyOf(sections, sectionId)
                  const index = body.findIndex(block => block.id === blockId)
                  if (index === -1 || index >= body.length - 1) return
                  mutations.moveBlockAcross(loc, blockId, loc, body[index + 2]?.id ?? null)
               },
               duplicate: () => mutations.duplicateBlock(sectionId, blockId),
               remove:    () => mutations.removeBlock(sectionId, blockId),
               patch:     patch => mutations.updateBlock(sectionId, blockId, patch),
            }
         })()
         : null

   // Drag-to-reorder from the toolbar grip: snapshot the other blocks' on-screen positions at grab time,
   // track a drop line between them as the pointer moves, and relocate once on release (the render
   // recompiles then, not per frame). Top-level blocks only, matching the toolbar's other structural ops.
   function beginReorder(event: PointerEvent): void {
      if (selection === null || ops === null || selection.container !== null) return
      event.stopPropagation()
      event.preventDefault()
      event.currentTarget.setPointerCapture(event.pointerId)
      const canvas = scrollRef.current?.getBoundingClientRect()
      setReorder({
         blockId:     selection.block.id,
         sectionId:   selection.sectionId,
         targets:     buildDropTargets(sections, selection.block.id),
         canvasLeft:  canvas?.left ?? 0,
         canvasWidth: canvas?.width ?? 0,
         indicatorY:  null,
         drop:        null,
      })
   }

   function moveReorder(event: PointerEvent): void {
      const pointerY = event.clientY
      setReorder(current => {
         if (current === null) return current
         const index = current.targets.findIndex(target => pointerY < target.midY)
         if (index === -1) {
            const last = current.targets[current.targets.length - 1]
            return { ...current, indicatorY: last?.rectBottom ?? null, drop: last ? { sectionId: last.sectionId, beforeBlockId: null } : null }
         }
         const target = current.targets[index]
         return { ...current, indicatorY: target.rectTop, drop: { sectionId: target.sectionId, beforeBlockId: target.blockId } }
      })
   }

   function endReorder(event: PointerEvent): void {
      event.currentTarget.releasePointerCapture?.(event.pointerId)
      if (reorder !== null && reorder.drop !== null) {
         const from = { kind: 'section', sectionId: reorder.sectionId } as const
         const to   = { kind: 'section', sectionId: reorder.drop.sectionId } as const
         mutations.moveBlockAcross(from, reorder.blockId, to, reorder.drop.beforeBlockId)
      }
      setReorder(null)
   }

   const isDesktopOnly = result !== null && result.errors.length === 1 && result.errors[0] === NOT_TAURI_SENTINEL
   const errorStrip   = result !== null && !isDesktopOnly ? errorStripOf(result, t) : null
   const warningLines = result !== null && !isDesktopOnly && result.warnings.length > 0 ? diagnosticLines(result, 'warning') : null
   // Frames follow the compile the pages come from, so each one sits over the stand-in it was compiled with.
   const quarantine   = quarantineById(lastGoodResult)

   const toolbar: ReactNode =
      selection !== null && ops !== null
         ? <FloatingBlockToolbar block={selection.block} ops={ops} reorder={{ onPointerDown: beginReorder, onPointerMove: moveReorder, onPointerUp: endReorder }} />
         : null

   // Width the resize handles start from, and where they commit to; null disables them for a non-editable
   // (nested / stale) selection.
   const selectedWidthPct = selection !== null && ops !== null ? (selection.block.blockWidth ?? 100) : null
   function handleResizeWidth(percent: number): void {
      ops?.patch({ blockWidth: percent >= 100 ? undefined : percent })
   }

   return (
      <div className="flex h-full overflow-hidden">
         {/* ==== Canvas ==== */}
         <div className="flex min-w-0 flex-1 flex-col">
            <div className="shrink-0 flex items-center justify-between gap-2 border-b border-border px-2 py-1.5">
               <button
                  type="button"
                  onClick={recompile}
                  className="flex items-center gap-1.5 rounded-md border border-border px-2 py-1 text-xs font-medium text-muted transition-colors hover:bg-accent/8 hover:text-accent cursor-pointer"
               >
                  <RefreshCw size={13} />
                  {t.typstPreviewCompile}
               </button>
               {!isDesktopOnly && (
                  <TypstCompileStatus result={result} hasLastGoodResult={lastGoodResult !== null} isCompileSlow={isCompileSlow} />
               )}
            </div>

            <div
               ref={scrollRef}
               className="min-h-0 flex-1 overflow-y-auto bg-canvas px-6 py-8"
               onClick={() => setSelectedId(null)}
            >
               {isDesktopOnly ? (
                  <EmptyNote icon={<ScanEye size={20} className="text-accent/35" />} text={t.typstPreviewDesktopOnly} />
               ) : lastGoodResult !== null && lastGoodResult.pages.length > 0 ? (
                  // Pages and click-map come from the newest good compile (one that quarantined blocks included),
                  // so a failed one never blanks the canvas; its errors sit in a strip above the pages.
                  <div className="flex flex-col items-center gap-8">
                     {(errorStrip !== null || warningLines !== null) && (
                        <div className="flex w-full max-w-[760px] flex-col gap-2">
                           {errorStrip !== null && <TypstDiagnosticsStrip tone="error" title={errorStrip.title} lines={errorStrip.lines} onGoToError={handleGoToError} />}
                           {warningLines !== null && <TypstDiagnosticsStrip tone="warning" title={t.typstPreviewWarnings} lines={warningLines} />}
                        </div>
                     )}
                     {lastGoodResult.pages.map((page, pageIndex) => (
                        <CanvasPage
                           key={`${documentKey}:${pageIndex}`}
                           page={page}
                           docTheme={docTheme}
                           pageLoads={pageLoads}
                           regions={lastGoodResult.clickMap.filter(region => region.page === pageIndex)}
                           selectedId={selectedId}
                           onSelect={handleSelect}
                           toolbar={toolbar}
                           selectedWidthPct={selectedWidthPct}
                           onResizeWidth={handleResizeWidth}
                           quarantine={quarantine}
                           onGoToError={handleGoToError}
                        />
                     ))}
                  </div>
               ) : errorStrip !== null ? (
                  <div className="flex flex-col gap-2">
                     <TypstDiagnosticsStrip tone="error" title={errorStrip.title} lines={errorStrip.lines} onGoToError={handleGoToError} />
                  </div>
               ) : (
                  <EmptyNote icon={<ScanEye size={20} className="text-accent/35" />} text={t.typstPreviewEmpty} />
               )}
            </div>
         </div>

         {/* ==== Inspector ==== */}
         <div className="w-[264px] shrink-0 border-l border-border bg-raised">
            <BlockInspector selection={selection} ops={ops} />
         </div>

         {/* Reorder drop line, spanning the canvas column at the landing gap (viewport coordinates). */}
         {reorder !== null && reorder.indicatorY !== null && (
            <div
               className="pointer-events-none fixed z-50 h-0.5 bg-accent"
               style={{ top: reorder.indicatorY, left: reorder.canvasLeft, width: reorder.canvasWidth }}
            >
               <span className="absolute left-0 top-1/2 h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-accent" />
            </div>
         )}
      </div>
   )
}

interface EmptyNoteProps {
   icon: ReactNode
   text: string
}

function EmptyNote({ icon, text }: EmptyNoteProps) {
   return (
      <div className="mt-1 flex flex-col items-center gap-2 rounded-lg border border-dashed border-accent/25 bg-accent/[0.03] px-3 py-6 text-center">
         {icon}
         <span className="text-xs font-medium text-muted/60">{text}</span>
      </div>
   )
}

// ###########
// # HELPERS #
// ###########

/** A section's block body by id, or an empty array when the section is gone. */
function bodyOf(sections: Section[], sectionId: string): Block[] {
   return sections.find(section => section.id === sectionId)?.blocks ?? []
}

/** The reorder drop candidates: every top-level block except the dragged one, paired with its on-screen
 *  rect read from its region overlay in the DOM. A block that emits nothing has no region and is skipped.
 *  Viewport coordinates, captured once at drag start (the render does not change mid-drag). */
function buildDropTargets(sections: Section[], draggedId: string): DropTarget[] {
   const targets: DropTarget[] = []
   for (const section of sections) {
      for (const block of section.blocks) {
         if (block.id === draggedId) continue
         const element = document.querySelector(`[data-region-id="blk-${block.id}"]`)
         if (element === null) continue
         const rect = element.getBoundingClientRect()
         targets.push({
            sectionId:  section.id,
            blockId:    block.id,
            midY:       rect.top + rect.height / 2,
            rectTop:    rect.top,
            rectBottom: rect.bottom,
         })
      }
   }
   return targets
}
