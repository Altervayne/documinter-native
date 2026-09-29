#import "/template.typ": *
#set text(font: "Inter", fill: rgb("#374151"))
#set document(title: "Doc")
#set heading(numbering: (..nums) => if nums.pos().len() == 1 { numbering("1.", ..nums) })
#show heading.where(level: 1): it => [#v(1.6em, weak: true)#block(width: 100%, inset: (left: 0.75em, bottom: 0.45em), stroke: (left: 3pt + accent, bottom: 0.5pt + rgb("#e5e7eb")))[#text(size: 1.2em, weight: 600, fill: rgb("#111827"))[#if it.numbering != none [#counter(heading).display(it.numbering) ]#it.body]]#v(1em, weak: true)]
#show heading.where(level: 2): it => [#v(1.75em, weak: true)#block[#text(size: 0.95em, weight: 600, fill: rgb("#111827"))[#it.body]]#v(0.6em, weak: true)]
#show heading.where(level: 3): it => [#v(1.25em, weak: true)#block[#text(size: 0.72em, weight: 600, fill: rgb("#6b7280"), tracking: 0.08em)[#upper(it.body)]]#v(0.4em, weak: true)]
#show link: set text(fill: accent)
#show raw: set text(font: "JetBrains Mono")
#set page(paper: "a4", margin: (top: 20mm, right: 20mm, bottom: 20mm, left: 20mm), fill: rgb("#ffffff"), background: { accent-bar; flow-items("behind") }, foreground: flow-items("front"))

Opening line on the portrait page.

#set page(paper: "a4", margin: (top: 20mm, right: 20mm, bottom: 20mm, left: 20mm), fill: rgb("#ffffff"), flipped: true, background: { accent-bar; flow-items("behind") }, foreground: context { include "/master/landscape/every/foreground.typ"; flow-items("front") })

#flow-item-marker(left, dx: 10mm, dy: 0mm)[#box[#box(width: 90mm, height: 24mm, fill: rgb("#ff0000"))[LATE]] <place-late>]

Proof design foil layout letter press margin print harvest gold margin gold ink client harvest panel proof harvest foil run gold letter gold cellar foil gold panel client letter label proof colour layout letter run invoice layout estate run harvest paper design paper invoice embossed harvest foil harvest layout press foil print run label press panel bottle margin proof design label layout layout estate colour embossed estate paper ink gold run panel paper order foil margin label harvest estate cellar embossed estate paper gold embossed paper vintage design embossed layout.

#flow-item-marker(left, dx: 10mm, dy: 0mm, layer: "behind")[#box[#box(width: 90mm, height: 24mm, fill: rgb("#ff0000"))[UNDER]] <place-under>]

Press colour vintage colour ink letter gold colour estate panel cellar client order client paper run proof panel order harvest layout foil gold proof run order letter panel press client paper design order gold foil client run ink cellar proof panel colour vintage margin order run letter panel foil client press order bottle press estate print press gold cellar letter bottle ink vintage foil invoice run label colour proof paper print vintage vintage vintage press vintage embossed ink panel invoice layout ink foil cellar proof ink vintage foil paper margin.
