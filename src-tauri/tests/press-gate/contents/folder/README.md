# Report

Compile with the sample data (data.json):

    typst compile report.typ

Compile with your own data (a path relative to the .typ file):

    typst compile --input data=your.json report.typ

Dates are ISO strings (2026-09-14). Money is a JSON number in major units (euros for EUR), already rounded by
the sender. A missing optional value prints nothing, and so does a value of the wrong type.

The data is described in data.schema.json (JSON Schema); samples/ holds example files.

## Fields

| Path | Type | Format | Required | Note |
|---|---|---|---|---|
| `site` | string | text | yes |  |
| `buildings` | array |  | yes |  |
| `buildings[].name` | string | text | yes |  |
