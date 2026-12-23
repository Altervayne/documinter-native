#import "/template.typ": *
#set text(font: "Libertinus Serif", fill: rgb("#22303c"), size: 10pt)
#set par(justify: true, leading: 0.824em, spacing: 7pt)
#show heading: set par(justify: false)
#set document(title: "Doc")
#show heading.where(level: 1): it => [#v(1.6em, weak: true)#block(width: 100%, inset: (left: 0.75em, bottom: 0.45em), stroke: (left: 3pt + accent, bottom: 0.5pt + rgb("#e5e7eb")))[#text(size: 1.2em, weight: 600, fill: rgb("#111827"))[#if it.numbering != none [#counter(heading).display(it.numbering) ]#it.body]]#v(1em, weak: true)]
#show heading.where(level: 2): it => [#v(1.75em, weak: true)#block[#text(size: 0.95em, weight: 600, fill: rgb("#111827"))[#it.body]]#v(0.6em, weak: true)]
#show heading.where(level: 3): it => [#v(1.25em, weak: true)#block[#text(size: 0.72em, weight: 600, fill: rgb("#6b7280"), tracking: 0.08em)[#upper(it.body)]]#v(0.4em, weak: true)]
#show link: set text(fill: accent)
#show raw: set text(font: "JetBrains Mono")
#set page(width: 210mm, height: 1600mm, margin: (top: 20mm, right: 20mm, bottom: 20mm, left: 20mm), fill: rgb("#ffffff"), header: context include "/master/master/every/header.typ", background: accent-bar)

First.

#style-mono[x]

After0x0.

#block(sticky: true, breakable: false, width: 100%, above: 7pt, below: 7pt)[#style-mono[x]]

After0x1.

#block(width: 60%)[#style-mono[x]]

After0x2.

#align(center)[#set par(justify: false)
#style-mono[x]]

After0x3.

#block(width: 100%, above: 5pt)[#style-mono[#text(fill: rgb("#0e7490"))[x]]]

After0x4.

#style-large[x]

After1x0.

#block(sticky: true, breakable: false, width: 100%, above: 7pt, below: 7pt)[#style-large[x]]

After1x1.

#block(width: 60%)[#style-large[x]]

After1x2.

#align(center)[#set par(justify: false)
#style-large[x]]

After1x3.

#block(width: 100%, above: 5pt)[#style-large[#text(fill: rgb("#0e7490"))[x]]]

After1x4.

#style-small[x]

After2x0.

#block(sticky: true, breakable: false, width: 100%, above: 7pt, below: 7pt)[#style-small[x]]

After2x1.

#block(width: 60%)[#style-small[x]]

After2x2.

#align(center)[#set par(justify: false)
#style-small[x]]

After2x3.

#block(width: 100%, above: 5pt)[#style-small[#text(fill: rgb("#0e7490"))[x]]]

After2x4.

#style-bold[x]

After3x0.

#block(sticky: true, breakable: false, width: 100%, above: 7pt, below: 7pt)[#style-bold[x]]

After3x1.

#block(width: 60%)[#style-bold[x]]

After3x2.

#align(center)[#set par(justify: false)
#style-bold[x]]

After3x3.

#block(width: 100%, above: 5pt)[#style-bold[#text(fill: rgb("#0e7490"))[x]]]

After3x4.

#style-medium-serif[x]

After4x0.

#block(sticky: true, breakable: false, width: 100%, above: 7pt, below: 7pt)[#style-medium-serif[x]]

After4x1.

#block(width: 60%)[#style-medium-serif[x]]

After4x2.

#align(center)[#set par(justify: false)
#style-medium-serif[x]]

After4x3.

#block(width: 100%, above: 5pt)[#style-medium-serif[#text(fill: rgb("#0e7490"))[x]]]

After4x4.

#style-slanted[x]

After5x0.

#block(sticky: true, breakable: false, width: 100%, above: 7pt, below: 7pt)[#style-slanted[x]]

After5x1.

#block(width: 60%)[#style-slanted[x]]

After5x2.

#align(center)[#set par(justify: false)
#style-slanted[x]]

After5x3.

#block(width: 100%, above: 5pt)[#style-slanted[#text(fill: rgb("#0e7490"))[x]]]

After5x4.

#style-red[x]

After6x0.

#block(sticky: true, breakable: false, width: 100%, above: 7pt, below: 7pt)[#style-red[x]]

After6x1.

#block(width: 60%)[#style-red[x]]

After6x2.

#align(center)[#set par(justify: false)
#style-red[x]]

After6x3.

#block(width: 100%, above: 5pt)[#style-red[#text(fill: rgb("#0e7490"))[x]]]

After6x4.

#style-accented[x]

After7x0.

#block(sticky: true, breakable: false, width: 100%, above: 7pt, below: 7pt)[#style-accented[x]]

After7x1.

#block(width: 60%)[#style-accented[x]]

After7x2.

#align(center)[#set par(justify: false)
#style-accented[x]]

After7x3.

#block(width: 100%, above: 5pt)[#style-accented[#text(fill: rgb("#0e7490"))[x]]]

After7x4.

#style-raised[x]

After8x0.

#block(sticky: true, breakable: false, width: 100%, above: 22pt, below: 7pt)[#style-raised[x]]

After8x1.

#block(width: 100%, above: 22pt)[#block(width: 60%)[#style-raised[x]]]

After8x2.

#align(center)[#set par(justify: false)
#style-raised[x]]

After8x3.

#block(width: 100%, above: 5pt)[#style-raised[#text(fill: rgb("#0e7490"))[x]]]

After8x4.

#style-tight[x]

After9x0.

#block(sticky: true, breakable: false, width: 100%, above: 2pt, below: 3.5pt)[#style-tight[x]]

After9x1.

#block(width: 100%, above: 2pt, below: 3.5pt)[#block(width: 60%)[#style-tight[x]]]

After9x2.

#align(center)[#set par(justify: false)
#style-tight[x]]

After9x3.

#block(width: 100%, above: 5pt, below: 3.5pt)[#style-tight[#text(fill: rgb("#0e7490"))[x]]]

After9x4.

#style-legende-longue[x]

After10x0.

#block(sticky: true, breakable: false, width: 100%, above: 18pt, below: 26pt)[#style-legende-longue[x]]

After10x1.

#block(width: 100%, above: 18pt, below: 26pt)[#block(width: 60%)[#style-legende-longue[x]]]

After10x2.

#align(center)[#set par(justify: false)
#style-legende-longue[x]]

After10x3.

#block(width: 100%, above: 5pt, below: 26pt)[#style-legende-longue[#text(fill: rgb("#0e7490"))[x]]]

After10x4.

#style-nothing[x]

After11x0.

#block(sticky: true, breakable: false, width: 100%, above: 7pt, below: 7pt)[#style-nothing[x]]

After11x1.

#block(width: 60%)[#style-nothing[x]]

After11x2.

#align(center)[#set par(justify: false)
#style-nothing[x]]

After11x3.

#block(width: 100%, above: 5pt)[#style-nothing[#text(fill: rgb("#0e7490"))[x]]]

After11x4.

#style-small-print[x]

After12x0.

#block(sticky: true, breakable: false, width: 100%, above: 7pt, below: 7pt)[#style-small-print[x]]

After12x1.

#block(width: 60%)[#style-small-print[x]]

After12x2.

#align(center)[#set par(justify: false)
#style-small-print[x]]

After12x3.

#block(width: 100%, above: 5pt)[#style-small-print[#text(fill: rgb("#0e7490"))[x]]]

After12x4.

#style-small-print-2[x]

After13x0.

#block(sticky: true, breakable: false, width: 100%, above: 7pt, below: 7pt)[#style-small-print-2[x]]

After13x1.

#block(width: 60%)[#style-small-print-2[x]]

After13x2.

#align(center)[#set par(justify: false)
#style-small-print-2[x]]

After13x3.

#block(width: 100%, above: 5pt)[#style-small-print-2[#text(fill: rgb("#0e7490"))[x]]]

After13x4.

#style-text[x]

After14x0.

#block(sticky: true, breakable: false, width: 100%, above: 7pt, below: 7pt)[#style-text[x]]

After14x1.

#block(width: 60%)[#style-text[x]]

After14x2.

#align(center)[#set par(justify: false)
#style-text[x]]

After14x3.

#block(width: 100%, above: 5pt)[#style-text[#text(fill: rgb("#0e7490"))[x]]]

After14x4.

#style-text-2[x]

After15x0.

#block(sticky: true, breakable: false, width: 100%, above: 7pt, below: 7pt)[#style-text-2[x]]

After15x1.

#block(width: 60%)[#style-text-2[x]]

After15x2.

#align(center)[#set par(justify: false)
#style-text-2[x]]

After15x3.

#block(width: 100%, above: 5pt)[#style-text-2[#text(fill: rgb("#0e7490"))[x]]]

After15x4.
