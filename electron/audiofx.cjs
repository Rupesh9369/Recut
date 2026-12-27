// The Audio tab as an ffmpeg filter chain. The preview copy and the export both use it, so they sound the same.
// Settings are a flat map of the Inspector's controls, one for the clip, one for its layer and one for the timeline.
const num = (v, min, max, or) => (Number.isFinite(Number(v)) && v !== '' && v !== undefined ? Math.min(max, Math.max(min, Number(v))) : or)
const gain = (db) => +(10 ** (db / 20)).toFixed(6)
const BANDS = [60, 250, 1000, 4000, 12000]

const VOICES = {
  'Warm Vinyl': 'lowpass=f=7500,equalizer=f=200:t=q:w=1:g=4,acrusher=bits=12:mix=0.3',
  Gramophone: 'highpass=f=350,lowpass=f=3500,acrusher=bits=9:mix=0.5,vibrato=f=4:d=0.08',
  'Vintage Phone': 'highpass=f=500,lowpass=f=2800,volume=1.6',
  'Lo-Fi': 'aresample=11025,acrusher=bits=8:mix=0.6,lowpass=f=4500',
  Megaphone: 'highpass=f=600,lowpass=f=4000,acrusher=level_in=2:bits=8:mix=0.4,volume=1.4',
  'Stereo Echo': 'aecho=0.8:0.7:120|240:0.4|0.25,extrastereo=m=1.8',
  'Delay Echo': 'aecho=0.8:0.7:320:0.45',
  'Surround Echo': 'aecho=0.8:0.8:60|120|180:0.35|0.25|0.15,extrastereo=m=2',
  '3D Surround': 'apulsator=hz=0.15,extrastereo=m=2',
  'Bass Boost': 'bass=g=10:f=110,alimiter=limit=0.95',
  Underwater: 'lowpass=f=500,aecho=0.8:0.8:40:0.3',
  Vibrato: 'vibrato=f=6:d=0.5',
  'Electronic Voice': "afftfilt=real='hypot(re,im)*sin(0)':imag='hypot(re,im)*cos(0)':win_size=512:overlap=0.75",
}

function chain(set = {}) {
  const out = []
  const on = (key) => set[`${key}.on`] === true
  if (set.mute === true) return ['volume=0']
  if (on('enhance')) out.push('highpass=f=80', 'afftdn=nr=20:nf=-35:tn=1', 'equalizer=f=3000:t=q:w=1:g=3', 'acompressor=threshold=0.1:ratio=3:makeup=2')
  if (on('eq')) BANDS.forEach((f, i) => { const g = num(set[`eq${i}`], -12, 12, 0); if (g) out.push(`equalizer=f=${f}:t=o:w=1.5:g=${g}`) })
  if (on('hp')) out.push(`highpass=f=${num(set.hp, 20, 2000, 80)}`)
  if (on('lp')) out.push(`lowpass=f=${num(set.lp, 500, 20000, 12000)}`)
  if (on('gate')) out.push(`agate=threshold=${gain(num(set['gate.threshold'], -80, 0, -35))}:range=${gain(-num(set['gate.reduction'], 0, 80, 24))}:ratio=${num(set['gate.ratio'], 1, 20, 4)}:attack=${num(set['gate.attack'], 0.1, 500, 5)}:release=${num(set['gate.release'], 1, 2000, 200)}:knee=${num(set['gate.knee'], 1, 8, 2.8)}`)
  if (on('deess')) out.push(`deesser=i=${num(set.deess, 0, 1, 0.4)}`)
  if (on('voice') && Object.hasOwn(VOICES, set.voice)) out.push(VOICES[set.voice])
  if (on('comp')) out.push(`acompressor=threshold=${gain(num(set['comp.threshold'], -60, 0, -24))}:ratio=${num(set['comp.ratio'], 1, 20, 4)}:makeup=${Math.max(1, gain(num(set['comp.makeup'], 0, 24, 0)))}:attack=${num(set['comp.attack'], 0.1, 500, 20)}:release=${num(set['comp.release'], 1, 2000, 250)}`)
  if (on('reverb')) { const m = num(set.reverb, 0, 1, 0.35); if (m) out.push(`aecho=0.8:0.85:43|71|113:${m.toFixed(2)}|${(m * 0.7).toFixed(2)}|${(m * 0.5).toFixed(2)}`) }
  const db = num(set.volume, -60, 12, 0)
  if (db) out.push(`volume=${db}dB`)
  const pan = num(set.pan, -100, 100, 0) / 100
  if (pan) out.push('aformat=channel_layouts=stereo', `pan=stereo|c0=${(1 - Math.max(0, pan)).toFixed(3)}*c0|c1=${(1 + Math.min(0, pan)).toFixed(3)}*c1`)
  if (on('loud')) out.push(`loudnorm=I=${num(set.loud, -40, -10, -23)}:TP=-1.5:LRA=11`, 'aresample=48000')
  if (on('limit')) {
    const input = num(set['limit.input'], -24, 24, 0)
    if (input) out.push(`volume=${input}dB`)
    out.push(`alimiter=limit=${Math.max(0.0625, gain(num(set['limit.ceiling'], -24, 0, -1)))}:release=${num(set['limit.release'], 1, 1000, 50)}:level=false`)
  }
  return out
}

// stack: the settings of the clip, its layer and the timeline, in that order.
const audioChain = (stack) => (Array.isArray(stack) ? stack.flatMap((s) => chain(s ?? {})) : []).join(',')

module.exports = { audioChain, VOICES }
