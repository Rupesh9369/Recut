// A graded picture in the preview: the video's frames drawn through the colour LUT on the GPU.
import { useEffect, useRef } from 'react'
import { SIZE, type Spatial } from './grade'

export type Pass = { lut: Float32Array | null; mask?: string }
export type Look = { base: Pass; locals: Pass[]; spatial: Spatial; key: [number, number, number] | null }
const MOST = 3 // local adjustments shown at once

const VERTEX = `#version 300 es
in vec2 p; out vec2 uv;
void main() { uv = vec2(p.x, -p.y) * .5 + .5; gl_Position = vec4(p, 0, 1); }`
const FRAGMENT = `#version 300 es
precision highp float; precision highp sampler3D;
in vec2 uv; out vec4 colour;
uniform sampler2D picture; uniform sampler3D lut[${MOST + 1}]; uniform sampler2D mask[${MOST}];
uniform bool on[${MOST + 1}]; uniform int locals;
uniform vec3 key; uniform bool keyed; uniform vec2 step_; uniform float seed;
uniform float clarity, sharpness, grain, halation, vignette;
vec3 through(sampler3D t, vec3 c) { return texture(t, c * ${((SIZE - 1) / SIZE).toFixed(6)} + ${(0.5 / SIZE).toFixed(6)}).rgb; }
vec3 around(float r) {
  vec3 s = vec3(0);
  for (int i = 0; i < 8; i++) { float a = float(i) * .785398; s += texture(picture, uv + vec2(cos(a), sin(a)) * step_ * r).rgb; }
  return s / 8.;
}
void main() {
  vec4 src = texture(picture, uv);
  vec3 c = src.rgb;
  float alpha = src.a;
  if (keyed) alpha *= clamp(dot(key, src.rgb) + 1., 0., 1.);
  if (clarity != 0.) c += (c - around(12.)) * clarity * .6;
  if (sharpness > 0.) c += (c - around(1.5)) * sharpness;
  c = clamp(c, 0., 1.);
  if (on[0]) c = through(lut[0], c);
  ${Array.from({ length: MOST }, (_, i) => `if (locals > ${i} && on[${i + 1}]) c = mix(c, through(lut[${i + 1}], c), texture(mask[${i}], uv).a);`).join('\n  ')}
  if (halation > 0.) { vec3 g = around(10.); c += vec3(1., .35, .2) * max(0., dot(g, vec3(.2126, .7152, .0722)) - .6) * halation * 1.5; }
  if (vignette > 0.) c *= 1. - vignette * smoothstep(.3, .85, distance(uv, vec2(.5)));
  if (grain > 0.) c += (fract(sin(dot(uv * 1000. + seed, vec2(12.9898, 78.233))) * 43758.5453) - .5) * grain * .35;
  colour = vec4(clamp(c, 0., 1.) * alpha, alpha);
}`

function make(canvas: HTMLCanvasElement) {
  const gl = canvas.getContext('webgl2', { premultipliedAlpha: true, preserveDrawingBuffer: true })!
  const program = gl.createProgram()!
  for (const [type, text] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
    const s = gl.createShader(type)!
    gl.shaderSource(s, text)
    gl.compileShader(s)
    gl.attachShader(program, s)
  }
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) ?? 'shader')
  gl.useProgram(program)
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
  const p = gl.getAttribLocation(program, 'p')
  gl.enableVertexAttribArray(p)
  gl.vertexAttribPointer(p, 2, gl.FLOAT, false, 0, 0)
  const at = (name: string) => gl.getUniformLocation(program, name)
  // Units: 0 the picture, 1..4 the LUTs, 5..7 the masks.
  const texture = (unit: number, target: number) => {
    gl.activeTexture(gl.TEXTURE0 + unit)
    const t = gl.createTexture()
    gl.bindTexture(target, t)
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(target, k, v)
    if (target === gl.TEXTURE_3D) gl.texParameteri(target, gl.TEXTURE_WRAP_R, gl.CLAMP_TO_EDGE)
    return t
  }
  texture(0, gl.TEXTURE_2D)
  const luts = Array.from({ length: MOST + 1 }, (_, i) => texture(i + 1, gl.TEXTURE_3D))
  const masks = Array.from({ length: MOST }, (_, i) => texture(i + 5, gl.TEXTURE_2D))
  gl.uniform1i(at('picture'), 0)
  luts.forEach((_, i) => gl.uniform1i(at(`lut[${i}]`), i + 1))
  masks.forEach((_, i) => gl.uniform1i(at(`mask[${i}]`), i + 5))

  const load = (look: Look, redraw: () => void) => {
    const passes = [look.base, ...look.locals.slice(0, MOST)]
    passes.forEach((pass, i) => {
      gl.uniform1i(at(`on[${i}]`), pass.lut ? 1 : 0)
      if (!pass.lut) return
      gl.activeTexture(gl.TEXTURE1 + i)
      gl.bindTexture(gl.TEXTURE_3D, luts[i])
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1)
      gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGB16F, SIZE, SIZE, SIZE, 0, gl.RGB, gl.FLOAT, pass.lut)
    })
    passes.slice(1).forEach((pass, i) => {
      const put = (source: TexImageSource | ImageData) => {
        gl.activeTexture(gl.TEXTURE5 + i)
        gl.bindTexture(gl.TEXTURE_2D, masks[i])
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source as TexImageSource)
      }
      put(new ImageData(new Uint8ClampedArray([255, 255, 255, 255]), 1, 1))
      if (pass.mask) {
        const img = new Image()
        img.onload = () => { put(img); redraw() }
        img.src = pass.mask
      }
    })
    gl.uniform1i(at('locals'), passes.length - 1)
    gl.uniform1i(at('keyed'), look.key ? 1 : 0)
    if (look.key) gl.uniform3fv(at('key'), look.key)
    for (const [name, value] of Object.entries(look.spatial)) gl.uniform1f(at(name), value)
  }
  const draw = (source: HTMLVideoElement | HTMLImageElement, seconds: number) => {
    const [w, h] = source instanceof HTMLVideoElement ? [source.videoWidth, source.videoHeight] : [source.naturalWidth, source.naturalHeight]
    if (!w || !h) return
    const k = Math.min(1, 1280 / Math.max(w, h))
    if (canvas.width !== Math.round(w * k)) Object.assign(canvas, { width: Math.round(w * k), height: Math.round(h * k) })
    gl.viewport(0, 0, canvas.width, canvas.height)
    gl.activeTexture(gl.TEXTURE0)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source)
    gl.uniform2f(at('step_'), 1 / canvas.width, 1 / canvas.height)
    gl.uniform1f(at('seed'), seconds % 10)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
  }
  return { load, draw }
}

export default function GradeCanvas({ source, look, style, ...hit }: { source(): HTMLVideoElement | HTMLImageElement | null | undefined; look: Look; style: React.CSSProperties } & Record<string, unknown>) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const gl = useRef<ReturnType<typeof make>>(null)
  const redraw = useRef(() => {})
  redraw.current = () => { const s = source(); if (s) gl.current?.draw(s, s instanceof HTMLVideoElement ? s.currentTime : 0) }
  useEffect(() => {
    gl.current ??= make(canvas.current!)
    gl.current.load(look, () => redraw.current())
    redraw.current()
  }, [look])
  // A new frame can arrive at any time (playing, seeking, a new file), so the picture follows the screen's refresh.
  useEffect(() => {
    let id = 0
    let last = ''
    const tick = () => {
      const s = source()
      const now = s instanceof HTMLVideoElement ? `${s.currentSrc}|${s.currentTime}|${s.readyState}` : `${s?.src}|${s?.complete}`
      if (now !== last) { last = now; redraw.current() }
      id = requestAnimationFrame(tick)
    }
    tick()
    return () => cancelAnimationFrame(id)
  }, [])
  return <canvas ref={canvas} style={style} {...hit} />
}
