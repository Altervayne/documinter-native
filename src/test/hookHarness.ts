/*
 * Mounts a hook under the app's providers (language, toasts, an optional Binder backend) for a DOM test, and
 * hands back its latest value. The test file opts into jsdom itself.
 */

// -- React Imports --
import { act, createElement, useEffect, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'

// -- Context Imports --
import { BinderBackendProvider } from '../contexts/BinderBackendContext'
import { LangProvider } from '../contexts/LangContext'
import { ToastProvider } from '../contexts/ToastContext'

// -- Type Imports --
import type { BinderBackend } from '../lib/binderBackend'

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

export interface MountedHook<Value> {
   current(): Value
   unmount(): void
}

/** Renders `useValue` in a probe component and resolves once the first effects have run. */
export async function mountHook<Value>(useValue: () => Value, backend?: Partial<BinderBackend>): Promise<MountedHook<Value>> {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   const container = document.createElement('div')
   document.body.appendChild(container)
   const root: Root = createRoot(container)
   let latest: Value | undefined

   function Probe(): null {
      const value = useValue()
      useEffect(() => { latest = value })
      return null
   }

   let tree: ReactNode = createElement(Probe)
   if (backend !== undefined) tree = createElement(BinderBackendProvider, { backend: backend as BinderBackend, children: tree })
   tree = createElement(ToastProvider, null, createElement(LangProvider, { lang: 'en', setLang: () => {}, children: tree }))

   await act(async () => { root.render(tree) })
   return {
      current() {
         if (latest === undefined) throw new Error('The hook has not rendered')
         return latest
      },
      unmount() {
         act(() => root.unmount())
         container.remove()
      },
   }
}
