import assert from 'node:assert/strict'
import { choose } from '../src/choose.ts'
import { POSTER_LOOKS, share } from '../src/posterDraw.ts'
import { execFileSync, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import { createRequire } from 'node:module'
import os from 'node:os'
import path from 'node:path'
import { copies, cut, duration, linked, live, move, overwrite, remove, ripple, roll, setSpeed, slide, slip, trackSelect, trim } from '../src/timeline.ts'
import { setCaptionLook, insert, addCutout, captions, captionsToText, captionRows, removeCaptionRow, empty, fromPremiere, captionLayer, spoken } from '../src/project.ts'
import { styleKey } from '../src/keys.ts'
import zlib from 'node:zlib'
import { AUDIO_EFFECTS, AUDIO_FADES, ANIMATIONS, EFFECTS, TRANSITIONS, ZOOMS, applyStock, fadeGain, motion } from '../src/fx.ts'
import { keepCaptions, moveCaptions, parseSrt, placeSub, removeAssets, placeAt, renderPlan, dropAt } from '../src/project.ts'
import { lutOf, colourFn, cubeText, matchOf } from '../src/grade.ts'
import { keyRow, active, masked, curves, toFrame, toPicture } from '../src/look.ts'
import { captionFile, lines, toSrt } from '../src/srt.ts'

const require = createRequire(import.meta.url)
const ffmpeg = require('ffmpeg-static')
const { buildExport } = require('../electron/export.cjs')
const { serveMcp } = require('../electron/mcp.cjs')
const { readPremiere } = require('../electron/premiere.cjs')
const { cutout } = require('../electron/cutout.cjs')

// A .recut file comes back as written; media that moved is found beside it, and junk is refused.
{
  const { writeRecut, readRecut } = require('../electron/recut.cjs')
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'recut-'))
  const file = path.join(dir, 'a.recut')
  fs.writeFileSync(path.join(dir, 'v.mp4'), 'x')
  writeRecut(file, JSON.stringify({ recut: 1, name: 'A', project: { assets: [{ path: 'Z:\\gone\\v.mp4', url: 'http://evil/x' }, { path: '\\\\host\\share\\w.mp4' }], clips: [], tracks: [] } }))
  const got = readRecut(file)
  assert.equal(got.project.assets[0].path, path.join(dir, 'v.mp4'))
  assert.match(got.project.assets[0].url, /^file:/)
  assert.equal(got.project.assets[1].path, path.join(dir, 'w.mp4'))
  assert.equal(got.missing, 1)
  writeRecut(file, '{}')
  assert.throws(() => readRecut(file), /not a Recut project/)
  fs.rmSync(dir, { recursive: true })
}

const clip = (id, track, start, from, to, link = id) => ({ id, assetId: 'x', track, start, in: from, out: to, link, volume: 1 })
const tracks = ['v2', 'v1'].map((id) => ({ id, kind: 'video' })).concat({ id: 'a1', kind: 'audio' })
const spans = (clips, track) => clips.filter((c) => c.track === track).map((c) => [c.start, +(c.start + (c.out - c.in) / (c.speed ?? 1)).toFixed(3)]).sort((a, b) => a[0] - b[0])
const pair = [clip('v', 'v1', 0, 0, 10, 'p'), clip('a', 'a1', 0, 0, 10, 'p')]

// C with nothing selected cuts every layer; the two halves stay linked to their own sound.
const split = cut(pair, 4, null)
assert.equal(split.length, 4)
assert.deepEqual(linked(split, 'v').sort(), ['a', 'v'])
assert.equal(new Set(split.map((c) => c.link)).size, 2)
assert.equal(cut(pair, 4, new Set(['v'])).length, 3)
assert.equal(cut(pair, 0, null), pair)
assert.deepEqual(spans(cut(pair, 4, null, 'right'), 'v1'), [[4, 10]])

// Overlap: the dropped clip wins, to the millisecond.
const two = [clip('long', 'v1', 0, 0, 10), clip('new', 'v1', 3, 0, 2)]
assert.deepEqual(spans(overwrite(two, new Set(['new'])), 'v1'), [[0, 3], [3, 5], [5, 10]])
const touch = [clip('long', 'v1', 0, 0, 10), clip('new', 'v1', 9.999, 0, 2)]
assert.deepEqual(spans(overwrite(touch, new Set(['new'])), 'v1'), [[0, 9.999], [9.999, 11.999]])
assert.equal(overwrite([clip('old', 'v1', 1, 0, 1), clip('new', 'v1', 0, 0, 5)], new Set(['new'])).length, 1)

// Moving up a layer takes only the picture; the sound follows in time.
const rows = (video, audio = 0) => ({ video, audio })
const moved = move(pair, tracks, new Set(['v', 'a']), 2, rows(-1))
assert.deepEqual(moved.clips.map((c) => [c.track, c.start]), [['v2', 2], ['a1', 2]])
assert.equal(move(pair, tracks, new Set(['v']), -5, rows(0)).clips.find((c) => c.id === 'v').start, 0)
// Past the top video layer, or the last audio layer, new layers appear.
const up = move(pair, tracks, new Set(['v']), 0, rows(-2))
assert.equal(up.tracks.length, 4)
assert.equal(up.clips.find((c) => c.id === 'v').track, up.tracks[0].id)
const down = move(pair, tracks, new Set(['v', 'a']), 0, rows(1, 1))
assert.equal(down.tracks.length, 4)
assert.deepEqual(down.clips.map((c) => c.track), ['v1', down.tracks[3].id])
assert.equal(live(tracks, tracks[2]), true)
const soloed = [...tracks, { id: 'a2', kind: 'audio', solo: true }]
assert.deepEqual(soloed.map((t) => live(soloed, t)), [true, true, false, true])

// Captions follow their clip; MCP refuses strangers and serves tools.
const project0 = { ...empty, clips: cut(pair.map((c) => ({ ...c, assetId: 'x' })), 4, null, 'right'), tracks, words: { x: [{ text: 'no', start: 1, end: 2 }, { text: 'yes', start: 5, end: 6 }] } }
assert.deepEqual(captions(project0), [{ text: 'yes', start: 5, end: 6, asset: 'x', index: 1, row: 0 }])
const server = serveMcp(47999, 'secret', async (name) => ({ ran: name }))
await new Promise((r) => server.on('listening', r))
const rpc = async (body, headers = { authorization: 'Bearer secret' }) => {
  const res = await fetch('http://127.0.0.1:47999/mcp', { method: 'POST', headers, body: JSON.stringify(body) })
  return { status: res.status, body: res.status === 200 ? await res.json() : null }
}
assert.equal((await rpc({ id: 1, method: 'ping' }, {})).status, 401)
assert.equal((await rpc({ id: 1, method: 'ping' }, { authorization: 'Bearer secret', origin: 'http://evil.test' })).status, 403)
assert.equal((await rpc({ id: 1, method: 'initialize', params: {} })).body.result.serverInfo.name, 'recut')
assert.equal((await rpc({ method: 'notifications/initialized' })).status, 202)
assert.ok((await rpc({ id: 2, method: 'tools/list' })).body.result.tools.length > 10)
assert.match((await rpc({ id: 3, method: 'tools/call', params: { name: 'undo' } })).body.result.content[0].text, /undo/)
server.close()

const trimmed = trim(pair, new Set(['v', 'a']), 'in', 3, () => 10)
assert.deepEqual(trimmed.map((c) => [c.start, c.in]), [[3, 3], [3, 3]])
assert.equal(trim(pair, new Set(['v']), 'out', 99, () => 10).find((c) => c.id === 'v').out, 10)
assert.notEqual(copies(pair, new Set(['v', 'a']))[0].link, 'p')
const three = [clip('1', 'v1', 0, 0, 2), clip('2', 'v1', 2, 0, 3), clip('3', 'v1', 5, 0, 1)]
assert.deepEqual(spans(remove(three, new Set(['2']), false), 'v1'), [[0, 2], [5, 6]])
assert.deepEqual(spans(remove(three, new Set(['2']), true), 'v1'), [[0, 2], [2, 3]])
assert.equal(duration(three), 6)

// Real export: two layers, a gap, a silent file and a second sound at low volume.
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vid check '))
const file = (n) => path.join(dir, n)
const make = (...args) => execFileSync(ffmpeg, ['-v', 'error', '-y', ...args])
make('-f', 'lavfi', '-i', 'color=c=red:s=320x240:d=3', '-f', 'lavfi', '-i', 'sine=d=3', '-pix_fmt', 'yuv420p', file('talk.mp4'))
make('-f', 'lavfi', '-i', 'color=c=blue:s=320x240:d=2', '-pix_fmt', 'yuv420p', file('b roll.mp4'))
make('-f', 'lavfi', '-i', 'sine=f=200:d=1', file('music.mp3'))
const project = {
  width: 320, height: 240, duration: 4,
  video: [
    { path: file('talk.mp4'), in: 0, out: 2, start: 0 },
    { path: file('b roll.mp4'), in: 0, out: 1, start: 1 },
    { path: file('talk.mp4'), in: 0, out: 1, start: 3 },
  ],
  audio: [
    { path: file('talk.mp4'), in: 0, out: 2, start: 0, volume: 1 },
    { path: file('music.mp3'), in: 0, out: 1, start: 2.5, volume: 0.25 },
  ],
}
const pixel = (at) => [...execFileSync(ffmpeg, ['-v', 'error', '-ss', String(at), '-i', file('out.mp4'), '-frames:v', '1', '-vf', 'scale=1:1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'])]
const colour = (at) => { const [r, g, b] = pixel(at); return r > 150 ? 'red' : b > 150 ? 'blue' : r + g + b < 60 ? 'black' : `${r},${g},${b}` }
for (const p of [project, { ...project, audio: [] }]) {
  const { filter, args } = buildExport(p, file('out.mp4'), file('filter.txt'))
  fs.writeFileSync(file('filter.txt'), filter)
  make(...args)
  const info = spawnSync(ffmpeg, ['-hide_banner', '-i', file('out.mp4')], { encoding: 'utf8' }).stderr
  assert.match(info, /Duration: 00:00:04\.0/)
  assert.match(info, /320x240/)
  assert.match(info, /Audio: aac/)
  assert.deepEqual([0.5, 1.5, 2.5, 3.5].map(colour), ['red', 'blue', 'black', 'red'])
}
// Burned-in captions: a word must change the picture while it is showing, and only then.
const captioned = { ...project, video: [project.video[0]], audio: [], captions: [{ text: 'नमस्ते', start: 0.2, end: 1 }] }
const burned = buildExport(captioned, file('out.mp4'), file('filter.txt'))
for (const [name, body] of Object.entries(burned.files)) fs.writeFileSync(file(name), body)
fs.writeFileSync(file('filter.txt'), burned.filter)
execFileSync(ffmpeg, ['-v', 'error', ...burned.args], { cwd: dir })
const white = (at) => {
  const raw = execFileSync(ffmpeg, ['-v', 'error', '-ss', String(at), '-i', file('out.mp4'), '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'gray', '-'], { maxBuffer: 1 << 24 })
  return raw.filter((v) => v > 200).length
}
assert.ok(white(0.5) > 50 && white(1.5) === 0)

// A black-and-white caption style takes the colour out only while it shows.
const clear = 'data:image/png;base64,' + Buffer.from(execFileSync(ffmpeg, ['-v', 'error', '-f', 'lavfi', '-i', 'color=c=black@0.0:s=320x240,format=rgba', '-frames:v', '1', '-c:v', 'png', '-f', 'image2pipe', '-'])).toString('base64')
const greyed = buildExport({ ...captioned, captions: [], captionFrames: [{ png: clear, seconds: 1, mono: true }, { png: clear, seconds: 1 }] }, file('out.mp4'), file('filter.txt'))
for (const [name, body] of Object.entries(greyed.files)) fs.writeFileSync(file(name), body)
fs.writeFileSync(file('filter.txt'), greyed.filter)
execFileSync(ffmpeg, ['-v', 'error', ...greyed.args], { cwd: dir })
assert.ok(greyed.filter.includes("hue=s=0:enable='gte(t,0"))

// Text and every shape are drawn only while their clip lasts; a sped-up clip takes half the time.
execFileSync(ffmpeg, ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=white:s=320x240', '-frames:v', '1', 'white.png'], { cwd: dir })
const picture = { png: 'data:image/png;base64,' + fs.readFileSync(file('white.png'), 'base64'), start: 0.5, end: 1.5 }
const shoot = (video) => {
  const made = buildExport({ width: 320, height: 240, duration: 2, video, audio: [{ path: file('talk.mp4'), in: 0, out: 2, start: 0, volume: 1, speed: 4 }] }, file('out.mp4'), file('filter.txt'))
  for (const [name, body] of Object.entries(made.files)) fs.writeFileSync(file(name), body)
  fs.writeFileSync(file('filter.txt'), made.filter)
  execFileSync(ffmpeg, ['-v', 'error', ...made.args], { cwd: dir })
}
// A Premiere project: layers, positions in seconds and speed come across; a clip without a file is counted, not invented.
const T = 254016000000
const item = (id, start, end) => `<VideoClipTrackItem ObjectID="${id}"><ClipTrackItem><TrackItem><Start>${start * T}</Start><End>${end * T}</End></TrackItem><SubClip ObjectRef="s${id}"/></ClipTrackItem></VideoClipTrackItem><SubClip ObjectID="s${id}"><Clip ObjectRef="c${id}"/></SubClip>`
const prproj = `<?xml version="1.0"?><PremiereData Version="3"><Sequence ObjectUID="q"><Name>Main &amp; more</Name><TrackGroups><TrackGroup><Second ObjectRef="g"/></TrackGroup></TrackGroups></Sequence>
<VideoTrackGroup ObjectID="g"><TrackGroup><Tracks><Track Index="0" ObjectURef="t1"/></Tracks><FrameRate>${T / 30}</FrameRate></TrackGroup><FrameRect>0,0,1080,1920</FrameRect></VideoTrackGroup>
<VideoClipTrack ObjectUID="t1"><ClipTrack><ClipItems><TrackItems><TrackItem ObjectRef="1"/><TrackItem ObjectRef="2"/></TrackItems></ClipItems></ClipTrack></VideoClipTrack>
${item(1, 2, 5)}<VideoClip ObjectID="c1"><Clip><Source ObjectRef="m"/><InPoint>${T}</InPoint><PlaybackSpeed>2.</PlaybackSpeed></Clip></VideoClip>
${item(2, 5, 6)}<VideoClip ObjectID="c2"><Clip><Source ObjectRef="nest"/></Clip></VideoClip>
<VideoSequenceSource ObjectID="nest"/><VideoMediaSource ObjectID="m"><MediaSource><Media ObjectURef="f"/></MediaSource></VideoMediaSource><Media ObjectUID="f"><ActualMediaFilePath>C:\\a.mp4</ActualMediaFilePath></Media></PremiereData>`
const read = readPremiere(zlib.gzipSync(prproj))
assert.equal(read.skipped, 1)
// A nested sequence is opened up and trimmed to the part that was used.
const nest = prproj.replace('<VideoSequenceSource ObjectID="nest"/>', `<VideoSequenceSource ObjectID="nest"><SequenceSource><Sequence ObjectURef="n"/></SequenceSource></VideoSequenceSource>
<Sequence ObjectUID="n"><TrackGroups><TrackGroup><Second ObjectRef="ng"/></TrackGroup></TrackGroups></Sequence><VideoTrackGroup ObjectID="ng"><TrackGroup><Tracks><Track ObjectURef="t2"/></Tracks></TrackGroup></VideoTrackGroup>
<VideoClipTrack ObjectUID="t2"><ClipTrack><ClipItems><TrackItems><TrackItem ObjectRef="3"/></TrackItems></ClipItems></ClipTrack></VideoClipTrack>
${item(3, 0, 10)}<VideoClip ObjectID="c3"><Clip><Source ObjectRef="m"/></Clip></VideoClip>`)
assert.deepEqual(readPremiere(zlib.gzipSync(nest)).sequences[0].video[0][1], { path: 'C:\\a.mp4', start: 5, end: 6, in: 0, speed: 1 })
assert.deepEqual(read.sequences[0].video, [[{ path: 'C:\\a.mp4', start: 2, end: 5, in: 1, speed: 2 }]])
const brought = fromPremiere({ name: 'p', ...read }, [{ id: 'a', path: 'C:\\a.mp4', kind: 'video' }])
assert.equal(brought.ratio, '1080x1920')
assert.equal(brought.timelines[0].name, 'Main & more')
assert.deepEqual([brought.clips[0].start, brought.clips[0].in, brought.clips[0].out], [2, 1, 7])
assert.deepEqual(brought.tracks.map((x) => x.kind), ['video', 'audio'])
assert.equal(styleKey('premiere', 'c', false, false), 'razor')
assert.equal(styleKey('own', 'c', false, false), undefined)
assert.equal(styleKey('capcut', 'b', true, false), 'cut')

// Background removal: the new layer goes right above its clip, and what was removed shows the layer below, in the export too.
const layered = { ...empty, tracks, clips: [clip('v', 'v1', 1, 2, 4)] }
const lifted2 = addCutout(layered, 'v', { id: 'cut', kind: 'video' })
assert.deepEqual(lifted2.project.tracks.map((x) => x.kind), ['video', 'video', 'video', 'audio'])
assert.equal(lifted2.project.tracks[1].id, lifted2.project.clips.at(-1).track)
assert.equal(lifted2.project.tracks[2].id, 'v1')
assert.deepEqual(spans(lifted2.project.clips, lifted2.project.clips.at(-1).track), [[1, 3]])
execFileSync(ffmpeg, ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=blue:s=320x240:r=30:d=2', '-pix_fmt', 'yuv420p', 'blue.mp4'], { cwd: dir })
execFileSync(ffmpeg, ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=red:s=320x240', '-frames:v', '1', 'red.png'], { cwd: dir })
// A stand-in for the model: keep the left half.
const leftHalf = async () => Uint8Array.from({ length: 320 * 240 }, (_, i) => (i % 320 < 160 ? 255 : 0))
await cutout({ ffmpeg, file: file('blue.mp4'), start: 0, length: 2, width: 320, height: 240, fps: 30, out: file('cut.webm') }, leftHalf)
const under = { path: file('red.png'), image: true, in: 3600, out: 3602, start: 0, volume: 1 }
shoot([under, { path: file('cut.webm'), alpha: true, in: 0, out: 2, start: 0, volume: 1 }])
const half = (x) => { const [r, , b] = execFileSync(ffmpeg, ['-v', 'error', '-ss', '1', '-i', file('out.mp4'), '-frames:v', '1', '-vf', `crop=20:20:${x}:100,scale=1:1`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-']); return b > 150 ? 'blue' : r > 150 ? 'red' : 'other' }
assert.deepEqual([half(60), half(240)], ['blue', 'red'])

// A drawing shows only while its clip lasts.
shoot([picture])
assert.ok(white(1) > 50 && white(0.2) === 0 && white(1.8) === 0)
// A still image with every transform: half size, turned, faded and cropped.
const still = { path: file('white.png'), image: true, in: 3600, out: 3602, start: 0, volume: 1, size: [320, 240] }
shoot([{ ...still, fx: {} }])
const full = white(1)
shoot([{ ...still, fx: { scale: 0.5, rotation: 90, opacity: 1, x: 0.3, crop: { l: 0.25, t: 0, r: 0, b: 0 } } }])
assert.ok(white(1) > 0 && white(1) < full / 3, 'transform')

// Text never cuts a picture away when dragged onto it.
const layers = [{ id: 'v2', kind: 'video' }, { id: 'v1', kind: 'video' }]
const lifted = move([clip('film', 'v1', 0, 0, 10), { ...clip('words', 'v2', 2, 0, 3), graphic: {} }], layers, new Set(['words']), 0, { video: 1, audio: 0 })
assert.equal(lifted.clips.find((c) => c.id === 'words').track, 'v2')
assert.equal(lifted.clips.find((c) => c.id === 'film').out, 10)

// Edit tools.
const src = () => 100
const row = [clip('l', 'v1', 0, 10, 14), clip('m', 'v1', 4, 10, 14), clip('r', 'v1', 8, 10, 14)]
assert.deepEqual(spans(ripple(row, new Set(['m']), 'out', -1, src), 'v1'), [[0, 4], [4, 7], [7, 11]])
assert.deepEqual(spans(ripple(row, new Set(['m']), 'in', 1, src), 'v1'), [[0, 4], [4, 7], [7, 11]])
assert.deepEqual(spans(roll(row, new Set(['m']), 'out', 1, src), 'v1'), [[0, 4], [4, 9], [9, 12]])
assert.equal(slip(row, new Set(['m']), 2, src)[1].in, 12)
assert.deepEqual(spans(slide(row, new Set(['m']), 1, src), 'v1'), [[0, 5], [5, 9], [9, 12]])
assert.deepEqual(spans(setSpeed(row, new Set(['r']), 2), 'v1'), [[0, 4], [4, 8], [8, 10]])
assert.equal(cut(setSpeed(row, new Set(['l']), 2), 1, null).find((c) => c.start === 1).in, 12)
assert.deepEqual([...trackSelect(row, 'm', 'forward')], ['m', 'r'])
// Library items: the export knows every name the preview offers, and ffmpeg accepts all of them.
{
  const made = require('../electron/export.cjs')
  assert.deepEqual(Object.keys(made.EFFECTS), Object.keys(EFFECTS))
  assert.deepEqual(Object.keys(made.AUDIO_EFFECTS), Object.keys(AUDIO_EFFECTS))
  const looks = [
    ...Object.keys(EFFECTS).map((effect) => ({ effect })),
    ...Object.keys(ANIMATIONS).flatMap((a) => [{ enter: a }, { exit: a }]),
    ...Object.values(TRANSITIONS).map((t) => ({ enter: t.in, exit: t.out })),
    ...Object.keys(ZOOMS).map((zoom) => ({ zoom })),
  ]
  const video = looks.map((fx, i) => (i % 3 === 0
    ? { png: picture.png, start: 0, end: 1, fx }
    : { path: file('talk.mp4'), in: 0, out: 1, start: 0, volume: 1, fx, size: [320, 240] }))
  const sounds = [...Object.keys(AUDIO_EFFECTS).map((sound) => ({ sound })), ...Object.values(AUDIO_FADES).map((f) => ({ fadeIn: f.in, fadeOut: f.out, curve: f.curve }))]
  const audio = sounds.map((fx) => ({ path: file('talk.mp4'), in: 0, out: 1, start: 0, volume: 0.2, fx }))
  for (const scaling of ['fit', 'fill']) {
    const all = buildExport({ width: 320, height: 240, duration: 1, scaling, colour: 'srgb', video, audio }, file('out.mp4'), file('filter.txt'))
    for (const [name, body] of Object.entries(all.files)) fs.writeFileSync(file(name), body)
    fs.writeFileSync(file('filter.txt'), all.filter)
    execFileSync(ffmpeg, ['-v', 'error', ...all.args], { cwd: dir })
  }
  // Black and white really takes the colour out, and a slide-in starts off screen.
  const red = { path: file('red.mp4'), in: 0, out: 2, start: 0, volume: 1, size: [320, 240] }
  execFileSync(ffmpeg, ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=red:s=320x240:d=2', 'red.mp4'], { cwd: dir })
  shoot([{ ...red, fx: { effect: 'mono' } }])
  const [r, g, b] = pixel(1)
  assert.ok(Math.abs(r - g) < 8 && Math.abs(g - b) < 8, `${r},${g},${b}`)
  shoot([{ ...red, fx: { enter: 'left' } }])
  assert.deepEqual([0, 1.5].map(colour), ['black', 'red'])

  assert.equal(motion({ enter: 'fade' }, 0, 4).alpha, 0)
  assert.equal(motion({ zoom: 'push' }, 4, 4).scale, 1.25)
  assert.equal(fadeGain({ fadeIn: 1 }, 0.5, 4), 0.5)
}
// .srt files: tags and line breaks go, and the lines become a caption layer that can be removed again.
{
  const lines = parseSrt('1\r\n00:00:01,500 --> 00:00:03,000\r\n<i>नमस्ते</i>\r\ndoston\r\n\r\n2\r\n00:01:00,000 --> 00:01:02,250\r\nBye\r\n\r\njunk')
  assert.deepEqual(lines, [{ text: 'नमस्ते doston', start: 1.5, end: 3 }, { text: 'Bye', start: 60, end: 62.25 }])
  const p = placeSub(empty, { id: 's', name: 'a.srt', path: 'a.srt', at: 0 }, lines)
  assert.deepEqual(captions(p).map((c) => [c.text, c.start]), [['नमस्ते doston', 1.5], ['Bye', 60]])
  const gone = removeAssets(p, new Set(['s']))
  assert.equal(captions(gone).length + gone.subs.length + Object.keys(gone.words).length, 0)
}
// A Library item goes on the selection, or the clip under the playhead; a transition also touches the clip before.
{
  const c = (id, track, start) => ({ id, assetId: 'x', track, start, in: 0, out: 2, link: id, volume: 1 })
  const p = { ...empty, clips: [c('one', 'v1', 0), c('two', 'v1', 2), c('s', 'a1', 0)] }
  const fx = (q, id) => q.clips.find((x) => x.id === id).fx
  const cut2 = applyStock(p, new Set(['two']), 0, 'transition', 'black')
  assert.deepEqual([fx(cut2, 'two').enter, fx(cut2, 'one').exit], ['fade', 'fade'])
  assert.equal(fx(applyStock(p, new Set(), 1, 'effect', 'mono'), 'one').effect, 'mono')
  assert.equal(fx(applyStock(p, new Set(), 1, 'sound', 'echo'), 's').sound, 'echo')
  assert.equal(applyStock(p, new Set(), 9, 'effect', 'mono'), null)
  assert.equal(applyStock(p, new Set(['one']), 0, 'effect', 'nope'), null)
}
// Colour grade, chroma key, mask and blend all render; a neutral grade is nothing at all.
{
  assert.equal(lutOf({ saturation: 1, contrast: 1, exposure: 0 }), null)
  assert.ok(colourFn({ exposure: 1 })(0.5, 0.5, 0.5)[0] > 0.9)
  assert.deepEqual(active({ scale: 2, color: { exposure: 1, c2: 0.1 }, off: ['transform', 'basic'] }), { color: { c2: 0.1 }, off: ['transform', 'basic'] })
  execFileSync(ffmpeg, ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=0x00ff00:s=320x240:d=2', 'green.mp4'], { cwd: dir })
  execFileSync(ffmpeg, ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=black:s=160x120,format=gray', '-frames:v', '1', 'black.png'], { cwd: dir })
  const red = { path: file('red.mp4'), in: 0, out: 2, start: 0, volume: 1, size: [320, 240] }
  shoot([{ ...red, fx: {}, grade: { lut: cubeText(lutOf({ saturation: 0 })) } }])
  const [r, g, b] = pixel(1)
  assert.ok(Math.abs(r - g) < 8 && Math.abs(g - b) < 8, `saturation: ${r},${g},${b}`)
  shoot([red, { ...red, path: file('green.mp4'), fx: {}, key: keyRow({ color: 'green', strength: 1 }) }])
  assert.equal(colour(1), 'red')
  shoot([{ ...red, fx: {}, mask: 'data:image/png;base64,' + fs.readFileSync(file('black.png'), 'base64') }])
  assert.equal(colour(1), 'black')
  execFileSync(ffmpeg, ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=0x0000ff:s=160x120,format=rgba', '-frames:v', '1', 'line.png'], { cwd: dir })
  shoot([{ ...red, fx: {}, mask: 'data:image/png;base64,' + fs.readFileSync(file('black.png'), 'base64'), stroke: 'data:image/png;base64,' + fs.readFileSync(file('line.png'), 'base64') }])
  assert.equal(colour(1), 'blue')
  for (const blend of ['screen', 'multiply', 'overlay', 'darken', 'lighten']) {
    shoot([red, { ...red, path: file('green.mp4'), fx: { blend, stretch: 0.5, flipX: true, fit: 'none', crop: { l: 0.1, t: 0, r: 0, b: 0 } } }])
  }
  shoot([red, { ...red, path: file('green.mp4'), fx: { blend: 'screen' } }])
  const [sr, sg] = pixel(1)
  assert.ok(sr > 200 && sg > 200, `screen of red and green is yellow: ${sr},${sg}`)
}
// Mask geometry: an unfinished pen hides nothing, sharp points make straight lines, and the handles map both ways.
{
  assert.equal(masked({ mask: { shape: 'pen', points: [[0, 0]], closed: false } }), false)
  assert.equal(masked({ mask: { shape: 'pen', points: [[0, 0], [1, 0], [1, 1]], closed: true } }), true)
  assert.deepEqual(curves([[0, 0], [1, 0]], false), [[0, 0, 1, 0, 1, 0]])
  assert.equal(curves([[0, 0], [1, 0], [1, 1]], true).length, 3)
  const placed = { cx: 500, cy: 300, w: 400, h: 200, sx: -2, sy: 1.5, angle: 0.7 }
  const [u, v] = toPicture(placed, ...toFrame(placed, 0.2, 0.9))
  assert.ok(Math.abs(u - 0.2) < 1e-9 && Math.abs(v - 0.9) < 1e-9)
  const { peaks } = require('../electron/stock.cjs')
  assert.deepEqual(peaks([0, 0.2, 0.9, 0.1], 2), [0.2, 0.9])
  assert.equal(peaks([1], 4).length, 4)
}
// Two providers take turns, and a stock video downloads at no more than 1080p.
{
  const { mix, fitting } = require('../electron/media.cjs')
  assert.deepEqual(mix([[1, 2, 3], ['a']]), [1, 'a', 2, 3])
  assert.deepEqual(mix([]), [])
  const sizes = [3840, 640, 1920].map((width) => ({ width, height: (width * 9) / 16 }))
  assert.equal(fitting(sizes).width, 1920)
  assert.equal(fitting(sizes.slice(0, 1)).width, 3840)
}
// A drop on a layer wins over what is there; a drop anywhere else takes a free layer.
{
  const video = { id: 'n', kind: 'video', duration: 2 }
  const p = { ...empty, clips: [{ id: 'a', assetId: 'x', track: 'v1', start: 0, in: 0, out: 9, link: 'a', volume: 1 }] }
  const on = dropAt(p, [video], 3, 'v1')
  assert.deepEqual(spans(on.clips, 'v1'), [[0, 3], [3, 5], [5, 9]])
  for (const track of [undefined, 'a1']) {
    const free = dropAt(p, [video], 3, track)
    assert.deepEqual(spans(free.clips, 'v1'), [[0, 9]])
    assert.equal(free.clips.find((c) => c.assetId === 'n').start, 3)
  }
}
// Processed copies: every video effect, the chroma key and a cut-out edge with a dashed line all render.
{
  const { buildProcess } = require('../electron/process.cjs')
  const work = (name, job) => {
    const { passes, ext } = buildProcess({ image: false, fps: 30, width: 320, height: 240, options: {}, ...job }, file(name))
    for (const args of passes) execFileSync(ffmpeg, ['-v', 'error', '-y', ...args], { cwd: dir })
    return `${file(name)}.${ext}`
  }
  const red = file('red.mp4')
  work('video', { input: red, options: { stabilize: { level: 'rec', crop: true }, deflicker: { mode: 'fluorescent', strength: 5 }, blur: { amount: 50, blend: 30, direction: 'both' }, interpolate: { fps: 60 } } })
  work('timelapse', { input: red, options: { deflicker: { mode: 'timelapse', strength: 3 }, blur: { amount: 100, blend: 0, direction: 'forward' } } })
  const seen = (at, x, y) => [...execFileSync(ffmpeg, ['-v', 'error', '-c:v', 'libvpx-vp9', '-ss', '0.5', '-i', at, '-frames:v', '1', '-vf', `format=rgba,crop=2:2:${x}:${y}`, '-f', 'rawvideo', '-pix_fmt', 'rgba', '-'])].slice(0, 4)
  const keyed = work('keyed', { input: file('green.mp4'), options: { chroma: { color: '#00ff00', strength: 0.5, soften: 0, spill: 0.5 } } })
  assert.ok(seen(keyed, 100, 100)[3] < 20, 'green is keyed out')
  const kept = work('flipped', { input: file('green.mp4'), options: { chroma: { color: '#00ff00', strength: 0.5, soften: 0, spill: 0 }, edge: { feather: 2, shrink: -3, invert: true } } })
  assert.ok(seen(kept, 100, 100)[3] > 230, 'inverted, the green stays')
  // A matte with a see-through border: the line appears just outside the cut.
  execFileSync(ffmpeg, ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=white:s=320x240:d=2,format=rgba,colorchannelmixer=aa=1,crop=160:120:80:60,pad=320:240:80:60:color=black@0', '-c:v', 'libvpx-vp9', '-pix_fmt', 'yuva420p', '-auto-alt-ref', '0', 'matte.webm'], { cwd: dir })
  const lined = work('lined', { input: file('matte.webm'), source: { path: red, start: 0, length: 2 }, options: { stroke: { style: 'solid', color: '#0000ff', width: 8, place: 0 } } })
  const [r, , b, a] = seen(lined, 75, 120)
  assert.ok(a > 200 && b > 180 && r < 80, `line: ${seen(lined, 75, 120)}`)
  assert.ok(seen(lined, 20, 20)[3] < 20 && seen(lined, 160, 120)[0] > 180, 'the source picture inside, nothing far outside')
  work('dashed', { input: file('matte.webm'), source: { path: red, start: 0, length: 2 }, options: { stroke: { style: 'dashed', color: '#ffffff', width: 4, place: 4 }, edge: { feather: 1, shrink: 2 } } })
}
// An adjustment layer changes what is under it, only while it lasts.
{
  const video = [{ path: file('red.mp4'), in: 0, out: 2, start: 0, volume: 1, speed: 1 }, { adjust: true, start: 1, end: 2, fx: { effect: 'mono' }, size: [320, 240] }]
  const made = buildExport({ width: 320, height: 240, duration: 2, video, audio: [] }, file('adjust.mp4'), file('filter.txt'))
  fs.writeFileSync(file('filter.txt'), made.filter)
  execFileSync(ffmpeg, ['-v', 'error', '-y', ...made.args], { cwd: dir })
  const rgb = (at) => [...execFileSync(ffmpeg, ['-v', 'error', '-ss', String(at), '-i', file('adjust.mp4'), '-frames:v', '1', '-vf', 'crop=2:2:100:100', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'])]
  assert.ok(rgb(0.5)[0] > 180 && rgb(0.5)[2] < 80, `before: ${rgb(0.5).slice(0, 3)}`)
  assert.ok(Math.abs(rgb(1.5)[0] - rgb(1.5)[2]) < 12, `grey: ${rgb(1.5).slice(0, 3)}`)
}
// Menu actions: paste, freeze frame and reverse keep the timeline sound.
{
  const { copy, paste, freeze, reverseWith, restoreForward } = await import('../src/actions.ts')
  const tracks = [{ id: 'v1', kind: 'video' }]
  const clip = { id: 'a', link: 'l', assetId: 'x', track: 'v1', start: 0, in: 2, out: 6, volume: 1 }
  const project = { tracks, clips: [clip], assets: [{ id: 'x' }] }
  const pasted = paste(project, copy(project, new Set(['a'])), 2, true).project.clips.sort((x, y) => x.start - y.start)
  assert.deepEqual(pasted.map((c) => [c.start, c.in, c.out]), [[0, 2, 4], [2, 2, 6], [6, 4, 6]])
  const held = freeze(project, 'a', 1, { id: 'still' }).project.clips.sort((x, y) => x.start - y.start)
  assert.deepEqual(held.map((c) => [c.assetId, c.start]), [['x', 0], ['still', 1], ['x', 3]])
  const back = reverseWith(project, new Set(['a']), { id: 'r' })
  assert.deepEqual([back.clips[0].assetId, back.clips[0].in, back.clips[0].out], ['r', 0, 4])
  const trimmed = { ...back, clips: [{ ...back.clips[0], in: 1 }] }
  assert.deepEqual([restoreForward(trimmed, new Set(['a'])).clips[0].in, restoreForward(trimmed, new Set(['a'])).clips[0].out], [2, 5])
}

// The agent gets a shell only when it is the one editing.
{
  const { createRequire } = await import('node:module')
  const load = createRequire(import.meta.url)
  const { command } = load('../electron/agent.cjs')
  const safe = command({ agent: 'claude', config: 'c', prompt: 'p' })
  assert.equal(safe[safe.indexOf('--tools') + 1], '')
  const open = command({ agent: 'claude', config: 'c', prompt: 'p', studio: { skills: 's' } })
  assert.ok(open[open.indexOf('--tools') + 1].includes('Bash'))
  assert.ok(command({ agent: 'codex', prompt: 'p' }).join(' ').includes('--disable shell_tool'))
  const eleven = load('../electron/eleven.cjs')
  await assert.rejects(eleven.voiceover('', '.', { text: 'hi' }), /API key/)
  await assert.rejects(eleven.voiceover('k', '.', { text: 'hi', voiceId: '../x' }), /Bad voice/)
}

// Number dragging stays on its grid and inside its limits; no MCP command can close or replace the app.
{
  const { scrubbed } = await import('../src/scrub.ts')
  assert.equal(scrubbed(1, 30, 0.01, '', ''), 1.1)
  assert.equal(scrubbed(23, -600, 1, '0', '100'), 0)
}

// Face zoom and every blend mode are accepted by ffmpeg in a real export.
{
  const blends = ['color-dodge', 'color-burn', 'hard-light', 'soft-light', 'difference', 'exclusion']
  const under = { path: file('red.mp4'), in: 0, out: 1, start: 0, volume: 1, speed: 1 }
  const video = [under, ...blends.map((blend) => ({ ...under, size: [320, 240], fx: { blend, face: { mag: 2, x: 0.3, y: 0.3, easeIn: 0.2, easeOut: 0.2 } } }))]
  const made = buildExport({ width: 320, height: 240, duration: 1, video, audio: [] }, file('face.mp4'), file('face.txt'))
  fs.writeFileSync(file('face.txt'), made.filter)
  execFileSync(ffmpeg, ['-v', 'error', '-y', ...made.args], { cwd: dir })
}
// The Audio tab: every control makes a filter ffmpeg accepts.
{
  const { audioChain, VOICES } = require('../electron/audiofx.cjs')
  const all = { 'enhance.on': true, 'eq.on': true, eq0: 6, eq4: -6, 'hp.on': true, 'lp.on': true, 'gate.on': true, 'deess.on': true, 'comp.on': true, 'comp.makeup': 6, 'reverb.on': true, volume: -3, pan: 40, 'loud.on': true, 'limit.on': true, 'limit.input': 3 }
  const hear = (filters) => execFileSync(ffmpeg, ['-v', 'error', '-f', 'lavfi', '-i', 'sine=d=1', '-af', filters, '-f', 'null', '-'])
  hear(audioChain([all, {}, {}]))
  for (const voice of Object.keys(VOICES)) hear(audioChain([{ 'voice.on': true, voice }]))
  assert.equal(audioChain([{}, { mute: true }]), 'volume=0')
  assert.equal(audioChain([{ 'hp.on': false }, undefined]), '')
}
// A recording lands where asked without covering anything.
{
  const asset = { id: 'n', kind: 'audio', duration: 5 }
  const p = { ...empty, clips: [{ id: 'a', assetId: 'x', track: 'a2', start: 0, in: 0, out: 9, link: 'a', volume: 1 }] }
  const made = placeAt(p, asset, 2)
  const clip = made.clips.find((c) => c.assetId === 'n')
  assert.equal(clip.start, 2)
  assert.notEqual(clip.track, 'a2')
}
// The transcript breaks into lines and writes back as .srt.
{
  const said = [{ text: 'Hello.', start: 0, end: 0.5 }, { text: 'Again', start: 0.6, end: 1.25 }]
  assert.equal(lines(said).length, 2)
  assert.deepEqual(parseSrt(toSrt(lines(said))), said)
  assert.match(captionFile(lines(said), 'vtt'), /^WEBVTT\n\n1\n\d\d:\d\d:\d\d\.\d{3} --> /); assert.ok(!captionFile(lines(said), 'txt').includes('-->'))
}
// Downloaded sounds get safe file names.
{
  const { fileName } = require('../electron/stock.cjs')
  assert.equal(fileName('../../Deep: Whoosh?.wav', 'mp32', 'https://x.test/a'), 'Deep Whoosh.mp3')
  assert.equal(fileName('///', 'exe', 'https://x.test/a.exe'), 'sound.mp3')
}

// A file that already has words comes in without captions, and a marked part starts where it was marked.
{
  const a = { id: 'w', kind: 'video', hasAudio: true, duration: 4, trimIn: 2 }
  const made = insert({ ...empty, words: { w: [{ text: 'hi', start: 2.5, end: 3 }] } }, a)
  assert.ok(made.clips.every((c) => c.in === 2 && c.out === 6 && c.noCaptions))
  assert.equal(captions({ ...empty, active: 'x', assets: [a], words: { w: [{ text: 'hi', start: 2.5, end: 3 }] }, clips: made.clips }).length, 0)
}

// Every style the library and the AI offer is described, once.
assert.equal(new Set(POSTER_LOOKS.map((l) => l.id)).size, POSTER_LOOKS.length)
{
  // A caption running off an upright frame is pulled back inside; one already inside is left alone.
  const { inside } = await import('../src/captionDraw.ts')
  const a = inside(-0.1, 0.5, 1.1, 0.7)
  assert.ok(Math.abs(a.k - 0.75) < 1e-9 && Math.abs(a.x - 0.5) < 1e-9 && a.y === a.cy)
  const b = inside(0.6, 0.4, 1, 0.5)
  assert.ok(b.k === 1 && Math.abs(b.x - 0.75) < 1e-9)
}
assert.ok(POSTER_LOOKS.length === 253 && POSTER_LOOKS.every((l) => l.name && l.category && l.mood && l.sample))

// Fixed parts give way when a caption is short; the rest takes what is left over.
assert.deepEqual(share([{ n: 2 }, {}, { n: 1 }], 5), [2, 2, 1])
assert.deepEqual(share([{ n: 2 }, {}, { n: 1 }], 2), [0, 2, 0])
assert.deepEqual(share([{}, { n: 3 }], 2), [2, 0])
assert.deepEqual(share([{ n: 1 }, { above: true }], 1), [1, 0])

// Chosen captions can take a look of their own; giving one to all clears those.
{
  const p = { ...empty, words: { x: [{ text: 'a', start: 0, end: 1 }, { text: 'b', start: 1, end: 2 }] } }
  const one = setCaptionLook(p, 'p-brush', new Set(['x:1']))
  assert.deepEqual([one.captionLook, one.words.x[0].style, one.words.x[1].style], [undefined, undefined, { look: 'p-brush' }])
  const all = setCaptionLook(one, 'p-her', new Set())
  assert.deepEqual([all.captionLook, all.words.x[1].style], ['p-her', {}])
}

// A faded picture really is dark at its ends in the exported file.
{
  shoot([{ path: file('red.png'), image: true, in: 3600, out: 3602, start: 0, volume: 1, size: [320, 240], fx: { fadeIn: 1, fadeOut: 0.5 } }])
  const red = (at) => pixel(at)[0]
  assert.ok(red(0.05) < 40 && red(0.5) > 90 && red(0.5) < 170 && red(1.2) > 220 && red(1.95) < 60, [0.05, 0.5, 1.2, 1.95].map(red).join())
}

// Keyframes, depth, speed ramps and nests.
{
  const { valueAt, fxAt, setFx, toggleKey, corners } = await import('../src/anim.ts')
  const { rampWith, restoreForward, ramped, unramped, nestOf, nestWith, unnest } = await import('../src/actions.ts')
  const { rampArgs } = require('../electron/export.cjs')
  assert.equal(valueAt([{ t: 0, v: 0 }, { t: 2, v: 10 }], 1), 5)
  assert.equal(valueAt([{ t: 0, v: 0, e: 'hold' }, { t: 2, v: 10 }], 1.9), 0)
  assert.ok(valueAt([{ t: 0, v: 0, e: 'in' }, { t: 2, v: 10 }], 1) < 4)
  const c = { id: 'c', link: 'l', assetId: 'a', track: 'v1', start: 1, in: 0, out: 4, volume: 1 }
  const keyed = setFx(toggleKey(c, 'x', 1), { x: 0.9 }, 3)
  assert.equal(keyed.fx.x, undefined)
  assert.equal(keyed.fx.keys.x.length, 2)
  assert.ok(Math.abs(fxAt(keyed, 2).x - 0.7) < 1e-3)
  assert.equal(setFx(keyed, { x: undefined }, 2).fx.keys, undefined)
  assert.equal(toggleKey(toggleKey(c, 'opacity', 1), 'opacity', 1).fx.opacity, 1)
  const flat = corners({ left: -10, right: 10, top: -10, bottom: 10 }, 100, 100, { x: 0.5, y: 0.5, z: 0, sx: 1, sy: 1, rz: 0, rx: 0, ry: 0 })
  assert.deepEqual(flat.map(Math.round), [40, 40, 60, 40, 40, 60, 60, 60])
  const near = corners({ left: -10, right: 10, top: -10, bottom: 10 }, 100, 100, { x: 0.5, y: 0.5, z: 1, sx: 1, sy: 1, rz: 0, rx: 0, ry: 0 })
  assert.deepEqual(near.map(Math.round), [30, 30, 70, 30, 30, 70, 70, 70])

  const segments = [[2, 2], [2, 0.5]]
  assert.equal(ramped(segments, 4), 5)
  assert.equal(unramped(segments, ramped(segments, 3)), 3)
  const asset = (id) => ({ id, path: id, name: id, kind: 'video', hasAudio: true, duration: 4, width: 320, height: 240 })
  const two = { assets: [asset('a')], tracks: [{ id: 'v1', kind: 'video', name: 'V1' }, { id: 'a1', kind: 'audio', name: 'A1' }],
    clips: [c, { ...c, id: 's', track: 'a1' }, { ...c, id: 'n', link: 'm', start: 5 }] }
  const fast = rampWith(two, new Set(['c', 's']), asset('r'), segments, true)
  assert.equal(fast.clips.find((x) => x.id === 'c').out, 5)
  assert.equal(fast.clips.find((x) => x.id === 'n').start, 6)
  assert.equal(restoreForward(fast, new Set(['c', 's'])).clips.find((x) => x.id === 'c').out, 4)

  const part = nestOf(two, new Set(['c', 'n']))
  assert.equal(part.length, 8)
  assert.equal(part.clips.length, 3)
  const nested = nestWith(two, part, { ...asset('z'), duration: 8, nest: { tracks: part.tracks, clips: part.clips } })
  assert.equal(nested.project.clips.length, 2)
  const opened = unnest(nested.project, [...nested.ids][0])
  assert.deepEqual(opened.project.clips.map((x) => [x.assetId, x.start, x.in, x.out]).sort(), two.clips.map((x) => [x.assetId, x.start, x.in, x.out]).sort())

  // A small white picture that moves from left to right, tilts and fades, over a see-through nest and a normal export.
  execFileSync(ffmpeg, ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=white:s=320x240', '-frames:v', '1', 'dot.png'], { cwd: dir })
  const dot = { assetId: 'd', id: 'd', link: 'd', track: 'v1', start: 0, in: 0, out: 2, volume: 1,
    fx: { ry: 30, scale: 0.25, keys: { x: [{ t: 0, v: 0.25 }, { t: 2, v: 0.75 }], opacity: [{ t: 0, v: 1 }, { t: 2, v: 0.2 }] } } }
  const talk = { ...dot, id: 't', track: 'a1', assetId: 't', fx: { keys: { volume: [{ t: 0, v: 0 }, { t: 2, v: 1 }] } } }
  const p = { ratio: '320x240', words: {}, captionsOff: true, assets: [{ ...asset('d'), path: file('dot.png'), image: true, hasAudio: false }, { ...asset('t'), path: file('talk.mp4') }],
    tracks: [{ id: 'v1', kind: 'video', name: 'V1' }, { id: 'a1', kind: 'audio', name: 'A1' }], clips: [dot, talk] }
  const plan = renderPlan(p)
  assert.ok(plan.video[0].quad.length >= 2 && plan.audio[0].volumes.length >= 2)
  const grey = (from, at, x) => execFileSync(ffmpeg, ['-v', 'error', ...(from.endsWith('.webm') ? ['-c:v', 'libvpx-vp9'] : []), '-ss', String(at), '-i', from, '-frames:v', '1', '-vf', `format=rgba,crop=8:8:${x}:116,scale=1:1`, '-f', 'rawvideo', '-pix_fmt', 'rgba', '-'])
  for (const [name, alpha] of [['anim.mp4', false], ['anim.webm', true]]) {
    const made = buildExport({ ...plan, alpha }, file(name), file('filter.txt'))
    for (const [n, body] of Object.entries(made.files)) fs.writeFileSync(file(n), body)
    fs.writeFileSync(file('filter.txt'), made.filter)
    execFileSync(ffmpeg, ['-v', 'error', ...made.args], { cwd: dir })
    assert.ok(grey(file(name), 0.05, 76)[0] > 200, `${name} starts on the left`)
    assert.ok(grey(file(name), 0.05, 236)[0] < 40, `${name} nothing on the right yet`)
    const late = grey(file(name), 1.9, 228)
    assert.ok(alpha ? late[3] > 30 && late[3] < 100 : late[0] > 30 && late[0] < 100, `${name} ends on the right, faded: ${[...late]}`)
    if (alpha) assert.equal(grey(file(name), 0.05, 4)[3], 0, 'the nest is see-through round the picture')
  }

  execFileSync(ffmpeg, ['-v', 'error', '-y', ...rampArgs(file('talk.mp4'), '0', [[1, 2], [1, 0.5]], 30, true), 'ramp.mp4'], { cwd: dir })
  const long = /Duration: 00:00:0?([\d.]+)/.exec(spawnSync(ffmpeg, ['-hide_banner', '-i', file('ramp.mp4')]).stderr.toString())[1]
  assert.ok(Math.abs(+long - 2.5) < 0.15, `ramp is ${long}s`)
}
// The AI tool is picked from what is installed, unless the user's own pick still is.
{
  const has = (...rows) => rows.map(([id, installed, signedIn]) => ({ id, installed, signedIn }))
  const found = has(['codex', false, false], ['claude', true, false], ['antigravity', true, true])
  assert.equal(choose(found, 'codex'), 'antigravity')
  assert.equal(choose(found, 'claude', true), 'claude')
  assert.equal(choose(found, 'claude'), 'antigravity')
  assert.equal(choose(has(['codex', false, false], ['claude', true, false]), 'codex'), 'claude')
  assert.equal(choose(has(['codex', false, false]), 'codex'), 'codex')
}
// Following a patch, and turning an eye towards the camera.
{
  const { follow, turnEye } = require('../electron/track.cjs')
  // A textured square that moves 3 pixels right and 2 down every frame.
  const [w, h] = [160, 120]
  const frames = Array.from({ length: 12 }, (_, f) => {
    const g = Buffer.alloc(w * h, 40)
    for (let y = 0; y < 24; y++) for (let x = 0; x < 24; x++) g[(30 + 2 * f + y) * w + 30 + 3 * f + x] = 60 + (((x >> 2) * 37 + (y >> 2) * 91 + (x >> 2) * (y >> 2) * 13) % 190)
    return g
  })
  const got = follow(frames, w, h, [57, 52, 24, 24], 5, {})
  got.forEach(([x, y], f) => assert.ok(Math.abs(x - (42 + 3 * f)) <= 1.5 && Math.abs(y - (42 + 2 * f)) <= 1.5, `frame ${f}: ${x},${y}`))
  // A white eye with a dark iris to the right of its middle.
  const eye = Buffer.alloc(100 * 60 * 3, 230)
  const paint = (cx) => { for (let y = 0; y < 60; y++) for (let x = 0; x < 100; x++) if (Math.hypot(x - cx, y - 30) < 8) eye.fill(20, (y * 100 + x) * 3, (y * 100 + x) * 3 + 3) }
  paint(58)
  const [dx] = turnEye(eye, 100, 60, 50, 30, 30, 16, 1)
  assert.ok(dx < -5, `moved ${dx}`)
  let [sum, n] = [0, 0]
  for (let x = 20; x < 80; x++) if (eye[(30 * 100 + x) * 3] < 100) { sum += x; n++ }
  assert.ok(Math.abs(sum / n - 50) < 3, `iris at ${sum / n}`)
}

// The whole jobs, on real files.
{
  const { object, eyes } = require('../electron/track.cjs')
  execFileSync(ffmpeg, ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=gray:s=320x240:r=30:d=2', '-f', 'lavfi', '-i', 'testsrc=s=48x48:r=30:d=2', '-f', 'lavfi', '-i', 'sine=d=2',
    '-filter_complex', '[0][1]overlay=x=40+80*t:y=100[v]', '-map', '[v]', '-map', '2:a', '-pix_fmt', 'yuv420p', 'move.mp4'], { cwd: dir })
  const path_ = await object({ ffmpeg, file: file('move.mp4'), start: 0, length: 2, width: 320, height: 240, box: [40 / 320, 100 / 240, 48 / 320, 48 / 240], at: 0 })
  const last = path_.at(-1)
  assert.ok(Math.abs(last[1] * 320 - (64 + 80 * last[0])) < 6, `followed to ${last[1] * 320}`)
  await eyes({ ffmpeg, file: file('move.mp4'), start: 0, length: 1, width: 320, height: 240, fps: 30, eyes: [[0.3, 0.3], [0.6, 0.3]], at: 0, strength: 1, out: file('eyed.mp4') })
  assert.match(spawnSync(ffmpeg, ['-hide_banner', '-i', file('eyed.mp4')]).stderr.toString(), /Audio: aac/)
}
fs.rmSync(dir, { recursive: true, force: true })

// What Claude Code prints, as the chat reads it.
{
  const { default: agent } = await import('../electron/agent.cjs')
  const line = (o) => agent.readLine(JSON.stringify(o))
  assert.deepEqual(line({ type: 'assistant', message: { content: [{ type: 'text', text: 'hi' }, { type: 'tool_use', name: 'mcp__recut__cut' }] } }),
    [{ type: 'text', text: 'hi' }, { type: 'tool', name: 'cut' }])
  assert.deepEqual(line({ type: 'assistant', error: 'authentication_failed', message: { content: [{ type: 'text', text: 'x' }] } }), [])
  assert.match(line({ type: 'result', is_error: true, result: 'Failed to authenticate: run `claude auth login`' })[0].message, /not signed in/)
  const codex = (o) => agent.readLine(JSON.stringify(o), 'codex')
  assert.deepEqual(codex({ type: 'item.started', item: { type: 'mcp_tool_call', tool: 'cut' } }), [{ type: 'tool', name: 'cut' }])
  assert.deepEqual(codex({ type: 'thread.started', thread_id: 't' }), [{ type: 'session', session: 't' }])
  const run = agent.command({ agent: 'codex', model: 'gpt-x', effort: 'high', fast: true, url: 'http://127.0.0.1:1/mcp' })
  for (const part of ['--ignore-user-config', 'shell_tool', 'sandbox_mode="read-only"', 'service_tier="priority"', 'gpt-x']) assert.ok(run.includes(part), part)
  assert.deepEqual(agent.codexModels('no such file').map((m) => m.id), [''])
  assert.deepEqual(line({ type: 'result', is_error: false, session_id: 's' }), [{ type: 'done', session: 's' }])
  assert.deepEqual(agent.readLine('not json'), [])
}

// Captions become text clips at the same times; the words stay in the transcript.
{
  const before = { ...project0, words: { x: [{ text: 'no', start: 1, end: 2 }, { text: 'yes', start: 5, end: 6 }, { text: 'more', start: 7, end: 8 }] } }
  const made = captionsToText(before, new Set(['x:1', 'x:2']))
  const added = made.project.clips.filter((c) => made.ids.has(c.id))
  assert.deepEqual(added.map((c) => [c.graphic.text, c.start, +(c.out - c.in).toFixed(3)]), [['yes', 5, 1], ['more', 7, 1]])
  assert.equal(new Set(added.map((c) => c.track)).size, 1)
  assert.equal(made.project.words.x.length, 3)
  assert.deepEqual(captions(made.project), [])
  assert.equal(captionsToText(made.project, new Set(['x:1'])).project, made.project)
}

// Antigravity: its events, and our entry in its config is added and taken out without touching others.
{
  const { default: agent } = await import('../electron/agent.cjs')
  const agy = (o) => agent.readLine(JSON.stringify(o), 'antigravity')
  assert.deepEqual(agy({ event: 'step_update', step_update: { step_type: 'tool', state: 'ACTIVE', tool_name: 'call_mcp_tool', tool_info: { parameters: { ToolName: 'cut' } } } }), [{ type: 'tool', name: 'cut' }])
  assert.deepEqual(agy({ event: 'result', result: { status: 'SUCCESS', conversation_id: 'c' } }), [{ type: 'done', session: 'c' }])
  assert.deepEqual(agent.agyModels('Fetching...\nm-1\tModel One\n'), [{ id: 'm-1', name: 'Model One', efforts: [], fast: false }])
  const file = path.join(os.tmpdir(), `agy-${process.pid}.json`)
  fs.writeFileSync(file, JSON.stringify({ mcpServers: { mine: { url: 'x' } }, other: 1 }))
  agent.agyServer({ serverUrl: 'y' }, file)
  assert.deepEqual(Object.keys(JSON.parse(fs.readFileSync(file)).mcpServers), ['mine', 'recut-chat'])
  agent.agyServer(null, file)
  assert.deepEqual(JSON.parse(fs.readFileSync(file)), { mcpServers: { mine: { url: 'x' } }, other: 1 })
  fs.writeFileSync(file, 'not json')
  assert.throws(() => agent.agyServer(null, file))
  assert.equal(fs.readFileSync(file, 'utf8'), 'not json')
  fs.rmSync(file)
}

// OpenChatCut features: new effect kinds, what has to be rendered, zoom shapes, caption pages and the styled export.
{
  const { applyStock, motion, STOCK } = await import('../src/fx.ts')
  const { clipJob } = await import('../src/process.ts')
  const { pagesAt, captionLookOf } = await import('../src/captionDraw.ts')
  const clip = (id, start, from, to) => ({ id, assetId: 'a', track: 'v1', start, in: from, out: to, link: id, volume: 1 })
  let p = { assets: [{ id: 'a', path: 'a.mp4', kind: 'video', duration: 10, width: 320, height: 240 }], tracks: [{ id: 'v1', kind: 'video' }], clips: [clip('x', 0, 0, 3), clip('y', 3, 3.4, 6)], fps: 30 }
  // A GL transition is an adjustment layer over the cut, holding whatever is under it.
  p = applyStock(p, new Set(['y']), 0, 'gltransition', 'glitch-cut')
  p = applyStock(p, new Set(['y']), 0, 'lut', 'look-mono')
  const job = clipJob(p, p.clips[1])
  assert.equal(job.range.from, 3)
  assert.equal(job.options.shader.id, 'look-mono')
  assert.equal(clipJob(p, p.clips[0]), null)
  const layer = p.clips.find((c) => c.graphic?.type === 'adjust')
  assert.deepEqual([layer.start, layer.fx.process.transition.type], [2.6, 'glitch-cut'])
  const { layerJob } = await import('../src/project.ts')
  const under = (project) => layerJob(project, layer).plan.video.map((c) => [c.path, c.in, c.start])
  const plain = { ...p, clips: p.clips.map((c) => (c.id === 'y' ? { ...c, fx: {} } : c)) }
  assert.deepEqual(under(plain), [['a.mp4', 2.6, 0], ['a.mp4', 3.4, 0.4]])
  // Another video under it, and the transition is still there, now over that one.
  const other = { ...plain, assets: [...plain.assets, { id: 'b', path: 'b.mp4', kind: 'video', duration: 10, width: 320, height: 240 }], clips: plain.clips.map((c) => (c.id === 'x' ? { ...c, assetId: 'b' } : c)) }
  assert.equal(under(other)[0][0], 'b.mp4')
  const { insertInside } = await import('../src/timeline.ts')
  const inside = insertInside([clip('x', 0, 0, 3), clip('n', 9, 0, 1)], [clip('n', 9, 0, 1)], 1, (c) => c.track)
  assert.deepEqual(inside.map((c) => [c.start, c.in, c.out]), [[0, 0, 1], [2, 1, 3], [1, 0, 1]])
  const stacked = applyStock(applyStock({ ...p, tracks: [...p.tracks, { id: 'a1', kind: 'audio' }], clips: [{ ...clip('s', 0, 0, 3), track: 'a1' }] }, new Set(['s']), 0, 'sound', 'echo'), new Set(['s']), 0, 'sound', 'hall')
  assert.equal(stacked.clips[0].fx.sound, 'echo,hall')
  assert.equal(applyStock(p, new Set(['y']), 0, 'shader', 'nope'), null)
  for (const z of Object.keys(STOCK.zoom).filter((k) => k.startsWith('occ-'))) for (const u of [0, 0.5, 2]) { const s = motion({ zoom: z }, u, 2).scale; assert.ok(s >= 0.99 && s < 1.75, z + ' ' + u + ' ' + s) }
  const words = ['one', 'two', 'three'].map((text, i) => ({ text, start: i, end: i + 0.9, row: 0 }))
  assert.deepEqual(pagesAt(words, captionLookOf('tiktok'), 1.95)[0], { row: 0, words: ['one', 'two', 'three'], active: 1 })
  const line = [{ text: 'one two', start: 0, end: 2, row: 0 }]
  assert.deepEqual(pagesAt(line, captionLookOf('tiktok'), 1.5)[0], { row: 0, words: ['one', 'two'], active: 1 })
  const { createRequire } = await import('node:module')
  const { buildExport } = createRequire(import.meta.url)('../electron/export.cjs')
  const made = buildExport({ width: 320, height: 240, duration: 2, video: [], audio: [], captions: [], captionFrames: [{ png: 'data:image/png;base64,AAAA', seconds: 2 }] }, 'o.mp4', 'f.txt')
  assert.ok(made.args.includes('concat'))
}

// Every colour control changes something, and only what it should.
{
  const moved = (c, at = [0.3, 0.5, 0.7]) => colourFn(c)(...at).some((v, i) => Math.abs(v - at[i]) > 0.001)
  for (const c of [{ exposure: 0.3 }, { brightness: 0.1 }, { contrast: 1.3 }, { temperature: 0.5 }, { tint: 0.5 }, { saturation: 1.4 }, { highlights: 0.5 }, { shadows: 0.5 }, { fade: 0.4 },
    { subSat: 1.5 }, { richness: 0.6 }, { bleach: 0.5 }, { split: 1 }, { liftY: 0.1 }, { gammaR: 0.1 }, { gainB: 0.2 }, { offsetG: 0.05 }, { 'mix.Hue.Blue': 80 }, { 'mix.Saturation.Aqua': -80 },
    { c2: 0.2 }, { 'curve.Red': '[[0,0.2],[1,1]]' }, { 'curve.Luminance': '[[0,0],[0.5,0.7],[1,1]]' }, { 'curve.Hue vs Sat': '[[0,0.9],[1,0.9]]' }, { space: 'Log' }]) assert.ok(moved(c), JSON.stringify(c))
  assert.ok(!moved({ adjBlend: 0, exposure: 1 }))
  assert.ok(!moved({ 'mix.Hue.Red': 100 }, [0.5, 0.5, 0.5]))
  const px = (v) => new Uint8ClampedArray([v, v, v, 255, v + 40, v + 40, v + 40, 255])
  const [gain, , , lift] = matchOf(px(50), px(100))
  assert.ok(Math.abs(gain - 1) < 0.01 && Math.abs(lift - 50 / 255) < 0.01)
}


// Caption formats and restyling texts.
{
  const { shownAs } = await import('../src/captionFormat.ts')
  const { restyle } = await import('../src/project.ts')
  const words = ['one', 'two', 'three', 'four', 'five'].map((text, i) => ({ text, start: i, end: i + 0.9, row: 0, asset: 'a', index: i }))
  const said = (f) => shownAs(words, { words: 2, chars: 9, ...f }).map((w) => w.text)
  assert.deepEqual(said({ mode: 'count' }), ['one two', 'three four', 'five'])
  assert.deepEqual(said({ mode: 'chars' }), ['one two', 'three', 'four five'])
  assert.equal(said({ mode: 'word' }).length, 5)
  assert.equal(said({ mode: 'stair' }).length, 5)
  assert.equal(said({ mode: 'stair' })[1].split('\n').length, 2)
  // A subtitle file gives whole lines; they are cut into words first.
  assert.deepEqual(shownAs([{ text: 'hello there my friend', start: 0, end: 4, row: 0, asset: 's', index: 0 }], { mode: 'count', words: 2, chars: 32 }).map((w) => [w.text, w.keys]), [['hello there', ['s:0']], ['my friend', ['s:0']]])
  const p = { clips: [{ id: 'a', graphic: { type: 'text', text: 'hi', x: 0.2, size: 0.1, bold: true, color: '#fff' } }, { id: 'b', graphic: { type: 'rect', color: '#000' } }] }
  const after = restyle(p, new Set(['a', 'b']), { type: 'text', text: 'BOOM', size: 0.3, color: '#ff0', italic: true })
  assert.deepEqual([after.clips[0].graphic.text, after.clips[0].graphic.size, after.clips[0].graphic.color, after.clips[0].graphic.italic], ['hi', 0.1, '#ff0', true])
  assert.equal(after.clips[1].graphic.color, '#000')
}

// The light theme turns greys over and leaves colours.
{
  const { flip } = await import('../src/theme.ts')
  const grey = (c) => Number(/\d+/.exec(flip(c))[0])
  assert.ok(grey('#0a0a0a') > 225 && grey('#e4e4e4') < 60 && grey('#141414') > grey('#2a2a2a'))
  assert.equal(flip('#f26b2c'), '#f26b2c')
  assert.equal(flip('rgba(255, 255, 255, 0.5)').endsWith('0.5)'), true)
}

// Fades: seen on pictures, split between the halves of a cut; a word on a cut stays whole.
{
  assert.equal(motion({ fadeIn: 2 }, 1, 6).alpha, 0.5)
  assert.equal(motion({ fadeOut: 2 }, 5, 6).alpha, 0.5)
  const [a, b] = cut([{ id: 'x', assetId: 'm', track: 'a1', start: 0, in: 0, out: 10, link: 'l', volume: 1, fx: { fadeIn: 1, fadeOut: 1 } }], 4, null)
  assert.deepEqual([a.fx.fadeIn, a.fx.fadeOut, b.fx.fadeIn, b.fx.fadeOut], [1, undefined, undefined, 1])
  const p = { ...empty, words: { m: [{ text: 'whole', start: 3.8, end: 4.4 }] } }
  p.clips = [{ ...a, track: p.tracks.find((t) => t.kind === 'audio').id }, { ...b, track: p.tracks.find((t) => t.kind === 'audio').id }]
  const said = captions(p)
  assert.deepEqual(said.map((w) => [w.start, w.end]), [[3.8, 4.4]])
}

// Dragging sound down past the last layer on screen makes layers, spares that are not shown do not count.
{
  const two = [0, 5].map((start, i) => ({ id: `s${i}`, assetId: 'm', track: 'a1', start, in: 0, out: 4, link: `s${i}`, volume: 1 }))
  let now = { tracks: empty.tracks, clips: two }
  for (const rows of [1, 2]) now = move(now.clips, now.tracks, new Set(['s1']), 0, { video: 0, audio: rows })
  const layer = now.clips[1].track
  assert.ok(!empty.tracks.some((t) => t.id === layer) && now.clips[0].track === 'a1')
}

// Captions stay when their video goes, and can be slid along the timeline.
{
  const a = { id: 'v', path: 'v', url: '', name: 'talk.mp4', kind: 'video', thumb: '', hasAudio: true, duration: 10, width: 1920, height: 1080 }
  let p = { ...empty, assets: [a] }
  p = { ...p, clips: insert(p, a).clips, words: { v: [{ text: 'hi', start: 1, end: 2 }, { text: 'there', start: 3, end: 4 }] } }
  const kept = keepCaptions(p, () => true)
  assert.deepEqual(captions({ ...kept, clips: [] }).map((c) => [c.text, c.start]), [['hi', 1], ['there', 3]])
  const moved = moveCaptions(p, new Set(['v:1']), 2, 1)
  assert.deepEqual(captions(moved.project).map((c) => [c.text, c.start, c.row]), [['hi', 1, 0], ['there', 5, 1]])
  assert.deepEqual(captions(moveCaptions(moved.project, moved.keys, -1, 0).project).map((c) => c.start), [1, 4])
}

// Deleting a caption layer takes its captions and brings the layers above down one.
{
  const base = empty
  const p = { ...base, subs: [{ id: 's', on: base.active, at: 0 }], words: { s: [0, 1, 2].map((row) => ({ text: `w${row}`, start: row, end: row + 1, row })) } }
  const next = removeCaptionRow(p, 1)
  assert.deepEqual(captions(next, true).map((w) => [w.text, w.row]), [['w0', 0], ['w2', 1]])
  assert.equal(captionRows(next), 2)
}
// Ollama: the model's tool calls are run here until it has nothing more to call.
{
  const { createServer } = await import('node:http')
  const { createRequire } = await import('node:module')
  const { askOllama } = createRequire(import.meta.url)('../electron/agent.cjs')
  let turns = 0
  const fake = createServer((req, res) => res.end(JSON.stringify({ message: turns++ ? { role: 'assistant', content: 'done' } : { role: 'assistant', content: '', tool_calls: [{ function: { name: 'get_project', arguments: {} } }] } })))
  await new Promise((r) => fake.listen(0, '127.0.0.1', r))
  const events = [], calls = []
  await askOllama({ prompt: 'hi', model: 'm', tools: [{ name: 'get_project', inputSchema: {} }], call: async (n) => (calls.push(n), {}), base: `http://127.0.0.1:${fake.address().port}` }, (e) => events.push(e.type)).done
  fake.close()
  assert.deepEqual([calls, events], [['get_project'], ['session', 'tool', 'text', 'done']])
}
// Export settings: the chosen size is applied last, and each codec gets its own encoder arguments.
{
  const { createRequire } = await import('node:module')
  const { buildExport, encoderArgs } = createRequire(import.meta.url)('../electron/export.cjs')
  const made = buildExport({ width: 1080, height: 1920, size: 720, duration: 1, video: [], audio: [] }, 'o.mp4', 'f.txt')
  assert.match(made.filter, /scale=720:1280:flags=lanczos,setsar=1\[sized\]/)
  assert.ok(made.args.includes('[sized]'))
  assert.deepEqual(encoderArgs({ codec: 'hevc', quality: 'small' }).video.slice(0, 2), ['-c:v', 'libx265'])
  assert.equal(encoderArgs({ quality: 'high' }, 'h264_nvenc').video[1], 'h264_nvenc')
  assert.equal(encoderArgs({ bitrate: 999 }).audio.at(-1), '192k')
}

// Learned styles: saved as a folder, listed, copied for the AI, removed; ids cannot leave the styles folder.
{
  const styles = createRequire(import.meta.url)('../electron/styles.cjs')
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'recut-styles-'))
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'recut-work-'))
  const frame = path.join(work, 'f.jpg')
  fs.writeFileSync(frame, 'x')
  const a = styles.save(root, { name: 'Bold Talk!', recipe: '# r', files: [frame] })
  assert.equal(a.id, 'bold-talk')
  assert.equal(styles.save(root, { name: 'Bold Talk!', recipe: '# r' }).id, 'bold-talk-2')
  assert.equal(styles.list(root).length, 2)
  // The built-in styles arrive once; a deleted one does not come back.
  const fresh = fs.mkdtempSync(path.join(os.tmpdir(), 'seed-'))
  const builtin = createRequire(import.meta.url)('path').resolve('library/styles')
  styles.seed(fresh, builtin)
  assert.equal(styles.list(fresh).length, 4)
  assert.ok(styles.list(fresh).every((s) => s.cover))
  styles.remove(fresh, 'violet-creator-explainer')
  styles.seed(fresh, builtin)
  assert.equal(styles.list(fresh).length, 3)
  assert.match(styles.list(root).find((s) => s.id === a.id).cover, /f\.jpg$/) // every style gets a picture
  assert.deepEqual(styles.open(root, 'bold-talk-2'), { name: 'Bold Talk!', recipe: '# r', files: [] })
  assert.ok(fs.existsSync(path.join(styles.copy(root, a.id, work), 'f.jpg')))
  assert.throws(() => styles.copy(root, '../x', work))
  assert.throws(() => styles.save(root, { name: '', recipe: '' }))
  styles.remove(root, '..')
  styles.remove(root, a.id)
  assert.equal(styles.list(root).length, 1)
  fs.rmSync(root, { recursive: true, force: true })
  fs.rmSync(work, { recursive: true, force: true })
}
{
  // A style keeps every frame of its reference and travels as one file.
  const styles = createRequire(import.meta.url)('../electron/styles.cjs')
  const ffmpeg = createRequire(import.meta.url)('ffmpeg-static')
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'st-'))
  const video = path.join(root, 'ref.mp4')
  execFileSync(ffmpeg, ['-v', 'error', '-f', 'lavfi', '-i', 'testsrc=d=3:s=320x240', video])
  const { id } = styles.save(path.join(root, 'a'), { name: 'Move me', recipe: '# r' })
  await styles.addReference(path.join(root, 'a'), id, video, ffmpeg)
  const out = path.join(root, 'move.recutstyle')
  await styles.pack(path.join(root, 'a'), id, out)
  const got = await styles.unpack(path.join(root, 'b'), out)
  assert.equal(got.name, 'Move me')
  assert.deepEqual(styles.open(path.join(root, 'b'), got.id).files.map((f) => path.basename(f)).sort(), ['cover.jpg', 'reference.mp4', 'sheet-001.jpg', 'sheet-002.jpg'])
  await assert.rejects(styles.unpack(path.join(root, 'b'), video))
  fs.rmSync(root, { recursive: true, force: true })
}
{
  // The other agents: what starts them in the studio, and what Cline says back.
  const agent = createRequire(import.meta.url)('../electron/agent.cjs')
  const line = (o) => agent.readLine(JSON.stringify(o), 'cline')
  assert.deepEqual(line({ type: 'run_result', finishReason: 'completed', text: 'ok' }), [{ type: 'text', text: 'ok' }, { type: 'done' }])
  assert.equal(line({ type: 'run_result', finishReason: 'aborted', text: '' })[0].type, 'error')
  assert.equal(agent.command({ agent: 'openrouter', model: 'a/b', prompt: 'x', solo: true }).includes('openrouter/a/b'), true)
  assert.equal(agent.command({ agent: 'kilo', prompt: 'x', solo: true })[0], 'run')
  assert.equal(agent.command({ agent: 'antigravity', prompt: 'x', studio: {}, solo: true }).join(' ').includes('command(*)'), true)
}
{
  const cloud = createRequire(import.meta.url)('../electron/cloud.cjs')
  const words = cloud.srtWords('1\n00:00:01,000 --> 00:00:02,000\nab cd\n\n2\n00:00:03,000 --> 00:00:03,500\nx')
  assert.deepEqual(words, [{ text: 'ab', start: 1, end: 1.5 }, { text: 'cd', start: 1.5, end: 2 }, { text: 'x', start: 3, end: 3.5 }])
  assert.deepEqual(cloud.deepgramWords({ results: { channels: [{ alternatives: [{ words: [{ word: 'hi', punctuated_word: 'Hi.', start: 0, end: 1 }] }] }] } }), [{ text: 'Hi.', start: 0, end: 1 }])
  await assert.rejects(cloud.make('voiceover', '', '.', { text: 'x' }), /No AI33 Pro key/)
  await assert.rejects(cloud.make('isolate_voice', 'k'.repeat(20), '.', { file: 'package.json' }), /Not a usable/)
}
// Captions said again on a new layer: the old layer is hidden, not lost.
{
  const p = { ...empty, words: { s: [{ text: 'a', start: 0, end: 1 }, { text: 'b', start: 1, end: 2 }] }, subs: [{ id: 's', name: 's', path: '', at: 0, on: empty.active }] }
  const made = captionLayer(p, { mode: 'word', words: 2, chars: 32 })
  assert.deepEqual(captions(made).map((c) => [c.text, c.row]), [['a', 1], ['b', 1]])
  assert.equal(captions(made, true).length, 4)
  assert.equal(spoken(made).length, 2)
  assert.deepEqual(removeCaptionRow(made, 0).hiddenRows, [])
}
// Links are checked before they reach a command line.
{
  const load = createRequire(import.meta.url)
  const get = load('../electron/fetch.cjs')
  const args = get.command({ url: 'https://example.com/v', from: '0:05', to: '12' }, 'd', 'f')
  assert.ok(args.includes('*0:05-12'))
  assert.deepEqual(args.slice(-2), ['--', 'https://example.com/v'])
  assert.throws(() => get.command({ url: '--exec=calc' }, 'd', 'f'))
  assert.throws(() => get.command({ url: 'https://a.b/c', from: '1; x' }, 'd', 'f'))
}
// Every library entry points at files that are there.
{
  const root = new URL('../library/', import.meta.url)
  for (const i of JSON.parse(fs.readFileSync(new URL('index.json', root), 'utf8')).items) for (const f of [i.path, i.poster]) if (f) assert.ok(fs.existsSync(new URL(f.split('#')[0], root)), f)
}
// One-click edits: silence ranges, ripple cuts, face framing and shorts.
{
  const { cutRanges, silentRanges, fillerRanges, reframe, shortTimeline } = await import('../src/smart.ts')
  const a = { id: 'v', path: 'v.mp4', url: '', name: 'v', kind: 'video', thumb: '', hasAudio: true, duration: 10, width: 1920, height: 1080 }
  const added = insert({ ...empty, assets: [a], ratio: '16:9' }, a)
  const p = { ...empty, assets: [a], ratio: '16:9', clips: added.clips, words: { v: [{ text: 'um', start: 1, end: 1.4 }, { text: 'hello', start: 1.5, end: 2 }] } }
  const quiet = silentRanges(p, new Map([['v', [[3, 6]]]]))
  assert.equal(quiet.length, 1)
  assert.ok(Math.abs(quiet[0][0] - 3.12) < 0.01 && Math.abs(quiet[0][1] - 5.88) < 0.01)
  const done = cutRanges(p, quiet)
  assert.ok(Math.abs(done.removed - 2.76) < 0.01)
  assert.ok(Math.abs(Math.max(...done.project.clips.map((c) => c.start + c.out - c.in)) - 7.24) < 0.01)
  assert.equal(done.project.clips.length, 4)
  assert.equal(fillerRanges(p).length, 1)
  const upright = reframe(p, '9:16', new Map([['v', [[0, 0.3], [0.5, 0.3], [5, 0.75], [5.5, 0.75], [6, 0.75]]]]))
  const xs = upright.clips.filter((c) => c.track === added.clips[0].track).map((c) => c.fx.x)
  assert.equal(upright.ratio, '9:16')
  assert.equal(xs.length, 2)
  assert.ok(xs[0] > 0.5 && xs[1] < 0.5, 'a face on the left moves the picture right')
  const short = shortTimeline(p, 'v', [[6, 8], [1, 2]], 'Hook', '')
  assert.equal(short.ratio, '9:16')
  assert.deepEqual(short.clips.filter((c) => c.in === 6).map((c) => c.start), [0, 0])
  assert.deepEqual(short.clips.filter((c) => c.in === 1).map((c) => c.start), [2, 2])
}
console.log('all checks passed')

// Library items let go on the timeline: an adjustment layer each, for picture and for sound.
{
  const { dropFx } = await import('../src/fx.ts')
  const { heard } = await import('../src/timeline.ts')
  const base = { tracks: [{ id: 'v', kind: 'video' }, { id: 'a', kind: 'audio' }], clips: [{ id: 'p', assetId: 'f', track: 'v', start: 0, in: 0, out: 8, link: 'l', volume: 1 }, { id: 's', assetId: 'f', track: 'a', start: 0, in: 0, out: 8, link: 'l', volume: 1 }] }
  const look = dropFx(base, 'effect', 'mono', 3, 'p')
  const layer = look.project.clips.find((c) => c.id === look.id)
  assert.ok(layer.graphic.type === 'adjust' && layer.start === 0 && layer.fx.effect === 'mono' && !look.project.clips[0].fx)
  assert.equal(dropFx(look.project, 'zoom', 'push', 1, look.id).project.clips.length, look.project.clips.length)
  const echo = dropFx(base, 'sound', 'echo', 2)
  const pieces = heard(echo.project).clips.filter((c) => c.assetId === 'f' && c.track === 'a')
  assert.deepEqual(pieces.map((c) => [c.start, c.in, c.out, c.fx.sound]), [[0, 0, 2, undefined], [2, 2, 7, 'echo'], [7, 7, 8, undefined]])
  assert.ok(heard(echo.project).clips.every((c) => !c.graphic))
  assert.equal(dropFx(base, 'audiofade', 'in', 2), null)
}

// A chosen word count is kept exactly, through full stops and short breaths.
{
  const { groups } = await import('../src/captionFormat.ts')
  const words = 'a b. c d e f g h i'.split(' ').map((text, i) => ({ text, start: i + (i > 7 ? 5 : 0), end: i + (i > 7 ? 5 : 0) + 0.3, row: 0 }))
  assert.deepEqual(groups(words, { mode: 'count', words: 4, chars: 32 }).map((g) => g.length), [4, 4, 1])
  assert.deepEqual(groups(words.slice(0, 3), { mode: 'word', words: 4, chars: 32 }).map((g) => g.length), [1, 1, 1])
}

// As many texts as blocks picked; a caption style travels with them; stairs keep every step on screen.
{
  const { captionsToText, staircase, renderPlan, empty } = await import('../src/project.ts')
  const words = 'a b c d e f g'.split(' ').map((text, i) => ({ text, start: i, end: i + 0.8 }))
  const base = { ...empty, captionLook: 'p-neon-lime', captionFormat: { mode: 'count', words: 4, chars: 32 }, assets: [{ id: 'x', path: 'x', kind: 'audio', name: 'x', duration: 9, hasAudio: true, width: 0, height: 0 }], tracks: [{ id: 'v1', kind: 'video' }, { id: 'a1', kind: 'audio' }], clips: [{ id: 's', assetId: 'x', track: 'a1', start: 0, in: 0, out: 9, link: 'l', volume: 1 }], words: { x: words } }
  const made = captionsToText(base, new Set(words.map((_, i) => `x:${i}`)))
  assert.equal(made.ids.size, 7)
  // One line of texts, none running into the next; each is drawn in its own layer, under what is above it.
  assert.equal(new Set(made.project.clips.filter((c) => made.ids.has(c.id)).map((c) => c.track)).size, 1)
  const plan = renderPlan(made.project)
  assert.ok(plan.video.length === 7 && plan.video.every((v) => v.said.length === 1) && !plan.captions.length)
  const overlapping = { ...base, words: { x: words.map((w) => ({ ...w, end: w.start + 1.3 })) } }
  const tight = captionsToText({ ...overlapping, captionFormat: undefined }, new Set(words.map((_, i) => `x:${i}`)))
  assert.equal(new Set(tight.project.clips.filter((c) => tight.ids.has(c.id)).map((c) => c.track)).size, 1)
  const box = (g) => ({ x: 0, y: 0, w: g.size * g.text.length, h: g.size })
  const up = staircase(made.project, made.ids, 6, box)
  const steps = up.project.clips.filter((c) => up.ids.has(c.id)).sort((a, b) => a.start - b.start)
  assert.equal(steps.length, 7)
  assert.equal(new Set(steps.slice(0, 6).map((c) => c.track)).size, 6)
  assert.ok(steps.slice(1, 6).every((c, i) => c.graphic.x > steps[i].graphic.x && c.graphic.y > steps[i].graphic.y))
  assert.ok(steps.slice(0, 6).every((c) => Math.abs(c.start + c.out - c.in - 5.8) < 0.01))
  assert.equal(staircase(made.project, new Set([[...made.ids][0]]), 6, box).ids.size, 0)
  const two = staircase(made.project, made.ids, 2, box)
  assert.equal(new Set(two.project.clips.filter((c) => two.ids.has(c.id)).map((c) => c.track)).size, 2)
  // Nothing covers anything, however big the text, and doing it again with more steps stays clean.
  const big = (g) => ({ x: 0, y: 0, w: g.size * 9, h: g.size * 5 })
  for (const made2 of [staircase(made.project, made.ids, 6, big), staircase(two.project, two.ids, 3, big)]) {
    const list = made2.project.clips.filter((c) => made2.ids.has(c.id))
    for (const a of list) for (const b of list) if (a !== b && a.start < b.start + b.out - b.in - 0.01 && b.start < a.start + a.out - a.in - 0.01)
      assert.ok(Math.abs(a.graphic.y - b.graphic.y) * 2 >= big(a.graphic).h + big(b.graphic).h)
  }
}


// Versions are compared as numbers, and only a link to our own site is offered.
{
  const { read } = createRequire(import.meta.url)('../electron/update.cjs')
  const feed = { version: '1.10.0', url: 'https://recut.pro/download', notes: '', minVersion: '1.0.0' }
  assert.equal(read(feed, '1.9.0').version, '1.10.0')
  assert.equal(read(feed, '1.9.0').required, false)
  assert.equal(read(feed, '0.9.0').required, true)
  assert.equal(read(feed, '1.10.0'), null)
  assert.equal(read({ ...feed, url: 'https://recut.pro.evil.test/x' }, '1.0.0').url, '')
  assert.equal(read({ version: 'next' }, '1.0.0'), null)
  assert.equal(read(null, '1.0.0'), null)
}

// Every main-process file at least parses (a name declared twice stops the app from starting).
for (const f of fs.readdirSync(new URL('../electron/', import.meta.url))) if (f.endsWith('.cjs')) execFileSync(process.execPath, ['--check', new URL('../electron/' + f, import.meta.url).pathname.replace(/^\/(\w:)/, '$1').replaceAll('%20', ' ')])
