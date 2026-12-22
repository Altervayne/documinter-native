// Fonts: Libertinus Serif, Inter, JetBrains Mono (text), JetBrains Mono (code), New Computer Modern Math (equations).
// Not included: install them, or compile with typst compile --font-path <their folder> doc.typ
// Libertinus Serif needs no file: the official Typst compiler includes it.

#let accent = rgb("#1f5f4f")
#let accent-bar = place(top + left, rect(width: 100%, height: 3pt, fill: accent, stroke: none))
#set text(font: "Libertinus Serif", fill: rgb("#22303c"), size: 10pt, lang: "en", hyphenate: false)
#set par(justify: true, leading: 1.052em, spacing: 8pt)
#show heading: set par(justify: false)
#set document(title: "Doc")
#set heading(numbering: "1.1")
#show heading.where(level: 1): it => [#v(26pt, weak: true)#block(width: 100%)[#text(font: "JetBrains Mono", size: 19pt, weight: 700, fill: rgb("#7f1d1d"), style: "normal")[#if it.numbering != none [#counter(heading).display(it.numbering) ]#it.body]]#v(11pt, weak: true)]
#show heading.where(level: 2): it => [#v(18pt, weak: true)#block(width: 100%, inset: (bottom: 0.45em), stroke: (bottom: 0.5pt + rgb("#e5e7eb")))[#text(font: "Inter", size: 14pt, weight: 400, fill: accent, style: "italic")[#if it.numbering != none [#counter(heading).display(it.numbering) ]#it.body]]#v(5pt, weak: true)]
#show heading.where(level: 3): it => [#v(14pt, weak: true)#block(width: 100%, inset: (bottom: 0.45em), stroke: (bottom: 0.5pt + rgb("#e5e7eb")))[#text(font: "Libertinus Serif", size: 12pt, weight: 600, fill: rgb("#1f2a44"), style: "italic")[#if it.numbering != none [#counter(heading).display(it.numbering) ]#it.body]]#v(3pt, weak: true)]
#show quote.where(block: true): set text(font: "Inter", size: 9pt, weight: 500, fill: rgb("#44506b"))
#show quote.where(block: true): set block(above: 16pt, below: 6pt)
#show quote.where(block: true): it => pad(x: 1.5em, { it.body; let cited = type(it.attribution) == label; let source = if cited { cite(it.attribution, form: "prose") } else { it.attribution }; if source != none { context if cited or measure(source).width > 0pt { align(end, block(above: 0.4em, text(size: 0.85em, fill: rgb("#5b6b73"))[---~#source])) } } })
#show link: set text(fill: accent)
#show raw: set text(font: "JetBrains Mono")
#set page(width: 210mm, height: 900mm, margin: (top: 20mm, right: 20mm, bottom: 20mm, left: 20mm), fill: rgb("#ffffff"), background: accent-bar)

Pitch one \ Pitch two

#block(above: 25pt, below: 12pt)[#set par(justify: false)
#text(font: "Inter", size: 22pt, weight: 500, fill: accent, style: "italic", tracking: -0.02em)[Title mark]]

After 0

= First head

After 1

== Second head

After 2

=== Third head

After 3

#quote(block: true)[Quote mark]

After 4

#block(sticky: true, width: 100%, above: 7pt, below: 11pt)[= Lifted head]

After 5

#block(sticky: true, width: 100%, above: 18pt, below: 9pt)[== Dropped head]

After 6

#block(sticky: true, width: 100%, above: 14pt, below: 3pt)[#block(width: 60%)[=== Narrow head]]

After 7

#block(width: 100%, above: 5pt, below: 6pt)[#quote(block: true)[Lifted quote]]

After 8

#block(width: 100%, above: 16pt, below: 6pt)[#quote(block: true)[Dropped quote]]

After 9

#block(width: 100%, above: 3pt)[Lifted text]

Last text

#quote(block: true, attribution: [Source mark])[Sourced quote]

Long text with enough plain words after it to run past the end of one line of the page and on to the next whatever its size and then a few more words to be sure of it, since a line only shows its justified end when another full line comes after it

#block(above: 25pt, below: 12pt)[#set par(justify: false)
#text(font: "Inter", size: 22pt, weight: 500, fill: accent, style: "italic", tracking: -0.02em)[Long title or so with enough plain words after it to run past the end of one line of the page and on to the next whatever its size and then a few more words to be sure of it, since a line only shows its justified end when another full line comes after it]]

== Long head with enough plain words after it to run past the end of one line of the page and on to the next whatever its size and then a few more words to be sure of it, since a line only shows its justified end when another full line comes after it

#align(left)[#set par(justify: true)
Set text with enough plain words after it to run past the end of one line of the page and on to the next whatever its size and then a few more words to be sure of it, since a line only shows its justified end when another full line comes after it]

#align(left)[#show heading: set par(justify: true)
== Set head with enough plain words after it to run past the end of one line of the page and on to the next whatever its size and then a few more words to be sure of it, since a line only shows its justified end when another full line comes after it]

#align(left)[#set par(justify: false)
Left text with enough plain words after it to run past the end of one line of the page and on to the next whatever its size and then a few more words to be sure of it, since a line only shows its justified end when another full line comes after it]

#block(width: 18%)[Tight internationalization misunderstanding characteristically responsibilities]
