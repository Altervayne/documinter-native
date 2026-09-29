// Fonts: Inter (text), JetBrains Mono (code), New Computer Modern Math (equations).
// Not included: install them, or compile with typst compile --font-path <their folder> doc.typ

#let accent = rgb("#2dcea8")
#let table-rule = color.mix((rgb("#374151"), 20%), (rgb("#ffffff"), 80%), space: rgb)
#let table-ink = rgb("#374151")
#let accent-bar = place(top + left, rect(width: 100%, height: 3pt, fill: accent, stroke: none))
// The body in a box of the given size, at the largest text size down to minimum at which it fits; the box clips
// what still runs past it at the minimum. Named arguments beyond the inset style the box (stroke, fill, radius).
#let shrink-fit(width, height, body, minimum: 8pt, inset: 0pt, ..frame) = context {
  // measure() stops at the last baseline; the last line's descenders hang below it, so they count too.
  let depth(size) = measure(text(size: size, bottom-edge: "descender")[g]).height - measure(text(size: size)[g]).height
  let fits(size) = measure(block(width: width, inset: inset, text(size: size, body))).height + depth(size) <= height
  let size = text.size
  if size > minimum and not fits(size) {
    let low = minimum
    let high = size
    for _ in range(6) {
      let middle = (low + high) / 2
      if fits(middle) { low = middle } else { high = middle }
    }
    size = low
  }
  box(width: width, height: height, inset: inset, clip: true, ..frame, text(size: size, body))
}
// Typst paints in the order it lays out, so an item placed in the flow lies under the text after it. A flow item
// leaves only a marker at its anchor, sticky and of no height: the item, the width and alignment of the container
// it sits in, and its layer. The page draws it on that layer from the marker's position.
#let flow-item-marker(side, dx: 0pt, dy: 0pt, layer: "front", body) = block(sticky: true, below: 0pt, layout(size => [#metadata((layer: layer, width: size.width, align: align.alignment, side: side, dx: dx, dy: dy, body: body)) <flow-item>]))
// The flow items of this page on one layer, each in a block as wide as its container at its marker. A page region
// is laid out centered, so the container's alignment is set again.
#let flow-items(layer) = context {
  let page = here().page()
  for marker in query(<flow-item>) {
    let at = marker.location().position()
    let item = marker.value
    if at.page == page and item.layer == layer {
      place(top + left, dx: at.x, dy: at.y, block(width: item.width, { set align(item.align); place(item.side, dx: item.dx, dy: item.dy, item.body) }))
    }
  }
}
#set text(font: "Inter", fill: rgb("#374151"))
#set document(title: "Doc")
#set heading(numbering: (..nums) => if nums.pos().len() == 1 { numbering("1.", ..nums) })
#show heading.where(level: 1): it => [#v(1.6em, weak: true)#block(width: 100%, inset: (left: 0.75em, bottom: 0.45em), stroke: (left: 3pt + accent, bottom: 0.5pt + rgb("#e5e7eb")))[#text(size: 1.2em, weight: 600, fill: rgb("#111827"))[#if it.numbering != none [#counter(heading).display(it.numbering) ]#it.body]]#v(1em, weak: true)]
#show heading.where(level: 2): it => [#v(1.75em, weak: true)#block[#text(size: 0.95em, weight: 600, fill: rgb("#111827"))[#it.body]]#v(0.6em, weak: true)]
#show heading.where(level: 3): it => [#v(1.25em, weak: true)#block[#text(size: 0.72em, weight: 600, fill: rgb("#6b7280"), tracking: 0.08em)[#upper(it.body)]]#v(0.4em, weak: true)]
#show link: set text(fill: accent)
#show raw: set text(font: "JetBrains Mono")
#set page(paper: "a4", margin: (top: 29mm, right: 20mm, bottom: 25mm, left: 25mm), fill: rgb("#ffffff"), header: context { [Atelier Moreau, running header]; if here().page() == 1 [First page header] else [Following pages header] }, footer: [#context { "Page " + str(counter(page).get().first()) + " of " + str(counter(page).final().first()) }], background: context { accent-bar; [#place(top + left, dx: 18mm, dy: 8mm)[#box[#box(width: 30mm)[LOGO]]]]; if here().page() == 1 [#place(horizon + center, dx: 0mm, dy: 0mm)[#box[#rotate(-30deg, reflow: false)[WATERMARK]]]]; flow-items("behind") }, foreground: context { [#place(bottom + right, dx: -10mm, dy: -8mm)[#box[#context { str(counter(page).get().first()) + " / " + str(counter(page).final().first()) }]]]; if here().page() == 1 [#place(top + left, dx: 110mm, dy: 45mm)[#box[#box(width: 85mm, height: 12mm, clip: true)[Domaine des Aubiers \ Claire Vasseur \ 12 chemin des Aubiers \ 69430 Beaujeu, France]]]

#place(top + left, dx: 110mm, dy: 60mm)[#box[#box(width: 85mm, height: 12mm)[Domaine des Aubiers \ Claire Vasseur \ 12 chemin des Aubiers \ 69430 Beaujeu, France]]]

#place(top + left, dx: 110mm, dy: 75mm)[#box[#shrink-fit(85mm, 12mm)[Domaine des Aubiers \ Claire Vasseur \ 12 chemin des Aubiers]]]

#place(top + left, dx: 110mm, dy: 90mm)[#box[#shrink-fit(85mm, 12mm)[Domaine des Aubiers \ Claire Vasseur \ 12 chemin des Aubiers \ 69430 Beaujeu, France \ Domaine des Aubiers \ Claire Vasseur \ 12 chemin des Aubiers \ 69430 Beaujeu, France]]]

#place(top + left, dx: 110mm, dy: 105mm)[#box[#box(width: 85mm, height: 12mm)[Claire Vasseur]]]] else [#place(top + right, dx: -20mm, dy: 12mm)[#box[COPY]]]; flow-items("front") })
#v(51mm - 29mm)

First line of the flow.

Margin embossed run invoice client design embossed harvest gold colour embossed foil vintage vintage vintage colour invoice estate letter layout margin estate bottle client foil margin panel foil ink harvest embossed proof letter design estate foil layout gold harvest design client order label order gold foil run margin letter ink label client proof layout vintage proof ink embossed cellar run.

Gold client letter paper bottle harvest order colour paper colour order design design paper order harvest order harvest gold press paper run panel invoice order invoice cellar margin vintage letter bottle panel paper colour ink bottle paper ink invoice margin run panel bottle colour gold proof label client foil order estate foil layout foil label design gold print ink cellar.

Ink print paper paper gold bottle panel letter cellar harvest margin bottle embossed estate client letter bottle press order letter bottle client colour cellar margin margin foil design proof layout harvest margin embossed run proof margin harvest ink design proof order press letter bottle harvest panel paper paper margin bottle vintage margin design embossed paper letter press estate letter bottle.

Client embossed print estate cellar colour bottle gold estate proof layout embossed ink harvest margin design ink foil print client paper panel letter order foil press invoice design foil estate margin layout label foil design press ink margin vintage print estate gold proof foil cellar layout label print proof label vintage cellar estate design proof harvest vintage print design client.

Bottle estate design proof bottle press invoice gold colour print ink client vintage layout embossed layout harvest letter vintage embossed letter panel colour foil embossed order label layout bottle estate cellar foil proof cellar letter paper label panel client label cellar ink margin ink run colour paper colour embossed press press order embossed invoice estate design press paper harvest layout.

Margin print order ink panel gold panel estate client margin letter estate letter letter paper panel vintage gold embossed invoice letter panel bottle colour estate harvest paper label bottle paper bottle vintage ink design print bottle client run margin bottle panel paper design print estate run letter colour gold label harvest foil proof invoice harvest label cellar run print letter.

Proof margin estate client order design invoice client panel client paper run press margin estate bottle bottle panel margin cellar label run embossed print estate bottle vintage run panel print paper invoice layout bottle paper order press gold proof layout label panel gold proof foil run gold panel order order bottle paper colour bottle layout colour estate bottle harvest order.

Press cellar design paper layout invoice label run design layout ink margin order bottle print colour run label design press client harvest invoice client client ink letter estate letter foil paper design order margin letter panel press press cellar run print bottle colour design design invoice client order cellar gold margin press embossed estate design design paper invoice estate panel.

Label panel bottle foil cellar paper proof invoice letter cellar press estate paper foil client press print gold run paper embossed press harvest press gold ink print colour print layout design vintage order panel estate ink vintage gold margin label press design margin cellar vintage gold order ink ink foil invoice cellar print margin bottle order ink label layout ink.

Bottle margin colour invoice paper panel label letter estate label label label gold margin letter layout panel proof panel invoice embossed client foil client order paper foil design cellar panel print embossed harvest run cellar panel gold invoice cellar print letter foil panel client proof paper run gold estate estate order harvest press ink colour paper invoice bottle vintage harvest.

Foil label design vintage letter paper estate panel embossed run press layout embossed embossed bottle design harvest foil order harvest colour run layout cellar design print press layout layout colour embossed paper client gold bottle colour ink cellar order print embossed vintage client bottle order harvest colour letter ink harvest invoice layout cellar foil colour gold colour invoice harvest embossed.

#flow-item-marker(right, dx: 20mm, dy: 4mm)[#box[#rotate(-10deg, reflow: false)[#box(width: 44mm, height: 20mm, stroke: 2pt + rgb("#c0392b"), radius: 3mm)[#align(center)[#text(fill: rgb("#c0392b"))[#strong[PAID]]]]]]]

#align(right)[#table(
  columns: (auto, auto),
  stroke: (rest: none, bottom: 0.5pt + table-rule),
  [Subtotal], [16,575.00],
  [Total due], [19,890.00],
)]

Print panel ink gold harvest paper panel harvest embossed paper proof press vintage ink harvest bottle estate print letter bottle order invoice invoice run harvest panel client print layout embossed order bottle design vintage bottle label foil margin panel gold harvest vintage run gold cellar letter gold order cellar vintage panel bottle foil paper print foil panel panel gold proof.

Order paper press letter harvest estate bottle letter letter estate letter colour vintage layout foil gold proof embossed proof ink estate paper invoice ink cellar embossed order print gold vintage colour harvest vintage foil margin bottle client run ink proof ink bottle invoice embossed design design proof panel embossed foil cellar letter vintage harvest letter embossed press label panel print.

Label label paper run client ink cellar client label invoice design colour proof embossed embossed invoice colour cellar layout ink label letter estate cellar label invoice gold order vintage press cellar margin colour paper print client foil estate gold margin print paper embossed layout letter invoice embossed order paper bottle run letter run cellar design run design bottle bottle gold.

Margin ink client client letter paper cellar paper layout press order embossed cellar harvest gold paper cellar foil harvest cellar bottle harvest margin foil layout paper order harvest design design print paper client estate embossed design ink cellar gold margin embossed bottle colour print estate invoice invoice letter design foil print embossed order proof print gold letter estate foil bottle.

Foil paper run vintage design foil invoice print gold design foil bottle foil layout embossed panel print bottle estate cellar estate ink invoice label invoice print label proof colour vintage embossed paper client press colour cellar layout paper gold design cellar invoice harvest press client layout panel order cellar foil run embossed run order layout margin run bottle run client.

Ink invoice letter embossed layout print cellar invoice client paper embossed foil design embossed harvest cellar embossed cellar embossed panel margin cellar ink harvest harvest cellar order layout ink letter label vintage run proof margin bottle layout foil ink estate invoice colour proof gold estate embossed bottle gold run margin margin vintage panel foil colour design client ink layout colour.

Client vintage margin harvest margin paper margin bottle colour proof cellar ink design design foil press letter panel bottle client print gold print vintage ink design proof cellar colour bottle label cellar client colour ink letter bottle label paper embossed paper foil invoice cellar proof invoice ink panel vintage design run paper harvest press proof estate margin label foil proof.

Cellar foil gold ink gold design run paper press proof colour embossed margin paper embossed invoice cellar margin paper vintage harvest label paper paper harvest estate client print order gold harvest harvest proof estate cellar gold bottle bottle margin colour cellar embossed foil margin order ink estate invoice estate client order paper proof vintage embossed gold proof proof press invoice.
