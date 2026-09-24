/*
 * The session's Typst asset table, bound to the native compiler: one table shared by the preview and the PDF
 * export, since both compile through the same compiler world and its asset store. The bytes go over as the
 * raw IPC body with the path in a header, never as a JSON number array.
 */

// -- Library Imports --
import { invoke } from '@tauri-apps/api/core'

// -- Asset Imports --
import { createTypstAssetTable, type AssetPathResolver } from './assetTable'

export const nativeAssetTable = createTypstAssetTable(
   async (path, bytes) => {
      await invoke('register_typst_assets', bytes, { headers: { 'Asset-Path': path } })
   },
   async keepPaths => {
      await invoke('retain_typst_assets', { paths: keepPaths })
   },
)

/** Sends every image again after the compiler reported one missing (a restarted compiler lost its store),
 *  and returns the fresh resolver. The paths are content hashes, so a source emitted before stays valid. */
export function reregisterNativeAssets(dataUrls: readonly string[]): Promise<AssetPathResolver> {
   nativeAssetTable.forgetRegistrations()
   return nativeAssetTable.prepare(dataUrls)
}
