// Ready-made text styles and motion graphics for the Library. They are ordinary text and shape layers.
import type { Fx, Graphic } from './timeline'

type G = Partial<Graphic> & Pick<Graphic, 'type'>
const style = (text: string, color: string, more: Partial<Graphic> = {}): G => ({ type: 'text', text, color, size: 0.12, w: 0.5, h: 0.15, bold: true, font: 'Impact', ...more })
const edge = (color: string, width = 0.07) => ({ color, width })

export const TEXT_STYLES: [string, string, G][] = [
  ['Title', 'Clean', style('Title', '#ffffff', { font: 'Segoe UI', stroke: null, shadow: '#000000' })],
  ['Subtitle', 'Clean', style('Subtitle', '#ffffff', { font: 'Segoe UI', size: 0.06, y: 0.82, bold: false, stroke: null, shadow: '#000000' })],
  ['Editorial', 'Clean', style('The Story', '#f4efe6', { font: 'Georgia', italic: true, stroke: null, bold: false })],
  ['Minimal caps', 'Clean', style('CHAPTER ONE', '#ffffff', { font: 'Segoe UI', size: 0.06, tracking: 0.3, stroke: null })],
  ['Typewriter', 'Clean', style('typing...', '#e8e8e8', { font: 'Courier New', size: 0.08, stroke: null })],
  ['Boom', 'Bold', style('BOOM', '#ffd400', { stroke: edge('#a02800', 0.09), shadow: '#000000' })],
  ['Outline', 'Bold', style('WOW', '#ffffff', { size: 0.18, stroke: edge('#000000', 0.08) })],
  ['Hollow', 'Bold', style('HOLLOW', '#111111', { stroke: edge('#ffffff', 0.05) })],
  ['Manga', 'Bold', style('MANGA', '#ff9d00', { italic: true, stroke: edge('#ffffff', 0.1), shadow: '#7a3b00' })],
  ['Peach', 'Bold', style('PEACHY', '#ffffff', { stroke: edge('#f0603c', 0.1), shadow: '#8a2d17' })],
  ['Fresh', 'Bold', style('FRESH', '#e9fbff', { stroke: edge('#1673d1', 0.09), shadow: '#093a6e' })],
  ['Classic gold', 'Bold', style('CLASSIC', '#e8c35a', { font: 'Georgia', stroke: edge('#3a2500', 0.04) })],
  ['Matrix', 'Glow', style('MATRIX', '#38ff6a', { font: 'Lucida Console', stroke: edge('#02300f', 0.05), shadow: '#38ff6a' })],
  ['Neon pink', 'Glow', style('NEON', '#ffd9f4', { stroke: edge('#ff2bb5', 0.05), shadow: '#ff2bb5' })],
  ['Ice', 'Glow', style('WINTER', '#eaf7ff', { font: 'Verdana', stroke: edge('#5aa9e6', 0.04), shadow: '#8fd0ff' })],
  ['Ember', 'Glow', style('EMBER', '#ffb347', { stroke: edge('#5c1500', 0.06), shadow: '#ff5a00' })],
  ['Lower third', 'Callouts', style('Name here', '#ffffff', { font: 'Segoe UI', size: 0.05, x: 0.22, y: 0.84, background: '#000000', stroke: null })],
  ['Highlight', 'Callouts', style('Important', '#111111', { font: 'Segoe UI', size: 0.07, background: '#ffd400', stroke: null })],
  ['Breaking', 'Callouts', style('BREAKING', '#ffffff', { size: 0.07, background: '#d11f2d', stroke: null })],
  ['Sticky note', 'Callouts', style('Remember!', '#2b2b2b', { font: 'Comic Sans MS', size: 0.07, background: '#fff3a3', stroke: null, rotation: -4 })],
  ['Tag', 'Callouts', style('NEW', '#ffffff', { font: 'Arial', size: 0.05, x: 0.85, y: 0.12, background: '#f26b2c', stroke: null })],
  ['Speech', 'Callouts', style('Hello!', '#111111', { font: 'Comic Sans MS', size: 0.07, background: '#ffffff', stroke: null })],
]

type Motion = { name: string; seconds: number; layers: (G & { fx?: Fx })[] }
// Widths and heights are fractions of the frame; layers are listed back to front.
export const MOTION: Motion[] = [
  { name: 'Lower third', seconds: 4, layers: [
    { type: 'rect', color: '#f26b2c', x: 0.085, y: 0.81, w: 0.012, h: 0.13, fx: { enter: 'left', exit: 'fade' } },
    { type: 'text', text: 'Your Name', color: '#ffffff', font: 'Segoe UI', size: 0.055, x: 0.25, y: 0.785, w: 0.3, h: 0.08, align: 'left', box: true, stroke: null, shadow: '#000000', fx: { enter: 'left', exit: 'fade' } },
    { type: 'text', text: 'Title or channel', color: '#d0d0d0', font: 'Segoe UI', bold: false, size: 0.035, x: 0.25, y: 0.85, w: 0.3, h: 0.06, align: 'left', box: true, stroke: null, shadow: '#000000', fx: { enter: 'left', exit: 'fade' } },
  ] },
  { name: 'Title card', seconds: 4, layers: [
    { type: 'text', text: 'BIG TITLE', color: '#ffffff', font: 'Impact', size: 0.15, x: 0.5, y: 0.45, w: 0.7, h: 0.2, stroke: null, shadow: '#000000', fx: { enter: 'pop', exit: 'fade' } },
    { type: 'rect', color: '#f26b2c', x: 0.5, y: 0.58, w: 0.28, h: 0.014, fx: { enter: 'up', exit: 'fade' } },
  ] },
  { name: 'Subscribe', seconds: 4, layers: [
    { type: 'text', text: 'SUBSCRIBE', color: '#ffffff', font: 'Segoe UI', size: 0.06, x: 0.5, y: 0.82, w: 0.3, h: 0.1, background: '#d11f2d', stroke: null, fx: { enter: 'pop', exit: 'down' } },
  ] },
  { name: 'Big number', seconds: 4, layers: [
    { type: 'ellipse', color: '#f26b2c', x: 0.5, y: 0.45, w: 0.24, h: 0.42, fx: { enter: 'zoom', exit: 'fade' } },
    { type: 'text', text: '01', color: '#ffffff', font: 'Impact', size: 0.2, x: 0.5, y: 0.45, w: 0.2, h: 0.24, stroke: null, fx: { enter: 'pop', exit: 'fade' } },
    { type: 'text', text: 'First point', color: '#ffffff', font: 'Segoe UI', size: 0.055, x: 0.5, y: 0.76, w: 0.4, h: 0.08, stroke: null, shadow: '#000000', fx: { enter: 'up', exit: 'fade' } },
  ] },
]
