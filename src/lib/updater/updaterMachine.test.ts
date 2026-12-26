import { describe, expect, it } from 'vitest'

import { IDLE, errorMessage, notesExcerpt, reduceUpdater, runCheck, shouldPrompt, updateOf, type UpdateInfo, type UpdaterState } from './updaterMachine'

const UPDATE: UpdateInfo = { version: '2.1.0', notes: 'Fixed things' }

const checking: UpdaterState = { kind: 'checking' }
const available: UpdaterState = { kind: 'available', update: UPDATE }

describe('the updater machine', () => {
   it('reads only a null check as up to date', () => {
      expect(reduceUpdater(checking, { type: 'checked', update: null })).toEqual({ kind: 'upToDate' })
      expect(reduceUpdater(checking, { type: 'checked', update: UPDATE })).toEqual(available)
   })

   it('never reads a failed check as up to date', async () => {
      const outcome = await runCheck(() => Promise.reject(new Error('offline')))
      expect(outcome).toEqual({ type: 'checkFailed', message: 'offline' })
      const next = reduceUpdater(checking, outcome)
      expect(next).toEqual({ kind: 'error', message: 'offline', update: null })
      expect(next.kind).not.toBe('upToDate')
   })

   it('reports a plain string or an unknown rejection as an error with a reason', async () => {
      expect(await runCheck(() => Promise.reject('bad manifest'))).toEqual({ type: 'checkFailed', message: 'bad manifest' })
      expect(await runCheck(() => Promise.reject(undefined))).toEqual({ type: 'checkFailed', message: 'Unknown error' })
      expect(errorMessage(new Error(''))).toBe('Unknown error')
   })

   it('walks a download through to ready, and an install failure back to a retry on the same update', () => {
      const downloading = reduceUpdater(available, { type: 'download' })
      expect(downloading).toEqual({ kind: 'downloading', update: UPDATE, progress: null })
      expect(reduceUpdater(downloading, { type: 'progress', progress: 0.5 })).toEqual({ kind: 'downloading', update: UPDATE, progress: 0.5 })
      expect(reduceUpdater(downloading, { type: 'installed' })).toEqual({ kind: 'ready', update: UPDATE })
      const failed = reduceUpdater(downloading, { type: 'installFailed', message: 'disk full' })
      expect(failed).toEqual({ kind: 'error', message: 'disk full', update: UPDATE })
      expect(reduceUpdater(failed, { type: 'download' }).kind).toBe('downloading')
   })

   it('holds a downloaded update, which can be asked for again', () => {
      const downloading = reduceUpdater(available, { type: 'download' })
      const held = reduceUpdater(downloading, { type: 'held', message: 'not saved' })
      expect(held).toEqual({ kind: 'held', message: 'not saved', update: UPDATE })
      expect(updateOf(held)).toEqual(UPDATE)
      expect(reduceUpdater(held, { type: 'download' }).kind).toBe('downloading')
   })

   it('leaves a running download alone when another check comes in', () => {
      const downloading = reduceUpdater(available, { type: 'download' })
      expect(reduceUpdater(downloading, { type: 'check' })).toBe(downloading)
   })

   it('ignores an event that does not fit the state', () => {
      expect(reduceUpdater(IDLE, { type: 'checked', update: UPDATE })).toBe(IDLE)
      expect(reduceUpdater(IDLE, { type: 'download' })).toBe(IDLE)
      expect(updateOf(IDLE)).toBeNull()
   })
})

describe('the prompt rules', () => {
   it('stays quiet for the dismissed version and prompts for a newer one or when nothing was dismissed', () => {
      expect(shouldPrompt('2.1.0', '2.1.0')).toBe(false)
      expect(shouldPrompt('2.2.0', '2.1.0')).toBe(true)
      expect(shouldPrompt('2.1.0', null)).toBe(true)
   })

   it('cuts the notes to their first non-empty lines', () => {
      expect(notesExcerpt('A\n\n  B  \r\nC\nD', 3)).toBe('A\nB\nC')
      expect(notesExcerpt('', 3)).toBe('')
   })
})
