/*
 * The catch-alls: failures nobody handled. Window `error` and `unhandledrejection` catch event handlers,
 * timers and promise callbacks that threw; the React root options catch render, lifecycle and effect
 * errors. Each feeds the channel under its own operation, so an unhandled path still leaves an entry even
 * before its call site names a real operation.
 *
 * `error` is listened to without capture: resource load errors (a missing image) do not bubble, so they
 * stay out of the log.
 */

// -- Type Imports --
import type { ErrorChannel } from './errorChannel'
import type { RenderErrorClaims } from './renderErrorClaims'

// ####################
// # WINDOW           #
// ####################

/** The part of `window` the capture listens on. */
export interface ErrorEventTarget {
   addEventListener(type: 'error', listener: (event: ErrorEvent) => void): void
   addEventListener(type: 'unhandledrejection', listener: (event: PromiseRejectionEvent) => void): void
   removeEventListener(type: 'error', listener: (event: ErrorEvent) => void): void
   removeEventListener(type: 'unhandledrejection', listener: (event: PromiseRejectionEvent) => void): void
}

/** Reports every uncaught script error and unhandled rejection on `target`. Returns the removal. */
export function captureWindowErrors(target: ErrorEventTarget, channel: ErrorChannel): () => void {
   function onError(event: ErrorEvent): void {
      // A cross-origin script error carries no error object, only its message.
      const thrown: unknown = event.error ?? event.message
      channel.report('window.error', thrown, undefined, { source: 'window-error' })
   }
   function onRejection(event: PromiseRejectionEvent): void {
      channel.report('unhandled.rejection', event.reason, undefined, { source: 'unhandled-rejection' })
   }
   target.addEventListener('error', onError)
   target.addEventListener('unhandledrejection', onRejection)
   return () => {
      target.removeEventListener('error', onError)
      target.removeEventListener('unhandledrejection', onRejection)
   }
}

// ####################
// # REACT ROOT       #
// ####################

interface RootErrorInfo {
   componentStack?: string
}

/** The `createRoot` error options feeding `channel`. Replacing React's defaults also replaces their console
 *  output, so the uncaught and caught handlers keep it. A caught error a surface boundary claimed is already
 *  reported by that boundary. */
export function rootErrorOptions(channel: ErrorChannel, claims: RenderErrorClaims) {
   return {
      onUncaughtError(error: unknown, errorInfo: RootErrorInfo): void {
         console.error(error)
         channel.report('render.uncaught', error, { surface: 'app' }, {
            source: 'render', componentStack: errorInfo.componentStack,
         })
      },
      onCaughtError(error: unknown, errorInfo: RootErrorInfo): void {
         console.error(error)
         if (claims.take(error)) return
         channel.report('render.caught', error, undefined, {
            source: 'render', componentStack: errorInfo.componentStack,
         })
      },
      onRecoverableError(error: unknown, errorInfo: RootErrorInfo): void {
         channel.report('render.recoverable', error, undefined, {
            source: 'render', kind: 'degraded', componentStack: errorInfo.componentStack,
         })
      },
   }
}
