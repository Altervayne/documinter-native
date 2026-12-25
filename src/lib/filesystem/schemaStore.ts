/*
 * The schemas of a Binder, one `.mintschema` file each under `.schemas/`, which the first save creates. They are few
 * and listed by reading the folder, like templates; the index holds nothing about them.
 *
 * Every operation runs alone, in the order it was asked for: an update reads the file, changes it and writes it back,
 * so the editor's autosave, a skip and a rename each keep what the others wrote, and two schemas never take one name at
 * the same moment. A write goes to a temporary file first and is renamed over the old one, so a stop leaves the old
 * file whole or the new one. A file that cannot be read is left where it is, reported, and its name stays taken.
 */

// -- Framework Imports --
import { exists, mkdir, readTextFile, remove, rename, writeTextFile } from '@tauri-apps/plugin-fs'

// -- Utils Imports --
import { reportError } from '../errors'
import { SchemaNameTakenError, duplicateSchemaRecord, isSameSchemaName, nextFreeSchemaName } from '../schemaRecord'
import { slugify } from '../text'
import { TinSchemaMovedError, hasUnsavedDraft, withTinVersion } from '../tinSchemas'
import { MINTSCHEMA_EXTENSION, SCHEMAS_DIR, joinRelative, mintschemaFileName } from './binderPaths'
import { parseSchemaFile, readStoredSchema, serializeSchemaFile, storedSchema } from './schemaFile'
import { orTakenBack } from './takeBack'

// -- Type Imports --
import type { DirEntry } from '@tauri-apps/plugin-fs'
import type { SchemaRecord, SchemaUpdateOptions, SchemaUpdateResult } from '../schemaRecord'
import type { MergedSchemas, SchemaSkips, SchemaTakes } from '../tinSchemas'

/** What the store needs of the Binder it lives in. Paths given are Binder-relative. */
export interface SchemaStoreHost {
   absolutePath:     (relativePath: string) => string
   /** The entries of an absolute directory, none when it does not exist; throws when it cannot be read. */
   readDirOrNone:    (absoluteDirectory: string) => Promise<DirEntry[]>
   readFailure:      (path: string, error: unknown) => Error
   hideSystemFolder: (relativePath: string) => void
   /** Called around every write, so the watcher does not take it for an outside change. */
   mute:             () => void
}

/** A schema file the disk would not give (a lock, a permission): the schema exists, its content is unknown. */
export interface LockedSchemaFile {
   path:  string
   error: Error
}

export interface SchemaStore {
   list:           () => Promise<SchemaRecord[]>
   read:           (id: string) => Promise<SchemaRecord | null>
   create:         (schema: SchemaRecord) => Promise<SchemaRecord>
   update:         (id: string, change: (current: SchemaRecord) => SchemaRecord, options?: SchemaUpdateOptions) => Promise<SchemaUpdateResult>
   duplicate:      (id: string, name: string) => Promise<SchemaRecord>
   remove:         (id: string) => Promise<void>
   /** Every readable schema, with the files that would not open. */
   listWithLocked: () => Promise<{ schemas: SchemaRecord[]; locked: LockedSchemaFile[] }>
   /** Writes the incoming schemas this Binder does not have, ids and dates kept, each under the next free name. One that
    *  is here already takes the Tin's version when `takes` names it, and is else not touched beyond the skips of its
    *  current version. Then runs `writeFollowers`, no schema being read or written meanwhile; it must not call the store
    *  itself. When anything fails, every schema is put back as it was. */
   merge:          <Result>(incoming: readonly SchemaRecord[], choices: SchemaMergeChoices, writeFollowers: (merged: MergedSchemas) => Promise<Result>) => Promise<Result>
   /** Runs `operation` with no schema read or written meanwhile. It must not call the store itself. */
   exclusive:      <Result>(operation: () => Promise<Result>) => Promise<Result>
}

export interface SchemaMergeChoices {
   takes: SchemaTakes
   skips: SchemaSkips
}

interface SchemaFile {
   fileName: string
   schema:   SchemaRecord
}

interface SchemaScan {
   /** One file per id. */
   files:         SchemaFile[]
   /** Every `.mintschema` name of the folder, the unreadable ones included. */
   fileNames:     string[]
   /** The file names, without extension, whose schema's own name is unknown. */
   unknownStems:  Set<string>
   locked:        LockedSchemaFile[]
}

type FoundSchema =
   | { status: 'found'; file: SchemaFile }
   | { status: 'unreadable'; reason: string }
   | { status: 'missing' }

/** The file names and texts of schemas written into an empty folder. */
export function schemaFilesFor(schemas: readonly SchemaRecord[]): { fileName: string; text: string }[] {
   const fileNames = new Set<string>()
   const named: SchemaRecord[] = []
   return schemas.map(schema => {
      const name = nextFreeSchemaName(schema.name, candidate => named.some(other => isSameSchemaName(other.name, candidate)))
      const fileName = mintschemaFileName(name, fileNames)
      const record = { ...schema, name }
      fileNames.add(fileName)
      named.push(record)
      return { fileName, text: serializeSchemaFile(record) }
   })
}

/** Which of two files holding one id is the schema: the older one, then the one with the shorter name, since a copy
 *  made in Explorer keeps the dates and gets a longer name. */
function isBefore(first: SchemaFile, second: SchemaFile): boolean {
   if (first.schema.createdAt !== second.schema.createdAt) return first.schema.createdAt < second.schema.createdAt
   if (first.fileName.length !== second.fileName.length) return first.fileName.length < second.fileName.length
   return first.fileName < second.fileName
}

export function createSchemaStore(host: SchemaStoreHost): SchemaStore {
   const filePath = (fileName: string): string => joinRelative(SCHEMAS_DIR, fileName)
   const absoluteFile = (fileName: string): string => host.absolutePath(filePath(fileName))

   let queue: Promise<unknown> = Promise.resolve()
   const exclusive = <Result>(operation: () => Promise<Result>): Promise<Result> => {
      const run = queue.then(operation, operation)
      queue = run.catch(() => undefined)
      return run
   }

   // Where each schema was last found, so an autosave reads one file and not the whole folder.
   const fileNameById = new Map<string, string>()
   // Each schema's text as this store last wrote it, and the dates of the versions it wrote over: a caller holding one
   // of those is behind the app's own writes only, which is no conflict.
   const ownWrites = new Map<string, { text: string; replaced: Set<string> }>()

   // ###########
   // # READING #
   // ###########

   // What was wrong with each file at the last scan: a problem is reported once, not at every list.
   let reportedProblems = new Map<string, string>()
   const reportProblems = (problems: Map<string, string>): void => {
      for (const [fileName, message] of problems) {
         if (reportedProblems.get(fileName) === message) continue
         reportError('schema.list', new Error(message), { binderOpen: true, fileExtension: MINTSCHEMA_EXTENSION }, { kind: 'degraded' })
      }
      reportedProblems = problems
   }

   const scan = async (): Promise<SchemaScan> => {
      const byId = new Map<string, SchemaFile>()
      const fileNames: string[] = []
      const unknownStems = new Set<string>()
      const locked: LockedSchemaFile[] = []
      const problems = new Map<string, string>()
      for (const entry of await host.readDirOrNone(host.absolutePath(SCHEMAS_DIR))) {
         if (!entry.isFile || !entry.name.toLowerCase().endsWith(MINTSCHEMA_EXTENSION)) continue
         const fileName = entry.name
         const path = filePath(fileName)
         fileNames.push(fileName)
         let text: string
         try {
            text = await readTextFile(absoluteFile(fileName))
         } catch (error) {
            const failure = host.readFailure(path, error)
            locked.push({ path, error: failure })
            unknownStems.add(fileName.slice(0, -MINTSCHEMA_EXTENSION.length).toLowerCase())
            problems.set(fileName, failure.message)
            continue
         }
         const parsed = parseSchemaFile(text)
         if (parsed.status !== 'ok') {
            unknownStems.add(fileName.slice(0, -MINTSCHEMA_EXTENSION.length).toLowerCase())
            problems.set(fileName, `Could not read ${path}: ${parsed.reason}`)
            continue
         }
         const file: SchemaFile = { fileName, schema: parsed.schema }
         const other = byId.get(file.schema.id)
         if (other === undefined) {
            byId.set(file.schema.id, file)
            continue
         }
         const [kept, leftOut] = isBefore(other, file) ? [other, file] : [file, other]
         byId.set(file.schema.id, kept)
         problems.set(leftOut.fileName, `${filePath(leftOut.fileName)} is left out: ${filePath(kept.fileName)} holds the same schema`)
      }
      fileNameById.clear()
      for (const [id, file] of byId) fileNameById.set(id, file.fileName)
      reportProblems(problems)
      return { files: [...byId.values()], fileNames, unknownStems, locked }
   }

   /** The text of a known file, or null when it is gone. A file that is there and will not open throws. */
   const readKnownFile = async (fileName: string): Promise<string | null> => {
      try {
         return await readTextFile(absoluteFile(fileName))
      } catch (error) {
         // A failed existence check counts as present, so the read failure is the one thrown.
         if (!(await exists(absoluteFile(fileName)).catch(() => true))) return null
         throw host.readFailure(filePath(fileName), error)
      }
   }

   const find = async (id: string): Promise<FoundSchema> => {
      const knownName = fileNameById.get(id)
      if (knownName !== undefined) {
         const text = await readKnownFile(knownName)
         const parsed = text === null ? null : parseSchemaFile(text)
         if (parsed?.status === 'unreadable') return parsed
         if (parsed?.schema.id === id) return { status: 'found', file: { fileName: knownName, schema: parsed.schema } }
      }
      const scanned = await scan()
      const file = scanned.files.find(candidate => candidate.schema.id === id)
      if (file !== undefined) return { status: 'found', file }
      // It may be the file that would not open: saying it is gone would be a guess.
      if (scanned.locked.length > 0) throw scanned.locked[0].error
      return { status: 'missing' }
   }

   const isNameTaken = (scanned: SchemaScan, name: string, exceptId?: string): boolean =>
      scanned.files.some(file => file.schema.id !== exceptId && isSameSchemaName(file.schema.name, name))
      || (name.trim() !== '' && scanned.unknownStems.has(slugify(name)))

   // ###########
   // # WRITING #
   // ###########

   const write = async (fileName: string, schema: SchemaRecord): Promise<void> => {
      // What could not be read back is never written over a good file.
      const checked = readStoredSchema(storedSchema(schema))
      if (checked.status !== 'ok') throw new Error(`The schema cannot be saved: ${checked.reason}`)
      const directory = host.absolutePath(SCHEMAS_DIR)
      host.mute()
      if (!(await exists(directory))) {
         await mkdir(directory, { recursive: true })
         host.hideSystemFolder(SCHEMAS_DIR)
      }
      const finalFile = absoluteFile(fileName)
      const temporaryFile = `${finalFile}.tmp`
      try {
         await writeTextFile(temporaryFile, serializeSchemaFile(schema))
         await rename(temporaryFile, finalFile)
      } catch (error) {
         await remove(temporaryFile).catch(() => {})
         throw error
      } finally {
         host.mute()
      }
      fileNameById.set(schema.id, fileName)
   }

   /** Hands back the name of the file written. */
   const writeNew = async (scanned: SchemaScan, schema: SchemaRecord): Promise<string> => {
      const fileName = mintschemaFileName(schema.name, new Set(scanned.fileNames))
      await write(fileName, schema)
      scanned.fileNames.push(fileName)
      scanned.files.push({ fileName, schema })
      ownWrites.set(schema.id, { text: serializeSchemaFile(schema), replaced: new Set() })
      return fileName
   }

   const writeOver = async (current: SchemaRecord, fileName: string, next: SchemaRecord): Promise<void> => {
      const own = ownWrites.get(current.id)
      const isOwnLatest = own !== undefined && own.text === serializeSchemaFile(current)
      await write(fileName, next)
      const replaced = isOwnLatest ? own.replaced : new Set<string>()
      ownWrites.set(next.id, { text: serializeSchemaFile(next), replaced: replaced.add(current.updatedAt) })
   }

   /** Whether the file on disk holds something the caller never saw and the app did not write. */
   const isChangedOutside = (basedOn: SchemaRecord, current: SchemaRecord): boolean => {
      const currentText = serializeSchemaFile(current)
      if (serializeSchemaFile(basedOn) === currentText) return false
      const own = ownWrites.get(current.id)
      return own === undefined || own.text !== currentText || !own.replaced.has(basedOn.updatedAt)
   }

   /** Gives the file the name its schema now has. The id inside is the identity, so a failure keeps the old file name. */
   const renameFile = async (id: string, fileName: string, nextFileName: string): Promise<void> => {
      try {
         host.mute()
         await rename(absoluteFile(fileName), absoluteFile(nextFileName))
         host.mute()
         fileNameById.set(id, nextFileName)
      } catch (error) {
         reportError('schema.rename', error, { binderOpen: true, fileExtension: MINTSCHEMA_EXTENSION }, { kind: 'degraded' })
      }
   }

   const update = async (id: string, change: (current: SchemaRecord) => SchemaRecord, options?: SchemaUpdateOptions): Promise<SchemaUpdateResult> => {
      const found = await find(id)
      if (found.status !== 'found') return found
      const { fileName, schema: current } = found.file
      if (options?.basedOn !== undefined && isChangedOutside(options.basedOn, current)) return { status: 'changed', current }
      const changed = change(current)
      if (changed === current) return { status: 'saved', schema: current }
      const next: SchemaRecord = { ...changed, id, createdAt: current.createdAt, updatedAt: new Date().toISOString() }
      let nextFileName = fileName
      if (next.name !== current.name) {
         const scanned = await scan()
         if (!isSameSchemaName(next.name, current.name) && isNameTaken(scanned, next.name, id)) throw new SchemaNameTakenError()
         nextFileName = mintschemaFileName(next.name, new Set(scanned.fileNames.filter(name => name.toLowerCase() !== fileName.toLowerCase())))
      }
      await writeOver(current, fileName, next)
      if (nextFileName !== fileName) await renameFile(id, fileName, nextFileName)
      return { status: 'saved', schema: next }
   }

   const create = async (schema: SchemaRecord): Promise<SchemaRecord> => {
      const scanned = await scan()
      if (scanned.files.some(file => file.schema.id === schema.id)) throw new Error('A schema with this id is already in the Binder')
      if (isNameTaken(scanned, schema.name)) throw new SchemaNameTakenError()
      const created = { ...schema, updatedAt: new Date().toISOString() }
      await writeNew(scanned, created)
      return created
   }

   const duplicate = async (id: string, name: string): Promise<SchemaRecord> => {
      const scanned = await scan()
      const source = scanned.files.find(file => file.schema.id === id)
      if (source === undefined) throw new Error('Cannot duplicate: schema not found')
      const freeName = nextFreeSchemaName(name, candidate => isNameTaken(scanned, candidate))
      const copy = duplicateSchemaRecord(source.schema, freeName, new Date().toISOString(), () => crypto.randomUUID())
      await writeNew(scanned, copy)
      return copy
   }

   const removeFile = async (id: string, fileName: string): Promise<void> => {
      host.mute()
      await remove(absoluteFile(fileName))
      host.mute()
      fileNameById.delete(id)
      ownWrites.delete(id)
   }

   const removeSchema = async (id: string): Promise<void> => {
      const found = await find(id)
      if (found.status === 'missing') return
      if (found.status === 'unreadable') throw new Error(`Cannot delete a schema file that cannot be read: ${found.reason}`)
      await removeFile(id, found.file.fileName)
   }

   /** Puts back a schema a failed merge wrote over, and what was known of its writes. */
   const restore = async ({ fileName, schema }: SchemaFile, own: { text: string; replaced: Set<string> } | undefined): Promise<void> => {
      await write(fileName, schema)
      if (own === undefined) ownWrites.delete(schema.id)
      else ownWrites.set(schema.id, own)
   }

   const merge = async <Result>(incoming: readonly SchemaRecord[], { takes, skips }: SchemaMergeChoices, writeFollowers: (merged: MergedSchemas) => Promise<Result>): Promise<Result> => {
      const scanned = await scan()
      // One that would not open may be a schema the Tin brings: writing it again would make two.
      if (scanned.locked.length > 0) throw scanned.locked[0].error
      const hereFiles = [...scanned.files]
      for (const { schema } of hereFiles) {
         const shown = takes.get(schema.id)
         if (shown !== undefined && (shown !== schema.revision || hasUnsavedDraft(schema))) throw new TinSchemaMovedError()
      }
      const knownIds = new Set(hereFiles.map(file => file.schema.id))
      const takenIds = new Set<string>()
      const here: SchemaRecord[] = []
      let brought = 0
      return orTakenBack(async undoSteps => {
         for (const schema of incoming) {
            if (knownIds.has(schema.id)) continue
            const name = nextFreeSchemaName(schema.name, candidate => isNameTaken(scanned, candidate))
            const fileName = await writeNew(scanned, { ...schema, name, skipped: skips.get(schema.id) ?? {} })
            undoSteps.push(() => removeFile(schema.id, fileName))
            knownIds.add(schema.id)
            brought += 1
         }
         for (const file of hereFiles) {
            const { fileName, schema } = file
            const now = new Date().toISOString()
            const taken = takes.has(schema.id) ? incoming.find(candidate => candidate.id === schema.id && candidate.revision !== null) : undefined
            const base = taken === undefined ? schema : withTinVersion(schema, taken, now)
            const current = Object.entries(skips.get(schema.id) ?? {}).filter(([, revision]) => revision === base.revision)
            if (taken === undefined && current.length === 0) {
               here.push(schema)
               continue
            }
            const next = { ...base, updatedAt: now, skipped: { ...base.skipped, ...Object.fromEntries(current) } }
            const own = ownWrites.get(schema.id)
            const ownBefore = own === undefined ? undefined : { text: own.text, replaced: new Set(own.replaced) }
            await writeOver(schema, fileName, next)
            undoSteps.push(() => restore(file, ownBefore))
            here.push(next)
            if (taken === undefined) continue
            // An editor still holding the version replaced has to be asked, not to write over this one.
            ownWrites.set(schema.id, { text: serializeSchemaFile(next), replaced: new Set() })
            takenIds.add(schema.id)
            brought += 1
         }
         return writeFollowers({ here, takenIds, brought })
      })
   }

   return {
      list: () => exclusive(async () =>
         (await scan()).files.map(file => file.schema).sort((first, second) => (first.updatedAt < second.updatedAt ? 1 : first.updatedAt > second.updatedAt ? -1 : 0))),
      read: id => exclusive(async () => {
         const found = await find(id)
         return found.status === 'found' ? found.file.schema : null
      }),
      create:         schema => exclusive(() => create(schema)),
      update:         (id, change, options) => exclusive(() => update(id, change, options)),
      duplicate:      (id, name) => exclusive(() => duplicate(id, name)),
      remove:         id => exclusive(() => removeSchema(id)),
      listWithLocked: () => exclusive(async () => {
         const scanned = await scan()
         return { schemas: scanned.files.map(file => file.schema), locked: scanned.locked }
      }),
      merge: (incoming, choices, writeFollowers) => exclusive(() => merge(incoming, choices, writeFollowers)),
      exclusive,
   }
}
