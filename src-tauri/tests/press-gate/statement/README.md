# Statement

Compile with the sample data (data.json):

    typst compile statement.typ

Compile with your own data (a path relative to the .typ file):

    typst compile --input data=your.json statement.typ

Dates are ISO strings (2026-09-14). Money is a JSON number in major units (euros for EUR), already rounded by
the sender. A missing optional value prints nothing, and so does a value of the wrong type.

The data is described in data.schema.json (JSON Schema); samples/ holds example files.

## Fields

| Path | Type | Format | Required | Note |
|---|---|---|---|---|
| `statement` | object |  | yes |  |
| `statement.number` | string | text | yes |  |
| `statement.date` | date | date | yes |  |
| `client` | object |  | yes |  |
| `client.name` | string | text | yes |  |
| `invoices` | array |  | yes |  |
| `invoices[].number` | string | text | yes |  |
| `invoices[].dueDate` | date | date | yes |  |
| `invoices[].amount` | number | money (EUR) | yes |  |
| `invoices[].status` | string | text | yes |  |
| `balance` | number | money (EUR) | yes |  |
