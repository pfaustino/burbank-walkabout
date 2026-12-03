/** Zebra crosswalks and stop bars at the signals already on the corners. */

import * as THREE from 'three'
import type { CityLayout } from './layout.ts'
import { ASPHALT_Y } from './surface.ts'
import { sealTiles, tileGroup } from './tiles.ts'

export type PaintMark = {
  x: number
  z: number
  /** Unit along the road, away from the intersection. */
  ux: number
  uz: number
  /** Metres across the road. */
  across: number
  /** Metres along the road. */
  along: number
}

type SignalSpot = {
  x: number
  z: number
  heads: { x: number; z: number }[]
}

const STRIPE = 0.45
const GAP = 0.42
const STRIPES = 4

/** White bars a driver meets just before the intersection. */
export function planStreetPaint(layout: CityLayout, signals: readonly SignalSpot[]): PaintMark[] {
  const roads = roadGrid(layout)
  const marks: PaintMark[] = []
  for (const signal of signals) {
    const used: { x: number; z: number }[] = []
    for (const head of signal.heads) {
      const dx = head.x - signal.x
      const dz = head.z - signal.z
      const len = Math.hypot(dx, dz)
      if (len < 2) continue
      const ux = dx / len
      const uz = dz / len
      if (used.some((dir) => dir.x * ux + dir.z * uz > 0.82)) continue
      const own = nearestRoad(roads, head.x, head.z)
      if (!own || own.half < 3) continue
      const other = crossingHalf(roads, signal.x, signal.z, ux, uz)
      const setback = Math.max(other, 4.2) + 1.7
      const across = Math.max(4.5, own.half * 2 - 0.7)
      const span = STRIPES * STRIPE + (STRIPES - 1) * GAP
      const start = setback - span / 2
      for (let i = 0; i < STRIPES; i++) {
        const dist = start + STRIPE * 0.5 + i * (STRIPE + GAP)
        marks.push({
          x: signal.x + ux * dist,
          z: signal.z + uz * dist,
          ux,
          uz,
          across,
          along: STRIPE,
        })
      }
      const bar = setback + span / 2 + 1.05
      marks.push({
        x: signal.x + ux * bar,
        z: signal.z + uz * bar,
        ux,
        uz,
        across: Math.max(4, across - 0.4),
        along: 0.36,
      })
      used.push({ x: ux, z: uz })
    }
  }
  return marks
}

export function buildStreetPaint(layout: CityLayout, signals: readonly SignalSpot[]): THREE.Group {
  const group = new THREE.Group()
  group.name = 'street-paint'
  const material = new THREE.MeshStandardMaterial({
    color: 0xf4f1ea,
    roughness: 0.72,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
  })
  const tiles = new Map<string, THREE.Group>()
  const positions = new Map<THREE.Group, number[]>()
  for (const mark of planStreetPaint(layout, signals)) {
    const tile = tileGroup(group, tiles, mark.x, mark.z)
    const list = positions.get(tile) ?? []
    pushRect(list, mark)
    positions.set(tile, list)
  }
  const y = ASPHALT_Y + 0.025
  for (const [tile, list] of positions) {
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(list, 3))
    geometry.translate(0, y, 0)
    geometry.computeVertexNormals()
    const mesh = new THREE.Mesh(geometry, material)
    mesh.receiveShadow = true
    tile.add(mesh)
  }
  sealTiles(tiles)
  return group
}

function pushRect(positions: number[], mark: PaintMark): void {
  const hx = mark.ux * mark.along * 0.5
  const hz = mark.uz * mark.along * 0.5
  const px = -mark.uz * mark.across * 0.5
  const pz = mark.ux * mark.across * 0.5
  const ax = mark.x - hx - px
  const az = mark.z - hz - pz
  const bx = mark.x - hx + px
  const bz = mark.z - hz + pz
  const cx = mark.x + hx + px
  const cz = mark.z + hz + pz
  const dx = mark.x + hx - px
  const dz = mark.z + hz - pz
  positions.push(ax, 0, az, bx, 0, bz, cx, 0, cz, ax, 0, az, cx, 0, cz, dx, 0, dz)
}

type RoadSeg = { x0: number; z0: number; x1: number; z1: number; half: number; tx: number; tz: number }

function roadGrid(layout: CityLayout): Map<string, RoadSeg[]> {
  const grid = new Map<string, RoadSeg[]>()
  for (const road of layout.file.roads) {
    if (road.w < 6 || road.kind === 'pedestrian' || road.kind === 'service') continue
    const half = road.w / 2
    for (let i = 0; i < road.pts.length - 2; i += 2) {
      const x0 = road.pts[i] ?? 0
      const z0 = road.pts[i + 1] ?? 0
      const x1 = road.pts[i + 2] ?? 0
      const z1 = road.pts[i + 3] ?? 0
      const dx = x1 - x0
      const dz = z1 - z0
      const len = Math.hypot(dx, dz)
      if (len < 1) continue
      const seg = { x0, z0, x1, z1, half, tx: dx / len, tz: dz / len }
      const reach = half + 16
      const minX = Math.floor((Math.min(x0, x1) - reach) / 32)
      const maxX = Math.floor((Math.max(x0, x1) + reach) / 32)
      const minZ = Math.floor((Math.min(z0, z1) - reach) / 32)
      const maxZ = Math.floor((Math.max(z0, z1) + reach) / 32)
      for (let gx = minX; gx <= maxX; gx++) {
        for (let gz = minZ; gz <= maxZ; gz++) {
          const key = `${gx},${gz}`
          const list = grid.get(key) ?? []
          list.push(seg)
          grid.set(key, list)
        }
      }
    }
  }
  return grid
}

function nearestRoad(grid: Map<string, RoadSeg[]>, x: number, z: number): { half: number } | null {
  const list = grid.get(`${Math.floor(x / 32)},${Math.floor(z / 32)}`)
  if (!list) return null
  let best = Infinity
  let half = 0
  for (const seg of list) {
    const dist = pointSeg(x, z, seg)
    if (dist < best) {
      best = dist
      half = seg.half
    }
  }
  return best < 14 ? { half } : null
}

function crossingHalf(grid: Map<string, RoadSeg[]>, x: number, z: number, ux: number, uz: number): number {
  const list = grid.get(`${Math.floor(x / 32)},${Math.floor(z / 32)}`)
  if (!list) return 5
  let half = 4.2
  for (const seg of list) {
    if (pointSeg(x, z, seg) > seg.half + 10) continue
    const dot = Math.abs(seg.tx * ux + seg.tz * uz)
    if (dot > 0.45) continue
    half = Math.max(half, seg.half)
  }
  return half
}

function pointSeg(x: number, z: number, seg: RoadSeg): number {
  const dx = seg.x1 - seg.x0
  const dz = seg.z1 - seg.z0
  const len2 = dx * dx + dz * dz || 1
  const t = Math.max(0, Math.min(1, ((x - seg.x0) * dx + (z - seg.z0) * dz) / len2))
  return Math.hypot(seg.x0 + dx * t - x, seg.z0 + dz * t - z)
}
