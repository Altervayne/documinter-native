#import "/press.typ": *
#place(top + left, dx: 25mm, dy: 12.5mm)[#box[#box(width: 160mm)[= #field("full_name")]] <place-cv-name-frame>]

#place(top + left, dx: 25mm, dy: 26.5mm)[#box[#box(width: 160mm)[== #field("job_title")]] <place-cv-title-frame>]

#place(top + left, dx: 25mm, dy: 34.5mm)[#box[#box(width: 160mm)[#text(fill: rgb("#44506b"))[#field("email")]#text(fill: rgb("#44506b"))[ · ]#text(fill: rgb("#44506b"))[#field("phone")]#text(fill: rgb("#44506b"))[ · ]#text(fill: rgb("#44506b"))[#field("city")]]] <place-cv-contact-frame>]