#import "/template.typ": *
#set text(font: "Inter", fill: rgb("#374151"))
#set document(title: "Doc")
#show link: set text(fill: accent)
#show raw: set text(font: "JetBrains Mono")
#set page(paper: "a4", margin: (top: 45mm, right: 25mm, bottom: 50mm, left: 25mm), fill: rgb("#ffffff"), background: context include "/master/letterhead/every/background.typ")

The emblem sits on the page template behind the text. It is drawn from its own file as a vector image, so the panel, the triangle and the disc stay sharp at any zoom and print as paths in the PDF.
