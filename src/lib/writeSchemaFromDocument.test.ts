import { beforeEach, describe, expect, it, vi } from 'vitest'

import { disk } from './filesystem/fakeDisk'
import { TEST_BINDER, changeSchemaOnDisk, schemaFiles, schemaOnDisk, schemaTestBackend } from './schemaTestBackend'
import { writeSchemaFromDocument } from './writeSchemaFromDocument'
import { blankTypstDocument } from './typst/model/blank'
import { sequentialIds } from './typst/model/fixtures'
import { withPress } from './typst/model/pressLayer'
import { linkToSaved, saveCaseOf } from './typst/schemas/saveFromDocument'
import type { SaveCase } from './typst/schemas/saveFromDocument'
import type { TypstDocument } from './typst/model/types'

vi.mock('@tauri-apps/plugin-fs', async () => ({ ...(await import('./filesystem/fakeDisk')).fakeFileSystem }))

const NO_ANSWERS: ReadonlySet<string> = new Set()
const newId = sequentialIds('id')

function documentOf(...keys: string[]): TypstDocument {
   const blank = blankTypstDocument({ masterName: 'Page', newId: sequentialIds('n') })
   return withPress(blank, { fields: keys.map(key => ({ key, type: 'string' })), samples: [] })
}

const backend = () => schemaTestBackend().backend

async function shownFor(document: TypstDocument, name: string): Promise<SaveCase> {
   return saveCaseOf(document, name, await backend().listSchemas(), NO_ANSWERS, newId)
}

async function write(document: TypstDocument, shown: SaveCase, name = 'Invoice') {
   return writeSchemaFromDocument(backend(), { document, name, withSamples: false, sameIds: NO_ANSWERS, shown }, newId)
}

/** A schema saved from a two-field document, and that document following it. */
async function saved(): Promise<TypstDocument> {
   const document = documentOf('number', 'client')
   const result = await write(document, await shownFor(document, 'Invoice'))
   if (result.status !== 'saved') throw new Error(result.status)
   return linkToSaved(document, result.schema)
}

const addField = (document: TypstDocument, key: string): TypstDocument =>
   withPress(document, { ...document.press!, fields: [...document.press!.fields, { key, type: 'string' }] })

beforeEach(() => disk.reset(TEST_BINDER))

describe('writeSchemaFromDocument', () => {
   it('writes a new schema at version 1, then the next version', async () => {
      const followed = await saved()
      expect(schemaOnDisk('invoice')).toMatchObject({ version: 1, name: 'Invoice' })
      const changed = addField(followed, 'due')
      const result = await write(changed, await shownFor(changed, 'Invoice'))
      expect(result.status).toBe('saved')
      expect(schemaOnDisk('invoice').version).toBe(2)
      expect(schemaOnDisk('invoice').published.map(field => field.key)).toEqual(['number', 'client', 'due'])
      expect(schemaOnDisk('invoice').published[0].schemaFieldId).toBe(followed.press!.fields[0].schemaFieldId)
   })

   it('writes nothing when a version was saved since the case was shown', async () => {
      const changed = addField(await saved(), 'due')
      const shown = await shownFor(changed, 'Invoice')
      changeSchemaOnDisk('invoice', schema => ({ ...schema, revision: 'elsewhere', version: 2 }))
      expect(await write(changed, shown)).toEqual({ status: 'stale' })
      expect(schemaOnDisk('invoice').revision).toBe('elsewhere')
   })

   it('writes nothing when the schema got a draft since the case was shown', async () => {
      const changed = addField(await saved(), 'due')
      const shown = await shownFor(changed, 'Invoice')
      changeSchemaOnDisk('invoice', schema => ({ ...schema, draft: schema.draft.slice(0, 1) }))
      expect(await write(changed, shown)).toEqual({ status: 'stale' })
      expect(schemaOnDisk('invoice').draft).toHaveLength(1)
   })

   it('writes nothing over a schema made meanwhile under a name that was free', async () => {
      const document = documentOf('number')
      const shown = await shownFor(document, 'Invoice')
      await saved()
      expect(await write(document, shown)).toEqual({ status: 'stale' })
      expect(schemaFiles()).toHaveLength(1)
   })

   it('leaves nothing behind when the write fails', async () => {
      const document = documentOf('number')
      const shown = await shownFor(document, 'Invoice')
      disk.failOn = () => true
      await expect(write(document, shown)).rejects.toThrow()
      disk.failOn = null
      expect(schemaFiles()).toEqual([])
   })
})
