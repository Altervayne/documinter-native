/*
 * The releases published on GitHub, read when pre-releases are wanted: the updater's own endpoint leads to the latest
 * full release only.
 */

// -- Utils Imports --
import { compareVersions, isReleaseVersion } from './releaseVersion'

// #############
// # CONSTANTS #
// #############

const RELEASES_URL = 'https://api.github.com/repos/Altervayne/documinter-native/releases?per_page=20'
const RELEASES_TIMEOUT_MS = 15_000
/** What the updater reads of a release; one without it cannot be installed from the app. */
const MANIFEST_NAME = 'latest.json'

// ##############
// # PUBLIC API #
// ##############

/** The tag of the newest release the app can install, pre-releases included; null when `releases` holds none. */
export function newestInstallableTag(releases: unknown): string | null {
   if (!Array.isArray(releases)) return null
   const tags = releases.flatMap((release: { tag_name?: unknown; draft?: unknown; assets?: unknown } | null): string[] => {
      if (typeof release?.tag_name !== 'string' || release.draft === true || !isReleaseVersion(release.tag_name)) return []
      const hasManifest = Array.isArray(release.assets) && release.assets.some((asset: { name?: unknown } | null) => asset?.name === MANIFEST_NAME)
      return hasManifest ? [release.tag_name] : []
   })
   return tags.sort(compareVersions).at(-1) ?? null
}

/** Asks GitHub for the tag of the newest release the app can install. */
export async function fetchNewestInstallableTag(): Promise<string | null> {
   const response = await fetch(RELEASES_URL, { headers: { Accept: 'application/vnd.github+json' }, signal: AbortSignal.timeout(RELEASES_TIMEOUT_MS) })
   if (!response.ok) throw new Error(`GitHub answered ${response.status}.`)
   return newestInstallableTag(await response.json())
}

/** The page of a version, with its notes. */
export function releasePageUrl(version: string): string {
   return `https://github.com/Altervayne/documinter-native/releases/tag/v${version}`
}
