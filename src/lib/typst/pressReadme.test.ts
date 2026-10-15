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
      expect(readme).not.toContain('## Images')
      expect(readme).not.toContain('## Colors')
   })

   it('says how Image paths are read and that a missing file stops the compile, and the forms a color takes', () => {
      const readme = pressReadme({
         fields:  [
            { key: 'fair', type: 'object', fields: [{ key: 'accent', type: 'color' }] },
            { key: 'exhibitors', type: 'array', itemType: 'object', fields: [{ key: 'logo', type: 'image' }, { key: 'brand', type: 'color' }] },
            { key: 'photos', type: 'array', itemType: 'image' },
         ],
         samples: [],
         images:  [{ path: 'samples/moulin-vallis.png', asset: 'a1abfd410973b0111c215baa879b9edc' }],
      }, 'Exhibitor guide', 'exhibitor-guide.typ', 'fonts', 'data.schema.json')
      expect(readme.slice(readme.indexOf('## Images'))).toBe([
         '## Images',
         '',
         'Image fields (exhibitors[].logo, photos[]) hold the path of an image file, relative to this folder (the folder of exhibitor-guide.typ), never to the JSON file you pass:',
         '',
         '    "logo": "samples/moulin-vallis.png"',
         '',
         'PNG, JPEG, GIF, WebP and SVG. An empty value, null, or a path that leaves this folder prints the template\'s fallback image (or nothing).',
         '',
         'samples/ holds the images the samples name.',
         '',
         'A path that does not name a readable image stops the compile: a file that does not exist ("file not found"), a directory, a file that is not an image, or an empty or corrupt image. Typst cannot test whether a file exists, so before compiling, check that every path in your data names a readable image in this folder.',
         '',
         'Names are case-sensitive: samples/Poster.png compiles on Windows and fails on a case-sensitive file system such as Linux.',
         '',
         'Keep the assets/ folder next to exhibitor-guide.typ: the fallback images in it are read on every compile, even when every row has an image of its own.',
         '',
         '## Colors',
         '',
         'Color fields (fair.accent, exhibitors[].brand) hold a hex color: #2f6b4f, 2f6b4f, #abc, or with opacity #2f6b4f1f. Anything else prints the template\'s own color.',
         '',
      ].join('\n'))
   })
})
