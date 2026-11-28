"""Build the final Fat-Rat technical report (sections 1 to 6) as a Word file.

Starting point: the Word file of sections 1 and 2 exactly as submitted on
5 November 2026 (docs/assets/report-sections-1-2-as-submitted.docx). This
script
  1. updates the cover page and the three sentences that pointed to later work,
  2. adds one sentence to section 1.1 about the terminal and graphical clients,
  3. removes the reference list at the end of section 2 (section 6 now holds
     every reference, with the same numbers [1] to [5]),
  4. adds a table of contents after the cover page (a Word TOC field: Word
     fills it in; tools/update_report_in_word.applescript does that and exports
     the PDF),
  5. appends sections 3 to 6 from docs/report-sections-3-to-6-draft.md,
     including the screenshots named there,
  6. sets every font of the document to Times New Roman, bullets included
     (the equations keep Cambria Math, the font Word needs for them).

The Markdown supports what that file uses: ## and ### headings, paragraphs,
**bold**, *italic*, `code`, "- " lists, | tables |, 4-space code blocks, and
![caption](path) figures, with two paths separated by " | " shown side by side.

Needs python-docx (python3 -m pip install python-docx). Run from the repository
folder:  python3 docs/build_final_report.py
Output:  output/docx/CSC430_Fat_Rat_Final_Report.docx. Then, to fill in the table of contents and export the PDF:
         osascript docs/tools/update_report_in_word.applescript
"""
import copy
import re
from pathlib import Path

from docx import Document
from docx.enum.table import WD_TABLE_ALIGNMENT, WD_CELL_VERTICAL_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH, WD_BREAK
from docx.image.image import Image as DocxImage
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Inches, Pt

ROOT = Path(__file__).resolve().parents[1]
BASE = ROOT / "docs/assets/report-sections-1-2-as-submitted.docx"
SOURCE = ROOT / "docs/report-sections-3-to-6-draft.md"
OUT = ROOT / "output/docx/CSC430_Fat_Rat_Final_Report.docx"
TEXT_WIDTH = 6.9          # inches between the margins of the submitted file
FIRST_FIGURE = 3          # sections 1 and 2 already have Figures 1 and 2

doc = Document(str(BASE))
body = doc.element.body


# ---------------------------------------------------------------- helpers

def find(text, start=False):
    """The one paragraph whose text equals (or starts with) `text`."""
    hits = [p for p in doc.paragraphs if (p.text.startswith(text) if start else p.text == text)]
    assert len(hits) == 1, (text, len(hits))
    return hits[0]


def set_text(par, text):
    """Replace a paragraph's text, keeping the formatting of its first run."""
    runs = par.runs
    runs[0].text = text
    for r in runs[1:]:
        r._r.getparent().remove(r._r)


def replace_in(par, old, new):
    """Replace a phrase in a paragraph. If Word split the phrase over several runs,
    the runs are merged first; that is only done when they are all formatted alike."""
    for r in par.runs:
        if old in r.text:
            r.text = r.text.replace(old, new)
            return
    assert old in par.text, "not found: " + old
    looks = {(r.bold, r.italic, r.font.name, r.font.size) for r in par.runs}
    assert len(looks) == 1, "runs are formatted differently"
    set_text(par, par.text.replace(old, new))


INLINE = re.compile(r"(\*\*[^*]+\*\*|`[^`]+`|\*[^*\s][^*]*\*)")


def add_inline(par, text, size=None):
    """Add text with **bold**, *italic* and `code` to a paragraph."""
    for chunk in INLINE.split(text):
        if not chunk:
            continue
        if chunk.startswith("**"):
            run = par.add_run(chunk[2:-2]); run.bold = True
        elif chunk.startswith("`"):
            run = par.add_run(chunk[1:-1])                  # code names: same font as the text
        elif chunk.startswith("*"):
            run = par.add_run(chunk[1:-1]); run.italic = True
        else:
            run = par.add_run(chunk)
        if size:
            run.font.size = Pt(size)


def paragraph(text, style=None):
    par = doc.add_paragraph(style=style)
    add_inline(par, text)
    par.paragraph_format.widow_control = True
    par.paragraph_format.keep_with_next = text.endswith(":")   # an introduction stays with what follows
    return par


def page_break():
    doc.add_paragraph().add_run().add_break(WD_BREAK.PAGE)


def no_borders(tbl):
    borders = OxmlElement("w:tblBorders")
    for edge in ("top", "left", "bottom", "right", "insideH", "insideV"):
        e = OxmlElement("w:" + edge); e.set(qn("w:val"), "nil"); borders.append(e)
    tbl._tbl.tblPr.append(borders)


def table(rows):
    """A bordered table like those of section 2; the first row is the header."""
    ncols = len(rows[0])
    lengths = [max(len(r[c].replace("`", "")) for r in rows) for c in range(ncols)]
    widths = [min(max(n, 10), 70) * 0.075 + 0.35 for n in lengths]   # inches, roughly by text length
    scale = TEXT_WIDTH / sum(widths)
    widths = [w * scale for w in widths]
    t = doc.add_table(rows=0, cols=ncols)
    t.alignment = WD_TABLE_ALIGNMENT.CENTER
    t.autofit = False
    borders = OxmlElement("w:tblBorders")
    for edge in ("top", "left", "bottom", "right", "insideH", "insideV"):
        e = OxmlElement("w:" + edge)
        for key, val in (("val", "single"), ("sz", "4"), ("color", "000000")):
            e.set(qn("w:" + key), val)
        borders.append(e)
    t._tbl.tblPr.append(borders)
    for i, row in enumerate(rows):
        cells = t.add_row().cells
        trpr = cells[0]._tc.getparent().get_or_add_trPr()
        trpr.append(OxmlElement("w:cantSplit"))
        if i == 0:
            trpr.append(OxmlElement("w:tblHeader"))
        for j, (cell, text) in enumerate(zip(cells, row)):
            cell.width = Inches(widths[j])
            cell.vertical_alignment = WD_CELL_VERTICAL_ALIGNMENT.CENTER
            margins = OxmlElement("w:tcMar")                  # same cell padding as section 2's tables
            for edge, val in (("top", "70"), ("bottom", "70"), ("left", "85"), ("right", "85")):
                e = OxmlElement("w:" + edge); e.set(qn("w:w"), val); e.set(qn("w:type"), "dxa"); margins.append(e)
            cell._tc.get_or_add_tcPr().append(margins)
            par = cell.paragraphs[0]
            par.paragraph_format.space_before = Pt(1)
            par.paragraph_format.space_after = Pt(1)
            par.paragraph_format.line_spacing = 1.02
            par.paragraph_format.keep_with_next = i == 0
            add_inline(par, f"**{text}**" if i == 0 and text else text, size=10)
    doc.add_paragraph().paragraph_format.space_after = Pt(1)


figure_number = FIRST_FIGURE


def figure(caption, paths):
    """One picture across the page, or two side by side, then a numbered caption."""
    global figure_number
    if len(paths) == 1:
        par = doc.add_paragraph()
        par.alignment = WD_ALIGN_PARAGRAPH.CENTER
        par.paragraph_format.keep_with_next = True
        par.paragraph_format.space_after = Pt(3)
        size = DocxImage.from_file(str(ROOT / paths[0]))
        tall = size.px_height > 0.9 * size.px_width           # tall pictures narrower, so they fit a page
        par.add_run().add_picture(str(ROOT / paths[0]), width=Inches(5.0 if tall else 6.5))
    else:
        t = doc.add_table(rows=1, cols=2)
        t.alignment = WD_TABLE_ALIGNMENT.CENTER
        no_borders(t)
        for cell, path in zip(t.rows[0].cells, paths):
            cell.width = Inches(TEXT_WIDTH / 2)
            par = cell.paragraphs[0]
            par.alignment = WD_ALIGN_PARAGRAPH.CENTER
            par.paragraph_format.keep_with_next = True
            par.add_run().add_picture(str(ROOT / path), width=Inches(TEXT_WIDTH / 2 - 0.12))
    cap = doc.add_paragraph(style="Caption")
    cap.alignment = WD_ALIGN_PARAGRAPH.CENTER
    add_inline(cap, f"Figure {figure_number}  " + caption)
    figure_number += 1


def code_block(lines):
    for k, line in enumerate(lines):
        par = doc.add_paragraph()
        par.paragraph_format.left_indent = Inches(0.4)
        par.paragraph_format.space_after = Pt(0 if k < len(lines) - 1 else 6)
        par.paragraph_format.keep_with_next = k < len(lines) - 1
        run = par.add_run(line)
        run.font.size = Pt(10)


# ------------------------------------------- 1. cover page and sections 1-2

set_text(find("Application Description and Application Layer Protocol"), "Final Report: Sections 1 to 6")
set_text(find("5 November 2026"), "29 November 2026")
set_text(find("This report describes Fat-Rat and its application-layer protocol", start=True),
         "This report describes Fat-Rat, a multiplayer quiz built directly on Python TCP and UDP sockets and "
         "threads: the application (section 1), its application-layer protocol (section 2), the design and "
         "implementation of the server and clients (section 3), testing, including a run with a client on a second "
         "device and Wireshark captures (section 4), challenges and limitations (section 5), and references "
         "(section 6). Sections 1 and 2 are as submitted on 5 November 2026, apart from one sentence added to "
         "section 1.1 and two sentences that pointed ahead to section 4.")

replace_in(find("One server supports independent rooms", start=True),
           "Section 4 will establish tested capacity.", "Section 4 reports the tested capacity.")
replace_in(find("These results validate the covered protocol/test-server scenarios", start=True),
           "The second-device LAN run, Wireshark captures and full-game functional/capacity testing remain "
           "outstanding and are deferred to Section 4. No packet captures or unperformed results are claimed here.",
           "These behaviours, the full game, the run with a client on a second device and the Wireshark captures "
           "were tested after this section was written; Section 4 reports the results.")

anchor = find("Each player's Mr Fat Rat mascot", start=True)
new_par = copy.deepcopy(anchor._p)
anchor._p.addnext(new_par)
added = [p for p in doc.paragraphs if p._p is new_par][0]
set_text(added, "The host and the players can use a graphical interface or a terminal interface. Both are thin "
                "layers over the same client networking code, which section 3 describes.")

# The reference list after section 2.13 moves to section 6.
refs = find("References")
assert refs.style.name.startswith("Heading")
node = refs._p
while node is not None and node.tag != qn("w:sectPr"):
    following = node.getnext()
    body.remove(node)
    node = following

# Table of contents on its own page after the cover. Word fills in the field.
def field_run(par, kind, text=None):
    run = par.add_run()
    if kind == "instr":
        instr = OxmlElement("w:instrText"); instr.set(qn("xml:space"), "preserve"); instr.text = text
        run._r.append(instr)
    else:
        char = OxmlElement("w:fldChar"); char.set(qn("w:fldCharType"), kind)
        run._r.append(char)


def toc_style(level, indent_twips):
    """Word's built-in 'toc N' style, defined here so the entries are compact enough for one page."""
    style = OxmlElement("w:style")
    style.set(qn("w:type"), "paragraph"); style.set(qn("w:styleId"), f"TOC{level}")
    for tag, val in (("w:name", f"toc {level}"), ("w:basedOn", "Normal"), ("w:next", "Normal"), ("w:uiPriority", "39")):
        e = OxmlElement(tag); e.set(qn("w:val"), val); style.append(e)
    style.append(OxmlElement("w:unhideWhenUsed"))
    ppr = OxmlElement("w:pPr")
    spacing = OxmlElement("w:spacing"); spacing.set(qn("w:before"), "0"); spacing.set(qn("w:after"), "30")
    ppr.append(spacing)
    ind = OxmlElement("w:ind"); ind.set(qn("w:left"), str(indent_twips)); ppr.append(ind)
    style.append(ppr)
    doc.styles.element.append(style)


for level, indent in ((1, 0), (2, 240)):
    if not any(st.get(qn("w:styleId")) == f"TOC{level}" for st in doc.styles.element.iter(qn("w:style"))):
        toc_style(level, indent)

toc_title = doc.add_paragraph("Table of Contents", style="TOC Heading")
toc = doc.add_paragraph()
field_run(toc, "begin")
field_run(toc, "instr", ' TOC \\o "1-2" \\h \\z \\u ')
field_run(toc, "separate")
toc.add_run("Right-click here and choose Update Field to build the table of contents.")
field_run(toc, "end")
toc_break = doc.add_paragraph()
toc_break.add_run().add_break(WD_BREAK.PAGE)
section1 = find("1 Application Description")
for element in (toc_title._p, toc._p, toc_break._p):
    section1._p.addprevious(element)

doc.core_properties.title = "Fat-Rat Technical Report"
doc.core_properties.subject = "CSC430 Computer Networks course project: final report, sections 1 to 6"


# --------------------------------------------- 2. sections 3-6 from Markdown

lines = SOURCE.read_text(encoding="utf-8").splitlines()
i = lines.index("## 3. Design and Implementation")
while i < len(lines):
    line = lines[i]
    if not line.strip() or line.strip() == "---":
        i += 1
    elif line.startswith("## "):
        page_break()
        doc.add_paragraph(re.sub(r"^(\d+)\.", r"\1", line[3:].strip()), style="Heading 1")
        i += 1
    elif line.startswith("### "):
        doc.add_paragraph(line[4:].strip(), style="Heading 2")
        i += 1
    elif line.startswith("|"):
        rows = []
        while i < len(lines) and lines[i].startswith("|"):
            cells = [c.strip() for c in lines[i].strip().strip("|").split("|")]
            if not all(re.fullmatch(r":?-+:?", c) for c in cells):
                rows.append(cells)
            i += 1
        table(rows)
    elif line.startswith("- "):
        while i < len(lines) and lines[i].startswith("- "):
            paragraph(lines[i][2:], style="List Bullet")
            i += 1
    elif line.startswith("    "):
        block = []
        while i < len(lines) and lines[i].startswith("    "):
            block.append(lines[i][4:])
            i += 1
        code_block(block)
    elif line.startswith("!["):
        m = re.fullmatch(r"!\[(.*)\]\((.*)\)", line.strip())
        figure(m.group(1), [p.strip() for p in m.group(2).split(" | ")])
        i += 1
    else:
        paragraph(line.strip())
        i += 1

# ------------------------------------------------ 3. Times New Roman everywhere

TNR = "Times New Roman"
MATH = "{http://schemas.openxmlformats.org/officeDocument/2006/math}oMath"


def times(rfonts):
    for attr in ("ascii", "hAnsi", "cs", "eastAsia"):
        rfonts.set(qn("w:" + attr), TNR)
    for attr in ("asciiTheme", "hAnsiTheme", "cstheme", "eastAsiaTheme"):
        rfonts.attrib.pop(qn("w:" + attr), None)


for part in doc.part.package.iter_parts():                 # the theme's heading and body fonts
    if str(part.partname).startswith("/word/theme/"):
        part._blob = re.sub(rb'(<a:(?:major|minor)Font><a:latin typeface=")[^"]*"', rb'\1Times New Roman"', part.blob)
styles = doc.styles.element
defaults = styles.find(qn("w:docDefaults")).find(qn("w:rPrDefault")).find(qn("w:rPr"))
if defaults.find(qn("w:rFonts")) is None:
    defaults.insert(0, OxmlElement("w:rFonts"))
footer_parts = [s.footer._element for s in doc.sections] + [s.first_page_footer._element for s in doc.sections]
numbering = doc.part.numbering_part.element
for level in numbering.iter(qn("w:lvl")):                  # bullets: a plain "•" in Times instead of Symbol
    fmt = level.find(qn("w:numFmt"))
    if fmt is not None and fmt.get(qn("w:val")) == "bullet":
        level.find(qn("w:lvlText")).set(qn("w:val"), "\u2022")
        rpr = level.find(qn("w:rPr"))
        if rpr is None:
            rpr = OxmlElement("w:rPr"); level.append(rpr)
        if rpr.find(qn("w:rFonts")) is None:
            rpr.insert(0, OxmlElement("w:rFonts"))
for root in [styles, body, numbering] + footer_parts:
    for rfonts in list(root.iter(qn("w:rFonts"))):
        if not any(a.tag == MATH for a in rfonts.iterancestors()):
            times(rfonts)

OUT.parent.mkdir(parents=True, exist_ok=True)
doc.save(str(OUT))
print(f"saved {OUT.relative_to(ROOT)}: figures {FIRST_FIGURE} to {figure_number - 1}")
