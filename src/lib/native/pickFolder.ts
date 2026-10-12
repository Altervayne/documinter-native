/*
 * The OS folder picker, for the Binder forms. A cancelled pick reads as null.
 */

// -- Tauri Imports --
import { open } from '@tauri-apps/plugin-dialog'

export async function pickFolder(): Promise<string | null> {
   const picked = await open({ directory: true })
   return typeof picked === 'string' ? picked : null
}

/** The path of a new Binder folder inside `parentDir`, spelled with the parent's own separator. */
export function newBinderPath(parentDir: string, folderName: string): string {
   const separator = parentDir.includes('\\') ? '\\' : '/'
   return `${parentDir.replace(/[/\\]+$/, '')}${separator}${folderName}`
}
