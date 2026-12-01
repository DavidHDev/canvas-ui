import { getCanvasPixelRatio, createCanvasResizeObserver } from "../canvas-viewport";
import { isHtmlInCanvasBlocked, prepareHtmlInCanvas, drawHtmlInCanvas } from "../html-in-canvas";
import { createRectCache } from "../rect-cache";
import {
  effect as gpuEffect,
  frame as gpuFrame,
  init,
  sampler,
  surface,
  target,
  type Effect,
  type Gpu,
  type Surface,
  type Target,
  type Texture,
} from "vgpu";
import { resolveOptions } from "../options";

export type ForceFieldShape = "hexagon" | "triangle" | "square";

export type ForceFieldLayer = "page" | "background" | "foreground";

export interface ForceFieldOptions {
  /** "page" draws the live content into the field so shockwaves can bend it (html-in-canvas; elsewhere it falls back to "foreground"). "background" sits behind the content, "foreground" over it. */
  layer?: ForceFieldLayer;
  /** Cell shape of the lattice. */
  shape?: ForceFieldShape;
  /** Field color as [r, g, b] in the 0 to 1 range. */
  color?: [number, number, number];
  /** Overall strength of the field (0 to 1). */
  intensity?: number;
  /** Cells across the shorter side (4 to 80). */
  cellScale?: number;
  /** How clear the middle stays. 0 spreads the field evenly, 1 keeps it to the edges (0 to 1). */
  vignette?: number;
  /** Visibility of the lattice lines at rest (0 to 1). */
  lattice?: number;
  /** Energy drifting through the cells, with a pulse running out to the rim now and then (0 to 1). */
  flow?: number;
  /** Cells flashing on at random (0 to 1). */
  flicker?: number;
  /** Glow along the edges of the element (0 to 1). */
  edgeGlow?: number;
  /** Cells charge up as the cursor crosses them, then fade back (0 to 1). */
  charge?: number;
  /** Reach of the cursor in CSS pixels (40 to 600). */
  chargeRadius?: number;
  /** Brightness of click shockwaves (0 to 1). */
  ripple?: number;
  /** Shockwave speed multiplier. */
  rippleSpeed?: number;
  /** How far shockwaves bend the page, with layer "page" (0 to 1). */
  refraction?: number;
  /** Color fringe where the page bends (0 to 1). */
  aberration?: number;
  /** Soft glow around bright energy (0 to 1). */
  bloom?: number;
  /** 1 is fully there, 0 burns the field away through noise. */
  reveal?: number;
  /** Animation speed multiplier. */
  speed?: number;
  /** Send a shockwave on click. */
  clickRipples?: boolean;
  /** Called with the impact position in CSS pixels after each click. */
  onHit?: ((x: number, y: number) => void) | null;
}

export interface ForceFieldElements {
  output: HTMLCanvasElement;
  source?: HTMLCanvasElement | null;
  content?: HTMLElement | null;
}

export interface ForceFieldInstance {
  setOptions: (options: ForceFieldOptions) => void;
  impact: (x: number, y: number) => void;
  resize: () => void;
  destroy: () => void;
}

const MAX_HITS = 10;
const TRAIL = 16;
const TRAIL_LIFE = 1.6;
const PARALLAX = 0.15;
const MIPS = 4;

const DEFAULTS: Required<Omit<ForceFieldOptions, "onHit">> & {
  onHit: ((x: number, y: number) => void) | null;
} = {
  layer: "page",
  shape: "hexagon",
  color: [0.15, 0.68, 1],
  intensity: 0.7,
  cellScale: 16,
  vignette: 0.85,
  lattice: 0.4,
  flow: 0.5,
  flicker: 0.4,
  edgeGlow: 0.4,
  charge: 0.6,
  chargeRadius: 140,
  ripple: 0.6,
  rippleSpeed: 1,
  refraction: 0.5,
  aberration: 0.3,
  bloom: 0.5,
  reveal: 1,
  speed: 1,
  clickRipples: true,
  onHit: null,
};

type PaintableCanvas = HTMLCanvasElement & {
  onpaint?: (() => void) | null;
  requestPaint?: () => void;
};

type ElementImageContext = CanvasRenderingContext2D & {
  drawElementImage?: (element: Element, x: number, y: number) => void;
};

// The field math runs in the WebGL engine's frame: y measured up from the
// bottom, so pointer, trail, hit and shader coordinates all agree. WebGPU's
// @builtin(position) is top-origin, so the field pass flips it into that frame
// (`resolution.y - position.y`). Texture reads use vgpu's top-origin uv as is.
const FIELD_SHADER = `
struct FieldParams {
  trail: array<vec4f, 16>,
  hits: array<vec4f, 10>,
  color: vec3f,
  intensity: f32,
  mouse: vec3f,
  hasContent: f32,
  resolution: vec2f,
  dpr: f32,
  time: f32,
  clock: f32,
  shape: f32,
  cellPx: f32,
  vignette: f32,
  lattice: f32,
  flow: f32,
  flicker: f32,
  edgeGlow: f32,
  charge: f32,
  chargeRadius: f32,
  ripple: f32,
  rippleDuration: f32,
  rippleReach: f32,
  refraction: f32,
  aberration: f32,
  reveal: f32,
  light: f32,
  scroll: f32,
}

struct FieldOut {
  @location(0) color: vec4f,
  @location(1) emission: vec4f,
}

@group(0) @binding(0) var<uniform> params: FieldParams;
@group(0) @binding(1) var uContent: texture_2d<f32>;
@group(0) @binding(2) var uSampler: sampler;

fn mod289v3(x: vec3f) -> vec3f { return x - floor(x * (1.0 / 289.0)) * 289.0; }
fn mod289v4(x: vec4f) -> vec4f { return x - floor(x * (1.0 / 289.0)) * 289.0; }
fn permute(x: vec4f) -> vec4f { return mod289v4(((x * 34.0) + 1.0) * x); }
fn taylorInvSqrt(r: vec4f) -> vec4f { return 1.79284291400159 - 0.85373472095314 * r; }

fn snoise(v: vec3f) -> f32 {
  let C = vec2f(1.0 / 6.0, 1.0 / 3.0);
  let D = vec4f(0.0, 0.5, 1.0, 2.0);
  var i = floor(v + dot(v, C.yyy));
  let x0 = v - i + dot(i, C.xxx);
  let g = step(x0.yzx, x0.xyz);
  let l = 1.0 - g;
  let i1 = min(g.xyz, l.zxy);
  let i2 = max(g.xyz, l.zxy);
  let x1 = x0 - i1 + C.xxx;
  let x2 = x0 - i2 + C.yyy;
  let x3 = x0 - D.yyy;
  i = mod289v3(i);
  let p = permute(permute(permute(
    i.z + vec4f(0.0, i1.z, i2.z, 1.0))
    + i.y + vec4f(0.0, i1.y, i2.y, 1.0))
    + i.x + vec4f(0.0, i1.x, i2.x, 1.0));
  let n_ = 0.142857142857;
  let ns = n_ * D.wyz - D.xzx;
  let j = p - 49.0 * floor(p * ns.z * ns.z);
  let x_ = floor(j * ns.z);
  let y_ = floor(j - 7.0 * x_);
  let x = x_ * ns.x + ns.yyyy;
  let y = y_ * ns.x + ns.yyyy;
  let h = 1.0 - abs(x) - abs(y);
  let b0 = vec4f(x.xy, y.xy);
  let b1 = vec4f(x.zw, y.zw);
  let s0 = floor(b0) * 2.0 + 1.0;
  let s1 = floor(b1) * 2.0 + 1.0;
  let sh = -step(h, vec4f(0.0));
  let a0 = b0.xzyw + s0.xzyw * sh.xxyy;
  let a1 = b1.xzyw + s1.xzyw * sh.zzww;
  var p0 = vec3f(a0.xy, h.x);
  var p1 = vec3f(a0.zw, h.y);
  var p2 = vec3f(a1.xy, h.z);
  var p3 = vec3f(a1.zw, h.w);
  let norm = taylorInvSqrt(vec4f(dot(p0, p0), dot(p1, p1), dot(p2, p2), dot(p3, p3)));
  p0 *= norm.x;
  p1 *= norm.y;
  p2 *= norm.z;
  p3 *= norm.w;
  var m = max(0.6 - vec4f(dot(x0, x0), dot(x1, x1), dot(x2, x2), dot(x3, x3)), vec4f(0.0));
  m = m * m;
  return 42.0 * dot(m * m, vec4f(dot(p0, x0), dot(p1, x1), dot(p2, x2), dot(p3, x3)));
}

fn hash21(pIn: vec2f) -> f32 {
  var p = fract(pIn * vec2f(234.34, 435.345));
  p += dot(p, p + 34.23);
  return fract(p.x * p.y);
}

// each cell returns (distance metric, metric at the edge, cell center) in
// lattice units, so whole cells can light up together
fn hexCell(p: vec2f) -> vec4f {
  let s = vec2f(1.0, 1.7320508);
  let hC = floor(vec4f(p, p - vec2f(0.5, 1.0)) / s.xyxy) + 0.5;
  let h = vec4f(p - hC.xy * s, p - (hC.zw + 0.5) * s);
  let first = dot(h.xy, h.xy) < dot(h.zw, h.zw);
  let local = select(h.zw, h.xy, first);
  let cell = abs(local);
  let d = max(dot(cell, s * 0.5), cell.x);
  return vec4f(d, 0.5, p - local);
}

fn triCell(p: vec2f) -> vec4f {
  let l = vec2f(p.x - p.y * 0.57735027, p.y * 1.15470054);
  let id = floor(l);
  let f = l - id;
  let upper = step(1.0, f.x + f.y);
  var w = vec2f(f.x + f.y * 0.5, f.y * 0.8660254);
  w = mix(w, vec2f(1.5, 0.8660254) - w, upper);
  let d = min(
    w.y,
    min(
      dot(w, vec2f(0.8660254, -0.5)),
      dot(w - vec2f(1.0, 0.0), vec2f(-0.8660254, -0.5))
    )
  );
  let c = id + mix(vec2f(1.0 / 3.0), vec2f(2.0 / 3.0), upper);
  return vec4f(0.2886751 - d, 0.2886751, vec2f(c.x + c.y * 0.5, c.y * 0.8660254));
}

fn squareCell(p: vec2f) -> vec4f {
  let f = fract(p) - 0.5;
  let a = abs(f);
  return vec4f(max(a.x, a.y), 0.5, p - f);
}

fn cellInfo(p: vec2f) -> vec4f {
  if (params.shape < 0.5) { return hexCell(p); }
  if (params.shape < 1.5) { return triCell(p); }
  return squareCell(p);
}

// rounded-rectangle radius: 0 in the middle, 1 at the edges
fn rimRadius(px: vec2f) -> f32 {
  var q = abs(px / params.resolution * 2.0 - 1.0);
  q = q * q;
  return sqrt(sqrt(q.x * q.x + q.y * q.y));
}

fn vignetteMask(r: f32) -> f32 {
  let m = smoothstep(0.32, 1.0, r);
  let c = 1.0 - params.vignette;
  return mix(c * sqrt(c), 1.0, m * m);
}

@fragment fn fs_main(@builtin(position) position: vec4f) -> FieldOut {
  let res = params.resolution;
  let dpr = params.dpr;
  let cellPx = params.cellPx;
  let frag = vec2f(position.x, res.y - position.y);
  let minAxis = min(res.x, res.y);

  let latticePx = frag - vec2f(0.0, params.scroll);
  let info = cellInfo(latticePx / cellPx);
  let edgePx = max(info.y - info.x, 0.0) * cellPx;
  let cellLat = info.zw;
  let centerPx = cellLat * cellPx + vec2f(0.0, params.scroll);
  let key = hash21(floor(cellLat * 3.0 + 0.5) + 0.37);

  let core = 1.0 - smoothstep(dpr * 0.45, dpr * 1.45, edgePx);
  let halo = exp(-edgePx / (dpr * 4.0));
  let bevel = exp(-edgePx / (cellPx * 0.16));

  let t = params.time;
  let breathe = snoise(vec3f(cellLat * 0.21, t * 0.11)) * 0.07;
  let rimCell = rimRadius(centerPx);
  let mCell = vignetteMask(rimCell + breathe);

  let drift = t * 0.05;
  let n1 = snoise(vec3f(cellLat * 0.15 + vec2f(drift, drift * 0.6), t * 0.09));
  let n2 = snoise(vec3f(cellLat * 0.36 - vec2f(drift * 0.7, 0.0) + 11.0, t * 0.16));
  var flowE = smoothstep(0.3, 0.9, (n1 * 0.65 + n2 * 0.35) * 0.5 + 0.5);
  flowE = flowE * flowE * params.flow;

  let front = fract(t / 6.5) * 1.5 - 0.15;
  let pulseD = (rimCell + breathe * 0.5 - front) / 0.045;
  // GLSL smoothstep(1.2, 0.85, front), written with ordered edges
  let pulse = exp(-pulseD * pulseD) * (1.0 - smoothstep(0.85, 1.2, front)) * params.flow;

  let slotT = t / 0.9 + key * 13.0;
  let slot = floor(slotT);
  let local = fract(slotT);
  let fire = step(1.0 - 0.07 * params.flicker, hash21(vec2f(key * 91.7, slot)));
  let flick = fire * smoothstep(0.0, 0.05, local) * exp(-local * 4.0);

  // lines and fills add up separately: dark pages glow with both, light
  // pages ink mostly the lines so the cells stay clean
  let lineE = params.lattice * mCell * 0.55 + flowE * 1.3 + pulse * 1.0 + flick * 1.6;
  let fillE = flowE * 0.16 + pulse * 0.06 + flick * 0.35;
  var lines = mCell * (core + halo * 0.2) * lineE;
  var fills = mCell * bevel * fillE;

  let bd = min(frag, res - frag) / dpr;
  var edge = 1.0 - (1.0 - exp(-bd.x / 60.0)) * (1.0 - exp(-bd.y / 60.0));
  edge *= params.edgeGlow * (0.8 + 0.2 * sin(t * 0.9));
  lines += edge * core * 0.35;
  fills += edge * (0.12 + bevel * 0.1);

  var chargeE = 0.0;
  for (var i = 0u; i < 16u; i++) {
    let tp = params.trail[i].xyz;
    let age = params.clock - tp.z;
    if (age < 0.0 || age > 1.6) { continue; }
    let d = distance(centerPx, tp.xy) / params.chargeRadius;
    chargeE = max(chargeE, exp(-d * d * 2.2) * exp(-age * 2.6));
  }
  let mdc = distance(centerPx, params.mouse.xy) / params.chargeRadius;
  chargeE = max(chargeE, exp(-mdc * mdc * 2.2) * params.mouse.z);
  let md = distance(frag, params.mouse.xy) / params.chargeRadius;
  let light = exp(-md * md * 1.4) * params.mouse.z;
  lines += ((core * 1.5 + halo * 0.4) * chargeE + core * light * 0.45) * params.charge;
  fills += (bevel * chargeE * 0.3 + light * 0.05) * params.charge;

  var push = vec2f(0.0);
  for (var i = 0u; i < 10u; i++) {
    let hit = params.hits[i];
    let ht = hit.z;
    let age = params.clock - ht;
    if (ht < -100.0 || age < 0.0 || age > params.rippleDuration) { continue; }
    let a = age / params.rippleDuration;
    let r = params.rippleReach * (1.0 - pow(1.0 - a, 2.6));
    let fade = pow(1.0 - a, 1.6);
    let w = cellPx * 0.8 + 12.0 * dpr;
    let dc = distance(centerPx, hit.xy);
    let bc = (dc - r) / w;
    let cellRing = exp(-bc * bc) * fade;
    let sparkle = step(dc, r) * exp(-(r - dc) / (cellPx * 2.5))
      * step(0.7, hash21(vec2f(key * 37.0, floor(params.clock * 14.0)))) * fade;
    let flare = exp(-pow(dc / (cellPx * 1.4), 2.0)) * exp(-age * 6.0);
    let toP = frag - hit.xy;
    let dp = length(toP);
    let bp = (dp - r) / (w * 0.7);
    let wave = exp(-bp * bp);
    let dirP = select(vec2f(0.0), toP / dp, dp > 0.5);
    push += dirP * (-bp * wave) * fade * smoothstep(0.0, w, r);
    lines += ((core + halo * 0.4) * (cellRing * 2.0 + sparkle * 1.4 + flare * 2.0)) * params.ripple;
    fills += (bevel * (cellRing * 0.4 + flare * 0.8 + sparkle * 0.35) + wave * fade * 0.3) * params.ripple;
  }

  let st = frag / minAxis;
  var revealMask = 1.0;
  var burn = 0.0;
  if (params.reveal < 0.999) {
    let n = snoise(vec3f(st * 3.5, 3.7)) * 0.5 + 0.5;
    let bw = 0.05;
    let gate = params.reveal * (1.0 + bw * 2.0) - bw;
    revealMask = 1.0 - smoothstep(gate - bw, gate, 1.0 - n);
    let lo = smoothstep(gate - bw, gate - bw * 0.2, 1.0 - n);
    let hi = smoothstep(gate - bw * 0.15, gate, 1.0 - n);
    burn = lo * (1.0 - hi) * step(0.001, params.reveal);
  }

  let gain = params.intensity * revealMask;
  let e = (lines + fills) * gain;

  // top-origin uv, so the GL engine's 1.0 - vUv.y flip is dropped; the push
  // offset still lives in the bottom-origin frame, hence the y sign flip
  let uv = position.xy / res;
  var content = vec4f(0.0);
  if (params.hasContent > 0.5) {
    let offset = push * params.refraction * revealMask;
    let base = clamp(uv - offset / res * vec2f(1.0, -1.0), vec2f(0.0), vec2f(1.0));
    content = textureSampleLevel(uContent, uSampler, base, 0.0);
    let ab = params.aberration * min(length(offset) / dpr, 10.0) / 10.0;
    if (ab > 0.01) {
      let ao = normalize(offset + 1e-5) * ab * 2.5 * dpr / res * vec2f(1.0, -1.0);
      content.r = textureSampleLevel(uContent, uSampler, clamp(base - ao, vec2f(0.0), vec2f(1.0)), 0.0).r;
      content.b = textureSampleLevel(uContent, uSampler, clamp(base + ao, vec2f(0.0), vec2f(1.0)), 0.0).b;
    }
  }

  let color = params.color;
  let hot = color * e + max(e - 0.75, 0.0) * 0.45 * (color + 0.5) + (color + 0.4) * burn * 2.0;
  let glow = hot / (1.0 + 0.5 * max(max(hot.r, hot.g), hot.b));
  let glowA = clamp(max(max(glow.r, glow.g), glow.b), 0.0, 1.0);
  let darkCol = content.rgb + glow;
  let darkA = max(content.a, glowA);

  let ink = pow(color, vec3f(1.5)) * 0.85;
  let inkA = clamp((lines * 0.8 + fills * 0.4) * gain + burn, 0.0, 0.9);
  let lightCol = content.rgb * (1.0 - inkA) + ink * inkA;
  let lightA = content.a * (1.0 - inkA) + inkA;

  let darkMix = clamp((1.0 - params.light) * 1.4 - 0.2, 0.0, 1.0);
  let alpha = mix(lightA, darkA, darkMix);
  let col = min(mix(lightCol, darkCol, darkMix), vec3f(alpha));
  var out: FieldOut;
  out.color = vec4f(col, alpha);
  out.emission = vec4f(hot, 1.0);
  return out;
}`;

const BRIGHT_SHADER = `
struct BrightParams {
  threshold: f32,
}

@group(0) @binding(0) var<uniform> params: BrightParams;
@group(0) @binding(1) var uScene: texture_2d<f32>;
@group(0) @binding(2) var uSampler: sampler;

@fragment fn fs_main(@location(0) uv: vec2f) -> @location(0) vec4f {
  let c = textureSampleLevel(uScene, uSampler, uv, 0.0);
  let lum = dot(c.rgb, vec3f(0.2126, 0.7152, 0.0722));
  let gate = smoothstep(params.threshold, params.threshold + 0.25, lum);
  return vec4f(c.rgb * gate, 1.0);
}`;

// The blur passes read their texel size from the source texture instead of a
// uniform: one effect encodes all four levels inside a single frame, and
// set() writes uniforms immediately, so every level would see the last value.
const KAWASE_DOWN_SHADER = `
@group(0) @binding(0) var uScene: texture_2d<f32>;
@group(0) @binding(1) var uSampler: sampler;

@fragment fn fs_main(@location(0) uv: vec2f) -> @location(0) vec4f {
  let o = 0.5 / vec2f(textureDimensions(uScene));
  var sum = textureSampleLevel(uScene, uSampler, uv, 0.0) * 4.0;
  sum += textureSampleLevel(uScene, uSampler, uv - o, 0.0);
  sum += textureSampleLevel(uScene, uSampler, uv + o, 0.0);
  sum += textureSampleLevel(uScene, uSampler, uv + vec2f(o.x, -o.y), 0.0);
  sum += textureSampleLevel(uScene, uSampler, uv - vec2f(o.x, -o.y), 0.0);
  return sum * 0.125;
}`;

const KAWASE_UP_SHADER = `
@group(0) @binding(0) var uScene: texture_2d<f32>;
@group(0) @binding(1) var uBase: texture_2d<f32>;
@group(0) @binding(2) var uSampler: sampler;

@fragment fn fs_main(@location(0) uv: vec2f) -> @location(0) vec4f {
  let o = 1.0 / vec2f(textureDimensions(uScene));
  var sum = textureSampleLevel(uScene, uSampler, uv + vec2f(-o.x * 2.0, 0.0), 0.0);
  sum += textureSampleLevel(uScene, uSampler, uv + vec2f(-o.x, o.y), 0.0) * 2.0;
  sum += textureSampleLevel(uScene, uSampler, uv + vec2f(0.0, o.y * 2.0), 0.0);
  sum += textureSampleLevel(uScene, uSampler, uv + vec2f(o.x, o.y), 0.0) * 2.0;
  sum += textureSampleLevel(uScene, uSampler, uv + vec2f(o.x * 2.0, 0.0), 0.0);
  sum += textureSampleLevel(uScene, uSampler, uv + vec2f(o.x, -o.y), 0.0) * 2.0;
  sum += textureSampleLevel(uScene, uSampler, uv + vec2f(0.0, -o.y * 2.0), 0.0);
  sum += textureSampleLevel(uScene, uSampler, uv + vec2f(-o.x, -o.y), 0.0) * 2.0;
  return mix(textureSampleLevel(uBase, uSampler, uv, 0.0), sum / 12.0, 0.62);
}`;

const COMPOSITE_SHADER = `
struct CompositeParams {
  color: vec3f,
  bloomStrength: f32,
  light: f32,
}

@group(0) @binding(0) var<uniform> params: CompositeParams;
@group(0) @binding(1) var uScene: texture_2d<f32>;
@group(0) @binding(2) var uBloom: texture_2d<f32>;
@group(0) @binding(3) var uSampler: sampler;

@fragment fn fs_main(@location(0) uv: vec2f) -> @location(0) vec4f {
  let scene = textureSampleLevel(uScene, uSampler, uv, 0.0);
  let bloom = textureSampleLevel(uBloom, uSampler, uv, 0.0).rgb * params.bloomStrength;
  let bMax = max(max(bloom.r, bloom.g), bloom.b);
  let darkCol = scene.rgb + bloom;
  let darkA = max(scene.a, clamp(bMax, 0.0, 1.0));
  let ink = pow(params.color, vec3f(1.5)) * 0.85;
  let inkA = clamp(bMax * 0.22, 0.0, 0.28);
  let lightCol = scene.rgb * (1.0 - inkA) + ink * inkA;
  let lightA = scene.a * (1.0 - inkA) + inkA;
  let darkMix = clamp((1.0 - params.light) * 1.4 - 0.2, 0.0, 1.0);
  let alpha = mix(lightA, darkA, darkMix);
  let col = min(mix(lightCol, darkCol, darkMix), vec3f(alpha));
  return vec4f(col, alpha);
}`;

export function supportsHtmlInCanvas(): boolean {
  if (typeof document === "undefined" || isHtmlInCanvasBlocked()) return false;
  const probe = document.createElement("canvas") as PaintableCanvas;
  const ctx = probe.getContext("2d") as ElementImageContext | null;
  return Boolean(
    ctx &&
    typeof ctx.drawElementImage === "function" &&
    typeof probe.requestPaint === "function",
  );
}

export function supportsWebGPU(): boolean {
  return typeof navigator !== "undefined" && Boolean(navigator.gpu);
}

let sharedGpu: Promise<Gpu> | null = null;

function acquireGpu(): Promise<Gpu> {
  if (!sharedGpu) {
    sharedGpu = init().catch((error) => {
      sharedGpu = null;
      throw error;
    });
  }
  return sharedGpu;
}

function destroyTarget(value: Target | null) {
  (value as unknown as { destroy?: () => void } | null)?.destroy?.();
}

const SHAPE_INDEX: Record<ForceFieldShape, number> = {
  hexagon: 0,
  triangle: 1,
  square: 2,
};

export function createForceField(
  elements: ForceFieldElements,
  options: ForceFieldOptions = {},
): ForceFieldInstance | null {
  if (!supportsWebGPU()) return null;
  try {
    return initializeForceField(elements, options);
  } catch (error) {
    console.error("ForceField initialization failed:", error);
    return null;
  }
}

function initializeForceField(
  elements: ForceFieldElements,
  options: ForceFieldOptions,
): ForceFieldInstance | null {
  const config = { ...DEFAULTS, ...resolveOptions(DEFAULTS, options) };
  const { output } = elements;
  const source = elements.source ?? null;
  const content = elements.content ?? null;

  const sourceCtx = source
    ? (source.getContext("2d") as ElementImageContext | null)
    : null;
  const paintable = source as PaintableCanvas | null;
  const htmlInCanvas = Boolean(
    !isHtmlInCanvasBlocked() &&
    source &&
    content &&
    source.contains(content) &&
    sourceCtx &&
    typeof sourceCtx.drawElementImage === "function" &&
    typeof paintable?.requestPaint === "function",
  );

  if (htmlInCanvas) prepareHtmlInCanvas(source!, content!);

  let destroyed = false;
  let contentDirty = false;
  let wake = () => {};

  if (htmlInCanvas) {
    paintable!.onpaint = () => {
      try {
        sourceCtx!.reset();
        drawHtmlInCanvas(source!, sourceCtx!, content!, true);
        contentDirty = true;
        wake();
      } catch {}
    };
  }

  let gpu: Gpu | null = null;
  let screen: Surface | null = null;
  let fieldFx: Effect | null = null;
  let brightFx: Effect | null = null;
  let downFx: Effect | null = null;
  let upFx: Effect | null = null;
  let compositeFx: Effect | null = null;
  let sceneTarget: Target | null = null;
  let brightTarget: Target | null = null;
  let downTargets: Target[] = [];
  let upTargets: Target[] = [];
  let contentTexture: Texture | null = null;
  let fallback2d: CanvasRenderingContext2D | null = null;
  let textureUploadErrorLogged = false;

  const clamp = (value: number, min: number, max: number) =>
    Math.min(Math.max(value, min), max);

  /* page luminance, 0 dark to 1 light: the field glows on dark pages and
     inks on light ones */
  let pageLight = 0;
  const probe = document.createElement("canvas");
  probe.width = probe.height = 1;
  const probeCtx = probe.getContext("2d", { willReadFrequently: true });
  function syncBacking() {
    pageLight = 0;
    if (!probeCtx) return;
    let el: Element | null = content ?? output.parentElement ?? output;
    while (el) {
      const background = getComputedStyle(el).backgroundColor;
      if (background && background !== "transparent") {
        probeCtx.clearRect(0, 0, 1, 1);
        probeCtx.fillStyle = background;
        probeCtx.fillRect(0, 0, 1, 1);
        const d = probeCtx.getImageData(0, 0, 1, 1).data;
        if (d[3] > 128) {
          pageLight = (0.2126 * d[0] + 0.7152 * d[1] + 0.0722 * d[2]) / 255;
          return;
        }
      }
      el = el.parentElement;
    }
  }

  const hitPos = new Float32Array(MAX_HITS * 2);
  const hitTime = new Float32Array(MAX_HITS).fill(-999);
  let hitIndex = 0;
  const trail = new Float32Array(TRAIL * 3);
  for (let i = 0; i < TRAIL; i++) trail[i * 3 + 2] = -999;
  let trailIndex = 0;
  let mouseX = -9999;
  let mouseY = -9999;
  let mouseInside = false;
  let mouseFade = 0;
  let lastTrailX = -9999;
  let lastTrailY = -9999;
  let lastTrailTime = -999;

  /* array<vec4f, N> uniforms take an array of 4-element arrays; these are
     refilled from the flat buffers above on every render */
  const trailUniform = Array.from({ length: TRAIL }, () => [0, 0, -999, 0]);
  const hitUniform = Array.from({ length: MAX_HITS }, () => [0, 0, -999, 0]);

  let dpr = 1;

  function sizeTarget(value: Target | undefined | null, width: number, height: number) {
    if (!value) return;
    if (value.size[0] !== width || value.size[1] !== height) {
      value.resize([width, height]);
    }
  }

  function syncTargets(width: number, height: number) {
    sizeTarget(sceneTarget, width, height);
    let bw = Math.max(1, width >> 1);
    let bh = Math.max(1, height >> 1);
    sizeTarget(brightTarget, bw, bh);
    const downSizes: [number, number][] = [];
    for (let i = 0; i < MIPS; i++) {
      bw = Math.max(1, bw >> 1);
      bh = Math.max(1, bh >> 1);
      sizeTarget(downTargets[i], bw, bh);
      downSizes.push([bw, bh]);
    }
    for (let i = MIPS - 1; i >= 0; i--) {
      const [uw, uh] =
        i === 0
          ? [Math.max(1, width >> 1), Math.max(1, height >> 1)]
          : downSizes[i - 1];
      sizeTarget(upTargets[i], uw, uh);
    }
  }

  function syncCanvasSize() {
    dpr = getCanvasPixelRatio(output);
    const width = Math.max(1, Math.round(output.clientWidth * dpr));
    const height = Math.max(1, Math.round(output.clientHeight * dpr));
    if (screen) {
      const [w, h] = screen.size;
      if (w !== width || h !== height) screen.resize([width, height]);
    } else if (output.width !== width || output.height !== height) {
      output.width = width;
      output.height = height;
    }
    syncTargets(width, height);
    if (htmlInCanvas) {
      const sourceWidth = Math.max(1, Math.round(source!.clientWidth * dpr));
      const sourceHeight = Math.max(1, Math.round(source!.clientHeight * dpr));
      if (source!.width !== sourceWidth || source!.height !== sourceHeight) {
        source!.width = sourceWidth;
        source!.height = sourceHeight;
      }
      paintable!.requestPaint!();
    }
  }

  syncBacking();
  syncCanvasSize();

  function pageMode() {
    return htmlInCanvas && config.layer === "page";
  }

  /* outside page mode the capture stays on the source canvas, so switching
     layer on a live instance never blanks the content */
  function uploadContent() {
    if (!htmlInCanvas || !contentDirty || !gpu || !fieldFx) return;
    contentDirty = false;
    if (!pageMode()) return;
    const width = Math.max(1, source!.width);
    const height = Math.max(1, source!.height);
    try {
      if (
        !contentTexture ||
        contentTexture.size[0] !== width ||
        contentTexture.size[1] !== height
      ) {
        contentTexture?.destroy();
        contentTexture = gpu.device.createTexture({
          size: [width, height],
          format: "rgba8unorm",
          usage: ["texture_binding", "copy_dst", "render_attachment"],
          label: "force-field.content",
        });
        fieldFx.set({ uContent: contentTexture });
      }
      gpu.gpu.queue.copyExternalImageToTexture(
        { source: source! },
        { texture: contentTexture.gpu },
        [width, height],
      );
      textureUploadErrorLogged = false;
    } catch (error) {
      if (!textureUploadErrorLogged) {
        textureUploadErrorLogged = true;
        console.warn("ForceField could not upload its content texture:", error);
      }
    }
    sourceCtx!.clearRect(0, 0, source!.width, source!.height);
  }

  function rippleDuration() {
    return 1.8 / clamp(config.rippleSpeed, 0.2, 4);
  }

  let time = 3.7;
  let clock = 10;

  function render() {
    if (
      !gpu ||
      !screen ||
      !fieldFx ||
      !brightFx ||
      !downFx ||
      !upFx ||
      !compositeFx ||
      !sceneTarget ||
      !brightTarget
    ) {
      return;
    }
    uploadContent();
    const width = output.width;
    const height = output.height;
    const [r, g, b] = config.color;

    for (let i = 0; i < TRAIL; i++) {
      const slot = trailUniform[i];
      slot[0] = trail[i * 3];
      slot[1] = trail[i * 3 + 1];
      slot[2] = trail[i * 3 + 2];
    }
    for (let i = 0; i < MAX_HITS; i++) {
      const slot = hitUniform[i];
      slot[0] = hitPos[i * 2];
      slot[1] = hitPos[i * 2 + 1];
      slot[2] = hitTime[i];
    }

    fieldFx.set({
      params: {
        trail: trailUniform,
        hits: hitUniform,
        color: [r, g, b],
        intensity: clamp(config.intensity, 0, 1),
        mouse: [mouseX * dpr, height - mouseY * dpr, mouseFade],
        hasContent: pageMode() ? 1 : 0,
        resolution: [width, height],
        dpr,
        time,
        clock,
        shape: SHAPE_INDEX[config.shape] ?? 0,
        cellPx: Math.min(width, height) / clamp(config.cellScale, 4, 80),
        vignette: clamp(config.vignette, 0, 1),
        lattice: clamp(config.lattice, 0, 1),
        flow: clamp(config.flow, 0, 1),
        flicker: clamp(config.flicker, 0, 1),
        edgeGlow: clamp(config.edgeGlow, 0, 1),
        charge: clamp(config.charge, 0, 1),
        chargeRadius: clamp(config.chargeRadius, 40, 600) * dpr,
        ripple: clamp(config.ripple, 0, 1),
        rippleDuration: rippleDuration(),
        rippleReach: Math.hypot(width, height) * 0.42,
        refraction: clamp(config.refraction, 0, 1) * 34 * dpr,
        aberration: clamp(config.aberration, 0, 1),
        reveal: clamp(config.reveal, 0, 1),
        light: pageLight,
        scroll: (content ? content.scrollTop : 0) * dpr * PARALLAX,
      },
    });

    const bloomOn = config.bloom > 0.001;
    const scene = sceneTarget;
    const bright = brightTarget;
    const view = screen;
    const field = fieldFx;
    const brightPass = brightFx;
    const downPass = downFx;
    const upPass = upFx;
    const compositePass = compositeFx;

    if (bloomOn) {
      brightPass.set({
        uScene: scene.colors[1],
        params: { threshold: 0.2 },
      });
    }
    compositePass.set({
      uScene: scene,
      uBloom: bloomOn ? upTargets[0] : scene,
      params: {
        color: [r, g, b],
        bloomStrength: bloomOn ? clamp(config.bloom, 0, 1) * 1.6 : 0,
        light: pageLight,
      },
    });

    gpuFrame(gpu, (f) => {
      f.pass(scene, field);
      if (bloomOn) {
        f.pass(bright, brightPass);
        let src: Target = bright;
        for (let i = 0; i < MIPS; i++) {
          downPass.set({ uScene: src });
          f.pass(downTargets[i], downPass);
          src = downTargets[i];
        }
        for (let i = MIPS - 1; i >= 0; i--) {
          const base = i === 0 ? bright : downTargets[i - 1];
          upPass.set({ uScene: src, uBase: base });
          f.pass(upTargets[i], upPass);
          src = upTargets[i];
        }
      }
      f.pass(view, compositePass);
    });
  }

  function renderFallback() {
    if (!fallback2d || !htmlInCanvas || !contentDirty) return;
    contentDirty = false;
    fallback2d.clearRect(0, 0, output.width, output.height);
    fallback2d.drawImage(source!, 0, 0, output.width, output.height);
  }

  let raf = 0;
  let lastTime = performance.now();
  let lastDraw = 0;
  let lastInput = -999;
  let running = false;
  let visible = true;

  const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
  let reducedMotion = motionQuery.matches;

  function frame(now: number) {
    if (destroyed) return;
    if (!visible) {
      running = false;
      return;
    }
    if (fallback2d) {
      renderFallback();
      running = false;
      return;
    }
    if (!gpu) {
      running = false;
      return;
    }
    const delta = Math.min((now - lastTime) / 1000, 1 / 30);
    lastTime = now;
    clock += delta;
    if (!reducedMotion) time += delta * clamp(config.speed, 0, 3);
    const fadeTarget = mouseInside ? 1 : 0;
    mouseFade += (fadeTarget - mouseFade) * (1 - Math.exp(-delta * 8));
    if (Math.abs(fadeTarget - mouseFade) < 0.002) mouseFade = fadeTarget;
    let ripplesLive = false;
    for (let i = 0; i < MAX_HITS; i++) {
      if (hitTime[i] > -900 && clock - hitTime[i] < rippleDuration() + 0.1) {
        ripplesLive = true;
        break;
      }
    }
    const busy =
      ripplesLive ||
      contentDirty ||
      clock - lastInput < TRAIL_LIFE ||
      mouseFade !== fadeTarget;
    if (busy || reducedMotion || now - lastDraw >= 31) {
      render();
      lastDraw = now;
    }
    if (reducedMotion && !busy) {
      running = false;
      return;
    }
    raf = requestAnimationFrame(frame);
  }

  function start() {
    if (destroyed || running || !visible) return;
    running = true;
    lastTime = performance.now();
    raf = requestAnimationFrame(frame);
  }

  wake = start;

  acquireGpu()
    .then((device) => {
      if (destroyed) return;
      gpu = device;
      screen = surface(device, output, {
        size: [output.width, output.height],
        autoResize: false,
        alphaMode: "premultiplied",
        label: "force-field",
      });
      const linear = sampler(device, {
        minFilter: "linear",
        magFilter: "linear",
        addressModeU: "clamp-to-edge",
        addressModeV: "clamp-to-edge",
      });
      contentTexture = device.device.createTexture({
        size: [1, 1],
        format: "rgba8unorm",
        usage: ["texture_binding", "copy_dst", "render_attachment"],
        label: "force-field.content",
      });
      sceneTarget = target(device, {
        size: [1, 1],
        colors: [{ format: "rgba8unorm" }, { format: "rgba16float" }],
        clearColor: [0, 0, 0, 0],
        label: "force-field.scene",
      });
      const float = (label: string) =>
        target(device, {
          size: [1, 1],
          format: "rgba16float",
          clearColor: [0, 0, 0, 0],
          label,
        });
      brightTarget = float("force-field.bright");
      downTargets = [];
      upTargets = [];
      for (let i = 0; i < MIPS; i++) {
        downTargets.push(float(`force-field.down-${i}`));
        upTargets.push(float(`force-field.up-${i}`));
      }
      fieldFx = gpuEffect(device, FIELD_SHADER, {
        label: "force-field.field",
        set: { uSampler: linear, uContent: contentTexture },
      });
      brightFx = gpuEffect(device, BRIGHT_SHADER, {
        label: "force-field.bright",
        set: { uSampler: linear },
      });
      downFx = gpuEffect(device, KAWASE_DOWN_SHADER, {
        label: "force-field.down",
        set: { uSampler: linear },
      });
      upFx = gpuEffect(device, KAWASE_UP_SHADER, {
        label: "force-field.up",
        set: { uSampler: linear },
      });
      compositeFx = gpuEffect(device, COMPOSITE_SHADER, {
        label: "force-field.composite",
        set: { uSampler: linear },
      });
      syncCanvasSize();
      start();
    })
    .catch((error) => {
      if (destroyed) return;
      console.warn(
        "ForceField: WebGPU unavailable, showing content without the effect.",
        error,
      );
      if (!htmlInCanvas || screen) return;
      fallback2d = output.getContext("2d");
      contentDirty = true;
      start();
    });

  start();

  function spawnHit(x: number, y: number) {
    if (reducedMotion) return;
    const idx = hitIndex % MAX_HITS;
    hitIndex++;
    hitPos[idx * 2] = x * dpr;
    hitPos[idx * 2 + 1] = output.height - y * dpr;
    hitTime[idx] = clock;
    start();
  }

  const rectCache = createRectCache(output);

  function localPoint(event: PointerEvent) {
    const rect = rectCache.current;
    return { x: event.clientX - rect.left, y: event.clientY - rect.top, rect };
  }

  function onPointerDown(event: PointerEvent) {
    if (!config.clickRipples) return;
    const { x, y, rect } = localPoint(event);
    if (x < 0 || y < 0 || x > rect.width || y > rect.height) return;
    spawnHit(x, y);
    config.onHit?.(x, y);
  }

  function onPointerMove(event: PointerEvent) {
    const { x, y, rect } = localPoint(event);
    mouseInside = x >= 0 && y >= 0 && x <= rect.width && y <= rect.height;
    if (!mouseInside) return;
    mouseX = x;
    mouseY = y;
    lastInput = clock;
    const moved = Math.hypot(x - lastTrailX, y - lastTrailY);
    if (moved > 14 || (moved > 2 && clock - lastTrailTime > 0.06)) {
      const idx = trailIndex % TRAIL;
      trailIndex++;
      trail[idx * 3] = x * dpr;
      trail[idx * 3 + 1] = output.height - y * dpr;
      trail[idx * 3 + 2] = clock;
      lastTrailX = x;
      lastTrailY = y;
      lastTrailTime = clock;
    }
    start();
  }

  function onPointerLeave() {
    mouseInside = false;
    start();
  }

  /* with content, events come from it (so panels laid over the field don't
     trigger it); without, the field listens to the window */
  const pointerTarget: EventTarget = content ?? window;
  const leaveTarget: EventTarget = content ?? document.documentElement;
  pointerTarget.addEventListener("pointerdown", onPointerDown as EventListener);
  pointerTarget.addEventListener("pointermove", onPointerMove as EventListener, {
    passive: true,
  });
  leaveTarget.addEventListener("pointerleave", onPointerLeave);

  function onMotionChange() {
    reducedMotion = motionQuery.matches;
    start();
  }
  motionQuery.addEventListener("change", onMotionChange);

  function onScroll() {
    lastInput = clock;
    start();
  }
  content?.addEventListener("scroll", onScroll, { passive: true });

  let themeTimer = 0;
  function onThemeShift() {
    syncBacking();
    window.clearTimeout(themeTimer);
    themeTimer = window.setTimeout(() => {
      syncBacking();
      start();
    }, 300);
    start();
  }
  const themeObserver = new MutationObserver(onThemeShift);
  themeObserver.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["class", "style", "data-theme"],
  });
  const schemeQuery = window.matchMedia("(prefers-color-scheme: dark)");
  schemeQuery.addEventListener("change", onThemeShift);

  const observer = createCanvasResizeObserver(() => {
    syncCanvasSize();
    start();
  });
  observer.observe(output);
  if (content) observer.observe(content);

  let intersecting = true;
  function syncVisibility() {
    visible = intersecting && document.visibilityState !== "hidden";
    if (visible) {
      start();
    } else if (running) {
      cancelAnimationFrame(raf);
      running = false;
    }
  }
  const intersection = new IntersectionObserver((entries) => {
    intersecting = entries[entries.length - 1]?.isIntersecting ?? true;
    syncVisibility();
  });
  document.addEventListener("visibilitychange", syncVisibility);
  intersection.observe(output);

  return {
    setOptions(next) {
      next = resolveOptions(DEFAULTS, next);
      let changed = false;
      for (const [key, value] of Object.entries(next)) {
        if (typeof value === "function") continue;
        const prev = config[key as keyof typeof config];
        if (Array.isArray(value) && Array.isArray(prev)) {
          if (
            value.length !== prev.length ||
            value.some((item, i) => item !== prev[i])
          ) {
            changed = true;
            break;
          }
        } else if (prev !== value) {
          changed = true;
          break;
        }
      }
      Object.assign(config, next);
      if (!changed) return;
      syncCanvasSize();
      start();
    },
    impact(x, y) {
      spawnHit(x, y);
    },
    resize() {
      syncCanvasSize();
      start();
    },
    destroy() {
      destroyed = true;
      rectCache.destroy();
      cancelAnimationFrame(raf);
      window.clearTimeout(themeTimer);
      observer.disconnect();
      intersection.disconnect();
      themeObserver.disconnect();
      schemeQuery.removeEventListener("change", onThemeShift);
      document.removeEventListener("visibilitychange", syncVisibility);
      motionQuery.removeEventListener("change", onMotionChange);
      content?.removeEventListener("scroll", onScroll);
      pointerTarget.removeEventListener(
        "pointerdown",
        onPointerDown as EventListener,
      );
      pointerTarget.removeEventListener(
        "pointermove",
        onPointerMove as EventListener,
      );
      leaveTarget.removeEventListener("pointerleave", onPointerLeave);
      for (const value of [sceneTarget, brightTarget, ...downTargets, ...upTargets]) {
        destroyTarget(value);
      }
      sceneTarget = null;
      brightTarget = null;
      downTargets = [];
      upTargets = [];
      contentTexture?.destroy();
      contentTexture = null;
      screen?.dispose();
      screen = null;
      if (htmlInCanvas) paintable!.onpaint = null;
    },
  };
}
