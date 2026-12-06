// The office's surfaces: a real albedo texture (UV0, tiled at real-world scale, so it stays sharp up close)
// multiplied by light baked in Blender: a day bake, a night bake and one bake per lamp group. Large surfaces read
// the light from lightmaps (UV1); small and densely built things (plants, books, desk clutter) carry it in their
// vertices (_vl_day, _vl_night, _vl_lamps, stored square-rooted). The lighting controls only change a few shared
// uniforms, so switching the lamps or the time of day is free.

import { Color, DataTexture, DoubleSide, RepeatWrapping, ShaderMaterial, SRGBColorSpace, Vector3, Vector4 } from "three"

// Khronos PBR Neutral, the same curve the Blender previews use: colours stay true until the highlights.
const NEUTRAL = /* glsl */ `
  vec3 neutral(vec3 c) {
    const float start = 0.76;
    const float desat = 0.15;
    float x = min(c.r, min(c.g, c.b));
    float offset = x < 0.08 ? x - 6.25 * x * x : 0.04;
    c -= offset;
    float peak = max(c.r, max(c.g, c.b));
    if (peak < start) return c;
    const float d = 1.0 - start;
    float newPeak = 1.0 - d * d / (peak + d - start);
    c *= newPeak / peak;
    float g = 1.0 - 1.0 / (desat * (peak - newPeak) + 1.0);
    return mix(c, vec3(newPeak), g);
  }
`

const vertexShader = /* glsl */ `
  #ifdef VERTEX_LIT
    attribute vec3 _vl_day;
    attribute vec3 _vl_night;
    attribute vec3 _vl_lamps;
    varying vec3 vDay;
    varying vec3 vNight;
    varying vec3 vLamps;
    varying float vLamp3;
    #ifdef HAS_LAMPS2
      attribute vec3 _vl_lamps2;
    #endif
  #else
    #ifndef USE_UV1
      attribute vec2 uv1;
    #endif
    varying vec2 vUv1;
  #endif
  varying vec2 vUv;
  varying vec3 vNormal;
  varying vec3 vView;
  void main() {
    vUv = uv;
    #ifdef VERTEX_LIT
      vDay = _vl_day * _vl_day;
      vNight = _vl_night * _vl_night;
      vLamps = _vl_lamps * _vl_lamps;
      #ifdef HAS_LAMPS2
        vLamp3 = _vl_lamps2.x * _vl_lamps2.x;
      #else
        vLamp3 = 0.0;
      #endif
    #else
      vUv1 = uv1;
    #endif
    vec4 world = modelMatrix * vec4(position, 1.0);
    vNormal = normalize(mat3(modelMatrix) * normal);
    vView = cameraPosition - world.xyz;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`

const fragmentShader = /* glsl */ `
  uniform sampler2D map;
  uniform vec3 uMul;
  uniform vec3 uAdd;
  uniform vec3 uColor;
  uniform sampler2D lmDay;
  uniform sampler2D lmNight;
  uniform sampler2D lmLamp0;
  uniform sampler2D lmLamp1;
  uniform sampler2D lmLamp2;
  uniform sampler2D lmLamp3;
  uniform vec2 uScaleDN;
  uniform vec4 uScaleLamps;
  uniform float uNightMix;
  uniform vec3 uDayTint;
  uniform vec3 uLamp0;
  uniform vec3 uLamp1;
  uniform vec3 uLamp2;
  uniform vec3 uLamp3;
  uniform float uExposure;
  uniform float uCapLevel;
  uniform float uSpec;
  uniform vec3 uEnvUp;
  uniform vec3 uEmit;
  uniform float uFade;
  varying vec2 vUv;
  #ifdef VERTEX_LIT
    varying vec3 vDay;
    varying vec3 vNight;
    varying vec3 vLamps;
    varying float vLamp3;
  #else
    varying vec2 vUv1;
  #endif
  varying vec3 vNormal;
  varying vec3 vView;
  ${NEUTRAL}

  void main() {
    #ifdef USE_MAP
      vec4 t = texture2D(map, vUv);
      #ifdef USE_CUTOUT
        if (t.a < 0.5) discard;
      #endif
      vec3 albedo = t.rgb * uMul + uAdd;
    #else
      vec3 albedo = uColor;
    #endif

    #ifdef IS_CAP
      // the cut tops of the walls: flat, unlit, a little darker at night
      vec3 col = albedo * uCapLevel;
    #else
      #ifdef VERTEX_LIT
        vec3 day = vDay * uScaleDN.x * uDayTint;
        vec3 night = vNight * uScaleDN.y;
        vec4 lamps = vec4(vLamps, vLamp3) * uScaleLamps;
      #else
        vec3 day = texture2D(lmDay, vUv1).rgb * uScaleDN.x * uDayTint;
        vec3 night = texture2D(lmNight, vUv1).rgb * uScaleDN.y;
        vec4 lamps = vec4(texture2D(lmLamp0, vUv1).r, texture2D(lmLamp1, vUv1).r, texture2D(lmLamp2, vUv1).r, texture2D(lmLamp3, vUv1).r) * uScaleLamps;
      #endif
      vec3 light = mix(day, night, uNightMix);
      light += lamps.x * uLamp0 + lamps.y * uLamp1 + lamps.z * uLamp2 + lamps.w * uLamp3;
      vec3 col = albedo * light;

      // A cheap reflection: varnish, glass and screens pick up the room's brightness, more at grazing angles and
      // more from above (the window and the lit room) than from the floor.
      if (uSpec > 0.0) {
        vec3 n = normalize(vNormal);
        if (!gl_FrontFacing) n = -n;
        vec3 v = normalize(vView);
        float ndv = max(dot(n, v), 0.0);
        float fres = 0.04 + 0.96 * pow(1.0 - ndv, 5.0);
        vec3 r = reflect(-v, n);
        float lum = dot(light, vec3(0.2126, 0.7152, 0.0722));
        vec3 env = mix(vec3(lum * 0.35), uEnvUp * (0.25 + lum), smoothstep(-0.3, 0.7, r.y));
        col += env * fres * uSpec;
      }
      col += uEmit;
    #endif

    gl_FragColor = vec4(neutral(col * uExposure), uFade);
    #include <colorspace_fragment>
  }
`

// Uniforms every surface shares: the lighting controls write here once a frame.
export function createSharedLighting(textures, lightmaps, exposure) {
  const prep = (t) => {
    t.flipY = false
    t.colorSpace = SRGBColorSpace
    t.anisotropy = 4
    t.needsUpdate = true
    return t
  }
  const [day, night, ...lamps] = textures.map(prep)
  // a bake from before the desk lamp had its own group has three lamp lightmaps: the fourth lights nothing
  const black = new DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1)
  black.needsUpdate = true
  const scales = [0, 1, 2, 3].map((i) => lightmaps.lamps[i]?.scale ?? 0)
  return {
    lmDay: { value: day },
    lmNight: { value: night },
    lmLamp0: { value: lamps[0] },
    lmLamp1: { value: lamps[1] },
    lmLamp2: { value: lamps[2] },
    lmLamp3: { value: lamps[3] ?? black },
    uScaleDN: { value: [lightmaps.day.scale, lightmaps.night.scale] },
    uScaleLamps: { value: new Vector4(...scales) },
    uNightMix: { value: 0 },
    uDayTint: { value: new Color(1, 1, 1) },
    uLamp0: { value: new Color(0, 0, 0) },
    uLamp1: { value: new Color(0, 0, 0) },
    uLamp2: { value: new Color(0, 0, 0) },
    uLamp3: { value: new Color(0, 0, 0) },
    uExposure: { value: exposure },
    uCapLevel: { value: 1 },
    uEnvUp: { value: new Color("#dfe7ef") },
    uPropLight: { value: new Color(1, 1, 1) },
  }
}

// Things that move (the book in your hands) can't use the bake. They get a soft key light from the camera's
// upper left plus a fill, scaled by `uPropLight` (how bright the room is right now), and go through the same
// exposure and tone curve as the room so they sit in it.
const propVertex = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vNormal;
  void main() {
    vUv = uv;
    vNormal = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0);
  }
`

const propFragment = /* glsl */ `
  uniform sampler2D map;
  uniform vec3 uMul;
  uniform vec3 uAdd;
  uniform vec3 uColor;
  uniform vec3 uKeyDir;
  uniform vec3 uPropLight;
  uniform float uExposure;
  uniform float uGlow;
  varying vec2 vUv;
  varying vec3 vNormal;
  ${NEUTRAL}
  void main() {
    #ifdef USE_MAP
      vec4 t = texture2D(map, vUv);
      #ifdef USE_ALPHA_MAP
        if (t.a < 0.5) discard;
      #endif
      vec3 albedo = t.rgb * uMul + uAdd;
    #else
      vec3 albedo = uColor;
    #endif
    vec3 n = normalize(vNormal);
    if (!gl_FrontFacing) n = -n;
    float key = max(dot(n, normalize(uKeyDir)), 0.0);
    float sky = 0.5 + 0.5 * n.y;
    vec3 col = albedo * uPropLight * (0.42 + 0.5 * key + 0.18 * sky);
    // picked out (the one you'd open): lit up warmly, as if a light found it
    col = col * (1.0 + 0.55 * uGlow) + vec3(0.16, 0.11, 0.04) * uGlow;
    gl_FragColor = vec4(neutral(col * uExposure), 1.0);
    #include <colorspace_fragment>
  }
`

export function createPropMaterial({ map = null, mul = [1, 1, 1], add = [0, 0, 0], color = [0.6, 0.6, 0.6], alpha = false, shared, glow = null }) {
  const defines = {}
  if (map) defines.USE_MAP = ""
  if (alpha) defines.USE_ALPHA_MAP = ""
  return new ShaderMaterial({
    uniforms: {
      map: { value: map },
      uMul: { value: new Vector3(...mul) },
      uAdd: { value: new Vector3(...add) },
      uColor: { value: new Color().setRGB(...color) },
      uKeyDir: { value: new Vector3(-0.4, 0.7, 0.6) },
      uPropLight: shared.uPropLight,
      uExposure: shared.uExposure,
      uGlow: glow ?? { value: 0 },
    },
    defines,
    vertexShader: propVertex,
    fragmentShader: propFragment,
    transparent: alpha,
  })
}

export function prepareAlbedo(texture) {
  texture.flipY = false
  texture.colorSpace = SRGBColorSpace
  texture.wrapS = texture.wrapT = RepeatWrapping
  texture.anisotropy = 8
  texture.needsUpdate = true
  return texture
}

// One material per entry of the manifest written by tools/house/build_office.py, in a lightmapped and a
// vertex-lit flavour (the same material can sit on both meshes).
export function createOfficeMaterial(spec, shared, map, { vertexLit = false, lamps2 = false } = {}) {
  const defines = {}
  if (lamps2) defines.HAS_LAMPS2 = ""
  if (map) defines.USE_MAP = ""
  if (spec.alphaTest) defines.USE_CUTOUT = ""
  if (spec.kind === "cap") defines.IS_CAP = ""
  if (vertexLit) defines.VERTEX_LIT = ""
  const material = new ShaderMaterial({
    uniforms: {
      ...shared,
      map: { value: map ?? null },
      uMul: { value: new Vector3(...(spec.mul ?? [1, 1, 1])) },
      uAdd: { value: new Vector3(...(spec.add ?? [0, 0, 0])) },
      uColor: { value: new Color().setRGB(...(spec.color ?? [0.6, 0.6, 0.6])) },
      uSpec: { value: spec.spec ?? 0 },
      uEmit: { value: new Color(0, 0, 0) },
      uFade: { value: 1 },
    },
    defines,
    vertexShader,
    fragmentShader,
  })
  // leaves are single cards, seen from both sides
  if (spec.alphaTest) material.side = DoubleSide
  material.userData.spec = spec
  return material
}
