// ###############################################################################################
// # PANEL REGISTRY                                                                              #
// #                                                                                             #
// # The catalog of dockable side panels: their identity (icon + title), their applicability to  #
// # the current document, and their default dock side. This is metadata only. The rendered      #
// # panel bodies are supplied by App to DockHost as a Record<PanelId, ReactNode>, the same way   #
// # App feeds the center panes to WorkspaceLayout, so a body can be hosted by a dock tab today   #
// # or a floating window later without the registry owning any React render logic.              #
// #                                                                                             #
// # Adding a panel is a new entry here plus a body wired in App. No dock chrome changes.         #
// ###############################################################################################

// -- Icon Imports --
import {
   PanelsTopLeft, BookOpen, Anchor, Ruler, Image as ImageIcon, PanelLeft, LayoutTemplate, Blocks, MousePointerClick, TableOfContents, Database,
   Split, Palette,
} from 'lucide-react'
import type { ReactNode } from 'react'

// -- Type Imports --
import type { PanelId, DockSide } from './dockLayout'
import type { FirstPlacementRules } from './dockPolicy'
import type { PageKind } from './format'
import type { T } from './i18n'
import type { DocumentKind } from '../types'

// #########
// # TYPES #
// #########

/** What a panel's `isApplicable` needs about the active document. Grows as panels need more context. */
export interface PanelContext {
   /** The active document's kind: the Documint panels (pages, anchors, page setup, presentation,
    *  navigation) edit Documint sections and chrome, which a Typst document does not carry. */
   documentKind: DocumentKind
   /** The active document's page-format kind, so Pages can require a paged (A4) document. */
   formatKind: PageKind
   /** True in preview (read-only) mode, where the page-editing sorter has nothing to act on. */
   readOnly:   boolean
}

export interface PanelDescriptor {
   id:    PanelId
   /** Identity on tabs and the collapsed rail. */
   icon:  ReactNode
   /** Localized panel title. */
   title: (t: T) => string
   /** Whether the panel can be shown for the current document. An inapplicable panel keeps its place in
    *  the dock (or its floating window) and is only hidden, and it is left out of the panel toggles. */
   isApplicable: (context: PanelContext) => boolean
   /** Side the panel first docks to when it has never been placed (Structure left, Pages right). */
   defaultSide: DockSide
   /** Whether the panel may be popped out into a floating window. */
   canFloat: boolean
   /** Whether the panel auto-docks the first time it applies (Structure / Pages / Anchors do), or per document
    *  kind when it is open on one and closed on the other. A
    *  default-closed panel never auto-opens: it stays hidden until the user reveals it, even though it
    *  is applicable. The settings-editor panels (Page setup, Presentation, Document nav) are all
    *  default-closed so they do not clutter a fresh document with three open editors. */
   defaultOpen: boolean | Record<DocumentKind, boolean>
   /** Docks above the column's existing groups the first time it opens, instead of below them. */
   defaultAtTop?: boolean
   /** Joins this panel's group as a background tab the first time it opens, when that panel is docked. */
   defaultTabHost?: PanelId
}

// ############
// # REGISTRY #
// ############

export const PANEL_REGISTRY: Record<PanelId, PanelDescriptor> = {
   structure: {
      id:           'structure',
      icon:         <PanelsTopLeft size={16} />,
      title:        translations => translations.structure,
      isApplicable: () => true,
      defaultSide:  'left',
      canFloat:     true,
      defaultOpen:  true,
   },
   pages: {
      id:           'pages',
      icon:         <BookOpen size={16} />,
      title:        translations => translations.pageSorterTitle,
      // Pages only makes sense for a paged (A4) document being edited; an infinite canvas has no
      // discrete pages, and preview mode has nothing for the sorter to reorder.
      isApplicable: context => context.documentKind === 'documint' && context.formatKind !== 'infinite' && !context.readOnly,
      defaultSide:  'right',
      canFloat:     true,
      defaultOpen:  true,
   },
   anchors: {
      id:           'anchors',
      icon:         <Anchor size={16} />,
      title:        translations => translations.anchorsPanel,
      // A navigation aid: it lists every deep-link handle in the document, so it is useful in any
      // format and in preview too (navigation still works read-only).
      isApplicable: context => context.documentKind === 'documint',
      defaultSide:  'left',
      canFloat:     true,
      defaultOpen:  true,
   },
   pagesetup: {
      id:           'pagesetup',
      icon:         <Ruler size={16} />,
      title:        translations => translations.formatWindowTitle,
      // Editing surface, not a preview aid: the format controls only mean something while the document
      // is being edited, so it is applicable outside read-only (preview) mode.
      isApplicable: context => context.documentKind === 'documint' && !context.readOnly,
      defaultSide:  'right',
      canFloat:     true,
      defaultOpen:  false,
   },
   presentation: {
      id:           'presentation',
      icon:         <ImageIcon size={16} />,
      title:        translations => translations.presentationWindowTitle,
      isApplicable: context => context.documentKind === 'documint' && !context.readOnly,
      defaultSide:  'right',
      canFloat:     true,
      defaultOpen:  false,
   },
   documentnav: {
      id:           'documentnav',
      icon:         <PanelLeft size={16} />,
      title:        translations => translations.navigationWindowTitle,
      isApplicable: context => context.documentKind === 'documint' && !context.readOnly,
      defaultSide:  'right',
      canFloat:     true,
      defaultOpen:  false,
   },
   templates: {
      id:           'templates',
      icon:         <LayoutTemplate size={16} />,
      title:        translations => translations.binderTemplates,
      // An editing surface (save current, apply to current), not a preview aid. It lists the templates of the active
      // document's type.
      isApplicable: context => !context.readOnly,
      defaultSide:  'right',
      canFloat:     true,
      defaultOpen:  false,
   },
   blocks: {
      id:           'blocks',
      icon:         <Blocks size={16} />,
      title:        translations => translations.typstBlocksPanel,
      // A Typst tab has nothing to insert into while previewing, so it hides the catalog; a Documint tab keeps it
      // there, disabled, so toggling Preview does not shift the canvas.
      isApplicable: context => context.documentKind === 'documint' || !context.readOnly,
      defaultSide:  'left',
      canFloat:     true,
      // Open on a Typst tab, where it is the main way to insert; closed on a Documint tab, reachable from View.
      defaultOpen:  { typst: true, documint: false },
      defaultAtTop: true,
   },
   block: {
      id:           'block',
      icon:         <MousePointerClick size={16} />,
      title:        translations => translations.typstBlockPanel,
      isApplicable: context => context.documentKind === 'typst' && !context.readOnly,
      defaultSide:  'right',
      canFloat:     true,
      defaultOpen:  true,
      defaultAtTop: true,
   },
   outline: {
      id:             'outline',
      icon:           <TableOfContents size={16} />,
      title:          translations => translations.typstOutlinePanel,
      isApplicable:   context => context.documentKind === 'typst' && !context.readOnly,
      defaultSide:    'left',
      canFloat:       true,
      defaultOpen:    true,
      defaultTabHost: 'structure',
   },
   data: {
      id:             'data',
      icon:           <Database size={16} />,
      title:          translations => translations.typstDataPanel,
      // Fields are put into the page like blocks, so they sit with the catalog on the insert side.
      isApplicable:   context => context.documentKind === 'typst' && !context.readOnly,
      defaultSide:    'left',
      canFloat:       true,
      defaultOpen:    true,
      defaultTabHost: 'blocks',
   },
   conditionals: {
      id:             'conditionals',
      icon:           <Split size={16} />,
      title:          translations => translations.typstConditionalsPanel,
      // Every rule of the document, to find one's way around its logic, beside the other whole-document views.
      isApplicable:   context => context.documentKind === 'typst' && !context.readOnly,
      defaultSide:    'left',
      canFloat:       true,
      defaultOpen:    true,
      defaultTabHost: 'structure',
   },
   styles: {
      id:             'styles',
      icon:           <Palette size={16} />,
      title:          translations => translations.typstStylesPanel,
      isApplicable:   context => context.documentKind === 'typst' && !context.readOnly,
      defaultSide:    'right',
      canFloat:       true,
      defaultOpen:    false,
      defaultTabHost: 'block',
   },
}

/** All registered panel ids, in a stable order (used to iterate the catalog). */
export const ALL_PANEL_IDS: PanelId[] = Object.keys(PANEL_REGISTRY) as PanelId[]

/** The subset of panels applicable to the current document. */
export function applicablePanels(context: PanelContext): PanelId[] {
   return ALL_PANEL_IDS.filter(panelId => PANEL_REGISTRY[panelId].isApplicable(context))
}

/** The registry's default-side lookup, in the shape the dock policy expects. */
export const DEFAULT_PANEL_SIDES: Record<PanelId, DockSide> = {
   structure:    PANEL_REGISTRY.structure.defaultSide,
   pages:        PANEL_REGISTRY.pages.defaultSide,
   anchors:      PANEL_REGISTRY.anchors.defaultSide,
   pagesetup:    PANEL_REGISTRY.pagesetup.defaultSide,
   presentation: PANEL_REGISTRY.presentation.defaultSide,
   documentnav:  PANEL_REGISTRY.documentnav.defaultSide,
   templates:    PANEL_REGISTRY.templates.defaultSide,
   blocks:       PANEL_REGISTRY.blocks.defaultSide,
   block:        PANEL_REGISTRY.block.defaultSide,
   outline:      PANEL_REGISTRY.outline.defaultSide,
   data:         PANEL_REGISTRY.data.defaultSide,
   conditionals: PANEL_REGISTRY.conditionals.defaultSide,
   styles:       PANEL_REGISTRY.styles.defaultSide,
}

/** The panels that auto-dock the first time they apply to a document kind, derived from each descriptor's
 *  `defaultOpen`. The dock policy consults this so a default-closed panel with no prior memory is never auto-opened. */
export const PANELS_DEFAULT_OPEN: Record<DocumentKind, ReadonlySet<PanelId>> = {
   documint: defaultOpenPanels('documint'),
   typst:    defaultOpenPanels('typst'),
}

function defaultOpenPanels(kind: DocumentKind): ReadonlySet<PanelId> {
   return new Set(ALL_PANEL_IDS.filter(panelId => {
      const { defaultOpen } = PANEL_REGISTRY[panelId]
      return typeof defaultOpen === 'boolean' ? defaultOpen : defaultOpen[kind]
   }))
}

/** The panels that first dock above the groups already in their column. */
export const PANELS_DEFAULT_AT_TOP: ReadonlySet<PanelId> = new Set(
   ALL_PANEL_IDS.filter(panelId => PANEL_REGISTRY[panelId].defaultAtTop === true),
)

/** The panel each tab-hosted panel first joins as a background tab. */
export const DEFAULT_PANEL_TAB_HOSTS: Partial<Record<PanelId, PanelId>> = Object.fromEntries(
   ALL_PANEL_IDS.flatMap((panelId): [PanelId, PanelId][] => {
      const host = PANEL_REGISTRY[panelId].defaultTabHost
      return host === undefined ? [] : [[panelId, host]]
   }),
)

/** The first-placement defaults of every panel for a document kind, in the shape the dock policy reads. */
export const PANEL_PLACEMENT_RULES: Record<DocumentKind, FirstPlacementRules> = {
   documint: placementRulesOf('documint'),
   typst:    placementRulesOf('typst'),
}

function placementRulesOf(kind: DocumentKind): FirstPlacementRules {
   return {
      defaultSides:    DEFAULT_PANEL_SIDES,
      defaultOpen:     PANELS_DEFAULT_OPEN[kind],
      defaultAtTop:    PANELS_DEFAULT_AT_TOP,
      defaultTabHosts: DEFAULT_PANEL_TAB_HOSTS,
   }
}
