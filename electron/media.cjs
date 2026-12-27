// Stock images, videos, GIFs and stickers. The keys stay here in the main process, read from .env.
const PER_PAGE = 18

async function get(url, headers) {
  const reply = await fetch(url, { headers: { 'User-Agent': 'video-editor', ...headers }, signal: AbortSignal.timeout(20000) })
  if (!reply.ok) throw new Error(reply.status === 429 ? 'too many searches, try again later' : `did not answer (${reply.status})`)
  return reply.json()
}
const query = (params) => new URLSearchParams(params)
const item = (provider, id, title, creator, thumb, url, type, more) =>
  ({ id: `${provider}-${id}`, title: String(title || 'Untitled').slice(0, 80), creator: creator || '', thumb, url, type, credit: `${creator ? `${creator} on ` : ''}${provider}`, ...more })

// The biggest file that still fits 1080p in either direction.
const fitting = (files) => {
  const sorted = [...files].sort((a, b) => a.width * a.height - b.width * b.height)
  return sorted.filter((f) => Math.max(f.width, f.height) <= 1920).at(-1) ?? sorted[0]
}

const PROVIDERS = {
  pexels: {
    key: 'PEXELS_API_KEY',
    async images(q, page, key) {
      const r = await get(`https://api.pexels.com/v1/search?${query({ query: q, per_page: PER_PAGE, page })}`, { Authorization: key })
      return r.photos.map((p) => item('Pexels', p.id, p.alt, p.photographer, p.src.medium, p.src.large2x, 'jpg'))
    },
    async videos(q, page, key) {
      const r = await get(`https://api.pexels.com/videos/search?${query({ query: q, per_page: PER_PAGE, page })}`, { Authorization: key })
      return r.videos.map((v) => {
        const files = v.video_files.filter((f) => f.file_type === 'video/mp4' && f.width)
        if (!files.length) return null
        const small = [...files].sort((a, b) => a.width - b.width)[0]
        return item('Pexels', v.id, v.url?.split('/').filter(Boolean).at(-1)?.replace(/-\d+$/, '').replace(/-/g, ' '), v.user?.name, v.image, fitting(files).link, 'mp4', { motion: small.link, seconds: v.duration })
      }).filter(Boolean)
    },
  },
  pixabay: {
    key: 'PIXABAY_API_KEY',
    async images(q, page, key) {
      const r = await get(`https://pixabay.com/api/?${query({ key, q, per_page: PER_PAGE, page, image_type: 'photo', safesearch: 'true' })}`)
      return r.hits.map((p) => item('Pixabay', p.id, p.tags, p.user, p.webformatURL, p.largeImageURL, 'jpg'))
    },
    async videos(q, page, key) {
      const r = await get(`https://pixabay.com/api/videos/?${query({ key, q, per_page: PER_PAGE, page, safesearch: 'true' })}`)
      return r.hits.map((v) => {
        const files = Object.values(v.videos).filter((f) => f.url)
        const tiny = v.videos.tiny
        return item('Pixabay', v.id, v.tags, v.user, tiny.thumbnail, fitting(files).url, 'mp4', { motion: tiny.url, seconds: v.duration })
      })
    },
  },
  giphy: {
    key: 'GIPHY_API_KEY',
    async gifs(q, page, key) { return giphy('gifs', q, page, key) },
    async stickers(q, page, key) { return giphy('stickers', q, page, key) },
  },
  klipy: {
    key: 'KLIPY_API_KEY',
    async gifs(q, page, key) { return klipy('gifs', q, page, key) },
    async stickers(q, page, key) { return klipy('stickers', q, page, key) },
    async memes(q, page, key) { return klipy('static-memes', q, page, key) },
  },
}

async function giphy(kind, q, page, key) {
  const r = await get(`https://api.giphy.com/v1/${kind}/search?${query({ api_key: key, q, limit: PER_PAGE, offset: (page - 1) * PER_PAGE, rating: 'pg' })}`)
  // A sticker keeps its see-through parts only as a GIF; a plain GIF downloads much smaller as MP4.
  return r.data.map((g) => item('GIPHY', g.id, g.title, g.username, g.images.fixed_width.url,
    kind === 'stickers' ? g.images.original.url : g.images.original.mp4, kind === 'stickers' ? 'gif' : 'mp4', kind === 'stickers' ? { sticker: true } : {}))
}

async function klipy(kind, q, page, key) {
  const r = await get(`https://api.klipy.com/api/v1/${encodeURIComponent(key)}/${kind}/search?${query({ q, page, per_page: PER_PAGE, content_filter: 'high' })}`)
  return (r.data?.data ?? []).map((g) => {
    const big = g.file?.hd ?? g.file?.md
    const small = g.file?.sm ?? g.file?.md ?? big
    if (!big) return null
    const [url, type] = kind === 'gifs' && big.mp4 ? [big.mp4.url, 'mp4'] : big.gif ? [big.gif.url, 'gif'] : [(big.png ?? big.jpg)?.url, big.png ? 'png' : 'jpg']
    const thumb = (small.gif ?? small.webp ?? small.png ?? small.jpg)?.url
    return url && thumb ? item('KLIPY', g.id ?? g.slug, g.title, '', thumb, url, type, kind === 'stickers' ? { sticker: true } : {}) : null
  }).filter(Boolean)
}

// Takes one from each list in turn, so both providers show at the top.
const mix = (lists) => Array.from({ length: Math.max(0, ...lists.map((l) => l.length)) }, (_, i) => lists.flatMap((l) => l.slice(i, i + 1))).flat()

async function searchMedia(kind, q, page = 1) {
  if (!['images', 'videos', 'gifs', 'stickers', 'memes'].includes(kind)) throw new Error('Unknown kind of media.')
  const usable = Object.entries(PROVIDERS).filter(([, p]) => p[kind] && process.env[p.key])
  if (!usable.length) throw new Error('Add the API keys to the .env file, then restart the app.')
  const replies = await Promise.allSettled(usable.map(([, p]) => p[kind](String(q).slice(0, 100), Math.max(1, Math.floor(page) || 1), process.env[p.key])))
  const lists = replies.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : []))
  if (!lists.length) throw new Error(`${usable.map(([name]) => name).join(' and ')}: ${replies[0].reason.message}`)
  return mix(lists).filter((m) => String(m.url).startsWith('https:'))
}

module.exports = { searchMedia, mix, fitting }
