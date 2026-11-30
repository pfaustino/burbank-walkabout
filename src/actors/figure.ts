import * as THREE from 'three'
import { loadRetargetedClip } from '../rocketbox/loadClip.ts'
import { cloneTemplate, loadTemplate } from '../rocketbox/loadModel.ts'
import type { CharacterRecord, Gender } from '../rocketbox/types.ts'
import rosterJson from '../rocketbox/roster.json'
import type { PersonVoice } from './peopleSim.ts'
import { footfalls } from './stride.ts'

export type Figure = {
  root: THREE.Group
  /** Advance the pose. True when a foot plants during this step. */
  update(dt: number, speed: number): boolean
  setBubble(text: string | null): void
  /** Tint the clothed body, as when a jacket is bought. */
  setShirt(color: string): void
  /** A cup or a bag in the hand. Null sets it down. */
  hold(kind: 'cup' | 'bag' | null): void
  dispose(): void
}

type BodyColors = {
  shirt: string
  pants: string
  skin: string
  hair: string
  shoes?: string
}

type ClipSet = {
  scene: THREE.Group
  idle: THREE.AnimationClip
  walk: THREE.AnimationClip
  run: THREE.AnimationClip
}

const TARGET_HEIGHT = 1.72
/** In-place speed of the Rocketbox walk and run clips, in metres per second. */
const WALK_SPEED = 1.21
const RUN_SPEED = 3.17
/** Bones stay in centimeters. The avatar root is scaled down to metres. */
const BONE_SCALE = 100

const CLIPS: Record<Gender, { idle: string; walk: string; run: string }> = {
  female: {
    idle: 'Assets/Animations/all_animations_max_motextr_static/f_idle_neutral_01.max.fbx',
    walk: 'Assets/Animations/all_animations_max_motextr_xy/f_walk_neutral_01.max.fbx',
    run: 'Assets/Animations/all_animations_max_motextr_xy/f_run_neutral.max.fbx',
  },
  male: {
    idle: 'Assets/Animations/all_animations_max_motextr_static/m_idle_neutral_01.max.fbx',
    walk: 'Assets/Animations/all_animations_max_motextr_xy/m_walk_neutral_01.max.fbx',
    run: 'Assets/Animations/all_animations_max_motextr_xy/m_run_neutral.max.fbx',
  },
}

const roster = rosterJson as CharacterRecord[]
let bodies: Record<PersonVoice, ClipSet[]> | null = null

/** Load the shared Rocketbox bodies once, before any figure is built. */
export async function preloadFigures(): Promise<void> {
  if (bodies) return
  const loaded = await Promise.all(roster.map((character) => loadBody(character)))
  const next: Record<PersonVoice, ClipSet[]> = { female: [], male: [] }
  for (const body of loaded) next[body.gender].push(body)
  if (next.female.length === 0 || next.male.length === 0) {
    throw new Error('Rocketbox roster needs a female and a male character')
  }
  bodies = next
}

export function createFigure(
  opts: BodyColors & { name: string; voice: PersonVoice; showName: boolean; castShadow?: boolean },
): Figure {
  if (!bodies) throw new Error('Call preloadFigures() before creating people')
  const source = pickBody(opts.voice, opts.name)
  const model = cloneTemplate(source.scene)
  const materials = paint(model, opts.castShadow !== false)
  const mixer = new THREE.AnimationMixer(model)
  const actions = {
    idle: loop(mixer.clipAction(source.idle)),
    walk: loop(mixer.clipAction(source.walk)),
    run: loop(mixer.clipAction(source.run)),
  }
  let mode: keyof typeof actions = 'idle'
  actions.idle.play()

  const root = new THREE.Group()
  root.name = opts.name
  root.add(model)
  let held: THREE.Group | null = null

  const name = opts.showName ? nameSprite(opts.name) : null
  if (name) root.add(name)
  const bubble = nameSprite('')
  bubble.position.y = TARGET_HEIGHT + 0.62
  bubble.scale.set(3.1, 0.62, 1)
  bubble.visible = false
  root.add(bubble)

  return {
    root,
    update(dt, speed) {
      const next: keyof typeof actions = speed > 3.2 ? 'run' : speed > 0.35 ? 'walk' : 'idle'
      if (next !== mode) {
        actions[next].reset().fadeIn(0.18).play()
        actions[mode].fadeOut(0.18)
        mode = next
      }
      const action = actions[mode]
      if (mode === 'walk') action.timeScale = THREE.MathUtils.clamp(speed / WALK_SPEED, 0.85, 1.45)
      if (mode === 'run') action.timeScale = THREE.MathUtils.clamp(speed / RUN_SPEED, 0.9, 1.55)
      const before = action.time
      const duration = action.getClip().duration
      mixer.update(dt)
      if (mode === 'idle') return false
      return footfalls(before, action.time, duration) > 0
    },
    setBubble(text) {
      const mat = bubble.material
      if (!text) {
        bubble.visible = false
        return
      }
      mat.map?.dispose()
      const texture = speechTexture(text)
      mat.map = texture
      mat.needsUpdate = true
      bubble.visible = true
      materials.push(texture)
    },
    setShirt(color) {
      tintBody(model, color)
    },
    hold(kind) {
      dropHeld(held)
      held = null
      if (!kind) return
      held = kind === 'cup' ? cupMesh() : bagMesh()
      const hand = model.getObjectByName('Bip01_R_Hand')
      if (hand) {
        held.scale.setScalar(BONE_SCALE)
        held.position.set(0, 8, 6)
        hand.add(held)
      } else {
        held.position.set(0.24, 0.95, 0.16)
        root.add(held)
      }
    },
    dispose() {
      dropHeld(held)
      held = null
      mixer.stopAllAction()
      for (const item of materials) item.dispose()
      const nameMat = name?.material
      nameMat?.map?.dispose()
      nameMat?.dispose()
      bubble.material.map?.dispose()
      bubble.material.dispose()
    },
  }
}

async function loadBody(character: CharacterRecord): Promise<ClipSet & { gender: Gender }> {
  const scene = await loadTemplate(character)
  const clips = CLIPS[character.gender]
  const [idle, walk, run] = await Promise.all([
    loadRetargetedClip(clips.idle, scene, 'idle', 'absolute'),
    loadRetargetedClip(clips.walk, scene, 'walk', 'absolute'),
    loadRetargetedClip(clips.run, scene, 'run', 'absolute'),
  ])
  pinLocomotion(walk.clip)
  pinLocomotion(run.clip)
  plant(scene)
  return { gender: character.gender, scene, idle: idle.clip, walk: walk.clip, run: run.clip }
}

function pickBody(voice: PersonVoice, name: string): ClipSet {
  const list = bodies?.[voice]
  if (!list || list.length === 0) throw new Error(`No ${voice} Rocketbox body`)
  return list[hashName(name) % list.length]!
}

function hashName(name: string): number {
  let hash = 0
  for (let i = 0; i < name.length; i++) hash = (Math.imul(hash, 33) + name.charCodeAt(i)) >>> 0
  return hash
}

/** The walk and run files travel forward. The game moves the person, so the root stays put. */
function pinLocomotion(clip: THREE.AnimationClip): void {
  const track = clip.tracks.find((entry) => entry.name === 'Bip01.position')
  if (!track || track.values.length < 3) return
  const x = track.values[0] ?? 0
  const z = track.values[2] ?? 0
  for (let i = 0; i < track.values.length; i += 3) {
    track.values[i] = x
    track.values[i + 2] = z
  }
}

function plant(model: THREE.Object3D): void {
  model.updateMatrixWorld(true)
  const box = new THREE.Box3().setFromObject(model)
  const height = box.max.y - box.min.y
  if (height > 0.05 && Math.abs(height - TARGET_HEIGHT) > 0.02) {
    model.scale.multiplyScalar(TARGET_HEIGHT / height)
    model.updateMatrixWorld(true)
  }
  model.position.y -= new THREE.Box3().setFromObject(model).min.y
}

function loop(action: THREE.AnimationAction): THREE.AnimationAction {
  action.setLoop(THREE.LoopRepeat, Infinity)
  action.clampWhenFinished = false
  return action
}

function dropHeld(group: THREE.Group | null): void {
  if (!group) return
  group.removeFromParent()
  group.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return
    obj.geometry.dispose()
    const list = Array.isArray(obj.material) ? obj.material : [obj.material]
    for (const material of list) material.dispose()
  })
}

/** A takeaway cup, held in the right hand. */
function cupMesh(): THREE.Group {
  const group = new THREE.Group()
  const cup = new THREE.Mesh(
    new THREE.CylinderGeometry(0.04, 0.032, 0.12, 8),
    new THREE.MeshStandardMaterial({ color: 0xf4f1ea, roughness: 0.62 }),
  )
  const lid = new THREE.Mesh(
    new THREE.CylinderGeometry(0.042, 0.042, 0.02, 8),
    new THREE.MeshStandardMaterial({ color: 0x6b3a2a, roughness: 0.5 }),
  )
  lid.position.y = 0.065
  cup.add(lid)
  group.add(cup)
  return group
}

/** A paper bag, held in the right hand. */
function bagMesh(): THREE.Group {
  const group = new THREE.Group()
  const bag = new THREE.Mesh(
    new THREE.BoxGeometry(0.16, 0.18, 0.08),
    new THREE.MeshStandardMaterial({ color: 0xd7c4a3, roughness: 0.86 }),
  )
  group.add(bag)
  return group
}

function paint(model: THREE.Object3D, shadow: boolean): { dispose(): void }[] {
  const made: { dispose(): void }[] = []
  model.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return
    obj.castShadow = shadow
    obj.frustumCulled = false
    const list = Array.isArray(obj.material) ? obj.material : [obj.material]
    const painted = list.map((material) => {
      const copy = material.clone()
      made.push(copy)
      return copy
    })
    obj.material = painted.length === 1 ? painted[0]! : painted
  })
  return made
}

function tintBody(model: THREE.Object3D, color: string): void {
  model.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return
    const list = Array.isArray(obj.material) ? obj.material : [obj.material]
    for (const material of list) {
      if (!/body/i.test(material.name) || /head|opacity/i.test(material.name)) continue
      if (!('color' in material) || !(material.color instanceof THREE.Color)) continue
      material.color.set(color)
    }
  })
}

function nameSprite(name: string): THREE.Sprite {
  const texture = speechTexture(name, false)
  const material = new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false })
  const sprite = new THREE.Sprite(material)
  sprite.position.y = TARGET_HEIGHT + 0.28
  sprite.scale.set(2.4, 0.42, 1)
  sprite.renderOrder = 3
  return sprite
}

function speechTexture(text: string, bubble = true): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 96
  const ctx = canvas.getContext('2d')
  if (ctx) {
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    if (text) {
      ctx.fillStyle = bubble ? 'rgba(255, 250, 240, 0.94)' : 'rgba(12, 18, 24, 0.55)'
      ctx.fillRect(8, 18, 496, 60)
      ctx.fillStyle = bubble ? '#1c2430' : '#f4efe4'
      ctx.font = bubble ? '600 28px sans-serif' : '600 32px sans-serif'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(text.slice(0, 42), 256, 48)
    }
  }
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  return texture
}
