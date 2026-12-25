/*
 * Rewrites the Typst content of a document or template that is open nowhere, and puts back what it was. The text from
 * before is kept under `.schemas/previous/`, in a file named after the id and a hash of the text the rewrite gives, so a
 * copy counts only while its document still holds that text. The new text goes to a file beside the old one and is renamed
 * over it: a stop at any step leaves the document whole, as it was or as it becomes, and nothing to repair.
 */

// -- Framework Imports --
import { exists, mkdir, readDir, remove, rename, writeTextFile } from '@tauri-apps/plugin-fs'

// -- Utils Imports --
import { isTypstTemplate } from '../libraryTemplate'
import { MINT_EXTENSION, MINTPLATE_EXTENSION, PREVIOUS_COPIES_DIR, REWRITE_EXTENSION, SCHEMAS_DIR, joinRelative } from './binderPaths'
import { contentHash } from '../typst/model/assetKeys'
import { buildMintFile, parseMint, serializeMint } from './mintFile'
import { parseTemplateFile, serializeTemplateFile } from './templateFile'

// -- Type Imports --
import type { FollowerRead, FollowerRef, RestoreResult, RewriteResult } from '../binderBackend'
import type { TypstDocument } from '../typst/model/types'

// #########
// # TYPES #
// #########

/** What the rewrites need of the Binder they run in. Paths given are Binder-relative. */
export interface DocumentRewriteHost {
   absolutePath:     (relativePath: string) => string
   hideSystemFolder: (relativePath: string) => void
   /** The text of a file, null when it is gone; throws when it is there and cannot be read. */
   readText:         (path: string) => Promise<string | null>
   /** Where the document or template is now, null when it is not in the Binder. */
   pathOf:           (target: FollowerRef) => Promise<string | null>
   /** Called around every write, so the watcher does not take it for an outside change. */
   mute:             () => void
   /** The file at `path` holds new content under a new date. */
   changed:          (target: FollowerRef, path: string) => Promise<void>
}

export interface DocumentRewrites {
   read:       (target: FollowerRef) => Promise<FollowerRead>
   rewrite:    (target: FollowerRef, change: (typst: TypstDocument) => TypstDocument | null, mayWrite: () => boolean) => Promise<RewriteResult>
   restore:    (target: FollowerRef, updatedAt: string, mayWrite: () => boolean) => Promise<RestoreResult>
   /** What has a copy kept, valid or not. */
   listKept:   () => Promise<FollowerRef[]>
   dropCopies: (target: FollowerRef) => Promise<void>
}

/** A document or template file, read, with the ways to write it again. */
interface FollowerFile {
   id:          string | null
   title:       string
   updatedAt:   string
   typst:       TypstDocument
   withContent: (typst: TypstDocument) => { text: string; updatedAt: string }
   withTitle:   (title: string) => string
}

interface KeptCopy extends FollowerRef {
   fileName:   string
   /** The hash of the text its rewrite wrote. */
   writtenKey: string
}

// ###########
// # FORMATS #
// ###########

const COPY_EXTENSION: Record<FollowerRef['kind'], string> = { document: MINT_EXTENSION, template: MINTPLATE_EXTENSION }

/** A date later than `before`, also when the clock went back. */
function laterThan(before: number): number {
   return Number.isFinite(before) ? Math.max(Date.now(), before + 1) : Date.now()
}

function readDocumentFile(text: string): FollowerFile | null {
   const parsed = parseMint(text)
   if (parsed === null || parsed.loaded.kind !== 'typst') return null
   const { loaded } = parsed
   const written = (typst: TypstDocument, title: string, updatedAt: string): string => serializeMint(buildMintFile({
      ...loaded,
      typst,
      meta:         { ...loaded.meta, title },
      id:           parsed.id ?? '',
      createdAt:    parsed.createdAt ?? updatedAt,
      updatedAt,
      lastOpenedAt: parsed.lastOpenedAt ?? undefined,
   }))
   const updatedAt = parsed.updatedAt ?? ''
   return {
      id: parsed.id, title: loaded.meta.title, updatedAt, typst: loaded.typst,
      withContent: typst => {
         const next = new Date(laterThan(Date.parse(updatedAt))).toISOString()
         return { text: written(typst, loaded.meta.title, next), updatedAt: next }
      },
      withTitle: title => written(loaded.typst, title, updatedAt),
   }
}

function readTemplate(text: string): FollowerFile | null {
   const template = parseTemplateFile(text)
   if (template === null || !isTypstTemplate(template)) return null
   return {
      id: template.id, title: template.name, updatedAt: String(template.updatedAt), typst: template.typst,
      withContent: typst => {
         const next = laterThan(template.updatedAt)
         return { text: serializeTemplateFile({ ...template, typst, updatedAt: next }), updatedAt: String(next) }
      },
      withTitle: title => serializeTemplateFile({ ...template, name: title }),
   }
}

function readFollowerFile(kind: FollowerRef['kind'], text: string): FollowerFile | null {
   return kind === 'document' ? readDocumentFile(text) : readTemplate(text)
}

/** What a file says, without what the app writes in a document that was not edited: a move or a rename in the Binder
 *  gives it the title of its file name, with the opening and creation dates of its row. */
function editedPart(kind: FollowerRef['kind'], text: string): string {
   if (kind === 'template') return text
   const { meta, lastOpenedAt: _opened, createdAt: _created, ...rest } = JSON.parse(text) as Record<string, unknown>
   return JSON.stringify({ ...rest, meta: { ...(meta as object), title: '' } })
}

/** A hash of the edited part of a text that reads as a document or template. */
async function writtenKeyOf(kind: FollowerRef['kind'], text: string): Promise<string> {
   return contentHash(new TextEncoder().encode(editedPart(kind, text)))
}

function copyNameOf({ kind, id }: FollowerRef, writtenKey: string): string {
   return `${encodeURIComponent(id)}.${writtenKey}${COPY_EXTENSION[kind]}`
}

function readCopyName(fileName: string): KeptCopy | null {
   const kind = fileName.endsWith(MINT_EXTENSION) ? 'document' : fileName.endsWith(MINTPLATE_EXTENSION) ? 'template' : null
   if (kind === null) return null
   const stem = fileName.slice(0, -COPY_EXTENSION[kind].length)
   const dot = stem.lastIndexOf('.')
   if (dot < 1) return null
   try {
      return { kind, id: decodeURIComponent(stem.slice(0, dot)), writtenKey: stem.slice(dot + 1), fileName }
   } catch {
      // A name no rewrite gave.
      return null
   }
}

// ############
// # REWRITES #
// ############

export function createDocumentRewrites(host: DocumentRewriteHost): DocumentRewrites {
   const copyPath = (fileName: string): string => joinRelative(PREVIOUS_COPIES_DIR, fileName)

   const removeQuietly = async (path: string): Promise<void> => {
      host.mute()
      await remove(host.absolutePath(path)).catch(() => {})
   }

   const keptCopies = async (): Promise<KeptCopy[]> => {
      const directory = host.absolutePath(PREVIOUS_COPIES_DIR)
      if (!(await exists(directory))) return []
      return (await readDir(directory)).flatMap(entry => (entry.isFile ? readCopyName(entry.name) ?? [] : []))
   }

   const copiesOf = async (target: FollowerRef): Promise<KeptCopy[]> =>
      (await keptCopies()).filter(copy => copy.kind === target.kind && copy.id === target.id)

   const keepCopy = async (path: string, text: string): Promise<void> => {
      const directory = host.absolutePath(PREVIOUS_COPIES_DIR)
      host.mute()
      if (!(await exists(directory))) {
         const isFirst = !(await exists(host.absolutePath(SCHEMAS_DIR)))
         await mkdir(directory, { recursive: true })
         if (isFirst) host.hideSystemFolder(SCHEMAS_DIR)
      }
      await writeTextFile(host.absolutePath(path), text)
   }

   /** Puts `next` in place of `before`, which the file must still hold. A failure throws; whether the file changed is
    *  then read from it, since a disk can report one after the rename went through. */
   const swap = async (path: string, before: string, next: string, mayWrite: () => boolean): Promise<'written' | 'changed' | 'open'> => {
      const temporaryPath = `${path}${REWRITE_EXTENSION}`
      try {
         host.mute()
         await writeTextFile(host.absolutePath(temporaryPath), next)
         const outcome = (await host.readText(path)) !== before ? 'changed' : mayWrite() ? 'written' : 'open'
         if (outcome !== 'written') {
            await removeQuietly(temporaryPath)
            return outcome
         }
         await rename(host.absolutePath(temporaryPath), host.absolutePath(path))
         host.mute()
         return 'written'
      } catch (error) {
         const isWritten = await host.readText(path).then(text => text === next, () => false)
         if (isWritten) return 'written'
         await removeQuietly(temporaryPath)
         throw error
      }
   }

   /** Where the file is and what it holds, or why it cannot be rewritten. */
   const open = async (target: FollowerRef): Promise<{ path: string; text: string; file: FollowerFile } | { status: 'gone' | 'unreadable' }> => {
      const path = await host.pathOf(target)
      const text = path === null ? null : await host.readText(path)
      if (path === null || text === null) return { status: 'gone' }
      const file = readFollowerFile(target.kind, text)
      if (file === null) return { status: 'unreadable' }
      return file.id === target.id ? { path, text, file } : { status: 'gone' }
   }

   const read = async (target: FollowerRef): Promise<FollowerRead> => {
      const opened = await open(target)
      if ('status' in opened) return opened
      const { title, updatedAt, typst } = opened.file
      const kept = await copiesOf(target)
      const key = kept.length === 0 ? null : await writtenKeyOf(target.kind, opened.text)
      const hasCopy = kept.some(copy => copy.writtenKey === key)
      return { status: 'ok', title, updatedAt, typst, hasCopy }
   }

   const rewrite: DocumentRewrites['rewrite'] = async (target, change, mayWrite) => {
      const opened = await open(target)
      if ('status' in opened) return opened
      const { path, text, file } = opened
      const typst = change(file.typst)
      if (typst === null) return { status: 'refused' }
      const next = file.withContent(typst)
      // What could not be read back is never written over a good file.
      if (readFollowerFile(target.kind, next.text) === null) throw new Error(`${path} cannot be rewritten: its new content does not read back`)

      const earlier = await copiesOf(target)
      const copy = copyPath(copyNameOf(target, await writtenKeyOf(target.kind, next.text)))
      let outcome: 'written' | 'changed' | 'open'
      try {
         await keepCopy(copy, text)
         outcome = await swap(path, text, next.text, mayWrite)
      } catch (error) {
         // Kept when the document does not read as it was: the copy may be all there is.
         if (await host.readText(path).then(now => now === text, () => false)) await removeQuietly(copy)
         throw error
      }
      if (outcome !== 'written') {
         await removeQuietly(copy)
         return { status: outcome }
      }
      for (const { fileName } of earlier) await removeQuietly(copyPath(fileName))
      await host.changed(target, path)
      return { status: 'written', updatedAt: next.updatedAt }
   }

   const restore: DocumentRewrites['restore'] = async (target, updatedAt, mayWrite) => {
      const opened = await open(target)
      if ('status' in opened) return opened
      const { path, text, file } = opened
      if (file.updatedAt !== updatedAt) return { status: 'changed' }
      const kept = await copiesOf(target)
      const fileName = copyNameOf(target, await writtenKeyOf(target.kind, text))
      if (kept.length > 0 && !kept.some(copy => copy.fileName === fileName)) return { status: 'changed' }
      const copy = copyPath(fileName)
      const copyText = await host.readText(copy)
      const previous = copyText === null ? null : readFollowerFile(target.kind, copyText)
      if (copyText === null || previous?.id !== target.id) return { status: 'no-copy' }
      // A move may have given it another title, which its file name follows.
      const outcome = await swap(path, text, previous.title === file.title ? copyText : previous.withTitle(file.title), mayWrite)
      if (outcome !== 'written') return { status: outcome }
      await removeQuietly(copy)
      await host.changed(target, path)
      return { status: 'written', updatedAt: previous.updatedAt }
   }

   return {
      read, rewrite, restore,
      listKept: async () => (await keptCopies()).map(({ kind, id }) => ({ kind, id })),
      dropCopies: async target => {
         for (const { fileName } of await copiesOf(target).catch(() => [])) await removeQuietly(copyPath(fileName))
      },
   }
}
