import { newId } from './timeline'
import type { Asset } from './project'

export type Probed = Omit<Asset, 'id' | 'duration' | 'width' | 'height'>

// Chromium reads the real (rotation-aware) size and duration.
export const metadata = (p: Probed) =>
  new Promise<Asset>((resolve, reject) => {
    if (p.image) {
      const img = new Image()
      img.onload = () => resolve({ ...p, id: newId(), duration: 5, width: img.naturalWidth, height: img.naturalHeight })
      img.onerror = () => reject(new Error(p.name))
      img.src = p.url
      return
    }
    const el = document.createElement(p.kind)
    el.preload = 'metadata'
    el.onloadedmetadata = () => {
      const v = el as HTMLVideoElement
      if (!Number.isFinite(el.duration) || (p.kind === 'video' && !v.videoWidth)) return reject(new Error(p.name))
      resolve({ ...p, id: newId(), duration: el.duration, width: v.videoWidth || 0, height: v.videoHeight || 0 })
    }
    el.onerror = () => reject(new Error(p.name))
    el.src = p.url
  })
