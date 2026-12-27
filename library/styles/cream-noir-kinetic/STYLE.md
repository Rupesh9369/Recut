# Cream Noir Kinetic

> Built into Recut: this style is the recipe and its scripts. It comes with no reference video or frames, and that is complete: do not report it as unfinished. "Reference" below means the video it was measured from.

A voice-over-only motion graphics reel. No camera footage and no speaker. Every phrase gets its own scene: one big object and the spoken words, built word by word. Scenes alternate between warm cream and near-black, with one red accent.

## 0. Reference facts (measured)
- 720x1280, 9:16, 25 fps, 17.87 s (445 frames), H.264 about 0.5 Mbps (soft, slight glow).
- Audio: -17.6 LUFS integrated, true peak -0.8 dBFS, LRA 2.2 (very compressed). Deliver at about -16 to -17 LUFS.
- Speech: 55 words, about 3.1 words/s, almost no pauses. Low-pitched voice (median about 90 Hz).
- 13 scenes, average 1.35 s, shortest 0.68 s, longest 2.08 s (the list card).
- Something moves on every frame for the first second of each scene, then only a slow drift.

## 1. Rules
1. **Scene per phrase.** Cut at phrase starts, about 0.05-0.1 s before the first word of the new phrase.
2. **Background alternation:** cream, noir, noir, noir, cream, noir, cream, cream, cream, noir, cream, cream, noir. Never more than 3 of the same in a row. Cream = statement, object or list. Noir = tension, money, call to action.
3. **Colours:** cream #FDF6EF. Noir #030303. Red #F4111A (measured #ED1822 to #F8171D); inside the white circle it reads lighter, #F93F49. Black text #0D0B0B, secondary grey-black #2B292A, white #F7F7F7. Card grey #8E8E8E, card rule #444. Road grey rgba(75,68,66,.37), about #BAB4B1 on cream. No other colours except real logos, emoji and objects.
4. **Type:** a tight grotesk. It looks like SF Pro Display or Inter Display (Apple's font cannot be shipped); **Inter Tight** (library/assets/fonts/inter-tight-latin-var.woff2) with letter-spacing -0.028em matches closely. Sentence case, never all caps. Weight 500 for connecting words, 700 for the key word. No outline, no box.
5. **Hierarchy:** one red key word per phrase, 1.5-2x the size of the other words. Sizes on a 720 px wide frame: small 43-66, key 75-112, giant payoff 140-170 ("still stuck", "smart"). Multiply by 1.5 for 1080.
6. **Layout:** 1-4 words per line, 1-3 lines, staggered (second line offset sideways, lines nearly touching, line height about 0.9). Centre of frame by default (y 590-710). Text may tuck behind an emoji (smart) or ride above and below an object (briefcase).
7. **Word entrance** (the signature): each word appears as it is spoken or up to 0.1 s before. Opacity 0 to 1, rise of 0.1 x font size, blur 3 px to 0, 0.2 s power2.out (0.28 s for red words, which pass through pale pink). Words never leave one by one; the whole scene goes at once.
8. **Camera:** every object or group scales in with expo/power3 out (from 0.5-0.75 to 1), then drifts +2 to +5 %.
9. **Glow** on noir: white words get a soft white halo (0 0 16px .75, 0 0 56px .45), red words a strong red one (18, 60, 110 px). The white circle has a 46 px bloom.
10. **Grade:** none as such. Flat cream, crushed black, saturated red, a slightly soft finish.

## 2. Second-by-second breakdown (720x1280 coordinates; x,y = centre)

### S1 0.00-1.64, cream, "You've got the ideas and content"
- 0.00 giant light bulb (cut-out 3D photo, glass, soft drop shadow 14/24/26 px) enters centre-left and zooms from about 0.62 to 0.97 in 1.0 s (expo.out, origin 360,420), ending cropped by the left edge (about 0-285 x, 180-1080 y). Faint grid (65 px cells, grey dots at crossings, radial fade) about 370,585, 420x520.
- Decorations: barcode 146x66 at 517,193; small "HD / 4K" label strip 196x26 at 395,1030; a blue butterfly about 56 px flaps from 300,640 to 580,565 across the scene.
- Words: "You've"(0.04) "got"(0.24) "the"(0.44) on line 335,501 size 53; "ideas"(0.64, red 86) "and"(0.84, 59) on 372,576; "content"(1.12, red 109) on 436,690.
- **Exit 1.40-1.64:** push to 1.45 (power3.in) with a black blink: 50 % black at 1.44, 100 % at 1.48, 50 % at 1.52, clear at 1.56, 50 % at 1.60, cut at 1.64.

### S2 1.64-3.20, noir, "But your growth? still stuck"
- A faceless businessman: halftone-dot black suit, arms crossed (cut-out about 600x720 centred 360,800, fades into black at the bottom), with a **white disc for a head**, final d 415 at 360,338, bloom. Disc and figure scale from 0.57 to 1 over 1.5 s (expo.out, origin 360,645).
- Inside the disc: "But"(1.68) "your"(1.88) size 82 at y 287; "growth?"(2.08, red 98, the ? dark) at y 374.
- "still"(2.44) "stuck"(2.64), white 140 px bold with glow, at y 1044, across the figure's waist.
- Hard cut at 3.20 (one black frame).

### S3 3.20-4.08, noir, "Because content"
Text only, one line at y 642: "Because"(3.22, white 51) "content"(3.32, red 75). Scale 1 to 1.035.

### S4 4.08-4.88, noir, "without an audience"
"without"(4.09) "an"(4.20) white 65 at y 646; "audience"(4.28, red 96) at y 708. In the reference the red word jumps up to y 685 at 4.40, overlapping the line above, and settles at 4.56 (optional).

### S5 4.88-5.96, cream, "is just noise"
- Hard cut from black to cream (the flash is the transition, with a low hit).
- Big clown emoji d 290 at 360,678, pops 0.5 to 1 (back.out 1.4, 0.32 s). Two huge copies, blurred 3 px at about 60 % opacity, fly into the top-right (690,70, d 300) and bottom-left (20,1110, d 370) corners.
- A **grey road**: a 122 px thick S-curve from top-left to bottom-right, drawing itself in 0.3 s. Grid behind the emoji.
- "is"(4.96) "just"(5.12) black 62, "noise"(5.32, red 98) at y 470.
- **Exit 5.74-5.96:** whole frame rotates +22 degrees, scales to 0.82 and fades to 60 %, then cuts to black.

### S6 5.96-7.48, noir, "And the audience is the real money"
- Open metal briefcase full of banknotes, 400x420 at 355,615, white radial glow, faint grid.
- The **whole group (case and text) rotates from -36 to 0 degrees and scales 0.48 to 1** in 1.15 s (power1.out, origin 360,620), then drifts to 1.05.
- "And"(6.00) "the"(6.16) white 43 + "audience"(6.28, red 85) at y 385; "is"(6.66) "the"(6.84) "real"(7.00) white 45 at 489,850; "money"(7.16, red 89) at 277,920. The text frames the object in a Z.

### S7 7.48-9.56, cream, the list "No eyeballs, no impact, no earnings"
- A flat grey note card 368x527 at 361,641 with a big soft shadow and a **red 3D push pin** on its top edge; the grey road draws behind it.
- Scale 0.45 to 0.76 in 0.16 s, then to 1 over 1.7 s (power3.out).
- White title "Value" 94 bold, dark rule 286x10, three rows of black 50 px icon + white 45 px semibold text (crossed eye, target, crossed banknote) at card y 258, 341, 434.
- Rows fade and rise 18 px in 0.32 s at 7.52, 8.28, 8.88: **about 0.3 s before** each item is spoken.

### S8 9.56-11.36, cream, "Instagram doesn't reward effort"
- The brand's **real wordmark** (gradient Instagram script, 606 px wide) at 360,592 is the word "Instagram". Pops 0.08 to 1.04 in 0.14 s, dips to 0.94, returns to 1.
- **Ring wipe** from 10.00: a translucent red circle (fill alpha .4, 18 px red border) centred 360,640; diameters every 0.08 s: 10, 48, 176, 468, 872, 1160, 1500; then the pink tint fades to cream by 11.2.
- "doesn't"(10.30, 51) "reward"(10.44, red 81) "effort"(10.62, 51) at y 681.
- **Exit 11.26-11.36:** a cream circle opens from the centre and erases everything.

### S9 11.36-12.66, cream, "It rewards strategy"
Text only, much empty space: "It"(11.40) "rewards"(11.64) black 57 at y 592; "strategy"(11.88, red 112) at y 656. Scale 0.98 to 1.04.

### S10 12.66-14.16, noir, "I deliver that strategy" (proof)
- **Black iris:** a circle grows from 360,640 over the previous scene in 0.2 s (linear, radius 20 to 760), with a faint lighter rim; the new scene is inside it.
- A **real screenshot** of the creator's Instagram profile, rounded 28 px, 697x506 at 358,657; scales 0.72 to 0.93 in 0.4 s, then to 1. **No captions: the screenshot is the message.**
- Hard cut at 14.16.

### S11 14.16-15.56, cream, "Your content's working hard"
- Real object photo (black keyboard with a strip of tan tape) filling the lower half from the bottom-right corner, tilted; it rocks a few degrees (2 to -4 to 0) and drifts.
- Label strip 220x30 at 360,193.
- "Your"(14.20) "content's"(14.44) black 60 at y 488; "working"(14.68, red 106) "hard"(14.92, red 94) at y 562.
- Exit: 0.1 s fade to cream-white.

### S12 15.56-16.28, cream, "But not smart"
Same road and three-emoji system as S5, with sunglasses (pointing-finger) emoji d 265 at 360,708. "But"(15.60) "not"(15.76) black 97/93 at y 505; "smart"(15.92, red 170) at y 600, **its middle hidden behind the emoji**. Black iris out from 16.22.

### S13 16.28-17.80, noir, "Hit the DM button / to fix that"
- Two text pages at y 644: "Hit"(16.32) "the"(16.44) white 46, "DM"(16.52, red 64), "button"(16.60); then at 17.12 (one blank frame) "to"(17.16, 48) "fix"(17.24, red 64) "that"(17.33, 48).
- Behind each line a **ghost copy** stretched 1.45x horizontally, 16 % opacity, 3 px blur.
- Ends on the text, no fade, no end card.

## 3. Transitions (in order)
blink to black (1.44) / hard cut (3.20) / text swap (4.08) / noir-to-cream flash cut (4.88) / spin-scale out (5.74) / cut with card pop (7.48) / logo pop on empty cream (9.56) / red ring ripple (10.00) / cream iris erase (11.26) / black iris open (12.66) / hard cut (14.16) / quick fade (15.46) / black iris (16.22) / blank frame (17.12). No slides, whips or dissolves.

## 4. Sound design
I could not listen to the file; this comes from the waveform, spectrogram and band levels.
- The voice is up front, loud, compressed and continuous.
- A low bed with sustained tones (about 400 Hz and harmonics) and sub bass runs under it. A beat tracker says about 117 BPM (low confidence). The bass drops out at about 2.4-2.8 s before "still stuck".
- Clear low hits at 4.88, 7.48 and 12.72; a heavy low swell from 15.5 to 16.6 into the CTA.
- Recreate with: a dark, steady bed (library music midnight-dark-beat.mp3, or generate "dark minimal electronic pulse, 117 BPM, deep sub, no vocals") at volume 0.12, trimmed to length, plus the effects in **sounds.json** (times of the reference; move each to your own scene changes). Whoosh on cuts and zooms, hit on flashes and card pops, pop per list row and emoji, swoosh on ring and iris.

## 5. How to build (kinetic.html)
1. Make a folder in the work directory with: kinetic.html, clown.png, cool.png (Noto emoji, Apache 2.0; other emoji: https://fonts.gstatic.com/s/e/notoemoji/latest/<hex>/512.png), plus library/assets/vendor/gsap.min.js and library/assets/fonts/inter-tight-latin-var.woff2.
2. Get word times of the new voice-over (transcribe_file). Edit CONFIG: assets, cardTitle/cardRows, and each scene's t:[start,end] and lines ([x, y, [[word, colour k|g|r|w, time, size, suffix?]]]). Reuse the scene types: poster (object on one side + text), head (disc-headed figure), glow (text on noir; echo for the ghost), road (emoji on road), object (spinning hero object on noir), card (checklist), brand (logo + ring + text), type (text on cream), shot (screenshot with iris), props (object rising from a corner). Set iris:true for a black-circle entry. Set data-duration and CONFIG.duration.
3. Motion inside a scene is written in reference seconds relative to its start. The ring times (10.00 and on) are **absolute**: move them with the brand scene. Road, ring and card shapes are tuned for 720x1280 and scale to 1080x1920 by themselves.
4. Render with render_html, transparent false, 25 or 30 fps. A full 18 s render at 1080x1920 **times out**: render pieces of at most 4-5 s (copy the file, set CONFIG.from to the piece start and data-duration to its length), split at scene cuts, and join with ffmpeg concat. Encode libx264 crf 18.
5. Deliver: the MP4 carries picture and voice; the words are part of the motion graphic (they interact with objects, so they are rendered in). Music and effects go in deliver's sounds; give cuts.
6. Extract frames and check: no word off frame, no word under an object by accident, red word readable.

Tested: the script at 720x1280 matched the reference frame for frame in layout, type and timing, using stand-in cut-outs. Differences: emoji artwork, a simpler push pin and icons, a slightly smaller glow, no butterfly-style flight detail.

## 6. Captions (if a talking-head video is to get only the type treatment)
Closest built-in look: **d-fusion-stack** (tight white lowercase lines rising word by word). Differences: this style is sentence case, black on cream or glowing white on black, has one oversized red word per phrase, hand-placed staggered lines at mid-frame, and no permanent subtitle position.

## 7. Ask the user for
- The voice-over (or a script to voice).
- Their logo, plus official logos of brands named in the script.
- A real screenshot of their profile, product or results (the proof scene).
- 3-5 cut-out hero objects or photos matching the key nouns (PNG with transparency), or permission to source or generate them (idea = bulb, money = briefcase of cash, work = keyboard, person = faceless suit).
- Handle and call-to-action wording.
- Preferred music, or permission to pick one.
