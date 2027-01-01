"""Compiles the Press gate exports (src-tauri/tests/press-gate/) with the official Typst 0.15.1 binary, outside the
app, and checks what it prints: exit codes and warnings, the text and links of each PDF, and the pixels of rendered
pages. Each check's name starts with the letter of its group and a number:
  K   the invoice in English and French (K4, K15 and K16 are not covered here)
  R   repeating groups, and the colors and images read from data
  T   nested repeats        Q   quotes              S   shapes and imported drawings
  G   letter and CV         W   raw blocks          F   serif documents
  Y   styles                D   dividers            C   captions            O   tables of contents

    py scripts/stock-typst-check.py

The binary is the one TYPST names, else `typst` on the PATH, else the install path set below. It also needs
pdftotext on the PATH and Pillow. Every file is written to documinter-stock-run in the temp folder."""
import json, os, re, shutil, subprocess, sys, zlib

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TYPST = (os.environ.get("TYPST") or shutil.which("typst")
         or r"C:\My Files\Programs\Typst\typst-x86_64-pc-windows-msvc\typst.exe")
WORK = os.path.join(os.environ.get("TEMP", "."), "documinter-stock-run")
FONTS = ["Inter[opsz,wght].ttf", "Inter-Italic[opsz,wght].ttf", "Inter-OFL.txt", "JetBrainsMono[wght].ttf", "JetBrainsMono-OFL.txt"]

results = []
def check(name, ok, detail=""):
    results.append((name, ok, detail))

def compile_pdf(folder, source, output, data=None):
    args = [TYPST, "compile", "--font-path", "fonts", "--ignore-system-fonts"]
    if data: args += ["--input", f"data={data}"]
    args += [source, output]
    proc = subprocess.run(args, cwd=folder, capture_output=True, text=True, encoding="utf-8")
    return proc.returncode, (proc.stderr or "").strip()

def pages_text(pdf):
    text = subprocess.run(["pdftotext", "-layout", "-enc", "UTF-8", pdf, "-"], capture_output=True).stdout.decode("utf-8")
    pages = text.split("\f")
    if pages and pages[-1].strip() == "": pages = pages[:-1]
    return pages

def norm(s):  # pdftotext may render U+202F / U+00A0 as spaces, and keeps the zero-width space after each dot of a tree outline; compare on a normalized form too
    return s.replace("\u202f", " ").replace("\u00a0", " ").replace("\u200b", "")

def has(pages, needle):
    joined = "\n".join(pages)
    return needle in joined or norm(needle) in norm(joined)

K11 = {
 "en": ["No. 2026-0142", "14 September 2026", "14 October 2026", "PO-DA-2291", "Label design, Morgon C\u00f4te du Py 2026",
        "Two panels, 120 \u00d7 80 cm", "4.60", "2,300.00", "1,400.00", "\u20ac16,575.00", "VAT 20%", "\u20ac3,315.00",
        "\u20ac19,890.00", "Paid on 9 October 2026", "\u2212\u20ac19,890.00", "Balance due", "\u20ac0.00", "PAID",
        "Attn. Claire Vasseur", "VAT FR17 482116390"],
 "fr": ["N\u00b0 2026-0142", "14 septembre 2026", "14 octobre 2026", "4,60", "2\u202f300,00", "1\u202f400,00",
        "16\u202f575,00\u00a0\u20ac", "TVA 20\u202f%", "3\u202f315,00\u00a0\u20ac", "19\u202f890,00\u00a0\u20ac",
        "Pay\u00e9 le 9 octobre 2026", "\u221219\u202f890,00\u00a0\u20ac", "Reste \u00e0 payer", "0,00\u00a0\u20ac", "PAY\u00c9"],
}
K12 = {
 "en": ["No. 2026-0157", "1 October 2026", "31 October 2026", "Librairie L'Atelier & Fils", "71000 M\u00e2con, France",
        "40 x 60 cm, *matte* finish, ref #P_12 [v2]", "A5, two sides, $ and \u20ac price variants", "2.5", "3.10", "162.50",
        "\u20ac1,282.50", "VAT 20%", "\u20ac132.50", "VAT 5.5%", "\u20ac34.10", "\u20ac1,449.10"],
 "fr": ["1er octobre 2026", "31 octobre 2026", "2,5", "3,10", "162,50", "1\u202f282,50\u00a0\u20ac", "TVA 5,5\u202f%",
        "34,10\u00a0\u20ac", "1\u202f449,10\u00a0\u20ac"],
}
K13 = {"en": ["Purchase order", "Attn.", "FR17", "Paid", "Balance due", "PAID"],
       "fr": ["Bon de commande", "\u00c0 l'attention de", "FR17", "Pay\u00e9", "Reste \u00e0 payer", "PAY\u00c9"]}
RUNNING = {"en": "Invoice 2026-0142, continued", "fr": "Facture 2026-0142, suite"}
PAGE = {"en": "Page {n} of {N}", "fr": "Page {n} sur {N}"}

if not os.path.isfile(TYPST): sys.exit(f"No Typst binary at {TYPST}: set TYPST to its path.")
if os.path.isdir(WORK): shutil.rmtree(WORK)
os.makedirs(WORK)
for lang, source in (("en", "invoice.typ"), ("fr", "facture.typ")):
    folder = os.path.join(WORK, lang)
    shutil.copytree(os.path.join(REPO, "src-tauri", "tests", "press-gate", lang), folder)
    os.makedirs(os.path.join(folder, "fonts"))
    for font in FONTS: shutil.copy(os.path.join(REPO, "src-tauri", "fonts", font), os.path.join(folder, "fonts", font))
    code = open(os.path.join(folder, source), encoding="utf-8").read()
    check(f"K2 {lang} no package import", "@preview" not in code and "#import \"@" not in code)
    code_lines = [line for line in code.splitlines() if not line.strip().startswith("//")]
    check(f"K2 {lang} no Documinter name in code", not any("documinter" in line.lower() for line in code_lines))
    check(f"K2 {lang} no path outside the folder", ".." not in re.findall(r'"([^"]*\.(?:json|png|jpg|svg|typ))"', code).__str__())

    # long minus payment.date for K14
    long_data = json.load(open(os.path.join(folder, "samples", "long.json"), encoding="utf-8"))
    long_data.get("payment", {}).pop("date", None)
    json.dump(long_data, open(os.path.join(folder, "samples", "long-no-date.json"), "w", encoding="utf-8"), ensure_ascii=False)

    runs = {"default": None, "short": "samples/short.json", "long": "samples/long.json", "nodate": "samples/long-no-date.json"}
    texts = {}
    for run, data in runs.items():
        out = f"out-{run}.pdf"
        rc, err = compile_pdf(folder, source, out, data)
        check(f"K1 {lang} {run} exit 0", rc == 0, err[:300])
        if err: check(f"K1 {lang} {run} warnings (listed, not failed)", True, err[:300])
        texts[run] = pages_text(os.path.join(folder, out)) if rc == 0 else []
    short, long_, default, nodate = texts["short"], texts["long"], texts["default"], texts["nodate"]
    default_sample = json.load(open(os.path.join(folder, "data.json"), encoding="utf-8"))
    same = None
    for name in ("short", "long"):
        if json.load(open(os.path.join(folder, "samples", f"{name}.json"), encoding="utf-8")) == default_sample: same = name
    check(f"K3 {lang} default equals the {same} sample page for page", same is not None and default == texts[same], f"data.json matches sample: {same}")
    check(f"K5 {lang} short is 1 page", len(short) == 1, f"{len(short)} pages")
    check(f"K5 {lang} long is 2 pages", len(long_) == 2, f"{len(long_)} pages")
    # K6: row numbers 1..18 in order (first token of table lines)
    numbers = []
    for page in long_:
        in_table = False
        for line in page.splitlines():
            if re.match(r"\s*#\s+\S", line): in_table = True
            if not in_table: continue
            match = re.match(r"\s*(\d{1,2})\s+[^\W\d_]", line)
            if match and 1 <= int(match.group(1)) <= 18: numbers.append(int(match.group(1)))
    check(f"K6 {lang} rows 1-18 once each, in order", numbers == list(range(1, 19)), str(numbers))
    header_word = "Description" if lang == "en" else "D\u00e9signation"
    if len(long_) == 2:
        check(f"K7 {lang} items header on each page", all(header_word in page or "Description" in page for page in long_))
        check(f"K8 {lang} running header on page 2 only", has([long_[1]], RUNNING[lang]) and not has([long_[0]], RUNNING[lang]))
    check(f"K8 {lang} no running header on short", not has(short, RUNNING[lang]))
    for label, pages in (("short", short), ("long", long_)):
        total = len(pages)
        check(f"K9 {lang} {label} page numbers", all(PAGE[lang].format(n=index + 1, N=total) in norm(page) for index, page in enumerate(pages)))
    missing = [s for s in K11[lang] if not has(long_, s)]
    check(f"K11 {lang} long values", not missing, "missing: " + repr(missing))
    missing = [s for s in K12[lang] if not has(short, s)]
    check(f"K12 {lang} short values", not missing, "missing: " + repr(missing))
    present = [s for s in K13[lang] if has(short, s)]
    check(f"K13 {lang} short omits optional labels", not present, "present: " + repr(present))
    date_strings = ["Paid on 9 October 2026"] if lang == "en" else ["Pay\u00e9 le 9 octobre 2026"]
    missing = [s for s in K11[lang] if s not in date_strings and "9 October" not in s and "9 octobre" not in s and not has(nodate, s)]
    check(f"K14 {lang} missing payment.date: 2 pages", len(nodate) == 2, f"{len(nodate)} pages")
    check(f"K14 {lang} missing payment.date: other K11 strings", not missing, "missing: " + repr(missing))

# ---- Repeating group: the exhibitor guide and its variants (repeatGate.test.ts) ----

GATE = os.path.join(REPO, "src-tauri", "tests", "press-gate")
EXHIBITORS = ["Atelier Pli", "Encres Delorme", "Reliure Ferrand", "Papeterie du Rh\u00f4ne", "Studio Grain", "Les Cahiers Bleus"]
SAMPLE_FILES = ["spring-fair.json", "long-texts.json", "no-exhibitors.json"]

def repeat_copy(case, part):
    folder = os.path.join(WORK, case, part)
    shutil.copytree(os.path.join(GATE, case, part), folder)
    os.makedirs(os.path.join(folder, "fonts"), exist_ok=True)
    for font in FONTS: shutil.copy(os.path.join(REPO, "src-tauri", "fonts", font), os.path.join(folder, "fonts", font))
    return folder

def query_count(folder, source, label):
    args = [TYPST, "eval", f'query(label("{label}")).len()', "--in", source, "--font-path", "fonts", "--ignore-system-fonts", "--root", "."]
    proc = subprocess.run(args, cwd=folder, capture_output=True, text=True, encoding="utf-8")
    if proc.returncode != 0: return -1
    return int(proc.stdout.strip() or "-1")

def compile_text(folder, source, data=None, name="out"):
    rc, err = compile_pdf(folder, source, f"{name}.pdf", data)
    return rc, err, (pages_text(os.path.join(folder, f"{name}.pdf")) if rc == 0 else [])

# R1 every Folder compiles from its default data and from each sample; R2 the default is the Spring fair.
for case, source in (("repeat-cards", "exhibitor-guide.typ"), ("repeat-grid-row", "paper-list.typ"), ("repeat-french", "guide-des-exposants.typ")):
    folder = repeat_copy(case, "folder")
    code = open(os.path.join(folder, source), encoding="utf-8").read()
    check(f"R7 {case} Folder source holds no copy label", "label(" not in code and "rep-" not in code)
    rc, err, default = compile_text(folder, source, None, "default")
    check(f"R1 {case} default exit 0", rc == 0, err[:300])
    texts = {}
    for sample in SAMPLE_FILES:
        rc, err, texts[sample] = compile_text(folder, source, f"samples/{sample}", sample[:-5])
        check(f"R1 {case} {sample} exit 0", rc == 0, err[:300])
        if err: check(f"R1 {case} {sample} warnings (listed, not failed)", True, err[:300])
    check(f"R2 {case} default equals the Spring fair page for page", default == texts["spring-fair.json"])
    if case == "repeat-cards":
        spring = texts["spring-fair.json"]
        missing = [f"{index + 1}. {name}" for index, name in enumerate(EXHIBITORS) if not has(spring, f"{index + 1}. {name}")]
        check("R3 cards numbered 1-6", not missing, "missing: " + repr(missing))
        check("R3 two offers print, the empty one does not", "\n".join(spring).count("Fair offer:") == 2)
        empty = texts["no-exhibitors.json"]
        check("R4 no exhibitors: no card, the papers still print", not has(empty, "Stand ") and has(empty, "Rives BFK"))
        long_ = texts["long-texts.json"]
        check("R4 long texts: the long card prints (cut by the paper)", has(long_, "3. Reliure Ferrand"))
    if case == "repeat-grid-row":
        spring = texts["spring-fair.json"]
        rows = [line for page in spring for line in page.splitlines() if re.match(r"\s*[1-8]\s+\S", line)]
        check("R5 papers row printed 8 times, in order", [int(line.split()[0]) for line in rows] == list(range(1, 9)), repr(rows))
        check("R5 papers price in euros", has(spring, "\u20ac4.80") and has(spring, "\u20ac2.90"))
    if case == "repeat-french":
        spring = texts["spring-fair.json"]
        check("R6 French guide", has(spring, "Guide des exposants") and has(spring, "4,80\u00a0\u20ac") and has(spring, "Stand 21, hall A"))

# R8 every Single .typ compiles alone; the one without its sample only from an input.
for case in ("repeat-cards", "repeat-stacked", "repeat-filter", "repeat-empty", "repeat-no-array", "repeat-grid-row", "repeat-french"):
    folder = repeat_copy(case, "single")
    source = [name for name in os.listdir(folder) if name.endswith(".typ")][0]
    code = open(os.path.join(folder, source), encoding="utf-8").read()
    check(f"R7 {case} Single .typ holds no copy label", "label(" not in code and "rep-" not in code)
    rc, err, text = compile_text(folder, source, None, "single")
    check(f"R8 {case} Single .typ alone exit 0", rc == 0, err[:300])
    if case == "repeat-filter":
        check("R3 hall A: three cards numbered 1-3, the others absent",
              all(has(text, s) for s in ("1. Atelier Pli", "2. Reliure Ferrand", "3. Studio Grain")) and not has(text, "Encres Delorme"))
    if case in ("repeat-empty", "repeat-no-array"):
        check(f"R4 {case}: no card prints", not has(text, "Stand ") and has(text, "Featured papers"))
for case, source in (("repeat-cards", "exhibitor-guide.typ"), ("repeat-grid-row", "paper-list.typ")):
    folder = repeat_copy(case, "single-input")
    rc, err, _ = compile_text(folder, source, None, "alone")
    check(f"R8 {case} without its sample stops without data", rc != 0 and "No data" in err, err[:200])
    shutil.copy(os.path.join(GATE, "repeat-cards", "folder", "samples", "spring-fair.json"), os.path.join(folder, "data.json"))
    rc, err, _ = compile_text(folder, source, "data.json", "input")
    check(f"R8 {case} without its sample compiles from --input", rc == 0, err[:300])

# R9 the preview bundle labels each printed copy by its index in the array (queried by the stock binary).
for case, expected in (("repeat-cards", [0, 1, 2, 3, 4, 5]), ("repeat-filter", [0, 2, 4]), ("repeat-empty", [])):
    folder = repeat_copy(case, "preview")
    code = open(os.path.join(folder, "main.typ"), encoding="utf-8").read()
    check(f"R7 {case} preview source holds the copy labels", 'label("rep-exhibitor-cards-"' in code)
    found = [index for index in range(6) if query_count(folder, "main.typ", f"rep-exhibitor-cards-{index}") == 1]
    check(f"R9 {case} one labeled copy per printed item", found == expected, f"found {found}")
    papers = [query_count(folder, "main.typ", f"rep-papers-row-{index}") for index in range(8)]
    check(f"R9 {case} each paper labeled on its 4 cells", papers == [4] * 8, repr(papers))

# R10 an empty cell of an auto column keeps to its hidden glyph: the 1fr column keeps its width, nothing wraps. The
# control writes the blank line full width again, which squeezes the other columns.
folder = repeat_copy("repeat-auto-cell", "single")
code = open(os.path.join(folder, "paper-list.typ"), encoding="utf-8").read()
rc, err, text = compile_text(folder, "paper-list.typ", None, "auto-cell")
check("R10 auto cell: compiles", rc == 0, err[:300])
lines = [" ".join(line.split()) for page in text for line in page.splitlines()]
# pdftotext pairs the right-aligned prices with the next row at this row gutter, so the check reads the weights
# column: each text whole on one line, which a squeezed 1fr column breaks.
wanted = ["Weights in grams per square metre", "250 g, 280 g", "120 g, 150 g, 300 g", "100 g, 120 g"]
check("R10 auto cell: the other columns keep their place", all(any(want in line for line in lines) for want in wanted), repr([line for line in lines if line][:8]))
open(os.path.join(folder, "control.typ"), "w", encoding="utf-8", newline="").write(code.replace("#block[X]", "#block(width: 100%)[X]"))
rc, err, control = compile_text(folder, "control.typ", None, "control")
control_lines = [" ".join(line.split()) for page in control for line in page.splitlines()]
check("R10 control: a full-width blank line squeezes them", rc == 0 and not all(any(want in line for line in control_lines) for want in wanted))

# R11 a repeated grid row whose items take a background prints as one band: along the most tinted line of
# pixels, nothing between the band's ends is the page's white. The control writes the gap back between the cells,
# which leaves white gutters between tiles.
def band_white_pixels(folder, source, name):
    from PIL import Image
    args = [TYPST, "compile", "--font-path", "fonts", "--ignore-system-fonts", "--format", "png", "--ppi", "144", source, f"{name}-{{p}}.png"]
    proc = subprocess.run(args, cwd=folder, capture_output=True, text=True, encoding="utf-8")
    if proc.returncode != 0: return None, (proc.stderr or "")[:300]
    image = Image.open(os.path.join(folder, f"{name}-1.png")).convert("RGB")
    width, height = image.size
    pixels = image.load()
    tint = (0xee, 0xf1, 0xf0)
    best, best_count = None, 0
    for y in range(height):
        xs = [x for x in range(width) if pixels[x, y] == tint]
        if len(xs) > best_count: best, best_count = (y, xs[0], xs[-1]), len(xs)
    if best is None: return None, "no tinted row"
    y, left, right = best
    return sum(1 for x in range(left, right + 1) if pixels[x, y] == (255, 255, 255)), f"y {y}, x {left} to {right}"
folder = os.path.join(WORK, "repeat-grid-row", "single")
code = open(os.path.join(folder, "paper-list.typ"), encoding="utf-8").read()
check("R11 band: the tinted rows are written as a band", "column-gutter: 0pt,\n  inset: (x: 4mm / 2, y: 2mm / 2)," in code)
white, where = band_white_pixels(folder, "paper-list.typ", "band")
check("R11 band: a tinted row prints as one band, no white between its cells", white == 0, f"{white} white pixels, {where}")
open(os.path.join(folder, "tiles.typ"), "w", encoding="utf-8", newline="").write(code.replace("column-gutter: 0pt,\n  inset: (x: 4mm / 2, y: 2mm / 2),", "column-gutter: 4mm,\n  inset: (y: 2mm / 2),"))
white, where = band_white_pixels(folder, "tiles.typ", "tiles")
check("R11 control: the gap between the cells leaves white gutters", white is not None and white > 0, f"{white} white pixels, {where}")

# R12 a placed item in a Repeat's template: a badge in every card. The Folder compiles from each sample and its
# source holds no copy label; each card prints its badge beside its stand line. In the preview each card is labeled
# twice, its block and the box around its badge (drawn by the page's foreground, outside the card's block).
folder = repeat_copy("repeat-placed", "folder")
code = open(os.path.join(folder, "exhibitor-guide.typ"), encoding="utf-8").read()
check("R12 placed: Folder source holds no copy label", "label(" not in code and "rep-" not in code)
for sample in SAMPLE_FILES:
    rc, err, text = compile_text(folder, "exhibitor-guide.typ", f"samples/{sample}", "placed-" + sample[:-5])
    check(f"R12 placed: {sample} exit 0", rc == 0, err[:300])
    if sample == "spring-fair.json":
        halls = "\n".join(text).count("Hall ")
        check("R12 placed: every card prints its badge beside its stand line", halls == 12, str(halls))
folder = repeat_copy("repeat-placed", "preview")
cards = [query_count(folder, "main.typ", f"rep-exhibitor-cards-{index}") for index in range(6)]
check("R12 placed: each card labeled on its block and its badge's box", cards == [2] * 6, repr(cards))
check("R12 placed: one badge per card", query_count(folder, "main.typ", "place-card-badge") == 6)

# R13 a placed item behind the text in a Repeat's template: held by its card's
# block, it paints above the card's background and under its text. The Folder compiles from each sample with no flow item
# marker, every card prints its badge, and the badge's border shows in the featured (tinted) cards as much as in front.
# The control writes the front golden's marker behind the text (the page's background layer), under the tint.
def badge_pixels(folder, source, name):
    from PIL import Image
    args = [TYPST, "compile", "--font-path", "fonts", "--ignore-system-fonts", "--format", "png", "--ppi", "144", source, f"{name}-{{p}}.png"]
    proc = subprocess.run(args, cwd=folder, capture_output=True, text=True, encoding="utf-8")
    if proc.returncode != 0: return None
    image = Image.open(os.path.join(folder, f"{name}-1.png")).convert("RGB")
    width, height = image.size
    pixels = image.load()
    # The badge's border, #2f6b4f, and its antialiased edge over white or over the tint: green well above red and blue.
    return sum(1 for y in range(height) for x in range(width) if pixels[x, y][1] - pixels[x, y][0] > 25 and pixels[x, y][1] - pixels[x, y][2] > 10)
folder = repeat_copy("repeat-placed-behind", "folder")
code = open(os.path.join(folder, "exhibitor-guide.typ"), encoding="utf-8").read()
check("R13 behind: the badge is held by its card, no flow item marker", "flow-item" not in code and "#block(sticky: true, below: 0pt, width: 100%)[#place(left, dx: 56mm, dy: 0.5mm)[" in code)
for sample in SAMPLE_FILES:
    rc, err, text = compile_text(folder, "exhibitor-guide.typ", f"samples/{sample}", "behind-" + sample[:-5])
    check(f"R13 behind: {sample} exit 0", rc == 0, err[:300])
    if sample == "spring-fair.json":
        halls = "\n".join(text).count("Hall ")
        check("R13 behind: every card prints its badge beside its stand line", halls == 12, str(halls))
behind = badge_pixels(folder, "exhibitor-guide.typ", "behind")
front_folder = os.path.join(WORK, "repeat-placed", "folder")
front_code = open(os.path.join(front_folder, "exhibitor-guide.typ"), encoding="utf-8").read()
front = badge_pixels(front_folder, "exhibitor-guide.typ", "front")
marker = "#flow-item-marker(left, dx: 56mm, dy: 0.5mm)["
open(os.path.join(front_folder, "page-behind.typ"), "w", encoding="utf-8", newline="").write(front_code.replace(marker, '#flow-item-marker(left, dx: 56mm, dy: 0.5mm, layer: "behind")['))
under = badge_pixels(front_folder, "page-behind.typ", "page-behind")
check("R13 behind: every badge shows, the tinted cards' too (as many border pixels as in front)", None not in (behind, front) and behind >= 0.95 * front, f"behind {behind}, front {front}")
check("R13 control: behind the page's text layer, the tinted cards hide their badge", None not in (under, front) and under <= 0.8 * front, f"page layer {under}, front {front}")

# R14 colors from data: the brand sheet's Folder compiles from its default data and from each sample, its schema
# carries the Color pattern; the value probe prints, value for value, what dataValues.ts answers (expected.txt).
folder = repeat_copy("colors", "folder")
code = open(os.path.join(folder, "brand-sheet.typ"), encoding="utf-8").read()
check("R14 colors: Folder source reads colors through color-at, never + none", "color-at(" in code and "+ none" not in code)
schema = open(os.path.join(folder, "data.schema.json"), encoding="utf-8").read()
check("R14 colors: the schema carries the Color pattern", '"pattern": "^#?([0-9A-Fa-f]{3}|' in schema)
rc, err, _ = compile_text(folder, "brand-sheet.typ", None, "colors-default")
check("R14 colors: default exit 0", rc == 0, err[:300])
for sample in ("brands.json", "no-colors.json"):
    rc, err, _ = compile_text(folder, "brand-sheet.typ", f"samples/{sample}", "colors-" + sample[:-5])
    check(f"R14 colors: {sample} exit 0, no warning", rc == 0 and err == "", err[:300])
folder = os.path.join(WORK, "data-values")
shutil.copytree(os.path.join(GATE, "data-values"), folder)
rc, err, text = compile_text(folder, "probe.typ", None, "probe")
printed = [line.strip() for page in text for line in page.splitlines() if line.strip()]
expected = open(os.path.join(folder, "expected.txt"), encoding="utf-8").read().splitlines()
check("R14 value probe: compiles", rc == 0, err[:300])
check("R14 value probe: stock Typst reads every value as dataValues.ts does", printed == expected, repr([pair for pair in zip(printed, expected) if pair[0] != pair[1]][:5]))
# COM and LPT followed by a superscript 1, 2 or 3 are reserved device names on Windows 10+: stock Typst refuses them as
# image paths, while a superscript 4 or a longer step is an ordinary name.
probe_cases = json.load(open(os.path.join(folder, "data.json"), encoding="utf-8"))["cases"]
def probe_answer(value):
    index = next((i for i, case in enumerate(probe_cases) if case.get("value") == value), None)
    return printed[index].split(" ")[-1] if index is not None and index < len(printed) else None
superscript_refused = ["COM\u00b9.png", "samples/lpt\u00b2", "a/Com\u00b3.txt"]
superscript_kept = ["com\u2074.png", "samples/com\u00b9x.png"]
check("R14 value probe: a device name with a superscript digit is refused as an image path", all(probe_answer(value) == "no" for value in superscript_refused), repr([(value, probe_answer(value)) for value in superscript_refused]))
check("R14 value probe: a superscript four or a longer step is an ordinary name", all(probe_answer(value) == "yes" for value in superscript_kept), repr([(value, probe_answer(value)) for value in superscript_kept]))
# A data URI of each type the page draws reads as one; another type, a non-image or a malformed one is refused, and
# bare base64 reads as a path.
uri_kept = [f"data:image/{kind};base64,{payload}" for kind, payload in (("png", "iVBORw0KGgo="), ("jpeg", "/9j/4AAQ"), ("gif", "R0lGODdh"), ("webp", "UklGRhwA"), ("svg+xml", "PHN2Zz4="))]
uri_refused = ["data:image/jpg;base64,/9j/4AAQ", "data:image/bmp;base64,Qk0=", "data:IMAGE/PNG;base64,iVBORw0KGgo=", "data:text/plain;base64,aGVsbG8=", "data:image/png,iVBORw0KGgo=", "data:image/png;base64,", 'data:image/png;base64,iVBOR"/>']
check("R14 value probe: a data URI of each type the page draws reads as a data URI", all(probe_answer(value) == "uri" for value in uri_kept), repr([(value, probe_answer(value)) for value in uri_kept]))
check("R14 value probe: another type, a non-image or a malformed data URI is refused", all(probe_answer(value) == "no" for value in uri_refused), repr([(value, probe_answer(value)) for value in uri_refused]))
check("R14 value probe: bare base64 reads as a path", probe_answer("iVBORw0KGgoAAAANSUhEUgAAAAUAAAAC") == "yes")

# R15 a mark behind the text in a repeated row's `auto` cell: held at its content's width, it
# leaves the column its width, so every page prints what the row prints without it, from each sample.
folder = repeat_copy("repeat-grid-behind", "folder")
plain = os.path.join(WORK, "repeat-grid-row", "folder")
code = open(os.path.join(folder, "paper-list.typ"), encoding="utf-8").read()
check("R15 auto cell: the mark is held without a full width", "#block(sticky: true, below: 0pt)[#place(" in code and "width: 100%)[#place(" not in code)
for sample in SAMPLE_FILES:
    rc, err, marked = compile_text(folder, "paper-list.typ", f"samples/{sample}", "marked-" + sample[:-5])
    rc_plain, _, unmarked = compile_text(plain, "paper-list.typ", f"samples/{sample}", "unmarked-" + sample[:-5])
    check(f"R15 auto cell: {sample} exit 0, the rows where they print without the mark", rc == 0 and rc_plain == 0 and marked == unmarked, err[:300])

# R16 images from data: the logo sheet's Folder compiles from its default data and from each sample whose paths
# name files it holds, and stops with "file not found" on a path to a file it does not hold (the documented limit).
# The Single .typ compiles alone from the images it embeds; without its sample it stops alone and compiles from the
# folder's files with --input data=. Every form paints the same images: the pixels of each image's own color
# (logo red, SVG logo blue, poster green, fallback gray) counted on the rendered pages.
IMAGE_COLORS = {"logo": (192, 28, 40), "svg": (26, 95, 180), "poster": (38, 162, 105), "fallback": (154, 153, 150)}
# The Inline images sample's data URIs (imagesDocument.ts DATA_URIS), one color each, beside the poster and fallback.
URI_COLORS = {"png": (200, 0, 200), "jpeg": (0, 200, 200), "gif": (255, 128, 0), "webp": (128, 0, 255), "svg": (90, 60, 30), "poster": (38, 162, 105), "fallback": (154, 153, 150)}
def image_pixels(folder, source, data, name, colors=IMAGE_COLORS):
    from PIL import Image
    args = [TYPST, "compile", "--font-path", "fonts", "--ignore-system-fonts", "--format", "png", "--ppi", "72"]
    if data: args += ["--input", f"data={data}"]
    args += [source, f"{name}-{{p}}.png"]
    proc = subprocess.run(args, cwd=folder, capture_output=True, text=True, encoding="utf-8")
    if proc.returncode != 0: return None
    counts = {key: 0 for key in colors}
    for file in sorted(f for f in os.listdir(folder) if f.startswith(f"{name}-") and f.endswith(".png")):
        image = Image.open(os.path.join(folder, file)).convert("RGB")
        for pixel in image.getdata():
            for key, color in colors.items():
                if all(abs(pixel[channel] - color[channel]) <= 12 for channel in range(3)): counts[key] += 1
    return counts
def same_pixels(first, second):
    return first is not None and second is not None and all(abs(first[key] - second[key]) <= 0.05 * max(first[key], 1) for key in first)
folder = repeat_copy("images", "folder")
code = open(os.path.join(folder, "logo-sheet.typ"), encoding="utf-8").read()
check("R16 images: the Folder reads every path from the folder through data-image", "data-image(" in code and "#let image-files = (:)" in code and re.search(r"data:image/[a-z+]+;base64,[A-Za-z0-9+/]", code) is None)
check("R16 images: a data URI is drawn through its SVG wrapper before any path is read", 'if file.starts-with("data:") { return data-uri-image(file, ..settings) }' in code and "#let data-uri-image(uri, ..settings) = image(bytes(" in code)
check("R16 images: samples/ holds the sample images", all(os.path.isfile(os.path.join(folder, "samples", name)) for name in ("atelier-pli.png", "encres-delorme.svg", "poster.png")))
rc, err, _ = compile_text(folder, "logo-sheet.typ", None, "images-default")
check("R16 images: default exit 0", rc == 0, err[:300])
for sample in ("spring-fair.json", "no-images.json"):
    rc, err, _ = compile_text(folder, "logo-sheet.typ", f"samples/{sample}", "images-" + sample[:-5])
    check(f"R16 images: {sample} exit 0, no warning", rc == 0 and err == "", err[:300])
rc, err, _ = compile_text(folder, "logo-sheet.typ", "samples/missing-logo.json", "images-missing")
check("R16 images: a path to a missing file stops the compile with file not found (the documented limit)", rc != 0 and "file not found" in err, err[:300])
readme = open(os.path.join(folder, "README.md"), encoding="utf-8").read()
check("R16 images: README.md says a path naming no readable image stops the compile, names are case-sensitive, assets/ stays", "## Feeding images" in readme and '"file not found"' in readme and "readable image" in readme and "case-sensitive" in readme and "Keep the assets/ folder" in readme)
shutil.copy(os.path.join(GATE, "images", "single", "logo-sheet.typ"), os.path.join(folder, "single.typ"))
shutil.copy(os.path.join(GATE, "images", "single-input", "logo-sheet.typ"), os.path.join(folder, "single-input.typ"))
alone = os.path.join(WORK, "images", "single")
os.makedirs(alone)
shutil.copy(os.path.join(GATE, "images", "single", "logo-sheet.typ"), os.path.join(alone, "logo-sheet.typ"))
os.makedirs(os.path.join(alone, "fonts"))
for font in FONTS: shutil.copy(os.path.join(REPO, "src-tauri", "fonts", font), os.path.join(alone, "fonts", font))
rc, err, _ = compile_text(alone, "logo-sheet.typ", None, "images-single")
check("R16 images: the Single .typ compiles alone, its sample's images embedded", rc == 0 and err == "", err[:300])
rc, err, _ = compile_text(folder, "single-input.typ", None, "images-input-alone")
check("R16 images: the Single .typ without its sample stops alone", rc != 0, err[:300])
rc, err, _ = compile_text(folder, "single-input.typ", "samples/spring-fair.json", "images-input")
check("R16 images: the Single .typ without its sample compiles from the folder with --input data=", rc == 0 and err == "", err[:300])
# A sample naming an image the Single .typ does not hold prints the fallback alone (the preview does the same); with
# --input data= the file is read from the folder.
gone = os.path.join(WORK, "images", "single-gone")
shutil.copytree(alone, gone, ignore=shutil.ignore_patterns("*.pdf", "*.png"))
gone_source = open(os.path.join(gone, "logo-sheet.typ"), encoding="utf-8", newline="").read().split("\n")
data_line = next(i for i, line in enumerate(gone_source) if line.startswith("#let data = json(sys.inputs"))
gone_source[data_line] = gone_source[data_line].replace("samples/poster.png", "samples/gone.png")
open(os.path.join(gone, "logo-sheet.typ"), "wb").write("\n".join(gone_source).encode("utf-8"))
rc, err, _ = compile_text(gone, "logo-sheet.typ", None, "images-gone")
check("R16 images: the Single .typ alone prints the fallback for an image its sample names but does not hold", rc == 0 and err == "", err[:300])
gone_pixels = image_pixels(gone, "logo-sheet.typ", None, "pixels-gone")
check("R16 images: that image is the fallback and the others still print", gone_pixels is not None and gone_pixels["poster"] == 0 and gone_pixels["fallback"] > 0 and gone_pixels["logo"] > 0, str(gone_pixels))
spring = image_pixels(folder, "logo-sheet.typ", "samples/spring-fair.json", "pixels-folder")
check("R16 images: Spring fair paints every image", spring is not None and all(spring[key] > 0 for key in IMAGE_COLORS), str(spring))
for label, root, source, data in (("the Single .typ alone", alone, "logo-sheet.typ", None), ("the Single .typ given data", folder, "single.typ", "samples/spring-fair.json"), ("the Single .typ without its sample", folder, "single-input.typ", "samples/spring-fair.json")):
    other = image_pixels(root, source, data, "pixels-" + source[:-4] + ("-data" if data else ""))
    check(f"R16 images: {label} paints the images the Folder paints", same_pixels(spring, other), f"{spring} vs {other}")
none = image_pixels(folder, "logo-sheet.typ", "samples/no-images.json", "pixels-none")
check("R16 images: No images paints the fallback only", none is not None and none["fallback"] > 0 and none["logo"] == none["svg"] == none["poster"] == 0, str(none))
# Data URIs: Inline images carries a PNG, JPEG, GIF, WebP and SVG data URI (each its own color), seven that fall back
# and a sample image's path. Every form paints the same; a data URI never reads as a file, so none stops the compile.
check("R16 data URIs: README.md shows the data URI form and the in-memory hosts", all(needle in readme for needle in ("### Data URIs", "data:image/png;base64,", "svg+xml", "mapShadow", "get_without_slash", "### When it goes wrong", "prints an empty space")))
rc, err, _ = compile_text(folder, "logo-sheet.typ", "samples/inline-images.json", "images-inline")
check("R16 data URIs: Inline images exit 0, no warning", rc == 0 and err == "", err[:300])
inline = image_pixels(folder, "logo-sheet.typ", "samples/inline-images.json", "pixels-inline", URI_COLORS)
check("R16 data URIs: each type paints its image, the path its file, the others the fallback", inline is not None and all(inline[key] > 0 for key in URI_COLORS), str(inline))
for label, root, source in (("the Single .typ given data", folder, "single.typ"), ("the Single .typ without its sample", folder, "single-input.typ")):
    other = image_pixels(root, source, "samples/inline-images.json", "pixels-inline-" + source[:-4], URI_COLORS)
    check(f"R16 data URIs: {label} paints the images the Folder paints", same_pixels(inline, other), f"{inline} vs {other}")
# A data URI whose type does not match its bytes, or whose base64 is corrupt, prints an empty space and stops nothing
# (the README's silent blank).
uris = {exhibitor["name"]: exhibitor["logo"] for exhibitor in json.load(open(os.path.join(folder, "samples", "inline-images.json"), encoding="utf-8"))["exhibitors"]}
png = uris["Atelier Pli"]
blank = {"fair": {"name": "Blank fair"}, "exhibitors": [{"name": "Mismatch", "logo": png.replace("image/png", "image/jpeg")}, {"name": "Corrupt", "logo": "data:image/png;base64,AAAAAAAA"}], "photos": []}
open(os.path.join(folder, "blank.json"), "wb").write(json.dumps(blank).encode("utf-8"))
rc, err, _ = compile_text(folder, "logo-sheet.typ", "blank.json", "images-blank")
check("R16 data URIs: a mismatched type or corrupt base64 compiles with no warning", rc == 0 and err == "", err[:300])
blank_pixels = image_pixels(folder, "logo-sheet.typ", "blank.json", "pixels-blank", URI_COLORS)
# The control: the same names (their gray text counts as fallback pixels too) with a sound PNG data URI each.
for exhibitor in blank["exhibitors"]: exhibitor["logo"] = png
open(os.path.join(folder, "sound.json"), "wb").write(json.dumps(blank).encode("utf-8"))
sound_pixels = image_pixels(folder, "logo-sheet.typ", "sound.json", "pixels-sound", URI_COLORS)
check("R16 data URIs: a mismatched type or corrupt base64 paints neither the image nor the fallback", None not in (blank_pixels, sound_pixels) and sound_pixels["png"] > 0 and blank_pixels["fallback"] == sound_pixels["fallback"] and all(blank_pixels[key] == 0 for key in ("png", "jpeg", "gif", "webp", "svg", "poster")), f"{blank_pixels} vs {sound_pixels}")

# T1 to T4 the nested repeats: each tree folder (treeGate.test.ts) compiles from its default data and from
# every sample with no warning; its exported source holds no copy label (only the open rows' markers, `label(key)` in
# `open-cell`, which decide what an open row prints); every line the TypeScript twin prints (twin.json) prints with its
# outline, and every label the twin leaves out stays out; the preview labels each printed line's cells by the line's
# path, one label per cell and print (an open row repeated on a later page prints its cells again).
for case in ("tree-invoice", "tree-hidden-and-filtered", "tree-filter-and-rule", "tree-empty-null", "tree-deep", "tree-fr",
             "tree-sweep-keep", "tree-sweep-plain", "tree-sweep-open", "tree-sweep-open-only", "tree-no-strokes", "tree-numbering"):
    twin = json.load(open(os.path.join(GATE, case, "twin.json"), encoding="utf-8"))
    folder = repeat_copy(case, "folder")
    source = twin["source"]
    code = open(os.path.join(folder, source), encoding="utf-8").read()
    check(f"T1 {case}: the Folder source holds no copy label", "label(" not in code.replace("label(key)", "") and "rep-" not in code)
    rc, err, _ = compile_text(folder, source, None, "tree-default")
    check(f"T1 {case}: default exit 0, no warning", rc == 0 and err == "", err[:300])
    for sample, expected in twin["samples"].items():
        rc, err, pages = compile_text(folder, source, f"samples/{sample}", "tree-" + sample[:-5])
        check(f"T2 {case}: {sample} exit 0, no warning", rc == 0 and err == "", err[:300])
        missing = [f"{outline} {label}" for _, outline, label in expected["rows"] if not has(pages, outline) or (label and not has(pages, label))]
        check(f"T3 {case}: {sample} prints every line the twin prints, with its outline", rc == 0 and not missing, str(missing[:5]))
        printed = [label for label in expected["absent"] if has(pages, label)]
        check(f"T3 {case}: {sample} leaves out every line the twin leaves out", rc == 0 and not printed, str(printed))
    preview = repeat_copy(case, "preview")
    rows = twin["samples"][twin["active"]]["rows"]
    counts = [query_count(preview, "main.typ", f"rep-{twin['table']}-{trail}") for trail, _, _ in rows[:3]]
    repeats_open = twin.get("keeps", {}).get("repeatOpen", False)
    check(f"T4 {case}: the preview labels each cell of a line by its path", all((count > 0 and count % twin["columns"] == 0) if repeats_open else count == twin["columns"] for count in counts), str(counts))

# T5 a rule on the outline tests the decimal path, whatever the outline prints (tree-numbering: rules per level, so
# path 2 prints "Art. 2" and 2.1 prints "2-A"): the lines whose path is 2 or 2.1 print in red. The control hands the
# rule the printed outline instead, which matches no line, so no red pixel is left on the page.
def red_pixels(folder, source, data, name):
    from PIL import Image
    args = [TYPST, "compile", "--font-path", "fonts", "--ignore-system-fonts", "--format", "png", "--ppi", "144", "--input", f"data={data}", source, f"{name}-{{p}}.png"]
    proc = subprocess.run(args, cwd=folder, capture_output=True, text=True, encoding="utf-8")
    if proc.returncode != 0: return None
    count = 0
    for file in sorted(entry for entry in os.listdir(folder) if entry.startswith(name + "-") and entry.endswith(".png")):
        image = Image.open(os.path.join(folder, file)).convert("RGB")
        count += sum(1 for red, green, blue in image.getdata() if red > 140 and green < 90 and blue < 90)
    return count
folder = os.path.join(WORK, "tree-numbering", "folder")
code = open(os.path.join(folder, "tree-invoice.typ"), encoding="utf-8").read()
check("T5 tree-numbering: the outline's rule is handed the decimal path", "second-branch(row, row-outline-path)" in code and "#let tree-number(" in code)
open(os.path.join(folder, "printed.typ"), "w", encoding="utf-8", newline="").write(code.replace("second-branch(row, row-outline-path)", "second-branch(row, row-outline)"))
path_red = red_pixels(folder, "tree-invoice.typ", "samples/march-invoice.json", "path-red")
printed_red = red_pixels(folder, "printed.typ", "samples/march-invoice.json", "printed-red")
check("T5 tree-numbering: the lines whose path is 2 and 2.1 print in red", path_red is not None and path_red > 0, f"{path_red} red pixels")
check("T5 control: tested on the printed outline, the rule colors no line", printed_red == 0, f"{printed_red} red pixels")

# Q1 to Q4 the quote (quoteGate.test.ts): the standalone export compiles with no warning; every passage prints, and every
# source after an em dash; no quotation marks print around a passage (the hostile case quotes its own text); a dash
# prints for each of the four quotes with a source and no other, so the slot whose source is left empty prints none.
folder = os.path.join(WORK, "quote")
os.makedirs(os.path.join(folder, "fonts"))
shutil.copy(os.path.join(GATE, "quote", "standalone.typ"), folder)
for font in FONTS: shutil.copy(os.path.join(REPO, "src-tauri", "fonts", font), os.path.join(folder, "fonts", font))
rc, err, pages = compile_text(folder, "standalone.typ", None, "quote")
check("Q1 quote: the export compiles, exit 0, no warning", rc == 0 and err == "", err[:300])
for passage, source in (("We kept the heating off for most of January and the flat stayed warm.", "Member, Doulon building"),
                        ("In a cell", "Cell source"), ("In a placed item", "Placed source")):
    check(f"Q2 quote: {passage[:24]!r} prints, its source after an em dash", has(pages, passage) and has(pages, "\u2014 " + source))
check("Q2 quote: a passage without a source prints", has(pages, "A passage without a source.") and has(pages, "A filled testimonial"))
lines = [line for line in "\n".join(pages).splitlines() if "panic" not in line]
quoted = [line.strip() for line in lines if any(mark in line for mark in ('"', "\u201c", "\u201d", "\u00ab", "\u00bb"))]
check("Q3 quote: no quotation marks print around a passage", rc == 0 and not quoted, str(quoted[:3]))
dashes = "\n".join(pages).count("\u2014")
check("Q4 quote: one dash per quote with a source, none for the slot left without one", rc == 0 and dashes == 4, f"{dashes} dashes")

# Q5 a source read from data: the chips/ export compiles with no warning; a chip that resolves to nothing (an empty
# string, a missing key, alone or in an italic run) prints no source line, so only the value and the text before a
# missing key print a dash.
shutil.copy(os.path.join(GATE, "quote", "chips", "standalone.typ"), os.path.join(folder, "chips.typ"))
rc, err, pages = compile_text(folder, "chips.typ", None, "chips")
check("Q5 quote: the export with sources from data compiles, exit 0, no warning", rc == 0 and err == "", err[:300])
dashes = "\n".join(pages).count("\u2014")
check("Q5 quote: a source resolving to nothing prints no dash", rc == 0 and dashes == 2 and has(pages, "\u2014 Ada Lopez") and has(pages, "\u2014 For"), f"{dashes} dashes")

# S1 to S3 the shapes (shapesGate.test.ts): the letterhead's standalone export holds native shapes only (no clip, no
# label of the app) and compiles with no warning; its pages rendered at 144 ppi are probed where each shape decides the
# pixel: the band's color at its center, the halo's frame corner showing the band and its center the band under 20 %
# white, the seal's notch the page's white and its center 40 % of its gold over white, the dashed hexagon's edge
# alternating ink and paper, the later of two overlapping rectangles on top, the item in front covering the text, the
# rule drawn, and the first-page ellipse on page one only.
import math
from PIL import Image
folder = os.path.join(WORK, "shapes")
os.makedirs(os.path.join(folder, "fonts"))
shutil.copy(os.path.join(GATE, "shapes", "standalone.typ"), folder)
for font in FONTS: shutil.copy(os.path.join(REPO, "src-tauri", "fonts", font), os.path.join(folder, "fonts", font))
code = open(os.path.join(folder, "standalone.typ"), encoding="utf-8").read()
check("S1 shapes: the export holds native shapes only, no clip and no label of the app",
      all(needle in code for needle in ("#rect(", "#ellipse(", "polygon(", "line(length: 100%")) and "clip" not in code and "<place-" not in code)
rc, err, _ = compile_text(folder, "standalone.typ", None, "shapes")
check("S1 shapes: the export compiles, exit 0, no warning", rc == 0 and err == "", err[:300])
proc = subprocess.run([TYPST, "compile", "--font-path", "fonts", "--ignore-system-fonts", "--format", "png", "--ppi", "144", "standalone.typ", "shapes-{p}.png"],
                      cwd=folder, capture_output=True, text=True, encoding="utf-8")
shape_pages = [Image.open(os.path.join(folder, f"shapes-{n}.png")).convert("RGB") for n in (1, 2)] if proc.returncode == 0 else []
check("S2 shapes: the export renders two pages", len(shape_pages) == 2, (proc.stderr or "")[:300])
def shape_pixel(x_mm, y_mm, page=0):
    return shape_pages[page].getpixel((round(x_mm * 144 / 25.4), round(y_mm * 144 / 25.4))) if shape_pages else (-999, -999, -999)
def shape_near(pixel, color, tolerance=4):
    return all(abs(pixel[channel] - color[channel]) <= tolerance for channel in range(3))
def shape_blend(top, alpha, under):
    return tuple(alpha * top[channel] + (1 - alpha) * under[channel] for channel in range(3))
def star_point(points, inner, angle_degrees, radius, x, y, width, height):
    """A point at `radius` along `angle_degrees` from a star's center, in page mm, through the star's own stretch."""
    ring = [(math.cos(math.radians(-90 + 180 * k / points)) * (1 if k % 2 == 0 else inner),
             math.sin(math.radians(-90 + 180 * k / points)) * (1 if k % 2 == 0 else inner)) for k in range(2 * points)]
    xs, ys = [p[0] for p in ring], [p[1] for p in ring]
    px, py = radius * math.cos(math.radians(angle_degrees)), radius * math.sin(math.radians(angle_degrees))
    return x + width * (px - min(xs)) / (max(xs) - min(xs)), y + height * (py - min(ys)) / (max(ys) - min(ys))
NAVY, WHITE, GOLD, RED, BLUE, ORANGE, TEAL = (27, 54, 93), (255, 255, 255), (229, 184, 76), (192, 57, 43), (41, 128, 185), (230, 126, 34), (45, 206, 168)
check("S2 shapes: the band prints its color at its center", shape_near(shape_pixel(105, 15), NAVY), str(shape_pixel(105, 15)))
check("S2 shapes: the halo's frame corner shows the band under it", shape_near(shape_pixel(14.3, 2.8), NAVY), str(shape_pixel(14.3, 2.8)))
check("S2 shapes: the halo's center is the band under 20 % white", shape_near(shape_pixel(26.5, 15), shape_blend(WHITE, 0.2, NAVY)), str(shape_pixel(26.5, 15)))
center = star_point(5, 0.45, 0, 0, 160, 40, 30, 28.5)
notch = star_point(5, 0.45, -54, 0.75, 160, 40, 30, 28.5)
check("S2 shapes: the seal's center is 40 % of its gold over the white page", shape_near(shape_pixel(*center), shape_blend(GOLD, 0.4, WHITE)), f"{center} {shape_pixel(*center)}")
check("S2 shapes: the seal's notch is the page's white", shape_near(shape_pixel(*notch), WHITE), f"{notch} {shape_pixel(*notch)}")
# The hexagon's left side runs upright at x = 160 mm from 87.5 to 102.5 mm; its stroke's outer half lies just left of it.
column = round(160 * 144 / 25.4) - 1
edge = [shape_pages[0].getpixel((column, row))[0] < 141 for row in range(round(88.5 * 144 / 25.4), round(101.5 * 144 / 25.4))] if shape_pages else []
runs = [inked for index, inked in enumerate(edge) if index == 0 or inked != edge[index - 1]]
check("S2 shapes: the dashed hexagon's edge alternates ink and paper", runs.count(True) >= 3 and runs.count(False) >= 3, "".join("#" if inked else "." for inked in edge))
check("S3 shapes: the later of two overlapping rectangles paints on top", shape_near(shape_pixel(172.5, 215), BLUE) and shape_near(shape_pixel(157, 205), RED), f"{shape_pixel(172.5, 215)} {shape_pixel(157, 205)}")
check("S3 shapes: the item in front of the text covers it", shape_near(shape_pixel(45, 65), ORANGE), str(shape_pixel(45, 65)))
rule = [shape_pixel(100, y / 10) for y in range(375, 386)]
check("S3 shapes: the rule of no height draws its stroke", any(pixel[0] < 200 for pixel in rule), str(rule))
check("S3 shapes: the first-page ellipse prints on page one only", shape_near(shape_pixel(170, 257.5), TEAL) and shape_near(shape_pixel(170, 257.5, 1), WHITE),
      f"{shape_pixel(170, 257.5)} {shape_pixel(170, 257.5, 1)}")

# S4 the shape paints (shapePaintsGate.test.ts): the letterhead's standalone export holds native gradients and tilings
# only and compiles with no warning; its page rendered at 144 ppi shows the band's end stops at its left and right
# edges, the seal's center stop at its center and a darker gold toward its tip, and the strip's stripes alternating
# with the paper across it; its PDF keeps every tiling as a pattern and holds no raster image.
folder = os.path.join(WORK, "shape-paints")
os.makedirs(os.path.join(folder, "fonts"))
shutil.copy(os.path.join(GATE, "shape-paints", "standalone.typ"), folder)
for font in FONTS: shutil.copy(os.path.join(REPO, "src-tauri", "fonts", font), os.path.join(folder, "fonts", font))
code = open(os.path.join(folder, "standalone.typ"), encoding="utf-8").read()
check("S4 shape paints: the export holds native gradients and tilings only, no clip and no label of the app",
      all(needle in code for needle in ("gradient.linear(", "gradient.radial(", "gradient.conic(", "tiling(size: ")) and "clip" not in code and "<place-" not in code)
rc, err, _ = compile_text(folder, "standalone.typ", None, "paints")
check("S4 shape paints: the export compiles, exit 0, no warning", rc == 0 and err == "", err[:300])
proc = subprocess.run([TYPST, "compile", "--font-path", "fonts", "--ignore-system-fonts", "--format", "png", "--ppi", "144", "standalone.typ", "paints-{p}.png"],
                      cwd=folder, capture_output=True, text=True, encoding="utf-8")
paint_page = Image.open(os.path.join(folder, "paints-1.png")).convert("RGB") if proc.returncode == 0 else None
check("S4 shape paints: the export renders", paint_page is not None, (proc.stderr or "")[:300])
def paint_pixel(x_mm, y_mm):
    return paint_page.getpixel((round(x_mm * 144 / 25.4), round(y_mm * 144 / 25.4))) if paint_page else (-999, -999, -999)
BAND_START, BAND_END, SEAL_CENTER, SEAL_GOLD, SEAL_EDGE, STRIPE = (27, 54, 93), (63, 143, 181), (251, 233, 168), (229, 184, 76), (184, 134, 43), (143, 169, 199)
check("S4 shape paints: the band's left edge is its first stop", shape_near(paint_pixel(0.5, 15), BAND_START), str(paint_pixel(0.5, 15)))
check("S4 shape paints: the band's right edge is its last stop", shape_near(paint_pixel(209.5, 15), BAND_END), str(paint_pixel(209.5, 15)))
# The seal's frame is 24 x 22.8 mm at (158, 3.5); its gradient is centered on the frame, and 15 % down from the frame's
# top, on the upward tip, it sits between its gold and its last stop.
seal_center, seal_tip = paint_pixel(170, 14.9), paint_pixel(170, 3.5 + 0.15 * 22.8)
check("S4 shape paints: the seal's center is its first stop", shape_near(seal_center, SEAL_CENTER, 6), str(seal_center))
check("S4 shape paints: toward its tip the seal runs from its gold to its last stop",
      all(min(SEAL_GOLD[channel], SEAL_EDGE[channel]) - 6 <= seal_tip[channel] <= max(SEAL_GOLD[channel], SEAL_EDGE[channel]) + 6 for channel in range(3)), str(seal_tip))
strip_row = [paint_page.getpixel((column, round(150 * 144 / 25.4))) for column in range(round(0.2 * 144 / 25.4), round(8.8 * 144 / 25.4))] if paint_page else []
striped = [shape_near(pixel, STRIPE, 6) for pixel in strip_row]
paper = [shape_near(pixel, WHITE, 6) for pixel in strip_row]
stripe_runs = [inked for index, inked in enumerate(striped) if index == 0 or inked != striped[index - 1]]
check("S4 shape paints: the strip's stripes alternate with the paper across it", stripe_runs.count(True) >= 3 and any(paper),
      "".join("#" if inked else ("." if blank else "?") for inked, blank in zip(striped, paper)))
pdf_bytes = open(os.path.join(folder, "paints.pdf"), "rb").read() if rc == 0 else b""
check("S4 shape paints: the PDF keeps each tiling as a pattern and holds no raster image",
      len(re.findall(rb"/PatternType ?1\b", pdf_bytes)) >= 5 and not re.search(rb"/Subtype ?/Image\b", pdf_bytes), f"{len(pdf_bytes)} bytes")

# S5 the SVG decor (svgDecorGate.test.ts): the letterhead's Folder holds the imported drawing as assets/<hash>.svg and
# its source names that file; the Single .typ embeds the drawing's own text. Both compile with no warning. The Folder's
# page rendered at 144 ppi shows the drawing filling its frame (144 x 81 mm at 33, 40 mm, 0.9 mm per drawing unit): its
# panel, triangle and disc each in their color, the page white just outside the frame. In both PDFs the drawing prints
# as vector paths in the page's content (its triangle in its own coordinates, its three colors as fills) and the PDF
# holds no image XObject; a raster compiled the same way holds one, so the check can see it.
import zlib
folder = os.path.join(WORK, "svg-decor")
shutil.copytree(os.path.join(GATE, "svg-decor", "folder"), folder)
shutil.copy(os.path.join(GATE, "svg-decor", "standalone.typ"), folder)
os.makedirs(os.path.join(folder, "fonts"))
for font in FONTS: shutil.copy(os.path.join(REPO, "src-tauri", "fonts", font), os.path.join(folder, "fonts", font))
drawings = [name for name in os.listdir(os.path.join(folder, "assets")) if re.fullmatch(r"[0-9a-f]{32}\.svg", name)]
code = open(os.path.join(folder, "doc.typ"), encoding="utf-8").read()
single = open(os.path.join(folder, "standalone.typ"), encoding="utf-8").read()
check("S5 svg decor: the folder holds assets/<hash>.svg and the source names that file, no inline drawing",
      len(drawings) == 1 and f'image("assets/{drawings[0]}"' in code and "<svg" not in code and "format: \"svg\"" not in code, str(drawings))
check("S5 svg decor: the Single .typ embeds the drawing's own text", "image(bytes(\"<svg" in single and "format: \"svg\"" in single and "href=" not in single)
rc, err, _ = compile_text(folder, "doc.typ", None, "decor")
check("S5 svg decor: the Folder compiles, exit 0, no warning", rc == 0 and err == "", err[:300])
single_rc, single_err, _ = compile_text(folder, "standalone.typ", None, "decor-single")
check("S5 svg decor: the Single .typ compiles, exit 0, no warning", single_rc == 0 and single_err == "", single_err[:300])
proc = subprocess.run([TYPST, "compile", "--font-path", "fonts", "--ignore-system-fonts", "--format", "png", "--ppi", "144", "doc.typ", "decor-{p}.png"],
                      cwd=folder, capture_output=True, text=True, encoding="utf-8")
decor_page = Image.open(os.path.join(folder, "decor-1.png")).convert("RGB") if proc.returncode == 0 else None
check("S5 svg decor: the Folder renders", decor_page is not None, (proc.stderr or "")[:300])
def decor_pixel(unit_x, unit_y):
    """The pixel at a point of the drawing, in its own units, through its frame on the page."""
    return decor_page.getpixel((round((33 + 0.9 * unit_x) * 144 / 25.4), round((40 + 0.9 * unit_y) * 144 / 25.4))) if decor_page else (-999, -999, -999)
PANEL, TRIANGLE, DISC = (219, 231, 243), (27, 54, 93), (229, 184, 76)
check("S5 svg decor: the drawing's panel, triangle and disc print in their colors where the drawing puts them",
      shape_near(decor_pixel(5, 85), PANEL) and shape_near(decor_pixel(50, 60), TRIANGLE) and shape_near(decor_pixel(120, 55), DISC),
      f"{decor_pixel(5, 85)} {decor_pixel(50, 60)} {decor_pixel(120, 55)}")
check("S5 svg decor: the drawing ends at its frame, the page white just outside it",
      shape_near(decor_pixel(-3, 85), WHITE) and shape_near(decor_pixel(80, 93), WHITE) and shape_near(decor_pixel(157, 85), PANEL),
      f"{decor_pixel(-3, 85)} {decor_pixel(80, 93)} {decor_pixel(157, 85)}")
def pdf_contents(pdf_bytes):
    """Every Flate stream of a PDF, inflated, joined; a stream that does not inflate is left out."""
    inflated = []
    for match in re.finditer(rb"stream\r?\n", pdf_bytes):
        end = pdf_bytes.find(b"endstream", match.end())
        try: inflated.append(zlib.decompress(pdf_bytes[match.end():end]))
        except zlib.error: pass
    return b"\n".join(inflated)
def fills_with(contents, color):
    """Whether the contents set `color` (0-255 channels) as a fill color, each channel within one step."""
    for found in re.finditer(rb"([\d.]+) ([\d.]+) ([\d.]+) scn", contents):
        if all(abs(float(found.group(channel + 1)) * 255 - color[channel]) <= 1 for channel in range(3)): return True
    return False
for name, ok in (("Folder", rc == 0), ("Single .typ", single_rc == 0)):
    pdf_bytes = open(os.path.join(folder, "decor.pdf" if name == "Folder" else "decor-single.pdf"), "rb").read() if ok else b""
    contents = pdf_contents(pdf_bytes)
    check(f"S5 svg decor: the {name} PDF prints the drawing as vector paths and holds no image XObject",
          b"10 80 m 50 20 l 90 80 l" in contents and all(fills_with(contents, color) for color in (PANEL, TRIANGLE, DISC))
          and not re.search(rb"/Subtype ?/Image\b", pdf_bytes), f"{len(pdf_bytes)} bytes")
# The control: a raster from the images gate, compiled the same way, holds the image XObject the check looks for.
control_raster = next(name for name in os.listdir(os.path.join(GATE, "images", "folder", "assets")) if name.endswith(".png"))
shutil.copy(os.path.join(GATE, "images", "folder", "assets", control_raster), os.path.join(folder, "control.png"))
open(os.path.join(folder, "control.typ"), "wb").write('#image("control.png", width: 2cm)\n'.encode("utf-8"))
control_rc, control_err, _ = compile_text(folder, "control.typ", None, "control")
control_bytes = open(os.path.join(folder, "control.pdf"), "rb").read() if control_rc == 0 else b""
check("S5 svg decor: a raster compiled the same way holds an image XObject (the check sees one)",
      bool(re.search(rb"/Subtype ?/Image\b", control_bytes)), control_err[:300])

# S6 the shape paths (shapePathsGate.test.ts): the letterhead's standalone export draws its paths as native curves
# (closed ones with a straight close) with no clip and no label of the app, and compiles with no warning; its page
# rendered at 144 ppi (two pixels per point) shows the wave filled inside its curve and the page white above its
# crest, and the star converted to a path drawn exactly as the parametric star beside it: the two sit 220 pt apart
# with the same size and paint, so their pixels match one for one.
folder = os.path.join(WORK, "shape-paths")
os.makedirs(os.path.join(folder, "fonts"))
shutil.copy(os.path.join(GATE, "shape-paths", "standalone.typ"), folder)
for font in FONTS: shutil.copy(os.path.join(REPO, "src-tauri", "fonts", font), os.path.join(folder, "fonts", font))
code = open(os.path.join(folder, "standalone.typ"), encoding="utf-8").read()
check("S6 shape paths: the export draws native curves with a straight close, no clip and no label of the app",
      code.count("curve(") == 4 and code.count('curve.close(mode: "straight")') == 3 and "clip" not in code and "<place-" not in code)
rc, err, _ = compile_text(folder, "standalone.typ", None, "paths")
check("S6 shape paths: the export compiles, exit 0, no warning", rc == 0 and err == "", err[:300])
proc = subprocess.run([TYPST, "compile", "--font-path", "fonts", "--ignore-system-fonts", "--format", "png", "--ppi", "144", "standalone.typ", "paths-{p}.png"],
                      cwd=folder, capture_output=True, text=True, encoding="utf-8")
path_page = Image.open(os.path.join(folder, "paths-1.png")).convert("RGB") if proc.returncode == 0 else None
check("S6 shape paths: the export renders", path_page is not None, (proc.stderr or "")[:300])
def path_pixel(x_mm, y_mm):
    return path_page.getpixel((round(x_mm * 144 / 25.4), round(y_mm * 144 / 25.4))) if path_page else (-999, -999, -999)
WAVE_TOP, WAVE_FOOT = (201, 220, 236), (159, 191, 220)
inside, above = path_pixel(105, 294), path_pixel(105, 285)
check("S6 shape paths: inside the closed wave is filled with its gradient, and above its middle trough the page is white",
      all(min(WAVE_TOP[channel], WAVE_FOOT[channel]) - 6 <= inside[channel] <= max(WAVE_TOP[channel], WAVE_FOOT[channel]) + 6 for channel in range(3))
      and shape_near(above, WHITE), f"{inside} {above}")
def star_crop(left_pt):
    """The pixels of a star's frame and a point around it, at 144 ppi."""
    return [path_page.getpixel((x, y)) for y in range(2 * (420 - 2), 2 * (420 + 82 + 2)) for x in range(2 * (left_pt - 2), 2 * (left_pt + 86 + 2))] if path_page else []
parametric, converted = star_crop(120), star_crop(340)
differing = sum(1 for first, second in zip(parametric, converted) if first != second)
inked = sum(1 for pixel in parametric if pixel != (255, 255, 255))
check("S6 shape paths: the converted star matches the parametric one pixel for pixel",
      len(parametric) > 0 and len(parametric) == len(converted) and differing == 0 and inked > len(parametric) // 4, f"{differing} differing, {inked} inked of {len(parametric)}")

# G1 and G2 the Gate B templates (gateBTemplatesGate.test.ts): the letter's and the CV's standalone exports compile with
# no warning, exit 0, on one page each, with their French accents and their sample's data in the PDF's text; no export
# holds a clip or a label of the app. The CV's page rendered at 144 ppi shows the header band pale blue-grey across the
# top, the navy rule under it at 46 mm, and the page white below the footer's hairline margin.
for case, source, words, forbidden in (
    ("letter", "standalone.typ", ["Madame, Monsieur,", "Atelier Brune", "Mme Claire Brune", "8 quai Saint-Vincent", "69001 Lyon", "Hélène Martin", "Designer produit", "h.martin@exemple.fr", "Pièce jointe : curriculum vitae"], []),
    ("cv", "standalone.typ", ["Camille Martin", "Designer graphique", "camille.martin@exemple.fr", "06 98 76 54 32", "Nantes", "Profil", "Expérience", "Formation", "Compétences", "Portfolio", "Curriculum vitae", "Page 1 sur 1"], []),
):
    folder = os.path.join(WORK, f"gate-b-{case}")
    os.makedirs(os.path.join(folder, "fonts"))
    shutil.copy(os.path.join(GATE, case, source), folder)
    for font in FONTS: shutil.copy(os.path.join(REPO, "src-tauri", "fonts", font), os.path.join(folder, "fonts", font))
    code = open(os.path.join(folder, source), encoding="utf-8").read()
    check(f"G {case} gate b: the export holds no clip and no label of the app", "clip" not in code and "<place-" not in code)
    rc, err, pages = compile_text(folder, source, None, case)
    check(f"G {case} gate b: the export compiles, exit 0, no warning", rc == 0 and err == "", err[:300])
    check(f"G {case} gate b: one page", len(pages) == 1, str(len(pages)))
    missing = [word for word in words if not has(pages, word)]
    check(f"G {case} gate b: the sample's data and the fixed words print", len(missing) == 0, str(missing))
    proc = subprocess.run([TYPST, "compile", "--font-path", "fonts", "--ignore-system-fonts", "--format", "png", "--ppi", "144", source, f"{case}-{{p}}.png"],
                          cwd=folder, capture_output=True, text=True, encoding="utf-8")
    check(f"G {case} gate b: the page renders", proc.returncode == 0, (proc.stderr or "")[:300])
    if case == "cv" and proc.returncode == 0:
        cv_page = Image.open(os.path.join(folder, "cv-1.png")).convert("RGB")
        def cv_pixel(x_mm, y_mm): return cv_page.getpixel((round(x_mm * 144 / 25.4), round(y_mm * 144 / 25.4)))
        check("G cv gate b: the band is pale blue-grey, the rule under it navy, the page white below",
              shape_near(cv_pixel(5, 5), (233, 239, 247)) and shape_near(cv_pixel(5, 46.7), (31, 42, 68)) and shape_near(cv_pixel(5, 120), WHITE),
              f"{cv_pixel(5, 5)} {cv_pixel(5, 46.7)} {cv_pixel(5, 120)}")

# W1 to W4 the raw blocks (rawGate.test.ts): a document filled from data holding a good raw block, a broken one left out,
# one reading the data through data and value-at, and one in a Repeat reading its item. W1 the PDF's project bundle, the
# Single .typ and the Folder each compile with no warning; W2 each prints the data and each item, line for line; W3 the
# three render alike pixel for pixel, the broken block's empty space included; W4 the preview bundle, which holds the
# broken block as a stub of its last good height in its side file, renders alike too: the export leaves the room the
# page shows.
from PIL import Image
RAW_LINES = ["Before the raw blocks.", "Good raw.", "Mark 1", "Mark 2", "Client: Atelier Brune, again Atelier Brune.", "Line Paper x 3", "Line Ink x 5", "After the raw blocks."]
raw_root = os.path.join(WORK, "raw")
shutil.copytree(os.path.join(GATE, "raw"), raw_root)
raw_forms = {"project bundle": ("export", "main.typ"), "Single .typ": ("single", "raw-blocks.typ"), "Folder": ("folder", "raw-blocks.typ"), "preview": ("preview", "main.typ")}
raw_pixels = {}
for form, (part, source) in raw_forms.items():
    folder = os.path.join(raw_root, part)
    os.makedirs(os.path.join(folder, "fonts"), exist_ok=True)
    for font in FONTS: shutil.copy(os.path.join(REPO, "src-tauri", "fonts", font), os.path.join(folder, "fonts", font))
    rc, err, pages = compile_text(folder, source, None, "raw")
    if form != "preview":
        check(f"W1 raw: the {form} compiles, exit 0, no warning", rc == 0 and err == "", err[:300])
        printed = [line.strip() for page in pages for line in page.splitlines() if line.strip()]
        check(f"W2 raw: the {form} prints the data and each item", printed == RAW_LINES, repr(printed))
    proc = subprocess.run([TYPST, "compile", "--font-path", "fonts", "--ignore-system-fonts", "--format", "png", "--ppi", "72", source, "raw-{p}.png"],
                          cwd=folder, capture_output=True, text=True, encoding="utf-8")
    raw_pixels[form] = Image.open(os.path.join(folder, "raw-1.png")).convert("RGB").tobytes() if proc.returncode == 0 else None
for form in ("Single .typ", "Folder"):
    check(f"W3 raw: the {form} renders as the project bundle, pixel for pixel", raw_pixels[form] is not None and raw_pixels[form] == raw_pixels["project bundle"])
check("W4 raw: the preview with its stub renders as the export without the block, pixel for pixel",
      raw_pixels["preview"] is not None and raw_pixels["preview"] == raw_pixels["project bundle"])

# F1 a document set in the serif (exportFolder.test.ts): the Folder ships no serif file, the official binary holds it.
folder = os.path.join(WORK, "serif")
os.makedirs(os.path.join(folder, "fonts"))
shutil.copy(os.path.join(REPO, "src", "lib", "typst", "serifExport.fixture.typ"), os.path.join(folder, "serif.typ"))
for font in FONTS: shutil.copy(os.path.join(REPO, "src-tauri", "fonts", font), os.path.join(folder, "fonts", font))
rc, err, pages = compile_text(folder, "serif.typ", None, "serif")
check("F1 serif: compiles with no serif file in the folder, exit 0, no warning", rc == 0 and err == "", err[:300])
check("F1 serif: the words print", has(pages, "Upright, bold, italic and both."), repr(pages[:1]))
pdf = open(os.path.join(folder, "serif.pdf"), "rb").read() if rc == 0 else b""
names = pdf
for stream in re.findall(rb"stream\r?\n(.*?)endstream", pdf, re.S):
    try: names += zlib.decompressobj().decompress(stream)
    except zlib.error: pass
names = " ".join(sorted(set(re.findall(r"LibertinusSerif-[A-Za-z]+", names.decode("latin-1")))))
faces = ["Regular", "Italic", "Semibold", "Bold", "BoldItalic"]
missing = [face for face in faces if not re.search(rf"LibertinusSerif-{face}(?![A-Za-z])", names)]
check("F1 serif: each weight and slant is its own face in the PDF", rc == 0 and not missing, f"missing {missing}: {names}")

# Y1 to Y3 the styles (stylesGate.test.ts, headingGate.test.ts): every styled export compiles with no warning; the numbers
# of numbered headings print, on level 1 alone or on all three; a styled heading stays on the page of its text.
folder = os.path.join(WORK, "styles")
shutil.copytree(os.path.join(GATE, "styles"), folder)
shutil.copytree(os.path.join(GATE, "headings"), os.path.join(folder, "headings"))
for place in (folder, os.path.join(folder, "headings")):
    os.makedirs(os.path.join(place, "fonts"), exist_ok=True)
    for font in FONTS: shutil.copy(os.path.join(REPO, "src-tauri", "fonts", font), os.path.join(place, "fonts", font))
styled_pages = {}
for source in sorted(name for name in os.listdir(folder) if name.endswith(".typ")):
    rc, err, styled_pages[source] = compile_text(folder, source, None, source[:-4])
    check(f"Y1 styles: {source} compiles, exit 0, no warning", rc == 0 and err == "", err[:300])
for base in ("plain", "documint"):
    first_only, every = styled_pages[f"{base}-numbered-first.typ"], styled_pages[f"{base}-numbered-all.typ"]
    check(f"Y2 styles: {base} numbers level 1 alone", has(first_only, "1. First head") and has(first_only, "2. Lifted head") and not has(first_only, "1.1"))
    check(f"Y2 styles: {base} numbers every level", all(has(every, words) for words in ("1 First head", "1.1 Second head", "2.1 Dropped head")))
for source in ("plain.typ", "plain-styled.typ", "documint-styled.typ"):
    rc, err, pages = compile_text(os.path.join(folder, "headings"), source, None, source[:-4])
    apart = [case for case in range(1, 5) if not any(f"head {case}" in page.lower() and f"Body {case}" in page for page in pages)]
    check(f"Y3 headings: {source} compiles with no warning, each heading on the page of its text", rc == 0 and err == "" and not apart, f"{err[:200]} apart: {apart}")

# Y4 the text colors from data (textColorsGate.test.ts): the work sheet, its accent and its text read from the data, in
# each form and from each sample, the unusable one holding words, quotes and code where a color goes. Every form compiles
# with no warning and prints every word; the Folder and the Single .typ print the same page; an accent the data gives is
# in the PDF, the document's own where it gives none.
TEXT_COLORS_ACCENTS = {"colors": "#b3261e", "unusable": "#33691e"}
folder, single = repeat_copy("text-colors", "folder"), repeat_copy("text-colors", "single")
expected_words = {sample: [words.split(" ")[-1] for words in colors] for sample, colors in json.load(open(os.path.join(GATE, "text-colors", "expected.json"), encoding="utf-8")).items()}

def fill_colors(pdf):
    """Every rgb fill of a PDF's page content, as #rrggbb."""
    found = set()
    for stream in re.findall(rb"stream\r?\n(.*?)endstream", open(pdf, "rb").read(), re.S):
        try: content = zlib.decompressobj().decompress(stream)
        except zlib.error: continue
        for match in re.findall(rb"([\d.]+) ([\d.]+) ([\d.]+) (?:rg|scn)\b", content):
            found.add("#" + "".join(f"{round(float(value) * 255):02x}" for value in match))
    return found

rc, err, default = compile_text(folder, "work-sheet.typ", None, "default")
check("Y4 text colors: the Folder's default exit 0, no warning", rc == 0 and err == "", err[:300])
for sample, accent in TEXT_COLORS_ACCENTS.items():
    rc, err, printed = compile_text(folder, "work-sheet.typ", f"samples/{sample}.json", sample)
    missing = [word for word in expected_words[sample] if not has(printed, word)]
    check(f"Y4 text colors: the Folder from {sample} compiles with no warning and prints every word", rc == 0 and err == "" and not missing, f"{err[:300]} missing {missing}")
    alone_rc, alone_err, alone = compile_text(single, f"work-sheet-{sample}.typ", None, sample)
    check(f"Y4 text colors: the Single .typ of {sample} prints the same page, no warning", alone_rc == 0 and alone_err == "" and alone == printed, alone_err[:300])
    colors = fill_colors(os.path.join(folder, f"{sample}.pdf")) if rc == 0 else set()
    other = next(value for name, value in TEXT_COLORS_ACCENTS.items() if name != sample)
    check(f"Y4 text colors: {sample} prints the repeated rows' own color, and the body's around them", {"#5d4037", "#22303c"} <= colors, str(sorted(colors)))
    check(f"Y4 text colors: {sample} prints its accent, {accent}, and not the other", accent in colors and other not in colors, str(sorted(colors)))

# Y5 the paragraph styles (paragraphStylesGate.test.ts): paragraphs in a style per field, bare and inside every layout,
# a header line and names that come to the same function. Each export compiles with no warning, prints every line the
# resolver expects, and holds each color the styles set.
folder = os.path.join(WORK, "paragraph-styles")
os.makedirs(os.path.join(folder, "fonts"))
for font in FONTS: shutil.copy(os.path.join(REPO, "src-tauri", "fonts", font), os.path.join(folder, "fonts", font))
for page in json.load(open(os.path.join(GATE, "paragraph-styles", "expected.json"), encoding="utf-8")):
    source = f"{page['name']}.typ"
    shutil.copy(os.path.join(GATE, "paragraph-styles", source), folder)
    rc, err, printed = compile_text(folder, source, None, page["name"])
    check(f"Y5 paragraph styles: {source} compiles, exit 0, no warning", rc == 0 and err == "", err[:300])
    missing = [line["text"] for line in page["lines"] if not has(printed, line["text"])]
    check(f"Y5 paragraph styles: {source} prints every line", rc == 0 and not missing, f"missing {missing[:5]}")
    colors = fill_colors(os.path.join(folder, f"{page['name']}.pdf")) if rc == 0 else set()
    lacking = {line["color"] for line in page["lines"]} - colors
    check(f"Y5 paragraph styles: {source} prints every color its styles set", rc == 0 and not lacking, str(sorted(lacking)))

# D1 the dividers (dividersGate.test.ts): each form, width and alignment as a Single .typ, with no warning, its color in
# the PDF's page content.
DIVIDER_COLORS = {"untouched": "#e5e7eb", "new": "#9ca3af", "dashed": "#6b7280", "dotted": "#6b7280", "double": "#374151",
                  "line-left": "#9ca3af", "line-right": "#9ca3af", "line": "#b3261e", "dots": "#b3261e", "dots-left": "#b3261e",
                  "dots-right": "#b3261e", "diamond": "#b3261e", "stars": "#b3261e"}
folder = os.path.join(WORK, "dividers")
shutil.copytree(os.path.join(GATE, "dividers"), folder)
os.makedirs(os.path.join(folder, "fonts"), exist_ok=True)
for font in FONTS: shutil.copy(os.path.join(REPO, "src-tauri", "fonts", font), os.path.join(folder, "fonts", font))

def paint_colors(pdf):
    """Every rgb fill and stroke of a PDF's page content, as #rrggbb."""
    found = set()
    for stream in re.findall(rb"stream\r?\n(.*?)endstream", open(pdf, "rb").read(), re.S):
        try: content = zlib.decompressobj().decompress(stream)
        except zlib.error: continue
        for match in re.findall(rb"([\d.]+) ([\d.]+) ([\d.]+) (?:rg|scn|RG|SCN)\b", content):
            found.add("#" + "".join(f"{round(float(value) * 255):02x}" for value in match))
    return found

for name, color in DIVIDER_COLORS.items():
    rc, err, _ = compile_text(folder, f"{name}.typ", None, name)
    colors = paint_colors(os.path.join(folder, f"{name}.pdf")) if rc == 0 else set()
    check(f"D1 dividers: {name} compiles with no warning and draws in {color}", rc == 0 and err == "" and color in colors, f"{err[:200]} {sorted(colors)}")

# C1 the captions (captionsGate.test.ts): a table past two pages under a caption breaks where the bare one does, with
# its header on each page; one image and one table per field of the caption style, in the style's color; and every place
# a caption prints in, as one file.
folder = os.path.join(WORK, "captions")
shutil.copytree(os.path.join(GATE, "captions"), folder)
os.makedirs(os.path.join(folder, "fonts"), exist_ok=True)
for font in FONTS: shutil.copy(os.path.join(REPO, "src-tauri", "fonts", font), os.path.join(folder, "fonts", font))

def row_names(pages):
    return [re.findall(r"Row\d+(?:x\d+)*", page) for page in pages]

for kind in ("plain", "repeat", "tree"):
    for columns in ("shared", "fitted"):
        name = f"long-{kind}-{columns}"
        bare_rc, bare_err, bare = compile_text(folder, f"{name}-bare.typ", None, f"{name}-bare")
        rc, err, printed = compile_text(folder, f"{name}.typ", None, name)
        check(f"C1 captions: {name} compiles with no warning, with its caption and without", (rc, err, bare_rc, bare_err) == (0, "", 0, ""), f"{err[:200]} {bare_err[:200]}")
        heads = sum("Name" in page and "Count" in page for page in printed)
        check(f"C1 captions: {name} breaks where the bare table does, its header on each page, one caption", len(printed) > 2 and heads == len(printed) and row_names(printed) == row_names(bare) and sum(page.count("Longtable") for page in printed) == 1, f"{len(printed)} pages, {heads} headers")
for page in json.load(open(os.path.join(folder, "expected.json"), encoding="utf-8")):
    rc, err, printed = compile_text(folder, f"{page['name']}.typ", None, page["name"])
    missing = [caption for caption in page["captions"] if not has(printed, caption)]
    colors = fill_colors(os.path.join(folder, f"{page['name']}.pdf")) if rc == 0 else set()
    check(f"C1 captions: {page['name']} compiles with no warning, prints both captions in {page['color']}", rc == 0 and err == "" and not missing and page["color"] in colors, f"{err[:200]} missing {missing} {sorted(colors)}")
rc, err, printed = compile_text(folder, "places.typ", None, "places")
missing = [word for word in ("Wide", "Left", "Right", "Shared", "Fitted", "Celled", "Column", "Card", "Kept", "Filled", "Floated", "Stamped", "Head", "Foot") if not has(printed, f"{word}mark")]
check("C1 captions: every place compiles with no warning and prints its caption", rc == 0 and err == "" and not missing, f"{err[:300]} missing {missing}")
check("C1 captions: Typst's own characters print as they are", "Oddmark#pagebreak()*b*_i_$x$[a]" in "".join("".join(printed).split()))
check("C1 captions: an empty image, an empty table and a caption of spaces print none", not has(printed, "Emptymark") and not has(printed, "Hollowmark"))

# O1-O3 the contents (contentsGate.test.ts): each table of contents as a Single .typ and the report as a Folder, with no
# warning, the entries and their pages, the links, and the bookmarks as the same document prints them without it.
CONTENTS_REPORT = ["1 Summary 1", "2 Method 2", "2.1 Instruments 2", "2.1.1 Thermal camera 2", "3 Results at Les Tilleuls 3", "3.1 Building A 4", "3.2 Building B 4"]
CONTENTS_ENTRIES = {
    "report": ["Contents"] + CONTENTS_REPORT, "folder/report": ["Contents"] + CONTENTS_REPORT,
    "renamed": ["Contents", "1 Summary 1", "2 How it was measured 2"],
    "levels": ["In this report"] + [entry for entry in CONTENTS_REPORT if not entry.startswith("2.1.1")],
    "french": ["Table des mati\u00e8res", "1. First chapter 1", "A part 1", "2. Second chapter 1"],
    "untitled": ["1. First chapter 1", "A part 1", "2. Second chapter 1"],
    "no-headings": ["Contents", "The roof loses a third of the heat, and the walls a quarter."],
    "nothing": ["The roof loses a third of the heat, and the walls a quarter."],
}
contents_folder = os.path.join(WORK, "contents")
shutil.copytree(os.path.join(GATE, "contents"), contents_folder)
for folder in (contents_folder, os.path.join(contents_folder, "folder")):
    os.makedirs(os.path.join(folder, "fonts"), exist_ok=True)
    for font in FONTS: shutil.copy(os.path.join(REPO, "src-tauri", "fonts", font), os.path.join(folder, "fonts", font))

def bookmark_titles(pdf):
    """The titles of a PDF's bookmarks, the literal and the hex ones."""
    data = open(pdf, "rb").read()
    for stream in re.findall(rb"stream\r?\n(.*?)endstream", data, re.S):
        try: data += zlib.decompressobj().decompress(stream)
        except zlib.error: continue
    return sorted(re.findall(rb"/Title\s*(\(.*?\)|<[0-9A-Fa-f]*>)\s*/", data, re.S))

for name, lines in CONTENTS_ENTRIES.items():
    folder = os.path.join(contents_folder, os.path.dirname(name))
    source = os.path.basename(name)
    rc, err = compile_pdf(folder, f"{source}.typ", f"{source}.pdf")
    printed = [re.sub(r"\s+", " ", norm(line).replace("\u2060", "")).strip() for page in (pages_text(os.path.join(folder, f"{source}.pdf")) if rc == 0 else []) for line in page.splitlines()]
    printed = [line for line in printed if line]
    start = printed.index(lines[0]) if lines[0] in printed else -1
    check(f"O1 contents: {name} compiles with no warning and lists its headings", rc == 0 and err == "" and start >= 0 and printed[start:start + len(lines)] == lines, f"{err[:200]} {printed[:12]}")

# Half as wide and to the right: pdftotext pairs the title with the first entry, so the words are read alone.
rc, err = compile_pdf(contents_folder, "narrow.typ", "narrow.pdf")
words = " ".join(pages_text(os.path.join(contents_folder, "narrow.pdf"))).split() if rc == 0 else []
check("O1 contents: narrow compiles with no warning and lists its headings", rc == 0 and err == "" and "Plan" in words and words.count("chapter") == 4 and words.count("part") == 1, f"{err[:200]} {words}")

for name in ("report", "folder/report"):
    folder = os.path.join(contents_folder, os.path.dirname(name))
    text = open(os.path.join(folder, "report.typ"), encoding="utf-8").read()
    call = "#block(width: 100%)[#contents-list(auto, 3)]\n"
    open(os.path.join(folder, "without.typ"), "w", encoding="utf-8", newline="").write(text.replace(call, ""))
    rc, err = compile_pdf(folder, "without.typ", "without.pdf")
    links = len(re.findall(rb"/Subtype\s*/Link", open(os.path.join(folder, "report.pdf"), "rb").read()))
    check(f"O2 contents: {name} links each entry to its heading", links == len(CONTENTS_REPORT), str(links))
    listed, bare = (bookmark_titles(os.path.join(folder, f"{source}.pdf")) for source in ("report", "without"))
    check(f"O3 contents: {name} has the bookmarks it has without them", call in text and rc == 0 and len(bare) > 5 and listed == bare, f"{listed} {bare}")

failed =[r for r in results if not r[1]]
for name, ok, detail in results:
    print(("PASS " if ok else "FAIL ") + name + ((" | " + detail) if detail and (not ok or "warnings" in name or "K3" in name) else ""))
print(f"\n{len(results) - len(failed)}/{len(results)} passed")
