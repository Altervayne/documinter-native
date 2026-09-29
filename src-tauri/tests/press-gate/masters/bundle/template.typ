#let accent = rgb("#2dcea8")
#let table-rule = color.mix((rgb("#374151"), 20%), (rgb("#ffffff"), 80%), space: rgb)
#let table-ink = rgb("#374151")
#let accent-bar = place(top + left, rect(width: 100%, height: 3pt, fill: accent, stroke: none))
// The body in a box of the given size, at the largest text size down to minimum at which it fits; the box clips
// what still runs past it at the minimum. Named arguments beyond the inset style the box (stroke, fill, radius).
#let shrink-fit(width, height, body, minimum: 8pt, inset: 0pt, ..frame) = context {
  // measure() stops at the last baseline; the last line's descenders hang below it, so they count too.
  let depth(size) = measure(text(size: size, bottom-edge: "descender")[g]).height - measure(text(size: size)[g]).height
  let fits(size) = measure(block(width: width, inset: inset, text(size: size, body))).height + depth(size) <= height
  let size = text.size
  if size > minimum and not fits(size) {
    let low = minimum
    let high = size
    for _ in range(6) {
      let middle = (low + high) / 2
      if fits(middle) { low = middle } else { high = middle }
    }
    size = low
  }
  box(width: width, height: height, inset: inset, clip: true, ..frame, text(size: size, body))
}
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
