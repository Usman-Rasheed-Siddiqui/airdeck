// Turn a project into real 3D files.
import { BufferAttribute, BufferGeometry, Color, Group, Matrix4, Mesh, MeshStandardMaterial, Quaternion, Vector3 } from 'three'
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js'
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js'
import { loadSolids, solids, unitSolid } from './shapes.js'

const placed = (p) =>
  unitSolid(p.shape).transform(
    new Matrix4().compose(
      new Vector3().fromArray(p.position),
      new Quaternion().fromArray(p.quaternion),
      new Vector3().fromArray(p.size),
    ).elements,
  )

async function withSolids(parts, use) {
  const { Manifold } = await loadSolids()
  const temporary = []
  const keep = (m) => (temporary.push(m), m)
  try {
    if (!parts.some((p) => !p.hole)) throw new Error('Add at least one solid part first.')
    const holes = parts.filter((p) => p.hole).map((p) => keep(placed(p)))
    const cut = holes.length ? keep(Manifold.union(holes)) : null
    const carve = (m) => (cut ? keep(m.subtract(cut)) : m)
    return await use({ Manifold, keep, carve })
  } finally {
    for (const m of temporary) m.delete()
  }
}

/** Volume in cubic millimetres shared by two sets of parts, ignoring holes. */
export function overlap(a, b) {
  const { Manifold } = solids()
  const made = []
  const keep = (m) => (made.push(m), m)
  const fuse = (parts) => keep(Manifold.union(parts.filter((p) => !p.hole).map((p) => keep(placed(p)))))
  try {
    if ([a, b].some((parts) => parts.every((p) => p.hole))) return Infinity // a hole joins anywhere
    return keep(fuse(a).intersect(fuse(b))).volume()
  } finally {
    for (const m of made) m.delete()
  }
}

/** One fused, watertight solid as binary STL: millimetres, Z up, resting on the print bed. */
export function toSTL(parts) {
  return withSolids(parts, ({ Manifold, keep, carve }) => {
    const solid = carve(keep(Manifold.union(parts.filter((p) => !p.hole).map((p) => keep(placed(p))))))
    if (solid.isEmpty()) throw new Error('The holes remove everything. Nothing is left to export.')
    const upright = keep(solid.rotate([90, 0, 0]))
    const { min, max } = upright.boundingBox()
    const onBed = keep(upright.translate([-(min[0] + max[0]) / 2, -(min[1] + max[1]) / 2, -min[2]]))
    const pieces = onBed.decompose().map(keep)
    return {
      data: writeSTL(onBed.getMesh()),
      size: max.map((v, i) => v - min[i]),
      volume: onBed.volume(),
      pieces: pieces.length,
    }
  })
}

/** Every part kept separate, with its name and colour. GLB files are in metres. */
export function toGLB(parts) {
  return withSolids(parts, async ({ keep, carve }) => {
    const root = new Group()
    root.scale.setScalar(0.001)
    for (const p of parts.filter((q) => !q.hole)) {
      const solid = carve(keep(placed(p)))
      if (solid.isEmpty()) continue
      const material = new MeshStandardMaterial({ color: new Color(p.color), metalness: 0.3, roughness: 0.5 })
      const mesh = new Mesh(toGeometry(solid), material)
      mesh.name = p.name
      root.add(mesh)
    }
    if (!root.children.length) throw new Error('The holes remove everything. Nothing is left to export.')
    root.updateMatrixWorld(true)
    return new GLTFExporter().parseAsync(root, { binary: true })
  })
}

export function toGeometry(solid) {
  const { vertProperties, triVerts, numProp } = solid.getMesh()
  const positions = new Float32Array((vertProperties.length / numProp) * 3)
  for (let i = 0; i < positions.length / 3; i++) {
    positions.set(vertProperties.subarray(i * numProp, i * numProp + 3), i * 3)
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(positions, 3))
  geometry.setIndex(new BufferAttribute(new Uint32Array(triVerts), 1))
  return toCreasedNormals(geometry, Math.PI / 6)
}

function writeSTL({ vertProperties, triVerts, numProp }) {
  const count = triVerts.length / 3
  const view = new DataView(new ArrayBuffer(84 + count * 50))
  view.setUint32(80, count, true)
  const corner = (i) => new Vector3().fromArray(vertProperties, triVerts[i] * numProp)
  let at = 84
  for (let t = 0; t < count; t++) {
    const [a, b, c] = [corner(t * 3), corner(t * 3 + 1), corner(t * 3 + 2)]
    const normal = b.clone().sub(a).cross(c.clone().sub(a)).normalize()
    for (const v of [normal, a, b, c]) {
      for (const n of v.toArray()) {
        view.setFloat32(at, n, true)
        at += 4
      }
    }
    at += 2 // unused attribute bytes
  }
  return view.buffer
}
