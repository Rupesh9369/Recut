// @ts-nocheck: vendored from OpenChatCut (AGPL-3.0), see src/occ/LICENSE
/** Player and export both upload DOM media as sRGB bytes without browser conversion. */
export const GL_COLOR_PIPELINE = Object.freeze({
  texture: 'srgb',
  framebuffer: 'srgb',
  unpackConversion: 'none',
} as const);
