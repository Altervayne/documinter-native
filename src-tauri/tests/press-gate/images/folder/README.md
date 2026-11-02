# Logo sheet

Compile with the sample data (data.json):

    typst compile --font-path fonts logo-sheet.typ

Compile with your own data (a path relative to the .typ file):

    typst compile --font-path fonts --input data=your.json logo-sheet.typ

Dates are ISO strings (2026-09-14). Money is a JSON number in major units (euros for EUR), already rounded by
the sender. A missing optional value prints nothing, and so does a value of the wrong type.

The data is described in data.schema.json (JSON Schema); samples/ holds example files.

## Fields

| Path | Type | Format | Required | Note |
|---|---|---|---|---|
| `fair` | object |  | yes |  |
| `fair.name` | string | text | yes |  |
| `fair.poster` | image |  | no |  |
| `exhibitors` | array |  | yes |  |
| `exhibitors[].name` | string | text | yes |  |
| `exhibitors[].logo` | image |  | no |  |
| `photos` | array of image |  | yes |  |

## Feeding images

Image fields (fair.poster, exhibitors[].logo, photos[]) each hold one string: the path of an image file, or the image itself as a data URI. An empty value or null prints the template's fallback image (or nothing).

### Paths

A path is relative to this folder (the folder of logo-sheet.typ), never to the JSON file you pass:

    "poster": "samples/atelier-pli.png"

Separate folders with /. A path may not start with / or a drive (C:), step out with .., hold a backslash or any of < > : " | ? *, or use a name Windows reserves (con, nul, com1 and the like). Names are case-sensitive: samples/Poster.png compiles on Windows and fails on a case-sensitive file system such as Linux. PNG, JPEG, GIF, WebP and SVG.

samples/ holds the images the samples name.

### Files on disk

Keep the images under this folder, or copy them in before compiling: no path may leave the folder of logo-sheet.typ.

### Images in memory

A path names a file of the compile, which need not be on a disk: a host holding the bytes in memory serves them under the path the data names. The sketches below show where; they have not been run against this folder.

Rust, with the typst crates: answer the path in the file() of your World.

    fn file(&self, id: FileId) -> FileResult<Bytes> {
        // "samples/atelier-pli.png", as the data writes it
        if let Some(bytes) = self.images.get(id.vpath().get_without_slash()) {
            return Ok(bytes.clone());
        }
        self.read_from_disk(id)
    }

typst.ts: map the bytes (a Uint8Array) to the path, with a leading slash, before compiling.

    await $typst.mapShadow('/samples/atelier-pli.png', bytes);

A server running the typst command line: copy this folder for each job, write the job's images and data into the copy, and compile there.

    cp -r path/to/this/folder /tmp/job-42
    cp photo.png /tmp/job-42/samples/atelier-pli.png
    cp job.json /tmp/job-42/
    cd /tmp/job-42 && typst compile --font-path fonts --input data=job.json logo-sheet.typ

### Data URIs

A value may carry the image itself instead of a path:

    "poster": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAA..."

The form is exact: data:image/, then png, jpeg, gif, webp or svg+xml in lower case, then ;base64, then standard base64 (A-Z, a-z, 0-9, + and /, = as padding) with no space or line break. Base64 without the data:image/ prefix is read as a path. The type must match the bytes: a PNG sent as image/jpeg prints nothing. Base64 makes the JSON a third larger than the image file.

### When it goes wrong

- The fallback image (or nothing) prints for an empty value, null, a value that is not a string, a path that breaks the rules above, a data URI of another type (image/jpg, image/bmp), or a data: value that is not an image.
- A path that does not name a readable image stops the compile: a file that does not exist ("file not found"), a directory, a file that is not an image, or an empty or corrupt image. Typst cannot test whether a file exists.
- A data URI whose base64 is corrupt, or whose type does not match its bytes, prints an empty space, and the compile succeeds.

Before compiling, check that every path in your data names a readable image in this folder; when an empty space is not acceptable, also decode each data URI and check its type.

### The assets/ folder

Keep the assets/ folder next to logo-sheet.typ: the fallback images in it are read on every compile, even when every row has an image of its own.
