// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, createElement, useEffect } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { ToastProvider, useToast, type ToastEntry, type ToastAction } from '../contexts/ToastContext'
import { useUndoOffers, type UndoOffers } from './useUndoOffers'

// The Undo button of a toast undoes the one step it reports: good until the history changes again or the tab does, and
// the toast goes with it.

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

let container: HTMLDivElement
let root: Root
const seen: { offers: UndoOffers; toasts: ToastEntry[]; show: (message: string, action: ToastAction | undefined) => string } = {
   offers: null as unknown as UndoOffers, toasts: [], show: () => '',
}
const tab = { current: 'tab-1' as string | null }

function Probe() {
   const toast = useToast()
   const offers = useUndoOffers(tab)
   useEffect(() => {
      seen.offers = offers
      seen.toasts = toast.toasts
      seen.show = (message, action) => toast.showToast(message, { action })
   })
   return null
}

beforeEach(() => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   container = document.createElement('div')
   document.body.appendChild(container)
   root = createRoot(container)
   tab.current = 'tab-1'
   act(() => root.render(createElement(ToastProvider, { children: createElement(Probe) })))
})

afterEach(() => {
   act(() => root.unmount())
   container.remove()
})

/** Offers an Undo on a step that changed the history, returning the action the toast got. */
function offerStep(undo: () => void): ToastAction {
   let given: ToastAction | undefined
   act(() => seen.offers.offer('Undo', () => seen.offers.historyChanged(), action => { given = action; return seen.show('Done', action) }, undo))
   if (given === undefined) throw new Error('no Undo action')
   return given
}

describe('the Undo on a toast', () => {
   it('shows the Undo action labelled as asked and undoes the step it reports, once', () => {
      const undo = vi.fn()
      const action = offerStep(undo)
      expect(action.label).toBe('Undo')
      expect(seen.toasts.map(toast => toast.action?.label)).toEqual(['Undo'])
      act(() => action.onClick())
      expect(undo).toHaveBeenCalledTimes(1)
   })

   it('offers no action when the edit changed nothing in the history', () => {
      const undo = vi.fn()
      let given: ToastAction | undefined | 'unset' = 'unset'
      act(() => seen.offers.offer('Undo', () => {}, action => { given = action; return seen.show('Done', action) }, undo))
      expect(given).toBeUndefined()
      expect(seen.toasts.map(toast => toast.action)).toEqual([undefined])
   })

   it('takes the toast back and does nothing when another edit lands after it', () => {
      const undo = vi.fn()
      const action = offerStep(undo)
      act(() => seen.offers.historyChanged())
      expect(seen.toasts.every(toast => toast.exiting)).toBe(true)
      act(() => action.onClick())
      expect(undo).not.toHaveBeenCalled()
   })

   it('does nothing from another tab, and a second offer replaces the first', () => {
      const first = vi.fn()
      const second = vi.fn()
      const firstAction = offerStep(first)
      const secondAction = offerStep(second)
      act(() => firstAction.onClick())
      expect(first).not.toHaveBeenCalled()
      tab.current = 'tab-2'
      act(() => secondAction.onClick())
      expect(second).not.toHaveBeenCalled()
      tab.current = 'tab-1'
      act(() => secondAction.onClick())
      expect(second).toHaveBeenCalledTimes(1)
   })
})
