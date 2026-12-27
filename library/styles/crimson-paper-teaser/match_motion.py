"""Render a silent frame from a 60 fps graphic-match teaser. Pillow dependency.
python match_motion.py 418 preview.png --logo badge.png --title Soon
--plates DIR accepts 01.png to 34.png, or 34_0000.png etc. for moving plates.
Supply backgrounds without the badge or end title. Fallbacks are geometry studies.
"""
import argparse
import bisect
import math
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont, ImageOps

CUTS = [0,4,8,12,16,20,24,28,33,38,43,49,55,62,69,77,86,95,105,116,128,141,155,170,186,203,222,242,264,288,314,342,372,405,522]
W,H = 960,540

def clamp(x):
    return max(0,min(1,x))

def ease(x):
    return 1-(1-clamp(x))**3

def render(n, plates=None, logo=None, title="Soon", fontname="arialbd.ttf"):
    if not 0 <= n < CUTS[-1]:
        raise ValueError("Frame must be in 0..521")
    shot=bisect.bisect_right(CUTS,n)-1
    age=n-CUTS[shot]
    u=age/(CUTS[shot+1]-CUTS[shot]-1)
    im=Image.new("RGB",(W,H),["#faf0f1","#93001f","#fee1e6","#0c0c0e"][shot%4])
    d=ImageDraw.Draw(im)
    if shot==3:
        for col in range(-80,81):
            side=1 if col>=0 else -1
            pts=[]
            for y in range(0,H+3,3):
                bend=80*math.exp(-((y-H/2)/110)**2)*math.exp(-abs(col)/14)
                pts.append((W/2+col*9+side*bend,y))
            d.line(pts,fill="#e4dddc",width=2)
    if shot==33:
        for y in range(H):
            v=math.sin(math.pi*0.68*y/H)
            d.line((0,y,W,y),fill=(int(43+142*v),0,int(12+23*v)))
        r=W*(0.245+0.16*ease(age/70))
        d.ellipse((W/2-r,H*.5-r,W/2+r,H*.5+r),fill="#f8e9df")
        for j in range(100):
            pts=[(x,H*.77+j*3+21*math.sin(x/105+j*.11+u*2)+9*math.cos(x/55-j*.06)) for x in range(0,W+4,4)]
            d.polygon(pts+[(W,H),(0,H)],fill=["#a80025","#e3898a","#f6d6ca","#ab1432"][j%4])
    if plates:
        for name in (f"{shot+1:02}_{age:04}.png",f"{shot+1:02}.png"):
            path=Path(plates)/name
            if path.is_file():
                im=ImageOps.fit(Image.open(path).convert("RGB"),(W,H))
                break
    x=W/2
    side=round(W*.106)
    if shot==33:
        size=round(W*(.115+.015*ease(age/6)))
        font=ImageFont.truetype(fontname,round(H*.286))
        d=ImageDraw.Draw(im)
        tracking=-0.065*font.size
        textw=d.textlength(title,font=font)+tracking*max(0,len(title)-1)
        gap=W*.027
        x-=ease(age/17)*(textw+gap)/2
        side=size
        edge=x+side/2+gap
        for j,letter in enumerate(title):
            p=ease((age-2*j-2)/6)
            if p:
                layer=Image.new("RGBA",im.size)
                ImageDraw.Draw(layer).text((edge+d.textlength(title[:j],font=font)+tracking*j-20*(1-p),H/2),letter,font=font,anchor="lm",fill=(22,9,14,round(255*p)))
                im.paste(layer,mask=layer.getchannel("A"))
    if logo:
        badge=ImageOps.contain(Image.open(logo).convert("RGBA"),(side,side))
    else:
        badge=Image.new("RGBA",(side,side))
        b=ImageDraw.Draw(badge)
        b.rounded_rectangle((0,0,side-1,side-1),radius=side*.21,fill="#b20024")
        b.ellipse((side*.28,side*.28,side*.72,side*.72),fill="white")
    im.paste(badge,(round(x-badge.width/2),round((H-badge.height)/2)),badge)
    return im

if __name__=="__main__":
    p=argparse.ArgumentParser()
    p.add_argument("frame",type=int)
    p.add_argument("output")
    p.add_argument("--plates")
    p.add_argument("--logo")
    p.add_argument("--title",default="Soon")
    p.add_argument("--font",default="arialbd.ttf")
    a=p.parse_args()
    render(a.frame,a.plates,a.logo,a.title,a.font).save(a.output)

