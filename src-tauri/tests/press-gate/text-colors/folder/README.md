# Work sheet

Compile with the sample data (data.json):

    typst compile --font-path fonts work-sheet.typ

Compile with your own data (a path relative to the .typ file):

    typst compile --font-path fonts --input data=your.json work-sheet.typ

Dates are ISO strings (2026-09-14). Money is a JSON number in major units (euros for EUR), already rounded by
the sender. A missing optional value prints nothing, and so does a value of the wrong type.

The data is described in data.schema.json (JSON Schema); samples/ holds example files.

## Fields

| Path | Type | Format | Required | Note |
|---|---|---|---|---|
| `sheet` | object |  | yes |  |
| `sheet.accent` | color |  | yes |  |
| `sheet.ink` | color |  | yes |  |
| `jobs` | array |  | yes |  |
| `jobs[].name` | string | text | no |  |
| `jobs[].line` | string | text | yes |  |
| `jobs[].state` | string | text | no |  |
| `jobs[].color` | color |  | no |  |
| `jobs[].steps` | array |  | no |  |

## Colors

Color fields (sheet.accent, sheet.ink, jobs[].color) hold a hex color: #2f6b4f, 2f6b4f, #abc, or with opacity #2f6b4f1f. Anything else prints the template's own color.

## Trees

- `jobs[].steps` holds more items of `jobs`: it repeats their shape, itself included, to any depth.

Typst reads data nested up to 127 JSON levels, about 62 levels of items under one another.
