import { describe, it, expect } from 'vitest'
import { fillShown } from './shownText'

describe('fillShown', () => {
   it('fills each placeholder and keeps a dollar sign in a title as typed', () => {
      expect(fillShown('Couldn\'t save "{title}". {count} left.', { title: 'Price $& co', count: 2 }))
         .toBe('Couldn\'t save "Price $& co". 2 left.')
   })

   it('leaves a placeholder it has no value for', () => {
      expect(fillShown('Couldn\'t open "{name}".', {})).toBe('Couldn\'t open "{name}".')
   })
})
