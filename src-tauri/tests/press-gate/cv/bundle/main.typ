#import "/template.typ": *
#set text(font: "Inter", fill: rgb("#374151"), size: 10pt, lang: "fr")
#set document(title: "CV - Camille Martin")
#show link: set text(fill: accent)
#show raw: set text(font: "JetBrains Mono")
#import "/press.typ": *
#set par(justify: true)
#show heading.where(level: 1): set text(size: 24pt, weight: "bold", fill: rgb("#1f2a44"))
#show heading.where(level: 1): set block(above: 0pt, below: 0pt)
#show heading.where(level: 2): set text(size: 12.5pt, weight: "regular", fill: rgb("#44506b"))
#show heading.where(level: 2): set block(above: 0pt, below: 0pt)
#show heading.where(level: 3): it => block(above: 1.1em, below: 0.7em, width: 100%, breakable: false)[
  #set text(size: 13pt, weight: "bold", fill: rgb("#1f2a44"))
  #it.body
  #v(0.15em)
  #line(length: 100%, stroke: 0.5pt + rgb("#1f2a44"))
]

#set page(paper: "a4", margin: (top: 20mm, right: 25mm, bottom: 20mm, left: 25mm), fill: rgb("#ffffff"), footer: context include "/master/cv-page/every/footer.typ", background: context if here().page() == 1 { include "/master/cv-page/first/background.typ" }, foreground: context { include "/master/cv-page/every/foreground.typ"; if here().page() == 1 { include "/master/cv-page/first/foreground.typ" } })
#v(58mm - 20mm)

=== Profil

#block(width: 100%, below: 19.84pt)[#place(block(width: 100%, height: 0pt, clip: true)[#box(width: 0pt)[X]])#hide[#block(width: 100%)[X#metadata(none)] <blk-summary>]]

=== Expérience

#block(width: 100%, below: 4.25pt)[#place(block(width: 100%, height: 0pt, clip: true)[#box(width: 0pt)[X]])#hide[#block(width: 100%)[X#metadata(none)] <blk-job1>]]

#block(width: 100%, below: 14.17pt)[#place(block(width: 100%, height: 0pt, clip: true)[#list(marker: [•], [#box(width: 0pt)[X]])])#hide[#list(marker: [•], [#block(width: 100%)[X#metadata(none)] <blk-job1-items>])]]

#block(width: 100%, below: 4.25pt)[#place(block(width: 100%, height: 0pt, clip: true)[#box(width: 0pt)[X]])#hide[#block(width: 100%)[X#metadata(none)] <blk-job2>]]

#block(width: 100%, below: 19.84pt)[#place(block(width: 100%, height: 0pt, clip: true)[#list(marker: [•], [#box(width: 0pt)[X]])])#hide[#list(marker: [•], [#block(width: 100%)[X#metadata(none)] <blk-job2-items>])]]

=== Formation

#block(width: 100%, below: 19.84pt)[#place(block(width: 100%, height: 0pt, clip: true)[#list(marker: [•], [#box(width: 0pt)[X]])])#hide[#list(marker: [•], [#block(width: 100%)[X#metadata(none)] <blk-education-items>])]]

=== Compétences

#block(width: 100%, below: 19.84pt)[#place(block(width: 100%, height: 0pt, clip: true)[#list(marker: [•], [#box(width: 0pt)[X]])])#hide[#list(marker: [•], [#block(width: 100%)[X#metadata(none)] <blk-skill-items>])]]

=== Portfolio

#block(width: 100%, below: 0pt)[#place(block(width: 100%, height: 0pt, clip: true)[#box(width: 0pt)[X]])#hide[#block(width: 100%)[X#metadata(none)] <blk-portfolio>]]
