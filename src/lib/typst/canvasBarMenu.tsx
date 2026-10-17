/*
 * The More menu of the Typst canvas bar: the items that gave way, each as the rows its control had, so every one
 * stays one click away with its label, its state and its shortcut. They run in the bar's own order: the sample
 * picker, Snap, the zoom, then the compile status as a line of words.
 */

// -- Icon Imports --
import { Magnet } from 'lucide-react'

// -- Type Imports --
import type { T } from '../i18n'
import type { ContextMenuEntry } from '../../molecules/ContextMenu'
import type { SampleSetEntry } from '../../molecules/SampleSetSwitcher'
import type { BarItem } from './canvasBarGiveWay'
import type { CanvasZoom, ZoomCommand } from './canvasZoom'
import type { CompileStatusView } from './compileStatusView'

// -- Lib Imports --
import { zoomLevelText, zoomMenuEntries } from './zoomMenu'

// #########
// # TYPES #
// #########

export interface CanvasBarMenuInput {
   moved: ReadonlySet<BarItem>
   t:     T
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
   /** The zoom's state and command; null while the page is not shown. */
   zoom: { zoom: CanvasZoom; shownPercent: number | null; onCommand: (command: ZoomCommand) => void } | null
   status: CompileStatusView | null
}

// ##############
// # PUBLIC API #
// ##############

export function canvasBarMenuEntries({ moved, t, samples, isSnapping, onToggleSnap, zoom, status }: CanvasBarMenuInput): ContextMenuEntry[] {
   const groups: ContextMenuEntry[][] = []

   if (moved.has('samples') && samples !== null) {
      groups.push([
         { type: 'header', label: t.typstBarMoreSamples },
         ...samples.entries.map((sample): ContextMenuEntry => ({
            id:       `bar-sample-${sample.id}`,
            label:    sample.name,
            hint:     sample.countText === '' ? undefined : sample.countText,
            checked:  sample.id === samples.activeId,
            onSelect: () => samples.onShow(sample.id),
         })),
         { id: 'bar-sample-edit', label: t.typstDataEditSamples, disabled: samples.onEdit === null, onSelect: () => samples.onEdit?.() },
         { id: 'bar-sample-new', label: t.typstDataNewFromJson, onSelect: samples.onNewFromJson },
      ])
   }

   if (moved.has('snap')) {
      groups.push([
         { id: 'bar-snap', label: t.typstCanvasSnap, icon: <Magnet size={14} />, title: t.typstCanvasSnapTitle, checked: isSnapping, onSelect: onToggleSnap },
      ])
   }

   if (moved.has('zoom') && zoom !== null) {
      groups.push([
         { type: 'header', label: t.typstZoomTitle.replace('{level}', () => zoomLevelText(zoom.zoom, zoom.shownPercent, t)) },
         ...zoomMenuEntries(zoom.zoom, t, zoom.onCommand),
      ])
   }

   if (moved.has('status') && status !== null) {
      groups.push([{ type: 'note', label: status.text }])
   }

   return groups.flatMap((group, index): ContextMenuEntry[] => (index === 0 ? group : [{ type: 'separator' }, ...group]))
}
