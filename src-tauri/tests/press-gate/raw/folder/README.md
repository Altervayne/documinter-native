# Raw blocks

Compile with the sample data (data.json):

    typst compile raw-blocks.typ

Compile with your own data (a path relative to the .typ file):

    typst compile --input data=your.json raw-blocks.typ

Dates are ISO strings (2026-09-14). Money is a JSON number in major units (euros for EUR), already rounded by
the sender. A missing optional value prints nothing, and so does a value of the wrong type.

The data is described in data.schema.json (JSON Schema); samples/ holds example files.

## Fields

| Path | Type | Format | Required | Note |
|---|---|---|---|---|
| `client` | string | text | yes |  |
| `items` | array |  | yes |  |
| `items[].name` | string | text | yes |  |
| `items[].qty` | number | number | yes |  |
