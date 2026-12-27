// MCP over Streamable HTTP (stateless, JSON replies). Local only, and every request needs the token.
const http = require('node:http')

const str = { type: 'string' }
const num = { type: 'number' }
const bool = { type: 'boolean' }
const ids = { type: 'array', items: str }
const tool = (name, description, properties = {}, required = []) => ({ name, description, inputSchema: { type: 'object', properties, required } })

// Paid tools on the user's own keys (AI33 Pro; ElevenLabs for voice and sound effects). The user is asked before credits are spent.
const GENERATE = [
  tool('list_voices', 'Voices for voiceover, change_voice and dub. provider: elevenlabs (default), minimax, clone, edge, kokoro, vbee or fishaudio.', { search: str, provider: str }),
  tool('voiceover', 'Speak text with an AI voice.', { text: str, voiceId: str, speed: num }, ['text']),
  tool('sound_effect', 'Make a sound effect from a description.', { text: str, seconds: num }, ['text']),
  tool('generate_music', 'Make a song with Suno: a prompt (instrumental true for no singing), or your own lyrics and/or tags. 3,600 credits, gives two versions, takes a few minutes.', { prompt: str, instrumental: bool, title: str, lyrics: str, tags: str }),
  tool('generate_image', 'Make a picture, or edit reference pictures (full paths, named @img1, @img2 in the prompt). aspect like 9:16, resolution 1K, 2K or 4K.', { prompt: str, aspect: str, resolution: str, references: ids }, ['prompt']),
  tool('change_voice', 'Say an audio file again in another voice. file is a full path to mp3, wav or m4a.', { file: str, voiceId: str, denoise: bool }, ['file', 'voiceId']),
  tool('isolate_voice', 'Remove background noise, keeping the voice. file is a full path to an audio file.', { file: str }, ['file']),
  tool('dub', 'Translate the speech of an audio or video file and speak it in a voice. The result is voice only.', { file: str, voiceId: str, language: str }, ['file', 'voiceId', 'language']),
  tool('ai_credits', 'How many AI33 Pro credits the user has left.'),
]

const FETCH = [
  tool('download_video', 'Download the video at a web link (YouTube and most sites) into the user\'s files. from and to (seconds or m:ss) take only that part. Use only when the user gives a link and wants it.', { url: str, from: str, to: str }, ['url']),
]

// One-click edits the app does well itself; times are seconds on the open timeline.
const SMART = [
  tool('timeline_words', 'The words spoken on the open timeline as [start, end, text] in timeline seconds, transcribing first if needed, with the frame size. Read this before cutting or placing anything on the timeline.'),
  tool('remove_silences', 'Cut every quiet stretch out of the open timeline and close the gaps. noiseDb (default -32) is how quiet counts, minSeconds (default 0.5) how long.', { noiseDb: num, minSeconds: num }),
  tool('remove_fillers', 'Cut out um, uh, hmm and the like, using the transcript. Transcribe first.'),
  tool('cut_ranges', 'Cut these [start, end] stretches of the open timeline out of every layer and close the gaps: repeated words, false starts, retakes, anything that does not belong. Read the words and their times first, and cut at word edges so speech stays natural.', { ranges: { type: 'array', items: { type: 'array', items: num } } }, ['ranges']),
  tool('auto_reframe', 'Set the frame to 9:16, 1:1 or 16:9 and follow the speaker\'s face so they stay in it.', { ratio: str }, ['ratio']),
  tool('clean_voice', 'Reduce noise, lift the voice and even out the loudness of the whole timeline.'),
  tool('make_short', 'Make one upright short, as a new timeline, from stretches of a long video: face kept in frame, captions on, voice cleaned. ranges are [start, end] in the video\'s own seconds, in the order to play them. name is its title. hook (0-100) is your honest score of how well its first 3 seconds stop a scroll. look is a caption look from list_caption_styles (default v-tag). Give file (full path) or assetId.', { file: str, assetId: str, ranges: { type: 'array', items: { type: 'array', items: num } }, name: str, look: str, hook: num }, ['ranges']),
]

const TOOLS = [
  ...SMART,
  ...FETCH,
  tool('get_project', 'Read the whole project: assets, folders, timelines, layers, clips, transcripts and playhead. Times are seconds. Call this first.'),
  ...GENERATE,
  tool('list_menu_commands', 'Every command in the menu bar (File, Edit, Timeline, Workspace) with whether it is available: undo/redo, cut/copy/paste, split, snapping, zoom, playback, notes, versions, bins, timelines, layouts, panels, interface size.'),
  tool('menu_command', 'Run one of them by its path, such as "Edit > Redo" or "Workspace > Show Panel > Inspector". Select clips first if it acts on a selection.', { path: str }, ['path']),
  tool('select_clips', 'Select clips (an empty list clears the selection).', { clipIds: ids }, ['clipIds']),
  tool('show_tab', 'Open a tab. library: Media Pool, Library, Transcript. inspector: Video, Audio, Color, Retouch, Effects, File. viewer: Viewer, Plugins.', { library: str, inspector: str, viewer: str }),
  tool('rename_project', 'Rename this project.', { name: str }, ['name']),
  tool('set_mask', 'Mask video clips. mask: {shape: linear|circle|rect, x, y centre 0-1, w, h, round 0-1, angle degrees, feather 0-1, invert}. null removes it.', { clipIds: ids, mask: { type: ['object', 'null'] } }, ['clipIds', 'mask']),
  tool('search_stock', 'Search free stock media. category: music, sfx, images, videos, gifs or stickers.', { category: str, query: str }, ['category', 'query']),
  tool('add_stock', 'Download a search_stock result and put it on the timeline. Give start (seconds) to place it at that moment on a free layer, duration to use only that much, volume 0-1. fill true makes it cover the whole frame (use it for B-roll, with volume 0). Returns clipIds, licence and credit.', { id: str, start: num, duration: num, volume: num, fill: { type: 'boolean' } }, ['id']),
  tool('import_media', 'Import video, audio, image or .srt caption files into the library and add them to the timeline.', { paths: ids }, ['paths']),
  tool('add_clip', 'Put a library asset on the timeline. Omit start to add it at the end. With start and no trackId it goes on a free layer above what is there.', { assetId: str, trackId: str, start: num, duration: num, volume: num }, ['assetId']),
  tool('cut', 'Cut at a time. Without clipIds every layer is cut.', { time: num, clipIds: ids }, ['time']),
  tool('delete_clips', 'Delete clips. ripple closes the gap.', { clipIds: ids, ripple: bool }, ['clipIds']),
  tool('move_clips', 'Set a new start time for the first clip (others keep their offset) and/or move that clip to another layer of its kind. Overlapped clips are cut away.', { clipIds: ids, start: num, trackId: str }, ['clipIds']),
  tool('trim_clip', 'Set where in its source file a clip begins (in) and ends (out). Its linked sound follows.', { clipId: str, in: num, out: num }, ['clipId']),
  tool('set_clips', 'Set volume (0-1), label color (#rrggbb) or speed (0.25-4) on clips.', { clipIds: ids, volume: num, color: str, speed: num }, ['clipIds']),
  tool('ripple_trim', 'Move a clip edge (in or out) by delta seconds and slide later clips on those layers.', { clipId: str, edge: str, delta: num }, ['clipId', 'edge', 'delta']),
  tool('roll_edit', 'Move the cut between this clip and its touching neighbour. edge is in or out.', { clipId: str, edge: str, delta: num }, ['clipId', 'edge', 'delta']),
  tool('slip', 'Show an earlier or later part of the source without moving the clip.', { clipId: str, delta: num }, ['clipId', 'delta']),
  tool('slide', 'Move a clip between its neighbours, which give up or take back the time.', { clipId: str, delta: num }, ['clipId', 'delta']),
  tool('add_graphic', 'Add text, a shape or an adjustment layer. type: text, rect, ellipse, polygon, triangle, star, path or adjustment (grade or affect everything under it). box true wraps text inside w. x,y is the centre and w,h the size, as fractions 0-1 of the frame. size is text height or line width (fraction of the shorter side). points is a list of [x,y] for path. look (text only) styles the words like a title: an id from list_caption_styles. below puts it on a layer right under that clip, so it sits behind a cut-out person.',
    { type: str, box: bool, x: num, y: num, w: num, h: num, size: num, color: str, text: str, vertical: bool, look: str, below: str, points: { type: 'array', items: { type: 'array', items: num } }, start: num, duration: num }, ['type']),
  tool('edit_graphic', 'Change a text or shape clip.', { clipId: str, box: bool, x: num, y: num, w: num, h: num, size: num, color: str, text: str, font: str, look: str, bold: bool, italic: bool, underline: bool, caps: bool, align: str, scale: num, rotation: num, opacity: num, stroke: str, background: str, shadow: str }, ['clipId']),
  tool('edit_caption', 'Change one caption word (see captions in get_project for asset and index). Empty text removes it.', { assetId: str, index: num, text: str }, ['assetId', 'index', 'text']),
  tool('set_transform', 'Place video or image clips. x,y centre as fractions of the frame (0.5 is the middle), scale 1 fits the frame, rotation in degrees, opacity 0-1, crop as fractions of the picture.',
    { clipIds: ids, x: num, y: num, scale: num, rotation: num, opacity: num, cropLeft: num, cropTop: num, cropRight: num, cropBottom: num }, ['clipIds']),
  tool('move_caption', 'Put a caption word on another caption layer (0 is the lowest; a number above the top one makes a new layer).', { assetId: str, index: num, row: num }, ['assetId', 'index', 'row']),
  tool('captions_to_text', 'Turn captions into text clips on video layers, keeping time and look. Give row for one caption layer, or omit it for all.', { row: num }),
  tool('list_templates', 'Motion graphic templates (charts, titles, lower thirds, social cards): id, name, category, size, seconds and the props you can set. Filter with query.', { query: str }),
  tool('add_template', 'Put a list_templates template with your props on its own layer at start (default: the playhead). edit_graphic cannot change its text; add it again with new props.', { id: str, props: { type: 'object' }, start: num }, ['id']),
  tool('apply_effect', 'Apply a Library item to clips (the given ids, else the clip at the playhead). A clip can carry several sound effects (apply each). A gltransition becomes an adjustment layer over the cut into the clip, and follows whatever is under it. kind: effect (mono sepia vivid faded warm cool bright dark invert blur mirror upside), enter or exit (fade left right up down pop zoom), zoom (push pull quickin quickout inout punch occ-punch occ-snap occ-whip occ-hold occ-pulse occ-bounce occ-easein occ-slow occ-out), transition (black flash slideleft slideright slideup slidedown zoomin popin), sound (chorus echo subtle room hall clarity highpass lowpass flanger phaser crush telephone), audiofade (cross in out expo silence), shader (fx-glitch fx-crt fx-bloom fx-film-grain fx-vignette fx-rgb-split fx-pixelate fx-posterize fx-duotone fx-mirror fx-fisheye fx-kaleidoscope fx-edge-glow fx-soft-blur fx-light-leak fx-sepia fx-invert fx-halftone fx-motion-blur fx-shake fx-tilt-shift fx-ascii-rain fx-clarity fx-highlights-shadows fx-levels fx-color-wheels fx-hsl-qualify fx-chroma-key fx-luma-key fx-local-mosaic fx-magnify fx-rect-mask fx-circle-mask), lut (slog3-s709 canon-log3-709 look-teal-orange look-mono look-warm look-cool look-sunset look-cyber look-bleach look-fuji-chrome look-fuji-portra look-fuji-velvia look-ricoh-gr look-kodak-gold look-disposable look-cinestill), gltransition (cross-dissolve dip-to-black flash luma-blend soft-wipe whip-pan page-curl rack-focus organic-dissolve impact-shake anticipation-zoom clean-line-wipe circle-wipe radial-blur glitch-cut dip-to-color; needs a clip right before it). shader and lut share one slot per clip, and they and gltransition render in the background before they show. An empty name removes it.', { kind: str, name: str, clipIds: { type: 'array', items: str } }, ['kind', 'name']),
  tool('view_frame', 'See the picture at a time, as the viewer shows it, to check titles, faces and overlaps after editing.', { time: num }, ['time']),
  tool('list_caption_styles', 'Every caption style: id, name, category, what kind of video or line it suits, an example. Call it before choosing a style, and match the style to the footage and the words.'),
  tool('caption_style', 'Give captions a style: look is an id from list_caption_styles. With from and/or to (seconds on the timeline) only those captions change, so different parts can have different styles; without, all of them. Also position and size of one caption layer with row (x,y centre as fractions 0-1; size is a fraction of the shorter side).', { row: num, x: num, y: num, size: num, look: str, from: num, to: num }),
  tool('caption_format', 'How captions are cut on screen. mode: auto (as the caption style sets), word, count (exactly that many words at a time), chars (lines with a character limit), paragraph, stair.', { mode: str, words: num, chars: num }, ['mode']),
  tool('set_sequence', 'Sequence settings of the open timeline. scaling: fit or fill. colour: rec709 or srgb.', { width: num, height: num, fps: num, sampleRate: num, scaling: str, colour: str }),
  tool('clip_action', 'What the right-click menu does. action: enable, disable, reset_effects, link, unlink, copy, paste, paste_insert, paste_effects, paste_color, freeze_frame (holds the frame at time for 2 s), reverse, restore_forward. paste takes no clipIds; paste and freeze_frame use time (default: playhead).', { action: str, clipIds: ids, time: num }, ['action']),
  tool('set_look', 'Video Inspector settings. settings fields: fit (fit fill none), blend (screen multiply overlay darken lighten color-dodge color-burn hard-light soft-light difference exclusion), radius 0-100, stretch, flipX, flipY, fadeIn, fadeOut, curve (tri exp qsin). faceZoom: {mag 1-4, x, y 0-1, easeIn, easeOut} or null. other: controls that are only stored for now, such as "retouch.Skin smoothing".', { clipIds: ids, settings: { type: 'object' }, faceZoom: { type: ['object', 'null'] }, other: { type: 'object' } }, ['clipIds']),
  tool('set_color', 'Colour grade: exposure -2..2, brightness, contrast 0..2 (1 is normal), pivot, temperature, tint, saturation 0..2 (1 is normal), highlights, shadows, fade, c0..c4 (curve points -0.3..0.3), lift/gamma/gain/offset (#rrggbb) with *Level 0..1 or liftY/liftR/liftG/liftB style numbers -0.5..0.5, lumMix 0..100, clarity, adjBlend, subSat, richness, skinBias, bleach, rolloff, split 0/1 with splitShadow/splitHighlight/splitAmount/splitBalance, mix.Hue.Red style mixer values -100..100 (bands Red Orange Yellow Green Aqua Blue Purple Magenta), space, inputLut, lut, look, blend, grain/halation/vignette 0..100. null removes the grade.', { clipIds: ids, color: { type: ['object', 'null'] } }, ['clipIds', 'color']),
  tool('set_processing', 'Rendered video effects; null turns one off. process: {stabilize:{level:min|rec|max,crop}, deflicker:{mode:fluorescent|timelapse,strength 1-10}, interpolate:{fps}, blur:{amount,blend,direction:both|forward|backward}, chroma:{color,strength,soften,spill}, edge:{feather 0-100,shrink -50..50,invert}, stroke:{style:solid|dashed,color,width,place}}.', { clipIds: ids, process: { type: 'object' } }, ['clipIds', 'process']),
  tool('set_audio', 'Audio tab settings for clips (scope clip, give audio clipIds), one layer (scope layer, trackId) or the whole timeline. Turn a section on with "<name>.on": true. Names: eq (eq0..eq4 gains -12..12 dB at 60 250 1000 4000 12000 Hz), hp (hp Hz), lp (lp Hz), enhance, loud (loud LUFS), voice (voice: Warm Vinyl, Gramophone, Vintage Phone, Lo-Fi, Megaphone, Stereo Echo, Delay Echo, Surround Echo, 3D Surround, Bass Boost, Underwater, Vibrato, Electronic Voice), comp (comp.threshold comp.ratio comp.makeup), gate (gate.threshold gate.reduction gate.ratio gate.attack gate.release gate.knee), limit (limit.input limit.ceiling limit.release), reverb (reverb 0-1), deess (deess 0-1). Also volume (dB), pan -100..100, mute.', { scope: str, clipIds: ids, trackId: str, settings: { type: 'object' } }, ['scope', 'settings']),
  tool('remove_layer', 'Delete a layer and the clips on it (undoable).', { trackId: str }, ['trackId']),
  tool('set_captions_visible', 'Show or hide captions.', { visible: bool }, ['visible']),
  tool('set_frame', 'Frame size of the open timeline: auto, 9:16, 16:9, 1:1 or 4:5.', { ratio: str }, ['ratio']),
  tool('add_layer', 'Add an empty layer: video or audio.', { kind: str }, ['kind']),
  tool('rename_timeline', 'Rename a timeline.', { id: str, name: str }, ['id', 'name']),
  tool('delete_timeline', 'Delete a timeline (undoable). The last one cannot be deleted.', { id: str }, ['id']),
  tool('create_folder', 'Create a library folder.', { name: str }, ['name']),
  tool('move_to_folder', 'Put assets in a folder; omit folderId to take them out.', { assetIds: ids, folderId: str }, ['assetIds']),
  tool('remove_assets', 'Remove assets from the project (files on disk are untouched, undoable).', { assetIds: ids }, ['assetIds']),
  tool('set_track', 'Mute, hide or solo a layer.', { trackId: str, muted: bool, hidden: bool, solo: bool }, ['trackId']),
  tool('new_timeline', 'Create an empty timeline and switch to it.', { name: str }),
  tool('switch_timeline', 'Switch to a timeline by id.', { id: str }, ['id']),
  tool('seek', 'Move the playhead.', { time: num }, ['time']),
  tool('undo', 'Undo the last change.'),
  tool('transcribe', 'Transcribe an asset with the engine chosen in Settings, or the one the user names in engine: local (Whisper on this computer), deepgram or ai33. Words become captions. translate writes them in English (local only); captions false keeps them off the video.', { assetId: str, engine: str, translate: { type: 'boolean' }, captions: { type: 'boolean' } }, ['assetId']),
  tool('remove_background', 'Cut the people out of a video or image clip onto a new layer above it. Slow for long clips. The model must first be downloaded with the Magic selection button in the editor.', { clipId: str }, ['clipId']),
  tool('export', 'Render the active timeline to a new MP4. path must be a full path that does not exist yet.', { path: str }, ['path']),
]

// The studio's AI edits with its own code; from us it gets only stock, words, our caption styles and a way to hand the video back.
const STUDIO_TOOLS = [
  tool('show_steps', 'Show the user your plan as short steps, and which one you are on (0 is the first).', { steps: { type: 'array', items: { type: 'string' } }, current: num }, ['steps', 'current']),
  tool('save_style', 'Keep an editing style learned from a reference video, for later edits. recipe is the full written description in Markdown; files are full paths of reference frames and scripts to keep with it.', { name: str, recipe: str, files: { type: 'array', items: { type: 'string' } } }, ['name', 'recipe']),
  ...TOOLS.filter((t) => t.name === 'search_stock' || t.name === 'list_caption_styles'),
  tool('download_stock', 'Download a search_stock result (music, sfx, image, video, gif, sticker) and get its file path. Pass the licence and credit on to the user.', { id: str }, ['id']),
  tool('transcribe_file', 'The words spoken in a video or audio file, with their times in seconds. Uses the engine chosen in Settings; give engine (local, deepgram or ai33) when the user names one.', { file: str, engine: str }, ['file']),
  ...GENERATE,
  ...FETCH,
  ...SMART,
  ...TOOLS.filter((t) => t.name === 'add_stock'),
  tool('burn_captions', 'To check captions only: draw one of our caption styles onto a copy of a video and write a new MP4. words are {text,start,end} in that video\'s seconds; only the words given are shown. look is an id from list_caption_styles. y (0-1) and size (fraction of the shorter side, about 0.075) are optional. out is a full path that does not exist yet.', { video: str, words: { type: 'array', items: { type: 'object' } }, look: str, y: num, size: num, out: str }, ['video', 'words', 'look', 'out']),
  tool('render_html', 'Turn an HTML composition in your work folder (paused GSAP timeline in window.__timelines, as in the library) into video. transparent (default true) gives a see-through .webm for deliver overlays; false an .mp4. 1080x1920 at 30 fps unless given.', { file: str, out: str, seconds: num, width: num, height: num, fps: num, transparent: bool }, ['file', 'out', 'seconds']),
  tool('deliver', 'Hand the finished edit to the user in layers: it becomes a new timeline they can change by hand. file is the MP4 with picture and voice only: no music, sound effects, captions, titles, pictures or zooms that the other fields can hold. titles are {text,start,duration,x,y,size,color,look} shown as editable text (x,y centre 0-1, size fraction of the shorter side). overlays are {file,start,duration,x,y,scale} pictures, logos or clips each on its own layer (scale 1 fits the frame). zooms are {start,end,scale,x,y}, a push-in of 1-4 on the point x,y. sounds are {file,start,duration,volume} placed on their own audio layers. captions are {look,words:[{text,start,end}],y,size} and stay editable. cuts are the seconds where the picture changes shot.', { file: str, name: str, sounds: { type: 'array', items: { type: 'object' } }, captions: { type: 'object' }, cuts: { type: 'array', items: num }, titles: { type: 'array', items: { type: 'object' } }, overlays: { type: 'array', items: { type: 'object' } }, zooms: { type: 'array', items: { type: 'object' } } }, ['file']),
]

function serveMcp(port, token, call, tools = TOOLS) {
  const server = http.createServer((req, res) => {
    const send = (status, body) => {
      res.writeHead(status, body ? { 'content-type': 'application/json' } : {})
      res.end(body ? JSON.stringify(body) : undefined)
    }
    // A web page must never reach this: browsers send Origin, MCP clients do not.
    if (req.headers.origin || req.headers.host !== `127.0.0.1:${server.address().port}`) return send(403)
    if (req.headers.authorization !== `Bearer ${token}`) return send(401)
    if (req.url !== '/mcp') return send(404)
    if (req.method !== 'POST') return send(405)
    let raw = ''
    req.on('data', (chunk) => {
      raw += chunk
      if (raw.length > 1e6) req.destroy()
    })
    req.on('end', async () => {
      let message
      try {
        message = JSON.parse(raw)
      } catch {
        return send(400, { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } })
      }
      const { id, method, params } = message ?? {}
      if (id === undefined) return send(202)
      const ok = (result) => send(200, { jsonrpc: '2.0', id, result })
      if (method === 'initialize')
        return ok({ protocolVersion: params?.protocolVersion ?? '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'recut', version: '0.1.0' } })
      if (method === 'ping') return ok({})
      if (method === 'tools/list') return ok({ tools })
      if (method !== 'tools/call' || !tools.some((t) => t.name === params?.name))
        return send(200, { jsonrpc: '2.0', id, error: { code: -32601, message: 'Unknown method or tool' } })
      try {
        const result = await call(params.name, params.arguments ?? {})
        ok({ content: [result?.image ? { type: 'image', data: result.image, mimeType: 'image/jpeg' } : { type: 'text', text: JSON.stringify(result ?? { ok: true }) }] })
      } catch (e) {
        ok({ content: [{ type: 'text', text: e.message }], isError: true })
      }
    })
  })
  server.listen(port, '127.0.0.1')
  return server
}

module.exports = { serveMcp, TOOLS, STUDIO_TOOLS }
