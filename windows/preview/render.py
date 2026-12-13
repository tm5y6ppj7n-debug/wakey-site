# Aperçu de l'interface sans Windows (utilisé par preview_test.go) : les polices embarquées de l'appli (fonts/ : Anton, Fira Sans,
# Bitter, Gelasio), DejaVu pour le monospace et les icônes.  python3 render.py widths CHARS.txt > widths.json   |   python3 render.py ops.json image.png
import json, sys
from PIL import Image, ImageDraw, ImageFont, ImageChops
import os
I=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','fonts')+'/'
F={'r':I+'wakey_fira_regular.ttf','b':I+'wakey_fira_semibold.ttf','i':I+'wakey_fira_italic.ttf','bi':I+'wakey_fira_semibolditalic.ttf',
   'da':I+'wakey_anton.ttf','db':I+'wakey_bitter_bold.ttf','dg':I+'wakey_gelasio_bold.ttf',
   'm':'/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf','ic':'/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'}
ICON={'':'⌂','':'▤','':'◆','':'?','':'☆','':'★','':'⌕','':'←','':'↗','':'›','':'⌄','':'⌃','':'⤓','':'✕','':'✓','':'↻'}
def key(f):
    if f.get('Icon'): return 'ic'
    if f.get('Mono'): return 'm'
    if f.get('Display'): return {'Wakey Bitter':'db','Wakey Gelasio':'dg'}.get(f.get('Face') or '','da')
    if f.get('Italic'): return 'bi' if f.get('Bold') else 'i'
    return 'b' if f.get('Bold') else 'r'
cache={}
def font(f):
    k=(key(f),max(1.0,f['Size']))
    if k not in cache: cache[k]=ImageFont.truetype(F[k[0]],k[1])
    return cache[k]
def col(c): return ((c>>16)&255,(c>>8)&255,c&255,(c>>24)&255)
def widths(path):
    chars=sorted(set(open(path,encoding='utf-8').read()))
    out={}
    for k,p in F.items():
        ft=ImageFont.truetype(p,1000)
        out[k]={ch:ft.getlength(ch) for ch in chars if ch not in '\n\r'}
    json.dump(out,sys.stdout,ensure_ascii=False)
def run(src,dst):
    d=json.load(open(src)); W,H=d['w'],d['h']
    base=Image.new('RGBA',(W,H),(0,0,0,255)); clip=None
    logo=Image.open(d['logo']).convert('RGBA')
    def layer(fn):
        nonlocal base
        ov=Image.new('RGBA',(W,H),(0,0,0,0)); fn(ImageDraw.Draw(ov),ov)
        if clip:
            m=Image.new('L',(W,H),0); ImageDraw.Draw(m).rectangle((clip[0],clip[1],clip[0]+clip[2]-1,clip[1]+clip[3]-1),fill=255)
            ov.putalpha(ImageChops.multiply(ov.getchannel('A'),m))
        base=Image.alpha_composite(base,ov)
    for op in d['ops']:
        t=op['op']; r=op.get('r')
        if t=='clip': clip=r; continue
        if t=='unclip': clip=None; continue
        if t=='fill':
            if r[2]>0 and r[3]>0: layer(lambda dr,ov: dr.rounded_rectangle((r[0],r[1],r[0]+r[2]-1,r[1]+r[3]-1),radius=op.get('rad',0),fill=col(op['c'])))
        elif t=='stroke':
            if r[2]>1 and r[3]>1: layer(lambda dr,ov: dr.rounded_rectangle((r[0],r[1],r[0]+r[2]-1,r[1]+r[3]-1),radius=op.get('rad',0),outline=col(op['c']),width=max(1,round(op['w']))))
        elif t=='circle':
            x,y,rad=op['x'],op['y'],op.get('rad',0)
            layer(lambda dr,ov: dr.ellipse((x-rad,y-rad,x+rad,y+rad),fill=col(op['c'])))
        elif t in ('lines','poly','grad'):
            p=op['p']; xy=[(p[i],p[i+1]) for i in range(0,len(p),2)]
            if t=='lines': layer(lambda dr,ov: dr.line(xy,fill=col(op['c']),width=max(1,round(op.get('w',1)))))
            elif t=='poly': layer(lambda dr,ov: dr.polygon(xy,fill=col(op['c'])))
            else:
                def g(dr,ov):
                    xs=[q[0] for q in xy]; x0,x1=min(xs),max(xs); c1,c2=col(op['c']),col(op['c2'])
                    grad=Image.new('RGBA',(W,H),(0,0,0,0)); gd=ImageDraw.Draw(grad)
                    for x in range(max(0,x0),min(W,x1+1)):
                        tt=(x-x0)/max(1,x1-x0); gd.line([(x,0),(x,H)],fill=tuple(round(c1[i]+(c2[i]-c1[i])*tt) for i in range(4)))
                    m=Image.new('L',(W,H),0); ImageDraw.Draw(m).polygon(xy,fill=255)
                    ov.paste(grad,(0,0),m)
                layer(g)
        elif t=='logo':
            layer(lambda dr,ov: ov.paste(logo.resize((r[2],r[3]),Image.LANCZOS),(r[0],r[1])))
        elif t=='text':
            s=op.get('s',''); fo=op['f']
            if fo.get('Icon'): s=''.join(ICON.get(ch,'?') for ch in s)
            ft=font(fo); c=col(op['c'])
            def f(dr,ov,s=s,ft=ft,c=c):
                w=dr.textlength(s,font=ft); asc,desc=ft.getmetrics()
                y=r[1]+(r[3]-(asc+desc))/2
                x=r[0] if op['al']==0 else r[0]+(r[2]-w)/2 if op['al']==1 else r[0]+r[2]-w
                dr.text((x,y),s,font=ft,fill=c)
            layer(f)
    base.convert('RGB').save(dst)
if sys.argv[1]=='widths': widths(sys.argv[2])
else: run(sys.argv[1],sys.argv[2])
