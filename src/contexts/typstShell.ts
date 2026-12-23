/*
 * What a Typst document's surfaces ask of the app around them: bring a dock panel forward, have the Blocks panel take
 * the focus in its search (All blocks... in an Insert menu) or the Styles panel open a card (Edit beside a block's
 * style), and the header's menus the page's own menus repeat (the
 * Document menu, Page view, Highlight data fields), built once by App so the two cannot drift. App provides it
 * beside the dock (TypstShellContext.tsx); a surface rendered without it (a test, a panel alone) reads null and
 * skips the request.
 */

// -- React Imports --
import { createContext, useContext } from 'react'

// -- Type Imports --
import type { PaneId } from '../types'
import type { PanelId } from '../lib/dockLayout'
import type { TypstDocumentMenuOptions } from '../lib/documentMenuEntries'
import type { PageViewInput } from '../lib/typst/pageViewMenu'
import type { CustomCardId, StyleCardId } from '../lib/typst/styles/resolve'

/** View > Highlight data fields: whether the underlines show, and its toggle. */
export interface HighlightDataFieldsToggle {
   isOn:     boolean
   onToggle: () => void
}

/** The header menus the page background repeats, as App hands them to the header. Null on a Documint document. */
export interface TypstShellMenus {
   documentMenu:        TypstDocumentMenuOptions
   /** Null with no document open. */
   pageView:            PageViewInput | null
   highlightDataFields: HighlightDataFieldsToggle
   /** The workspace panes the document's density level leaves out of the View menu; absent = none. */
   hiddenPanes?:        readonly PaneId[]
}

export interface TypstShell {
   /** Shows a dock panel, docking it if it is hidden. */
   revealPanel:            (panelId: PanelId) => void
   /** Shows the Blocks panel with its search focused. */
   requestCatalogSearch:   () => void
   /** A search focus the Blocks panel has not taken yet: it may mount only once revealed. */
   catalogSearchRequested: boolean
   takeCatalogSearch:      () => void
   /** Shows the Styles panel with one style's card, or the accent's, open. */
   requestStyleCard:       (cardId: StyleCardId | 'accent') => void
   /** The same for a custom style just made, its name waiting to be typed. */
   requestStyleName:       (cardId: CustomCardId) => void
   /** A card the Styles panel has not opened yet, as the search above. */
   styleCardRequest:       StyleCardId | 'accent' | null
   /** The card asked for opens on its name. */
   styleNameRequested:     boolean
   takeStyleCard:          () => void
}

/** The card open in the Styles panel, whose style the page outlines; null while none is, or the panel is away. */
export interface TypstShownStyle {
   shownStyle: StyleCardId | 'accent' | null
   showStyle:  (cardId: StyleCardId | 'accent' | null) => void
}

export const TypstShellContext = createContext<TypstShell | null>(null)

// The menus change with App's every render, so they travel apart from the requests: a reader of the requests alone
// renders only when they change.
export const TypstShellMenusContext = createContext<TypstShellMenus | null>(null)

// Apart too, with a state of its own: opening a card renders no reader of the requests, so no page.
export const TypstShownStyleContext = createContext<TypstShownStyle | null>(null)

export function useTypstShell(): TypstShell | null {
   return useContext(TypstShellContext)
}

/** The header menus the page background repeats, null on a Documint document or with no shell around. */
export function useTypstShellMenus(): TypstShellMenus | null {
   return useContext(TypstShellMenusContext)
}

export function useTypstShownStyle(): TypstShownStyle | null {
   return useContext(TypstShownStyleContext)
}
