import { describe, it, expect, vi, beforeEach } from 'vitest'

// A fake plugin-sql Database: `load` keeps the key it was given (as the real one does, the Rust side
// echoes it back), `close` is a spy shared by every instance, and `execute` records each statement with its binds.
// `select` answers the schema probe (PRAGMA table_info) from `cache.columns`, so a test can open an older cache.
const { closeSpy, cache } = vi.hoisted(() => ({
   closeSpy: vi.fn(async () => true),
   cache: { columns: [] as string[], statements: [] as Array<{ sql: string; binds: unknown[] | undefined }>, selects: [] as string[] },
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
         cache.selects.push(sql)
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

// What every cache before version 5 gains.
const SCHEMA_COLUMN_STATEMENTS = ['schema_id TEXT', 'schema_revision TEXT', 'schema_version INTEGER', 'schema_uses TEXT']
   .map(column => `ALTER TABLE documents ADD COLUMN ${column}`)

beforeEach(() => {
   closeSpy.mockClear()
   cache.columns = []
   cache.statements = []
   cache.selects = []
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
   it('adds the press column to a version 2 cache in place and stamps the current version', async () => {
      cache.columns = ['id', 'kind', 'path']   // a v2 cache: kind exists, press does not

      await DocumentIndex.open('C:/Binders/old/.documinter/index.sqlite')

      expect(alterStatements()).toEqual(['ALTER TABLE documents ADD COLUMN press INTEGER', ...SCHEMA_COLUMN_STATEMENTS])
      const stamp = cache.statements.find(statement => statement.sql.includes('INSERT INTO meta'))
      expect(stamp?.binds).toEqual(['indexSchemaVersion', String(INDEX_SCHEMA_VERSION)])
      expect(INDEX_SCHEMA_VERSION).toBe(5)
   })

   it('adds the kind and press columns to a version 1 cache, and nothing to a current one', async () => {
      cache.columns = ['id', 'path']
      await DocumentIndex.open('C:/Binders/older/.documinter/index.sqlite')
      expect(alterStatements()).toEqual(['ALTER TABLE documents ADD COLUMN kind TEXT', 'ALTER TABLE documents ADD COLUMN press INTEGER', ...SCHEMA_COLUMN_STATEMENTS])

      cache.statements = []
      cache.columns = ['id', 'kind', 'press', 'schema_id', 'schema_revision', 'schema_version', 'schema_uses', 'path']
      await DocumentIndex.open('C:/Binders/current/.documinter/index.sqlite')
      expect(alterStatements()).toEqual([])
   })

   it('creates the previews table on a version 3 cache and stamps the current version', async () => {
      cache.columns = ['id', 'kind', 'press', 'path']   // a v3 cache: no previews table yet

      await DocumentIndex.open('C:/Binders/v3/.documinter/index.sqlite')

      expect(cache.statements.some(statement => statement.sql.includes('CREATE TABLE IF NOT EXISTS previews'))).toBe(true)
      expect(alterStatements()).toEqual(SCHEMA_COLUMN_STATEMENTS)
      const stamp = cache.statements.find(statement => statement.sql.includes('INSERT INTO meta'))
      expect(stamp?.binds).toEqual(['indexSchemaVersion', '5'])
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

describe('DocumentIndex previews', () => {
   const facts = { pageCount: 3, widthPt: 595, heightPt: 842, hash: 'h1', forUpdatedAt: '2026-01-01T00:00:00.000Z', renderVersion: 1 }
   const open = async (): Promise<DocumentIndex> => {
      const index = await DocumentIndex.open('C:/Binders/previews/.documinter/index.sqlite')
      cache.statements = []
      return index
   }
   const lastSql = (): string => cache.statements[cache.statements.length - 1].sql

   it('leaves the previews table alone when the contents are replaced', async () => {
      const index = await open()
      await index.replaceContents([{ id: 'a', name: 'a', parentId: '0', sortOrder: 0, createdAt: '', updatedAt: '' }], [])
      expect(cache.statements.length).toBeGreaterThan(0)
      expect(cache.statements.filter(statement => statement.sql.includes('previews'))).toEqual([])
   })

   it('joins the previews table onto every record read, so no row reads NULL = unknown', async () => {
      const index = await open()
      await index.getDocumentById('a')
      await index.queryDocuments({})
      await index.queryDocuments({ folderId: '0' })
      await index.queryDocuments({ text: 'report' })
      const reads = cache.selects.filter(sql => sql.includes('FROM documents'))
      expect(reads).toHaveLength(4)
      for (const sql of reads) {
         expect(sql).toContain('LEFT JOIN previews ON previews.id = documents.id')
         expect(sql).toContain('previews.hash AS preview_hash')
      }
   })

   it('upserts a preview row keeping the stored size when no size is given', async () => {
      const index = await open()
      await index.upsertPreview('doc-1', facts)
      expect(cache.statements[0].sql).toContain('bytes = previews.bytes')
      expect(cache.statements[0].binds).toEqual(['doc-1', 'h1', 3, 595, 842, '2026-01-01T00:00:00.000Z', 1, 0])

      await index.upsertPreview('doc-1', facts, 5120)
      expect(lastSql()).toContain('bytes = excluded.bytes')
      expect(cache.statements[1].binds?.[7]).toBe(5120)
   })

   it('drops the preview row with its document, and sweeps rows with no document', async () => {
      const index = await open()
      await index.deleteDocument('doc-1')
      expect(cache.statements[0]).toEqual({ sql: 'DELETE FROM previews WHERE id = $1', binds: ['doc-1'] })

      await index.deleteOrphanPreviews()
      expect(lastSql()).toBe('DELETE FROM previews WHERE id NOT IN (SELECT id FROM documents)')
   })
})
