import { describe, expect, it } from 'vitest'
import { findMissingBinders, holdsBinder, type BinderProbeSteps } from './binderPresence'

describe('findMissingBinders', () => {
   it('lists only the folders that are really gone, in order', async () => {
      const present = new Set(['C:\\A', 'C:\\C'])
      const missing = await findMissingBinders(['C:\\A', 'C:\\B', 'C:\\C', 'C:\\D'], {
         grant:  async () => {},
         exists: async path => present.has(path),
      })
      expect(missing).toEqual(['C:\\B', 'C:\\D'])
   })

   it('keeps a folder whose check fails for another reason as present', async () => {
      const missing = await findMissingBinders(['C:\\A', 'C:\\B'], {
         grant:  async path => { if (path === 'C:\\A') throw new Error('scope refused') },
         exists: async path => { if (path === 'C:\\B') throw new Error('busy'); return false },
      })
      expect(missing).toEqual([])
   })

   it('grants each folder before asking whether it exists', async () => {
      const calls: string[] = []
      await findMissingBinders(['C:\\A'], {
         grant:  async path => { calls.push(`grant ${path}`) },
         exists: async path => { calls.push(`exists ${path}`); return true },
      })
      expect(calls).toEqual(['grant C:\\A', 'exists C:\\A'])
   })
})

describe('holdsBinder', () => {
   function steps(roots: Record<string, string | null>): BinderProbeSteps & { asked: string[] } {
      const asked: string[] = []
      return {
         asked,
         separator:   '\\',
         ignoreCase:  true,
         resolveRoot: async filePath => {
            asked.push(filePath)
            const folder = filePath.slice(0, filePath.lastIndexOf('\\'))
            return roots[folder] ?? null
         },
      }
   }

   it('is true for the root of a Binder, under any spelling of it', async () => {
      const probe = steps({ 'D:\\Thesis': 'd:\\thesis' })
      expect(await holdsBinder('D:\\Thesis\\', probe)).toBe(true)
      expect(probe.asked[0].startsWith('D:\\Thesis\\')).toBe(true)
   })

   it('is false for a folder outside any Binder', async () => {
      expect(await holdsBinder('E:\\Photos', steps({}))).toBe(false)
   })

   it('is false for a folder inside a Binder: only its root opens', async () => {
      expect(await holdsBinder('D:\\Thesis\\Chapters', steps({ 'D:\\Thesis\\Chapters': 'D:\\Thesis' }))).toBe(false)
   })
})
