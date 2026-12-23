// Fonts: Inter (text), JetBrains Mono (code), New Computer Modern Math (equations).
// Not included: install them, or compile with typst compile --font-path <their folder> report.typ

#let accent = rgb("#b3261e")
#let contents-list(title, depth) = {
  show heading: it => block(below: 6pt, sticky: true, it.body)
  set outline.entry(fill: line(length: 100%, stroke: (paint: rgb("#9aa1a9"), thickness: 1pt, dash: (0pt, 3pt), cap: "round")))
  show outline.entry: it => {
    set align(left)
    let ink = rgb("#1f2a44")
    show text: set text(fill: ink)
    let prefix = it.prefix()
    link(it.element.location(), text(fill: ink, it.indented(if measure([#prefix]).width > 0pt { prefix }, it.inner())))
  }
  outline(title: title, depth: depth, indent: 1.2em)
  if title == none { context if query(heading.where(outlined: true)).all(it => it.level > depth) { hide[X] } }
}
#set text(font: "Inter", fill: rgb("#1f2a44"), lang: "fr")
#set document(title: "Report")
#set heading(numbering: (..nums) => if nums.pos().len() == 1 { numbering("1.", ..nums) })
#show heading.where(level: 1): set text(size: 18pt, fill: rgb("#7f1d1d"))
#show heading.where(level: 1): set block(above: 19.8pt, below: 8.25pt)
#show link: set text(fill: accent)
#show raw: set text(font: "JetBrains Mono")
#set page(paper: "a4", margin: (top: 20mm, right: 20mm, bottom: 20mm, left: 20mm), fill: rgb("#ffffff"))

#block(width: 100%)[#contents-list(auto, 3)]

= First chapter

== A part

= Second chapter
