import { afterEach, describe, expect, it, vi } from 'vitest'

import { fetchNewestInstallableTag, newestInstallableTag } from './publishedReleases'

const release = (tag: string, fields: object = {}) => ({ tag_name: tag, draft: false, assets: [{ name: 'setup.exe' }, { name: 'latest.json' }], ...fields })

afterEach(() => vi.unstubAllGlobals())

describe('the newest release the app can install', () => {
   it('is the highest version, whatever the order they were published in', () => {
      expect(newestInstallableTag([release('v2.0.5'), release('v3.0.0-rc.2'), release('v3.0.0-rc.1')])).toBe('v3.0.0-rc.2')
      expect(newestInstallableTag([release('v3.0.0-rc.9'), release('v3.0.0')])).toBe('v3.0.0')
   })

   it('leaves out drafts, releases without a manifest and tags that are no version', () => {
      expect(newestInstallableTag([release('v4.0.0', { draft: true }), release('v3.1.0', { assets: [] }), release('nightly'), null, release('v3.0.0-rc.2')])).toBe('v3.0.0-rc.2')
      expect(newestInstallableTag([])).toBeNull()
      expect(newestInstallableTag({ message: 'rate limit' })).toBeNull()
   })

   it('rejects when GitHub refuses, so it is never read as up to date', async () => {
      vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 403 })))
      await expect(fetchNewestInstallableTag()).rejects.toThrow('GitHub answered 403.')
   })
})
