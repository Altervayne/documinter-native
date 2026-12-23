#let accent = rgb("#2dcea8")
#let table-rule = color.mix((rgb("#374151"), 20%), (rgb("#ffffff"), 80%), space: rgb)
#let table-ink = rgb("#374151")
#let contents-list(title, depth) = {
  show heading: it => block(below: 6pt, sticky: true, text(size: 1.2em, weight: 600, fill: rgb("#111827"))[#it.body])
  set outline.entry(fill: line(length: 100%, stroke: (paint: rgb("#9aa1a9"), thickness: 1pt, dash: (0pt, 3pt), cap: "round")))
  show outline.entry: it => {
    set align(left)
    let ink = rgb("#374151")
    show text: set text(fill: ink)
    let prefix = it.prefix()
    link(it.element.location(), text(fill: ink, it.indented(if measure([#prefix]).width > 0pt { prefix }, it.inner())))
  }
  outline(title: title, depth: depth, indent: 1.2em)
  if title == none { context if query(heading.where(outlined: true)).all(it => it.level > depth) { hide[X] } }
}
#let accent-bar = place(top + left, rect(width: 100%, height: 3pt, fill: accent, stroke: none))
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
