/*
 * The files of the Folder export's fonts folder: the fonts the compiler bundles and their licence texts, read
 * from the native side, which holds them. They never change within a session, so they are read once. Off the
 * desktop there are none, and the Folder then goes without, its opening comment naming the fonts as the single
 * file's does.
 */

// -- Library Imports --
import { invoke } from '@tauri-apps/api/core'

// -- Utils Imports --
import { isTauri } from '../platform'
import { FONT_FOLDER, type TypstFolderAsset } from './exportFolder'

let fontFilesRead: Promise<TypstFolderAsset[]> | null = null

async function readFontFiles(): Promise<TypstFolderAsset[]> {
   const names = await invoke<string[]>('typst_export_font_names')
   return Promise.all(names.map(async name => ({
      path:  `${FONT_FOLDER}/${name}`,
      bytes: new Uint8Array(await invoke<ArrayBuffer>('typst_export_font_file', { name })),
   })))
}

/** The files of the fonts folder, paths under it; none off the desktop. A failed read is tried again next time. */
export function loadExportFontFiles(): Promise<TypstFolderAsset[]> {
   if (!isTauri()) return Promise.resolve([])
   fontFilesRead ??= readFontFiles().catch((error: unknown) => {
      fontFilesRead = null
      throw error
   })
   return fontFilesRead
}
