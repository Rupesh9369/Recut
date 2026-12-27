// Reads a Premiere Pro project (gzipped XML): sequences, layers and where each file's clips sit.
// Effects, transitions and titles are not carried over; what has no file is counted as skipped.
const zlib = require('node:zlib')

const TICKS = 254016000000 // Premiere's time units in a second
const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }
const plain = (s) => s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (all, e) =>
  e[0] === '#' ? String.fromCodePoint(e[1] === 'x' ? parseInt(e.slice(2), 16) : +e.slice(1)) : (ENTITIES[e] ?? all))

// Enough XML for machine-written files: elements, attributes and text.
function parse(xml) {
  const root = { tag: '', a: {}, kids: [], text: '' }
  const open = [root]
  for (const [, closing, tag, attrs, empty, text] of xml.matchAll(/<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<(\/?)([^\s/>!?]+)([^>]*?)(\/?)>|([^<]+)/g)) {
    if (text !== undefined) open.at(-1).text += text
    else if (closing) open.pop()
    else if (tag) {
      const node = { tag, a: {}, kids: [], text: '' }
      for (const [, k, v] of attrs.matchAll(/([\w.:]+)="([^"]*)"/g)) node.a[k] = v
      open.at(-1).kids.push(node)
      if (!empty) open.push(node)
    }
  }
  return root.kids[0]
}

const child = (node, path) => path.split('/').reduce((n, tag) => n?.kids.find((k) => k.tag === tag), node)
const value = (node, path) => { const found = child(node, path); return found && plain(found.text.trim()) }

function readPremiere(file) {
  const doc = parse(zlib.gunzipSync(file, { maxOutputLength: 5e8 }).toString('utf8'))
  if (doc?.tag !== 'PremiereData') throw new Error('This is not a Premiere Pro project.')
  const ids = new Map()
  for (const node of doc.kids) for (const id of [node.a.ObjectID, node.a.ObjectUID]) if (id) ids.set(id, node)
  const ref = (node) => node && ids.get(node.a.ObjectRef ?? node.a.ObjectURef)
  let skipped = 0

  // A layer's clips, as layers: a nested sequence is opened up, so one layer can turn into several.
  const layersOf = (track, kind, seen) => {
    const layers = [[]]
    for (const entry of child(track, 'ClipTrack/ClipItems/TrackItems')?.kids ?? []) {
      const item = child(ref(entry), 'ClipTrackItem')
      const clip = child(ref(child(ref(child(item, 'SubClip')), 'Clip')), 'Clip')
      const source = ref(child(clip, 'Source'))
      const start = Number(value(item, 'TrackItem/Start') ?? 0) / TICKS
      const end = Number(value(item, 'TrackItem/End') ?? 0) / TICKS
      const from = Number(value(clip, 'InPoint') ?? 0) / TICKS
      const speed = Math.abs(Number(value(clip, 'PlaybackSpeed') ?? 1)) || 1
      const nested = ref(child(source, 'SequenceSource/Sequence'))
      const media = ref(child(source, 'MediaSource/Media'))
      const path = media && (value(media, 'ActualMediaFilePath') || value(media, 'FilePath'))
      if (!(end > start)) continue
      if (nested && !seen.has(nested)) {
        const until = from + (end - start) * speed // the stretch of the nested sequence that is shown
        const inner = sequence(nested, new Set([...seen, nested]))[kind]
        inner.forEach((list, i) => {
          for (const c of list) {
            const a = Math.max(c.start, from)
            const b = Math.min(c.end, until)
            if (b > a) (layers[i] ??= []).push({ path: c.path, start: start + (a - from) / speed, end: start + (b - from) / speed, in: c.in + (a - c.start) * c.speed, speed: c.speed * speed })
          }
        })
      } else if (path && /[\\/]/.test(path)) layers[0].push({ path, start, end, in: from, speed })
      else skipped++ // titles, colour mattes and other things Premiere draws itself
    }
    return layers
  }

  const made = new Map()
  const sequence = (s, seen) => {
    if (made.has(s)) return made.get(s)
    const out = { name: value(s, 'Name') || 'Sequence', width: 1920, height: 1080, fps: 30, video: [], audio: [] }
    made.set(s, out)
    for (const g of child(s, 'TrackGroups')?.kids ?? []) {
      const group = ref(child(g, 'Second'))
      const kind = group?.tag === 'VideoTrackGroup' ? 'video' : group?.tag === 'AudioTrackGroup' ? 'audio' : null
      if (!kind) continue
      // Layers in the order Premiere numbers them: V1 first. Empty ones are dropped.
      out[kind] = (child(group, 'TrackGroup/Tracks')?.kids ?? []).flatMap((t) => layersOf(ref(t), kind, seen)).filter((list) => list.length)
      if (kind !== 'video') continue
      const frame = Number(value(group, 'TrackGroup/FrameRate'))
      if (frame) out.fps = Math.round((TICKS / frame) * 1000) / 1000
      const [, , w, h] = (value(group, 'FrameRect') ?? '').split(',').map(Number)
      if (w && h) Object.assign(out, { width: w, height: h })
    }
    return out
  }

  const sequences = doc.kids.filter((n) => n.tag === 'Sequence').map((n) => sequence(n, new Set([n])))
    .filter((s) => s.video.length || s.audio.length)
  return { sequences, skipped }
}

module.exports = { readPremiere }
