# Invoice

Compile with the sample data (data.json):

    typst compile --font-path fonts invoice.typ

Compile with your own data (a path relative to the .typ file):

    typst compile --font-path fonts --input data=your.json invoice.typ

Dates are ISO strings (2026-09-14). Money is a JSON number in major units (euros for EUR), already rounded by
the sender. A missing optional value prints nothing, and so does a value of the wrong type.

The data is described in data.schema.json (JSON Schema); samples/ holds example files.

## Fields

| Path | Type | Format | Required | Note |
|---|---|---|---|---|
| `invoice` | object |  | yes |  |
| `invoice.number` | string | text | yes |  |
| `invoice.issueDate` | date | date | yes |  |
| `invoice.dueDate` | date | date | yes |  |
| `invoice.purchaseOrder` | string | text | no |  |
| `invoice.project` | string | text | yes |  |
| `invoice.status` | string | text | no | draft, open, overdue, disputed or paid. |
| `client` | object |  | yes |  |
| `client.name` | string | text | yes |  |
| `client.attention` | string | text | no |  |
| `client.street` | string | text | yes |  |
| `client.city` | string | text | yes |  |
| `client.country` | string | text | yes |  |
| `client.vatNumber` | string | text | no |  |
| `client.countryCode` | string | text | no |  |
| `client.isEU` | boolean |  | no |  |
| `items` | array |  | yes |  |
| `items[].description` | string | text | yes |  |
| `items[].detail` | string | text | yes |  |
| `items[].quantity` | number | number | yes |  |
| `items[].unitPrice` | number | amount | yes |  |
| `items[].amount` | number | amount | yes |  |
| `subtotal` | number | money (EUR) | yes |  |
| `discount` | number | money (EUR) | no |  |
| `taxes` | array |  | yes |  |
| `taxes[].rate` | number | percent | yes |  |
| `taxes[].amount` | number | money (EUR) | yes |  |
| `total` | number | money (EUR) | yes |  |
| `payment` | object |  | no |  |
| `payment.date` | date | date | yes |  |
| `payment.amount` | number | money (EUR) | yes |  |
| `payment.balanceDue` | number | money (EUR) | yes |  |
