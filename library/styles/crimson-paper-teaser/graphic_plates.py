"""Example plate generator for shots 8, 23 and 28. Run in a new plate directory.
Writes only generated background frames. Composite the supplied badge with match_motion.py.
"""
import math
from pathlib import Path
import argparse
from PIL import Image, ImageDraw, ImageFont
from match_motion import W,H,CUTS

def make(folder):
    folder.mkdir(exist_ok=True,parents=True)
    font=ImageFont.truetype("arialbd.ttf",107)
    for shot in (8,23,28):
        for age in range(CUTS[shot]-CUTS[shot-1]):
            im=Image.new("RGB",(W,H),{8:"#21010b",23:"#b20024",28:"white"}[shot])
            d=ImageDraw.Draw(im)
            if shot==8:
                for ring in range(1,9):
                    r=int((ring*88+age*2)*1.02)
                    d.rounded_rectangle((W/2-r,H/2-r,W/2+r,H/2+r),radius=int(r*.35),outline="#a13753",width=10)
                im=im.rotate(-6,resample=Image.Resampling.BICUBIC,fillcolor="#21010b")
            elif shot==23:
                d.text((W*.43,H/2),"Same",font=font,anchor="rm",fill="white")
                d.text((W*.58,H/2),"job",font=font,anchor="lm",fill="#f6bcca")
            else:
                word="what"[:min(4,(age+2)//3)]
                d.text((W*.425,H/2),"Guess",font=font,anchor="rm",fill="#101012")
                d.text((W*.58,H/2),word,font=font,anchor="lm",fill="#ae0023")
                x=W*.58+d.textlength(word,font=font)+6
                d.line((x,H*.40,x,H*.60),fill="#ae0023",width=3)
            im.save(folder/f"{shot:02}_{age:04}.png")

if __name__=="__main__":
    p=argparse.ArgumentParser()
    p.add_argument("directory",type=Path)
    a=p.parse_args()
    make(a.directory)

