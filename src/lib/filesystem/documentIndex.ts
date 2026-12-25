/**
 * documentIndex.ts, The native `.documinter/index.sqlite` wrapper (plugin-sql).
 *
 * A thin class over a plugin-sql Database: parameter-binding + delegating ALL shaping/parsing to the
 * pure documentIndexMapping module. This is the rebuildable search/list/sort cache for the filesystem
 * backend. Files are the truth, this index is disposable, losing it costs a rescan.
 *
 * FTS sync (see SCHEMA_STATEMENTS): `documents_fts` is a standalone fts5 table this class keeps in
 * lockstep with `documents` by hand, keyed on `documents.rowid`. Upsert uses ON CONFLICT(id) DO UPDATE
 * so the rowid stays stable across edits, then rewrites the FTS row for that rowid; delete removes both.
 * The text MATCH runs in SQL here; the caller composes the pure `documentComparator` + the NON
 * text parts of `matchesCriteria` (dates, never-opened) on the returned records, so ordering matches the
 * canonical binderSearch order exactly.
 *
 * Every value is bound (never string-interpolated) and every call runs a single statement (plugin-sql
 * executes one statement per execute/select).
 */

import Database from '@tauri-apps/plugin-sql'
import type { BinderDocumentRecord, BinderFolderRecord, DocumentPreviewFacts } from '../../types'
import {
   SCHEMA_STATEMENTS,
   INDEX_SCHEMA_VERSION,
   INDEX_SCHEMA_VERSION_KEY,
   documentRecordToRow,
   rowToDocumentRecord,
   folderRecordToRow,
   rowToFolderRecord,
   buildDocumentSearchText,
   escapeFtsQuery,
   type DocumentRow,
   type FolderRow,
} from './documentIndexMapping'

/** The `documents` columns a light record is rebuilt from, in a fixed order (kept off `SELECT *` so the
 *  returned object keys are deterministic and match DocumentRow). rowid is deliberately absent, the
 *  mappers never need it. */
const DOCUMENT_COLUMNS =
   'id, kind, press, schema_id, schema_revision, schema_version, schema_uses, path, folderId, sortOrder, createdAt, updatedAt, lastOpenedAt, title, docTheme, docAccent, schemaVersion, meta_json, sectionTitles_json, preview_json'

/** The record read: every `documents` column plus the LEFT JOINed `previews` facts, aliased `preview_*` to
 *  match DocumentRow. A document with no stored preview reads NULL in all five, which maps to "unknown". */
const RECORD_COLUMNS = [
   ...DOCUMENT_COLUMNS.split(', ').map(column => `documents.${column}`),
   'previews.hash AS preview_hash',
   'previews.pageCount AS preview_pageCount',
   'previews.widthPt AS preview_widthPt',
   'previews.heightPt AS preview_heightPt',
   'previews.forUpdatedAt AS preview_forUpdatedAt',
   'previews.renderVersion AS preview_renderVersion',
].join(', ')

const RECORD_FROM = 'FROM documents LEFT JOIN previews ON previews.id = documents.id'

/** One stored preview row as the orphan sweep reads it: `bytes` is 0 for a row kept with no image. */
export interface PreviewIndexRow {
   id:    string
   bytes: number
}

/** The `folders` columns, same rationale as DOCUMENT_COLUMNS. */
const FOLDER_COLUMNS = 'path, parentId, name, sortOrder, createdAt, updatedAt'

/** Optional folder scope + free-text search for a card-list query. Sort + date/never-opened criteria are
 *  the caller's to apply (see the class doc-comment), so they are absent here on purpose. */
export interface DocumentIndexQuery {
   folderId?: string
   text?:     string
}

export class DocumentIndex {
   private readonly database: Database

   private constructor(database: Database) {
      this.database = database
   }

   // ====
   // Lifecycle
   // ====

   /**
    * Open (creating if absent) the index at an ABSOLUTE sqlite path. `sqlitePath` is a full path inside
    * the user's Binder, `<binder>/.documinter/index.sqlite`, NOT under appDataDir. plugin-sql's Rust side
    * does `app_config_dir.push(<tail after "sqlite:">)`, and Rust's PathBuf::push REPLACES the base when
    * the pushed component is itself absolute, so prefixing an absolute path with `sqlite:` resolves to
    * that exact file. The caller MUST mkdir the `.documinter/` directory first, plugin-sql creates the DB
    * file but not its parent folder.
    */
   static async open(sqlitePath: string): Promise<DocumentIndex> {
      const database = await Database.load(`sqlite:${sqlitePath}`)
      for (const statement of SCHEMA_STATEMENTS) {
         await database.execute(statement)
      }
      // The CREATE statements are all IF NOT EXISTS, so a cache from an older schema version keeps its old
      // column set and never gains a newly-added column from them. Migrate an existing cache in place here.
      await DocumentIndex.migrateSchema(database)
      return new DocumentIndex(database)
   }

   /** Bring an existing cache's schema up to the current shape, then stamp the current version. The index
    *  is a rebuildable cache, but an in-place column add keeps the folder tree and manual sort rather than
    *  forcing a full rescan. Each step is guarded by the actual column presence, so it is idempotent and
    *  safe to run on a brand-new cache (nothing to add) or an already-migrated one. */
   private static async migrateSchema(database: Database): Promise<void> {
      // v2: documents.kind (absent on a v1 cache). Existing rows read back as 'documint' (rowToDocumentRecord),
      // which is correct: every document predating the kind column is a Documint document.
      if (!(await DocumentIndex.columnExists(database, 'documents', 'kind'))) {
         await database.execute(`ALTER TABLE documents ADD COLUMN kind TEXT`)
      }
      // v3: documents.press (absent on a v2 cache). Existing rows read back as unknown (NULL); the reconcile that
      // follows every open rebuilds each readable file's record, so the column is filled before the lists read it.
      if (!(await DocumentIndex.columnExists(database, 'documents', 'press'))) {
         await database.execute(`ALTER TABLE documents ADD COLUMN press INTEGER`)
      }
      // v5: the schema a document follows (absent on a v4 cache). NULL means none, true of every document saved before.
      for (const [column, type] of [['schema_id', 'TEXT'], ['schema_revision', 'TEXT'], ['schema_version', 'INTEGER'], ['schema_uses', 'TEXT']]) {
         if (!(await DocumentIndex.columnExists(database, 'documents', column))) {
            await database.execute(`ALTER TABLE documents ADD COLUMN ${column} ${type}`)
         }
      }
      await database.execute(
         `INSERT INTO meta (key, value) VALUES ($1, $2)
          ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
         [INDEX_SCHEMA_VERSION_KEY, String(INDEX_SCHEMA_VERSION)],
      )
   }

   /** True when `table` already has a column named `column`. `table` is an internal constant identifier
    *  (never user input), so it is interpolated: PRAGMA does not accept a bound table name. */
   private static async columnExists(database: Database, table: string, column: string): Promise<boolean> {
      const rows = await database.select<{ name: string }[]>(`PRAGMA table_info(${table})`)
      return rows.some(row => row.name === column)
   }

   /** Close the underlying connection pool. Pass this pool's own `sqlite:` key: with no name plugin-sql
    *  closes EVERY open pool, including the Binder being switched to. */
   async close(): Promise<void> {
      await this.database.close(this.database.path)
   }

   /** Make the index hold exactly these folders and documents. Row by row, since the pool keeps no transaction
    *  across calls: a document in both stays readable throughout, and is never missing for a moment to a reader that
    *  would take it for deleted. The `previews` table is left alone: the files cannot give it back, and the sweep
    *  drops the rows whose document no longer exists. */
   async replaceContents(folders: readonly BinderFolderRecord[], documents: ReadonlyArray<{ record: BinderDocumentRecord; path: string }>): Promise<void> {
      const pathOf = new Map(documents.map(({ record, path }) => [record.id, path]))
      const idAt = new Map(documents.map(({ record, path }) => [path, record.id]))
      const current = await this.database.select<Array<{ id: string; path: string }>>(`SELECT id, path FROM documents`)
      for (const { id, path } of current) {
         if (!pathOf.has(id)) {
            await this.database.execute(`DELETE FROM documents_fts WHERE rowid = (SELECT rowid FROM documents WHERE id = $1)`, [id])
            await this.database.execute(`DELETE FROM documents WHERE id = $1`, [id])
         } else if (idAt.has(path) && idAt.get(path) !== id) {
            // Two files that traded names: a path is held by one row at a time. No file can have this one.
            await this.setDocumentPath(id, `/${id}`)
         }
      }
      const folderIds = new Set(folders.map(folder => folder.id))
      for (const folder of await this.getAllFolders()) if (!folderIds.has(folder.id)) await this.deleteFolder(folder.id)
      for (const folder of folders) await this.upsertFolder(folder)
      for (const { record, path } of documents) await this.upsertDocument(record, path)
   }

   // ====
   // Documents
   // ====

   /** Insert or update one document + its FTS row in lockstep. ON CONFLICT(id) keeps the rowid stable, so
    *  the FTS row for that rowid is rewritten (delete then insert) against the fresh search text. */
   async upsertDocument(record: BinderDocumentRecord, path: string): Promise<void> {
      const row = documentRecordToRow(record, path)
      await this.database.execute(
         `INSERT INTO documents (
            id, kind, press, path, folderId, sortOrder, createdAt, updatedAt, lastOpenedAt,
            title, docTheme, docAccent, schemaVersion, meta_json, sectionTitles_json, preview_json,
            schema_id, schema_revision, schema_version, schema_uses
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20)
         ON CONFLICT(id) DO UPDATE SET
            kind = excluded.kind,
            press = excluded.press,
            path = excluded.path,
            folderId = excluded.folderId,
            sortOrder = excluded.sortOrder,
            createdAt = excluded.createdAt,
            updatedAt = excluded.updatedAt,
            lastOpenedAt = excluded.lastOpenedAt,
            title = excluded.title,
            docTheme = excluded.docTheme,
            docAccent = excluded.docAccent,
            schemaVersion = excluded.schemaVersion,
            meta_json = excluded.meta_json,
            sectionTitles_json = excluded.sectionTitles_json,
            preview_json = excluded.preview_json,
            schema_id = excluded.schema_id,
            schema_revision = excluded.schema_revision,
            schema_version = excluded.schema_version,
            schema_uses = excluded.schema_uses`,
         [
            row.id, row.kind, row.press, row.path, row.folderId, row.sortOrder, row.createdAt, row.updatedAt, row.lastOpenedAt,
            row.title, row.docTheme, row.docAccent, row.schemaVersion, row.meta_json, row.sectionTitles_json, row.preview_json,
            row.schema_id, row.schema_revision, row.schema_version, row.schema_uses,
         ],
      )
      const rowid = await this.documentRowid(record.id)
      if (rowid === null) return
      await this.database.execute(`DELETE FROM documents_fts WHERE rowid = $1`, [rowid])
      await this.database.execute(
         `INSERT INTO documents_fts (rowid, search_text) VALUES ($1, $2)`,
         [rowid, buildDocumentSearchText(record)],
      )
   }

   /** Remove a document + its FTS row + its preview row. No-op if the id is absent. */
   async deleteDocument(id: string): Promise<void> {
      await this.database.execute(`DELETE FROM previews WHERE id = $1`, [id])
      const rowid = await this.documentRowid(id)
      if (rowid === null) return
      await this.database.execute(`DELETE FROM documents_fts WHERE rowid = $1`, [rowid])
      await this.database.execute(`DELETE FROM documents WHERE id = $1`, [id])
   }

   /** One light record by id, or null. */
   async getDocumentById(id: string): Promise<BinderDocumentRecord | null> {
      const rows = await this.database.select<DocumentRow[]>(
         `SELECT ${RECORD_COLUMNS} ${RECORD_FROM} WHERE documents.id = $1`,
         [id],
      )
      const row = rows[0]
      return row ? rowToDocumentRecord(row) : null
   }

   /** The current relative path for an id, or null. */
   async getPathById(id: string): Promise<string | null> {
      const rows = await this.database.select<Array<{ path: string }>>(
         `SELECT path FROM documents WHERE id = $1`,
         [id],
      )
      return rows[0]?.path ?? null
   }

   /** The id currently stored at a relative path, or null. */
   async getIdByPath(path: string): Promise<string | null> {
      const rows = await this.database.select<Array<{ id: string }>>(
         `SELECT id FROM documents WHERE path = $1`,
         [path],
      )
      return rows[0]?.id ?? null
   }

   /** Repoint a document at a new relative path (a move / rename). The search text does not include the
    *  path, so no FTS write is needed; the stable rowid is untouched. */
   async setDocumentPath(id: string, newPath: string): Promise<void> {
      await this.database.execute(`UPDATE documents SET path = $1 WHERE id = $2`, [newPath, id])
   }

   /** Relocate a document: its path AND its containing folder in one statement, for a pure move where the
    *  content did not change (a folder rename/move cascade). No file read, no FTS write (the search text
    *  keys on the stable rowid and does not include the path/folder), so a corrupt or missing descendant
    *  file can never desync the index off the already-moved directory. */
   async setDocumentLocation(id: string, newPath: string, newFolderId: string): Promise<void> {
      await this.database.execute(
         `UPDATE documents SET path = $1, folderId = $2 WHERE id = $3`,
         [newPath, newFolderId, id],
      )
   }

   /** Stamp lastOpenedAt (an ISO string). The search text does not include timestamps, no FTS write. */
   async touchLastOpened(id: string, iso: string): Promise<void> {
      await this.database.execute(`UPDATE documents SET lastOpenedAt = $1 WHERE id = $2`, [iso, id])
   }

   /**
    * List light records within an optional folder scope + optional free-text FTS match. Applies ONLY the
    * folder scope and the text MATCH in SQL; sort and the date / never-opened criteria are the caller's
    * to compose (documentComparator + the non-text matchesCriteria), so the result order equals the
    * canonical binderSearch order. An empty / all-punctuation `text` (escapeFtsQuery -> '') skips the MATCH.
    */
   async queryDocuments(filter: DocumentIndexQuery): Promise<BinderDocumentRecord[]> {
      const matchExpression = filter.text ? escapeFtsQuery(filter.text) : ''

      if (matchExpression) {
         const conditions = ['documents_fts MATCH $1']
         const binds: unknown[] = [matchExpression]
         if (filter.folderId !== undefined) {
            conditions.push(`documents.folderId = $${binds.length + 1}`)
            binds.push(filter.folderId)
         }
         const rows = await this.database.select<DocumentRow[]>(
            `SELECT ${RECORD_COLUMNS}
             FROM documents
             LEFT JOIN previews ON previews.id = documents.id
             JOIN documents_fts ON documents_fts.rowid = documents.rowid
             WHERE ${conditions.join(' AND ')}`,
            binds,
         )
         return rows.map(rowToDocumentRecord)
      }

      if (filter.folderId !== undefined) {
         const rows = await this.database.select<DocumentRow[]>(
            `SELECT ${RECORD_COLUMNS} ${RECORD_FROM} WHERE documents.folderId = $1`,
            [filter.folderId],
         )
         return rows.map(rowToDocumentRecord)
      }

      const rows = await this.database.select<DocumentRow[]>(`SELECT ${RECORD_COLUMNS} ${RECORD_FROM}`)
      return rows.map(rowToDocumentRecord)
   }

   // ====
   // Previews
   // ====

   /** Insert or update one preview row. `bytes` undefined keeps the stored size (a facts-only update of an
    *  existing row), and a new row then reads 0, meaning no image on disk. */
   async upsertPreview(id: string, facts: DocumentPreviewFacts, bytes?: number): Promise<void> {
      await this.database.execute(
         `INSERT INTO previews (id, hash, pageCount, widthPt, heightPt, forUpdatedAt, renderVersion, bytes)
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
          ON CONFLICT(id) DO UPDATE SET
             hash = excluded.hash,
             pageCount = excluded.pageCount,
             widthPt = excluded.widthPt,
             heightPt = excluded.heightPt,
             forUpdatedAt = excluded.forUpdatedAt,
             renderVersion = excluded.renderVersion,
             bytes = ${bytes === undefined ? 'previews.bytes' : 'excluded.bytes'}`,
         [id, facts.hash, facts.pageCount, facts.widthPt, facts.heightPt, facts.forUpdatedAt, facts.renderVersion, bytes ?? 0],
      )
   }

   /** Drop one document's preview row. No-op if absent. */
   async deletePreview(id: string): Promise<void> {
      await this.database.execute(`DELETE FROM previews WHERE id = $1`, [id])
   }

   /** Every preview row's id and stored image size, for the orphan sweep. */
   async listPreviews(): Promise<PreviewIndexRow[]> {
      return this.database.select<PreviewIndexRow[]>(`SELECT id, bytes FROM previews`)
   }

   /** Drop every preview row whose document is gone (an Explorer delete or a re-id'd copy). One statement. */
   async deleteOrphanPreviews(): Promise<void> {
      await this.database.execute(`DELETE FROM previews WHERE id NOT IN (SELECT id FROM documents)`)
   }

   // ====
   // Folders
   // ====

   /** Insert or update one folder row (keyed by its path id). */
   async upsertFolder(folder: BinderFolderRecord): Promise<void> {
      const row = folderRecordToRow(folder)
      await this.database.execute(
         `INSERT INTO folders (path, parentId, name, sortOrder, createdAt, updatedAt)
          VALUES ($1, $2, $3, $4, $5, $6)
          ON CONFLICT(path) DO UPDATE SET
             parentId = excluded.parentId,
             name = excluded.name,
             sortOrder = excluded.sortOrder,
             createdAt = excluded.createdAt,
             updatedAt = excluded.updatedAt`,
         [row.path, row.parentId, row.name, row.sortOrder, row.createdAt, row.updatedAt],
      )
   }

   /** Remove one folder row (by path id). Descendant reflow is the caller's job. */
   async deleteFolder(path: string): Promise<void> {
      await this.database.execute(`DELETE FROM folders WHERE path = $1`, [path])
   }

   /** Every folder record in the index. */
   async getAllFolders(): Promise<BinderFolderRecord[]> {
      const rows = await this.database.select<FolderRow[]>(`SELECT ${FOLDER_COLUMNS} FROM folders`)
      return rows.map(rowToFolderRecord)
   }

   /** The direct children of a folder (by parent id). */
   async getFolderChildren(parentId: string): Promise<BinderFolderRecord[]> {
      const rows = await this.database.select<FolderRow[]>(
         `SELECT ${FOLDER_COLUMNS} FROM folders WHERE parentId = $1`,
         [parentId],
      )
      return rows.map(rowToFolderRecord)
   }

   /** One folder record by path id, or null. */
   async getFolderByPath(path: string): Promise<BinderFolderRecord | null> {
      const rows = await this.database.select<FolderRow[]>(
         `SELECT ${FOLDER_COLUMNS} FROM folders WHERE path = $1`,
         [path],
      )
      const row = rows[0]
      return row ? rowToFolderRecord(row) : null
   }

   // ====
   // Internal
   // ====

   /** The implicit rowid backing a document id (the FTS join key), or null when the id is absent. */
   private async documentRowid(id: string): Promise<number | null> {
      const rows = await this.database.select<Array<{ rowid: number }>>(
         `SELECT rowid FROM documents WHERE id = $1`,
         [id],
      )
      return rows[0]?.rowid ?? null
   }
}
