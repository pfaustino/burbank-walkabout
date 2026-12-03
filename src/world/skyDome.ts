/** A gradient bowl with the sun (or the moon) already aimed by the daylight clock. */

import * as THREE from 'three'
import type { SkySample } from './daylight.ts'

const VERT = `
  varying vec3 vDir;
  void main() {
    vDir = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`

const BODY = `
  uniform vec3 uHorizon;
  uniform vec3 uZenith;
  uniform vec3 uSun;
  uniform vec3 uSunColor;
  uniform float uDay;
  varying vec3 vDir;
  void main() {
    vec3 dir = normalize(vDir);
    vec3 sun = normalize(uSun);
    float lift = smoothstep(-0.04, 0.62, dir.y);
    vec3 col = mix(uHorizon, uZenith, pow(lift, 0.8));
    float align = max(dot(dir, sun), 0.0);
    float discPower = mix(28.0, 480.0, uDay);
    float glowPower = mix(3.5, 8.0, uDay);
    float above = smoothstep(-0.08, 0.18, sun.y);
    float disc = pow(align, discPower);
    float glow = pow(align, glowPower);
    col += uSunColor * (disc * mix(0.55, 2.2, uDay) + glow * mix(0.1, 0.55, uDay)) * mix(0.45, 1.0, above);
    gl_FragColor = vec4(col, 1.0);
`

const DISPLAY = `
  ${BODY}
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`

const LINEAR = `
  ${BODY}
}
`

export class SkyDome {
  readonly mesh: THREE.Mesh
  private readonly envMesh: THREE.Mesh
  private readonly envScene = new THREE.Scene()
  private pmrem: THREE.PMREMGenerator | null = null
  private target: THREE.WebGLRenderTarget | null = null
  private bucket = ''
  private readonly dayZenith = new THREE.Color(0x2c6eae)
  private readonly nightZenith = new THREE.Color(0x070b16)
  private readonly zenith = new THREE.Color()

  constructor() {
    const uniforms = {
      uHorizon: { value: new THREE.Color(0x8ec6ea) },
      uZenith: { value: new THREE.Color(0x2c6eae) },
      uSun: { value: new THREE.Vector3(0.2, 0.8, 0.3) },
      uSunColor: { value: new THREE.Color(0xfff3d4) },
      uDay: { value: 1 },
    }
    const geo = new THREE.SphereGeometry(1600, 28, 16)
    this.mesh = new THREE.Mesh(
      geo,
      new THREE.ShaderMaterial({
        uniforms,
        vertexShader: VERT,
        fragmentShader: DISPLAY,
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
      }),
    )
    this.mesh.name = 'sky'
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = -1
    this.envMesh = new THREE.Mesh(
      geo,
      new THREE.ShaderMaterial({
        uniforms,
        vertexShader: VERT,
        fragmentShader: LINEAR,
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
        toneMapped: false,
      }),
    )
    this.envScene.add(this.envMesh)
  }

  update(renderer: THREE.WebGLRenderer, scene: THREE.Scene, sample: SkySample, x: number, z: number): void {
    this.mesh.position.set(x, 0, z)
    const mat = this.mesh.material
    if (!(mat instanceof THREE.ShaderMaterial)) return
    mat.uniforms.uHorizon.value.setHex(sample.fog)
    this.zenith.copy(this.dayZenith).lerp(this.nightZenith, sample.night)
    mat.uniforms.uZenith.value.copy(this.zenith)
    mat.uniforms.uSun.value.set(sample.key.x, sample.key.y, sample.key.z)
    mat.uniforms.uSunColor.value.setHex(sample.keyColor)
    mat.uniforms.uDay.value = 1 - sample.night
    const next = `${Math.round(sample.night * 6)}:${Math.round(sample.key.y * 4)}`
    if (next === this.bucket && scene.environment) return
    this.bucket = next
    this.refresh(renderer, scene)
  }

  dispose(): void {
    this.target?.dispose()
    this.pmrem?.dispose()
    this.mesh.geometry.dispose()
    const display = this.mesh.material
    const env = this.envMesh.material
    if (display instanceof THREE.Material) display.dispose()
    if (env instanceof THREE.Material) env.dispose()
  }

  private refresh(renderer: THREE.WebGLRenderer, scene: THREE.Scene): void {
    if (!this.pmrem) this.pmrem = new THREE.PMREMGenerator(renderer)
    const next = this.pmrem.fromScene(this.envScene, 0.04)
    this.target?.dispose()
    this.target = next
    scene.environment = next.texture
    scene.environmentIntensity = 0.42
  }
}
