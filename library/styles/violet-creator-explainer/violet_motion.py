"""Motion kit for the 'Violet Creator Explainer' style. 720x1280, 30 fps, PIL + numpy.
Every function takes an RGBA/RGB PIL frame and t = seconds since the element began; returns a new RGBA frame.
Fonts: Poppins Light/Regular/Medium/SemiBold .ttf in FONTS (falls back to Arial, which is only a preview)."""
import os, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter
W,H,FPS=720,1280,30
FONTS=os.environ.get('FONTS','.')
ACC0,ACC1=(123,47,247),(201,182,245); FLASH=(106,63,201); PAPER=(253,253,253); DARK=(24,24,26)
INK=(30,30,34); LAV=(222,205,251); LAVINK=(138,85,224)
def font(sz,w='Medium'):
    for p in (os.path.join(FONTS,f'Poppins-{w}.ttf'),'C:/Windows/Fonts/'+('arialbd.ttf' if w=='SemiBold' else 'arial.ttf')):
        if os.path.exists(p): return ImageFont.truetype(p,sz)
    return ImageFont.load_default(sz)
def clamp(x): return max(0.0,min(1.0,x))
def out(x): return 1-(1-clamp(x))**3
def io(x): x=clamp(x); return 4*x**3 if x<.5 else 1-(-2*x+2)**3/2
def back(x): x=clamp(x)-1; return 1+2.2*x**3+1.2*x**2
def layer(): return Image.new('RGBA',(W,H),(0,0,0,0))
def fade(im,a):
    im=im.copy(); im.putalpha(im.getchannel('A').point(lambda v:int(v*clamp(a)))); return im
def gradient(size,x0,x1,c0=ACC0,c1=ACC1):
    k=np.clip((np.arange(size[0])-x0)/max(1,x1-x0),0,1)[None,:,None]
    a=np.array(c0)*(1-k)+np.array(c1)*k
    return Image.fromarray(np.repeat(a,size[1],0).astype(np.uint8),'RGB').convert('RGBA')

def words(base,line,t,starts,cy,sz=44,w='Medium',color=(255,255,255),accent=False,glow=(0,0,0,110),cx=360):
    """One caption line. starts[i] = time word i is spoken (same clock as t). Each word wipes in L->R over 0.13 s."""
    f=font(sz,w); ws=line.split(); sp=f.getlength(' ')
    total=sum(f.getlength(s) for s in ws)+sp*(len(ws)-1); x=cx-total/2; mask=Image.new('L',(W,H),0)
    for s,st in zip(ws,starts):
        n=f.getlength(s); p=clamp((t-st)/.13)
        if p>0:
            m=Image.new('L',(W,H),0); ImageDraw.Draw(m).text((x,cy),s,font=f,fill=255,anchor='lm')
            edge=x+(n+40)*p
            ramp=np.clip((edge-np.arange(W))/40,0,1)
            a=(np.array(m)*ramp[None,:]*min(1,p*1.5)).astype(np.uint8)
            mask=Image.fromarray(np.maximum(np.array(mask),a))
        x+=n+sp
    fill=gradient((W,H),cx-total/2,cx+total/2) if accent else Image.new('RGBA',(W,H),color+(255,))
    sh=Image.new('RGBA',(W,H),glow[:3]+(0,)); sh.putalpha(mask.filter(ImageFilter.GaussianBlur(9)).point(lambda v:min(255,int(v*glow[3]/110))))
    fill.putalpha(mask)
    return Image.alpha_composite(Image.alpha_composite(base.convert('RGBA'),sh),fill)

def punch(frame,scale,cx=360,cy=420):
    """Zoom about (cx,cy)."""
    s=max(1.0,scale); cw,ch=W/s,H/s
    x=min(max(cx-cx/s,0),W-cw); y=min(max(cy-cy/s,0),H-ch)
    return frame.resize((W,H),Image.LANCZOS,box=(x,y,x+cw,y+ch))
def open_zoom(t): return 1+1.0*(1-out(t/.6))            # 2.0x -> 1.0x, t from 0.40 s
def end_push(t):  return 1+.22*io(t/.6)+.08*clamp((t-.6)/1.0)  # 1.0 -> 1.22 -> 1.30
def bottom_shade(frame,y0=640,y1=1200,strength=.95):
    a=(np.clip((np.arange(H)-y0)/(y1-y0),0,1)**1.3*strength*255).astype(np.uint8)
    sh=Image.new('RGBA',(W,H),(4,2,12,0)); sh.putalpha(Image.fromarray(np.repeat(a[:,None],W,1)))
    return Image.alpha_composite(frame.convert('RGBA'),sh)

def flash(frame,t):
    """Violet flash transition, 14 frames: duotone x3, white, duotone, flicker."""
    i=int(t*FPS); g=np.array(frame.convert('L'),float)[...,None]/255
    duo=np.array(FLASH)*(1-g*.55)+np.array((190,170,240))*g*.55
    yy,xx=np.mgrid[0:H,0:W]
    band=np.clip(1-np.abs(yy-(1330-i*90)+xx*.25)/230,0,1)[...,None]
    white=i in (3,9,11)
    a=duo*(1-band)+248*band
    if white: a=a*.04+np.array((248,246,252))*.96
    return Image.fromarray(a.astype(np.uint8)).convert('RGBA')

def rounded(img,box,r,alpha=1.0,base=None):
    x0,y0,x1,y1=[int(v) for v in box]; w,h=max(1,x1-x0),max(1,y1-y0)
    s=max(w/img.width,h/img.height); im=img.resize((max(w,int(img.width*s)+1),max(h,int(img.height*s)+1)))
    ox,oy=(im.width-w)//2,(im.height-h)//2; im=im.crop((ox,oy,ox+w,oy+h)).convert('RGBA')
    m=Image.new('L',(w,h),0); ImageDraw.Draw(m).rounded_rectangle((0,0,w-1,h-1),min(r,h//2,w//2),fill=int(255*alpha))
    base.paste(im,(x0,y0),m); return base

def watch_card(clip,t,name,subs,avatar,plain,accent):
    """White page: footage shrinks from full frame to a 624x556 card (0.45 s), then header + label.
    At t=0.9 it squashes to a 8px rule (0.35 s)."""
    base=Image.new('RGBA',(W,H),PAPER+(255,))
    k=out(t/.45); c=io((t-.9)/.35)
    full=(0,0,W,H); card=(48,367,671,923)
    box=[a+(b-a)*k for a,b in zip(full,card)]
    mid=645; box[1]=box[1]+(mid-4-box[1])*c; box[3]=box[3]+(mid+4-box[3])*c
    rounded(clip,box,14,1,base)
    head=layer(); d=ImageDraw.Draw(head)
    if avatar is not None: rounded(avatar,(48,246,140,338),46,1,head)
    head=words(head,name,t,[.25]*len(name.split()),272,46,'Medium',INK,glow=(0,0,0,0),cx=160+font(46).getlength(name)/2)
    head=words(head,subs,t,[.32]*len(subs.split()),316,32,'Regular',INK,glow=(0,0,0,0),cx=160+font(32,'Regular').getlength(subs)/2)
    base=Image.alpha_composite(base,fade(head,1-c*1.5))
    lab=layer(); a=font(48,'Regular').getlength(plain+' '); b=font(58,'SemiBold').getlength(accent); x=360-(a+b)/2
    lab=words(lab,plain,t,[.2]*9,975,48,'Regular',INK,glow=(0,0,0,0),cx=x+font(48,'Regular').getlength(plain)/2)
    lab=words(lab,accent,t,[.25],969,58,'SemiBold',accent=True,glow=(0,0,0,0),cx=x+a+b/2)
    return Image.alpha_composite(base,fade(lab,1-c*2))

def slide_card(clip,t,under=None):
    """Rounded 504x894 card slides in from the right (0.33 s); at t=0.95 it expands to full frame with blur (0.3 s)."""
    base=(under or Image.new('RGBA',(W,H),PAPER+(255,))).convert('RGBA')
    dx=(1-out(t/.33))*640; e=io((t-.95)/.3)
    box=[a+(b-a)*e for a,b in zip((108+dx,192,612+dx,1086),(0,0,W,H))]
    im=rounded(clip,box,int(30*(1-e)),1,base)
    r=14*np.sin(np.pi*e); 
    return im.filter(ImageFilter.GaussianBlur(float(r))) if r>.5 else im

def whip(frame,t,dur=.2):
    """Horizontal blur + slide-in from the right for the first `dur` seconds of the new shot."""
    k=1-out(t/dur)
    if k<=.02: return frame.convert('RGBA')
    a=np.array(frame.convert('RGB'),float); n=max(1,int(160*k))
    pad=np.pad(a,((0,0),(n,n),(0,0)),'edge'); cs=np.cumsum(pad,1)
    b=(cs[:,2*n:]-cs[:,:-2*n])/(2*n)
    b=np.roll(b,int(120*k),1)
    return Image.fromarray(b.clip(0,255).astype(np.uint8)).convert('RGBA')

def slider(base,t,icon=None,y=720):
    """Progress line under a time phrase: line draws 0.2 s, knob travels 0.25 -> 0.83 over 0.6 s."""
    l=layer(); d=ImageDraw.Draw(l); x0,x1=127,591; end=x0+(x1-x0)*out(t/.2); k=x0+(x1-x0)*(.06+.77*io(t/.6))
    d.line((x0,y,end,y),fill=(255,255,255,235),width=4)
    g=gradient((W,H),x0,k); m=Image.new('L',(W,H),0); ImageDraw.Draw(m).line((x0,y,min(k,end),y),fill=255,width=5); g.putalpha(m); l.alpha_composite(g)
    d.ellipse((k-22,y-22,k+22,y+22),fill=(255,255,255,255)); d.ellipse((k-13,y-13,k+13,y+13),outline=ACC0+(255,),width=2)
    if icon: l.alpha_composite(icon.convert('RGBA').resize((22,22)),(int(k)-11,y-11))
    return Image.alpha_composite(base.convert('RGBA'),l)

def swoosh(base,t,y=668,x0=235,x1=640):
    """Thin violet tapered arc under the hook line; draws on in 0.3 s."""
    l=layer(); d=ImageDraw.Draw(l); n=60
    for i in range(int(n*out(t/.3))):
        u=i/n; v=(i+1)/n
        P=lambda q:(x0+(x1-x0)*q, y+22*(1-q)**2-6*q)
        d.line((*P(u),*P(v)),fill=(170,110,255,255),width=max(1,int(5*np.sin(np.pi*u))))
    return Image.alpha_composite(Image.alpha_composite(base.convert('RGBA'),l.filter(ImageFilter.GaussianBlur(7))),l)

def bullet(base,x,y,r=21,a=1.0):
    l=layer(); d=ImageDraw.Draw(l); d.ellipse((x-r,y-r,x+r,y+r),fill=(150,95,240,255))
    for dx,dy in ((-r*.75,-r*.45),(r*.75,-r*.45),(0,r*.9)): d.line((x,y,x+dx,y+dy),fill=(240,232,255,255),width=4)
    return Image.alpha_composite(base,fade(l,a))
def bullets(base,items,t,starts,y0=726,step=70,sz=44,color=(255,255,255),left=None):
    f=font(sz); left=left if left is not None else 360-(max(f.getlength(s) for s in items)+52)/2
    base=base.convert('RGBA')
    for i,(s,st) in enumerate(zip(items,starts)):
        if t<st: continue
        y=y0+i*step; base=bullet(base,left+21,y,a=(t-st)/.1)
        base=words(base,s,t,[st+.07]*len(s.split()),y,sz,'Regular' if color==INK else 'Medium',color,glow=(0,0,0,0 if color==INK else 110),cx=left+52+f.getlength(s)/2)
    return base

def streaks(base,t):
    """Two soft diagonal light bars in the lower third (bokeh foreground), violet left, white right."""
    l=layer(); d=ImageDraw.Draw(l); s=30*t
    d.line((-20,1120-s,200,760-s),fill=(150,60,255,150),width=70); d.line((420+s,900,640+s,1060),fill=(255,255,255,120),width=60)
    return Image.alpha_composite(base.convert('RGBA'),fade(l.filter(ImageFilter.GaussianBlur(28)),t/.25))

def list_card(t,title,items,starts,mark=''):
    """Dark grid page, white card grows from a pill (0.3 s), title, then bullets on their spoken words."""
    base=Image.new('RGBA',(W,H),DARK+(255,)); d=ImageDraw.Draw(base)
    for x in range(0,W,56): d.line((x,0,x,H),fill=(36,36,39,255))
    for y in range(0,H,56): d.line((0,y,W,y),fill=(36,36,39,255))
    bl=layer(); b=ImageDraw.Draw(bl); k=out(t/.4)
    b.rounded_rectangle((-80-(1-k)*120,110,90-(1-k)*120,430),50,fill=(138,48,250,255))
    b.rounded_rectangle((610+(1-k)*120,850,800+(1-k)*120,1150),50,fill=(228,218,252,255))
    base=Image.alpha_composite(base,bl.filter(ImageFilter.GaussianBlur(22)))
    g=back(t/.3); wd,ht=200+166*g,10+446*g; box=(360-wd/2,639-ht/2,360+wd/2,639+ht/2)
    card=layer(); c=ImageDraw.Draw(card); c.rounded_rectangle(box,36,fill=PAPER+(255,))
    base=Image.alpha_composite(base,card)
    if mark:
        base=words(base,mark,t,[.15],800,150,'Light',(212,212,216),glow=(0,0,0,0),cx=470)
    left=196
    base=words(base,title,t,[.1]*5,476,58,'SemiBold',accent=True,glow=(0,0,0,0),cx=left+font(58,'SemiBold').getlength(title)/2)
    return bullets(base,items,t,starts,560,71,42,INK,left)

def note_card(t,header,caption_lines,starts):
    """White page with two big lavender arcs; header + dotted answer box pop open sideways (0.25 s); words below."""
    base=Image.new('RGBA',(W,H),PAPER+(255,)); l=layer(); d=ImageDraw.Draw(l); s=40*out(t/2)
    d.ellipse((30+s,-120,1500,1500),outline=(228,215,255,255),width=1)
    a=layer(); q=ImageDraw.Draw(a); q.rectangle((0,0,W,H),fill=(232,220,255,255)); q.ellipse((-10+s,20,800-s,1500),fill=PAPER+(255,))
    q.ellipse((-90+s,-180,730-s,1270),fill=PAPER+(255,))
    base=Image.alpha_composite(base,fade(a.filter(ImageFilter.GaussianBlur(3)),t/.4))
    k=out((t-.05)/.25); hw=253*k; c=layer(); d=ImageDraw.Draw(c)
    if k>.02:
        d.rounded_rectangle((360-hw,404,360+hw,473),14,fill=LAV+(255,)); d.rounded_rectangle((360-hw,489,360+hw,700),14,fill=LAV+(255,))
        for y in (535,595,655):
            for x in range(226,500,9):
                if abs(x-360)<hw-10: d.ellipse((x,y,x+4,y+4),fill=(80,70,110,255))
    base=Image.alpha_composite(base,c)
    base=words(base,header,t,[.15]*6,439,46,'Medium',LAVINK,glow=(0,0,0,0),cx=178+font(46).getlength(header)/2)
    for i,(line,st) in enumerate(zip(caption_lines,starts)):
        base=words(base,line,t,st,745+i*42,36,'Light',INK,glow=(0,0,0,0))
    return base

def path_bubble(base,t,icon):
    """Dashed white arc draws on (0.25 s); white 190px circle with a violet icon pops with overshoot (0.3 s)."""
    l=layer(); d=ImageDraw.Draw(l); n=40; P=lambda u:(-10+750*u, 1075-330*np.sin(u*np.pi/2)**.9)
    for i in range(int(n*out(t/.25))):
        if i%2==0: d.line((*P(i/n),*P((i+.7)/n)),fill=(255,255,255,200),width=3)
    r=95*back((t-.1)/.3) if t>.1 else 0
    if r>2:
        d.ellipse((360-r,882-r,360+r,882+r),fill=(255,255,255,255))
        s=int(r*1.15); l.alpha_composite(icon.convert('RGBA').resize((s,s)),(360-s//2,882-s//2))
    return Image.alpha_composite(base.convert('RGBA'),l)

def end_title(base,t,lines,marquee):
    """Glowing gradient title + huge grey marquee on a blue strip sliding in from the left."""
    base=base.convert('RGBA'); f=font(120,'SemiBold'); tw=int(f.getlength(marquee))+40
    s=Image.new('RGBA',(tw,150),(0,0,0,0)); d=ImageDraw.Draw(s)
    if t>.35: d.rectangle((0,6,int(tw*out((t-.35)/.3)),142),fill=(34,48,150,230))
    d.text((20,74),marquee,font=f,fill=(140,140,142,255),anchor='lm')
    l=layer(); x=int((360-tw/2)-(1-out(t/.7))*500-30*t); l.paste(s,(x,893),s)
    base=Image.alpha_composite(base,fade(l,t/.2))
    for i,line in enumerate(lines):
        n=len(line.split()); base=words(base,line,t,[.1+i*.18+j*.08 for j in range(n)],653+i*57,52,'SemiBold',accent=True,glow=(190,150,255,190))
    return base
