# Facture en arbre

Compile with the sample data (data.json):

    typst compile --font-path fonts facture-en-arbre.typ

Compile with your own data (a path relative to the .typ file):

    typst compile --font-path fonts --input data=your.json facture-en-arbre.typ

Dates are ISO strings (2026-09-14). Money is a JSON number in major units (euros for EUR), already rounded by
the sender. A missing optional value prints nothing, and so does a value of the wrong type.

The data is described in data.schema.json (JSON Schema); samples/ holds example files.

## Fields

| Path | Type | Format | Required | Note |
|---|---|---|---|---|
| `invoice` | object |  | yes |  |
| `invoice.number` | string | text | yes |  |
| `invoice.issued` | date | date | yes |  |
| `invoice.due` | date | date | yes |  |
| `customer` | object |  | yes |  |
| `customer.name` | string | text | yes |  |
| `customer.address` | string | text | yes |  |
| `lines` | array |  | yes |  |
| `lines[].label` | string | text | yes |  |
| `lines[].qty` | number | number | yes |  |
| `lines[].total` | number | amount | yes |  |
| `lines[].billed` | boolean |  | no |  |
| `lines[].sub_lines` | array |  | yes |  |

## Trees

- `lines[].sub_lines` holds more items of `lines`: it repeats their shape, itself included, to any depth.

Typst reads data nested up to 127 JSON levels, about 62 levels of items under one another.
