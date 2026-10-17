/*
 * Which screen the app shows: the workspace (the open tabs) or a section of the Main menu. One value in App; the
 * band's row 2, the menu bar's mode, the shortcut gate and the error context all read it.
 *
 * The tab you return to is not stored here: leaving a view never changes the active tab, so Back lands on the tab
 * you left (or on its neighbour, if it was closed meanwhile). The last section visited is remembered for the
 * session, never saved.
 */

export type MainMenuSection = 'home' | 'binder' | 'templates' | 'settings' | 'errorLog' | 'recovery' | 'about'

export type AppView =
   | { kind: 'workspace' }
   | { kind: 'mainMenu'; section: MainMenuSection }

export interface ViewState {
   view:        AppView
   /** Where the Main menu button opens. */
   lastSection: MainMenuSection
}

export const WORKSPACE_VIEW: AppView = { kind: 'workspace' }

// Until the Main menu has its Home page, its button opens the Binder, as it did before the view list.
export const INITIAL_VIEW_STATE: ViewState = { view: WORKSPACE_VIEW, lastSection: 'binder' }

export function openSection(section: MainMenuSection): ViewState {
   return { view: { kind: 'mainMenu', section }, lastSection: section }
}

export function backToWorkspace(state: ViewState): ViewState {
   return state.view.kind === 'workspace' ? state : { ...state, view: WORKSPACE_VIEW }
}

/** The view on screen. With nothing open there is no workspace to go back to, so the Main menu stands on Home; a
 *  section opened by hand stays where it is. */
export function shownView(view: AppView, nothingOpen: boolean): AppView {
   if (view.kind === 'workspace' && nothingOpen) return { kind: 'mainMenu', section: 'home' }
   return view
}

/** An entry that toggles (Ctrl+O, Ctrl+, and the Main menu button): back to the workspace when that section is
 *  already on screen, else that section. */
export function toggleSection(state: ViewState, section: MainMenuSection, nothingOpen: boolean): ViewState {
   const shown = shownView(state.view, nothingOpen)
   if (shown.kind === 'mainMenu' && shown.section === section) return backToWorkspace(state)
   return openSection(section)
}
