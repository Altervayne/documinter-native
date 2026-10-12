import { describe, it, expect, vi } from 'vitest'
import { captureWindowErrors, rootErrorOptions } from './globalCapture'
import { createRenderErrorClaims } from './renderErrorClaims'
import { createTestChannel } from './errorTestSupport'
import type { ErrorEventTarget } from './globalCapture'

/** An event target standing in for `window`; Node has EventTarget but not ErrorEvent. */
function fakeWindow() {
   const target = new EventTarget()
   function dispatch(type: string, fields: Record<string, unknown>): void {
      target.dispatchEvent(Object.assign(new Event(type), fields))
   }
   return { target: target as unknown as ErrorEventTarget, dispatch }
}

describe('captureWindowErrors', () => {
   it('reports an uncaught script error under window.error', () => {
      const { channel } = createTestChannel()
      const { target, dispatch } = fakeWindow()
      captureWindowErrors(target, channel)
      dispatch('error', { error: new TypeError('x is undefined'), message: 'Uncaught TypeError: x is undefined' })
      expect(channel.getSnapshot().session[0]).toMatchObject({
         operation: 'window.error', source: 'window-error', name: 'TypeError', message: 'x is undefined',
      })
   })

   it('falls back to the event message when the error object is missing', () => {
      const { channel } = createTestChannel()
      const { target, dispatch } = fakeWindow()
      captureWindowErrors(target, channel)
      dispatch('error', { error: null, message: 'Script error.' })
      expect(channel.getSnapshot().session[0]).toMatchObject({ operation: 'window.error', message: 'Script error.' })
   })

   it('reports an unhandled rejection, including a native string rejection', () => {
      const { channel } = createTestChannel()
      const { target, dispatch } = fakeWindow()
      captureWindowErrors(target, channel)
      dispatch('unhandledrejection', { reason: 'attempted to acquire a connection on a closed pool' })
      expect(channel.getSnapshot().session[0]).toMatchObject({
         operation: 'unhandled.rejection', source: 'unhandled-rejection', name: 'NativeError',
         message: 'attempted to acquire a connection on a closed pool',
      })
   })

   it('stops listening once removed', () => {
      const { channel } = createTestChannel()
      const { target, dispatch } = fakeWindow()
      const remove = captureWindowErrors(target, channel)
      remove()
      dispatch('unhandledrejection', { reason: 'late' })
      expect(channel.getSnapshot().session).toHaveLength(0)
   })
})

describe('rootErrorOptions', () => {
   it('reports render failures with their component stack and keeps the console output', () => {
      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined)
      const { channel } = createTestChannel()
      const options = rootErrorOptions(channel, createRenderErrorClaims())
      options.onUncaughtError(new RangeError('Maximum call stack size exceeded'), {
         componentStack: '\n    at WorkspaceLayout (index.js:1:1)\n    at App (index.js:2:2)',
      })
      options.onCaughtError(new Error('panel broke'), { componentStack: '\n    at DataPanel (index.js:3:3)' })
      options.onRecoverableError(new Error('hydration'), {})
      const [recoverable, caught, uncaught] = channel.getSnapshot().session
      expect(uncaught).toMatchObject({
         operation: 'render.uncaught', source: 'render', context: { surface: 'app' },
         componentStack: ['WorkspaceLayout', 'App'],
      })
      expect(caught).toMatchObject({ operation: 'render.caught', componentStack: ['DataPanel'] })
      expect(recoverable).toMatchObject({ operation: 'render.recoverable', kind: 'degraded' })
      expect(consoleError).toHaveBeenCalledTimes(2)
      consoleError.mockRestore()
   })

   it('leaves a caught error to the boundary that claimed it', () => {
      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined)
      const { channel } = createTestChannel()
      const claims = createRenderErrorClaims()
      const options = rootErrorOptions(channel, claims)
      const claimedObject = new Error('panel broke')
      claims.claim(claimedObject)
      claims.claim('a thrown string')
      options.onCaughtError(claimedObject, {})
      options.onCaughtError('a thrown string', {})
      expect(channel.getSnapshot().session).toHaveLength(0)
      // A claim on a plain value is used up: the same value thrown again later is reported.
      options.onCaughtError('a thrown string', {})
      expect(channel.getSnapshot().session).toHaveLength(1)
      consoleError.mockRestore()
   })
})
