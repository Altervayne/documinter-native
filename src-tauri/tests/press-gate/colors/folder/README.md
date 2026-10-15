# Brand sheet

Compile with the sample data (data.json):

    typst compile --font-path fonts brand-sheet.typ

Compile with your own data (a path relative to the .typ file):

    typst compile --font-path fonts --input data=your.json brand-sheet.typ

Dates are ISO strings (2026-09-14). Money is a JSON number in major units (euros for EUR), already rounded by
the sender. A missing optional value prints nothing, and so does a value of the wrong type.

The data is described in data.schema.json (JSON Schema); samples/ holds example files.

## Fields

| Path | Type | Format | Required | Note |
|---|---|---|---|---|
| `sheet` | object |  | yes |  |
| `sheet.title` | string | text | yes |  |
| `sheet.accent` | color |  | yes |  |
| `brands` | array |  | yes |  |
| `brands[].name` | string | text | yes |  |
| `brands[].brand` | color |  | no |  |
| `brands[].tint` | color |  | no |  |
| `papers` | array |  | yes |  |
| `papers[].name` | string | text | yes |  |
| `papers[].color` | color |  | no |  |
| `tiles` | array of color |  | yes |  |

## Colors

Color fields (sheet.accent, brands[].brand, brands[].tint, papers[].color, tiles[]) hold a hex color: #2f6b4f, 2f6b4f, #abc, or with opacity #2f6b4f1f. Anything else prints the template's own color.
