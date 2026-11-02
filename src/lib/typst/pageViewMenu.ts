/*
 * View > Page view of a Typst document: Rulers and Guides, then zoom in and out, then Fit width, Fit page and Actual
 * size. The items are disabled while the page is not shown.
 */

// -- Type Imports --
import type { T } from '../i18n'
import type { CanvasZoom, ZoomCommand } from './canvasZoom'
import type { ViewMenuAction, ViewMenuGroup } from '../../molecules/ViewMenu'

// -- Utils Imports --
import { shortcutText } from '../shortcuts/shortcutText'
import { zoomFitItems, zoomStepItems } from './zoomMenu'

// #########
// # TYPES #
// #########

/** What Page view shows and runs: the View menu's group and the Typst page's own menus read one object. */
export interface PageViewInput {
   zoom:           CanvasZoom
   /** Runs a zoom; null while the page is not shown. */
   onZoomCommand:  ((command: ZoomCommand) => void) | null
   showRulers:     boolean
   /** Shows or hides the rulers; null while the page is not shown. */
   onToggleRulers: (() => void) | null
   showGuides:     boolean
   /** Shows or hides the guides; null while the page is not shown. */
   onToggleGuides: (() => void) | null
}

// ##############
// # PUBLIC API #
// ##############

export function pageViewGroup({ zoom, onZoomCommand, showRulers, onToggleRulers, showGuides, onToggleGuides }: PageViewInput, t: T): ViewMenuGroup {
   const rulers: ViewMenuAction = {
      id:       'rulers',
      label:    t.typstViewRulers,
      shortcut: shortcutText('rulers', t),
      checked:  showRulers,
      disabled: onToggleRulers === null,
      onSelect: () => onToggleRulers?.(),
   }
   const guides: ViewMenuAction = {
      id:       'guides',
      label:    t.typstViewGuides,
      shortcut: shortcutText('guides', t),
      checked:  showGuides,
      disabled: onToggleGuides === null,
      onSelect: () => onToggleGuides?.(),
   }
   const stepItems = zoomStepItems(t)
   const fitItems = zoomFitItems(zoom, t)
   const zoomActions: ViewMenuAction[] = [...stepItems, ...fitItems].map(item => ({
      id:              item.id,
      label:           item.label,
      shortcut:        item.shortcut,
      checked:         item.checked,
      disabled:        onZoomCommand === null,
      separatorBefore: item === stepItems[0] || item === fitItems[0],
      onSelect:        () => onZoomCommand?.(item.command),
   }))
   return { header: t.typstViewPageGroup, items: [rulers, guides, ...zoomActions] }
}
