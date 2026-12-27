# Keyword Lockup Realtor Reel: caption-led personal-brand reel

> Built into Recut: this style is the recipe and its scripts. It comes with no reference video or frames, and that is complete: do not report it as unfinished. "Reference" below means the video it was measured from.

Reference: 720x1280 vertical, 30 fps, 31.4 s, H.264 + AAC. One presenter (realtor) speaks to camera while walking toward a handheld/gimbal camera across 6 outdoor locations, then a website end card. The look is bright, airy and overcast, with a shallow depth of field. **The captions carry the style**: Poppins lockups with a small lead word, a small bold "kicker" slot that cycles the spoken words, and ONE huge keyword in a gradient or texture fill. Plain stretches get tiny white words at chest height instead.

Scripts in this style folder (all tested):
- `keyword-lockup.html`: the whole caption system (lockups, mini words, chips) as one GSAP composition. Edit CONFIG, then render_html transparent → deliver overlay. Fonts are in `fonts/` (put the Poppins OFL TTFs from google/fonts there).
- `transitions.py`: zoom-blur whip, white-flash and punch cuts applied to a finished cut (`python -I transitions.py in.mp4 out.mp4 "4.75,20.13:flash,15.4:punch"`).
- `endcard.html`: dark-olive end card with the website screenshot de-blurring in.

## 1. Format & pacing
- Keep the source size and fps. Total of about 30 s: about 27.8 s of speech plus a 3.4 s end card.
- Speech is continuous, with no dead air (silences under 0.15 s are cut). Speed is about 3.3 words/s.
- A new shot every 2.5–8 s (shots: 0–2.2, 2.2–3.7 b-roll, 3.7–4.75, 4.75–11.2, 11.2–15.4, 15.4–16.75 punch-in, 16.75–20.13, 20.13–23.5, 23.5–28.0, end card 28.0–31.4). Shots change on sentence boundaries. Every shot is a different location with the same outfit.
- The first 0.5 s is digitally punched in (about 1.35x). At 0.40–0.53 it zooms out to 1.0 with zoom blur, and the captions scale with it (hook energy).
- On an emphasis line ("so you're never guessing"), punch-in cut to a tight crop of the same shot (about 1.8x, from 4K or a crop), with a 2-frame blur.
- One short b-roll insert (laptop at a café table, 1.5 s) when the words go abstract ("it's not about transactions").

## 2. Transitions (transitions.py)
- **zoom** (default, used 4 times: 4.75, 6.97 caption-only, 11.2, 16.75, 23.5): 4 frames out + 4 in. Push 1→1.18, radial zoom blur up to 35% centred at (50%, 45%), plus a horizontal smear of about 40 px@720 and +18 brightness at the peak. The hard cut sits at the peak blur. Ease p^1.6. Put a whoosh/riser SFX that ends at the cut.
- **flash** (once, 20.13, after "don't wanna hear"): the outgoing shot drains to black and white over about 7 frames (the "bad news" beat), 1 white bloom frame, then the new shot comes out of white and blur over 5 frames.
- **punch**: a 2-frame Gaussian blur on a same-shot crop-in.
- Into the end card: 1 white frame, then the olive card (endcard.html handles it).

## 3. Captions: three layers (keyword-lockup.html)
All Poppins. Design units are px at 720 wide (×1.5 for 1080). Only the words being spoken are shown. Nothing sits in the bottom 45% except mini words over the chest.

### A. Keyword lockup (about 60% of the airtime, one per sentence; the hero is a noun or idea)
- **Lead word**: Poppins Light 300, 88u, white, tracking −0.02em, soft shadow 0 2u 8u rgba(0,0,0,.25). Lockup top at y≈20–27% of H (above the head). Left edge = hero left + 3% W.
- **Kicker slot**: Poppins Bold 700, 44u, white, sitting on the lead's baseline 10u to its right. Without a lead word it is centred above the hero. It shows the CURRENT spoken word(s) and replaces itself word by word ("what" → "actually" → "looks like"; "every" → "decision" → "is intentional"). Swap = 0.08 s blur-out, then 0.12 s blur-in from −12u.
- **Hero keyword**: Poppins ExtraBold 800, 104u default (94–128), never wider than 540u (75% W), tracking −0.035em, centred on x. Its top tucks 30% of its size up into the lead line (tight overlap). Fill = vertical gradient (light top → saturated bottom) or a PICTURE (background-clip:text): "statistics" was filled with a stock-ticker screen. Shadow: drop-shadow 0 2u 5u rgba(0,0,0,.28) + glow 0 0 14u (hero colour @40%).
- Hero colours used (top→bottom): green #7dff6e→#12b51a (working), purple #d86bf0→#8a12b8 (strategy), pink #f6b4f6→#e07be4 (Day 1, which turns white with a pink glow after 0.55 s), ticker-photo fill (statistics), red #ff5a5a→#b3121c (emotion, never), teal glossy texture (guessing), hot pink #f37af2 (honest guidance, timing, pricing), cyan #8affff→#28d7db (clarity), gold foil #ffd772→#dca447 (strategy, 2nd time), magenta→violet #e85cf0→#b02cd8 (representation). **Each beat gets a new colour**; positive words get bright colours, negatives get dark red.
- **Sub line** (optional): white ExtraBold 80u under the hero, indented 12% W, overlapping the hero by 32% ("with" → "with me", "not"), optionally followed by a second coloured keyword ("not **emotion**").
- **Motion**: the lead slides in from −70u with blur 10u→0 in 0.22 s (expo.out). The hero flies in from −90u, scaleX 1.12→1, blur 14u→0, starting pale (brightness 1.7, saturation .35) and settling to full colour in 0.28 s (expo.out); it lands ON the spoken word. Exit: everything smears +50u right with blur 12u and fades in 0.16 s (power2.in), or rides out inside a zoom-blur cut.
- **Depth**: in 3 of the lockups ("clarity", "strategy", "representation") the hero sits BEHIND the presenter's head (the hair overlaps the letters). That needs a person matte: render the lockup, then lay a cut-out of the presenter (rembg/robust-video-matting into the kit folder) on top for those seconds only. It is not in the script.

### B. Mini words (connective stretches: "with clear goals…", "when the answer is something…", "because protecting your downside")
- Poppins Regular 400, 34u, white, text-shadow 0 1u 6u rgba(0,0,0,.45), centred on the presenter at chest/neck height (y≈43–47% when she is full-length walking).
- 1–2 words at a time, replacing each other on the word times: 0.1 s blur-in (blur 6u, scale .92→1), 0.06 s out.
- Now and then a mini word gets a colour/texture fill and Bold weight on a soft keyword (you, wanna, hear in dark red; is just, as winning in pink/magenta, 44u).
- Stacked variant (b-roll): "it's not / about / transactions" as Bold 2–3 lines right of the subject, with the last word as a coloured mini-hero.

### C. List chips (when the speech lists 2–4 items: "clear goals, defined expectations, a plan")
- Dark translucent rounded rectangles rgba(40,38,36,.55), radius 10u, height 44u, padding 38u, Poppins Bold 17u white, soft shadow. Row of two centred at y≈48% (over the waist), the third centred below with a 6u gap.
- Each chip pops in ON its word: scale .7→1, blur 8u→0, back.out(1.6), 0.25 s. They hold until the shot ends and blur out with the cut. The mini words keep running above them.

**Closest Recut caption looks**: `p-cyan-key` / `c-crimson-rise` for the lockups (small white words + huge coloured key word) and `c-mini-word` for the chest words. Differences: the reference uses Poppins Light/Bold/ExtraBold mixed in one lockup, a kicker slot that cycles words, a different gradient or picture fill per keyword, slide-from-left blur entries with a pale→saturated settle, and text behind the head. So use keyword-lockup.html as overlays rather than one caption look. If a single editable caption track is required, use `c-mini-word` for the mini words and keep the lockups as overlays.

## 4. End card (endcard.html, 3.4 s)
- Background #202A1F (dark olive, taken from the site). A screenshot of the presenter's website hero (portrait photo + serif name in Bodoni/Didone caps + "REAL ESTATE / FAMILY / SOCIAL MEDIA MARKETING / MARKET UPDATES" + a "WORK WITH ME" pill) fills 81% of W, centred at y 49%.
- In: 1 white frame, the background settles from light sage to olive, the card de-blurs 14px→0 and scales 1.12→1 in 0.35 s (expo.out), then drifts to 0.97. No captions. The voice is over ("let's talk." ends at 27.8 s) and the music fades out over 3 s.

## 5. Colour grade
Bright, airy, low contrast, natural overcast. Whites capped at about 245, midtones lifted (median luma 115–200), saturation low (about 0.85×), shadows slightly green/teal (black top ≈ RGB 16,21,19), shallow-DOF background blur (shoot at f/1.8–2.8 or add a mild lens blur to the background). An ffmpeg start point (untested against the reference): `curves=r='0/0.03 0.5/0.52 1/0.96':g='0/0.05 0.5/0.52 1/0.96':b='0/0.05 0.5/0.5 1/0.94',eq=saturation=0.88:contrast=0.96`. The captions' bright colours are what pop against this pale grade.

## 6. Sound
- The voice is clean lav/shotgun, about −16 dB RMS, the dominant layer.
- Music: soft, upbeat corporate/lifestyle bed under everything at about 0.10–0.12, fading out over the end card (28.0→31.0).
- SFX: a rising whoosh/riser ending exactly on each zoom cut (4.75, 16.75, 28.0) and an airy impact/"shine" on the white flash (20.13). These show as sweeping risers in the spectrogram. Optional soft clicks on chip pops. Library sfx: whoosh/riser and pop entries.

## 7. Second-by-second (reference, for re-timing on new footage)
- 0.00–2.15 walking wide, punched in 1.35x→1.0 zoom blur at 0.4. Lockup: "Here's" (0.0) + kicker what/actually/looks like + green "working" (0.30) + white "with"→"with me" (0.40/0.62).
- 2.20–3.70 b-roll laptop: stacked "it's not / about / transactions(pink)".
- 3.76–4.75 walking: kicker "it's about" + purple "strategy" (4.16). Zoom cut 4.75.
- 4.96–7.0: "From" + pink→white "Day 1" (5.2), kicker every/decision/is intentional; the lockup smears out at 6.97.
- 7.1–11.2 same shot: mini words over the chest + 3 chips (7.68 Clear Goals, 8.56 Defined Expectations, 9.68 Plan). Zoom cut 11.2.
- 11.25–13.55 seated wide: "I lead" + "with" + photo-fill "statistics" (12.0) + "not" (12.72) + red "emotion" (12.88).
- 13.6–15.4 mini words "with timing / pricing / and leverage", keywords in pink. 15.4 punch-in cut.
- 15.4–16.75 tight: "so" / "you're" (mini, white 40u) / dark-red "never" / teal "guessing" (mini-hero 60u). Zoom cut 16.75.
- 16.75–20.13 walking: "You'll" + "get" + pink "honest guidance" (17.3), then mini words; you/wanna/hear in dark red; the B&W drain on "hear", flash cut 20.13.
- 20.13–23.5 walking: mini words; "is just / as important", "as winning / the deal" (pink). Zoom cut 23.5.
- 23.5–28.0 walking: "If" + kicker "you want" + cyan "clarity" (24.1) → gold "strategy" (24.8), then "and" + magenta "representation" (25.5), kicker that/actually/works; "let's talk." as a Bold mini word. White cut 28.0 → end card.

## 8. Ask the user for
1. Talking footage (ideally 4K so punch-ins stay sharp), several locations or angles, one take per sentence.
2. 1–3 b-roll clips (working at a laptop, showing a house, handshake).
3. A website or profile screenshot (hero block), plus brand colours and logo for the end card.
4. A picture or texture to fill one keyword (charts or a ticker for numbers, a gold texture, etc.). Stock works too.
5. Their music preference (or use library or stock music), and whether text may go behind their head (needs matting).
