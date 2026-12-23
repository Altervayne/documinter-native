#import "/template.typ": *
#set text(font: "Inter", fill: rgb("#374151"))
#set document(title: "Doc")
#show link: set text(fill: accent)
#show raw: set text(font: "JetBrains Mono")
#import "/press.typ": *
#set page(paper: "a4", margin: (top: 50mm, right: 20mm, bottom: 20mm, left: 20mm), fill: rgb("#ffffff"), header: context include "/master/master/every/header.typ")

Body.
