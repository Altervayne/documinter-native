import { describe, expect, it } from 'vitest'

import { compareVersions, isPreRelease, isReleaseVersion } from './releaseVersion'

describe('release versions', () => {
   it('are ordered with a finished version after its own pre-releases', () => {
      const ordered = ['2.0.4', '3.0.0-beta.2', '3.0.0-rc.1', '3.0.0-rc.2', '3.0.0-rc.10', '3.0.0-rc.10.1', '3.0.0', '3.0.1-rc.1', '3.0.1', '3.10.0']
      expect([...ordered].reverse().sort(compareVersions)).toEqual(ordered)
      expect(compareVersions('v3.0.0', '3.0.0')).toBe(0)
      expect(compareVersions('nightly', '1.0.0')).toBeLessThan(0)
   })

   it('tell a pre-release from a finished version', () => {
      expect(isPreRelease('3.0.0-rc.2')).toBe(true)
      expect(isPreRelease('3.0.0')).toBe(false)
      expect(isPreRelease('unknown')).toBe(false)
      expect(isReleaseVersion('v3.0.0-rc.2')).toBe(true)
      expect(isReleaseVersion('unknown')).toBe(false)
   })
})
