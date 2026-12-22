// Fonts: Libertinus Serif (text), JetBrains Mono (code), New Computer Modern Math (equations).
// Not included: install them, or compile with typst compile --font-path <their folder> doc.typ
// Libertinus Serif needs no file: the official Typst compiler includes it.

#let accent = rgb("#2dcea8")
#let accent-bar = place(top + left, rect(width: 100%, height: 3pt, fill: accent, stroke: none))
#set text(font: "Libertinus Serif", fill: rgb("#22303c"), size: 10pt, lang: "en", hyphenate: false)
#set par(justify: true, leading: 1.052em, spacing: 8pt)
#show heading: set par(justify: false)
#set document(title: "Doc")
#show heading.where(level: 1): it => [#v(1.6em, weak: true)#block(width: 100%, inset: (left: 0.75em, bottom: 0.45em), stroke: (left: 3pt + accent, bottom: 0.5pt + rgb("#e5e7eb")))[#text(size: 1.2em, weight: 600, fill: rgb("#111827"))[#if it.numbering != none [#counter(heading).display(it.numbering) ]#it.body]]#v(1em, weak: true)]
#show heading.where(level: 2): it => [#v(1.75em, weak: true)#block[#text(size: 0.95em, weight: 600, fill: rgb("#111827"))[#it.body]]#v(0.6em, weak: true)]
#show heading.where(level: 3): it => [#v(1.25em, weak: true)#block[#text(size: 0.72em, weight: 600, fill: rgb("#6b7280"), tracking: 0.08em)[#upper(it.body)]]#v(0.4em, weak: true)]
#show quote.where(block: true): it => pad(x: 1.5em, { emph(it.body); let cited = type(it.attribution) == label; let source = if cited { cite(it.attribution, form: "prose") } else { it.attribution }; if source != none { context if cited or measure(source).width > 0pt { align(end, block(above: 0.4em, text(size: 0.85em, fill: rgb("#5b6b73"))[---~#source])) } } })
#show link: set text(fill: accent)
#show raw: set text(font: "JetBrains Mono")
#set page(width: 210mm, height: 900mm, margin: (top: 20mm, right: 20mm, bottom: 20mm, left: 20mm), fill: rgb("#ffffff"), background: accent-bar)

Pitch one \ Pitch two

#block(below: 0.6em)[#set par(justify: false)
#text(size: 1.9em, weight: 700, fill: rgb("#111827"), tracking: -0.02em)[Title mark]]

After 0

= First head

After 1

== Second head

After 2

=== Third head

After 3

#quote(block: true)[Quote mark]

After 4

#block(sticky: true, width: 100%, above: 7pt)[= Lifted head]

After 5

#block(sticky: true, width: 100%, below: 9pt)[== Dropped head]

After 6

#block(sticky: true, width: 60%)[=== Narrow head]

After 7

#block(width: 100%, above: 5pt)[#quote(block: true)[Lifted quote]]

After 8

#block(width: 100%, below: 6pt)[#quote(block: true)[Dropped quote]]

After 9

#block(width: 100%, above: 3pt)[Lifted text]

Last text

#quote(block: true, attribution: [Source mark])[Sourced quote]

Long text with enough plain words after it to run past the end of one line of the page and on to the next whatever its size and then a few more words to be sure of it, since a line only shows its justified end when another full line comes after it

#block(below: 0.6em)[#set par(justify: false)
#text(size: 1.9em, weight: 700, fill: rgb("#111827"), tracking: -0.02em)[Long title or so with enough plain words after it to run past the end of one line of the page and on to the next whatever its size and then a few more words to be sure of it, since a line only shows its justified end when another full line comes after it]]

== Long head with enough plain words after it to run past the end of one line of the page and on to the next whatever its size and then a few more words to be sure of it, since a line only shows its justified end when another full line comes after it

#align(left)[#set par(justify: true)
Set text with enough plain words after it to run past the end of one line of the page and on to the next whatever its size and then a few more words to be sure of it, since a line only shows its justified end when another full line comes after it]

#align(left)[#show heading: set par(justify: true)
== Set head with enough plain words after it to run past the end of one line of the page and on to the next whatever its size and then a few more words to be sure of it, since a line only shows its justified end when another full line comes after it]

#align(left)[#set par(justify: false)
Left text with enough plain words after it to run past the end of one line of the page and on to the next whatever its size and then a few more words to be sure of it, since a line only shows its justified end when another full line comes after it]

#block(width: 18%)[Tight internationalization misunderstanding characteristically responsibilities]
