#import "/template.typ": *
#set text(font: "Inter", fill: rgb("#374151"))
#set document(title: "Doc")
#show link: set text(fill: accent)
#show raw: set text(font: "JetBrains Mono")
#set page(paper: "a4", margin: (top: 20mm, right: 20mm, bottom: 20mm, left: 20mm), fill: rgb("#ffffff"), background: flow-items("behind"), foreground: flow-items("front"))

#flow-item-marker(left, dx: -2mm, dy: -2mm, layer: "behind")[#box[#rect(width: 120mm, height: 16mm, fill: rgb("#e8eef6"), stroke: none, radius: 3mm)] <place-card>]

A paragraph of the report runs over a few lines, so a shape held behind it covers printed text on every one of them. A paragraph of the report runs over a few lines, so a shape held behind it covers printed text on every one of them.

#flow-item-marker(left, dx: 0mm, dy: -3mm, layer: "behind")[#box[#box(width: 60mm, height: 0pt, line(length: 100%, stroke: 1pt + rgb("#7d8a9c")))] <place-rule>]

#flow-item-marker(left, dx: 70mm, dy: 4mm, layer: "behind")[#box[#box(width: 30mm, height: 10mm, curve(stroke: 1pt + rgb("#7d8a9c"), curve.move((0%, 0%)), curve.line((50%, 100%)), curve.line((100%, 0%))))] <place-swoosh>]

A paragraph of the report runs over a few lines, so a shape held behind it covers printed text on every one of them. A paragraph of the report runs over a few lines, so a shape held behind it covers printed text on every one of them.

#flow-item-marker(left, dx: 10mm, dy: 1mm, layer: "behind")[#box[#box(width: 20mm, height: 12mm, curve(fill: rgb("#e5b84c"), stroke: none, curve.move((0%, 0%)), curve.line((100%, 50%)), curve.line((0%, 100%)), curve.close(mode: "straight")))] <place-flag>]

A paragraph of the report runs over a few lines, so a shape held behind it covers printed text on every one of them. A paragraph of the report runs over a few lines, so a shape held behind it covers printed text on every one of them.

#flow-item-marker(right, dx: -5mm, dy: -1mm, layer: "behind")[#box[#box(width: 30mm, height: 28.5mm, polygon(fill: rgb("#e5b84c"), stroke: none, (50%, 0%), (63.91%, 35.15%), (100%, 38.2%), (72.5%, 62.97%), (80.9%, 100%), (50%, 80.15%), (19.1%, 100%), (27.5%, 62.97%), (0%, 38.2%), (36.09%, 35.15%)))] <place-badge>]

#align(right)[A paragraph of the report runs over a few lines, so a shape held behind it covers printed text on every one of them. A paragraph of the report runs over a few lines, so a shape held behind it covers printed text on every one of them.]

#pagebreak()

A paragraph of the report runs over a few lines, so a shape held behind it covers printed text on every one of them. A paragraph of the report runs over a few lines, so a shape held behind it covers printed text on every one of them.

#flow-item-marker(left, dx: 5mm, dy: 0mm, layer: "behind")[#box[#ellipse(width: 50mm, height: 20mm, fill: rgb("#c0392b"), stroke: none)] <place-panel>]

A paragraph of the report runs over a few lines, so a shape held behind it covers printed text on every one of them. A paragraph of the report runs over a few lines, so a shape held behind it covers printed text on every one of them.
