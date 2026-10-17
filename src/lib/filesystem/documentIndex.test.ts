import { describe, it, expect, vi, beforeEach } from 'vitest'

// A fake plugin-sql Database: `load` keeps the key it was given (as the real one does, the Rust side
// echoes it back), `close` is a spy shared by every instance, and `execute` records each statement with its binds.
// `select` answers the schema probe (PRAGMA table_info) from `cache.columns`, so a test can open an older cache.
const { closeSpy, cache } = vi.hoisted(() => ({
   closeSpy: vi.fn(async () => true),
   cache: { columns: [] as string[], statements: [] as Array<{ sql: string; binds: unknown[] | undefined }> },
}))

vi.mock('@tauri-apps/plugin-sql', () => {
   class FakeDatabase {
      path: string
      constructor(path: string) { this.path = path }
      static async load(path: string): Promise<FakeDatabase> { return new FakeDatabase(path) }
      async execute(sql: string, binds?: unknown[]): Promise<{ rowsAffected: number }> {
         cache.statements.push({ sql, binds })
         return { rowsAffected: 0 }
      }
      async select<Rows>(sql: string): Promise<Rows> {
         if (sql.startsWith('PRAGMA table_info')) return cache.columns.map(name => ({ name })) as Rows
         return [] as Rows
      }
      close = closeSpy
   }
   return { default: FakeDatabase }
})

import { DocumentIndex } from './documentIndex'
import { INDEX_SCHEMA_VERSION } from './documentIndexMapping'

const alterStatements = (): string[] => cache.statements.map(statement => statement.sql).filter(sql => sql.startsWith('ALTER TABLE'))

beforeEach(() => {
   closeSpy.mockClear()
   cache.columns = []
   cache.statements = []
})

describe('DocumentIndex.close', () => {
   it('closes only its own pool, by its sqlite: key', async () => {
      const first  = await DocumentIndex.open('C:/Binders/first/.documinter/index.sqlite')
      const second = await DocumentIndex.open('C:/Binders/second/.documinter/index.sqlite')

      await first.close()

      expect(closeSpy).toHaveBeenCalledTimes(1)
      expect(closeSpy).toHaveBeenCalledWith('sqlite:C:/Binders/first/.documinter/index.sqlite')
      // Never the no-argument form, which plugin-sql treats as "close every pool".
      expect(closeSpy).not.toHaveBeenCalledWith(undefined)

      await second.close()
      expect(closeSpy).toHaveBeenLastCalledWith('sqlite:C:/Binders/second/.documinter/index.sqlite')
   })
})

describe('DocumentIndex schema migration', () => {
   it('adds the press column to a version 2 cache in place and stamps version 3', async () => {
      cache.columns = ['id', 'kind', 'path']   // a v2 cache: kind exists, press does not

      await DocumentIndex.open('C:/Binders/old/.documinter/index.sqlite')

      expect(alterStatements()).toEqual(['ALTER TABLE documents ADD COLUMN press INTEGER'])
      const stamp = cache.statements.find(statement => statement.sql.includes('INSERT INTO meta'))
      expect(stamp?.binds).toEqual(['indexSchemaVersion', String(INDEX_SCHEMA_VERSION)])
      expect(INDEX_SCHEMA_VERSION).toBe(3)
   })

   it('adds both columns to a version 1 cache, and nothing to a current one', async () => {
      cache.columns = ['id', 'path']
      await DocumentIndex.open('C:/Binders/older/.documinter/index.sqlite')
      expect(alterStatements()).toEqual(['ALTER TABLE documents ADD COLUMN kind TEXT', 'ALTER TABLE documents ADD COLUMN press INTEGER'])

      cache.statements = []
      cache.columns = ['id', 'kind', 'press', 'path']
      await DocumentIndex.open('C:/Binders/current/.documinter/index.sqlite')
      expect(alterStatements()).toEqual([])
   })

   it('binds the Press fact when it writes a document', async () => {
      cache.columns = ['kind', 'press']
      const index = await DocumentIndex.open('C:/Binders/write/.documinter/index.sqlite')
      cache.statements = []

      await index.upsertDocument({
         id: 'doc-1', kind: 'typst', press: true, meta: { title: 'Invoice', fields: [] }, createdAt: '', updatedAt: '', lastOpenedAt: undefined,
         folderId: '0', sortOrder: 0, sectionTitles: [], contentText: '', previewSections: [], docTheme: 'light', docAccent: '#2dcea8', schemaVersion: 4,
      }, 'Invoice.mint')

      const insert = cache.statements.find(statement => statement.sql.includes('INSERT INTO documents ('))
      expect(insert?.sql).toContain('press = excluded.press')
      expect(insert?.binds?.slice(0, 3)).toEqual(['doc-1', 'typst', 1])
   })
})
