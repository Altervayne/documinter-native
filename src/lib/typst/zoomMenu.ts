/*
 * The zoom's menu items, shared by the canvas toolbar's zoom menu and the View menu: zoom in and out, the three
 * named zooms, and the presets the toolbar menu adds. Each item carries the command it runs and whether it is the
 * current zoom.
 */

// -- Type Imports --
import type { T } from '../i18n'
import type { CanvasZoom, ZoomCommand } from './canvasZoom'
import type { ContextMenuEntry } from '../../molecules/ContextMenu'

// -- Utils Imports --
import { shortcutText } from '../shortcuts/shortcutText'
import { FIT_WIDTH, percentZoom, ZOOM_PRESETS, zoomPercentText } from './canvasZoom'

// #########
// # TYPES #
// #########

export interface ZoomMenuItem {
   id:        string
   label:     string
   shortcut?: string
   checked:   boolean
   command:   ZoomCommand
}

// ##############
// # PUBLIC API #
// ##############

/** Zoom in and zoom out. */
export function zoomStepItems(t: T): ZoomMenuItem[] {
   return [
      { id: 'zoom-in', label: t.typstZoomIn, shortcut: shortcutText('zoomIn', t), checked: false, command: { kind: 'step', direction: 1 } },
      { id: 'zoom-out', label: t.typstZoomOut, shortcut: shortcutText('zoomOut', t), checked: false, command: { kind: 'step', direction: -1 } },
   ]
}

/** Fit width, Fit page and Actual size, the current one checked. */
export function zoomFitItems(zoom: CanvasZoom, t: T): ZoomMenuItem[] {
   return [
      { id: 'zoom-fit-width', label: t.typstZoomFitWidth, shortcut: shortcutText('zoomFitWidth', t), checked: zoom.kind === 'fitWidth', command: { kind: 'set', zoom: FIT_WIDTH } },
      { id: 'zoom-fit-page', label: t.typstZoomFitPage, checked: zoom.kind === 'fitPage', command: { kind: 'set', zoom: { kind: 'fitPage' } } },
      {
         id:       'zoom-actual',
         label:    `${t.typstZoomActual} (${zoomPercentText(100, t.typstZoomPercent)})`,
         shortcut: shortcutText('zoomActual', t),
         checked:  isPercentAt(zoom, 100),
         command:  { kind: 'set', zoom: percentZoom(100) },
      },
   ]
}

/** The toolbar menu's levels, the current one checked. */
export function zoomPresetItems(zoom: CanvasZoom, t: T): ZoomMenuItem[] {
   return ZOOM_PRESETS.map(percent => ({
      id:      `zoom-${percent}`,
      label:   zoomPercentText(percent, t.typstZoomPercent),
      checked: isPercentAt(zoom, percent),
      command: { kind: 'set', zoom: percentZoom(percent) },
   }))
}

/** The whole zoom menu as menu entries: zoom in and out, the three named zooms, then the levels. Every item is
 *  disabled while `onCommand` is null (the page is not shown). */
export function zoomMenuEntries(zoom: CanvasZoom, t: T, onCommand: ((command: ZoomCommand) => void) | null): ContextMenuEntry[] {
   const entryOf = (item: ZoomMenuItem): ContextMenuEntry => ({
      id:       item.id,
      label:    item.label,
      shortcut: item.shortcut,
      checked:  item.checked,
      disabled: onCommand === null,
      onSelect: () => onCommand?.(item.command),
   })
   return [
      ...zoomStepItems(t).map(entryOf),
      { type: 'separator' },
      ...zoomFitItems(zoom, t).map(entryOf),
      { type: 'separator' },
      ...zoomPresetItems(zoom, t).map(entryOf),
   ]
}

/** The zoom as its level reads: Fit width by name, any other zoom as the percent the page is shown at; empty
 *  before the page has measured itself. */
export function zoomLevelText(zoom: CanvasZoom, shownPercent: number | null, t: T): string {
   if (zoom.kind === 'fitWidth') return t.typstZoomFitWidth
   return shownPercent === null ? '' : zoomPercentText(shownPercent, t.typstZoomPercent)
}

// ###########
// # HELPERS #
// ###########

function isPercentAt(zoom: CanvasZoom, percent: number): boolean {
   return zoom.kind === 'percent' && Math.round(zoom.percent) === percent
}
