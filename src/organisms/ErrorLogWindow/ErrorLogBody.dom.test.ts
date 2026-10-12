// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { ErrorLogBody } from './ErrorLogBody'
import { LangProvider } from '../../contexts/LangContext'
import { clearErrorLog, errorChannel, getErrorSnapshot, reportError } from '../../lib/errors'
import type { ErrorEntry } from '../../lib/errors'
import type { Lang } from '../../lib/i18n'

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

let container: HTMLDivElement
let root: Root

function render(lang: Lang = 'en'): void {
   act(() => root.render(createElement(LangProvider, { lang, setLang: () => {}, children: createElement(ErrorLogBody) })))
}

function clickButton(label: string): void {
   const found = [...container.querySelectorAll('button')].find(element => element.textContent?.includes(label))
   if (found === undefined) throw new Error(`no ${label} button`)
   act(() => { found.click() })
}

function earlierEntry(): ErrorEntry {
   const lastSeen = Date.UTC(2026, 9, 3, 16, 11, 42)
   return {
      id: 'E-9C1R', sessionId: 'an-earlier-session', operation: 'binder.loadDocument', kind: 'failure', source: 'frontend',
      name: 'InvalidStateError', message: 'The database connection is closing.', causes: [], context: {},
      shown: 'Couldn\'t open that document', firstSeen: lastSeen - 44_000, lastSeen, utcOffsetMinutes: 120, count: 4,
      appVersion: '2.0.3', appBuild: '9733fa6', appTarget: 'desktop', platform: 'Windows 11 Pro 10.0.26200', language: 'en',
   }
}

beforeEach(() => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   clearErrorLog()
   container = document.createElement('div')
   document.body.appendChild(container)
   root = createRoot(container)
})

afterEach(() => {
   act(() => root.unmount())
   container.remove()
})

describe('ErrorLogBody', () => {
   it('shows the empty state with the privacy line kept', () => {
      render()
      expect(container.textContent).toContain('No errors')
      expect(container.textContent).toContain('Kept on this computer for 30 days.')
      expect(container.textContent).not.toContain('Copy all')
   })

   it('lists this session, then the earlier sessions, each with its count', () => {
      act(() => { errorChannel.loadEarlier([earlierEntry()]) })
      render()
      act(() => {
         reportError('document.save.autosave', 'Access is denied. (os error 5)', undefined, {
            shown: 'Couldn\'t save "Invoice 2026-0142". Your changes are still here, not saved yet.',
         })
      })
      const text = container.textContent ?? ''
      expect(text.indexOf('This session')).toBeLessThan(text.indexOf('Earlier sessions'))
      expect(text).toContain('Couldn\'t save "Invoice 2026-0142".')
      expect(text).not.toContain('still here')
      expect(text).toContain('4 times')
      expect(text).toContain('3 Oct 18:11')
      expect(text).not.toContain('10/03')
      expect(text).toContain('Binder')
   })

   it('opens an entry on the exact report Copy writes', () => {
      render()
      act(() => { reportError('export.typst.pdf', 'busy', { target: 'pdf' }, { shown: 'Couldn\'t export the PDF.' }) })
      clickButton('Couldn\'t export the PDF.')
      const entry = getErrorSnapshot().session[0]
      expect(container.textContent).toContain(`Documinter error report ${entry.id}`)
      expect(container.textContent).toContain('What failed: Exporting to PDF (export.typst.pdf)')
   })

   it('asks in the footer before clearing, and clears on Clear', () => {
      render()
      act(() => { reportError('tin.open', 'corrupt', undefined, { shown: 'This file is not a valid Tin' }) })
      clickButton('Clear')
      expect(container.textContent).toContain('Clear this error? This cannot be undone.')
      expect(container.textContent).not.toContain('1 errors')
      clickButton('Cancel')
      expect(container.textContent).not.toContain('This cannot be undone.')
      clickButton('Clear')
      const confirm = [...container.querySelectorAll('button')].filter(element => element.textContent?.includes('Clear'))
      act(() => { confirm[confirm.length - 1].click() })
      expect(getErrorSnapshot().session).toHaveLength(0)
      expect(container.textContent).toContain('No errors')
   })

   it('speaks French with its accents', () => {
      render('fr')
      expect(container.textContent).toContain('Rien n\'a échoué.')
   })
})
