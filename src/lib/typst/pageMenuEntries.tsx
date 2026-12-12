/*
 * The menu of the Typst page where no node is: empty page space, and the canvas around the pages. On a page in
 * content mode: a title naming the page, Insert here (the catalog's frequent kinds, each landing where a card dropped
 * at the pointer would), Page view (Rulers, Guides, a guide at the pointer, the zoom, Highlight data fields on a data
 * document), then the whole Document menu, as the header has it. On a page in template mode: the template's own
 * kinds to insert, Paste, Done, and Page view. Paste follows Insert here in both modes. Outside every page, nothing is "here": Page view and the Document menu.
 *
 * Pure, as the node menu is: every effect goes through `commands`, and the drops are read off the page by the caller.
 */

// -- Icon Imports --
import { Blocks, Check, Database, FileText, LayoutTemplate, Plus, SeparatorHorizontal, SeparatorVertical, ZoomIn } from 'lucide-react'

// -- Lib Imports --
import { buildDocumentMenuEntries } from '../documentMenuEntries'
import { blockKindLabel, isOfferedAt } from './blockKinds'
import { dropListPlace } from './catalogDropTarget'
import { pasteEntry } from './clipboardMenuEntries'
import { TYPST_DOCUMENT_LOOK } from './emitDocument'
import { insertRefusal } from './insertRefusal'
import { densityOf } from './model/density'
import { findMaster } from './model/nodeIndex'
import { canAnchor } from './model/placedAnchors'
import { newGuideCategory } from './newGuideDefaults'
import { FLOW_INSERT_KINDS, TEMPLATE_INSERT_KINDS, menuGroup, tidyMenu } from './nodeMenuEntries'
import { pageViewGroup } from './pageViewMenu'
import { zoomLevelText, zoomMenuEntries } from './zoomMenu'

// -- Component Imports --
import { TypstBlockIcon } from '../../atoms/TypstBlockIcon'

// -- Type Imports --
import type { HighlightDataFieldsToggle } from '../../contexts/typstShell'
import type { ContextMenuEntry, ContextMenuItem } from '../../molecules/ContextMenu'
import type { TypstDocumentMenuOptions } from '../documentMenuEntries'
import type { T } from '../i18n'
import type { CatalogBlockKind } from './blockKinds'
import type { CatalogDropTarget } from './catalogDropTarget'
import type { PasteAvailability } from './clipboard/menuState'
import type { GuideAxis } from './guideGesture'
import type { NodeId, TypstDocument } from './model/types'
import type { PageViewInput } from './pageViewMenu'
import type { ViewMenuAction } from '../../molecules/ViewMenu'

// #########
// # TYPES #
// #########

/** Where the right-click landed: empty space on a page (0-based, with the page template it is laid out with), or
 *  the canvas around the pages. */
export type PageMenuPlace =
   | { kind: 'page'; page: number; masterId: NodeId }
   | { kind: 'outside' }

/** What the page menu runs. A kind is inserted where it lands at the pointer the menu was opened at. */
export interface PageMenuCommands {
   insertHere:    (kind: CatalogBlockKind) => void
   /** Pastes the clipboard's blocks where they would land at the pointer the menu was opened at. */
   paste:         () => void
   /** Shows the Blocks panel with its search focused. */
   revealCatalog: () => void
   /** A new guide at the pointer, landing as a ruler drag released there would. */
   addGuide:      (axis: GuideAxis) => void
   leaveTemplate: () => void
}

export interface PageMenuInput {
   t:                T
   document:         TypstDocument
   /** The page template open in template mode; null in content mode. */
   templateMasterId: NodeId | null
   place:            PageMenuPlace
   /** Where a card of each kind dropped at the pointer would land; null where it lands nowhere. */
   dropOf:           (kind: CatalogBlockKind) => CatalogDropTarget | null
   /** Whether Paste can be used here and, if not, why; absent reads as usable. */
   paste?:           PasteAvailability
   /** Page view, as the View menu has it; null with no page to view. */
   pageView:         PageViewInput | null
   /** The percent the page is shown at, for the zoom's level. */
   zoomPercent:      number | null
   /** Highlight data fields, offered on a data document only; null elsewhere. */
   highlight:        HighlightDataFieldsToggle | null
   /** The category the tab's last guide went to (null for Uncategorized), where a guide added here goes. */
   lastGuideCategory: string | null
   /** The Document menu, as the header has it; null without one. */
   documentMenu:     TypstDocumentMenuOptions | null
   commands:         PageMenuCommands
}

// #############
// # CONSTANTS #
// #############

const ICON = 13

// ##############
// # PUBLIC API #
// ##############

/** A Typst document's Document menu entries: the header's Document menu and the page background read this list. */
export function typstDocumentMenuEntries(t: T, options: TypstDocumentMenuOptions): ContextMenuEntry[] {
   return buildDocumentMenuEntries({ t, docTheme: TYPST_DOCUMENT_LOOK.docTheme, docAccent: TYPST_DOCUMENT_LOOK.docAccent, ...options })
}

/** The page background's menu, or the menu around the pages. */
export function pageMenuEntries(input: PageMenuInput): ContextMenuEntry[] {
   const { t, document, templateMasterId, place, documentMenu, commands } = input
   if (place.kind === 'outside') {
      return tidyMenu([
         ...pageViewEntries(input),
         ...(documentMenu === null ? [] : [{ type: 'separator' } as const, ...typstDocumentMenuEntries(t, documentMenu)]),
      ])
   }
   if (templateMasterId === null) {
      return tidyMenu([
         { type: 'title', label: t.typstMenuTitlePage.replace('{page}', String(place.page + 1)), icon: <FileText size={14} /> },
         ...insertHereEntries(input),
         pasteEntry(t, input.paste ?? { allowed: true }, commands.paste),
         ...pageViewEntries(input),
         ...(documentMenu === null ? [] : [{ type: 'separator' } as const, ...typstDocumentMenuEntries(t, documentMenu)]),
      ])
   }
   const name = findMaster(document, templateMasterId)?.name ?? ''
   return tidyMenu([
      { type: 'title', label: t.typstMenuTitleNamed.replace('{kind}', () => t.typstModeTemplate).replace('{name}', () => name), icon: <LayoutTemplate size={14} /> },
      ...insertHereEntries(input),
      pasteEntry(t, input.paste ?? { allowed: true }, commands.paste),
      ...menuGroup(t.typstModeTemplate, [
         { id: 'templateDone', label: t.typstTemplateDone, icon: <Check size={ICON} />, shortcut: t.typstTemplateBannerKey, onSelect: commands.leaveTemplate },
      ]),
      ...pageViewEntries(input),
   ])
}

// ##########
// # GROUPS #
// ##########

/** Insert here: the kinds that land at the pointer, each refused where the model refuses it; nothing when no kind
 *  lands there (a page laid out with another template while one is open). */
function insertHereEntries(input: PageMenuInput): ContextMenuEntry[] {
   const { t, document, templateMasterId, dropOf, commands } = input
   const kinds = templateMasterId === null ? FLOW_INSERT_KINDS : TEMPLATE_INSERT_KINDS
   const items: ContextMenuEntry[] = []
   for (const kind of kinds) {
      if (!isOfferedAt(kind, densityOf(document))) continue
      const item: Omit<ContextMenuItem, 'onSelect'> = { id: `insert:${kind}`, label: blockKindLabel(kind, t), icon: <TypstBlockIcon kind={kind} size={ICON} /> }
      const target = dropOf(kind)
      if (target === null) {
         // A placed item moves with a block of the flow: with none to anchor to, it says why, as its drop does.
         if (kind === 'placed' && templateMasterId === null && !document.flow.some(canAnchor)) {
            items.push({ ...item, disabled: true, title: t.typstPlacedDropNoAnchorWhy, onSelect: () => {} })
         }
         continue
      }
      const list = dropListPlace(target)
      const refusal = list === null ? null : insertRefusal(document, kind, list.parent, list.index, t)
      if (refusal === 'other') continue
      const reason = refusal === 'topLevelOnly' ? t.typstMenuTopLevelOnly : refusal === 'insideRepeat' ? t.typstMenuInsideRepeat : undefined
      items.push({ ...item, disabled: reason !== undefined, hint: reason, title: reason, onSelect: () => commands.insertHere(kind) })
   }
   if (items.length === 0) return []
   items.push({ type: 'separator' }, { id: 'insert:all', label: t.typstMenuAllBlocks, icon: <Blocks size={ICON} />, onSelect: commands.revealCatalog })
   return [{ type: 'submenu', id: 'insertHere', label: t.typstMenuInsertHere, icon: <Plus size={ICON} />, entries: items }]
}

/** Page view: Rulers and Guides as the View menu has them, a guide at the pointer on a page, the zoom, and
 *  Highlight data fields on a data document. */
function pageViewEntries(input: PageMenuInput): ContextMenuEntry[] {
   const { t, document, place, pageView, zoomPercent, highlight, lastGuideCategory, commands } = input
   const items: ContextMenuEntry[] = []
   if (pageView !== null) {
      for (const item of pageViewGroup(pageView, t).items) {
         // The page menu keeps one Guides check: the View menu's Show guides, under the submenu's label.
         const action = 'kind' in item ? item.entries.find((entry): entry is ViewMenuAction => 'id' in entry && entry.id === 'show-guides') : item
         if (action === undefined || (item.id !== 'rulers' && item.id !== 'guides')) continue
         items.push({ id: item.id, label: item.label, shortcut: action.shortcut, checked: action.checked, disabled: action.disabled, onSelect: action.onSelect })
      }
   }
   if (place.kind === 'page') {
      const isLocked = newGuideCategory(document, lastGuideCategory).isLocked
      const refused = isLocked ? { disabled: true, hint: t.typstGuidesLocked, title: t.typstGuidesLocked } : {}
      items.push(
         { id: 'guide:vertical', label: t.typstMenuAddGuideVertical, icon: <SeparatorVertical size={ICON} />, ...refused, onSelect: () => commands.addGuide('vertical') },
         { id: 'guide:horizontal', label: t.typstMenuAddGuideHorizontal, icon: <SeparatorHorizontal size={ICON} />, ...refused, onSelect: () => commands.addGuide('horizontal') },
      )
   }
   if (pageView !== null) {
      items.push({
         type:    'submenu',
         id:      'zoom',
         label:   t.typstZoomTitle.replace('{level}', () => zoomLevelText(pageView.zoom, zoomPercent, t)),
         icon:    <ZoomIn size={ICON} />,
         entries: zoomMenuEntries(pageView.zoom, t, pageView.onZoomCommand),
      })
   }
   if (highlight !== null) {
      items.push({ id: 'highlight', label: t.viewHighlightDataFields, icon: <Database size={ICON} />, checked: highlight.isOn, onSelect: highlight.onToggle })
   }
   return menuGroup(t.typstViewPageGroup, items)
}
