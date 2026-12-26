import { describe, expect, it } from 'vitest'
import { createLeavingCopies, type CopyToKeep } from './leavingCopies'
import type { OpenDocument } from '../../types'

// Which copies are on disk after writes, deletes and failures that overlap.

const documentTitled = (title: string): OpenDocument => ({ tabKey: 'tab', kind: 'documint', meta: { title, fields: [] } }) as unknown as OpenDocument

function kept(name: string, document: OpenDocument, isNew = true): CopyToKeep {
   return { name, document, isNew, contents: () => document.meta.title }
}

function diskOf() {
   const files = new Map<string, string>()
   const log: string[] = []
   const state = { refuses: false }
   const copies = createLeavingCopies({
      write: async (name, contents) => {
         log.push(`write ${contents}`)
         await Promise.resolve()
         if (state.refuses) throw new Error('disk full')
         files.set(name, contents)
      },
      remove: async name => { log.push(`remove ${name}`); files.delete(name) },
   })
   return { copies, files, log, state }
}

describe('the copies written while the app is left', () => {
   it('are written once for the same content, and again for another', async () => {
      const { copies, files, log } = diskOf()
      const document = documentTitled('one')
      await Promise.all([copies.keep(kept('draft', document)), copies.keep(kept('draft', document))])
      expect(log).toEqual(['write one'])
      await copies.keep(kept('draft', documentTitled('two')))
      expect(files.get('draft')).toBe('two')
   })

   it('are tried again after a failure, and known as kept only once written', async () => {
      const { copies, state } = diskOf()
      const document = documentTitled('one')
      state.refuses = true
      await expect(copies.keep(kept('draft', document))).rejects.toThrow('disk full')
      expect(copies.isKept('draft', document)).toBe(false)
      state.refuses = false
      await copies.keep(kept('draft', document))
      expect(copies.isKept('draft', document)).toBe(true)
      expect(copies.isKept('draft', documentTitled('two'))).toBe(false)
   })

   it('are deleted when given up, but not the copy a draft was reopened from', async () => {
      const { copies, files } = diskOf()
      await copies.keep(kept('draft', documentTitled('one')))
      await copies.keep(kept('older', documentTitled('two'), false))
      copies.giveUp()
      await copies.untilDeleted()
      expect([...files.keys()]).toEqual(['older'])
   })

   it('are never replaced by an earlier write of the copy a draft was reopened from', async () => {
      const files = new Map<string, string>()
      let endFirst = (): void => {}
      const copies = createLeavingCopies({
         write: async (name, contents) => {
            if (contents === 'old') await new Promise<void>(resolve => { endFirst = resolve })
            files.set(name, contents)
         },
         remove: async name => { files.delete(name) },
      })
      const first = copies.keep(kept('older', documentTitled('old'), false))
      await Promise.resolve()
      copies.giveUp()
      const second = copies.keep(kept('older', documentTitled('new'), false))
      await Promise.resolve()
      endFirst()
      await Promise.all([first, second])
      expect(files.get('older')).toBe('new')
   })

   it('stay when a later pass asks for them before they are deleted', async () => {
      const { copies, files, log } = diskOf()
      const document = documentTitled('one')
      const first = copies.keep(kept('draft', document))
      copies.giveUp()
      await Promise.all([first, copies.keep(kept('draft', document)), copies.untilDeleted()])
      expect(files.get('draft')).toBe('one')
      expect(log).not.toContain('remove draft')
   })
})
