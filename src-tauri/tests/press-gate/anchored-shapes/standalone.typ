// Fonts: Inter (text), JetBrains Mono (code), New Computer Modern Math (equations).
// Not included: install them, or compile with typst compile --font-path <their folder> doc.typ

#let accent = rgb("#2dcea8")
// Typst paints in the order it lays out, so an item placed in the flow lies under the text after it. A flow item
// leaves only a marker at its anchor, sticky and of no height: the item, the width and alignment of the container
// it sits in, and its layer. The page draws it on that layer from the marker's position.
#let flow-item-marker(side, dx: 0pt, dy: 0pt, layer: "front", body) = block(sticky: true, below: 0pt, layout(size => [#metadata((layer: layer, width: size.width, align: align.alignment, side: side, dx: dx, dy: dy, body: body)) <flow-item>]))
// The flow items of this page on one layer, each in a block as wide as its container at its marker. A page region
// is laid out centered, so the container's alignment is set again.
#let flow-items(layer) = context {
  let page = here().page()
  for marker in query(<flow-item>) {
    let at = marker.location().position()
    let item = marker.value
    if at.page == page and item.layer == layer {
      place(top + left, dx: at.x, dy: at.y, block(width: item.width, { set align(item.align); place(item.side, dx: item.dx, dy: item.dy, item.body) }))
    }
  }
}
#set text(font: "Inter", fill: rgb("#374151"))
#set document(title: "Doc")
#show link: set text(fill: accent)
#show raw: set text(font: "JetBrains Mono")
#set page(paper: "a4", margin: (top: 20mm, right: 20mm, bottom: 20mm, left: 20mm), fill: rgb("#ffffff"), background: flow-items("behind"), foreground: flow-items("front"))

#flow-item-marker(left, dx: -2mm, dy: -2mm, layer: "behind")[#box[#rect(width: 120mm, height: 16mm, fill: rgb("#e8eef6"), stroke: none, radius: 3mm)]]

A paragraph of the report runs over a few lines, so a shape held behind it covers printed text on every one of them. A paragraph of the report runs over a few lines, so a shape held behind it covers printed text on every one of them.

#flow-item-marker(left, dx: 0mm, dy: -3mm, layer: "behind")[#box[#box(width: 60mm, height: 0pt, line(length: 100%, stroke: 1pt + rgb("#7d8a9c")))]]

#flow-item-marker(left, dx: 70mm, dy: 4mm, layer: "behind")[#box[#box(width: 30mm, height: 10mm, curve(stroke: 1pt + rgb("#7d8a9c"), curve.move((0%, 0%)), curve.line((50%, 100%)), curve.line((100%, 0%))))]]

A paragraph of the report runs over a few lines, so a shape held behind it covers printed text on every one of them. A paragraph of the report runs over a few lines, so a shape held behind it covers printed text on every one of them.

#flow-item-marker(left, dx: 10mm, dy: 1mm, layer: "behind")[#box[#box(width: 20mm, height: 12mm, curve(fill: rgb("#e5b84c"), stroke: none, curve.move((0%, 0%)), curve.line((100%, 50%)), curve.line((0%, 100%)), curve.close(mode: "straight")))]]

A paragraph of the report runs over a few lines, so a shape held behind it covers printed text on every one of them. A paragraph of the report runs over a few lines, so a shape held behind it covers printed text on every one of them.

#flow-item-marker(right, dx: -5mm, dy: -1mm, layer: "behind")[#box[#box(width: 30mm, height: 28.5mm, polygon(fill: rgb("#e5b84c"), stroke: none, (50%, 0%), (63.91%, 35.15%), (100%, 38.2%), (72.5%, 62.97%), (80.9%, 100%), (50%, 80.15%), (19.1%, 100%), (27.5%, 62.97%), (0%, 38.2%), (36.09%, 35.15%)))]]

#align(right)[A paragraph of the report runs over a few lines, so a shape held behind it covers printed text on every one of them. A paragraph of the report runs over a few lines, so a shape held behind it covers printed text on every one of them.]

#pagebreak()

A paragraph of the report runs over a few lines, so a shape held behind it covers printed text on every one of them. A paragraph of the report runs over a few lines, so a shape held behind it covers printed text on every one of them.

#flow-item-marker(left, dx: 5mm, dy: 0mm, layer: "behind")[#box[#ellipse(width: 50mm, height: 20mm, fill: rgb("#c0392b"), stroke: none)]]

A paragraph of the report runs over a few lines, so a shape held behind it covers printed text on every one of them. A paragraph of the report runs over a few lines, so a shape held behind it covers printed text on every one of them.
