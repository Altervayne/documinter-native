// @vitest-environment jsdom

import { describe, expect, it } from 'vitest'
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'

import { OverflowNavigator } from './OverflowNavigator'
import { LangProvider } from '../contexts/LangContext'

// ######################
// # OVERFLOW NAVIGATOR #
// ######################

function mount(pageIds: string[]) {
   const host = document.createElement('div')
   document.body.appendChild(host)
   const root = createRoot(host)
   const render = (ids: string[]) => act(() => { root.render(createElement(LangProvider, { lang: 'en', setLang: () => {}, children: createElement(OverflowNavigator, { pageIds: ids }) })) })
   render(pageIds)
   return { host, render, unmount: () => act(() => root.unmount()) }
}

describe('the overflow navigator', () => {
   it('renders nothing for an empty list without looping', () => {
      const view = mount([])
      expect(view.host.textContent).toBe('')
      view.unmount()
   })

   it('keeps its position in range when issues are fixed', () => {
      const view = mount(['a', 'b', 'c'])
      const next = view.host.querySelectorAll('button')[1]
      act(() => { next.click() })
      act(() => { next.click() })
      expect(view.host.textContent).toContain('3 / 3')
      view.render(['a'])
      expect(view.host.textContent).toContain('1 / 1')
      view.render([])
      expect(view.host.textContent).toBe('')
      view.unmount()
   })
})
