#import "/template.typ": *
#set text(font: "Inter", fill: rgb("#374151"), size: 10.5pt, lang: "fr")
#set par(justify: true)
#show heading: set par(justify: false)
#set document(title: "Lettre de motivation - Atelier Brune")
#show link: set text(fill: accent)
#show raw: set text(font: "JetBrains Mono")
#import "/press.typ": *
#set page(paper: "a4", margin: (top: 20mm, right: 25mm, bottom: 20mm, left: 25mm), fill: rgb("#ffffff"), footer: context include "/master/letter-page/every/footer.typ", foreground: context if here().page() == 1 { include "/master/letter-page/first/foreground.typ" })
#v(90mm - 20mm)

#block(width: 100%, below: 19.84pt)[#align(right)[#set par(justify: false)
#place(block(width: 100%, height: 0pt, clip: true)[#box(width: 0pt)[X]])#hide[#block(width: 100%)[X#metadata(none)] <blk-date>]]]

#block(width: 100%, below: 17.01pt)[#place(block(width: 100%, height: 0pt, clip: true)[#box(width: 0pt)[X]])#hide[#block(width: 100%)[X#metadata(none)] <blk-subject>]]

#block(width: 100%, below: 9.92pt)[Madame, Monsieur,]

#block(width: 100%, below: 9.92pt)[Designer produit depuis six ans, j'accompagne des ateliers et de petites marques dans la conception d'objets du quotidien, du premier croquis à la mise en production. C'est avec un vif intérêt que j'ai découvert votre offre, et je souhaite aujourd'hui rejoindre #field("company")\.]

#block(width: 100%, below: 9.92pt)[Chez Maison Ferrand, j'ai dirigé la refonte d'une gamme de luminaires vendue dans quarante boutiques, en travaillant au plus près des artisans pour tenir les coûts sans rien céder sur la qualité. J'y ai appris à défendre un dessin devant un atelier comme devant un client.]

#block(width: 100%, below: 9.92pt)[Votre manière de travailler le bois et le métal en petites séries me parle tout particulièrement. Je serais heureuse d'en discuter avec vous lors d'un entretien, à la date qui vous conviendra.]

#block(width: 100%, below: 11.34pt)[Je vous prie d'agréer, Madame, Monsieur, l'expression de mes salutations distinguées.]

#block(width: 100%, below: 2.83pt)[#align(left)[#image(bytes("<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"176\" height=\"60\" viewBox=\"0 0 176 60\"><path d=\"M6 42 C 20 8, 34 8, 30 38 S 52 52, 62 26 S 84 14, 92 40 S 120 46, 132 22 S 158 18, 170 34\" fill=\"none\" stroke=\"#1b2a4a\" stroke-width=\"2.4\" stroke-linecap=\"round\"/></svg>"), format: "svg", width: 28%)]]

#block(width: 100%, below: 19.84pt)[Hélène Martin]

#block(width: 100%, below: 0pt)[#emph[Pièce jointe : curriculum vitae]]
