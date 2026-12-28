// Draws the project as holograms on a blue-black stage.
import * as THREE from 'three'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js'
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js'
import { toGeometry } from './exporter.js'
import { beamMaterial, edgeMaterial, surfaceMaterial, time } from './hologram.js'
import { unitSolid } from './shapes.js'

const SELECTED = new THREE.Color('#ffffff')
const HOLE = new THREE.Color('#ff4d5e')

export class View {
  constructor(canvas, project) {
    this.project = project
    this.meshes = new Map()
    this.shapes = new Map()
    this.apart = new Map() // group -> { amount, shown, offsets }
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true })
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping
    this.scene = new THREE.Scene()
    this.scene.background = new THREE.Color('#071a38')
    this.scene.fog = new THREE.Fog('#071a38', 500, 1600)
    this.camera = new THREE.PerspectiveCamera(40, 1, 1, 6000)
    this.orbitState = { yaw: 0.55, pitch: 0.38, distance: 420, target: new THREE.Vector3(0, 40, 0) }
    this.goal = { distance: 420, target: new THREE.Vector3(0, 40, 0) } // the camera glides here

    this.#stage()

    const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 }) // smooth thin lines
    this.composer = new EffectComposer(this.renderer, target)
    this.composer.addPass(new RenderPass(this.scene, this.camera))
    this.bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.32, 0.5, 0.55)
    this.composer.addPass(this.bloom)
    this.composer.addPass(new OutputPass())
    this.raycaster = new THREE.Raycaster()
    this.resize()
  }

  #stage() {
    const fine = new THREE.GridHelper(1600, 160, '#0c2c55', '#071a35')
    const bold = new THREE.GridHelper(1600, 32, '#1c62a8', '#0d3260')
    fine.position.y = -0.4
    bold.position.y = -0.3
    this.scene.add(fine, bold)
    this.dial = new THREE.Group()
    for (const [r, start, length] of [[150, 0, 1.7], [150, 2.1, 1.2], [150, 4.2, 1.6], [162, 0.6, 4.4]]) {
      const arc = new THREE.Mesh(
        new THREE.RingGeometry(r, r + 1.2, 96, 1, start, length),
        new THREE.MeshBasicMaterial({ color: '#1f7fd0', side: THREE.DoubleSide }),
      )
      arc.rotation.x = -Math.PI / 2
      this.dial.add(arc)
    }
    this.scene.add(this.dial)
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(190, 150, 260, 96, 1, true), beamMaterial())
    beam.position.y = 130
    this.scene.add(beam)
    this.still = window.matchMedia('(prefers-reduced-motion: reduce)')
  }

  resize() {
    const { innerWidth: w, innerHeight: h } = window
    const ratio = Math.min(window.devicePixelRatio, 1.5)
    this.width = w
    this.height = h
    this.renderer.setPixelRatio(ratio)
    this.renderer.setSize(w, h, false)
    this.composer.setPixelRatio(ratio)
    this.composer.setSize(w, h)
    this.camera.aspect = w / h
    this.camera.updateProjectionMatrix()
  }

  #shape(name) {
    if (!this.shapes.has(name)) {
      const surface = toGeometry(unitSolid(name))
      this.shapes.set(name, { surface, edges: new THREE.EdgesGeometry(surface, 25) })
    }
    return this.shapes.get(name)
  }

  #sync(selected, hovered) {
    const live = new Set()
    for (const p of this.project.parts) {
      live.add(p.id)
      let mesh = this.meshes.get(p.id)
      if (mesh && mesh.userData.shape !== p.shape) {
        this.#drop(p.id)
        mesh = null
      }
      if (!mesh) {
        const { surface, edges } = this.#shape(p.shape)
        mesh = new THREE.Mesh(surface, surfaceMaterial())
        mesh.add(new THREE.LineSegments(edges, edgeMaterial()))
        mesh.userData = { id: p.id, shape: p.shape }
        this.meshes.set(p.id, mesh)
        this.scene.add(mesh)
      }
      const colour = p.hole ? HOLE : new THREE.Color(p.color)
      const chosen = selected.includes(p.id)
      const many = selected.length > 4 // overlapping parts add up, so a whole model needs less light
      const line = mesh.children[0].material
      const { tint, size, glow, hole } = mesh.material.uniforms
      tint.value.copy(colour)
      size.value.fromArray(p.size)
      glow.value = (chosen ? (many ? 0.12 : 0.55) : 0) + (hovered === p.id ? 0.25 : 0)
      hole.value = p.hole ? 1 : 0
      line.color.copy(colour).lerp(SELECTED, chosen ? 0.6 : 0.15)
      line.opacity = chosen && !many ? 0.45 : 0.22
      mesh.position.fromArray(p.position)
      const apart = this.apart.get(p.group)
      const offset = apart?.offsets.get(p.id)
      if (offset) mesh.position.addScaledVector(offset, apart.shown)
      mesh.quaternion.fromArray(p.quaternion)
      mesh.scale.fromArray(p.size)
    }
    for (const id of this.meshes.keys()) if (!live.has(id)) this.#drop(id)
  }

  #drop(id) {
    const mesh = this.meshes.get(id)
    mesh.material.dispose()
    mesh.children[0].material.dispose()
    this.scene.remove(mesh)
    this.meshes.delete(id)
  }

  render(dt, selected, hovered) {
    const groups = new Set(this.project.parts.map((p) => p.group))
    for (const [group, state] of this.apart) {
      state.shown += (state.amount - state.shown) * (1 - Math.exp(-14 * dt))
      if (!groups.has(group) || (state.amount === 0 && state.shown < 0.002)) this.apart.delete(group)
    }
    if (!this.still.matches) {
      this.dial.rotation.y += dt * 0.08
      time.value += dt
    }
    const glide = 1 - Math.exp(-12 * dt)
    this.orbitState.distance += (this.goal.distance - this.orbitState.distance) * glide
    this.orbitState.target.lerp(this.goal.target, glide)
    const { yaw, pitch, distance, target } = this.orbitState
    const open = Math.max(0, ...[...this.apart.values()].map((s) => s.shown)) // step back to fit loose parts
    this.camera.position
      .set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch))
      .multiplyScalar(distance * (1 + 0.4 * open))
      .add(target)
    this.camera.lookAt(target)
    this.#sync(selected, hovered)
    this.composer.render(dt)
  }

  // Everything below answers the controller's questions.

  #ray(x, y) {
    this.camera.updateMatrixWorld()
    this.raycaster.setFromCamera(new THREE.Vector2((x / this.width) * 2 - 1, 1 - (y / this.height) * 2), this.camera)
    return this.raycaster
  }

  /** The part under a point. Looks slightly around it too, because hands aim less exactly than a mouse. */
  pick(x, y) {
    const meshes = [...this.meshes.values()]
    for (const [dx, dy] of [[0, 0], [14, 0], [-14, 0], [0, 14], [0, -14]]) {
      const hit = this.#ray(x + dx, y + dy).intersectObjects(meshes, false)[0]
      if (hit) return hit.object.userData.id
    }
    return null
  }

  pointAt(x, y) {
    const facing = this.camera.getWorldDirection(new THREE.Vector3())
    const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(facing, this.orbitState.target)
    return (this.#ray(x, y).ray.intersectPlane(plane, new THREE.Vector3()) ?? this.orbitState.target).toArray()
  }

  /** Screen movement as millimetres, at the depth of the given parts. */
  shift(dx, dy, ids) {
    const facing = this.camera.getWorldDirection(new THREE.Vector3())
    const centre = this.project.bounds(ids).getCenter(new THREE.Vector3())
    const depth = Math.max(20, centre.sub(this.camera.position).dot(facing))
    const mm = (2 * depth * Math.tan((this.camera.fov * Math.PI) / 360)) / this.height
    return new THREE.Vector3(dx * mm, -dy * mm, 0).applyQuaternion(this.camera.quaternion)
  }

  turn(dx, dy) {
    const up = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), dx * 0.008)
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(this.camera.quaternion)
    return up.multiply(new THREE.Quaternion().setFromAxisAngle(right, dy * 0.008))
  }

  orbit(dx, dy) {
    const s = this.orbitState
    s.yaw -= dx * 0.005
    s.pitch = Math.min(1.5, Math.max(-0.2, s.pitch + dy * 0.005))
  }

  zoom(factor) {
    this.goal.distance = Math.min(2500, Math.max(60, this.goal.distance * factor))
  }

  /** Look at these parts. */
  focus(ids) {
    this.project.bounds(ids).getCenter(this.goal.target)
  }

  /** Where parts appear on screen, as a rectangle in pixels. */
  #onScreen(ids) {
    const { min, max } = this.project.bounds(ids)
    const rect = new THREE.Box2()
    for (let i = 0; i < 8; i++) {
      const p = new THREE.Vector3(i & 1 ? max.x : min.x, i & 2 ? max.y : min.y, i & 4 ? max.z : min.z).project(this.camera)
      rect.expandByPoint(new THREE.Vector2(((p.x + 1) / 2) * this.width, ((1 - p.y) / 2) * this.height))
    }
    return rect
  }

  meet(a, b) {
    return this.#onScreen(a).intersectsBox(this.#onScreen(b))
  }

  /** The move that brings `b` to the same depth as `a` without shifting it on screen. */
  level(a, b) {
    const facing = this.camera.getWorldDirection(new THREE.Vector3())
    const from = (ids) => this.project.bounds(ids).getCenter(new THREE.Vector3()).sub(this.camera.position)
    const ray = from(b)
    return ray.multiplyScalar(from(a).dot(facing) / Math.max(1, ray.dot(facing)) - 1)
  }

  /** Bring everything into view. */
  frame(ids = this.project.parts.map((p) => p.id)) {
    if (!ids.length) return
    const box = this.project.bounds(ids)
    box.getCenter(this.goal.target)
    this.goal.distance = Math.min(2500, Math.max(160, box.getSize(new THREE.Vector3()).length() * 2.2))
  }

  explodedBy(id) {
    const part = this.project.parts.find((p) => p.id === id)
    return this.apart.get(part?.group)?.amount ?? 0
  }

  /** How far hands must separate, in pixels, to pull something fully apart. */
  pullDistance() {
    return this.width * 0.28
  }

  explode(ids, amount) {
    const parts = this.project.get(ids)
    if (parts.length < 2) return
    const { group } = parts[0]
    if (!this.apart.has(group)) this.apart.set(group, { amount: 0, shown: 0, offsets: this.#directions(parts) })
    this.apart.get(group).amount = Math.min(1, Math.max(0, amount))
  }

  /** Fixed when pulling apart begins, so moving one loose part does not shift the others. */
  #directions(parts) {
    const box = this.project.bounds(parts.map((p) => p.id))
    const centre = box.getCenter(new THREE.Vector3())
    const size = box.getSize(new THREE.Vector3()).length()
    const outward = parts.map((p) => new THREE.Vector3().fromArray(p.position).sub(centre))
    // Parts stacked around the middle are spread upwards in order, so none stay hidden inside.
    const stacked = parts
      .map((p, i) => ({ i, y: p.position[1], flat: Math.hypot(outward[i].x, outward[i].z) }))
      .filter((s) => s.flat < size * 0.08)
      .sort((a, b) => a.y - b.y)
    const rank = new Map(stacked.map((s, n) => [s.i, stacked.length > 1 ? n / (stacked.length - 1) - 0.5 : 0]))
    const offsets = parts.map((p, i) => {
      const lift = rank.has(i) ? rank.get(i) * size * 0.6 : 0
      const out = outward[i]
      return new THREE.Vector3(out.x * 0.9, out.y * 0.3 + lift, out.z * 0.9)
    })
    // Raise the whole spread if its lowest part would sink through the floor.
    const lowest = Math.min(...parts.map((p, i) => this.project.bounds([p.id]).min.y + offsets[i].y))
    const raise = Math.max(0, Math.min(box.min.y, 0) - lowest)
    return new Map(parts.map((p, i) => [p.id, offsets[i].setY(offsets[i].y + raise)]))
  }
}
