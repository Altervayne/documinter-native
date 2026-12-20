#import "/template.typ": *
#set text(font: "Inter", fill: rgb("#374151"))
#set document(title: "Raw blocks")
#set heading(numbering: (..nums) => if nums.pos().len() == 1 { numbering("1.", ..nums) })
#show heading.where(level: 1): it => [#v(1.6em, weak: true)#block(width: 100%, inset: (left: 0.75em, bottom: 0.45em), stroke: (left: 3pt + accent, bottom: 0.5pt + rgb("#e5e7eb")))[#text(size: 1.2em, weight: 600, fill: rgb("#111827"))[#if it.numbering != none [#counter(heading).display(it.numbering) ]#it.body]]#v(1em, weak: true)]
#show heading.where(level: 2): it => [#v(1.75em, weak: true)#block[#text(size: 0.95em, weight: 600, fill: rgb("#111827"))[#it.body]]#v(0.6em, weak: true)]
#show heading.where(level: 3): it => [#v(1.25em, weak: true)#block[#text(size: 0.72em, weight: 600, fill: rgb("#6b7280"), tracking: 0.08em)[#upper(it.body)]]#v(0.4em, weak: true)]
#show link: set text(fill: accent)
#show raw: set text(font: "JetBrains Mono")
#import "/press.typ": *
#set page(paper: "a4", margin: (top: 20mm, right: 20mm, bottom: 20mm, left: 20mm), fill: rgb("#ffffff"), background: accent-bar)

Before the raw blocks.

#block(include "/raw/raw-good.typ")

Mark 1

#block(include "/raw/raw-broken.typ")

Mark 2

#block(include "/raw/raw-data.typ")

#{
  let printed-rows = rows("items").enumerate()
  if printed-rows.len() > 0 [#grid(
  columns: (1fr,),
  gutter: 1.2em,
  ..for (row-index, row) in printed-rows {(
    [#block(breakable: false, width: 100%)[#block({ import "/raw/raw-item.typ": raw-body; raw-body(row) })]#label("rep-lines-" + str(row-index))],
  )},
)]
}

After the raw blocks.
