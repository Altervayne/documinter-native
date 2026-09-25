import { describe, it, expect } from 'vitest'
import { pressReadme } from './pressReadme'

describe('pressReadme', () => {
   it('names the item type of an array of plain values, and its items\' format', () => {
      const readme = pressReadme({
         fields:  [
            { key: 'rates', type: 'array', itemType: 'number', format: 'percent' },
            { key: 'lines', type: 'array', itemType: 'object', fields: [{ key: 'label', type: 'string' }] },
         ],
         samples: [],
      }, 'Rates', 'rates.typ', null, 'data.schema.json')
      expect(readme).toContain('| `rates` | array of number | percent | yes |  |')
      expect(readme).toContain('| `lines` | array |  | yes |  |')
      expect(readme).toContain('| `lines[].label` | string | text | yes |  |')
   })
})
