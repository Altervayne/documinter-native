// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, createElement, useEffect } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { ToastProvider, useToast, type ToastEntry } from './ToastContext'
import { LangProvider } from './LangContext'
import { ToastContainer } from '../atoms/ToastContainer'
import { clearErrorLog, reportError } from '../lib/errors'

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

let container: HTMLDivElement
let root: Root
const probe: { toasts: ToastEntry[]; showInfo: (message: string) => void } = { toasts: [], showInfo: () => {} }

function Probe() {
   const toast = useToast()
   useEffect(() => {
      probe.toasts = toast.toasts
      probe.showInfo = message => { toast.showToast(message) }
   })
   return null
}

beforeEach(() => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   vi.useFakeTimers()
   clearErrorLog()
   container = document.createElement('div')
   document.body.appendChild(container)
   root = createRoot(container)
   act(() => root.render(createElement(ToastProvider, null,
      createElement(LangProvider, { lang: 'en', setLang: () => {}, children: [createElement(ToastContainer, { key: 'toasts' }), createElement(Probe, { key: 'probe' })] }))))
})

afterEach(() => {
   act(() => root.unmount())
   container.remove()
   vi.useRealTimers()
})

async function report(message: string, options: { shown?: string; retry?: () => void } = { shown: 'Couldn\'t save "Invoice".' }): Promise<void> {
   await act(async () => {
      reportError('document.save.manual', message, undefined, options)
      await Promise.resolve()
   })
}

function advance(milliseconds: number): void {
   act(() => { vi.advanceTimersByTime(milliseconds) })
}

function liveErrorToasts(): ToastEntry[] {
   return probe.toasts.filter(toast => toast.error !== undefined && !toast.exiting)
}

function alertCard(): HTMLElement {
   const card = container.querySelector<HTMLElement>('[role="alert"]')
   if (card === null) throw new Error('no error toast')
   return card
}

function button(label: string): HTMLButtonElement {
   const found = [...container.querySelectorAll('button')].find(element => element.textContent === label)
   if (found === undefined) throw new Error(`no ${label} button`)
   return found
}

describe('error toasts', () => {
   it('shows a failure the writer is shown, with its real message', async () => {
      await report('Access is denied. (os error 5)')
      expect(liveErrorToasts()).toHaveLength(1)
      expect(container.textContent).toContain('Couldn\'t save "Invoice".')
      expect(container.textContent).toContain('Access is denied. (os error 5)')
   })

   it('raises nothing for an entry nobody was shown', async () => {
      await report('late', {})
      expect(probe.toasts).toHaveLength(0)
   })

   it('updates one toast with a counter when the same failure repeats', async () => {
      await report('locked')
      await report('locked')
      await report('locked')
      expect(liveErrorToasts()).toHaveLength(1)
      expect(container.textContent).toContain('3 times')
   })

   it('stays ten seconds, the countdown restarting on a repeat', async () => {
      await report('locked')
      advance(8_000)
      await report('locked')
      advance(9_000)
      expect(liveErrorToasts()).toHaveLength(1)
      advance(1_000)
      expect(liveErrorToasts()).toHaveLength(0)
   })

   it('pauses while hovered', async () => {
      await report('locked')
      advance(5_000)
      act(() => { alertCard().dispatchEvent(new MouseEvent('mouseover', { bubbles: true, relatedTarget: document.body })) })
      advance(60_000)
      expect(liveErrorToasts()).toHaveLength(1)
      act(() => { alertCard().dispatchEvent(new MouseEvent('mouseout', { bubbles: true, relatedTarget: document.body })) })
      advance(4_999)
      expect(liveErrorToasts()).toHaveLength(1)
      advance(1)
      expect(liveErrorToasts()).toHaveLength(0)
   })

   it('opens Details in place and then stays until closed', async () => {
      await report('locked')
      act(() => { button('Details').click() })
      expect(container.textContent).toContain('What failed')
      expect(container.textContent).toContain('Saving a document')
      expect(container.textContent).toContain('Copy details')
      advance(120_000)
      expect(liveErrorToasts()).toHaveLength(1)
   })

   it('offers Try again only with a retry, and runs it', async () => {
      await report('busy')
      expect(container.textContent).not.toContain('Try again')
      act(() => { liveErrorToasts().forEach(() => button('\u00D7').click()) })
      const retry = vi.fn()
      await report('locked again', { shown: 'Couldn\'t save "Invoice".', retry })
      act(() => { button('Try again').click() })
      expect(retry).toHaveBeenCalledOnce()
      expect(liveErrorToasts()).toHaveLength(0)
   })

   it('keeps four seconds for an info toast', () => {
      act(() => probe.showInfo('Saved'))
      advance(3_999)
      expect(probe.toasts.filter(toast => !toast.exiting)).toHaveLength(1)
      advance(1)
      expect(probe.toasts.filter(toast => !toast.exiting)).toHaveLength(0)
   })
})
