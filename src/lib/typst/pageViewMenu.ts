/*
 * View > Page view of a Typst document: Rulers and Guides (a submenu: Show guides, one entry per guide category,
 * New guide), then zoom in and out, then Fit width, Fit page and Actual size. The items are disabled while the page
 * is not shown; the category entries are also disabled while the guides are off, their checks kept.
 */

// -- Icon Imports --
import { createElement } from 'react'
import { Plus } from 'lucide-react'

// -- Type Imports --
import type { T } from '../i18n'
import type { CanvasZoom, ZoomCommand } from './canvasZoom'
import type { ResolvedGuideCategory } from './model/guideCategories'
import type { ViewMenuAction, ViewMenuGroup, ViewMenuSubmenu } from '../../molecules/ViewMenu'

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
   /** Every guide category in the document's order, Uncategorized last. */
   guideCategories: readonly ResolvedGuideCategory[]
   /** Shows or hides a category (null for Uncategorized); null while the page is not shown. */
   onToggleGuideCategory: ((categoryId: string | null) => void) | null
   /** Opens the New guide window; null while the page is not shown. */
   onNewGuide: (() => void) | null
}

// ##############
// # PUBLIC API #
// ##############

export function pageViewGroup(
   { zoom, onZoomCommand, showRulers, onToggleRulers, showGuides, onToggleGuides, guideCategories, onToggleGuideCategory, onNewGuide }: PageViewInput,
   t: T,
): ViewMenuGroup {
   const rulers: ViewMenuAction = {
      id:       'rulers',
      label:    t.typstViewRulers,
      shortcut: shortcutText('rulers', t),
      checked:  showRulers,
      disabled: onToggleRulers === null,
      onSelect: () => onToggleRulers?.(),
   }
   const showGuidesAction: ViewMenuAction = {
      id:       'show-guides',
      label:    t.typstViewShowGuides,
      shortcut: shortcutText('guides', t),
      checked:  showGuides,
      disabled: onToggleGuides === null,
      onSelect: () => onToggleGuides?.(),
   }
   const categoryActions: ViewMenuAction[] = guideCategories.map(category => ({
      id:       `guide-category:${category.id ?? 'uncategorized'}`,
      label:    category.name ?? t.typstGuideUncategorized,
      checked:  category.isShown,
      disabled: !showGuides || onToggleGuideCategory === null,
      swatch:   category.color,
      locked:   category.isLocked,
      onSelect: () => onToggleGuideCategory?.(category.id),
   }))
   const newGuideAction: ViewMenuAction = {
      id:       'new-guide',
      label:    t.typstGuideNew,
      checked:  false,
      disabled: onNewGuide === null,
      icon:     createElement(Plus, { size: 13 }),
      onSelect: () => onNewGuide?.(),
   }
   const guides: ViewMenuSubmenu = {
      kind:     'submenu',
      id:       'guides',
      label:    t.typstViewGuides,
      disabled: onToggleGuides === null,
      entries:  [showGuidesAction, { kind: 'separator' }, ...categoryActions, { kind: 'separator' }, newGuideAction],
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
