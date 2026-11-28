"""Independent OOXML reader/writer fixture; all data fictional."""
import sys, zipfile, io
from docx import Document
from docx.shared import Mm, Pt
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.opc.constants import RELATIONSHIP_TYPE as RT
from PIL import Image
from lxml import etree

W="http://schemas.openxmlformats.org/wordprocessingml/2006/main"
R="http://schemas.openxmlformats.org/officeDocument/2006/relationships"
P="http://schemas.openxmlformats.org/package/2006/relationships"
CT="http://schemas.openxmlformats.org/package/2006/content-types"
NS={"w":W}
def create(path):
    d=Document()
    s=d.sections[0]
    s.page_width=Mm(210);s.page_height=Mm(297)
    s.left_margin=Mm(30);s.right_margin=Mm(20);s.top_margin=Mm(25);s.bottom_margin=Mm(25)
    s.header.paragraphs[0].text="Cabeçalho fictício"
    s.footer.paragraphs[0].text="Rodapé fictício"
    p=d.add_paragraph();p.alignment=WD_ALIGN_PARAGRAPH.JUSTIFY
    p.paragraph_format.first_line_indent=Mm(15);p.paragraph_format.line_spacing=2
    run=p.add_run("Petição de teste");run.bold=True;run.font.name="Times New Roman";run.font.size=Pt(14)
    p.add_run("\tSímbolo §")
    link=OxmlElement("w:hyperlink");link.set(qn("r:id"),p.part.relate_to("https://example.org",RT.HYPERLINK,is_external=True))
    r=OxmlElement("w:r");t=OxmlElement("w:t");t.text="Fonte fictícia";r.append(t);link.append(r);p._p.append(link)
    note=OxmlElement("w:footnoteReference");note.set(qn("w:id"),"1");p.add_run()._r.append(note)
    img=io.BytesIO();Image.new("RGB",(60,40),(0,120,180)).save(img,"PNG");img.seek(0);d.add_paragraph().add_run().add_picture(img,width=Mm(20))
    table=d.add_table(rows=2,cols=2)
    for i,row in enumerate(table.rows):
        for j,c in enumerate(row.cells):c.text=f"Valor {i} {j}"
    p=d.add_paragraph("Segunda folha fictícia");p.paragraph_format.page_break_before=True
    d.save(path)
    with zipfile.ZipFile(path) as z: files={n:z.read(n) for n in z.namelist()}
    rel=etree.fromstring(files["word/_rels/document.xml.rels"]);etree.SubElement(rel,"{"+P+"}Relationship",Id="rIdFixtureNote",Type=R+"/footnotes",Target="footnotes.xml")
    ct=etree.fromstring(files["[Content_Types].xml"]);etree.SubElement(ct,"{"+CT+"}Override",PartName="/word/footnotes.xml",ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footnotes+xml")
    files["word/_rels/document.xml.rels"]=etree.tostring(rel);files["[Content_Types].xml"]=etree.tostring(ct)
    files["word/footnotes.xml"]=f'<w:footnotes xmlns:w="{W}"><w:footnote w:id="1"><w:p><w:r><w:t>Nota externa fictícia</w:t></w:r></w:p></w:footnote></w:footnotes>'.encode()
    with zipfile.ZipFile(path,"w",compression=zipfile.ZIP_DEFLATED) as z:
        for n,b in files.items():z.writestr(n,b)
def verify(path):
    d=Document(path)
    assert "Petição de teste" in d.paragraphs[0].text
    assert d.paragraphs[0].runs[0].bold
    assert d.paragraphs[0].runs[0].font.name=="Times New Roman"
    assert len(d.tables)==1 and d.tables[0].cell(1,1).text=="Valor 1 1"
    assert len(d.inline_shapes)==1
    assert d.sections[0].header.paragraphs[0].text=="Cabeçalho fictício"
    assert abs(d.sections[0].left_margin.mm-30)<.1
    assert d.paragraphs[-1].paragraph_format.page_break_before
    with zipfile.ZipFile(path) as z:
        assert "Nota externa fictícia" in z.read("word/footnotes.xml").decode()
        for n in z.namelist():
            if n.endswith((".xml",".rels")):etree.fromstring(z.read(n))
if __name__=="__main__":
    (create if sys.argv[1]=="create" else verify)(sys.argv[2])
