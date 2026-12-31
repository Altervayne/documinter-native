import { describe, expect, it } from 'vitest'

import { checkForUpdate, relaunchApp } from './updaterPlugin'

describe('the updater plugin wrapper outside the desktop shell', () => {
   it('rejects a check, so a missing shell is never read as up to date', async () => {
      await expect(checkForUpdate(false)).rejects.toThrow('Updates need the desktop app.')
      await expect(checkForUpdate(true)).rejects.toThrow('Updates need the desktop app.')
   })

   it('relaunches nothing', async () => {
      await expect(relaunchApp()).resolves.toBeUndefined()
   })
})
