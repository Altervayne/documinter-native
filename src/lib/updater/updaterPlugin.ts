/*
 * The updater and relaunch calls, guarded for the no-shell case. The plugins load lazily, so their code stays
 * out of the first chunk and the test runner never touches them. Outside the desktop shell a check rejects
 * rather than resolving null, because null is the one answer that means up to date.
 */

// -- Utils Imports --
import { isTauri } from '../platform'
import { fetchNewestInstallableTag } from './publishedReleases'

// -- Type Imports --
import type { DownloadEvent, Update } from '@tauri-apps/plugin-updater'

/** What the plugin builds an `Update` from; it does not export the type. */
type UpdateMetadata = ConstructorParameters<typeof Update>[0]

/** Asks for a newer build, among the pre-releases too when they are wanted: the Update, or null when this build is
 *  current. */
export async function checkForUpdate(withPreReleases: boolean): Promise<Update | null> {
   if (!isTauri()) throw new Error('Updates need the desktop app.')
   const { check, Update } = await import('@tauri-apps/plugin-updater')
   if (!withPreReleases) return check()
   const tag = await fetchNewestInstallableTag()
   if (tag === null) return check()
   const { invoke } = await import('@tauri-apps/api/core')
   const found = await invoke<UpdateMetadata | null>('check_release_update', { tag })
   return found === null ? null : new Update(found)
}

/** Downloads `update`, streaming each download event to `onEvent`. It stays on its handle until it is installed. */
export async function downloadUpdate(update: Update, onEvent: (event: DownloadEvent) => void): Promise<void> {
   await update.download(onEvent)
}

/** Installs the downloaded `update`. On Windows the installer takes over and the app exits before this resolves. */
export async function installUpdate(update: Update): Promise<void> {
   await update.install()
}

/** Releases an update the user did not install. Best-effort. */
export function releaseUpdate(update: Update): void {
   void update.close().catch(() => {})
}

/** Restarts the app onto the installed build. A no-op outside the shell. */
export async function relaunchApp(): Promise<void> {
   if (!isTauri()) return
   try {
      const { relaunch } = await import('@tauri-apps/plugin-process')
      await relaunch()
   } catch {
      // The installer already restarts the app on Windows; a refused relaunch leaves it to that.
   }
}
