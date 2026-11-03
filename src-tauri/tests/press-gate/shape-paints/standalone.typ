// Fonts: Inter (text), JetBrains Mono (code), New Computer Modern Math (equations).
// Not included: install them, or compile with typst compile --font-path <their folder> doc.typ

#let accent = rgb("#2dcea8")
#set text(font: "Inter", fill: rgb("#374151"))
#set document(title: "Doc")
#show link: set text(fill: accent)
#show raw: set text(font: "JetBrains Mono")
#set page(paper: "a4", margin: (top: 45mm, right: 25mm, bottom: 50mm, left: 25mm), fill: rgb("#ffffff"), background: [#place(top + left, dx: 0mm, dy: 0mm)[#box[#rect(width: 210mm, height: 30mm, fill: gradient.linear((rgb("#1b365d"), 0%), (rgb("#25527f"), 55%), (rgb("#3f8fb5"), 100%)), stroke: none)]]

#place(top + left, dx: 13.5mm, dy: 2mm)[#box[#ellipse(width: 26mm, height: 26mm, fill: gradient.conic((rgb("#ffffff00"), 0%), (rgb("#ffffff40"), 50%), (rgb("#ffffff00"), 100%), angle: 90deg), stroke: none)]]

#place(top + left, dx: 158mm, dy: 3.5mm)[#box[#box(width: 24mm, height: 22.8mm, polygon(fill: gradient.radial((rgb("#fbe9a8"), 0%), (rgb("#e5b84c"), 60%), (rgb("#b8862b"), 100%)), stroke: 0.75pt + rgb("#fff8e1"), (50%, 0%), (65.45%, 32.92%), (100%, 38.2%), (75%, 63.82%), (80.9%, 100%), (50%, 82.92%), (19.1%, 100%), (25%, 63.82%), (0%, 38.2%), (34.55%, 32.92%)))]]

#place(top + left, dx: 0mm, dy: 30mm)[#box[#rect(width: 9mm, height: 247mm, fill: tiling(size: (2.5mm, 2.5mm))[#place(polygon(fill: rgb("#8fa9c7"), (0%, 0%), (15%, 0%), (0%, 15%)))#place(polygon(fill: rgb("#8fa9c7"), (0%, 85%), (85%, 0%), (100%, 0%), (100%, 15%), (15%, 100%), (0%, 100%)))#place(polygon(fill: rgb("#8fa9c7"), (100%, 85%), (100%, 100%), (85%, 100%)))], stroke: none)]]

#place(top + left, dx: 25mm, dy: 255mm)[#box[#rect(width: 20mm, height: 20mm, fill: tiling(size: (4mm, 4mm))[#place(dx: 30%, dy: 30%, circle(width: 40%, fill: rgb("#1b365d")))], stroke: none)]]

#place(top + left, dx: 50mm, dy: 255mm)[#box[#rect(width: 20mm, height: 20mm, fill: tiling(size: (4mm, 4mm))[#place(polygon(fill: rgb("#1b365d"), (0%, 0%), (100%, 0%), (100%, 10%), (10%, 10%), (10%, 100%), (0%, 100%)))], stroke: none)]]

#place(top + left, dx: 75mm, dy: 255mm)[#box[#rect(width: 20mm, height: 20mm, fill: tiling(size: (4mm, 4mm))[#place(polygon(fill: rgb("#1b365d"), (0%, 0%), (10%, 0%), (50%, 40%), (90%, 0%), (100%, 0%), (100%, 10%), (60%, 50%), (100%, 90%), (100%, 100%), (90%, 100%), (50%, 60%), (10%, 100%), (0%, 100%), (0%, 90%), (40%, 50%), (0%, 10%)))], stroke: none)]]

#place(top + left, dx: 100mm, dy: 255mm)[#box[#rect(width: 20mm, height: 20mm, fill: tiling(size: (4mm, 4mm))[#place(polygon(fill: rgb("#1b365d"), (0%, 0%), (50%, 0%), (50%, 50%), (0%, 50%)))#place(polygon(fill: rgb("#1b365d"), (50%, 50%), (100%, 50%), (100%, 100%), (50%, 100%)))], stroke: none)]]])

Halo stripe color stop tile band stripe seal margin paper stripe gradient halo halo halo paper stop gradient strip seal halo gradient letter tile gradient halo letter gradient color seal stripe stop strip band gradient gradient seal margin seal band tile paper band paper margin gradient color halo strip color band tile stop seal halo stop color stripe margin color.

Margin tile strip tile letter seal paper paper tile paper paper band band tile paper seal paper seal margin stripe tile color letter stop paper stop margin halo halo strip letter letter tile paper color letter tile color stop halo color letter letter paper margin stop band tile gradient paper gradient gradient seal gradient band band margin strip color margin.

Color strip tile tile margin letter letter strip margin seal halo letter stripe gradient tile strip letter stripe paper strip letter tile paper margin halo halo gradient band stop seal seal halo stripe color stop halo seal color band stop paper stripe strip letter seal letter tile tile halo letter halo halo band stripe tile strip stripe gradient strip letter.

Tile stripe strip gradient margin paper letter margin gradient stop seal stripe color seal halo band color gradient strip tile tile letter strip paper gradient stripe stop band gradient gradient halo seal band gradient band stripe color halo halo strip gradient margin stop gradient margin seal band strip stop band halo margin gradient band stop seal halo strip band tile.
