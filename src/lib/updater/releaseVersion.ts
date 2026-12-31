/*
 * Release versions as the update screens read them: `3.0.0`, or `3.0.0-rc.2` for a pre-release. Ordered as semantic
 * versioning orders them, so a finished version comes after its own pre-releases.
 */

interface ReleaseVersion {
   numbers:    readonly number[]
   preRelease: readonly string[]
}

const PATTERN = /^v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+.*)?$/

function parseVersion(text: string): ReleaseVersion | null {
   const match = PATTERN.exec(text)
   if (match === null) return null
   return { numbers: match.slice(1, 4).map(Number), preRelease: match[4] === undefined ? [] : match[4].split('.') }
}

function comparePart(first: string, second: string): number {
   const isFirstNumber = /^\d+$/.test(first)
   const isSecondNumber = /^\d+$/.test(second)
   if (isFirstNumber && isSecondNumber) return Number(first) - Number(second)
   if (isFirstNumber !== isSecondNumber) return isFirstNumber ? -1 : 1
   return first < second ? -1 : first > second ? 1 : 0
}

/** Whether `text` is a version at all, with or without a leading `v`. */
export function isReleaseVersion(text: string): boolean {
   return parseVersion(text) !== null
}

export function isPreRelease(text: string): boolean {
   return (parseVersion(text)?.preRelease.length ?? 0) > 0
}

/** Below zero when `first` is the older. Something that is no version is older than any. */
export function compareVersions(first: string, second: string): number {
   const left = parseVersion(first)
   const right = parseVersion(second)
   if (left === null || right === null) return Number(left !== null) - Number(right !== null)
   for (let index = 0; index < 3; index++) {
      if (left.numbers[index] !== right.numbers[index]) return left.numbers[index] - right.numbers[index]
   }
   if (left.preRelease.length === 0 || right.preRelease.length === 0) return right.preRelease.length - left.preRelease.length
   for (let index = 0; index < Math.min(left.preRelease.length, right.preRelease.length); index++) {
      const order = comparePart(left.preRelease[index], right.preRelease[index])
      if (order !== 0) return order
   }
   return left.preRelease.length - right.preRelease.length
}
