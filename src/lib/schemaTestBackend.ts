/*
 * The real store of schema files over the disk in memory, for the tests of what edits schemas. A test mocks plugin-fs
 * with the same disk (filesystem/fakeDisk) before it loads this.
 */

// -- Utils Imports --
import { disk, fakeFileSystem } from './filesystem/fakeDisk'
import { parseSchemaFile, serializeSchemaFile } from './filesystem/schemaFile'
import { createSchemaStore } from './filesystem/schemaStore'

// -- Type Imports --
import type { SchemaBackend } from './schemaSession'
import type { SchemaRecord } from './schemaRecord'

export const TEST_BINDER = 'C:/Binder'

export interface SchemaTestBackend {
   backend: SchemaBackend
   /** Says that something changed outside the app. */
   notify:  () => void
}

export function schemaTestBackend(): SchemaTestBackend {
   const store = createSchemaStore({
      absolutePath:     path => `${TEST_BINDER}/${path}`,
      readDirOrNone:    async directory => (disk.directories.has(directory) ? fakeFileSystem.readDir(directory) : []),
      readFailure:      (path, error) => new Error(`${path}: ${String(error)}`),
      hideSystemFolder: () => {},
      mute:             () => {},
   })
   const listeners = new Set<() => void>()
   return {
      backend: {
         readSchema: store.read, listSchemas: store.list, createSchema: store.create, updateSchema: store.update, deleteSchema: store.remove,
         subscribe: listener => {
            const call = (): void => listener({ kind: 'all' })
            listeners.add(call)
            return () => { listeners.delete(call) }
         },
      },
      notify: () => { for (const call of [...listeners]) call() },
   }
}

export function schemaFiles(): string[] {
   return disk.under(`${TEST_BINDER}/.schemas`)
}

export function schemaOnDisk(name: string): SchemaRecord {
   const read = parseSchemaFile(disk.files.get(`${TEST_BINDER}/.schemas/${name}.mintschema`) ?? '')
   if (read.status !== 'ok') throw new Error(`${name} is not on disk`)
   return read.schema
}

/** An edit made by something else than the app. */
export function changeSchemaOnDisk(name: string, change: (schema: SchemaRecord) => SchemaRecord): void {
   disk.files.set(`${TEST_BINDER}/.schemas/${name}.mintschema`, serializeSchemaFile(change(schemaOnDisk(name))))
}

/** What the Schemas section takes when no review is open. */
export const NO_REVIEW = {
   review:          null,
   reviewTabs:      { list: () => [], isOpen: () => false, update: async () => ({ status: 'closed' as const }), skippedRevision: () => undefined, skip: () => {} },
   onReview:        () => {},
   onGoToTab:       () => {},
   onSchemaWritten: () => {},
}
