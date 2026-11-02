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
      expect(readme).not.toContain('## Feeding images')
      expect(readme).not.toContain('## Colors')
   })

   it('says how to feed Image fields (paths, files on disk, images in memory, data URIs, what goes wrong), and the forms a color takes', () => {
      const readme = pressReadme({
         fields:  [
            { key: 'fair', type: 'object', fields: [{ key: 'accent', type: 'color' }] },
            { key: 'exhibitors', type: 'array', itemType: 'object', fields: [{ key: 'logo', type: 'image' }, { key: 'brand', type: 'color' }] },
            { key: 'photos', type: 'array', itemType: 'image' },
         ],
         samples: [],
         images:  [{ path: 'samples/moulin-vallis.png', asset: 'a1abfd410973b0111c215baa879b9edc' }],
      }, 'Exhibitor guide', 'exhibitor-guide.typ', 'fonts', 'data.schema.json')
      expect(readme.slice(readme.indexOf('## Feeding images'))).toBe([
         '## Feeding images',
         '',
         'Image fields (exhibitors[].logo, photos[]) each hold one string: the path of an image file, or the image itself as a data URI. An empty value or null prints the template\'s fallback image (or nothing).',
         '',
         '### Paths',
         '',
         'A path is relative to this folder (the folder of exhibitor-guide.typ), never to the JSON file you pass:',
         '',
         '    "logo": "samples/moulin-vallis.png"',
         '',
         'Separate folders with /. A path may not start with / or a drive (C:), step out with .., hold a backslash or any of < > : " | ? *, or use a name Windows reserves (con, nul, com1 and the like). Names are case-sensitive: samples/Poster.png compiles on Windows and fails on a case-sensitive file system such as Linux. PNG, JPEG, GIF, WebP and SVG.',
         '',
         'samples/ holds the images the samples name.',
         '',
         '### Files on disk',
         '',
         'Keep the images under this folder, or copy them in before compiling: no path may leave the folder of exhibitor-guide.typ.',
         '',
         '### Images in memory',
         '',
         'A path names a file of the compile, which need not be on a disk: a host holding the bytes in memory serves them under the path the data names. The sketches below show where; they have not been run against this folder.',
         '',
         'Rust, with the typst crates: answer the path in the file() of your World.',
         '',
         '    fn file(&self, id: FileId) -> FileResult<Bytes> {',
         '        // "samples/moulin-vallis.png", as the data writes it',
         '        if let Some(bytes) = self.images.get(id.vpath().get_without_slash()) {',
         '            return Ok(bytes.clone());',
         '        }',
         '        self.read_from_disk(id)',
         '    }',
         '',
         'typst.ts: map the bytes (a Uint8Array) to the path, with a leading slash, before compiling.',
         '',
         '    await $typst.mapShadow(\'/samples/moulin-vallis.png\', bytes);',
         '',
         'A server running the typst command line: copy this folder for each job, write the job\'s images and data into the copy, and compile there.',
         '',
         '    cp -r path/to/this/folder /tmp/job-42',
         '    cp photo.png /tmp/job-42/samples/moulin-vallis.png',
         '    cp job.json /tmp/job-42/',
         '    cd /tmp/job-42 && typst compile --font-path fonts --input data=job.json exhibitor-guide.typ',
         '',
         '### Data URIs',
         '',
         'A value may carry the image itself instead of a path:',
         '',
         '    "logo": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAA..."',
         '',
         'The form is exact: data:image/, then png, jpeg, gif, webp or svg+xml in lower case, then ;base64, then standard base64 (A-Z, a-z, 0-9, + and /, = as padding) with no space or line break. Base64 without the data:image/ prefix is read as a path. The type must match the bytes: a PNG sent as image/jpeg prints nothing. Base64 makes the JSON a third larger than the image file.',
         '',
         '### When it goes wrong',
         '',
         '- The fallback image (or nothing) prints for an empty value, null, a value that is not a string, a path that breaks the rules above, a data URI of another type (image/jpg, image/bmp), or a data: value that is not an image.',
         '- A path that does not name a readable image stops the compile: a file that does not exist ("file not found"), a directory, a file that is not an image, or an empty or corrupt image. Typst cannot test whether a file exists.',
         '- A data URI whose base64 is corrupt, or whose type does not match its bytes, prints an empty space, and the compile succeeds.',
         '',
         'Before compiling, check that every path in your data names a readable image in this folder; when an empty space is not acceptable, also decode each data URI and check its type.',
         '',
         '### The assets/ folder',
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
