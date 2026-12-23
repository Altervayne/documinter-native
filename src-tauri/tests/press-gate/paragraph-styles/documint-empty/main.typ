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

#style-mono[#place(block(width: 100%, height: 0pt, clip: true)[#box(width: 0pt)[X]])#hide[#block(width: 100%)[X#metadata(none)] <blk-styled-0-bare>]]

After0x0.

#block(sticky: true, breakable: false, width: 100%, above: 7pt, below: 7pt)[#style-mono[#place(block(width: 100%, height: 0pt, clip: true)[#box(width: 0pt)[X]])#hide[#block(width: 100%)[X#metadata(none)] <blk-styled-0-kept>]]]

After0x1.

#block(width: 60%)[#style-mono[#place(block(width: 100%, height: 0pt, clip: true)[#box(width: 0pt)[X]])#hide[#block(width: 100%)[X#metadata(none)] <blk-styled-0-narrow>]]]

After0x2.

#align(center)[#set par(justify: false)
#style-mono[#place(block(width: 100%, height: 0pt, clip: true)[#box(width: 0pt)[X]])#hide[#block(width: 100%)[X#metadata(none)] <blk-styled-0-centered>]]]

After0x3.

#block(width: 100%, above: 5pt)[#style-mono[#place(block(width: 100%, height: 0pt, clip: true)[#text(fill: rgb("#0e7490"))[#box(width: 0pt)[X]]])#hide[#block(width: 100%)[#text(fill: rgb("#0e7490"))[X]#metadata(none)] <blk-styled-0-own>]]]

After0x4.

#style-large[#place(block(width: 100%, height: 0pt, clip: true)[#box(width: 0pt)[X]])#hide[#block(width: 100%)[X#metadata(none)] <blk-styled-1-bare>]]

After1x0.

#block(sticky: true, breakable: false, width: 100%, above: 7pt, below: 7pt)[#style-large[#place(block(width: 100%, height: 0pt, clip: true)[#box(width: 0pt)[X]])#hide[#block(width: 100%)[X#metadata(none)] <blk-styled-1-kept>]]]

After1x1.

#block(width: 60%)[#style-large[#place(block(width: 100%, height: 0pt, clip: true)[#box(width: 0pt)[X]])#hide[#block(width: 100%)[X#metadata(none)] <blk-styled-1-narrow>]]]

After1x2.

#align(center)[#set par(justify: false)
#style-large[#place(block(width: 100%, height: 0pt, clip: true)[#box(width: 0pt)[X]])#hide[#block(width: 100%)[X#metadata(none)] <blk-styled-1-centered>]]]

After1x3.

#block(width: 100%, above: 5pt)[#style-large[#place(block(width: 100%, height: 0pt, clip: true)[#text(fill: rgb("#0e7490"))[#box(width: 0pt)[X]]])#hide[#block(width: 100%)[#text(fill: rgb("#0e7490"))[X]#metadata(none)] <blk-styled-1-own>]]]

After1x4.

#style-small[#place(block(width: 100%, height: 0pt, clip: true)[#box(width: 0pt)[X]])#hide[#block(width: 100%)[X#metadata(none)] <blk-styled-2-bare>]]

After2x0.

#block(sticky: true, breakable: false, width: 100%, above: 7pt, below: 7pt)[#style-small[#place(block(width: 100%, height: 0pt, clip: true)[#box(width: 0pt)[X]])#hide[#block(width: 100%)[X#metadata(none)] <blk-styled-2-kept>]]]

After2x1.

#block(width: 60%)[#style-small[#place(block(width: 100%, height: 0pt, clip: true)[#box(width: 0pt)[X]])#hide[#block(width: 100%)[X#metadata(none)] <blk-styled-2-narrow>]]]

After2x2.

#align(center)[#set par(justify: false)
#style-small[#place(block(width: 100%, height: 0pt, clip: true)[#box(width: 0pt)[X]])#hide[#block(width: 100%)[X#metadata(none)] <blk-styled-2-centered>]]]

After2x3.

#block(width: 100%, above: 5pt)[#style-small[#place(block(width: 100%, height: 0pt, clip: true)[#text(fill: rgb("#0e7490"))[#box(width: 0pt)[X]]])#hide[#block(width: 100%)[#text(fill: rgb("#0e7490"))[X]#metadata(none)] <blk-styled-2-own>]]]

After2x4.

#style-bold[#place(block(width: 100%, height: 0pt, clip: true)[#box(width: 0pt)[X]])#hide[#block(width: 100%)[X#metadata(none)] <blk-styled-3-bare>]]

After3x0.

#block(sticky: true, breakable: false, width: 100%, above: 7pt, below: 7pt)[#style-bold[#place(block(width: 100%, height: 0pt, clip: true)[#box(width: 0pt)[X]])#hide[#block(width: 100%)[X#metadata(none)] <blk-styled-3-kept>]]]

After3x1.

#block(width: 60%)[#style-bold[#place(block(width: 100%, height: 0pt, clip: true)[#box(width: 0pt)[X]])#hide[#block(width: 100%)[X#metadata(none)] <blk-styled-3-narrow>]]]

After3x2.

#align(center)[#set par(justify: false)
#style-bold[#place(block(width: 100%, height: 0pt, clip: true)[#box(width: 0pt)[X]])#hide[#block(width: 100%)[X#metadata(none)] <blk-styled-3-centered>]]]

After3x3.

#block(width: 100%, above: 5pt)[#style-bold[#place(block(width: 100%, height: 0pt, clip: true)[#text(fill: rgb("#0e7490"))[#box(width: 0pt)[X]]])#hide[#block(width: 100%)[#text(fill: rgb("#0e7490"))[X]#metadata(none)] <blk-styled-3-own>]]]

After3x4.

#style-medium-serif[#place(block(width: 100%, height: 0pt, clip: true)[#box(width: 0pt)[X]])#hide[#block(width: 100%)[X#metadata(none)] <blk-styled-4-bare>]]

After4x0.

#block(sticky: true, breakable: false, width: 100%, above: 7pt, below: 7pt)[#style-medium-serif[#place(block(width: 100%, height: 0pt, clip: true)[#box(width: 0pt)[X]])#hide[#block(width: 100%)[X#metadata(none)] <blk-styled-4-kept>]]]

After4x1.

#block(width: 60%)[#style-medium-serif[#place(block(width: 100%, height: 0pt, clip: true)[#box(width: 0pt)[X]])#hide[#block(width: 100%)[X#metadata(none)] <blk-styled-4-narrow>]]]

After4x2.

#align(center)[#set par(justify: false)
#style-medium-serif[#place(block(width: 100%, height: 0pt, clip: true)[#box(width: 0pt)[X]])#hide[#block(width: 100%)[X#metadata(none)] <blk-styled-4-centered>]]]

After4x3.

#block(width: 100%, above: 5pt)[#style-medium-serif[#place(block(width: 100%, height: 0pt, clip: true)[#text(fill: rgb("#0e7490"))[#box(width: 0pt)[X]]])#hide[#block(width: 100%)[#text(fill: rgb("#0e7490"))[X]#metadata(none)] <blk-styled-4-own>]]]

After4x4.

#style-slanted[#place(block(width: 100%, height: 0pt, clip: true)[#box(width: 0pt)[X]])#hide[#block(width: 100%)[X#metadata(none)] <blk-styled-5-bare>]]

After5x0.

#block(sticky: true, breakable: false, width: 100%, above: 7pt, below: 7pt)[#style-slanted[#place(block(width: 100%, height: 0pt, clip: true)[#box(width: 0pt)[X]])#hide[#block(width: 100%)[X#metadata(none)] <blk-styled-5-kept>]]]

After5x1.

#block(width: 60%)[#style-slanted[#place(block(width: 100%, height: 0pt, clip: true)[#box(width: 0pt)[X]])#hide[#block(width: 100%)[X#metadata(none)] <blk-styled-5-narrow>]]]

After5x2.

#align(center)[#set par(justify: false)
#style-slanted[#place(block(width: 100%, height: 0pt, clip: true)[#box(width: 0pt)[X]])#hide[#block(width: 100%)[X#metadata(none)] <blk-styled-5-centered>]]]

After5x3.

#block(width: 100%, above: 5pt)[#style-slanted[#place(block(width: 100%, height: 0pt, clip: true)[#text(fill: rgb("#0e7490"))[#box(width: 0pt)[X]]])#hide[#block(width: 100%)[#text(fill: rgb("#0e7490"))[X]#metadata(none)] <blk-styled-5-own>]]]

After5x4.

#style-red[#place(block(width: 100%, height: 0pt, clip: true)[#box(width: 0pt)[X]])#hide[#block(width: 100%)[X#metadata(none)] <blk-styled-6-bare>]]

After6x0.

#block(sticky: true, breakable: false, width: 100%, above: 7pt, below: 7pt)[#style-red[#place(block(width: 100%, height: 0pt, clip: true)[#box(width: 0pt)[X]])#hide[#block(width: 100%)[X#metadata(none)] <blk-styled-6-kept>]]]

After6x1.

#block(width: 60%)[#style-red[#place(block(width: 100%, height: 0pt, clip: true)[#box(width: 0pt)[X]])#hide[#block(width: 100%)[X#metadata(none)] <blk-styled-6-narrow>]]]

After6x2.

#align(center)[#set par(justify: false)
#style-red[#place(block(width: 100%, height: 0pt, clip: true)[#box(width: 0pt)[X]])#hide[#block(width: 100%)[X#metadata(none)] <blk-styled-6-centered>]]]

After6x3.

#block(width: 100%, above: 5pt)[#style-red[#place(block(width: 100%, height: 0pt, clip: true)[#text(fill: rgb("#0e7490"))[#box(width: 0pt)[X]]])#hide[#block(width: 100%)[#text(fill: rgb("#0e7490"))[X]#metadata(none)] <blk-styled-6-own>]]]

After6x4.

#style-accented[#place(block(width: 100%, height: 0pt, clip: true)[#box(width: 0pt)[X]])#hide[#block(width: 100%)[X#metadata(none)] <blk-styled-7-bare>]]

After7x0.

#block(sticky: true, breakable: false, width: 100%, above: 7pt, below: 7pt)[#style-accented[#place(block(width: 100%, height: 0pt, clip: true)[#box(width: 0pt)[X]])#hide[#block(width: 100%)[X#metadata(none)] <blk-styled-7-kept>]]]

After7x1.

#block(width: 60%)[#style-accented[#place(block(width: 100%, height: 0pt, clip: true)[#box(width: 0pt)[X]])#hide[#block(width: 100%)[X#metadata(none)] <blk-styled-7-narrow>]]]

After7x2.

#align(center)[#set par(justify: false)
#style-accented[#place(block(width: 100%, height: 0pt, clip: true)[#box(width: 0pt)[X]])#hide[#block(width: 100%)[X#metadata(none)] <blk-styled-7-centered>]]]

After7x3.

#block(width: 100%, above: 5pt)[#style-accented[#place(block(width: 100%, height: 0pt, clip: true)[#text(fill: rgb("#0e7490"))[#box(width: 0pt)[X]]])#hide[#block(width: 100%)[#text(fill: rgb("#0e7490"))[X]#metadata(none)] <blk-styled-7-own>]]]

After7x4.

#style-raised[#place(block(width: 100%, height: 0pt, clip: true)[#box(width: 0pt)[X]])#hide[#block(width: 100%)[X#metadata(none)] <blk-styled-8-bare>]]

After8x0.

#block(sticky: true, breakable: false, width: 100%, above: 22pt, below: 7pt)[#style-raised[#place(block(width: 100%, height: 0pt, clip: true)[#box(width: 0pt)[X]])#hide[#block(width: 100%)[X#metadata(none)] <blk-styled-8-kept>]]]

After8x1.

#block(width: 100%, above: 22pt)[#block(width: 60%)[#style-raised[#place(block(width: 100%, height: 0pt, clip: true)[#box(width: 0pt)[X]])#hide[#block(width: 100%)[X#metadata(none)] <blk-styled-8-narrow>]]]]

After8x2.

#align(center)[#set par(justify: false)
#style-raised[#place(block(width: 100%, height: 0pt, clip: true)[#box(width: 0pt)[X]])#hide[#block(width: 100%)[X#metadata(none)] <blk-styled-8-centered>]]]

After8x3.

#block(width: 100%, above: 5pt)[#style-raised[#place(block(width: 100%, height: 0pt, clip: true)[#text(fill: rgb("#0e7490"))[#box(width: 0pt)[X]]])#hide[#block(width: 100%)[#text(fill: rgb("#0e7490"))[X]#metadata(none)] <blk-styled-8-own>]]]

After8x4.

#style-tight[#place(block(width: 100%, height: 0pt, clip: true)[#box(width: 0pt)[X]])#hide[#block(width: 100%)[X#metadata(none)] <blk-styled-9-bare>]]

After9x0.

#block(sticky: true, breakable: false, width: 100%, above: 2pt, below: 3.5pt)[#style-tight[#place(block(width: 100%, height: 0pt, clip: true)[#box(width: 0pt)[X]])#hide[#block(width: 100%)[X#metadata(none)] <blk-styled-9-kept>]]]

After9x1.

#block(width: 100%, above: 2pt, below: 3.5pt)[#block(width: 60%)[#style-tight[#place(block(width: 100%, height: 0pt, clip: true)[#box(width: 0pt)[X]])#hide[#block(width: 100%)[X#metadata(none)] <blk-styled-9-narrow>]]]]

After9x2.

#align(center)[#set par(justify: false)
#style-tight[#place(block(width: 100%, height: 0pt, clip: true)[#box(width: 0pt)[X]])#hide[#block(width: 100%)[X#metadata(none)] <blk-styled-9-centered>]]]

After9x3.

#block(width: 100%, above: 5pt, below: 3.5pt)[#style-tight[#place(block(width: 100%, height: 0pt, clip: true)[#text(fill: rgb("#0e7490"))[#box(width: 0pt)[X]]])#hide[#block(width: 100%)[#text(fill: rgb("#0e7490"))[X]#metadata(none)] <blk-styled-9-own>]]]

After9x4.

#style-legende-longue[#place(block(width: 100%, height: 0pt, clip: true)[#box(width: 0pt)[X]])#hide[#block(width: 100%)[X#metadata(none)] <blk-styled-10-bare>]]

After10x0.

#block(sticky: true, breakable: false, width: 100%, above: 18pt, below: 26pt)[#style-legende-longue[#place(block(width: 100%, height: 0pt, clip: true)[#box(width: 0pt)[X]])#hide[#block(width: 100%)[X#metadata(none)] <blk-styled-10-kept>]]]

After10x1.

#block(width: 100%, above: 18pt, below: 26pt)[#block(width: 60%)[#style-legende-longue[#place(block(width: 100%, height: 0pt, clip: true)[#box(width: 0pt)[X]])#hide[#block(width: 100%)[X#metadata(none)] <blk-styled-10-narrow>]]]]

After10x2.

#align(center)[#set par(justify: false)
#style-legende-longue[#place(block(width: 100%, height: 0pt, clip: true)[#box(width: 0pt)[X]])#hide[#block(width: 100%)[X#metadata(none)] <blk-styled-10-centered>]]]

After10x3.

#block(width: 100%, above: 5pt, below: 26pt)[#style-legende-longue[#place(block(width: 100%, height: 0pt, clip: true)[#text(fill: rgb("#0e7490"))[#box(width: 0pt)[X]]])#hide[#block(width: 100%)[#text(fill: rgb("#0e7490"))[X]#metadata(none)] <blk-styled-10-own>]]]

After10x4.

#style-nothing[#place(block(width: 100%, height: 0pt, clip: true)[#box(width: 0pt)[X]])#hide[#block(width: 100%)[X#metadata(none)] <blk-styled-11-bare>]]

After11x0.

#block(sticky: true, breakable: false, width: 100%, above: 7pt, below: 7pt)[#style-nothing[#place(block(width: 100%, height: 0pt, clip: true)[#box(width: 0pt)[X]])#hide[#block(width: 100%)[X#metadata(none)] <blk-styled-11-kept>]]]

After11x1.

#block(width: 60%)[#style-nothing[#place(block(width: 100%, height: 0pt, clip: true)[#box(width: 0pt)[X]])#hide[#block(width: 100%)[X#metadata(none)] <blk-styled-11-narrow>]]]

After11x2.

#align(center)[#set par(justify: false)
#style-nothing[#place(block(width: 100%, height: 0pt, clip: true)[#box(width: 0pt)[X]])#hide[#block(width: 100%)[X#metadata(none)] <blk-styled-11-centered>]]]

After11x3.

#block(width: 100%, above: 5pt)[#style-nothing[#place(block(width: 100%, height: 0pt, clip: true)[#text(fill: rgb("#0e7490"))[#box(width: 0pt)[X]]])#hide[#block(width: 100%)[#text(fill: rgb("#0e7490"))[X]#metadata(none)] <blk-styled-11-own>]]]

After11x4.

#style-small-print[#place(block(width: 100%, height: 0pt, clip: true)[#box(width: 0pt)[X]])#hide[#block(width: 100%)[X#metadata(none)] <blk-styled-12-bare>]]

After12x0.

#block(sticky: true, breakable: false, width: 100%, above: 7pt, below: 7pt)[#style-small-print[#place(block(width: 100%, height: 0pt, clip: true)[#box(width: 0pt)[X]])#hide[#block(width: 100%)[X#metadata(none)] <blk-styled-12-kept>]]]

After12x1.

#block(width: 60%)[#style-small-print[#place(block(width: 100%, height: 0pt, clip: true)[#box(width: 0pt)[X]])#hide[#block(width: 100%)[X#metadata(none)] <blk-styled-12-narrow>]]]

After12x2.

#align(center)[#set par(justify: false)
#style-small-print[#place(block(width: 100%, height: 0pt, clip: true)[#box(width: 0pt)[X]])#hide[#block(width: 100%)[X#metadata(none)] <blk-styled-12-centered>]]]

After12x3.

#block(width: 100%, above: 5pt)[#style-small-print[#place(block(width: 100%, height: 0pt, clip: true)[#text(fill: rgb("#0e7490"))[#box(width: 0pt)[X]]])#hide[#block(width: 100%)[#text(fill: rgb("#0e7490"))[X]#metadata(none)] <blk-styled-12-own>]]]

After12x4.

#style-small-print-2[#place(block(width: 100%, height: 0pt, clip: true)[#box(width: 0pt)[X]])#hide[#block(width: 100%)[X#metadata(none)] <blk-styled-13-bare>]]

After13x0.

#block(sticky: true, breakable: false, width: 100%, above: 7pt, below: 7pt)[#style-small-print-2[#place(block(width: 100%, height: 0pt, clip: true)[#box(width: 0pt)[X]])#hide[#block(width: 100%)[X#metadata(none)] <blk-styled-13-kept>]]]

After13x1.

#block(width: 60%)[#style-small-print-2[#place(block(width: 100%, height: 0pt, clip: true)[#box(width: 0pt)[X]])#hide[#block(width: 100%)[X#metadata(none)] <blk-styled-13-narrow>]]]

After13x2.

#align(center)[#set par(justify: false)
#style-small-print-2[#place(block(width: 100%, height: 0pt, clip: true)[#box(width: 0pt)[X]])#hide[#block(width: 100%)[X#metadata(none)] <blk-styled-13-centered>]]]

After13x3.

#block(width: 100%, above: 5pt)[#style-small-print-2[#place(block(width: 100%, height: 0pt, clip: true)[#text(fill: rgb("#0e7490"))[#box(width: 0pt)[X]]])#hide[#block(width: 100%)[#text(fill: rgb("#0e7490"))[X]#metadata(none)] <blk-styled-13-own>]]]

After13x4.

#style-text[#place(block(width: 100%, height: 0pt, clip: true)[#box(width: 0pt)[X]])#hide[#block(width: 100%)[X#metadata(none)] <blk-styled-14-bare>]]

After14x0.

#block(sticky: true, breakable: false, width: 100%, above: 7pt, below: 7pt)[#style-text[#place(block(width: 100%, height: 0pt, clip: true)[#box(width: 0pt)[X]])#hide[#block(width: 100%)[X#metadata(none)] <blk-styled-14-kept>]]]

After14x1.

#block(width: 60%)[#style-text[#place(block(width: 100%, height: 0pt, clip: true)[#box(width: 0pt)[X]])#hide[#block(width: 100%)[X#metadata(none)] <blk-styled-14-narrow>]]]

After14x2.

#align(center)[#set par(justify: false)
#style-text[#place(block(width: 100%, height: 0pt, clip: true)[#box(width: 0pt)[X]])#hide[#block(width: 100%)[X#metadata(none)] <blk-styled-14-centered>]]]

After14x3.

#block(width: 100%, above: 5pt)[#style-text[#place(block(width: 100%, height: 0pt, clip: true)[#text(fill: rgb("#0e7490"))[#box(width: 0pt)[X]]])#hide[#block(width: 100%)[#text(fill: rgb("#0e7490"))[X]#metadata(none)] <blk-styled-14-own>]]]

After14x4.

#style-text-2[#place(block(width: 100%, height: 0pt, clip: true)[#box(width: 0pt)[X]])#hide[#block(width: 100%)[X#metadata(none)] <blk-styled-15-bare>]]

After15x0.

#block(sticky: true, breakable: false, width: 100%, above: 7pt, below: 7pt)[#style-text-2[#place(block(width: 100%, height: 0pt, clip: true)[#box(width: 0pt)[X]])#hide[#block(width: 100%)[X#metadata(none)] <blk-styled-15-kept>]]]

After15x1.

#block(width: 60%)[#style-text-2[#place(block(width: 100%, height: 0pt, clip: true)[#box(width: 0pt)[X]])#hide[#block(width: 100%)[X#metadata(none)] <blk-styled-15-narrow>]]]

After15x2.

#align(center)[#set par(justify: false)
#style-text-2[#place(block(width: 100%, height: 0pt, clip: true)[#box(width: 0pt)[X]])#hide[#block(width: 100%)[X#metadata(none)] <blk-styled-15-centered>]]]

After15x3.

#block(width: 100%, above: 5pt)[#style-text-2[#place(block(width: 100%, height: 0pt, clip: true)[#text(fill: rgb("#0e7490"))[#box(width: 0pt)[X]]])#hide[#block(width: 100%)[#text(fill: rgb("#0e7490"))[X]#metadata(none)] <blk-styled-15-own>]]]

After15x4.
