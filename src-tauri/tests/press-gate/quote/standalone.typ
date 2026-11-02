// Fonts: Inter (text), JetBrains Mono (code), New Computer Modern Math (equations).
// Not included: install them, or compile with typst compile --font-path <their folder> doc.typ

#let accent = rgb("#2dcea8")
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
#set text(font: "Inter", fill: rgb("#374151"))
#set document(title: "Doc")
#set heading(numbering: (..nums) => if nums.pos().len() == 1 { numbering("1.", ..nums) })
#show heading.where(level: 1): it => [#v(1.6em, weak: true)#block(width: 100%, inset: (left: 0.75em, bottom: 0.45em), stroke: (left: 3pt + accent, bottom: 0.5pt + rgb("#e5e7eb")))[#text(size: 1.2em, weight: 600, fill: rgb("#111827"))[#if it.numbering != none [#counter(heading).display(it.numbering) ]#it.body]]#v(1em, weak: true)]
#show heading.where(level: 2): it => [#v(1.75em, weak: true)#block[#text(size: 0.95em, weight: 600, fill: rgb("#111827"))[#it.body]]#v(0.6em, weak: true)]
#show heading.where(level: 3): it => [#v(1.25em, weak: true)#block[#text(size: 0.72em, weight: 600, fill: rgb("#6b7280"), tracking: 0.08em)[#upper(it.body)]]#v(0.4em, weak: true)]
#show quote.where(block: true): it => pad(x: 1.5em, { emph(it.body); let cited = type(it.attribution) == label; let source = if cited { cite(it.attribution, form: "prose") } else { it.attribution }; if source != none { context if cited or measure(source).width > 0pt { align(end, block(above: 0.4em, text(size: 0.85em, fill: rgb("#5b6b73"))[---~#source])) } } })
#show link: set text(fill: accent)
#show raw: set text(font: "JetBrains Mono")
#set page(paper: "a4", margin: (top: 20mm, right: 20mm, bottom: 20mm, left: 20mm), fill: rgb("#ffffff"), background: { accent-bar; flow-items("behind") }, foreground: flow-items("front"))

Before the quotes.

#quote(block: true, attribution: [Member, #emph[Doulon building]])[We kept the heating off for #emph[most of January] and the flat stayed warm. \ The work was worth every day of it.]

#quote(block: true)[A passage without a source.]

#quote(block: true, attribution: [\])\[\#panic("x") \*bold\* \_i\_ \$x\$ \<l> \@r \\ \// c])[\])\[\#panic("x") \*bold\* \_i\_ \$x\$ \<l> \@r \\ \// c]

Mark 1

#hide[#quote(block: true)[#block(width: 100%)[X]]]

Mark 2

#quote(block: true)[Hg]

Mark 3

#grid(
  columns: (auto, 1fr),
  [#quote(block: true, attribution: [Cell source])[In a cell]],
  [Beside the cell.],
)

After the quotes.

#flow-item-marker(left, dx: 0mm, dy: 10mm)[#box[#box(width: 80mm)[#quote(block: true, attribution: [Placed source])[In a placed item]]]]

#flow-item-marker(left, dx: 90mm, dy: 10mm)[#box[#shrink-fit(80mm, 30mm)[#quote(block: true)[A filled testimonial whose source is left empty.]]]]
