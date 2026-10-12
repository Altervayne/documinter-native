import { describe, it, expect } from 'vitest'

import { restoreBinder, type BinderRestoreSteps } from './binderRestore'
import type { BinderBackend } from '../binderBackend'

const BACKEND = { kind: 'backend' } as unknown as BinderBackend

function steps(overrides: Partial<BinderRestoreSteps>): BinderRestoreSteps {
   return {
      grant:  async () => undefined,
      exists: async () => true,
      open:   async () => BACKEND,
      ...overrides,
   }
}

describe('restoreBinder', () => {
   it('opens a Binder whose folder is there', async () => {
      expect(await restoreBinder('C:/Binder', steps({}))).toEqual({ kind: 'opened', backend: BACKEND })
   })

   it('calls a folder missing only when it is gone from the disk', async () => {
      expect(await restoreBinder('C:/Binder', steps({ exists: async () => false }))).toEqual({ kind: 'missing' })
   })

   it('keeps the real cause when the folder is there but will not open', async () => {
      const locked = 'error returned from database: (code: 5) database is locked'
      const outcome = await restoreBinder('C:/Binder', steps({ open: async () => { throw locked } }))
      expect(outcome).toEqual({ kind: 'failed', error: locked })
   })

   it('reports a refused grant as a failure, not as a missing folder', async () => {
      const outcome = await restoreBinder('C:/Binder', steps({ grant: async () => { throw 'forbidden path: C:/Binder' } }))
      expect(outcome.kind).toBe('failed')
   })
})
