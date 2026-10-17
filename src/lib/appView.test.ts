import { describe, expect, it } from 'vitest'

import { INITIAL_VIEW_STATE, WORKSPACE_VIEW, backToWorkspace, openSection, shownView, toggleSection } from './appView'

// The view list: one value for which screen shows, the section the Main menu button opens, and Home standing in
// whenever nothing is open.

describe('shownView', () => {
   it('shows the view chosen while a document is open', () => {
      expect(shownView(WORKSPACE_VIEW, false)).toEqual(WORKSPACE_VIEW)
      expect(shownView({ kind: 'mainMenu', section: 'settings' }, false)).toEqual({ kind: 'mainMenu', section: 'settings' })
   })

   it('lands on Home with nothing open, yet keeps a section opened by hand', () => {
      expect(shownView(WORKSPACE_VIEW, true)).toEqual({ kind: 'mainMenu', section: 'home' })
      expect(shownView({ kind: 'mainMenu', section: 'binder' }, true)).toEqual({ kind: 'mainMenu', section: 'binder' })
   })
})

describe('opening and leaving', () => {
   it('starts on the workspace, the Main menu button aimed at the Binder', () => {
      expect(INITIAL_VIEW_STATE).toEqual({ view: WORKSPACE_VIEW, lastSection: 'binder' })
   })

   it('remembers the section opened, and keeps it on the way back', () => {
      const settings = openSection('settings')
      expect(settings).toEqual({ view: { kind: 'mainMenu', section: 'settings' }, lastSection: 'settings' })
      expect(backToWorkspace(settings)).toEqual({ view: WORKSPACE_VIEW, lastSection: 'settings' })
   })

   it('leaves the state alone when the workspace already shows', () => {
      expect(backToWorkspace(INITIAL_VIEW_STATE)).toBe(INITIAL_VIEW_STATE)
   })
})

describe('toggleSection', () => {
   it('opens a section from the workspace, and goes back when that section shows', () => {
      const binder = toggleSection(INITIAL_VIEW_STATE, 'binder', false)
      expect(binder.view).toEqual({ kind: 'mainMenu', section: 'binder' })
      expect(toggleSection(binder, 'binder', false).view).toEqual(WORKSPACE_VIEW)
   })

   it('moves to another section rather than leaving', () => {
      const binder = openSection('binder')
      expect(toggleSection(binder, 'settings', false)).toEqual(openSection('settings'))
   })

   it('with nothing open: from Home it opens the section, and from that section it falls back to Home', () => {
      const binder = toggleSection(INITIAL_VIEW_STATE, 'binder', true)
      expect(binder.view).toEqual({ kind: 'mainMenu', section: 'binder' })
      const back = toggleSection(binder, 'binder', true)
      expect(shownView(back.view, true)).toEqual({ kind: 'mainMenu', section: 'home' })
   })
})
