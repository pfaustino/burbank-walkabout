import { describe, expect, it } from 'vitest'
import busesJson from '../data/buses.json'
import crowdJson from '../data/crowd.json'
import foliageJson from '../data/foliage.json'
import mapJson from '../data/map.json'
import { ARMENIAN_SURNAMES, FILIPINO_SURNAMES, createCrowd, crowdCount, crowdId, crowdIndex, crowdPose, type CrowdFile } from '../src/actors/crowdSim.ts'
import { createBuses, stepBuses, type BusFile } from '../src/traffic/busSim.ts'
import { buildNetwork } from '../src/traffic/network.ts'
import { createSeededRng } from '../src/util/seededRng.ts'
import { minimapDelta } from '../src/ui/Minimap.ts'
import { helicopterPose, tourOver } from '../src/world/helicopterSim.ts'
import { palmStreet, placeFoliage, placeParkGrass, type FoliageFile } from '../src/world/foliage.ts'
import { planStreetPaint } from '../src/world/streetPaint.ts'
import { ASPHALT_Y, bindSurface, SIDEWALK_Y, surfaceY } from '../src/world/surface.ts'
import { buildLayout, hitsBuilding, type MapFile } from '../src/world/layout.ts'

const layout = buildLayout(mapJson as MapFile)
const network = buildNetwork(layout)

describe('downtown scenery', () => {
  it('puts trees and bushes outside buildings', () => {
    const plants = placeFoliage(layout, foliageJson as FoliageFile, createSeededRng(4))
    const trees = plants.filter((plant) => plant.kind === 'tree')
    const bushes = plants.filter((plant) => plant.kind === 'bush')
    expect(trees.length).toBeGreaterThan(200)
    expect(bushes.length).toBeGreaterThan(40)
    let onRoad = 0
    for (const tree of trees) {
      if (treeOnAsphalt(layout.file.roads, tree.x, tree.z)) onRoad++
    }
    expect(onRoad).toBe(0)
    for (const plant of plants) {
      expect(hitsBuilding(layout, plant.x, plant.z, 0.3)).toBe(false)
      expect(plant.x).toBeGreaterThan(layout.file.bounds.minX)
      expect(plant.z).toBeLessThan(layout.file.bounds.maxZ)
    }
    const park = layout.file.parks[0]
    expect(park).toBeTruthy()
    expect(plants.some((plant) => pointInRing(plant.x, plant.z, park!.ring))).toBe(true)
  })

  it('plants palms on Olive, Magnolia, and San Fernando', () => {
    const plants = placeFoliage(layout, foliageJson as FoliageFile, createSeededRng(4))
    const palms = plants.filter((plant) => plant.variant === 2)
    expect(palms.length).toBeGreaterThan(40)
    for (const palm of palms) {
      expect(palm.kind).toBe('tree')
      expect(besidePalmStreet(palm.x, palm.z)).toBe(true)
    }
    expect(plants.some((plant) => plant.kind === 'tree' && plant.variant !== 2)).toBe(true)
  })

  it('steps off the curb onto the asphalt', () => {
    bindSurface(layout)
    const road = layout.file.roads.find((entry) => entry.name === 'Olive Avenue' && entry.kind === 'primary' && entry.pts.length > 8)
    expect(road).toBeTruthy()
    let found = false
    for (let i = 0; i < road!.pts.length - 2; i += 2) {
      const ax = road!.pts[i] ?? 0
      const az = road!.pts[i + 1] ?? 0
      const bx = road!.pts[i + 2] ?? 0
      const bz = road!.pts[i + 3] ?? 0
      const len = Math.hypot(bx - ax, bz - az) || 1
      const mx = (ax + bx) / 2
      const mz = (az + bz) / 2
      const ox = -(bz - az) / len
      const oz = (bx - ax) / len
      if (surfaceY(mx, mz) !== ASPHALT_Y) continue
      if (surfaceY(mx + ox * (road!.w / 2 + 1.2), mz + oz * (road!.w / 2 + 1.2)) !== SIDEWALK_Y) continue
      found = true
      break
    }
    expect(found).toBe(true)
  })

  it('paints a crosswalk at a signal', () => {
    const marks = planStreetPaint(layout, network.signals)
    expect(marks.length).toBeGreaterThan(500)
    const signal = network.signals.find((entry) => entry.heads.length >= 2)
    expect(signal).toBeTruthy()
    expect(marks.some((mark) => Math.hypot(mark.x - signal!.x, mark.z - signal!.z) < 22)).toBe(true)
    expect(marks.every((mark) => mark.across >= 4 && mark.along > 0.2)).toBe(true)
  })

  it('fills park lawns with grass and leaves the paths bare', () => {
    const file = foliageJson as FoliageFile
    const plants = placeFoliage(layout, file, createSeededRng(4))
    const grass = placeParkGrass(layout, plants, file.grassSpacing, createSeededRng(8))
    expect(grass.length).toBeGreaterThan(20000)
    expect(grass.length).toBeLessThan(250000)
    const verdugo = layout.file.parks.find((park) => park.name === 'Verdugo Park')
    expect(verdugo).toBeTruthy()
    expect(grass.some((tuft) => pointInRing(tuft.x, tuft.z, verdugo!.ring))).toBe(true)
    let blocked = 0
    for (const tuft of grass) {
      if (tuft.kind !== 'grass' || hitsBuilding(layout, tuft.x, tuft.z, 0.3) || tuftOnPath(tuft.x, tuft.z)) blocked++
    }
    expect(blocked).toBe(0)
    const street = layout.file.roads.find((road) => road.kind === 'primary' && road.pts.length > 8)
    expect(street).toBeTruthy()
    const sx = street!.pts[4] ?? 0
    const sz = street!.pts[5] ?? 0
    expect(grass.some((tuft) => Math.hypot(tuft.x - sx, tuft.z - sz) < street!.w)).toBe(false)
  })

  it('runs buses along the street grid', () => {
    const file = busesJson as BusFile
    const buses = createBuses(network, file, createSeededRng(5))
    expect(buses.length).toBe(file.count)
    const start = buses.map((bus) => ({ x: bus.x, z: bus.z }))
    const rng = createSeededRng(9)
    for (let t = 0; t < 12; t += 0.05) stepBuses(buses, network, file, t, 0.05, rng, [])
    const moved = buses.filter((bus, index) => Math.hypot(bus.x - start[index]!.x, bus.z - start[index]!.z) > 6)
    expect(moved.length).toBeGreaterThan(2)
    for (const bus of buses) expect(hitsBuilding(layout, bus.x, bus.z, 0.6)).toBe(false)
  })

  it('walks five hundred people without filling buildings', () => {
    const file = crowdJson as CrowdFile
    const world = createCrowd(layout, file, createSeededRng(11))
    expect(world.people).toHaveLength(500)
    expect(crowdCount(layout, file.count)).toBeGreaterThanOrEqual(500)
    expect(crowdCount(layout, file.count)).toBeLessThanOrEqual(2400)
    const names = world.people.map((person) => person.name)
    expect(new Set(names).size).toBe(names.length)
    expect(names.every((name) => name.includes(' '))).toBe(true)
    const armenian = new Set<string>(ARMENIAN_SURNAMES)
    const filipino = new Set<string>(FILIPINO_SURNAMES)
    let arm = 0
    let fil = 0
    for (const name of names) {
      const surname = name.slice(name.indexOf(' ') + 1)
      if (armenian.has(surname)) arm++
      else if (filipino.has(surname)) fil++
    }
    expect(arm / names.length).toBeCloseTo(12503 / 104546, 2)
    expect(fil / names.length).toBeCloseTo(4716 / 104546, 2)
    const full = createCrowd(layout, { count: 2400, speed: file.speed }, createSeededRng(11))
    let fullArm = 0
    let fullFil = 0
    for (const person of full.people) {
      const surname = person.name.slice(person.name.indexOf(' ') + 1)
      if (armenian.has(surname)) fullArm++
      else if (filipino.has(surname)) fullFil++
    }
    expect(full.people).toHaveLength(2400)
    expect(fullArm / full.people.length).toBeCloseTo(12503 / 104546, 2)
    expect(fullFil / full.people.length).toBeCloseTo(4716 / 104546, 2)
    expect(full.people.some((person) => person.name.startsWith('Walker '))).toBe(false)
    expect(crowdId(12)).toBe('c12')
    expect(crowdIndex('c12')).toBe(12)
    expect(crowdIndex('june')).toBeNull()
    const started = performance.now()
    let indoors = 0
    for (const time of [0, 45, 120]) {
      for (let i = 0; i < world.people.length; i++) {
        const pose = crowdPose(world, i, time)
        if (hitsBuilding(layout, pose.x, pose.z, 0.25)) indoors++
        expect(pose.x).toBeGreaterThan(layout.file.bounds.minX)
        expect(pose.x).toBeLessThan(layout.file.bounds.maxX)
        expect(Number.isFinite(pose.yaw)).toBe(true)
      }
    }
    expect(indoors).toBeLessThan(40)
    expect(performance.now() - started).toBeLessThan(500)
    const a = crowdPose(world, 0, 0)
    const b = crowdPose(world, 0, 12)
    expect(Math.hypot(b.x - a.x, b.z - a.z)).toBeGreaterThan(4)
  })

  it('keeps the helicopter over downtown', () => {
    const tour = tourOver(layout.landmarks, layout.file.spawn)
    expect(tour.rx).toBeGreaterThan(100)
    for (const time of [0, 10, 40]) {
      const pose = helicopterPose(tour, time)
      expect(pose.y).toBeGreaterThan(30)
      expect(pose.y).toBeLessThan(75)
      const along = (pose.x - tour.x) / tour.rx
      const across = (pose.z - tour.z) / tour.rz
      expect(Math.hypot(along, across)).toBeLessThan(1.05)
    }
  })

  it('maps north up and east to the right', () => {
    const north = minimapDelta(0, -12, 1)
    const east = minimapDelta(12, 0, 1)
    expect(north.y).toBeLessThan(0)
    expect(north.x).toBeCloseTo(0)
    expect(east.x).toBeGreaterThan(0)
    expect(east.y).toBeCloseTo(0)
  })
})

function besidePalmStreet(x: number, z: number): boolean {
  for (const road of layout.file.roads) {
    if (!palmStreet(road.name) || road.w < 2) continue
    const limit = road.w / 2 + 8
    for (let i = 0; i < road.pts.length - 2; i += 2) {
      const ax = road.pts[i] ?? 0
      const az = road.pts[i + 1] ?? 0
      const bx = road.pts[i + 2] ?? 0
      const bz = road.pts[i + 3] ?? 0
      if (distToSegment(x, z, ax, az, bx, bz) < limit) return true
    }
  }
  return false
}

function tuftOnPath(x: number, z: number): boolean {
  const list = pathGrid().get(`${Math.floor(x / 32)},${Math.floor(z / 32)}`)
  if (!list) return false
  for (const seg of list) {
    if (distToSegment(x, z, seg.x0, seg.z0, seg.x1, seg.z1) < seg.half + 0.55) return true
  }
  return false
}

type PathSeg = { x0: number; z0: number; x1: number; z1: number; half: number }

let paths: Map<string, PathSeg[]> | null = null

function pathGrid(): Map<string, PathSeg[]> {
  if (paths) return paths
  paths = new Map()
  for (const road of layout.file.roads) {
    if (road.w < 2) continue
    const half = road.w / 2
    const reach = half + 0.55
    for (let i = 0; i < road.pts.length - 2; i += 2) {
      const x0 = road.pts[i] ?? 0
      const z0 = road.pts[i + 1] ?? 0
      const x1 = road.pts[i + 2] ?? 0
      const z1 = road.pts[i + 3] ?? 0
      const seg = { x0, z0, x1, z1, half }
      const minX = Math.floor((Math.min(x0, x1) - reach) / 32)
      const maxX = Math.floor((Math.max(x0, x1) + reach) / 32)
      const minZ = Math.floor((Math.min(z0, z1) - reach) / 32)
      const maxZ = Math.floor((Math.max(z0, z1) + reach) / 32)
      for (let gx = minX; gx <= maxX; gx++) {
        for (let gz = minZ; gz <= maxZ; gz++) {
          const key = `${gx},${gz}`
          const list = paths.get(key) ?? []
          list.push(seg)
          paths.set(key, list)
        }
      }
    }
  }
  return paths
}

function distToSegment(x: number, z: number, ax: number, az: number, bx: number, bz: number): number {
  const dx = bx - ax
  const dz = bz - az
  const len2 = dx * dx + dz * dz
  if (len2 < 1e-6) return Math.hypot(x - ax, z - az)
  const t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / len2))
  return Math.hypot(x - (ax + dx * t), z - (az + dz * t))
}

function treeOnAsphalt(roads: { kind: string; w: number; pts: number[] }[], x: number, z: number): boolean {
  for (const road of roads) {
    if (road.kind === 'pedestrian' || road.w < 2) continue
    const limit = road.w / 2 - 0.15
    const pts = road.pts
    for (let i = 0; i < pts.length - 2; i += 2) {
      const ax = pts[i] ?? 0
      const az = pts[i + 1] ?? 0
      const bx = pts[i + 2] ?? 0
      const bz = pts[i + 3] ?? 0
      const dx = bx - ax
      const dz = bz - az
      const len2 = dx * dx + dz * dz
      const t = len2 < 1e-6 ? 0 : Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / len2))
      if (Math.hypot(x - (ax + dx * t), z - (az + dz * t)) < limit) return true
    }
  }
  return false
}

function pointInRing(x: number, z: number, ring: number[]): boolean {
  let inside = false
  const count = ring.length / 2
  for (let i = 0, j = count - 1; i < count; j = i++) {
    const ax = ring[i * 2] ?? 0
    const az = ring[i * 2 + 1] ?? 0
    const bx = ring[j * 2] ?? 0
    const bz = ring[j * 2 + 1] ?? 0
    const crosses = az > z !== bz > z
    if (crosses && x < ((bx - ax) * (z - az)) / (bz - az || 1) + ax) inside = !inside
  }
  return inside
}
