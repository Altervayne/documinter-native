/*
 * The recent documents of the start surface: the Binder's documents by the last time each was opened or saved,
 * newest first, each with the folder it sits in.
 */

// -- Utils Imports --
import { ROOT_FOLDER_ID } from './binderConstants'

// -- Type Imports --
import type { BinderDocumentRecord, BinderFolderRecord, DocumentKind } from '../types'

export const RECENT_DOCUMENT_COUNT = 6

export interface RecentDocument {
   id:    string
   title: string
   kind:  DocumentKind
   /** A Typst document filled from data, as the record last stored it; unknown reads as not Press. */
   press: boolean
   /** The folders from the root down, joined with " / "; empty at the root. */
   folderPath: string
   /** ISO 8601: the later of the last open and the last save. */
   touchedAt: string
}

function latest(record: BinderDocumentRecord): string {
   const opened = record.lastOpenedAt
   return opened !== undefined && opened > record.updatedAt ? opened : record.updatedAt
}

/** The folder names from the root down to `folderId`. A cycle or a missing parent ends the walk. */
function folderPathOf(folderId: string, folders: ReadonlyMap<string, BinderFolderRecord>): string {
   const names: string[] = []
   const seen = new Set<string>()
   let current = folders.get(folderId)
   while (current !== undefined && !seen.has(current.id)) {
      seen.add(current.id)
      names.unshift(current.name)
      current = current.parentId === ROOT_FOLDER_ID ? undefined : folders.get(current.parentId)
   }
   return names.join(' / ')
}

export function recentDocuments(records: readonly BinderDocumentRecord[], folders: readonly BinderFolderRecord[], count = RECENT_DOCUMENT_COUNT): RecentDocument[] {
   const folderById = new Map(folders.map(folder => [folder.id, folder]))
   return records
      .map(record => ({ record, touchedAt: latest(record) }))
      .sort((left, right) => right.touchedAt.localeCompare(left.touchedAt))
      .slice(0, count)
      .map(({ record, touchedAt }) => ({
         id:         record.id,
         title:      record.meta.title,
         kind:       record.kind,
         press:      record.press === true,
         folderPath: record.folderId === ROOT_FOLDER_ID ? '' : folderPathOf(record.folderId, folderById),
         touchedAt,
      }))
}
