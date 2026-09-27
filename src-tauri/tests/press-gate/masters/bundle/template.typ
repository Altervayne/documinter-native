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
