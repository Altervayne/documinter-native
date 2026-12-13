#import "/press.typ": *
#place(top + left, dx: 25mm, dy: 20mm)[#box[#box(width: 72mm)[#place(block(width: 100%, height: 0pt, clip: true)[#box(width: 0pt)[X]])#hide[#block(width: 100%)[X#metadata(none)] <blk-sender>]]] <place-sender-frame>]

#place(top + left, dx: 112mm, dy: 48mm)[#box[#box(width: 74mm)[#field("company") \ À l'attention de #field("contact") \ #field("street") \ #field("city")]] <place-recipient-frame>]