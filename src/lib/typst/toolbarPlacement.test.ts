import { describe, expect, it } from 'vitest'

import { toolbarSide, toolbarTop } from './toolbarPlacement'

describe('the selection toolbar side', () => {
   it('stays above while its whole height fits under the visible top, and goes below once it does not', () => {
      // A box at 150 px, a 38 px toolbar 6 px over it and 26 px more over a rotation handle: its top at 80 px.
      expect(toolbarSide(150, 80, 38, 26)).toBe('above')
      expect(toolbarSide(150, 81, 38, 26)).toBe('below')
   })

   it('hangs above from the box less the gap and the clearance, or sits under it past the gap and the clearance', () => {
      const box = { top: 40, height: 20 }
      expect(toolbarTop(box, 'above', { above: 26, below: 6 })).toBe(8)
      expect(toolbarTop(box, 'below', { above: 26, below: 6 })).toBe(72)
   })
})
