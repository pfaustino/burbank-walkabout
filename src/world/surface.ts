/** Walk surface. The sidewalk sits a curb above the asphalt; yards stay on the ground. */

import type { CityLayout } from './layout.ts'

export const ASPHALT_Y = 0.03
/** About six inches above the road. */
export const CURB_HEIGHT = 0.15
export const SIDEWALK_Y = ASPHALT_Y + CURB_HEIGHT
/** Each side of the old sidewalk ribbon (road width + 5.2). */
export const SHOULDER = 2.6

const CELL = 32

type Seg = { x0: number; z0: number; x1: number; z1: number; half: number }

let grid: Map<string, Seg[]> | null = null

export function bindSurface(layout: CityLayout): void {
  const next = new Map<string, Seg[]>()
  for (const road of layout.file.roads) {
    if (road.w < 2 || road.kind === 'pedestrian') continue
    const half = road.w / 2
    const reach = half + SHOULDER
    for (let i = 0; i < road.pts.length - 2; i += 2) {
      const x0 = road.pts[i] ?? 0
      const z0 = road.pts[i + 1] ?? 0
      const x1 = road.pts[i + 2] ?? 0
      const z1 = road.pts[i + 3] ?? 0
      if (Math.hypot(x1 - x0, z1 - z0) < 0.4) continue
      const seg = { x0, z0, x1, z1, half }
      const minX = Math.floor((Math.min(x0, x1) - reach) / CELL)
      const maxX = Math.floor((Math.max(x0, x1) + reach) / CELL)
      const minZ = Math.floor((Math.min(z0, z1) - reach) / CELL)
      const maxZ = Math.floor((Math.max(z0, z1) + reach) / CELL)
      for (let gx = minX; gx <= maxX; gx++) {
        for (let gz = minZ; gz <= maxZ; gz++) {
          const key = `${gx},${gz}`
          const list = next.get(key) ?? []
          list.push(seg)
          next.set(key, list)
        }
      }
    }
  }
  grid = next
}

/** Height under a person: the road, the sidewalk, or the dirt. */
export function surfaceY(x: number, z: number): number {
  const list = grid?.get(`${Math.floor(x / CELL)},${Math.floor(z / CELL)}`)
  if (!list) return 0
  let walk = false
  for (const seg of list) {
    const dist = distToSegment(x, z, seg.x0, seg.z0, seg.x1, seg.z1)
    if (dist < seg.half - 0.12) return ASPHALT_Y
    if (dist < seg.half + SHOULDER) walk = true
  }
  return walk ? SIDEWALK_Y : 0
}

function distToSegment(x: number, z: number, ax: number, az: number, bx: number, bz: number): number {
  const dx = bx - ax
  const dz = bz - az
  const len2 = dx * dx + dz * dz
  if (len2 < 1e-6) return Math.hypot(x - ax, z - az)
  const t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / len2))
  return Math.hypot(x - (ax + dx * t), z - (az + dz * t))
}
