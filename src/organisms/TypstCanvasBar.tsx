/*
 * The Typst canvas's top bar: Compile, the density level and the mode on the left (the mode leaves in Focused); the sample picker, Snap, the zoom and the compile
 * status on the right. It never overlaps: it measures itself and gives way in stages (lib/typst/canvasBarGiveWay),
 * first folding its labels to icons, then moving the trailing items into a More menu at its end, and only below
 * that scrolling sideways. Every folded word stays in a tooltip, every moved item stays one click away in the menu.
 */

// -- React Imports --
import { useRef, useState } from 'react'

// -- Icon Imports --
import { Ellipsis, Magnet, RefreshCw } from 'lucide-react'

// -- Type Imports --
import type { CanvasZoom, ZoomCommand } from '../lib/typst/canvasZoom'
import type { CatalogDensity } from '../lib/typst/blockKinds'
import type { CompileStatusInput } from '../lib/typst/compileStatusView'
import type { SampleSetEntry } from '../molecules/SampleSetSwitcher'

// -- Lib / Hook / Context Imports --
import { barFacts, presentBarItems } from '../lib/typst/canvasBarGiveWay'
import { canvasBarMenuEntries } from '../lib/typst/canvasBarMenu'
import { compileStatusView } from '../lib/typst/compileStatusView'
import { densityOptions } from '../lib/typst/densityOptions'
import { useCanvasBarGiveWay } from '../hooks/useCanvasBarGiveWay'
import { useLang } from '../contexts/LangContext'

// -- Component Imports --
import { SegmentedIconToggle } from '../atoms/SegmentedIconToggle'
import { ContextMenu } from '../molecules/ContextMenu'
import { SampleSetSwitcher } from '../molecules/SampleSetSwitcher'
import { TypstCompileStatus } from '../molecules/TypstCompileStatus'
import { useCompileProgress, type CompileProgressStore } from '../hooks/useTypstCompile'
import { TypstModeIndicator } from '../molecules/TypstModeIndicator'
import { TypstZoomControl } from '../molecules/TypstZoomControl'

// #############
// # CONSTANTS #
// #############

const MORE_MENU_WIDTH_PX = 248

// The gap between the More button and the menu under it.
const MORE_MENU_GAP_PX = 6

// The dot on the More button for a compile status that moved in and is not the calm green.
const ATTENTION_DOT = { yellow: 'bg-yellow', red: 'bg-red' } as const

// #########
// # TYPES #
// #########

interface TypstCanvasBarProps {
   /** The open tab's key: another document starts the measuring again from the full form. */
   documentKey: string
   isTemplate:  boolean
   onCompile:   () => void
   /** The sample picker's data; null on a document with no data fields. */
   samples: {
      entries:       readonly SampleSetEntry[]
      activeId:      string | null
      onShow:        (sampleId: string) => void
      /** Null when no sample is shown, so there is nothing to edit. */
      onEdit:        (() => void) | null
      onNewFromJson: () => void
   } | null
   isSnapping:   boolean
   onToggleSnap: () => void
   /** The zoom control's data; null while the page is not shown (no compiler). */
   zoom: { zoom: CanvasZoom; shownPercent: number | null; onCommand: (command: ZoomCommand) => void } | null
   /** The compile status's data; null while the page is not shown. */
   status: CompileStatusInput | null
   /** The compile's progress, read here alone so a compile starting and settling renders the bar, not the page. A
    *  compile shows as slow when either this or `status` says so. */
   progress?: CompileProgressStore | null
   /** The document's density level and its change; null where the bar offers no level. */
   density: { value: CatalogDensity; onChange: (density: CatalogDensity) => void } | null
}

// #############
// # COMPONENT #
// #############

export function TypstCanvasBar({ documentKey, isTemplate, onCompile, samples, isSnapping, onToggleSnap, zoom, status: statusInput, progress = null, density }: TypstCanvasBarProps) {
   const { t, lang } = useLang()
   const { isCompileSlow, isTypingBehind } = useCompileProgress(progress)
   const status = statusInput === null ? null : { ...statusInput, isCompileSlow: statusInput.isCompileSlow || isCompileSlow, isTypingBehind }
   const statusView = status === null ? null : compileStatusView(status, t)
   const present = presentBarItems({ status: statusView !== null, zoom: zoom !== null, snap: true, samples: samples !== null, density: density !== null })
   const shownSample = samples?.entries.find(sample => sample.id === samples.activeId)
   const { level, barRef, leftRef, rightRef } = useCanvasBarGiveWay(
      `${documentKey}|${lang}|${isTemplate}|${present.join('+')}|${density?.value === 'focused'}|${shownSample?.name ?? ''}`,
      present,
   )
   const facts = barFacts(level, present)

   const compactSnap = facts.isFolded
   const attention = facts.moved.has('status') && statusView !== null && statusView.dot !== 'green' ? statusView.dot : null

   return (
      <div
         ref={barRef}
         data-give-way-level={level}
         className="shrink-0 flex items-center justify-between gap-2 overflow-x-auto border-b border-border bg-frame px-2 py-1.5"
      >
         <div ref={leftRef} className="flex shrink-0 items-center gap-2">
            <button
               type="button"
               onClick={onCompile}
               title={facts.isFolded ? t.typstPreviewCompile : undefined}
               aria-label={facts.isFolded ? t.typstPreviewCompile : undefined}
               className="flex items-center gap-1.5 rounded-md border border-border px-2 py-1 text-xs font-medium text-muted transition-colors hover:bg-hover hover:text-text cursor-pointer"
            >
               <RefreshCw size={13} />
               {!facts.isFolded && t.typstPreviewCompile}
            </button>
            {density !== null && !facts.moved.has('density') && (
               <SegmentedIconToggle
                  options={densityOptions(t, facts.isFolded)}
                  value={density.value}
                  onChange={density.onChange}
                  ariaLabel={t.typstDensityTitle}
                  iconOnly={facts.isFolded}
               />
            )}
            {density?.value !== 'focused' && <TypstModeIndicator isTemplate={isTemplate} isCompact={facts.isFolded} />}
         </div>
         <div ref={rightRef} className="flex shrink-0 items-center gap-2">
            {samples !== null && !facts.moved.has('samples') && (
               <SampleSetSwitcher
                  samples={samples.entries}
                  activeId={samples.activeId}
                  onShow={samples.onShow}
                  onEdit={() => samples.onEdit?.()}
                  onNewFromJson={samples.onNewFromJson}
                  isCompact={facts.isFolded}
               />
            )}
            {!facts.moved.has('snap') && (
               <button
                  type="button"
                  aria-pressed={isSnapping}
                  aria-label={compactSnap ? t.typstCanvasSnap : undefined}
                  title={t.typstCanvasSnapTitle}
                  onClick={onToggleSnap}
                  className={`flex shrink-0 items-center gap-1.5 rounded-md border px-2 py-1 text-xs font-medium transition-colors cursor-pointer ${
                     isSnapping ? 'border-accent-fill/50 bg-accent-fill/14 text-accent-text' : 'border-border text-muted hover:bg-hover hover:text-text'
                  }`}
               >
                  <Magnet size={13} />
                  {!compactSnap && t.typstCanvasSnap}
               </button>
            )}
            {zoom !== null && !facts.moved.has('zoom') && <TypstZoomControl zoom={zoom.zoom} shownPercent={zoom.shownPercent} onCommand={zoom.onCommand} />}
            {status !== null && !facts.moved.has('status') && <TypstCompileStatus {...status} isCompact={facts.isFolded} />}
            {facts.hasMore && (
               <MoreMenu
                  attention={attention}
                  entries={canvasBarMenuEntries({
                     moved: facts.moved,
                     t,
                     samples,
                     isSnapping,
                     onToggleSnap,
                     zoom,
                     status: statusView,
                     density,
                  })}
               />
            )}
         </div>
      </div>
   )
}

// ########
// # MORE #
// ########

interface MoreMenuProps {
   entries:      ReturnType<typeof canvasBarMenuEntries>
   /** The compile status moved in here and is not the calm green: a dot of its color on the button says so. */
   attention:    'yellow' | 'red' | null
}

function MoreMenu({ entries, attention }: MoreMenuProps) {
   const { t } = useLang()
   const [menuAt, setMenuAt] = useState<{ x: number; y: number } | null>(null)
   const buttonRef = useRef<HTMLButtonElement>(null)
   // A press on the button while its menu is open closes the menu; the click that follows must not open it again.
   const closedByPress = useRef(false)

   function toggleMenu(): void {
      if (closedByPress.current) {
         closedByPress.current = false
         return
      }
      const box = buttonRef.current?.getBoundingClientRect()
      if (box === undefined) return
      setMenuAt({ x: box.right - MORE_MENU_WIDTH_PX, y: box.bottom + MORE_MENU_GAP_PX })
   }

   return (
      <>
         <button
            ref={buttonRef}
            type="button"
            data-bar-more=""
            title={t.typstBarMore}
            aria-label={t.typstBarMore}
            aria-haspopup="menu"
            aria-expanded={menuAt !== null}
            onPointerDown={() => { closedByPress.current = menuAt !== null }}
            onClick={toggleMenu}
            className={`relative flex h-[26px] w-7 shrink-0 cursor-pointer items-center justify-center rounded-md border border-border text-muted transition-colors hover:bg-hover hover:text-text ${
               menuAt !== null ? 'bg-hover text-text' : ''
            }`}
         >
            <Ellipsis size={14} />
            {attention !== null && <span className={`absolute right-0.5 top-0.5 h-1.5 w-1.5 rounded-full ${ATTENTION_DOT[attention]}`} />}
         </button>
         {menuAt !== null && <ContextMenu position={menuAt} entries={entries} width={MORE_MENU_WIDTH_PX} onClose={() => setMenuAt(null)} />}
      </>
   )
}
