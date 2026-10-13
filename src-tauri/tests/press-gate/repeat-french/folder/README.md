# Guide des exposants

Compile with the sample data (data.json):

    typst compile --font-path fonts guide-des-exposants.typ

Compile with your own data (a path relative to the .typ file):

    typst compile --font-path fonts --input data=your.json guide-des-exposants.typ

Dates are ISO strings (2026-09-14). Money is a JSON number in major units (euros for EUR), already rounded by
the sender. A missing optional value prints nothing, and so does a value of the wrong type.

The data is described in data.schema.json (JSON Schema); samples/ holds example files.

## Fields

| Path | Type | Format | Required | Note |
|---|---|---|---|---|
| `fair` | object |  | yes |  |
| `fair.name` | string | text | yes |  |
| `fair.city` | string | text | yes |  |
| `fair.dates` | string | text | yes |  |
| `exhibitors` | array |  | yes |  |
| `exhibitors[].name` | string | text | yes |  |
| `exhibitors[].stand` | string | text | yes |  |
| `exhibitors[].hall` | string | text | yes |  |
| `exhibitors[].description` | string | text | yes |  |
| `exhibitors[].offer` | string | text | no |  |
| `exhibitors[].featured` | boolean |  | no |  |
| `papers` | array |  | yes |  |
| `papers[].name` | string | text | yes |  |
| `papers[].maker` | string | text | yes |  |
| `papers[].weights` | string | text | yes |  |
| `papers[].price` | number | money (EUR) | yes |  |
