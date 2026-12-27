"""Zoom-blur whip and white-flash cuts, as in the reference reel.

usage: python -I transitions.py IN.mp4 OUT.mp4 CUT[,CUT...]
  CUT is seconds, optionally with a type:  4.75  |  4.75:zoom  |  20.13:flash  |  15.4:punch
  zoom  (default) 4 frames out + 4 frames in: radial zoom blur up to 35%, push-in 1.0->1.18 then 1.18->1.0,
        a little horizontal smear and brightness lift at the peak.  Hides the hard cut at peak blur.
  flash the outgoing shot drains to black-and-white over 8 frames,
        1 frame blooms to white, then the new shot comes out of white and blur over ~5 frames.
  punch 2-frame soft blur on a cut-in (same shot, tighter crop) - for the "so you're never guessing" punch-in.
Keeps size and fps, encodes libx264 crf 17, copies the audio.  Needs numpy + opencv-python and $FFMPEG.
"""
import os, sys, subprocess
import numpy as np, cv2

src, dst, spec = sys.argv[1], sys.argv[2], sys.argv[3]
FF = os.environ.get("FFMPEG", "ffmpeg")
cap = cv2.VideoCapture(src)
fps = cap.get(cv2.CAP_PROP_FPS); W = int(cap.get(3)); H = int(cap.get(4))
cuts = []
for c in spec.split(","):
    t, _, kind = c.partition(":")
    cuts.append((round(float(t) * fps), kind or "zoom"))

def zoom_blur(img, amount, samples=12):
    if amount <= 0.001: return img
    acc = np.zeros_like(img, dtype=np.float32)
    for i in range(samples):
        s = 1 + amount * i / (samples - 1)
        M = cv2.getRotationMatrix2D((W / 2, H * 0.45), 0, s)
        acc += cv2.warpAffine(img, M, (W, H), borderMode=cv2.BORDER_REFLECT)
    return (acc / samples).astype(np.uint8)

def scale(img, s):
    if abs(s - 1) < 1e-3: return img
    M = cv2.getRotationMatrix2D((W / 2, H * 0.45), 0, s)
    return cv2.warpAffine(img, M, (W, H), borderMode=cv2.BORDER_REFLECT)

def hsmear(img, px):
    px = int(px)
    if px < 3: return img
    k = np.zeros((1, px), np.float32); k[0, :] = 1 / px
    return cv2.filter2D(img, -1, k, borderType=cv2.BORDER_REFLECT)

def grey(img, a):
    g = cv2.cvtColor(cv2.cvtColor(img, cv2.COLOR_BGR2GRAY), cv2.COLOR_GRAY2BGR)
    return cv2.addWeighted(img, 1 - a, g, a, 0)

def white(img, a):
    return cv2.addWeighted(img, 1 - a, np.full_like(img, 255), a, 0)

def gblur(img, r):
    r = int(r) | 1
    return img if r < 3 else cv2.GaussianBlur(img, (r, r), 0)

def process(img, n):
    for cf, kind in cuts:
        d = n - cf                       # d<0 before the cut, d>=0 after
        if kind == "zoom" and -4 <= d < 4:
            p = (d + 4) / 4 if d < 0 else (4 - d) / 4      # 0.25..1 rising to the cut, 1..0.25 after
            p = p ** 1.6
            img = scale(img, 1 + 0.18 * p)
            img = zoom_blur(img, 0.35 * p)
            img = hsmear(img, 40 * p * W / 720)
            img = cv2.convertScaleAbs(img, alpha=1.0, beta=18 * p)
        elif kind == "flash":
            if -8 <= d < -1: img = grey(img, min(1, (d + 9) / 5))
            elif d == -1: img = white(gblur(grey(img, 1), 41), 0.8)
            elif 0 <= d < 6:
                p = (1 - d / 6) ** 2
                img = white(zoom_blur(gblur(img, 31 * p), 0.12 * p), 0.85 * p)
        elif kind == "punch" and -1 <= d < 1:
            img = gblur(img, 21)
    return img

enc = subprocess.Popen([FF, "-hide_banner", "-loglevel", "error", "-y", "-f", "rawvideo", "-pix_fmt", "bgr24",
    "-s", f"{W}x{H}", "-r", str(fps), "-i", "-", "-i", src, "-map", "0:v", "-map", "1:a?", "-c:v", "libx264",
    "-crf", "17", "-preset", "medium", "-pix_fmt", "yuv420p", "-c:a", "copy", "-shortest", dst], stdin=subprocess.PIPE)
n = 0
while True:
    ok, f = cap.read()
    if not ok: break
    enc.stdin.write(process(f, n).tobytes()); n += 1
enc.stdin.close(); enc.wait()
print("frames", n, "cuts", cuts)
