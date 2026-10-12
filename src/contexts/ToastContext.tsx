/* eslint-disable react-refresh/only-export-components -- context + hook co-location is intentional */
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import type React from 'react'

import { addErrorSink, shouldToast } from '../lib/errors'
import { closesAt, hoverLifetime, pinLifetime, restartLifetime, startLifetime, type ToastLifetime } from '../lib/toastLifetime'
import type { ErrorEntry } from '../lib/errors'

export type ToastType = 'success' | 'warning' | 'error' | 'neutral'

export interface ToastAction {
   label:   string
   onClick: () => void
}

/** The failure an error toast shows, and how to repeat it where that is safe. */
export interface ErrorToastData {
   entry:  ErrorEntry
   retry?: () => void
}

export interface ToastEntry {
   id:       string
   message:  string
   type:     ToastType
   action?:  ToastAction
   exiting:  boolean
   duration: number
   /** Set on an error toast fed by the error channel. */
   error?:   ErrorToastData
}

export interface ToastOptions {
   type?:     ToastType
   duration?: number
   action?:   ToastAction
}

interface ToastContextValue {
   toasts:                ToastEntry[]
   showToast:             (message: string, options?: ToastOptions) => string
   /** Shows `entry` as an error toast, or updates the toast already showing it (a repeat restarts its time). */
   showErrorToast:        (entry: ErrorEntry, retry?: () => void) => string
   /** Pauses an error toast while the pointer is on it. */
   holdToast:             (id: string, hovered: boolean) => void
   /** Keeps an error toast until it is closed (its Details were opened). */
   pinToast:              (id: string) => void
   dismissToast:          (id: string) => void
   dismissTopmostToast:   () => void
   dismissBottommostToast:() => void
   dismissAllToasts:      () => void
}

/** How long an error toast stays when nothing holds it. */
export const ERROR_TOAST_MS = 10_000
const EXIT_MS = 200

const ToastContext = createContext<ToastContextValue>(null!)

export function useToast(): ToastContextValue {
   return useContext(ToastContext)
}

export function ToastProvider({ children }: { children: React.ReactNode }) {
   const [toasts, setToasts] = useState<ToastEntry[]>([])

   // The dismiss helpers read this to avoid stale closures over `toasts`.
   const toastsRef = useRef<ToastEntry[]>([])
   useEffect(() => { toastsRef.current = toasts })

   // toast id -> auto-dismiss timer, plus id+"-remove" -> removal timer.
   const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>())

   // Error toasts count down through a lifetime that hover and Details hold. Kept in refs, not in state, so
   // two repeats of one failure in the same tick still find the toast the first one opened.
   const lifetimes = useRef(new Map<string, ToastLifetime>())
   const errorToastIds = useRef(new Map<string, string>())

   const markExiting = useCallback((id: string) => {
      const autoTimer = timers.current.get(id)
      if (autoTimer !== undefined) {
         clearTimeout(autoTimer)
         timers.current.delete(id)
      }
      lifetimes.current.delete(id)
      for (const [entryId, toastId] of errorToastIds.current) {
         if (toastId === id) errorToastIds.current.delete(entryId)
      }
      setToasts(current => current.map(toast => toast.id === id ? { ...toast, exiting: true } : toast))
      const removeTimer = setTimeout(() => {
         setToasts(current => current.filter(toast => toast.id !== id))
         timers.current.delete(`${id}-remove`)
      }, EXIT_MS)
      timers.current.set(`${id}-remove`, removeTimer)
   }, [])

   const showToast = useCallback((message: string, options?: ToastOptions): string => {
      const id       = crypto.randomUUID()
      const type     = options?.type     ?? 'neutral'
      const duration = options?.duration ?? (options?.action ? 6000 : 4000)
      const entry: ToastEntry = { id, message, type, action: options?.action, exiting: false, duration }
      setToasts(current => [...current, entry])
      const timer = setTimeout(() => markExiting(id), duration)
      timers.current.set(id, timer)
      return id
   }, [markExiting])

   // ==== Error toasts ====

   /** Sets an error toast's lifetime and re-arms its timer for when it now closes. */
   function applyLifetime(id: string, lifetime: ToastLifetime): void {
      lifetimes.current.set(id, lifetime)
      const previous = timers.current.get(id)
      if (previous !== undefined) clearTimeout(previous)
      timers.current.delete(id)
      const closing = closesAt(lifetime)
      if (closing === null) return
      timers.current.set(id, setTimeout(() => markExiting(id), Math.max(0, closing - Date.now())))
   }

   function showErrorToast(entry: ErrorEntry, retry?: () => void): string {
      const existingId = errorToastIds.current.get(entry.id)
      const existingLifetime = existingId === undefined ? undefined : lifetimes.current.get(existingId)
      if (existingId !== undefined && existingLifetime !== undefined) {
         setToasts(current => current.map(toast => toast.id === existingId && toast.error
            ? { ...toast, message: entry.shown ?? toast.message, error: { entry, retry: retry ?? toast.error.retry } }
            : toast))
         applyLifetime(existingId, restartLifetime(existingLifetime, ERROR_TOAST_MS, Date.now()))
         return existingId
      }
      const id = crypto.randomUUID()
      errorToastIds.current.set(entry.id, id)
      setToasts(current => [...current, {
         id, message: entry.shown ?? '', type: 'error', exiting: false, duration: ERROR_TOAST_MS, error: { entry, retry },
      }])
      applyLifetime(id, startLifetime(ERROR_TOAST_MS, Date.now()))
      return id
   }

   function holdToast(id: string, hovered: boolean): void {
      const lifetime = lifetimes.current.get(id)
      if (lifetime !== undefined) applyLifetime(id, hoverLifetime(lifetime, hovered, Date.now()))
   }

   function pinToast(id: string): void {
      const lifetime = lifetimes.current.get(id)
      if (lifetime !== undefined) applyLifetime(id, pinLifetime(lifetime, Date.now()))
   }

   // The channel feeds every failure the writer is shown, registered once and reaching the latest
   // showErrorToast. Deferred a microtask: a report can come from inside another component's render, where
   // a state update is not allowed.
   const showErrorToastRef = useRef(showErrorToast)
   useEffect(() => { showErrorToastRef.current = showErrorToast })
   useEffect(() => addErrorSink({
      receive(entry, _repeated, actions) {
         if (shouldToast(entry)) queueMicrotask(() => showErrorToastRef.current(entry, actions.retry))
      },
   }), [])

   const dismissToast = markExiting

   const dismissTopmostToast = useCallback(() => {
      const active = toastsRef.current.filter(toast => !toast.exiting)
      if (active.length > 0) markExiting(active[0].id)
   }, [markExiting])

   const dismissBottommostToast = useCallback(() => {
      const active = toastsRef.current.filter(toast => !toast.exiting)
      if (active.length > 0) markExiting(active[active.length - 1].id)
   }, [markExiting])

   const dismissAllToasts = useCallback(() => {
      toastsRef.current
         .filter(toast => !toast.exiting)
         .forEach(toast => markExiting(toast.id))
   }, [markExiting])

   return (
      <ToastContext.Provider value={{
         toasts,
         showToast,
         showErrorToast,
         holdToast,
         pinToast,
         dismissToast,
         dismissTopmostToast,
         dismissBottommostToast,
         dismissAllToasts,
      }}>
         {children}
      </ToastContext.Provider>
   )
}
