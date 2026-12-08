"""Gera os quatro PDFs e DOCX da entrega a partir de fontes Markdown locais.

Dependencias documentais isoladas: scripts/documentation/requirements.txt.
Nao carrega a aplicacao, credenciais, banco ou rede.
"""
from __future__ import annotations
import argparse, json, re, textwrap, xml.etree.ElementTree as ET
from html import escape
from pathlib import Path
from markdown_it import MarkdownIt
from PIL import Image, ImageDraw, ImageFont
from docx import Document
from docx.shared import Cm, Pt, RGBColor
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.opc.constants import RELATIONSHIP_TYPE as REL
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import BaseDocTemplate, Frame, PageTemplate, Paragraph, Spacer, PageBreak, KeepTogether, LongTable, TableStyle, Image as PDFImage, Preformatted
from reportlab.platypus.tableofcontents import TableOfContents

ROOT=Path(__file__).resolve().parents[1]
SOURCE=ROOT/'docs/entrega-final'
OUTPUT=ROOT/'entrega-final'
FONT=Path('C:/Windows/Fonts')
PURPLE='#5525AF'; INK='#172033'; MUTED='#546174'; PALE='#F2EEFA'
DOCS=[('DOCUMENTO_TECNICO','HospedJa_Documento_Tecnico_Final','Orientador e equipe tecnica'),('MANUAL_USUARIO','HospedJa_Manual_do_Usuario','Cliente, guia, hotel e administrador')]
# Edicao impressa em capa e rodape; o manual do usuario descreve a versao publicada em producao.
EDITION={'MANUAL_USUARIO':('07/12/2026','7 de dezembro de 2026','b921302')}
# Linhas de autoria da capa; documentos sem entrada nao imprimem nada a mais.
CREDITS={'MANUAL_USUARIO':['Professor orientador: Marcus Artiaga Colantoni','Equipe: Luiz Felipe Ferraresso, João Lucas, Vitor, Enzo e Igor']}
CURRENT={'edition':('03/12/2026','3 de dezembro de 2026','929bf72')}
md=MarkdownIt('commonmark',{'html':False}).enable('table')

def slug(text):return re.sub(r'[^a-zA-Z0-9]+','_',text).strip('_')[:30]
def image_path(reference):
    file=(SOURCE/reference).resolve()
    if not file.is_relative_to(ROOT) or not file.is_file():raise ValueError('Imagem local ausente: '+reference)
    return file

def parse(text):
    tokens=md.parse(text);out=[];i=0;lists=[];prefix=''
    while i<len(tokens):
        t=tokens[i]
        if t.type in ['bullet_list_open','ordered_list_open']:lists.append({'ordered':t.type=='ordered_list_open','n':t.attrGet('start') or 1})
        elif t.type in ['bullet_list_close','ordered_list_close']:lists.pop()
        elif t.type=='list_item_open':
            item=lists[-1];prefix=str(item['n'])+'. ' if item['ordered'] else '• ';item['n']+=1
        elif t.type=='heading_open':
            val=tokens[i+1];out.append({'kind':'heading','level':int(t.tag[1]),'text':val.content,'tokens':val.children,'anchor':'s_'+str(len(out))+'_'+slug(val.content)});i+=2
        elif t.type=='paragraph_open':
            val=tokens[i+1];children=val.children or []
            if len(children)==1 and children[0].type=='image':out.append({'kind':'image','src':children[0].attrGet('src'),'alt':children[0].content})
            else:out.append({'kind':'paragraph','text':val.content,'tokens':children,'prefix':prefix,'indent':len(lists)});prefix=''
            i+=2
        elif t.type=='table_open':
            rows=[];row=[];i+=1
            while tokens[i].type!='table_close':
                if tokens[i].type=='tr_open':row=[]
                elif tokens[i].type=='inline':row.append(tokens[i].children or [])
                elif tokens[i].type=='tr_close':rows.append(row)
                i+=1
            if rows and len({len(r) for r in rows})!=1:raise ValueError('Tabela irregular')
            out.append({'kind':'table','rows':rows})
        elif t.type=='fence':out.append({'kind':'code','text':t.content})
        i+=1
    return out

def rich(tokens):
    output=[]
    for t in tokens or []:
        if t.type=='text':output.append(escape(t.content))
        elif t.type=='code_inline':output.append('<font name="DocMono" size="8">'+escape(t.content)+'</font>')
        elif t.type=='strong_open':output.append('<b>')
        elif t.type=='strong_close':output.append('</b>')
        elif t.type=='em_open':output.append('<i>')
        elif t.type=='em_close':output.append('</i>')
        elif t.type in ['softbreak','hardbreak']:output.append('<br/>' if t.type=='hardbreak' else ' ')
        elif t.type=='link_open':output.append('<a href="'+escape(t.attrGet('href') or '',quote=True)+'" color="'+PURPLE+'">')
        elif t.type=='link_close':output.append('</a>')
    return ''.join(output)

def fonts():
    for name,file in [('DocBody','arial.ttf'),('DocBold','arialbd.ttf'),('DocItalic','ariali.ttf'),('DocMono','consola.ttf')]:pdfmetrics.registerFont(TTFont(name,str(FONT/file)))
    pdfmetrics.registerFontFamily('DocBody',normal='DocBody',bold='DocBold',italic='DocItalic',boldItalic='DocBold')

def pdf_styles():
    base=ParagraphStyle('body',fontName='DocBody',fontSize=9.4,leading=14,textColor=colors.HexColor(INK),spaceAfter=8,splitLongWords=True)
    return {'body':base,'h2':ParagraphStyle('h2',parent=base,fontName='DocBold',fontSize=16,leading=21,spaceBefore=19,spaceAfter=10,keepWithNext=True),
        'h4':ParagraphStyle('h4',parent=base,fontName='DocBold',fontSize=10.2,leading=14,spaceBefore=9,spaceAfter=5,keepWithNext=True,textColor=colors.HexColor(INK)),
        'toc2':ParagraphStyle('toc2',parent=base,fontSize=8.6,leading=12,leftIndent=30,firstLineIndent=-12,spaceBefore=0,textColor=colors.HexColor(MUTED)),
        'h3':ParagraphStyle('h3',parent=base,fontName='DocBold',fontSize=11.5,leading=16,spaceBefore=12,spaceAfter=7,keepWithNext=True,textColor=colors.HexColor(PURPLE)),
        'cell':ParagraphStyle('cell',parent=base,fontSize=7.7,leading=10.7,spaceAfter=0),
        'th':ParagraphStyle('th',parent=base,fontName='DocBold',fontSize=7.7,leading=10.7,textColor=colors.white,spaceAfter=0),
        'small':ParagraphStyle('small',parent=base,fontSize=8,leading=11,textColor=colors.HexColor(MUTED)),
        'title':ParagraphStyle('title',parent=base,fontName='DocBold',fontSize=29,leading=37,spaceAfter=20),
        'brand':ParagraphStyle('brand',parent=base,fontName='DocBold',fontSize=42,leading=52,textColor=colors.HexColor(PURPLE),spaceAfter=18),
        'toc':ParagraphStyle('toc',parent=base,fontSize=10,leading=15,leftIndent=12,firstLineIndent=-12,spaceBefore=5),
        'code':ParagraphStyle('code',parent=base,fontName='DocMono',fontSize=7.5,leading=11,backColor=colors.HexColor(PALE),borderPadding=8)}

class Book(BaseDocTemplate):
    def __init__(self,target,title):
        self.short_title=title;self.page_map={};self.toc_deep=CURRENT.get('deep',False)
        super().__init__(str(target),pagesize=A4,leftMargin=46,rightMargin=46,topMargin=54,bottomMargin=48,title=title,author='CodeSync - UNIUBE',pageCompression=1)
        self.addPageTemplates(PageTemplate(id='book',frames=Frame(self.leftMargin,self.bottomMargin,self.width,self.height,id='normal',leftPadding=0,rightPadding=0,topPadding=0,bottomPadding=0),onPage=self.paint))
    def paint(self,canvas,doc):
        canvas.saveState()
        if doc.page>1:
            canvas.setFont('DocBold',8);canvas.setFillColor(colors.HexColor(PURPLE));canvas.drawString(46,A4[1]-30,'HospedJá')
            canvas.setFont('DocBody',7.5);canvas.setFillColor(colors.HexColor(MUTED));canvas.drawRightString(A4[0]-46,A4[1]-30,self.short_title)
            canvas.setStrokeColor(colors.HexColor('#DCD5EA'));canvas.line(46,A4[1]-38,A4[0]-46,A4[1]-38)
        canvas.setFont('DocBody',7);canvas.setFillColor(colors.HexColor(MUTED));canvas.drawString(46,27,'CodeSync · %s · base %s'%(CURRENT['edition'][0],CURRENT['edition'][2]));canvas.drawRightString(A4[0]-46,27,str(doc.page));canvas.restoreState()
    def afterFlowable(self,flowable):
        if hasattr(flowable,'outline'):
            level,title,key=flowable.outline;self.canv.bookmarkPage(key);self.canv.addOutlineEntry(title,key,level=level,closed=True)
            if level<=1 and (self.toc_deep or level==0):self.notify('TOCEntry',(level,title,self.page,key))
            if level==0:self.page_map[key]=self.page

def plain(tokens):return ''.join(t.content if t.type not in ['softbreak','hardbreak'] else ' ' for t in tokens if t.type in ['text','code_inline','softbreak','hardbreak'])

def render_pdf(blocks,target,title,audience):
    styles=pdf_styles();story=[Spacer(1,78),Paragraph('HospedJá',styles['brand']),Paragraph(escape(title),styles['title']),Paragraph(escape(audience),styles['h3']),Spacer(1,20),Paragraph('Projeto de Software 2 · UNIUBE · CodeSync · Grupo 3',styles['body']),*[Paragraph(escape(line),styles['body']) for line in CURRENT['credits']],Paragraph('Edição de '+CURRENT['edition'][1],styles['body']),Paragraph('Código de referência: main '+CURRENT['edition'][2]+'<br/>Documento de entrega com fontes e anexos versionados.',styles['small']),PageBreak(),Paragraph('Sumário',styles['h2'])]
    toc=TableOfContents();toc.levelStyles=[styles['toc'],styles['toc2']];toc.dotsMinLevel=0;story.extend([toc,PageBreak()])
    for b in blocks:
        kind=b['kind']
        if kind=='heading':
            if b['level']==1:continue
            p=Paragraph(escape(b['text']),styles[{2:'h2',3:'h3'}.get(b['level'],'h4')]);p.outline=({2:0,3:1}.get(b['level'],2),b['text'],b['anchor']);story.append(p)
        elif kind=='paragraph':
            prefix=escape(b['prefix']);style=styles['body']
            if b['prefix']:style=ParagraphStyle('list',parent=style,leftIndent=12*max(1,b['indent']),firstLineIndent=-10,spaceAfter=5)
            story.append(Paragraph(prefix+rich(b['tokens']),style))
        elif kind=='table':
            count=len(b['rows'][0]);first=plain(b['rows'][0][0]);weights=[.30,.70] if count==2 else [.18,.36,.46] if count==3 else [.10,.34,.19,.37]
            if first=='Método':weights=[.11,.43,.46]
            if count not in [2,3,4]:weights=[1/count]*count
            rows=[[Paragraph(rich(cell),styles['th'] if i==0 else styles['cell']) for cell in row] for i,row in enumerate(b['rows'])]
            table=LongTable(rows,colWidths=[(A4[0]-92)*w for w in weights],repeatRows=1,hAlign='LEFT')
            table.setStyle(TableStyle([('BACKGROUND',(0,0),(-1,0),colors.HexColor(PURPLE)),('ROWBACKGROUNDS',(0,1),(-1,-1),[colors.white,colors.HexColor('#F7F5FB')]),('VALIGN',(0,0),(-1,-1),'TOP'),('LEFTPADDING',(0,0),(-1,-1),7),('RIGHTPADDING',(0,0),(-1,-1),7),('TOPPADDING',(0,0),(-1,-1),6),('BOTTOMPADDING',(0,0),(-1,-1),6),('LINEBELOW',(0,0),(-1,0),.5,colors.HexColor(PURPLE)),('LINEBELOW',(0,1),(-1,-1),.25,colors.HexColor('#E3DDEE'))]))
            story.extend([table,Spacer(1,11)])
        elif kind=='image':
            file=image_path(b['src']);w,h=Image.open(file).size;scale=min((A4[0]-92)/w,540/h);CURRENT['fig']=CURRENT.get('fig',0)+1;caption=('Figura %d · '%CURRENT['fig'] if CURRENT.get('deep') else '')+b['alt'];heads=[]
            # Titulos imediatamente antes da figura acompanham a figura, para nao ficarem soltos no pe da pagina.
            while story and hasattr(story[-1],'outline'):heads.insert(0,story.pop())
            story.extend([KeepTogether(heads+[PDFImage(str(file),width=w*scale,height=h*scale),Spacer(1,5),Paragraph(escape(caption),styles['small'])]),Spacer(1,9)])
        elif kind=='code':story.extend([Preformatted(b['text'],styles['code'],maxLineLength=95),Spacer(1,8)])
    doc=Book(target,title);doc.multiBuild(story);return doc.page_map

def word_link(paragraph,text,href,anchor=False):
    link=OxmlElement('w:hyperlink')
    if anchor:link.set(qn('w:anchor'),href)
    else:link.set(qn('r:id'),paragraph.part.relate_to(href,REL.HYPERLINK,is_external=True))
    run=OxmlElement('w:r');props=OxmlElement('w:rPr');color=OxmlElement('w:color');color.set(qn('w:val'),PURPLE[1:]);props.append(color);run.append(props);value=OxmlElement('w:t');value.text=text;run.append(value);link.append(run);paragraph._p.append(link)

def word_inline(paragraph,tokens):
    bold=False;italic=False;link=None;link_text=[]
    for t in tokens:
        if t.type=='strong_open':bold=True
        elif t.type=='strong_close':bold=False
        elif t.type=='em_open':italic=True
        elif t.type=='em_close':italic=False
        elif t.type=='link_open':link=t.attrGet('href');link_text=[]
        elif t.type=='link_close':word_link(paragraph,''.join(link_text),link);link=None
        elif t.type in ['text','code_inline','softbreak','hardbreak']:
            value='\n' if t.type=='hardbreak' else ' ' if t.type=='softbreak' else t.content
            if link is not None:link_text.append(value);continue
            run=paragraph.add_run(value);run.bold=bold;run.italic=italic
            if t.type=='code_inline':run.font.name='Consolas';run.font.size=Pt(8.8)

def field(paragraph,instruction,placeholder='1'):
    node=OxmlElement('w:fldSimple');node.set(qn('w:instr'),instruction);run=OxmlElement('w:r');text=OxmlElement('w:t');text.text=placeholder;run.append(text);node.append(run);paragraph._p.append(node)

def render_word(blocks,target,title,audience):
    doc=Document();section=doc.sections[0];section.page_width=Cm(21);section.page_height=Cm(29.7)
    section.top_margin=Cm(2.0);section.bottom_margin=Cm(1.8);section.left_margin=section.right_margin=Cm(1.9)
    normal=doc.styles['Normal'];normal.font.name='Arial';normal.font.size=Pt(10.5);normal.font.color.rgb=RGBColor.from_string(INK[1:]);normal.paragraph_format.space_after=Pt(7);normal.paragraph_format.line_spacing=1.14
    for name,size in [('Title',31),('Heading 1',17),('Heading 2',12.5),('Heading 3',11)]:
        style=doc.styles[name];style.font.name='Arial';style.font.size=Pt(size);style.font.color.rgb=RGBColor.from_string(PURPLE[1:]);style.paragraph_format.keep_with_next=True;style.paragraph_format.space_before=Pt(15);style.paragraph_format.space_after=Pt(8)
    lang=OxmlElement('w:lang');lang.set(qn('w:val'),'pt-BR');normal.element.get_or_add_rPr().append(lang)
    doc.core_properties.title=title;doc.core_properties.author='CodeSync - UNIUBE';doc.core_properties.subject=audience;doc.core_properties.language='pt-BR'
    header=section.header.paragraphs[0];header.text='HospedJá · '+title;header.style='Caption'
    footer=section.footer.paragraphs[0];footer.alignment=WD_ALIGN_PARAGRAPH.RIGHT;footer.add_run('CodeSync · '+CURRENT['edition'][0]+' · Página ');field(footer,'PAGE');footer.add_run(' de ');field(footer,'NUMPAGES')
    doc.add_paragraph('HospedJá','Title');doc.add_paragraph(title,'Subtitle');doc.add_paragraph(audience)
    doc.add_paragraph('Projeto de Software 2 · UNIUBE · CodeSync · Grupo 3');[doc.add_paragraph(line) for line in CURRENT['credits']];doc.add_paragraph('Edição de '+CURRENT['edition'][1]);doc.add_paragraph('Código de referência: main '+CURRENT['edition'][2])
    doc.add_page_break();doc.add_heading('Sumário',level=1)
    for b in blocks:
        if b['kind']=='heading' and b['level']==2:word_link(doc.add_paragraph(),b['text'],b['anchor'],anchor=True)
    doc.add_page_break();bookmark=1
    for b in blocks:
        kind=b['kind']
        if kind=='heading':
            if b['level']==1:continue
            p=doc.add_heading(b['text'],level=b['level']-1);start=OxmlElement('w:bookmarkStart');start.set(qn('w:id'),str(bookmark));start.set(qn('w:name'),b['anchor']);end=OxmlElement('w:bookmarkEnd');end.set(qn('w:id'),str(bookmark));p._p.insert(0,start);p._p.append(end);bookmark+=1
        elif kind=='paragraph':
            p=doc.add_paragraph();p.add_run(b['prefix']);word_inline(p,b['tokens'])
            if b['prefix']:p.paragraph_format.left_indent=Cm(.45*max(1,b['indent']));p.paragraph_format.first_line_indent=Cm(-.3)
        elif kind=='table':
            columns=len(b['rows'][0]);tab=doc.add_table(rows=0,cols=columns);tab.style='Table Grid';tab.autofit=False
            weights=[.30,.70] if columns==2 else [.18,.36,.46] if columns==3 else [.10,.34,.19,.37] if columns==4 else [1/columns]*columns
            if plain(b['rows'][0][0])=='Método':weights=[.11,.43,.46]
            for col,weight in zip(tab.columns,weights):col.width=Cm(17.2*weight)
            for i,row in enumerate(b['rows']):
                cells=tab.add_row().cells
                trprops=tab.rows[-1]._tr.get_or_add_trPr();cant=OxmlElement('w:cantSplit');trprops.append(cant)
                if i==0:repeat=OxmlElement('w:tblHeader');trprops.append(repeat)
                for cell,tokens,weight in zip(cells,row,weights):
                    cell.width=Cm(17.2*weight)
                    p=cell.paragraphs[0];word_inline(p,tokens);p.paragraph_format.space_after=Pt(3);p.paragraph_format.line_spacing=1.05
                    for run in p.runs:run.font.size=Pt(8.5)
                    shading=OxmlElement('w:shd');shading.set(qn('w:fill'),PURPLE[1:] if i==0 else 'F7F5FB' if i%2 else 'FFFFFF');cell._tc.get_or_add_tcPr().append(shading)
                    if i==0:
                        for run in p.runs:run.bold=True;run.font.color.rgb=RGBColor(255,255,255)
            doc.add_paragraph().paragraph_format.space_after=Pt(3)
        elif kind=='image':
            file=image_path(b['src']);w,h=Image.open(file).size;scale=min(6.6/w,7.4/h);p=doc.add_paragraph();p.alignment=WD_ALIGN_PARAGRAPH.CENTER;shape=p.add_run().add_picture(str(file),width=Cm(w*scale*2.54));shape._inline.docPr.set('descr',b['alt']);CURRENT['figw']=CURRENT.get('figw',0)+1;doc.add_paragraph(('Figura %d · '%CURRENT['figw'] if CURRENT.get('deep') else '')+b['alt'],'Caption')
        elif kind=='code':
            p=doc.add_paragraph();r=p.add_run(b['text']);r.font.name='Consolas';r.font.size=Pt(8)
    doc.save(target)

def diagram(name,title,labels):
    folder=SOURCE/'imagens';folder.mkdir(exist_ok=True)
    width,height=1300,180+len(labels)*175;im=Image.new('RGB',(width,height),'white');draw=ImageDraw.Draw(im);font=ImageFont.truetype(str(FONT/'arial.ttf'),30);bold=ImageFont.truetype(str(FONT/'arialbd.ttf'),34)
    draw.text((65,42),title,font=bold,fill=PURPLE)
    graph=ET.Element('mxGraphModel',dx='1200',dy=str(height),grid='1',page='1',pageWidth='1300',pageHeight=str(height));tree=ET.SubElement(graph,'root');ET.SubElement(tree,'mxCell',id='0');ET.SubElement(tree,'mxCell',id='1',parent='0')
    for i,label in enumerate(labels):
        y=125+i*175;draw.rounded_rectangle((65,y,1235,y+130),radius=18,fill=PALE,outline=PURPLE,width=3)
        lines=textwrap.wrap(label,width=66);draw.multiline_text((95,y+23),'\n'.join(lines),font=font,fill=INK,spacing=9)
        cell=ET.SubElement(tree,'mxCell',id=str(i+2),value=label,style='rounded=1;whiteSpace=wrap;html=0;fillColor=#F2EEFA;strokeColor=#5525AF;fontColor=#172033;fontSize=28;',vertex='1',parent='1');ET.SubElement(cell,'mxGeometry',x='65',y=str(y),width='1170',height='130',attrib={'as':'geometry'})
        if i:
            draw.line((650,y-43,650,y-7),fill=PURPLE,width=4);draw.polygon([(642,y-16),(658,y-16),(650,y-4)],fill=PURPLE)
            edge=ET.SubElement(tree,'mxCell',id='e'+str(i),edge='1',parent='1',source=str(i+1),target=str(i+2),style='endArrow=classic;strokeColor=#5525AF;');ET.SubElement(edge,'mxGeometry',relative='1',attrib={'as':'geometry'})
    im.save(folder/(name+'.png'));doc=ET.Element('mxfile',host='app.diagrams.net');dia=ET.SubElement(doc,'diagram',name=title,id=name);dia.append(graph);ET.ElementTree(doc).write(folder/(name+'.drawio'),encoding='utf-8',xml_declaration=True)
    (folder/(name+'.json')).write_text(json.dumps({'title':title,'nodes':labels},ensure_ascii=False,indent=2),encoding='utf8')

def expand(text):
    """Resolve [[INCLUIR arquivo.md LETRA Titulo]]: a Parte vira capitulo nivel 2 e seus capitulos recebem a letra."""
    def one(m):
        file,letter,title=m.group(1),m.group(2),(m.group(3) or '').strip()
        body=(SOURCE/'manual-usuario'/file).read_text(encoding='utf8').strip(chr(10))
        if letter:
            body=re.sub(r'^## (\d+) (.*)$',lambda x:'### %s.%s %s'%(letter,x.group(1),x.group(2)),body,flags=re.M)
            body=re.sub(r'^### (\d+)\.(\d+) (.*)$',lambda x:'#### %s.%s.%s %s'%(letter,x.group(1),x.group(2),x.group(3)),body,flags=re.M)
            body='## '+title+chr(10)*2+body
        return body
    return re.sub(r'^\[\[INCLUIR (\S+)(?: (\w))?(?: (.*))?\]\]$',one,text,flags=re.M)

def main():
    parser=argparse.ArgumentParser();parser.add_argument('--only',choices=[d[0] for d in DOCS]);args=parser.parse_args();OUTPUT.mkdir(exist_ok=True);fonts()
    diagram('arquitetura','Arquitetura do HospedJá',['Navegador React SPA | Android Capacitor com o mesmo frontend','HTTPS | Nginx na EC2 | origem autorizada e API REST','Express: contexto, segurança, autenticação, validação e rotas','Serviços: catálogo, reserva, guia, pagamento, SAC e decisões humanas','Transações e auditoria | SQL parametrizado | pool mysql2','RDS MySQL privado com TLS | mídia em volume persistente','Integrações por HTTPS: Mercado Pago, SES, DeepSeek | ViaCEP no cliente'])
    diagram('reserva-pagamento','Reserva e conferência financeira',['Pesquisar cidade, período e grupo; escolher quarto ou passeio','Servidor confere elegibilidade, preço e disponibilidade','Reserva PENDENTE | passeio exige aceite do guia antes de pagar','Checkout Pro de teste | intenção/idempotência antes da chamada','Consulta verificada: referência, valor, BRL, ambiente e recebedor','Aprovado: reserva CONFIRMADA | pendente/recusado: acompanhar','Pendente sem cobrança: cancelamento permitido após conferência','Pago: pedido de estorno total, decisão humana e execução explícita','Provedor confirma estorno: pagamento ESTORNADO e reserva CANCELADA'])
    diagram('publicacao','Publicação profissional',['Responsável salva dados, endereço, quartos e fotos em rascunho','Servidor valida completude, vínculo, restrições e versão','Envio para análise com idempotência | estado ENVIADA','ADMIN confere conteúdo, fotos e informações necessárias','Aprovação publica; reprovação informa motivo para correção','Mudanças de apresentação/fotos voltam à revisão; histórico preservado'])
    manifest=[]
    for key,file,audience in DOCS:
        if args.only and key!=args.only:continue
        text=(SOURCE/(key+'.md')).read_text(encoding='utf8')
        if '[[ANEXOS_TECNICOS]]' in text:text=text.replace('[[ANEXOS_TECNICOS]]',(SOURCE/'ANEXOS_TECNICOS.md').read_text(encoding='utf8'))
        text=expand(text);CURRENT.update(edition=EDITION.get(key,('03/12/2026','3 de dezembro de 2026','929bf72')),deep=key=='MANUAL_USUARIO',credits=CREDITS.get(key,[]),fig=0,figw=0)
        blocks=parse(text);title=next(b['text'] for b in blocks if b['kind']=='heading' and b['level']==1)
        pages=render_pdf(blocks,OUTPUT/(file+'.pdf'),title,audience);render_word(blocks,OUTPUT/(file+'.docx'),title,audience)
        record={'source':key+'.md','title':title,'pdf':file+'.pdf','docx':file+'.docx','chapters':len(pages),'blocks':len(blocks),'pdfPageMap':pages};manifest.append(record);print(json.dumps({k:v for k,v in record.items() if k!='pdfPageMap'},ensure_ascii=True),flush=True)
    (SOURCE/'geracao.json').write_text(json.dumps(manifest,ensure_ascii=False,indent=2)+'\n',encoding='utf8')

if __name__=='__main__':main()
