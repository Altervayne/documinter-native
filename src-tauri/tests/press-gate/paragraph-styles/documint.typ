// Fonts: Libertinus Serif, JetBrains Mono (text), JetBrains Mono (code), New Computer Modern Math (equations).
// Not included: install them, or compile with typst compile --font-path <their folder> doc.typ
// Libertinus Serif needs no file: the official Typst compiler includes it.

#let accent = rgb("#8a1c5b")
#let style-mono(body) = text(font: "JetBrains Mono", body)
#let style-large(body) = block(above: 7pt, below: 7pt, text(size: 17pt, body))
#let style-small(body) = block(above: 7pt, below: 7pt, text(size: 7.5pt, body))
#let style-bold(body) = text(weight: 700, body)
#let style-medium-serif(body) = text(font: "Libertinus Serif", weight: 400, body)
#let style-slanted(body) = text(style: "italic", body)
#let style-red(body) = text(fill: rgb("#b91c1c"), body)
#let style-accented(body) = text(fill: accent, body)
#let style-raised(body) = block(above: 22pt, body)
#let style-tight(body) = block(above: 2pt, below: 3.5pt, body)
#let style-legende-longue(body) = block(above: 18pt, below: 26pt, text(font: "Libertinus Serif", size: 9pt, weight: 700, fill: rgb("#1e3a8a"), style: "italic", body))
#let style-nothing(body) = body
#let style-small-print(body) = block(above: 7pt, below: 7pt, text(size: 8pt, body))
#let style-small-print-2(body) = block(above: 7pt, below: 7pt, text(size: 12pt, body))
#let style-text(body) = text(fill: rgb("#14532d"), body)
#let style-text-2(body) = text(fill: rgb("#7f1d1d"), body)
#let accent-bar = place(top + left, rect(width: 100%, height: 3pt, fill: accent, stroke: none))
#set text(font: "Libertinus Serif", fill: rgb("#22303c"), size: 10pt)
#set par(justify: true, leading: 0.824em, spacing: 7pt)
#show heading: set par(justify: false)
#set document(title: "Doc")
#show heading.where(level: 1): it => [#v(1.6em, weak: true)#block(width: 100%, inset: (left: 0.75em, bottom: 0.45em), stroke: (left: 3pt + accent, bottom: 0.5pt + rgb("#e5e7eb")))[#text(size: 1.2em, weight: 600, fill: rgb("#111827"))[#if it.numbering != none [#counter(heading).display(it.numbering) ]#it.body]]#v(1em, weak: true)]
#show heading.where(level: 2): it => [#v(1.75em, weak: true)#block[#text(size: 0.95em, weight: 600, fill: rgb("#111827"))[#it.body]]#v(0.6em, weak: true)]
#show heading.where(level: 3): it => [#v(1.25em, weak: true)#block[#text(size: 0.72em, weight: 600, fill: rgb("#6b7280"), tracking: 0.08em)[#upper(it.body)]]#v(0.4em, weak: true)]
#show link: set text(fill: accent)
#show raw: set text(font: "JetBrains Mono")
#set page(width: 210mm, height: 1600mm, margin: (top: 20mm, right: 20mm, bottom: 20mm, left: 20mm), fill: rgb("#ffffff"), header: [#style-red[Running.]], background: accent-bar)

First.

#style-mono[Mark0bare.]

After0x0.

#block(sticky: true, breakable: false, width: 100%, above: 7pt, below: 7pt)[#style-mono[Mark0kept.]]

After0x1.

#block(width: 60%)[#style-mono[Mark0narrow.]]

After0x2.

#align(center)[#set par(justify: false)
#style-mono[Mark0centered.]]

After0x3.

#block(width: 100%, above: 5pt)[#style-mono[#text(fill: rgb("#0e7490"))[Mark0own.]]]

After0x4.

#style-large[Mark1bare.]

After1x0.

#block(sticky: true, breakable: false, width: 100%, above: 7pt, below: 7pt)[#style-large[Mark1kept.]]

After1x1.

#block(width: 60%)[#style-large[Mark1narrow.]]

After1x2.

#align(center)[#set par(justify: false)
#style-large[Mark1centered.]]

After1x3.

#block(width: 100%, above: 5pt)[#style-large[#text(fill: rgb("#0e7490"))[Mark1own.]]]

After1x4.

#style-small[Mark2bare.]

After2x0.

#block(sticky: true, breakable: false, width: 100%, above: 7pt, below: 7pt)[#style-small[Mark2kept.]]

After2x1.

#block(width: 60%)[#style-small[Mark2narrow.]]

After2x2.

#align(center)[#set par(justify: false)
#style-small[Mark2centered.]]

After2x3.

#block(width: 100%, above: 5pt)[#style-small[#text(fill: rgb("#0e7490"))[Mark2own.]]]

After2x4.

#style-bold[Mark3bare.]

After3x0.

#block(sticky: true, breakable: false, width: 100%, above: 7pt, below: 7pt)[#style-bold[Mark3kept.]]

After3x1.

#block(width: 60%)[#style-bold[Mark3narrow.]]

After3x2.

#align(center)[#set par(justify: false)
#style-bold[Mark3centered.]]

After3x3.

#block(width: 100%, above: 5pt)[#style-bold[#text(fill: rgb("#0e7490"))[Mark3own.]]]

After3x4.

#style-medium-serif[Mark4bare.]

After4x0.

#block(sticky: true, breakable: false, width: 100%, above: 7pt, below: 7pt)[#style-medium-serif[Mark4kept.]]

After4x1.

#block(width: 60%)[#style-medium-serif[Mark4narrow.]]

After4x2.

#align(center)[#set par(justify: false)
#style-medium-serif[Mark4centered.]]

After4x3.

#block(width: 100%, above: 5pt)[#style-medium-serif[#text(fill: rgb("#0e7490"))[Mark4own.]]]

After4x4.

#style-slanted[Mark5bare.]

After5x0.

#block(sticky: true, breakable: false, width: 100%, above: 7pt, below: 7pt)[#style-slanted[Mark5kept.]]

After5x1.

#block(width: 60%)[#style-slanted[Mark5narrow.]]

After5x2.

#align(center)[#set par(justify: false)
#style-slanted[Mark5centered.]]

After5x3.

#block(width: 100%, above: 5pt)[#style-slanted[#text(fill: rgb("#0e7490"))[Mark5own.]]]

After5x4.

#style-red[Mark6bare.]

After6x0.

#block(sticky: true, breakable: false, width: 100%, above: 7pt, below: 7pt)[#style-red[Mark6kept.]]

After6x1.

#block(width: 60%)[#style-red[Mark6narrow.]]

After6x2.

#align(center)[#set par(justify: false)
#style-red[Mark6centered.]]

After6x3.

#block(width: 100%, above: 5pt)[#style-red[#text(fill: rgb("#0e7490"))[Mark6own.]]]

After6x4.

#style-accented[Mark7bare.]

After7x0.

#block(sticky: true, breakable: false, width: 100%, above: 7pt, below: 7pt)[#style-accented[Mark7kept.]]

After7x1.

#block(width: 60%)[#style-accented[Mark7narrow.]]

After7x2.

#align(center)[#set par(justify: false)
#style-accented[Mark7centered.]]

After7x3.

#block(width: 100%, above: 5pt)[#style-accented[#text(fill: rgb("#0e7490"))[Mark7own.]]]

After7x4.

#style-raised[Mark8bare.]

After8x0.

#block(sticky: true, breakable: false, width: 100%, above: 22pt, below: 7pt)[#style-raised[Mark8kept.]]

After8x1.

#block(width: 100%, above: 22pt)[#block(width: 60%)[#style-raised[Mark8narrow.]]]

After8x2.

#align(center)[#set par(justify: false)
#style-raised[Mark8centered.]]

After8x3.

#block(width: 100%, above: 5pt)[#style-raised[#text(fill: rgb("#0e7490"))[Mark8own.]]]

After8x4.

#style-tight[Mark9bare.]

After9x0.

#block(sticky: true, breakable: false, width: 100%, above: 2pt, below: 3.5pt)[#style-tight[Mark9kept.]]

After9x1.

#block(width: 100%, above: 2pt, below: 3.5pt)[#block(width: 60%)[#style-tight[Mark9narrow.]]]

After9x2.

#align(center)[#set par(justify: false)
#style-tight[Mark9centered.]]

After9x3.

#block(width: 100%, above: 5pt, below: 3.5pt)[#style-tight[#text(fill: rgb("#0e7490"))[Mark9own.]]]

After9x4.

#style-legende-longue[Mark10bare.]

After10x0.

#block(sticky: true, breakable: false, width: 100%, above: 18pt, below: 26pt)[#style-legende-longue[Mark10kept.]]

After10x1.

#block(width: 100%, above: 18pt, below: 26pt)[#block(width: 60%)[#style-legende-longue[Mark10narrow.]]]

After10x2.

#align(center)[#set par(justify: false)
#style-legende-longue[Mark10centered.]]

After10x3.

#block(width: 100%, above: 5pt, below: 26pt)[#style-legende-longue[#text(fill: rgb("#0e7490"))[Mark10own.]]]

After10x4.

#style-nothing[Mark11bare.]

After11x0.

#block(sticky: true, breakable: false, width: 100%, above: 7pt, below: 7pt)[#style-nothing[Mark11kept.]]

After11x1.

#block(width: 60%)[#style-nothing[Mark11narrow.]]

After11x2.

#align(center)[#set par(justify: false)
#style-nothing[Mark11centered.]]

After11x3.

#block(width: 100%, above: 5pt)[#style-nothing[#text(fill: rgb("#0e7490"))[Mark11own.]]]

After11x4.

#style-small-print[Mark12bare.]

After12x0.

#block(sticky: true, breakable: false, width: 100%, above: 7pt, below: 7pt)[#style-small-print[Mark12kept.]]

After12x1.

#block(width: 60%)[#style-small-print[Mark12narrow.]]

After12x2.

#align(center)[#set par(justify: false)
#style-small-print[Mark12centered.]]

After12x3.

#block(width: 100%, above: 5pt)[#style-small-print[#text(fill: rgb("#0e7490"))[Mark12own.]]]

After12x4.

#style-small-print-2[Mark13bare.]

After13x0.

#block(sticky: true, breakable: false, width: 100%, above: 7pt, below: 7pt)[#style-small-print-2[Mark13kept.]]

After13x1.

#block(width: 60%)[#style-small-print-2[Mark13narrow.]]

After13x2.

#align(center)[#set par(justify: false)
#style-small-print-2[Mark13centered.]]

After13x3.

#block(width: 100%, above: 5pt)[#style-small-print-2[#text(fill: rgb("#0e7490"))[Mark13own.]]]

After13x4.

#style-text[Mark14bare.]

After14x0.

#block(sticky: true, breakable: false, width: 100%, above: 7pt, below: 7pt)[#style-text[Mark14kept.]]

After14x1.

#block(width: 60%)[#style-text[Mark14narrow.]]

After14x2.

#align(center)[#set par(justify: false)
#style-text[Mark14centered.]]

After14x3.

#block(width: 100%, above: 5pt)[#style-text[#text(fill: rgb("#0e7490"))[Mark14own.]]]

After14x4.

#style-text-2[Mark15bare.]

After15x0.

#block(sticky: true, breakable: false, width: 100%, above: 7pt, below: 7pt)[#style-text-2[Mark15kept.]]

After15x1.

#block(width: 60%)[#style-text-2[Mark15narrow.]]

After15x2.

#align(center)[#set par(justify: false)
#style-text-2[Mark15centered.]]

After15x3.

#block(width: 100%, above: 5pt)[#style-text-2[#text(fill: rgb("#0e7490"))[Mark15own.]]]

After15x4.
