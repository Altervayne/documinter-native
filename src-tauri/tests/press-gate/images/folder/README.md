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

## Images

Image fields (fair.poster, exhibitors[].logo, photos[]) hold the path of an image file, relative to this folder (the folder of logo-sheet.typ), never to the JSON file you pass:

    "poster": "samples/atelier-pli.png"

PNG, JPEG, GIF, WebP and SVG. An empty value, null, or a path that leaves this folder prints the template's fallback image (or nothing).

samples/ holds the images the samples name.

A path that does not name a readable image stops the compile: a file that does not exist ("file not found"), a directory, a file that is not an image, or an empty or corrupt image. Typst cannot test whether a file exists, so before compiling, check that every path in your data names a readable image in this folder.

Names are case-sensitive: samples/Poster.png compiles on Windows and fails on a case-sensitive file system such as Linux.

Keep the assets/ folder next to logo-sheet.typ: the fallback images in it are read on every compile, even when every row has an image of its own.
