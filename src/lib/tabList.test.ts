import { describe, expect, it } from 'vitest'
import { closeTabIn, launchTabSet } from './tabList'

const tab = (tabKey: string) => ({ tabKey })
const keys = (tabs: readonly { tabKey: string }[]) => tabs.map(entry => entry.tabKey)

describe('closeTabIn', () => {
   const tabs = [tab('a'), tab('b'), tab('c')]

   it('hands a closed active tab over to its right neighbour, else its left', () => {
      expect(closeTabIn(tabs, 'b', 'b')).toEqual({ tabs: [tab('a'), tab('c')], activeTabKey: 'c' })
      expect(closeTabIn(tabs, 'c', 'c')).toEqual({ tabs: [tab('a'), tab('b')], activeTabKey: 'b' })
   })

   it('keeps the active tab when another one closes', () => {
      expect(closeTabIn(tabs, 'a', 'c')?.activeTabKey).toBe('a')
   })

   it('leaves no tab and no active tab when the last one closes', () => {
      expect(closeTabIn([tab('a')], 'a', 'a')).toEqual({ tabs: [], activeTabKey: null })
   })

   it('is null for a tab not in the list', () => {
      expect(closeTabIn(tabs, 'a', 'missing')).toBeNull()
      expect(closeTabIn([], null, 'a')).toBeNull()
   })
})

describe('launchTabSet', () => {
   const restored = [tab('restored-1'), tab('restored-2')]
   const reopened = [tab('recovered')]
   const newDocument = () => tab('new')

   it('restore opens the stored tabs, then the recovery tabs', () => {
      expect(keys(launchTabSet({ setting: 'restore', restored, reopened, launchOpenPending: false, newDocument }))).toEqual(['restored-1', 'restored-2', 'recovered'])
   })

   it('restore with nothing stored opens nothing', () => {
      expect(launchTabSet({ setting: 'restore', restored: [], reopened: [], launchOpenPending: false, newDocument })).toEqual([])
   })

   it('none opens no stored tab, but a recovery tab still opens', () => {
      expect(keys(launchTabSet({ setting: 'none', restored, reopened: [], launchOpenPending: false, newDocument }))).toEqual([])
      expect(keys(launchTabSet({ setting: 'none', restored, reopened, launchOpenPending: false, newDocument }))).toEqual(['recovered'])
   })

   it('new opens one new document in place of the stored tabs', () => {
      expect(keys(launchTabSet({ setting: 'new', restored, reopened: [], launchOpenPending: false, newDocument }))).toEqual(['new'])
   })

   it('new adds nothing when a recovery tab or a launched document opens', () => {
      expect(keys(launchTabSet({ setting: 'new', restored, reopened, launchOpenPending: false, newDocument }))).toEqual(['recovered'])
      expect(launchTabSet({ setting: 'new', restored, reopened: [], launchOpenPending: true, newDocument })).toEqual([])
   })
})
