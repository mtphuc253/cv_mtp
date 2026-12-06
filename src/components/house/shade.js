import { BufferAttribute, Color, Vector3 } from "three"

// The house is meant to be baked, so nothing here is lit by real lights. Until the Blender bake exists,
// the greybox and the capybara fake a soft "baked" look by shading each vertex from its normal.
const LIGHT = new Vector3(-0.35, 0.85, 0.45).normalize()

export function bakeShade(geometry, hex, { ambient = 0.62, strength = 0.42 } = {}) {
  const base = new Color(hex)
  const normal = geometry.attributes.normal
  const colors = new Float32Array(normal.count * 3)
  for (let i = 0; i < normal.count; i++) {
    const d = normal.getX(i) * LIGHT.x + normal.getY(i) * LIGHT.y + normal.getZ(i) * LIGHT.z
    const k = ambient + strength * (d * 0.5 + 0.5)
    colors[i * 3] = base.r * k
    colors[i * 3 + 1] = base.g * k
    colors[i * 3 + 2] = base.b * k
  }
  geometry.setAttribute("color", new BufferAttribute(colors, 3))
  return geometry
}
