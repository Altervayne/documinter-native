// ###############################################################################################
// # BINDER BACKEND                                                                              #
// #                                                                                             #
// # The persistence seam. The whole app talks to one BinderBackend interface, so the storage    #
// # engine stays behind a single boundary. The filesystem backend implements it against `.mint` #
// # files + a rebuildable index; the interface keeps that swappable.                            #
// ###############################################################################################

// -- Type Imports --
import type { DocState, BinderDocumentRecord, BinderFolderRecord, DocumentPreviewFacts } from '../types'
import type { DocPresentation, LoadedDocument } from './documentRecord'
import type { DocumentListFilter } from './binderSearch'
import type { LibraryTemplate } from './libraryTemplate'
import type { SchemaRecord, SchemaUpdateOptions, SchemaUpdateResult } from './schemaRecord'
import type { TinFile } from './tinFile'
import type { TinImportSummary } from './tinMapping'
import type { SchemaTakes } from './tinSchemas'
import type { TypstDocument } from './typst/model/types'

/** An external content change the UI reconciles by re-querying. The filesystem backend fires on
 *  Explorer add / change / delete / move / rename. Coarse on purpose. */
export type BinderChange =
   | { kind: 'documents' }
   | { kind: 'folders' }
   | { kind: 'templates' }
   | { kind: 'all' }

/** A stored document or template, as a schema's updates name it. */
export interface FollowerRef {
   kind: 'document' | 'template'
   id:   string
}

/** `hasCopy`: the text from before its last update is kept, and it was not changed since. */
export type FollowerRead =
   | { status: 'ok'; title: string; updatedAt: string; typst: TypstDocument; hasCopy: boolean }
   | { status: 'gone' | 'unreadable' }

/** `refused`: the change handed back nothing. `changed`: the file is no longer the one it was. `open`: `mayWrite` said no. */
export type RewriteResult =
   | { status: 'written'; updatedAt: string }
   | { status: 'refused' | 'changed' | 'open' | 'gone' | 'unreadable' }

export type RestoreResult =
   | { status: 'written'; updatedAt: string }
   | { status: 'changed' | 'open' | 'gone' | 'unreadable' | 'no-copy' }

/**
 * The persistence surface every backend implements. Operations are whole and atomic; no transaction,
 * store handle, or cursor crosses the seam. The light / heavy split holds: listDocuments returns
 * metadata records (no sections, no base64), loadDocument / saveDocument move the full content.
 */
export interface BinderBackend {
   // ===== DOCUMENTS =====
   /** Upsert. A new id is minted when existingId is absent; a new document appends to targetFolderId
    *  (default root). Writes the light record + heavy content together. */
   saveDocument(state: DocState, presentation: DocPresentation, existingId?: string, targetFolderId?: string): Promise<string>
   /** Full editable read (runs the read-time migrators). touch bumps lastOpenedAt unless touch:false. */
   loadDocument(id: string, options?: { touch?: boolean }): Promise<LoadedDocument | null>
   /** Light records only, filtered by folder + searched + sorted. No heavy content. */
   listDocuments(filter?: DocumentListFilter): Promise<BinderDocumentRecord[]>
   /** The single light record by id, null when gone. The cheap read behind the open-tab external-change
    *  check: it compares this record's updatedAt to the version a tab last synced to. */
   getDocumentRecord(id: string): Promise<BinderDocumentRecord | null>
   getDocumentFolderId(id: string): Promise<string | null>
   /** The document id stored at a Binder-relative path, or null. Backs the `.mint` file-association
    *  open (a launched file's path -> its document). A backend with no path model omits it. */
   resolveDocumentByRelativePath?(relativePath: string): Promise<string | null>
   deleteDocument(id: string): Promise<void>
   duplicateDocument(id: string): Promise<string>
   moveDocument(id: string, targetFolderId: string): Promise<void>
   reorderDocuments(orderedIds: string[]): Promise<void>

   // ===== DOCUMENT PREVIEWS =====
   // A derived cache of page one, stored beside the index and joined onto the record as `preview`. It never
   // touches the document: no `updatedAt` bump, no `.mint` byte.
   /** The stored page-one PNG, or null when none is stored (unknown, kept with no image, or unreadable). */
   readDocumentPreview(id: string): Promise<Uint8Array | null>
   /** Store a preview: the image first (temp file, then rename), then the row. `png` omitted updates the facts
    *  alone and keeps the stored image. A document that is not in the Binder stores nothing. */
   writeDocumentPreview(id: string, facts: DocumentPreviewFacts, png?: Uint8Array): Promise<void>
   /** Fires after a preview is stored, so a view listing records re-reads them. Separate from `subscribe`, which
    *  stays for external changes only. Returns an unsubscribe. */
   subscribePreviews(listener: () => void): () => void
   /** Drop the stored image and row, so the document reads as unknown again. */
   clearDocumentPreview(id: string): Promise<void>

   // ===== FOLDERS =====
   getFolder(id: string): Promise<BinderFolderRecord | null>
   createFolder(parentId: string, name: string): Promise<string>
   renameFolder(id: string, name: string): Promise<void>
   deleteFolder(id: string, options?: { recursive?: boolean }): Promise<string[]>
   listAllFolders(): Promise<BinderFolderRecord[]>
   getFolderChildren(parentId: string): Promise<BinderFolderRecord[]>
   getFolderAncestors(id: string): Promise<BinderFolderRecord[]>
   moveFolder(id: string, targetParentId: string): Promise<void>
   reorderFolders(orderedIds: string[]): Promise<void>

   // ===== TEMPLATES =====
   /** Upsert by id: a Documint template or a Typst template, one library for both. */
   saveTemplate(template: LibraryTemplate): Promise<void>
   /** Every stored template of both types, newest-updated first. */
   listTemplates(): Promise<LibraryTemplate[]>
   renameTemplate(id: string, name: string, now: number): Promise<void>
   deleteTemplate(id: string): Promise<void>

   // ===== SCHEMAS =====
   /** Every readable schema, newest-updated first. A file that cannot be read is reported and left as it is. */
   listSchemas(): Promise<SchemaRecord[]>
   /** One schema, null when it is gone or its file no longer reads as one. */
   readSchema(id: string): Promise<SchemaRecord | null>
   /** Store a new schema under its own id, `updatedAt` set. Throws SchemaNameTakenError when the name is taken. */
   createSchema(schema: SchemaRecord): Promise<SchemaRecord>
   /** Read, change and write one schema, after every operation asked for before it. `change` gets what is stored now
    *  and hands back the same object to write nothing; the id and dates are not its to set. Throws
    *  SchemaNameTakenError for a taken name. With `basedOn`, an outside change is reported instead of overwritten. */
   updateSchema(id: string, change: (current: SchemaRecord) => SchemaRecord, options?: SchemaUpdateOptions): Promise<SchemaUpdateResult>
   /** A copy with ids of its own and no saved version, named `name` or its next free form. */
   duplicateSchema(id: string, name: string): Promise<SchemaRecord>
   /** Delete the file. Idempotent. Documents keep their fields and their link. */
   deleteSchema(id: string): Promise<void>

   // ===== REWRITES (documents and templates that are open nowhere) =====
   /** The content as stored now. Never counts as opening it. Throws when the file is there and cannot be read. */
   readFollower(target: FollowerRef): Promise<FollowerRead>
   /** Replace the Typst content of a stored document or template by what `change` makes of the one stored now, null to
    *  write nothing. The text from before is kept first. `mayWrite` is asked right before the file is replaced. Title,
    *  file name, folder and order stay. A failure throws, and leaves the file whole. */
   rewriteFollower(target: FollowerRef, change: (typst: TypstDocument) => TypstDocument | null, mayWrite: () => boolean): Promise<RewriteResult>
   /** Put back the text kept by the rewrite that gave it `updatedAt`, only while the file still holds what it wrote. */
   restoreFollower(target: FollowerRef, updatedAt: string, mayWrite: () => boolean): Promise<RestoreResult>
   /** The documents and templates a copy is kept of; it can be out of date (`hasCopy`). */
   listKeptCopies(): Promise<FollowerRef[]>
   /** Look at the files again a moment later: the changes other programs make during a run of rewrites go unseen. */
   rescan(): void

   // ===== BULK (Tin) =====
   collectBinderForTin(): Promise<TinFile>
   collectFolderSubtreeForTin(rootFolderId: string): Promise<TinFile>
   /** `takes` names the schemas a merge takes from the Tin over the ones here; a Replace ignores it. Throws
    *  TinSchemaMovedError, nothing written, when one of them changed since it was chosen. A merge that fails takes back
    *  what it wrote. */
   importTin(tin: TinFile, mode: 'merge' | 'replace', targetFolderId?: string, takes?: SchemaTakes): Promise<TinImportSummary>

   // ===== REACTIVITY + LIFECYCLE =====
   /** External-change subscription. Returns an unsubscribe. */
   subscribe(listener: (change: BinderChange) => void): () => void
   /** Release resources on Binder switch / app close. */
   dispose(): Promise<void>
}
