// Where the camera stands for each thing you can open, and where a book is held to be read. Pure maths, shared
// by the camera rig and the book animation so both agree on the same poses.

import { Matrix4, Quaternion, Vector3 } from "three"

export const FOV = 24 // vertical, degrees
export const TAN_HALF = Math.tan((FOV * Math.PI) / 360)

const v3 = (a) => new Vector3(a[0], a[1], a[2])

// Square on to a screen: the camera sits on the screen's normal, its up along the screen's edge, so the screen
// projects to an axis-aligned rectangle and a flat web page laid over it lines up exactly. `fill` is how much of
// the viewport the screen takes (by its limiting side).
export function screenPose(corners, aspect, fill = 0.9) {
  const [bl, br, , tl] = corners.map(v3)
  const right = br.clone().sub(bl)
  const up = tl.clone().sub(bl)
  const W = right.length()
  const H = up.length()
  right.normalize()
  up.normalize()
  const normal = new Vector3().crossVectors(right, up).normalize() // out of the screen, towards the viewer
  const centre = corners.map(v3).reduce((a, b) => a.add(b), new Vector3()).multiplyScalar(0.25)
  const dist = Math.max(W / (fill * 2 * TAN_HALF * aspect), H / (fill * 2 * TAN_HALF))
  return { pos: centre.clone().addScaledVector(normal, dist), target: centre, up }
}

// Standing in front of a hero book: a shelf book is seen spine on, the desk book from the chair, a little above.
export function bookPose(book) {
  const c = v3(book.centre)
  const n = v3(book.n)
  if (Math.abs(n.y) > 0.7) {
    // lying on the desk, cover up
    return { pos: c.clone().add(new Vector3(0.02, 0.72, 0.5)), target: c.clone().add(new Vector3(0, 0.02, 0.04)), up: new Vector3(0, 1, 0) }
  }
  const out = v3(book.u).negate() // the spine faces out of the shelf
  return { pos: c.clone().addScaledVector(out, 1.15).add(new Vector3(0, 0.1, 0)), target: c.clone().add(new Vector3(0, 0.02, 0)), up: new Vector3(0, 1, 0) }
}

// Held up in front of that camera, opened flat and facing it. Returns where the spine goes (`spine`, the centre of
// the open spread), the book's orientation (x = towards the fore-edge, y = up, z = towards the camera) and the
// camera's right vector. On a portrait phone the spread is wider than the screen: it is sized by height and the
// page shows one leaf at a time.
export function readingPose(book, aspect) {
  const cam = bookPose(book)
  const [W, H] = book.size
  const fwd = cam.target.clone().sub(cam.pos).normalize()
  const right = new Vector3().crossVectors(fwd, cam.up).normalize()
  const up = new Vector3().crossVectors(right, fwd).normalize()
  const single = aspect < 0.95
  const byHeight = H / (0.8 * 2 * TAN_HALF)
  const dist = single ? byHeight : Math.max(byHeight, (2 * W) / (0.9 * 2 * TAN_HALF * aspect))
  const spine = cam.pos.clone().addScaledVector(fwd, dist)
  const quaternion = new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(right, up, fwd.clone().negate()))
  return { spine, quaternion, right, single }
}

// The book's own frame on the shelf: x = u (spine to fore-edge), y = v (up the spine), z = n (front cover), with
// the origin on the spine's outer face, half way up.
export function shelfPose(book) {
  const u = v3(book.u)
  const quaternion = new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(u, v3(book.v), v3(book.n)))
  const origin = v3(book.centre).addScaledVector(u, -book.size[0] / 2)
  return { origin, quaternion }
}

export const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2)
export const easeOut = (t) => 1 - Math.pow(1 - t, 3)
export const clamp01 = (t) => Math.min(1, Math.max(0, t))
