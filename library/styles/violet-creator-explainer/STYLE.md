# Violet Creator Explainer (9:16 talking head + white/dark motion cards)

> Built into Recut: this style is the recipe and its scripts. It comes with no reference video or frames, and that is complete: do not report it as unfinished. "Reference" below means the video it was measured from.

Source measured: 720x1280, 30 fps, 24.4 s, H.264; speech about 3 words/s, -17 LUFS, LRA 1.9.
Script: `violet_motion.py` (all motion below, `FONTS` env = folder with Poppins TTFs; without them it falls back to Arial, preview only). Render frames in Python, pipe to ffmpeg, keep the voice.

## Ask the user for
1. Talking-head footage, vertical, chest-up, clean backdrop, ideally lit blue (grade below can push it).
2. Poppins Light, Regular, Medium, SemiBold TTF (free, OFL).
3. Name, subscriber/follower line, square avatar photo (for the channel card).
4. The list behind their "blueprint" (title + 3 items), section heading ("1. Question"), closing phrase (2-3 words).
5. A violet icon per concept (product box, clock, etc.) or permission to use stock.
6. Music and SFX (whoosh, soft ding, pop, tick) or permission to use stock. Optional handwritten-note asset.

## Palette and type
- Accent gradient left to right #7B2FF7 -> #C9B6F5. Transition violet #6A3FC9. Paper #FDFDFD. Dark page #18181A with 56 px grid (#242427). Lavender #DECDFB, lavender ink #8A55E0. Ink #1E1E22.
- Font: Poppins everywhere (only exception: end marquee in heavy Helvetica/Arial Bold, grey #8C8C8E).

## Grade
Cool, saturated royal-blue background, warm-neutral skin, black top, bottom third crushed to near-black by a gradient overlay (clear at y=640, ~#040208 by y=1150; `bottom_shade`). Starting point for neutral footage: `eq=contrast=1.08:saturation=1.08:brightness=-0.02,colorbalance=bs=0.12:bm=0.06:rm=-0.03`. Tune by eye.

## Structure (seconds in the reference)
| time | layer | what happens |
|---|---|---|
|0.00-0.40|violet flash|opens on a duotone frame with white flashes; caption already entering|
|0.40-1.00|head|zoom OUT 2.0x -> 1.0x, ease-out (`open_zoom`); swoosh arc under "And I know this"|
|1.00-2.53|head 1.0x|captions; "to spend all of / my time" with progress slider (`slider`, clock knob)|
|2.53-3.00|violet transition|full frame duotone, shrinking into the white page|
|3.00-3.90|white card|avatar + name + subscribers, footage in 624x556 window, "Watching **Videos**" (`watch_card`)|
|3.90-4.27|white|window squashes to a thin rule, which becomes the underline|
|4.27-5.50|white|"Looking for an **answer**" + rule at y=598 (words: 48 Regular ink, keyword 58 SemiBold gradient)|
|5.50-6.45|white|rounded 504x894 footage card (r 30) slides in from right, pushes text out (`slide_card`)|
|6.45-6.75|transition|card expands to full frame with gaussian blur peak ~14 px|
|6.75-9.43|head 1.30x|slow drift 1.30 -> 1.25 -> 1.30; "help you / **Skip** >|" , "all of the / **Mistakes**" + 3 bullets, light streaks|
|9.43-9.60|violet transition|3 duotone, 1 white, 1 duotone frame|
|9.60-11.90|white note card|lavender arcs, header + dotted box open sideways, sentence typed below (`note_card`)|
|11.90-12.20|fade|through white, footage returns from washed-out grey over 8 frames|
|12.20-13.60|head 1.0x|"Now, firstly," / "you need to **learn**"|
|13.60-14.00|violet transition|flicker; white line -> pill -> card|
|14.00-17.40|dark list card|"**Blueprint**" + Content/Distribution/Sales, each on its spoken word; blurred violet and lilac shapes at edges; large pale script "fx" watermark (`list_card`)|
|17.40-17.65|whip|bottom darkens, horizontal blur, next shot slides in (`whip`)|
|17.65-18.60|head 1.0x|a tilted blue paper strip with the three words handwritten sits across the lower third, then drops away|
|18.60-22.90|head 1.0x|captions; icon bubble on dashed arc 19.9-22.0 (`path_bubble`)|
|22.90-24.41|end title|push 1.0 -> 1.25 in 0.6 s, to 1.33 by the end (`end_push`); glowing gradient "The Attention / Economy" + marquee on blue strip (`end_title`). No outro fade.|

Pacing: a new visual every 1-2.5 s, never more than about 3.5 s on one layout. About 40% of the time is full-screen graphics (3.0-6.75, 9.6-11.9, 14.0-17.4), the voice running under them. Few hard cuts; almost every change is a transition. On new footage, map these beats to meaning: time/duration -> slider; "videos/content" -> channel card; question/answer -> note or rule card; list -> bullets or dark card; punchline -> end title.

## Captions
- Closest Recut look: `b-podcast-line` (Podcast Line). Differences: the reference uses Poppins, a soft left-to-right wipe per word as spoken, a violet-gradient keyword on a second larger line, and phrase layouts that change with meaning. For exact copy, render with `words()`; if the user wants editable captions, use `b-podcast-line` for the plain phrases and bake only keyword moments.
- Plain line: Poppins Medium ~44 px (0.061 of width), white, soft dark shadow, no outline or box, sentence case (natural capitals), centred, centre y ~590-650 (0.46-0.51), at chest, never on the mouth.
- 2-5 words per line, usually 3. Keyword line: SemiBold 54-60 px, gradient, 62 px below. Hero word ("Skip") ~84 px with a small play-skip icon.
- Each word: 0.13 s wipe + fade starting at its spoken time. The phrase stays until the next begins, then vanishes (hard, 1-2 frames). Short gaps with no caption are fine.
- Bullets: Medium 44 px white, violet round icon r=21 with a white Y, rows 66-72 px apart from y=726, each 0.2-0.25 s apart.
- Card sentence: Light 36 px ink, 3 centred lines, 42 px pitch from y=745.

## Element sizes (720x1280)
- Slider y=720, x 127-591, white knob r=22.
- Channel card: avatar 92 px at (48,246); name 46 px at (160,272); subs 32 px at y=316; window (48,367)-(671,923); label y=975.
- Note card: header box (107,404)-(613,473), body (107,489)-(613,700), radius 14.
- List card: (177,411)-(543,867), r 36; title 58 px at y=476; rows 560/631/702.
- Icon bubble: white circle r=95 centred (360,882), violet icon ~110 px, pop with overshoot 0.3 s.
- End title y=653/710, 52 px SemiBold, lilac glow; marquee 120 px, strip y 899-1035, colour #223096.

## Motion rules
Ease-out cubic on entries (0.25-0.45 s), ease-in-out for squash/expand, slight overshoot only on card and icon pops. Punch-ins are fixed per shot (1.0 or 1.3) and change only behind a transition.

## Sound (estimated from waveform and spectrogram, not by ear)
- Voice dominates. Pauses sit about 20 dB below speech, so any music is a very quiet bed: use a soft, modern ambient/tech bed at volume ~0.08-0.12, no drops.
- A bright chime-like tone at ~1.5-2.0 s (slider), a thin high tone ~8.7-9.4 s (bullets).
- Recommended SFX: whoosh on each violet transition (0.0, 2.55, 9.45, 13.6), swipe at 5.5 and 17.45, soft pop on card/icon/bullets, riser or soft hit on the end title. Volume 0.25-0.4.
- Dead air: trim to gaps of at most ~0.3 s.

## Known limits of the script
The violet flash, light streaks, note-card arcs and paper strip are approximations; the handwritten strip is not scripted (make it from a user asset or a handwriting font). Test frames were checked with fallback Arial.
