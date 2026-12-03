import { Tree } from '@dgreenheck/ez-tree'
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { placeFoliage, placeParkGrass, type FoliageFile, type Plant } from './foliage.ts'
import type { CityLayout } from './layout.ts'
import { sealTiles, tileGroup } from './tiles.ts'

const STREET_HEIGHT = 8.2
const CHUNK = 160
const PRESETS = ['Oak Small', 'Ash Small'] as const

type GrassModel = { geometry: THREE.BufferGeometry; map: THREE.Texture }

let grassModel: GrassModel | null = null

/** The ez-tree meadow tuft. Tips sway; the root stays planted. */
export async function preloadGrass(): Promise<void> {
  if (grassModel) return
  const loader = new GLTFLoader()
  const gltf = await loader.loadAsync(`${import.meta.env.BASE_URL}models/grass.glb`)
  let found: THREE.Mesh | null = null
  gltf.scene.traverse((obj) => {
    if (!found && obj instanceof THREE.Mesh) found = obj
  })
  if (!found) throw new Error('Grass model has no mesh')
  const source = found as THREE.Mesh
  const geometry = source.geometry.clone()
  geometry.scale(0.72, 0.72, 0.72)
  const map = textureOf(source.material)
  if (!map) throw new Error('Grass model has no texture')
  map.colorSpace = THREE.SRGBColorSpace
  map.needsUpdate = true
  grassModel = { geometry, map }
  gltf.scene.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.geometry.dispose()
      const material = obj.material
      const list = Array.isArray(material) ? material : [material]
      for (const entry of list) entry.dispose()
    }
  })
}

export function buildFoliage(
  layout: CityLayout,
  file: FoliageFile,
  rng: () => number,
): { root: THREE.Group; trunks: { x: number; z: number; r: number }[]; update(time: number): void; dispose(): void } {
  const plants = placeFoliage(layout, file, rng)
  const grass = placeParkGrass(layout, plants, file.grassSpacing, rng)
  const root = new THREE.Group()
  root.name = 'foliage'
  const trees = plants.filter((plant) => plant.kind === 'tree')
  const bushes = plants.filter((plant) => plant.kind === 'bush')
  const meshes: THREE.InstancedMesh[] = []
  const leafMats: THREE.MeshPhongMaterial[] = []
  const tiles = new Map<string, THREE.Group>()

  PRESETS.forEach((preset, variant) => {
    const placed = trees.filter((plant) => plant.variant === variant)
    const built = streetTree(preset)
    const branches = instancePlants(built.branches, built.branchMat, placed, false)
    const leaves = instancePlants(built.leaves, built.leafMat, placed, false)
    for (const mesh of [...branches, ...leaves]) {
      meshes.push(mesh)
      tileGroup(root, tiles, mesh.position.x, mesh.position.z).add(mesh)
    }
    if (leaves.length > 0) leafMats.push(built.leafMat)
  })

  const palms = trees.filter((plant) => plant.variant === 2)
  const palm = palmParts()
  const trunks = instancePlants(palm.trunk, palm.trunkMat, palms, false)
  const crowns = instancePlants(palm.crown, palm.crownMat, palms, false, undefined, 0, paintPalm)
  for (const mesh of [...trunks, ...crowns]) {
    meshes.push(mesh)
    tileGroup(root, tiles, mesh.position.x, mesh.position.z).add(mesh)
  }

  if (grassModel && grass.length > 0) {
    const material = grassMaterial(grassModel.map)
    const geometry = grassModel.geometry.clone()
    for (const mesh of instancePlants(geometry, material, grass, false, undefined, 0.04, paintGrass)) {
      meshes.push(mesh)
      tileGroup(root, tiles, mesh.position.x, mesh.position.z).add(mesh)
    }
    leafMats.push(material)
  }

  const shrub = new THREE.SphereGeometry(0.62, 6, 5)
  shrub.translate(0, 0.48, 0)
  const bushMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, metalness: 0 })
  for (const mesh of instancePlants(shrub, bushMat, bushes, true, [0x347a3e, 0x4e9650])) {
    meshes.push(mesh)
    tileGroup(root, tiles, mesh.position.x, mesh.position.z).add(mesh)
  }
  sealTiles(tiles)

  return {
    root,
    trunks: trees.map((plant) => ({ x: plant.x, z: plant.z, r: 0.3 * plant.scale })),
    update(time: number) {
      for (const material of leafMats) {
        const shader = material.userData.shader as { uniforms?: { uTime?: { value: number } } } | undefined
        if (shader?.uniforms?.uTime) shader.uniforms.uTime.value = time
      }
    },
    dispose() {
      const geometries = new Set<THREE.BufferGeometry>()
      const materials = new Set<THREE.Material>()
      for (const mesh of meshes) {
        geometries.add(mesh.geometry)
        if (!Array.isArray(mesh.material)) materials.add(mesh.material)
      }
      for (const geometry of geometries) geometry.dispose()
      for (const material of materials) disposeMaterial(material)
    },
  }
}

function palmParts(): { trunk: THREE.BufferGeometry; crown: THREE.BufferGeometry; trunkMat: THREE.Material; crownMat: THREE.Material } {
  const trunk = new THREE.CylinderGeometry(0.16, 0.3, 8.4, 6)
  trunk.translate(0, 4.2, 0)
  const leaf = new THREE.PlaneGeometry(0.62, 3.5, 1, 4)
  const attr = leaf.getAttribute('position')
  for (let i = 0; i < attr.count; i++) {
    const along = ((attr.getY(i) as number) + 1.75) / 3.5
    attr.setZ(i, -along * along * 0.9)
  }
  leaf.translate(0, 1.75, 0)
  const fronds: THREE.BufferGeometry[] = []
  for (let i = 0; i < 8; i++) {
    const frond = leaf.clone()
    frond.rotateX(1.02)
    frond.rotateY((i / 8) * Math.PI * 2)
    frond.translate(0, 8.15, 0)
    fronds.push(frond)
  }
  const crown = mergePlant(fronds)
  leaf.dispose()
  return {
    trunk,
    crown,
    trunkMat: new THREE.MeshStandardMaterial({ color: 0x7a5430, roughness: 0.88 }),
    crownMat: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.78, side: THREE.DoubleSide }),
  }
}

function mergePlant(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const merged = mergeGeometries(parts, false)
  for (const part of parts) part.dispose()
  if (!merged) return new THREE.BufferGeometry()
  merged.computeVertexNormals()
  return merged
}

function paintPalm(plant: Plant, color: THREE.Color): void {
  const t = plant.yaw / (Math.PI * 2)
  color.setRGB(0.18 + t * 0.1, 0.42 + plant.scale * 0.16, 0.16)
}

function streetTree(preset: string): {
  branches: THREE.BufferGeometry
  leaves: THREE.BufferGeometry
  branchMat: THREE.MeshPhongMaterial
  leafMat: THREE.MeshPhongMaterial
} {
  const tree = new Tree()
  tree.loadPreset(preset)
  lighten(tree)
  const branchMat = tree.branchesMesh.material
  const leafMat = tree.leavesMesh.material
  if (!(branchMat instanceof THREE.MeshPhongMaterial) || !(leafMat instanceof THREE.MeshPhongMaterial)) {
    throw new Error('EZ-Tree did not build phong materials')
  }
  const branches = tree.branchesMesh.geometry
  const leaves = tree.leavesMesh.geometry
  copyUv2(branches)
  fitStreet(branches, leaves)
  cloneBark(branchMat)
  if (leafMat.map) {
    leafMat.map = leafMat.map.clone()
    leafMat.map.premultiplyAlpha = false
    leafMat.map.needsUpdate = true
    leafMat.userData.ownsMap = true
  }
  enableInstancedWind(leafMat)
  tree.branchesMesh.geometry = new THREE.BufferGeometry()
  tree.leavesMesh.geometry = new THREE.BufferGeometry()
  return { branches, leaves, branchMat, leafMat }
}

function lighten(tree: Tree): void {
  const branch = tree.options.branch
  branch.levels = Math.min(branch.levels, 3)
  branch.sections[0] = Math.min(branch.sections[0], 8)
  branch.sections[1] = Math.min(branch.sections[1], 5)
  branch.sections[2] = Math.min(branch.sections[2], 4)
  branch.segments[0] = Math.min(branch.segments[0], 5)
  branch.segments[1] = Math.min(branch.segments[1], 4)
  branch.segments[2] = Math.min(branch.segments[2], 3)
  branch.children[0] = Math.min(branch.children[0], 5)
  branch.children[1] = Math.min(branch.children[1], 3)
  branch.children[2] = Math.min(branch.children[2], 2)
  const leaves = tree.options.leaves
  leaves.count = Math.max(8, Math.min(leaves.count, 12))
  leaves.size *= 1.85
  tree.generate()
}

function fitStreet(branches: THREE.BufferGeometry, leaves: THREE.BufferGeometry): void {
  branches.computeBoundingBox()
  leaves.computeBoundingBox()
  const box = branches.boundingBox?.clone() ?? new THREE.Box3()
  if (leaves.boundingBox) box.union(leaves.boundingBox)
  const height = Math.max(0.01, box.max.y - Math.min(0, box.min.y))
  const scale = STREET_HEIGHT / height
  branches.scale(scale, scale, scale)
  leaves.scale(scale, scale, scale)
  const drop = box.min.y * scale
  if (drop < -0.01) {
    branches.translate(0, -drop, 0)
    leaves.translate(0, -drop, 0)
  }
  branches.computeBoundingSphere()
  leaves.computeBoundingSphere()
}

function copyUv2(geometry: THREE.BufferGeometry): void {
  const uv = geometry.getAttribute('uv')
  if (uv && !geometry.getAttribute('uv2')) geometry.setAttribute('uv2', uv)
}

function cloneBark(material: THREE.MeshPhongMaterial): void {
  const record = material as unknown as Record<string, unknown>
  for (const key of ['map', 'aoMap', 'normalMap', 'roughnessMap']) {
    const texture = record[key]
    if (texture instanceof THREE.Texture) record[key] = texture.clone()
  }
}

// EZ-Tree's leaf wind shader replaces project_vertex and skips instanceMatrix.
function enableInstancedWind(material: THREE.MeshPhongMaterial): void {
  const inner = material.onBeforeCompile
  material.onBeforeCompile = (shader, renderer) => {
    inner(shader, renderer)
    shader.vertexShader = shader.vertexShader.replace(
      'mvPosition = modelViewMatrix * mvPosition;',
      `#ifdef USE_INSTANCING
      mvPosition = instanceMatrix * mvPosition;
      #endif
      mvPosition = modelViewMatrix * mvPosition;`,
    )
    const wind = shader.uniforms.uWindStrength?.value
    if (wind instanceof THREE.Vector3) wind.set(0.28, 0, 0.28)
    if (shader.uniforms.uWindScale) shader.uniforms.uWindScale.value = 5
    material.userData.shader = shader
  }
  material.customProgramCacheKey = () => 'ez-leaf-instance'
}

function textureOf(material: THREE.Material | THREE.Material[]): THREE.Texture | null {
  const list = Array.isArray(material) ? material : [material]
  for (const entry of list) {
    if ('map' in entry && entry.map instanceof THREE.Texture) return entry.map
  }
  return null
}

function grassMaterial(map: THREE.Texture): THREE.MeshPhongMaterial {
  const material = new THREE.MeshPhongMaterial({
    map,
    color: 0xffffff,
    emissive: 0x308040,
    emissiveIntensity: 0.05,
    alphaTest: 0.5,
    transparent: false,
    side: THREE.DoubleSide,
  })
  enableGrassWind(material)
  return material
}

function paintGrass(plant: Plant, color: THREE.Color): void {
  const t = plant.yaw / (Math.PI * 2)
  color.setRGB(0.78 + 0.14 * t, 0.86 + 0.12 * plant.scale, 0.62)
}

// The meadow shader sways by height, so the base stays in the ground.
function enableGrassWind(material: THREE.MeshPhongMaterial): void {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = { value: 0 }
    shader.uniforms.uWindStrength = { value: new THREE.Vector3(0.22, 0, 0.16) }
    shader.uniforms.uWindFrequency = { value: 0.85 }
    shader.uniforms.uWindScale = { value: 48 }
    shader.vertexShader = `
      uniform float uTime;
      uniform vec3 uWindStrength;
      uniform float uWindFrequency;
      uniform float uWindScale;
      ${shader.vertexShader}`
    shader.vertexShader = shader.vertexShader.replace(
      'void main() {',
      `${SIMPLEX}
      void main() {`,
    )
    shader.vertexShader = shader.vertexShader.replace(
      '#include <project_vertex>',
      `vec4 mvPosition = instanceMatrix * vec4(transformed, 1.0);
      float windOffset = 6.2831853 * simplex2d((modelMatrix * mvPosition).xz / uWindScale);
      vec3 windSway = position.y * uWindStrength *
        sin(uTime * uWindFrequency + windOffset) *
        cos(uTime * 1.4 * uWindFrequency + windOffset);
      mvPosition.xyz += windSway;
      mvPosition = modelViewMatrix * mvPosition;
      gl_Position = projectionMatrix * mvPosition;`,
    )
    material.userData.shader = shader
  }
  material.customProgramCacheKey = () => 'park-grass-wind'
}

const SIMPLEX = `
vec3 mod289(vec3 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec2 mod289(vec2 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec3 permute(vec3 x) { return mod289(((x * 34.0) + 1.0) * x); }
float simplex2d(vec2 v) {
  const vec4 C = vec4(0.211324865405187, 0.366025403784439, -0.577350269189626, 0.024390243902439);
  vec2 i = floor(v + dot(v, C.yy));
  vec2 x0 = v - i + dot(i, C.xx);
  vec2 i1 = (x0.x > x0.y) ? vec2(1.0, 0.0) : vec2(0.0, 1.0);
  vec4 x12 = x0.xyxy + C.xxzz;
  x12.xy -= i1;
  i = mod289(i);
  vec3 p = permute(permute(i.y + vec3(0.0, i1.y, 1.0)) + i.x + vec3(0.0, i1.x, 1.0));
  vec3 m = max(0.5 - vec3(dot(x0, x0), dot(x12.xy, x12.xy), dot(x12.zw, x12.zw)), 0.0);
  m = m * m;
  m = m * m;
  vec3 x = 2.0 * fract(p * C.www) - 1.0;
  vec3 h = abs(x) - 0.5;
  vec3 ox = floor(x + 0.5);
  vec3 a0 = x - ox;
  m *= 1.79284291400159 - 0.85373472095314 * (a0 * a0 + h * h);
  vec3 g;
  g.x = a0.x * x0.x + h.x * x0.y;
  g.yz = a0.yz * x12.xz + h.yz * x12.yw;
  return 130.0 * dot(m, g);
}`

function instancePlants(
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  plants: Plant[],
  squash: boolean,
  colors?: number[],
  lift = 0,
  paint?: (plant: Plant, color: THREE.Color) => void,
): THREE.InstancedMesh[] {
  if (plants.length === 0) {
    geometry.dispose()
    disposeMaterial(material)
    return []
  }
  markChunkBounds(geometry)
  const groups = new Map<string, Plant[]>()
  for (const plant of plants) {
    const key = `${Math.floor(plant.x / CHUNK)},${Math.floor(plant.z / CHUNK)}`
    const list = groups.get(key) ?? []
    list.push(plant)
    groups.set(key, list)
  }
  const meshes: THREE.InstancedMesh[] = []
  const matrix = new THREE.Matrix4()
  const quat = new THREE.Quaternion()
  const pos = new THREE.Vector3()
  const scl = new THREE.Vector3()
  const up = new THREE.Vector3(0, 1, 0)
  for (const [key, group] of groups) {
    const [ix, iz] = key.split(',').map(Number)
    const originX = (ix! + 0.5) * CHUNK
    const originZ = (iz! + 0.5) * CHUNK
    const mesh = new THREE.InstancedMesh(geometry, material, group.length)
    mesh.position.set(originX, 0, originZ)
    mesh.castShadow = false
    mesh.receiveShadow = true
    mesh.frustumCulled = true
    for (let i = 0; i < group.length; i++) {
      const plant = group[i]!
      quat.setFromAxisAngle(up, plant.yaw)
      const flat = squash ? 0.62 : 1
      scl.set(plant.scale, plant.scale * flat, plant.scale)
      pos.set(plant.x - originX, lift, plant.z - originZ)
      matrix.compose(pos, quat, scl)
      mesh.setMatrixAt(i, matrix)
    }
    mesh.instanceMatrix.needsUpdate = true
    if (colors || paint) {
      const tint = new THREE.Color()
      for (let i = 0; i < group.length; i++) {
        const plant = group[i]!
        if (paint) paint(plant, tint)
        else tint.setHex(colors?.[plant.variant] ?? colors?.[0] ?? 0xffffff)
        mesh.setColorAt(i, tint)
      }
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
    }
    meshes.push(mesh)
  }
  return meshes
}

function markChunkBounds(geometry: THREE.BufferGeometry): void {
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, STREET_HEIGHT * 0.5, 0), CHUNK * 0.75 + 6)
}

function disposeMaterial(material: THREE.Material): void {
  if (material instanceof THREE.MeshPhongMaterial && material.name === 'branches') {
    const record = material as unknown as Record<string, unknown>
    for (const key of ['map', 'aoMap', 'normalMap', 'roughnessMap']) {
      const texture = record[key]
      if (texture instanceof THREE.Texture) texture.dispose()
    }
  }
  if (material instanceof THREE.MeshPhongMaterial && material.userData.ownsMap) material.map?.dispose()
  material.dispose()
}
