/*
 * The recovery copies on disk, through the native side: one file per copy in the app's data folder, read back
 * with its name.
 */

// -- Library Imports --
import { invoke } from '@tauri-apps/api/core'
import { sep } from '@tauri-apps/api/path'

// -- Utils Imports --
import { parseStoredCopies } from './recoveryCopy'

// -- Type Imports --
import type { RecoveryCopyStore, StoredRecoveryCopy } from './recoveryCopy'

export function writeNativeRecoveryCopy(name: string, contents: string): Promise<void> {
   return invoke<void>('write_recovery_copy', { name, contents })
}

/** Every recovery copy kept, newest written first; a file that is not a copy is skipped. */
export async function readNativeRecoveryCopies(): Promise<StoredRecoveryCopy[]> {
   return parseStoredCopies(await invoke<{ name: string; contents: string }[]>('read_recovery_copies'))
}

export function deleteNativeRecoveryCopy(name: string): Promise<void> {
   return invoke<void>('delete_recovery_copy', { name })
}

export const nativeRecoveryStore: RecoveryCopyStore = {
   read:   readNativeRecoveryCopies,
   write:  writeNativeRecoveryCopy,
   remove: deleteNativeRecoveryCopy,
}

/** Whether Binder paths compare without letter case on this system (Windows). */
export function binderPathsIgnoreCase(): boolean {
   return sep() === '\\'
}
