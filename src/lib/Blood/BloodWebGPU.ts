import { getCanvasPixelRatio, createCanvasResizeObserver } from "../canvas-viewport";
import { isHtmlInCanvasBlocked, prepareHtmlInCanvas, drawHtmlInCanvas } from "../html-in-canvas";
import { createRectCache } from "../rect-cache";
import { resolveOptions } from "../options";
import {
  draw as gpuDraw,
  frame as gpuFrame,
  init as gpuInit,
  sampler as gpuSampler,
  storage as gpuStorage,
  surface as gpuSurface,
  target as gpuTarget,
  type Draw,
  type DrawOptions,
  type FramePass,
  type Gpu,
  type StorageBuffer,
  type Surface,
  type Target,
  type Texture,
} from "vgpu";
import { UniformPool, type UniformSlot } from "vgpu/core";

export interface BloodOptions {
  /** The page lets go of its ink while this is true and takes it back when it turns false. */
  bleeding?: boolean;
  /** Where the bleeding starts, as a fraction of the width and height. */
  origin?: [number, number];
  /** How far it spreads from there, in pixels. 0 covers the whole page. */
  reach?: number;
  /** How fast it spreads, in pixels per second. */
  spread?: number;
  /** How much blood sits behind the text (0 to 8). */
  text?: number;
  /** How much blood sits behind pictures (0 to 3). */
  images?: number;
  /** How much of a picture stays behind once it has bled out (0 to 1). */
  keep?: number;
  /** Lowest contrast ratio bleeding text may fall to. */
  contrast?: number;
  /** How high blood stands on the page, as a fraction of its height. The page is mirrored in it. */
  level?: number;
  /** How clearly the pool mirrors the page (0 to 1). */
  mirror?: number;
  /** Seconds the page takes to pull its blood back in. */
  heal?: number;
  /** Radius a press and hold bleeds, in pixels. 0 turns it off. */
  hold?: number;
  /** How hard a click hits the page (0 to 1). 0 turns it off. */
  splatter?: number;
  /** How far a drag cuts the page open (0 to 1). 0 leaves text selection alone. */
  cut?: number;
  /** Seconds the blood from a click, a cut or a hold stays before the page takes it back. 0 keeps it. */
  linger?: number;
  /** How strongly the cursor drags wet blood along (0 to 1). */
  smear?: number;
  /** Strength of a heartbeat that pushes blood out in surges (0 to 1). */
  pulse?: number;
  /** Heart rate for `pulse`, in beats per minute. */
  bpm?: number;
  /** How far each heartbeat bends the page (0 to 1). Needs html-in-canvas. */
  warp?: number;
  /** How badly the screen is hurt: blood hits the edges and closes in as this rises (0 to 1). */
  damage?: number;
  /** Whether blood scrolls with the page or stays on the screen like a visor. */
  surface?: "page" | "screen";
  /** Blood color, as any CSS color. Leave it empty for real blood. */
  color?: string;
  /** From thin and translucent to thick and dark (0 to 1). */
  density?: number;
  /** From watery and fast to syrupy and slow (0 to 1). */
  viscosity?: number;
  /** From sheets that spread out to beads that hold together (0 to 1). */
  tension?: number;
  /** Wet highlights on the surface (0 to 1). */
  gloss?: number;
  /** How far the blood stands up off the page (0 to 1). */
  relief?: number;
  /** The film left behind where blood has run (0 to 1). */
  stain?: number;
  /** Film grain over the page while it bleeds (0 to 1). 0 turns it off. */
  grain?: number;
  /** Glow around the wet highlights (0 to 1). 0 turns it off. */
  bloom?: number;
  /** Darkens the corners of the frame while the page bleeds (0 to 1). 0 turns it off. */
  vignette?: number;
  /** How much the highlights follow the cursor (0 to 1). */
  follow?: number;
  /** Strength of the pull (0 to 2). */
  gravity?: number;
  /** Which way the blood runs, in degrees. 0 is down, 180 is up. */
  direction?: number;
  /** Animation speed multiplier. */
  speed?: number;
  /** CSS selector for elements blood collects on before it pours over them. Empty for none. */
  ledges?: string;
  /** Called with the instance, to bleed, cut, splatter or change the page from your own code. */
  onReady?: ((instance: BloodInstance) => void) | null;
  /** Called when the page is whole again and nothing is moving. */
  onSettle?: (() => void) | null;
}

export interface BloodBleedOptions {
  /** How far it spreads, in pixels. Defaults to the `hold` option. */
  reach?: number;
  /** Seconds before it heals by itself. Leave it out to keep bleeding until `heal()`. */
  duration?: number;
}

export interface BloodSplatterOptions {
  /** How hard the hit is (0 to 1). Defaults to the `splatter` option. */
  power?: number;
  /** Direction the spray flies in, in degrees clockwise from the right. Leave it out for an even burst. */
  angle?: number;
}

export interface BloodCutOptions {
  /** How far the cut opens (0 to 1). Defaults to the `cut` option. */
  depth?: number;
  /** Seconds the blade takes to travel along the points. */
  duration?: number;
}

export interface BloodTransitionOptions {
  /** Seconds from the first rise to the last drop. */
  duration?: number;
}

export interface BloodElements {
  /** Canvas the content is captured into. Leave it out to draw over the page instead. */
  source?: HTMLCanvasElement | null;
  /** Element whose text and pictures bleed. Defaults to the document body. */
  content?: HTMLElement | null;
  /** Canvas the effect is drawn on. */
  output: HTMLCanvasElement;
}

export interface BloodInstance {
  setOptions: (options: BloodOptions) => void;
  /** Make the page bleed from a point, in CSS pixels from the top left of the element. */
  bleed: (x: number, y: number, options?: BloodBleedOptions) => void;
  /** Pull all the blood back into the page. */
  heal: () => void;
  /** Hit a point, in CSS pixels from the top left of the element. */
  splatter: (x: number, y: number, options?: BloodSplatterOptions) => void;
  /** Slice through a list of points, in CSS pixels from the top left of the element. */
  cut: (points: [number, number][], options?: BloodCutOptions) => void;
  /** Change the page inside `update`. Blood rises over the old page and falls away from the new one. */
  transition: (update: () => void | Promise<void>, options?: BloodTransitionOptions) => Promise<void>;
  /** Wipe the page clean at once. If bleeding is still on, it starts over. */
  clear: () => void;
  resize: () => void;
  destroy: () => void;
}

const DEFAULTS: Required<BloodOptions> = {
  bleeding: false,
  origin: [0.34, 0.38],
  reach: 0,
  spread: 620,
  text: 1.4,
  images: 1,
  keep: 0.06,
  contrast: 4.5,
  level: 0,
  mirror: 1,
  heal: 2.6,
  hold: 260,
  splatter: 0.6,
  cut: 0,
  linger: 6,
  smear: 0.6,
  pulse: 0,
  bpm: 66,
  warp: 0.5,
  damage: 0,
  surface: "page",
  color: "",
  density: 0.5,
  viscosity: 0.5,
  tension: 0.5,
  gloss: 1,
  relief: 0.5,
  stain: 0.6,
  grain: 0.4,
  bloom: 0.5,
  vignette: 0.4,
  follow: 0.4,
  gravity: 1,
  direction: 0,
  speed: 1,
  ledges: "button, input, textarea, select, pre, [data-blood-ledge]",
  onReady: null,
  onSettle: null,
};

type Rgb = [number, number, number];
type Quad = readonly [number, number, number, number];
type Value = number | readonly number[] | Float32Array;

type PaintableCanvas = HTMLCanvasElement & {
  onpaint?: (() => void) | null;
  requestPaint?: () => void;
};

type ElementImageContext = CanvasRenderingContext2D & {
  drawElementImage?: (element: Element, x: number, y: number) => void;
};

type PlaneFormat = "full" | "half" | "byte";

interface Plane {
  width: number;
  height: number;
}

interface PlaneOptions {
  tile?: boolean;
  format: PlaneFormat;
  smooth?: boolean;
  clear?: Quad;
}

type Inputs = Record<string, Plane | Value>;

interface Gfx {
  state: () => "waiting" | "live" | "still";
  ratio: () => number;
  resize: (width: number, height: number) => void;
  plane: (options: PlaneOptions) => Plane;
  fit: (plane: Plane, width: number, height: number) => boolean;
  wipe: (plane: Plane) => void;
  send: (plane: Plane, canvas: HTMLCanvasElement) => boolean;
  begin: () => void;
  pass: (name: ShaderName, to: Plane | null, inputs: Inputs, pick?: Quad, area?: Quad) => void;
  quads: (name: QuadName, to: Plane | null, data: Float32Array | null, count: number, inputs: Inputs) => void;
  end: () => void;
  destroy: () => void;
}

interface Front {
  x: number;
  y: number;
  radius: number;
  reach: number;
  speed: number;
  held: boolean;
  until: number;
  closing: boolean;
}

interface Area {
  image?: HTMLElement;
  whole?: DOMRect;
  x: number;
  y: number;
  width: number;
  height: number;
  round: number;
  shade: string;
}

interface CutPoint {
  x: number;
  y: number;
  born: number;
}

interface Cut {
  points: CutPoint[];
  depth: number;
  ended: number;
  closing: number;
  seed: number;
}

interface Splash {
  at: number;
  x: number;
  y: number;
  long: number;
  wide: number;
  amount: number;
  taper: number;
  turn: number;
}

interface Press {
  x: number;
  y: number;
  id: number;
  at: number;
  native: boolean;
  held: Front | null;
  timer: number;
}

interface Hit {
  x: number;
  y: number;
  power: number;
  born: number;
}

interface Turn {
  phase: "wait" | "rise" | "fall";
  time: number;
  duration: number;
  from: number;
  cover: (() => void) | null;
  done: () => void;
}

interface Bead {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  size: number;
  long: number;
}

interface Material {
  mix: Rgb;
  near: Rgb;
  far: Rgb;
  rest: Rgb;
  floor: Rgb;
}

const TILE = 16;
const REST = 1.2;
const CAP = 6;
const DEEP = 8;
const GRAVITY = 16;
const CAPILLARY = 8;
const STEP = 1 / 240;
const QUAD = 8;
const SITE = 22;
const SCAN_MS = 1;
const FINGER = 13;
const MAX_EMIT = 640;
const MAX_BEADS = 600;
const MAX_POINTS = 64;
const CUT_POINTS = 28;
const MAX_CUTS = 3;
const MAX_HITS = 4;
const MAX_FRONTS = 8;
const SEA = [384, 128];
const CELL_BUDGET = 420_000;

const READ = `
fn extent(image: texture_2d<f32>) -> vec2i {
  return vec2i(textureDimensions(image));
}

fn fetch(image: texture_2d<f32>, p: vec2i) -> vec4f {
  return textureLoad(image, p, 0);
}

fn clip(image: texture_2d<f32>, p: vec2i) -> vec4f {
  return textureLoad(image, clamp(p, vec2i(0), extent(image) - 1), 0);
}

fn tap(image: texture_2d<f32>, at: vec2f) -> vec4f {
  return textureSampleLevel(image, clamped, at, 0.0);
}
`;

const NOISE = `
fn hash(p: vec2f) -> f32 {
  var q = fract(p.xyx * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}

fn noise(p: vec2f) -> f32 {
  let i = floor(p);
  var f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash(i), hash(i + vec2f(1.0, 0.0)), f.x),
    mix(hash(i + vec2f(0.0, 1.0)), hash(i + vec2f(1.0, 1.0)), f.x),
    f.y
  );
}
`;

const NEAR = `
fn nearAt(p: vec2i) -> vec4f {
  return fetch(uNear, p / 4);
}
`;

const SITES = `
fn luckOf(key: vec2f) -> vec4f {
  return vec4f(hash(key), hash(key + 17.3), hash(key + 41.7), hash(key + 71.9));
}

fn homeOf(key: vec2f) -> vec2f {
  return (key + 0.5 + 0.8 * (vec2f(hash(key), hash(key + 17.3)) - 0.5)) * u.uSite - u.uFrom;
}
`;

const LINEAR = `
fn linear(c: vec3f) -> vec3f {
  return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3f(2.4)), step(vec3f(0.04045), c));
}
`;

const DISPLAY = `
fn display(c: vec3f) -> vec3f {
  let x = clamp(c, vec3f(0.0), vec3f(1.0));
  return mix(12.92 * x, 1.055 * pow(x, vec3f(1.0 / 2.4)) - 0.055, step(vec3f(0.0031308), x));
}
`;

const TONES = `${LINEAR}${DISPLAY}
fn luma(c: vec3f) -> f32 {
  return dot(c, vec3f(0.2126, 0.7152, 0.0722));
}

fn depthOf(y: f32) -> f32 {
  return tap(uDepth, vec2f(sqrt(clamp(y, 0.0, 1.0)) * 0.998046875 + 0.0009765625, 0.5)).r;
}
`;

const DEPTH_FRAG = `
fn glow(d: f32) -> f32 {
  let a = u.uAbsorbA.rgb * exp(-u.uAbsorbB.rgb * d) + (1.0 - u.uAbsorbA.rgb) * exp(-u.uAbsorbC.rgb * d);
  let rest = vec3f(u.uAbsorbA.a, u.uAbsorbB.a, u.uAbsorbC.a);
  return dot(rest + (1.0 - rest) * a, vec3f(0.2126, 0.7152, 0.0722));
}

@fragment
fn paint(v: Screen) -> @location(0) vec4f {
  let root = floor(v.spot.x) / 1023.0;
  let want = root * root;
  var low = 0.0;
  var high = 2.6;
  for (var i = 0; i < 24; i++) {
    let middle = (low + high) * 0.5;
    if (glow(middle) > want) {
      low = middle;
    } else {
      high = middle;
    }
  }
  return vec4f((low + high) * 0.5, 0.0, 0.0, 1.0);
}
`;

const BEAT = `
fn beatAt(at: vec2f) -> vec2f {
  if (u.uBulge + abs(u.uRing.y) + abs(u.uRing.w) < 0.00001) {
    return vec2f(0.0);
  }
  let q = at - 0.5 * u.uView;
  let span = 0.5 * length(u.uView);
  let far = length(q);
  let r = far / span + 0.09 * (noise(q * 0.0045 + 40.0) - 0.5);
  let a = (r - u.uRing.x) / 0.15;
  let b = (r - u.uRing.z) / 0.15;
  let rim = smoothstep(vec2f(0.0), vec2f(90.0), min(at, u.uView - at));
  let push = (u.uRing.y * a * exp(-a * a) + u.uRing.w * b * exp(-b * b)) * rim.x * rim.y;
  let lens = max(1.15 - 0.95 * (far / span) * (far / span), 0.0);
  return q / max(far, 1.0) * push - q * u.uBulge * lens;
}

fn pageAt(image: texture_2d<f32>, at: vec2f, moved: vec2f) -> vec3f {
  let shown = tap(image, at / u.uView).rgb;
  if (dot(moved, moved) < 0.04) {
    return shown;
  }
  let fringe = moved * 0.11 * smoothstep(0.15, 0.8, length(at - 0.5 * u.uView) / length(0.5 * u.uView));
  return vec3f(tap(image, (at + fringe) / u.uView).r, shown.g, tap(image, (at - fringe) / u.uView).b);
}
`;

const COPY_FRAG = `${NOISE}${BEAT}
@fragment
fn paint(v: Screen) -> @location(0) vec4f {
  let at = v.uv * u.uView;
  let moved = beatAt(at);
  return vec4f(pageAt(uPage, at + moved, moved), 1.0);
}
`;

const CROP_FRAG = `
@fragment
fn paint(v: Screen) -> @location(0) vec4f {
  return tap(uImage, v.uv * u.uCrop.xy + u.uCrop.zw);
}
`;

const REGRID_FRAG = `
@fragment
fn paint(v: Screen) -> @location(0) vec4f {
  let g = v.spot.xy * u.uScale + u.uMove - 0.5;
  let p = vec2i(floor(g));
  let f = fract(g);
  let top = mix(clip(uImage, p), clip(uImage, p + vec2i(1, 0)), f.x);
  let low = mix(clip(uImage, p + vec2i(0, 1)), clip(uImage, p + 1), f.x);
  return mix(top, low, f.y);
}
`;

const SHIFT_FRAG = `
@fragment
fn paint(v: Screen) -> @location(0) vec4f {
  let size = extent(uImage);
  let p = vec2i(v.spot.xy) + vec2i(u.uMove);
  let inside = p.x >= 0 && p.y >= 0 && p.x < size.x && p.y < size.y;
  return mix(select(u.uBlank, fetch(uImage, p), inside), fetch(uImage, vec2i(v.spot.xy)), u.uStays);
}
`;

const INK_FRAG = `${NOISE}${TONES}
@fragment
fn paint(v: Screen) -> @location(0) vec4f {
  let zone = tap(uZone, v.uv);
  let tone = tap(uTone, v.uv);
  let picture = step(0.08, zone.b);
  let text = step(0.25, zone.g) * step(0.3, tone.a) * (1.0 - picture);
  let low = smoothstep(0.3, 1.0, zone.g);
  let paper = linear(tone.rgb / max(tone.a, 0.01));
  let ground = luma(paper);
  var mass = 0.0;
  var depth = 0.0;
  let spread = select(u.uCell, 9.0, picture > 0.5);
  let expose = exp2(zone.g * 6.0 - 3.5);
  for (var j = 0; j < 4; j++) {
    for (var i = 0; i < 4; i++) {
      let at = v.spot.xy * u.uCell + (vec2f(f32(i), f32(j)) - 1.5) * 0.25 * spread + u.uShift;
      if (at.x < 0.0 || at.y < 0.0 || at.x > u.uView.x || at.y > u.uView.y) {
        continue;
      }
      let y = luma(linear(tap(uPage, at / u.uView).rgb));
      var deep = 0.0;
      if (picture > 0.5) {
        deep = clamp(log(0.112 / max(y * expose, 0.0008)) / 2.97, 0.0, 1.6);
        mass += 9.0 * smoothstep(0.10, 0.95, deep);
      } else if (text > 0.5) {
        if (ground > 0.18) {
          deep = min(depthOf(y / ground), 1.6);
        } else {
          deep = 1.2 * clamp((y - ground) / (1.0 - ground), 0.0, 1.0);
        }
        mass += 9.0 * (1.0 - exp(-deep / 0.45));
      }
      depth += deep;
    }
  }
  let q = v.spot.xy * u.uCell + u.uFrom;
  let inset = clamp((zone.b - 0.11) / 0.84, 0.0, 1.0);
  let shore = 1.15 * smoothstep(0.22, 0.86, noise(q * 0.0072 + 7.0)) + 0.24 * noise(q * 0.031 + 2.0) - 0.08;
  mass *= mix(1.0, smoothstep(shore, shore + 0.3, inset), picture);
  mass *= mix(1.0, 0.3 + 1.4 * noise(q * vec2f(0.027, 0.015) + 3.0) * (0.5 + noise(q * vec2f(0.09, 0.045) + 13.0)), picture);
  mass *= mix(1.0, smoothstep(0.30, 0.54, 0.68 * noise(q * vec2f(0.0125, 0.0095) + 19.0) + 0.32 * noise(q * 0.031 + 3.0)), picture);
  let least = mix(clamp(4.0 * u.uKeep / max(depth / 16.0, 0.0001), 0.0, 1.0), u.uBare, picture);
  return vec4f(mass / 16.0 * mix(u.uText * low, u.uImages, picture), least, max(picture, step(0.3, zone.r) * 0.5), 0.0);
}
`;

const FEATHER_FRAG = `
@fragment
fn paint(v: Screen) -> @location(0) vec4f {
  let p = vec2i(v.spot.xy);
  let ink = fetch(uInk, p);
  let first = u.uFirst > 0.5;
  let way = select(vec2i(0, 1), vec2i(1, 0), first);
  let wide = 11.0 / u.uCell;
  var sum = 0.0;
  var total = 0.0;
  for (var i = -7; i <= 7; i++) {
    let x = f32(i);
    let k = exp(-x * x / (2.0 * wide * wide));
    let s = clip(uImage, p + way * i);
    sum += k * select(s.r, s.r * step(0.9, s.b), first);
    total += k;
  }
  sum /= total;
  if (first) {
    return vec4f(sum, 0.0, 0.0, 0.0);
  }
  return vec4f(select(ink.r, sum * 1.75 * smoothstep(0.22, 0.7, sum), ink.b > 0.9), ink.gba);
}
`;

const FLUX_FRAG = `${NEAR}
fn cling(s: vec4f) -> f32 {
  let r = u.uRest / max(s.r, u.uRest * 0.7);
  return u.uWet * smoothstep(0.35, 0.8, s.a) * r * r * r;
}

fn ease(a: f32, b: f32) -> f32 {
  let x = clamp(a - u.uRest * 0.8, 0.0, u.uCap);
  let y = clamp(b - u.uRest * 0.8, 0.0, u.uCap);
  return 2.0 * x * x * y * y / (3.0 * (x + y) + 0.00001);
}

@fragment
fn paint(v: Screen) -> @location(0) vec4f {
  let p = vec2i(v.spot.xy);
  if (nearAt(p).r < 0.5) {
    return vec4f(0.0);
  }
  let lim = extent(uState) - 1;
  let c = clip(uState, p);
  let e = clip(uState, p + vec2i(1, 0));
  let d = clip(uState, p + vec2i(0, 1));
  let w = clip(uState, p - vec2i(1, 0)).r;
  let t = clip(uState, p - vec2i(0, 1)).r;
  let ed = clip(uState, p + vec2i(1, 1)).r;
  let et = clip(uState, p + vec2i(1, -1)).r;
  let wd = clip(uState, p + vec2i(-1, 1)).r;
  let wt = clip(uState, p - vec2i(1, 1)).r;
  let ee = clip(uState, p + vec2i(2, 0)).r;
  let eed = clip(uState, p + vec2i(2, 1)).r;
  let eet = clip(uState, p + vec2i(2, -1)).r;
  let dd = clip(uState, p + vec2i(0, 2)).r;
  let dde = clip(uState, p + vec2i(1, 2)).r;
  let ddw = clip(uState, p + vec2i(-1, 2)).r;
  let pc = -u.uTension * (4.0 * (e.r + w + d.r + t) + ed + et + wd + wt - 20.0 * c.r) - cling(c);
  let pe = -u.uTension * (4.0 * (ee + c.r + ed + et) + eed + eet + d.r + t - 20.0 * e.r) - cling(e);
  let pd = -u.uTension * (4.0 * (ed + wd + dd + c.r) + dde + ddw + e.r + w - 20.0 * d.r) - cling(d);
  let x = select(ease(c.r, e.r) * (pc - pe), 0.0, p.x >= lim.x);
  let y = select(ease(c.r, d.r) * (pc - pd), 0.0, p.y >= lim.y);
  return vec4f(x, y, 0.0, 0.0);
}
`;

const SMOOTH_FRAG = `${NEAR}
fn bell(x: f32, reach: f32) -> f32 {
  let t = x / (reach + 1.0);
  return exp(-x * x / (2.0 * u.uSigma * u.uSigma)) * max(1.0 - t * t, 0.0);
}

@fragment
fn paint(v: Screen) -> @location(0) vec4f {
  if (nearAt(vec2i(v.spot.xy)).r < 0.5) {
    return vec4f(0.0);
  }
  let reach = ceil(u.uSigma * 3.6);
  var sum = tap(uFlux, v.uv).rg;
  var total = 1.0;
  for (var i = 0; i < 8; i++) {
    let near = f32(i) * 2.0 + 1.0;
    if (near > reach) {
      break;
    }
    let a = bell(near, reach);
    let b = bell(near + 1.0, reach);
    let weight = a + b;
    let off = u.uStep * (near + b / weight);
    sum += weight * (tap(uFlux, v.uv + off).rg + tap(uFlux, v.uv - off).rg);
    total += 2.0 * weight;
  }
  return vec4f(sum / total, 0.0, 0.0);
}
`;

const STIR = `
fn stirAt(p: vec2f) -> vec2f {
  var sum = vec2f(0.0);
  for (var i = 0; i < 4; i++) {
    let power = u.uForce[i];
    if (power > 0.0) {
      let hit = u.uHits[i];
      let d = p - hit.xy;
      let r = length(d);
      let reach = 40.0 + 70.0 * power;
      sum += d / max(r, 1.0) * power * 900.0 * exp(-hit.z * 11.0) * exp(-r * r / (reach * reach)) * min(r * 0.08, 1.0);
    }
  }
  return sum;
}
`;

const BANK_FRAG = `${NEAR}${NOISE}
fn vein(a: vec2f) -> f32 {
  return noise(vec2f(a.x * 0.040 + 1.7 * noise(a * 0.011), a.y * 0.0052)) + 0.5 * noise(vec2f(a.x * 0.105 + 9.0, a.y * 0.013));
}

@fragment
fn paint(v: Screen) -> @location(0) vec4f {
  let p = vec2i(v.spot.xy);
  if (nearAt(p).b < 0.5) {
    return vec4f(0.0);
  }
  let e = clip(uState, p + vec2i(1, 0)).a;
  let w = clip(uState, p - vec2i(1, 0)).a;
  let d = clip(uState, p + vec2i(0, 1)).a;
  let t = clip(uState, p - vec2i(0, 1)).a;
  let ed = clip(uState, p + vec2i(1, 1)).a;
  let et = clip(uState, p + vec2i(1, -1)).a;
  let wd = clip(uState, p + vec2i(-1, 1)).a;
  let wt = clip(uState, p - vec2i(1, 1)).a;
  let c = clip(uState, p).a;
  let slope = vec2f(2.0 * (e - w) + ed + et - wd - wt, 2.0 * (d - t) + ed + wd - et - wt) / 8.0;
  let steep = length(slope);
  let out2 = -slope / max(steep, 0.0001);
  let edge = smoothstep(0.03, 0.12, steep) * (1.0 - smoothstep(0.75, 1.0, c));
  var hang = 0.0;
  if (u.uHold > 0.0 && dot(u.uFall, u.uDown) > 0.0) {
    for (var i = 1; i <= 6; i++) {
      let k = f32(i) * 1.5;
      let below = clip(uState, p + vec2i(floor(u.uDown * k + 0.5))).a;
      hang = max(hang, (1.0 - smoothstep(0.3, 0.6, below)) * (1.0 - (k - 1.5) / 9.5));
    }
  }
  let side = vec2f(u.uDown.y, -u.uDown.x);
  let q = v.spot.xy * u.uCell + u.uFrom;
  let a = vec2f(dot(q, side), dot(q, u.uDown));
  let lean = clamp((vein(a + vec2f(5.0, 0.0)) - vein(a - vec2f(5.0, 0.0))) * u.uVein, -0.7, 0.7);
  let fall = u.uFall * (0.7 + 0.4 * vein(a)) + side * dot(u.uFall, u.uDown) * lean;
  return vec4f(fall - out2 * max(dot(fall, out2), 0.0) * edge, smoothstep(0.3, 0.55, c), u.uHold * hang * hang * (3.0 - 2.0 * hang));
}
`;

const APPLY_FRAG = `${NEAR}${STIR}
fn sink(h: f32, hold: f32) -> f32 {
  let x = max(h - u.uRest * 1.02 - hold, 0.0);
  let k = min(x, u.uDeep);
  return (k * k / 3.0 + u.uSlip * k / (k + 1.0)) * x;
}

fn carry(h: f32) -> f32 {
  let x = max(h - u.uRest * 1.02, 0.0);
  return x * smoothstep(0.0, 2.0, x);
}

fn face(q: f32, pull: f32, push: f32, a: f32, b: f32, near: vec4f, next: vec4f) -> f32 {
  let gate = min(near.z, next.z);
  let fall = select(sink(b, next.w), sink(a, near.w), pull > 0.0);
  let ride = select(carry(b), carry(a), push > 0.0);
  let thin = max(min(a, b) - u.uRest, 0.0);
  let f = gate * (q + u.uRate * (pull * fall + push * ride) + min(u.uLevel * thin * thin * thin, 0.11) * (a - b));
  let most = select(0.16, mix(0.16, 0.42, min(abs(pull) / max(length(u.uFall), 0.0001), 1.0)), f * pull > 0.0);
  return clamp(f, -most * max(b - u.uRest * 0.7, 0.0), most * max(a - u.uRest * 0.7, 0.0));
}

fn spill(pull: f32, h: f32) -> f32 {
  return clamp(u.uRate * max(pull, 0.0) * sink(h, 0.0), 0.0, 0.42 * max(h - u.uRest * 0.7, 0.0));
}

@fragment
fn paint(v: Screen) -> @location(0) vec4f {
  let p = vec2i(v.spot.xy);
  if (nearAt(p).b < 0.5) {
    return fetch(uState, p);
  }
  let lim = extent(uState) - 1;
  let s = fetch(uState, p);
  let h = s.r;
  let q = fetch(uFlux, p).rg;
  let qw = clip(uFlux, p - vec2i(1, 0)).r;
  let qt = clip(uFlux, p - vec2i(0, 1)).g;
  let c = clip(uBank, p);
  let e = clip(uBank, p + vec2i(1, 0));
  let w = clip(uBank, p - vec2i(1, 0));
  let d = clip(uBank, p + vec2i(0, 1));
  let t = clip(uBank, p - vec2i(0, 1));
  var push = vec4f(0.0);
  if (u.uStir > 0.5) {
    let m = v.spot.xy * u.uCell;
    push = vec4f(
      stirAt(m + vec2f(0.5 * u.uCell, 0.0)).x,
      stirAt(m - vec2f(0.5 * u.uCell, 0.0)).x,
      stirAt(m + vec2f(0.0, 0.5 * u.uCell)).y,
      stirAt(m - vec2f(0.0, 0.5 * u.uCell)).y
    );
  }
  var fe = face(q.x, 0.5 * (c.x + e.x), push.x, h, clip(uState, p + vec2i(1, 0)).r, c, e);
  var fw = face(qw, 0.5 * (w.x + c.x), push.y, clip(uState, p - vec2i(1, 0)).r, h, w, c);
  var fd = face(q.y, 0.5 * (c.y + d.y), push.z, h, clip(uState, p + vec2i(0, 1)).r, c, d);
  var ft = face(qt, 0.5 * (t.y + c.y), push.w, clip(uState, p - vec2i(0, 1)).r, h, t, c);
  if (p.x >= lim.x) {
    fe = spill(u.uFall.x, h);
  }
  if (p.x <= 0) {
    fw = -spill(-u.uFall.x, h);
  }
  if (p.y >= lim.y) {
    fd = spill(u.uFall.y, h);
  }
  if (p.y <= 0) {
    ft = -spill(-u.uFall.y, h);
  }
  return vec4f(h - fe + fw - fd + ft, s.gba);
}
`;

const DRIP_FRAG = `${NOISE}${SITES}
fn look(p: vec2f) -> vec4f {
  return clip(uState, vec2i(p / u.uCell));
}

fn filmAt(p: vec2f) -> f32 {
  return max(look(p).r - u.uRest, 0.0);
}

fn ledgeAt(p: vec2f) -> f32 {
  return step(0.4, clip(uInk, vec2i(p / u.uCell)).b);
}

@fragment
fn paint(v: Screen) -> @location(0) vec4f {
  let at = vec2i(v.spot.xy);
  let d = fetch(uDrips, at);
  let key = floor(v.spot.xy) + u.uBase;
  let luck = luckOf(key);
  let home = homeOf(key);
  let side = vec2f(-u.uDown.y, u.uDown.x);
  let size = vec2f(extent(uState)) * u.uCell;
  if (d.z <= 0.0) {
    let here = look(home);
    if (d.z < 0.0) {
      return select(d, vec4f(0.0), here.a < 0.1);
    }
    let wet = max(look(home + u.uDown * 13.0).a, look(home + u.uDown * 24.0).a);
    let inside = step(0.0, home.x) * step(0.0, home.y) * step(home.x, size.x) * step(home.y, size.y);
    let ready = inside * step(0.6, here.a) * step(wet, 0.1);
    var need = u.uNeed + 4.0 * luck.z * luck.z;
    if (ready > 0.0) {
      let gap = mix(16.0, 170.0, luck.y * luck.y);
      let lim = extent(uDrips) - 1;
      for (var j = -3; j <= 3; j++) {
        for (var i = -7; i <= 7; i++) {
          let id = at + vec2i(i, j);
          if (id.x < 0 || id.y < 0 || id.x > lim.x || id.y > lim.y || (i == 0 && j == 0)) {
            continue;
          }
          let other = fetch(uDrips, id);
          if (other.z == 0.0) {
            continue;
          }
          let away = abs(dot(homeOf(key + vec2f(f32(i), f32(j))) - home, side));
          need += 5.0 * (1.0 - smoothstep(gap * 0.7, gap, away)) * select(0.5, 1.0, other.z > 0.0);
        }
      }
      need = min(need, u.uNeed + 9.0);
    }
    let charge = ready * max(d.w + clamp(here.r - u.uRest - need, -1.0, 6.0) * u.uDt * 1.8, 0.0);
    return select(vec4f(0.0, 0.0, 0.0, charge), vec4f(0.0, 0.0, u.uDrop * 0.4, 1.0), charge > 0.3);
  }
  let p = home + d.xy;
  var r = d.z;
  let q = p + u.uFrom;
  let film = 0.34 * filmAt(p) + 0.22 * (filmAt(p - u.uDown * r * 0.7) + filmAt(p + side * r * 0.5) + filmAt(p - side * r * 0.5));
  let ledge = ledgeAt(p + u.uDown * r) - ledgeAt(p - u.uDown * r);
  let gone = dot(d.xy, u.uDown);
  let limit = select(14.0 + 130.0 * luck.y, 4000.0, luck.x < 0.42);
  let hold = u.uCling + 1.5 * noise(q * vec2f(0.035, 0.021) + luck.x * 31.0) + 2.2 * max(ledge, 0.0) + 4.5 * smoothstep(limit * 0.6, limit, gone);
  let want = min(u.uHaste * max(film - hold, 0.0), 460.0);
  let speed = mix(d.w, want, 1.0 - exp(-u.uDt * select(9.0, 3.2, want > d.w)));
  let along = dot(q, u.uDown);
  let sway = 0.34 * (noise(vec2f(along * 0.013, luck.w * 57.0)) - 0.5) + 0.22 * (noise(vec2f(along * 0.05, luck.w * 91.0)) - 0.5);
  let moved = (u.uDown + side * sway) * speed * u.uDt;
  let slow = 1.0 - smoothstep(12.0, 110.0, speed);
  let goal = u.uDrop * (0.42 + 0.75 * luck.w * luck.w * luck.w + 0.6 * smoothstep(1.5, 8.0, film)) * (0.86 + 0.28 * noise(vec2f(along * 0.03, luck.x * 90.0))) * (1.0 + 0.22 * slow);
  r += (goal - r) * (1.0 - exp(-u.uDt * 3.5));
  let ahead = min(look(p + u.uDown * (r * 1.3 + 6.0)).a, look(p + u.uDown * (r * 3.0 + 8.0)).a);
  let over = look(p).a < 0.25 || ahead > 0.6 || p.y > size.y + 40.0 || p.y < -40.0 || p.x < -40.0 || p.x > size.x + 40.0;
  return select(vec4f(d.xy + moved, r, speed), vec4f(0.0, 0.0, -1.0, 0.0), over);
}
`;

const FINGER_FRAG = `
@fragment
fn paint(v: Screen) -> @location(0) vec4f {
  var load = fetch(uFinger, vec2i(0)).r * exp(-u.uDt * 0.35);
  let along = u.uBrush.zw - u.uBrush.xy;
  let far = length(along);
  let side = vec2f(-along.y, along.x) / max(far, 0.0001) * u.uTouch.x * 0.5;
  var film = 0.0;
  for (var j = -1; j <= 1; j++) {
    for (var i = 0; i < 4; i++) {
      let p = u.uBrush.xy + along * (f32(i) + 0.5) * 0.25 + side * f32(j);
      let s = clip(uState, vec2i(p / u.uCell));
      film += max(s.r - u.uRest, 0.0) * step(0.5, s.a) / 12.0;
    }
  }
  load *= exp(-far / 210.0);
  load += max(film - load, 0.0) * (1.0 - exp(-far / 22.0));
  return vec4f(min(load, 5.0), 0.0, 0.0, 1.0);
}
`;

const SWEEP = `
fn sweptOff(m: vec2f) -> vec2f {
  let along = u.uBrush.zw - u.uBrush.xy;
  return m - u.uBrush.xy - along * clamp(dot(m - u.uBrush.xy, along) / max(dot(along, along), 0.0001), 0.0, 1.0);
}

fn sweep(m: vec2f) -> vec3f {
  let along = u.uBrush.zw - u.uBrush.xy;
  let way = along / max(length(along), 0.0001);
  let off = sweptOff(m);
  let far = length(off) / u.uTouch.x;
  let page = m + u.uFrom;
  let lane = dot(page, vec2f(-way.y, way.x));
  let run = dot(page, way);
  let comb = 0.15 + 1.5 * smoothstep(0.35, 0.8, noise(vec2f(lane * 0.26, run * 0.012)) * 0.7 + 0.45 * noise(vec2f(lane * 0.62 + 5.0, run * 0.025)));
  let aside = abs(dot(off, vec2f(-way.y, way.x))) / max(length(off), 0.0001);
  let side = smoothstep(0.7, 1.0, far) * (1.0 - smoothstep(1.05, 1.45, far)) * smoothstep(0.86, 0.98, aside) * min(length(along) / u.uTouch.x, 1.0);
  return vec3f((1.0 - smoothstep(0.55, 0.95, far)) * u.uTouch.y, side * u.uTouch.y, comb);
}
`;

const FRONT = `
fn reachAt(p: vec2f) -> f32 {
  let q = p + u.uFrom;
  let rough = 90.0 * (noise(q * 0.009) - 0.5) + 26.0 * (noise(q * 0.028 + 3.0) - 0.5);
  var most = 0.0;
  for (var i = 0; i < 8; i++) {
    let f = u.uFronts[i];
    if (f.z > 0.0) {
      most = max(most, 1.0 - smoothstep(-26.0, 6.0, length(p - f.xy) + rough * min(f.z / 150.0, 1.0) - f.z));
    }
  }
  return most;
}
`;

const MELT_FRAG = `${NOISE}${FRONT}${SWEEP}
fn coatAt(p: vec2i) -> f32 {
  return clip(uState, p).a;
}

fn ringAt(p: vec2i, far: i32, near: i32) -> f32 {
  return coatAt(p + vec2i(far, 0)) + coatAt(p - vec2i(far, 0)) + coatAt(p + vec2i(0, far)) + coatAt(p - vec2i(0, far))
    + coatAt(p + vec2i(near, near)) + coatAt(p + vec2i(-near, near)) + coatAt(p + vec2i(near, -near)) + coatAt(p - vec2i(near, near));
}

@fragment
fn paint(v: Screen) -> @location(0) vec4f {
  let p = vec2i(v.spot.xy);
  let m = v.spot.xy * u.uCell;
  let s = fetch(uState, p);
  let ink = fetch(uInk, p);
  let fed = fetch(uEmit, p);
  let past = fetch(uAux, p).b;
  let below = m.y - u.uSink;
  if (below > 16.0) {
    return vec4f(u.uRest, 1.0, 0.0, 0.0);
  }
  let reach = reachAt(m);
  let calm = 1.0 - reach;
  var h = s.r + fed.r + fetch(uPast, p).r * past * (1.0 - exp(-u.uShed * u.uDt));
  let film = smoothstep(u.uRest * 1.25, u.uRest * 1.9, h);
  var wet = max(max(s.b, reach), film);
  let least = ink.g;
  var left = s.g;
  let spot = m + u.uFrom;
  let seep = 0.62 * noise(spot * 0.024 + 31.0) + 0.38 * noise(spot * 0.071 + 5.0);
  let pace = u.uMelt * reach * (1.0 - min(u.uHeal, 1.0) * calm)
    * mix(
      0.1 + 0.4 * noise(spot * 0.06),
      mix(0.75 + 0.5 * noise(spot * 0.012), 0.12 + 2.4 * smoothstep(0.54, 0.74, seep) + 1.5 * smoothstep(0.0, 1.2, h - u.uRest) + 0.8 * (1.0 - left), smoothstep(0.3, 1.6, ink.r)),
      step(0.9, ink.b)
    );
  let after = select(left, max(left * exp(-pace * u.uDt), least), left > least);
  h += ink.r * (left - after);
  h += u.uPump * u.uDt * 9.0 * reach * step(0.9, ink.b) * smoothstep(1.2, 3.0, ink.r) * smoothstep(0.56, 0.8, noise(spot * vec2f(0.021, 0.013) + 57.0));
  left = after + (1.0 - after) * (1.0 - exp(-u.uHeal * calm * u.uDt));
  h = u.uRest + (h - u.uRest) * exp(-u.uSoak * calm * u.uDt);
  if (u.uTorn > 0.5 && fetch(uTear, p).r > 0.5) {
    h = min(h, u.uRest);
  }
  wet *= 1.0 - calm * (1.0 - film) * smoothstep(0.9, 1.0, left) * (1.0 - exp(-u.uFade * u.uDt));
  var coat = max(max(s.a, fed.b), smoothstep(u.uRest * 1.15, u.uRest * 2.1, h));
  if (coat < 0.999 && calm < 0.5) {
    let bulge = 0.5 + (ringAt(p, 3, 2) / 8.0 - 0.5 - u.uFillet) * 2.6;
    let shut = ringAt(p, 7, 5) / 8.0;
    coat = max(coat, min(max(clamp(bulge, 0.0, 1.0), smoothstep(0.78, 0.94, shut)), coat + u.uDt * 4.0));
    let up = vec2i(floor(-u.uDown + 0.5));
    let load = max(clip(uState, p + up * 2).r, clip(uState, p + up * 4).r) - u.uRest;
    let hold = 2.4 + 5.5 * noise(spot * vec2f(0.03, 0.01) + 21.0);
    let creep = u.uSag * smoothstep(hold, hold + 3.0, load);
    coat += u.uDt / u.uCell * creep * max(coatAt(p + up) - s.a, 0.0);
  }
  coat *= exp(-(u.uDrain + u.uSoak * calm * 0.8) * u.uDt);
  if (u.uClear > 0.0) {
    let k = pow(abs(v.spot.xy * u.uCell / u.uView * 2.0 - 1.0), vec2f(3.0));
    let inner = 1.0 - smoothstep(u.uOpen - 0.16, u.uOpen + 0.12, pow(k.x + k.y, 0.3333) + 0.16 * (noise(spot * 0.011 + 3.0) - 0.5));
    h = u.uRest + (h - u.uRest) * exp(-u.uClear * inner * u.uDt);
    coat *= exp(-u.uClear * 0.7 * inner * u.uDt);
  }
  if (u.uTouch.y > 0.0) {
    let swept = sweep(m);
    let carried = fetch(uFinger, vec2i(0)).r;
    let wetted = step(u.uRest * 1.1, h) * step(0.5, coat);
    h = mix(h, u.uRest + min(carried * 0.5 * swept.z, 1.1), swept.x * 0.92);
    h += swept.y * (0.7 * carried + 0.9 * wetted);
    coat = max(coat, clamp(0.5 + (u.uTouch.x * 0.86 * (0.8 + 0.3 * swept.z) - length(sweptOff(m))) / (4.0 * u.uCell), 0.0, 1.0) * smoothstep(0.05, 0.3, carried * (0.4 + swept.z)));
    wet = max(wet, swept.x * smoothstep(0.1, 0.4, carried));
  }
  if (calm > 0.99 && left > 0.996) {
    left = 1.0;
  }
  if (wet < 0.004) {
    wet = 0.0;
  }
  if (coat < 0.004) {
    coat = 0.0;
  }
  if (below > 0.0) {
    h = mix(h, u.uRest, 0.25);
  }
  return vec4f(max(h, u.uRest * 0.4), left, wet, coat);
}
`;

const DRIFT_FRAG = `${NEAR}${NOISE}${STIR}${SWEEP}
@fragment
fn paint(v: Screen) -> @location(0) vec4f {
  let p = vec2i(v.spot.xy);
  let m = v.spot.xy * u.uCell;
  let here = fetch(uState, p);
  let wet = here.b;
  var speed = vec2f(0.0);
  let wetted = nearAt(p).b > 0.5;
  for (var j = -1; wetted && j <= 1; j++) {
    for (var i = -1; i <= 1; i++) {
      let q = p + vec2i(i, j) * 2;
      let x = max(clip(uState, q).r - u.uRest * 1.02, 0.0);
      let k = min(x, u.uDeep);
      let flow = clip(uFlux, q).rg / (u.uRate * max(x, 1.5));
      speed += (u.uFall * k * k / 3.0 + clamp(flow, vec2f(-220.0), vec2f(220.0)) * smoothstep(0.0, 1.0, x)) / 9.0;
    }
  }
  let picture = step(0.75, fetch(uInk, p).b);
  speed *= 0.5 * wet * picture;
  if (u.uStir > 0.5) {
    speed += stirAt(m) * 0.35 * mix(0.25, 1.0, wet * picture);
  }
  speed *= min(1.0, 420.0 / max(length(speed), 0.001));
  let aux = tap(uAux, v.uv - speed * u.uDt / (u.uCell * u.uGrid));
  var moved = (aux.rg + speed * u.uDt) * exp(-u.uHeal * u.uDt);
  if (dot(moved, moved) < 0.0025) {
    moved = vec2f(0.0);
  }
  let kept = fetch(uAux, p).ba;
  let past = kept.x * exp(-u.uShed * u.uDt);
  let film = here.r - u.uRest;
  var wiped = kept.y * exp(-u.uDt * 1.8 * smoothstep(1.0, 2.8, film));
  let page = m + u.uFrom;
  let lane = vec2f(page.x * u.uDown.y - page.y * u.uDown.x, dot(page, u.uDown));
  let comb = smoothstep(0.2, 0.75, 0.65 * noise(lane * vec2f(0.085, 0.006)) + 0.35 * noise(lane * vec2f(0.21, 0.012) + 9.0));
  let dry = (1.0 - smoothstep(0.35, 1.5, film)) * smoothstep(0.5, 0.9, here.a);
  wiped += (0.35 + 0.6 * comb - wiped) * step(wiped, 0.35 + 0.6 * comb) * (1.0 - exp(-u.uDt * u.uDry * dry));
  if (u.uTouch.y > 0.0) {
    let swept = sweep(m);
    wiped = mix(wiped, clamp(1.15 - 0.6 * swept.z, 0.0, 1.0), swept.x);
  }
  return vec4f(moved, select(past, 0.0, past < 0.004), select(wiped, 0.0, wiped < 0.004));
}
`;

const TEAR_FRAG = `${NOISE}
@fragment
fn paint(v: Screen) -> @location(0) vec4f {
  let p = v.uv * u.uGrid * u.uCell;
  let page = p + u.uFrom;
  let ragged = (noise(page * 0.16) - 0.5) * 0.9 + (noise(page * 0.45 + 7.0) - 0.5) * 0.5;
  let fill = 0.62 + 0.5 * noise(page * 0.045 + 3.0);
  let last = i32(u.uCount) - 1;
  var open = -64.0;
  var blood = -64.0;
  var pull = vec3f(0.0);
  var sum = vec2f(0.0);
  for (var i = 0; i < last; i++) {
    let a = u.uPoints[i];
    let b = u.uPoints[i + 1];
    if (b.w < -50.0) {
      sum += pull.xy / max(pull.z, 0.0000001);
      pull = vec3f(0.0);
    } else if (a.w > -50.0) {
      let along = b.xy - a.xy;
      let q = p - a.xy;
      let t = clamp(dot(q, along) / max(dot(along, along), 0.001), 0.0, 1.0);
      let d = q - along * t;
      let len = length(d);
      var wide = mix(a.z, b.z, t);
      wide += ragged * min(wide * 0.3, 1.6);
      var side = vec2f(-along.y, along.x) / max(length(along), 0.001);
      if (dot(side, u.uDown) < 0.0) {
        side = -side;
      }
      let across = dot(d, side);
      let margin = wide - len;
      open = max(open, margin);
      let full = mix(a.w, b.w, t) * fill;
      blood = max(blood, min(margin + 0.8, across + wide - 2.0 * wide * (1.0 - full)));
      let far = max(len - wide, 0.0) / (16.0 + wide * 2.6);
      let weight = exp(-len * 0.11);
      pull += vec3f(d / max(len, 0.01) * wide * exp(-far * far * 1.6 - far * 0.5), 1.0) * weight;
    }
  }
  if (pull.z > 0.0) {
    sum += pull.xy / max(pull.z, 0.0000001);
  }
  for (var i = 0; i < 4; i++) {
    let hit = u.uHits[i];
    let power = u.uForce[i];
    if (power > 0.0) {
      let d = p - hit.xy;
      let r = length(d);
      let s = (r - hit.z * 760.0) / (26.0 + 44.0 * power);
      let fade = exp(-hit.z * 5.5) * power / (1.0 + r * 0.004);
      sum += d / max(r, 1.0) * fade * hit.w * (exp(-s * s) - 0.7 * exp(-(s + 1.6) * (s + 1.6) * 0.8));
      sum -= d / max(r, 1.0) * power * 0.7 * hit.w * exp(-hit.z * 9.0) * exp(-r * r / (900.0 + 5200.0 * power)) * min(r * 0.05, 1.0);
    }
  }
  return vec4f(max(open, -64.0), sum, max(blood, -64.0));
}
`;

const SCOUT_FRAG = `
@fragment
fn paint(v: Screen) -> @location(0) vec4f {
  let corner = vec2i(v.spot.xy) * 4;
  let lim = extent(uState) - 1;
  let middle = (floor(v.spot.xy) + 0.5) * 4.0 * u.uCell;
  var front = 0.0;
  for (var i = 0; i < 8; i++) {
    let f = u.uFronts[i];
    if (f.z > 0.0 && length(middle - f.xy) < f.z + 80.0 + 4.0 * u.uCell) {
      front = 1.0;
    }
  }
  var live = 0.0;
  if (u.uTouch.y > 0.0) {
    let along = u.uBrush.zw - u.uBrush.xy;
    let t = clamp(dot(middle - u.uBrush.xy, along) / max(dot(along, along), 0.0001), 0.0, 1.0);
    if (length(middle - u.uBrush.xy - along * t) < u.uTouch.x + 4.0 * u.uCell) {
      live = 1.0;
    }
  }
  var most = 0.0;
  var fed = 0.0;
  var coat = 0.0;
  var marks = 0.0;
  var past = 0.0;
  for (var j = 0; j < 4; j++) {
    for (var i = 0; i < 4; i++) {
      let q = min(corner + vec2i(i, j), lim);
      let s = fetch(uState, q);
      most = max(most, abs(s.r - u.uRest));
      coat = max(coat, s.a);
      past = max(past, s.b);
      marks = max(marks, 1.0 - s.g);
      if (s.b > 0.0) {
        marks = max(marks, step(0.2, fetch(uZone, vec2i((vec2f(q) + 0.5) * u.uCell)).g));
      }
      if (u.uTorn > 0.5) {
        let tear = fetch(uTear, q);
        if (tear.r > -2.0 || abs(tear.g) + abs(tear.b) > 0.12) {
          marks = 1.0;
        }
        if (max(tear.r, tear.a) > -2.0) {
          coat = 1.0;
        }
      }
    }
  }
  for (var j = 0; j < 2; j++) {
    for (var i = 0; i < 2; i++) {
      let at = (vec2f(corner) + 1.0 + 2.0 * vec2f(f32(i), f32(j))) / vec2f(lim + 1);
      let e = tap(uEmit, at);
      let a = tap(uAux, at);
      fed = max(fed, e.r + e.g + e.b);
      past = max(past, a.b + abs(a.r) + abs(a.g));
    }
  }
  live = max(live, max(step(u.uRest * select(0.12, 0.02, front > 0.5), most), step(0.000001, fed)));
  let wet = max(live, max(step(u.uRest * 0.03, most), step(0.000001, coat)));
  marks = step(0.000001, marks);
  return vec4f(max(max(wet, marks), max(front, step(0.000001, past))), marks, live, wet);
}
`;

const NEAR_FRAG = `
@fragment
fn paint(v: Screen) -> @location(0) vec4f {
  let p = vec2i(v.spot.xy);
  var most = vec4f(0.0);
  for (var j = -2; j <= 2; j++) {
    for (var i = -2; i <= 2; i++) {
      let s = clip(uImage, p + vec2i(i, j));
      most = max(most, vec4f(s.a, select(vec3f(0.0), vec3f(s.g, s.a, 0.0), max(abs(i), abs(j)) < 2)));
    }
  }
  return most;
}
`;

const TILES_FRAG = `
@fragment
fn paint(v: Screen) -> @location(0) vec4f {
  let corner = vec2i(v.spot.xy) * 4;
  var most = vec4f(0.0);
  for (var j = 0; j < 4; j++) {
    for (var i = 0; i < 4; i++) {
      most = max(most, clip(uImage, corner + vec2i(i, j)));
    }
  }
  return most;
}
`;

const GROW_FRAG = `
@fragment
fn paint(v: Screen) -> @location(0) vec4f {
  let p = vec2i(v.spot.xy);
  var most = vec4f(0.0);
  for (var j = -1; j <= 1; j++) {
    for (var i = -1; i <= 1; i++) {
      most = max(most, clip(uImage, p + vec2i(i, j)));
    }
  }
  return most;
}
`;

const LEAN_FRAG = `${NEAR}
@fragment
fn paint(v: Screen) -> @location(0) vec4f {
  let p = vec2i(v.spot.xy);
  if (nearAt(p).b < 0.5) {
    return vec4f(0.0);
  }
  var sum = vec4f(0.0);
  for (var i = -3; i <= 3; i++) {
    let x = f32(i);
    let q = p + vec2i(i, 0);
    let s = clip(uState, q);
    if (u.uTorn > 0.5 && clip(uTear, q).r >= 0.5) {
      continue;
    }
    let k = exp(-x * x / 5.2) * smoothstep(0.25, 0.7, s.a);
    sum += k * vec4f(1.0, x, vec2f(1.0, x) * (s.r - u.uRest));
  }
  return sum;
}
`;

const MASS_FRAG = `${NEAR}
@fragment
fn paint(v: Screen) -> @location(0) vec4f {
  let p = vec2i(v.spot.xy);
  if (nearAt(p).b < 0.5) {
    return vec4f(0.0);
  }
  var sum = vec3f(0.0);
  var mass = 0.0;
  for (var i = -3; i <= 3; i++) {
    let x = f32(i);
    let q = p + vec2i(i, 0);
    let a = clip(uState, q).a;
    let k = exp(-x * x * 0.5);
    sum += k * vec3f(max(a, clip(uEmit, q).g), select(vec2f(0.0), vec2f(1.0, x) * a, abs(i) < 3));
    mass += k;
  }
  return vec4f(sum.x / mass, sum.yz, 0.0);
}
`;

const SKIN_FRAG = `${NEAR}
@fragment
fn paint(v: Screen) -> @location(0) vec4f {
  let p = vec2i(v.spot.xy);
  if (nearAt(p).b < 0.5) {
    return vec4f(0.0);
  }
  var sum = 0.0;
  var total = 0.0001;
  var coat = 0.0;
  var mass = 0.0;
  var slope = vec2f(0.0);
  var centre = vec2f(0.0);
  for (var j = -3; j <= 3; j++) {
    let y = f32(j);
    let q = p + vec2i(0, j);
    let s = clip(uLean, q);
    let k = exp(-y * y / 5.2);
    let near = exp(-y * y * 0.5);
    coat += near * clip(uMass, q).r;
    mass += near;
    total += k * s.r;
    centre += k * vec2f(s.g, y * s.r);
    sum += k * s.b;
    slope += k * vec2f(s.a, y * s.b);
  }
  sum /= total;
  return vec4f(max(sum, 0.0), (slope - sum * centre) / (total * u.uCell * 1.35), coat / mass);
}
`;

const BROAD_FRAG = `${NEAR}
@fragment
fn paint(v: Screen) -> @location(0) vec4f {
  let p = vec2i(v.spot.xy);
  if (nearAt(p).r < 0.5) {
    return vec4f(0.0);
  }
  let first = u.uFirst > 0.5;
  let way = select(vec2i(0, 1), vec2i(1, 0), first);
  let wide = 5.4 / u.uCell;
  var sum = vec4f(0.0);
  var total = 0.0;
  for (var i = -7; i <= 7; i++) {
    let x = f32(i);
    let k = exp(-x * x / (2.0 * wide * wide));
    let s = clip(uImage, p + way * i);
    if (first) {
      sum += k * vec4f(s.a, s.a * x, max(s.r - u.uRest, 0.0) * s.a, 0.0);
    } else {
      sum += k * vec4f(s.r, s.g, s.r * x, s.b);
    }
    total += k;
  }
  let slope = 1.0 / (wide * wide * u.uCell);
  return sum / total * select(vec4f(1.0, 1.0, slope, 1.0), vec4f(1.0, slope, 1.0, 1.0), first);
}
`;

const TINT_FRAG = `${NEAR}
@fragment
fn paint(v: Screen) -> @location(0) vec4f {
  let p = vec2i(v.spot.xy);
  let near = nearAt(p);
  if (max(near.g, near.b) < 0.5) {
    return vec4f(1.0, 0.0, 0.0, 0.0);
  }
  var sum = vec2f(0.0);
  var slope = vec2f(0.0);
  var total = 0.0;
  for (var j = -2; j <= 2; j++) {
    let y = f32(j);
    let k = exp(-y * y * 0.5);
    let s = clip(uMass, p + vec2i(0, j)).gb;
    slope += k * vec2f(s.y, y * s.x);
    total += k;
    if (abs(j) > 1) {
      continue;
    }
    for (var i = -1; i <= 1; i++) {
      sum += select(1.0, 2.0, i == 0) * select(1.0, 2.0, j == 0) * clip(uState, p + vec2i(i, j)).gb;
    }
  }
  return vec4f(sum / 16.0, slope / (total * total * u.uCell));
}
`;

const SOFT_FRAG = `${LINEAR}
@fragment
fn paint(v: Screen) -> @location(0) vec4f {
  var sum = vec3f(0.0);
  var total = 0.0001;
  for (var j = 0; j < 4; j++) {
    for (var i = 0; i < 4; i++) {
      let at = v.spot.xy * u.uCell + (vec2f(f32(i), f32(j)) - 1.5) * 4.6 + u.uShift;
      if (at.x < 0.0 || at.y < 0.0 || at.x > u.uView.x || at.y > u.uView.y) {
        continue;
      }
      sum += linear(tap(uPage, at / u.uView).rgb);
      total += 1.0;
    }
  }
  return vec4f(sum / total, 1.0);
}
`;

const MATTER = `${NOISE}
const SUN = vec2f(-0.64, -0.77);

fn through(d: f32) -> vec3f {
  let a = u.uAbsorbA.rgb * exp(-u.uAbsorbB.rgb * d) + (1.0 - u.uAbsorbA.rgb) * exp(-u.uAbsorbC.rgb * d);
  let rest = vec3f(u.uAbsorbA.a, u.uAbsorbB.a, u.uAbsorbC.a);
  return rest + (1.0 - rest) * a;
}

fn slab(x: f32, size: f32, blur: f32) -> f32 {
  return clamp((size + blur - abs(x)) / (2.0 * blur), 0.0, min(1.0, size / blur));
}

fn mirror(at: vec2f, slope: vec2f) -> vec2f {
  let n = normalize(vec3f(-slope, 1.0));
  let view = normalize(vec3f((u.uView * 0.5 - at) / (3.4 * u.uView.x), 1.0));
  let r = reflect(-view, n);
  let q = select(r.xy / max(r.z, 0.03), normalize(r.xy + 0.00001) * 33.0, r.z < 0.03);
  return q + u.uGaze;
}

fn window(q: vec2f, blur: f32) -> f32 {
  var w = q - vec2f(-0.40, -0.34);
  w.x += w.y * 0.10;
  let sash = slab(w.x + 0.105, 0.085, blur) + slab(w.x - 0.085, 0.075, blur);
  return sash * slab(w.y, 0.25, blur) * (1.0 - 0.92 * slab(w.y + 0.02, 0.016, blur)) * mix(1.0, 0.6, smoothstep(-0.2, 0.25, w.y));
}

fn room(q: vec2f, blur: f32) -> f32 {
  let b = 0.012 + blur;
  let crisp = window(q, b) * smoothstep(0.10, 0.34, 0.2 / b);
  let halo = window(q, b + 0.12) * 0.018;
  let lamp = slab(q.x - 0.78, 0.13, b + 0.05) * slab(q.y + 0.30, 0.26, b + 0.05) * 0.05;
  return u.uWindow * (crisp + halo + lamp) + 0.02;
}

fn blood(under: vec3f, slope: vec2f, d: f32, q: vec2f, blur: f32, wet: f32) -> vec3f {
  let tilt = min(length(slope), 1.4);
  let up = 1.0 / sqrt(1.0 + tilt * tilt);
  let away = clamp(dot(slope, SUN) * 1.1, 0.0, 1.0);
  var colour = under * through(d) + u.uFloor * (1.0 - exp(-5.0 * d));
  colour += u.uGlow * away * away * exp(-d * 4.5) * (1.0 - exp(-d * 40.0)) * through(0.05);
  let fresnel = 0.0233 + 0.9767 * pow(1.0 - up, 5.0);
  let spec = fresnel * room(q, blur) * wet * u.uGloss;
  return 1.0 - (1.0 - colour) * exp(-spec * vec3f(1.0, 0.975, 0.955));
}
`;

const SURFACE = `${TONES}${MATTER}
struct Taps {
  at: vec4f,
  share: vec4f,
}

fn tapsAt(g: vec2f) -> Taps {
  let x = g - 0.5;
  let i = floor(x);
  let f = x - i;
  let f2 = f * f;
  let f3 = f2 * f;
  let w0 = (1.0 - 3.0 * f + 3.0 * f2 - f3) / 6.0;
  let w1 = (4.0 - 6.0 * f2 + 3.0 * f3) / 6.0;
  let g0 = w0 + w1;
  let g1 = 1.0 - g0;
  let a = (w1 / g0 - 0.5 + i) / u.uGrid;
  let b = (f3 / 6.0 / g1 + 1.5 + i) / u.uGrid;
  return Taps(vec4f(a, b), vec4f(g0, g1));
}

fn blend(image: texture_2d<f32>, t: Taps) -> vec4f {
  let top = tap(image, t.at.xy) * t.share.x + tap(image, t.at.zy) * t.share.z;
  let low = tap(image, t.at.xw) * t.share.x + tap(image, t.at.zw) * t.share.z;
  return top * t.share.y + low * t.share.w;
}

fn spline(image: texture_2d<f32>, g: vec2f) -> vec4f {
  return blend(image, tapsAt(g));
}

fn brim(m: f32) -> f32 {
  let x = clamp(m, 0.0, 1.0);
  return sqrt(x * (2.0 - x));
}

fn swell(w: f32) -> vec2f {
  let t = clamp((w - 0.25) / 0.75, 0.0, 1.0);
  return vec2f(t * t * (3.0 - 2.0 * t), 8.0 * t * (1.0 - t));
}

fn rill(p: vec2f) -> vec2f {
  let i = floor(p);
  let f = fract(p);
  let w = f * f * (3.0 - 2.0 * f);
  let d = 6.0 * f * (1.0 - f);
  let a = hash(i);
  let b = hash(i + vec2f(1.0, 0.0));
  let c = hash(i + vec2f(0.0, 1.0));
  let e = hash(i + vec2f(1.0, 1.0));
  return d * vec2f(mix(b - a, e - c, w.y), mix(c - a, e - b, w.x));
}

fn heightAt(p: vec2f) -> f32 {
  let s = tap(uSkin, (p + u.uSlide) / u.uSpan);
  var x = 0.0;
  if (s.a > 0.5) {
    let w = tap(uBroad, (p + u.uSlide) / u.uSpan);
    x = (s.r + u.uDome * swell(w.r).x * smoothstep(0.0, 1.6, w.a)) * brim((s.a - 0.5) * u.uBrim);
  }
  if (u.uTorn > 0.5) {
    x = max(x, tap(uTear, p / u.uSpan).a);
  }
  return u.uTall * x;
}

fn pale(c: vec3f) -> vec3f {
  let g = max(log(max(c.r, 0.0008) / max(c.g, 0.0008)), 0.0);
  let b = max(log(max(c.r, 0.0008) / max(c.b, 0.0008)), 0.0);
  let k = vec3f(c.r, c.g * exp(0.85 * g), c.b * exp(0.72 * b));
  let y = max(luma(k), 0.0004);
  let lifted = select(0.08 + 0.85 * pow(y, 0.4), 0.018 + 0.6 * pow(y, 0.66), u.uDark > 0.5);
  return mix(k, vec3f(y), 0.62) * vec3f(0.975, 1.0, 1.03) / y * lifted;
}

fn ripple(lane: vec2f) -> vec2f {
  let wave = 0.62 * rill(vec2f(lane.x * 0.021, lane.y * 0.0062 - u.uRun * 0.0062)) + 0.38 * rill(vec2f(lane.x * 0.047 + 7.0, lane.y * 0.013 - u.uRun * 0.013 + 3.0));
  return vec2f(u.uDown.y, -u.uDown.x) * wave.x + u.uDown * wave.y * 0.8;
}
`;

const EDGE_FRAG = `${SURFACE}${NEAR}
@fragment
fn paint(v: Screen) -> @location(0) vec4f {
  let q = vec2i(v.spot.xy);
  let near = nearAt(q);
  if (max(near.g, near.b) < 0.5) {
    return vec4f(0.0);
  }
  let p = v.spot.xy * u.uCell - u.uSlide;
  var shadow = 0.0;
  var total = 0.0;
  for (var j = -1; j <= 1; j++) {
    for (var i = 0; i < 3; i++) {
      let f = (f32(i) + 0.4) / 3.0;
      let weight = 1.0 - f * 0.7;
      let aside = vec2f(-SUN.y, SUN.x) * f32(j) * (0.8 + 4.0 * f);
      shadow += weight * min(heightAt(p + SUN * (0.6 + 9.0 * f) + aside), 5.0);
      total += weight;
    }
  }
  shadow /= total;
  let seen = max(near.g, max(step(0.1, fetch(uSkin, q).a), step(0.02, shadow)));
  return vec4f(seen, shadow, 0.0, 0.0);
}
`;

const LIGHT_FRAG = `${SURFACE}${BEAT}
@fragment
fn paint(v: Screen) -> @location(0) vec4f {
  let p = v.uv * u.uSpan;
  let at = p + u.uShift;
  let film = p + u.uSlide;
  let edge = tap(uEdge, film / u.uSpan);
  let moved = beatAt(at);
  let here = at + moved;
  if (edge.r <= 0.0) {
    if (u.uFull > 0.5) {
      return vec4f(pageAt(uPage, here, moved), 1.0);
    }
    return vec4f(0.0);
  }
  let mark = film + u.uFrom;
  let lane = vec2f(dot(mark, vec2f(u.uDown.y, -u.uDown.x)), dot(mark, u.uDown));
  let taps = tapsAt(film / u.uCell);
  let skin = blend(uSkin, taps);
  let tint = blend(uTint, taps);
  let aux = tap(uAux, v.uv);
  let wide = blend(uBroad, taps);
  var coat = skin.a;
  if (coat * (1.0 - coat) > 0.001) {
    coat += ((noise(mark * 0.23) - 0.5) * 0.10 + (noise(mark * 0.075 + 5.0) - 0.5) * 0.24) * u.uRough * 4.0 * coat * (1.0 - coat);
  }
  let bare = clamp(aux.a, 0.0, 1.0);
  let brink = tint.ba;
  let out2 = -brink / max(length(brink), 0.0001);
  let lower = clamp(dot(out2, u.uDown) * 0.5 + 0.5, 0.0, 1.0);
  let full = smoothstep(0.0, 1.6, wide.a);
  let dome = swell(wide.r) * u.uDome * full;
  var x = max(skin.r, 0.0) + dome.x;
  var m = (coat - 0.5) * u.uBrim;
  let bulge = brim(m);
  var g = (skin.gb + dome.y * wide.gb) * bulge;
  if (m > 0.0 && m < 1.0) {
    g += x * (1.0 - m) / max(bulge, 0.06) * u.uBrim * brink;
  }
  x *= bulge;
  let drift = aux.rg * u.uNative;
  var pull = vec2f(0.0);
  var open = -64.0;
  var lip = 0.0;
  var tearing = 0.0;
  var cover = clamp((coat - 0.5) / max(length(brink), 0.004) * u.uDpr * 0.7 + 0.5, 0.0, 1.0) * step(0.02, coat);
  if (u.uTorn > 0.5) {
    let tear = spline(uTear, p / u.uCell);
    let tx = spline(uTear, (p + vec2f(1.0, 0.0)) / u.uCell) - spline(uTear, (p - vec2f(1.0, 0.0)) / u.uCell);
    let ty = spline(uTear, (p + vec2f(0.0, 1.0)) / u.uCell) - spline(uTear, (p - vec2f(0.0, 1.0)) / u.uCell);
    pull = tear.gb * u.uNative;
    open = tear.r;
    let pooled = max(tear.a, 0.0);
    tearing = 3.0 * (1.0 - exp(-pooled / 2.2));
    if (tearing > x || open > 0.0) {
      x = tearing;
      g = vec2f(tx.a, ty.a) * 0.5 * 1.36 * exp(-pooled / 2.2);
      m = pooled;
      cover = max(cover * step(open, 0.0), clamp(tear.a * u.uDpr + 0.5, 0.0, 1.0));
    }
    lip = (tx.g + ty.b) * 0.5;
  }
  var slope = u.uTall * g;
  slope *= min(1.0, 1.9 / max(length(slope), 0.001));
  let liquid = smoothstep(0.1, 1.4, wide.a);
  var wave = vec2f(0.0);
  if (m > 0.0) {
    wave = ripple(lane);
  }
  let surface = slope + wave * u.uSwell * mix(0.5, 1.0, liquid) * smoothstep(0.0, 0.8, m);
  let seat = mirror(at, surface);
  let rate = fwidth(seat);
  let blur = clamp(0.55 * max(rate.x, rate.y), 0.0, 6.0);
  if (at.x < 0.0 || at.y < 0.0 || at.x > u.uView.x || at.y > u.uView.y) {
    return vec4f(0.0);
  }
  let shadow = smoothstep(0.0, 3.4, edge.g);
  let local = tap(uZone, v.uv);
  let still = max(max(cover, 1.0 - tint.r), max(shadow * (1.0 - cover), tint.g * step(0.25, local.g))) + dot(abs(pull), vec2f(1.0)) + step(-1.0, open);
  if (still < 0.002) {
    if (u.uFull > 0.5) {
      return vec4f(pageAt(uPage, here, moved), 1.0);
    }
    return vec4f(0.0);
  }
  let h = u.uTall * x;
  let up = 1.0 / sqrt(1.0 + dot(slope, slope));
  var bend = -slope * up * h * 0.36 * u.uNative;
  bend *= min(1.0, 3.0 / max(length(bend), 0.001));

  var spot = here - pull - (drift - bend) * cover;
  if (step(0.5, tap(uZone, (here - u.uShift) / u.uSpan).r) != step(0.5, tap(uZone, (spot - u.uShift) / u.uSpan).r)) {
    spot = here;
  }
  let origin = (spot - u.uShift) / u.uSpan;
  let tone = tap(uTone, origin);
  let paper = linear(tone.rgb / max(tone.a, 0.01));
  let zoned = tap(uZone, origin);
  let picture = smoothstep(0.3, 0.7, zoned.r);
  let text = step(0.5, tone.a) * (1.0 - picture);
  let letter = text * step(0.25, zoned.g);
  let shown = pageAt(uPage, spot, moved);
  let seen = linear(shown);
  let left = clamp(tap(uTint, origin).r, 0.0, 1.0);
  let wet = smoothstep(0.15, 0.85, tint.g);
  var under = seen;
  if (picture > 0.0) {
    under = mix(seen, mix(pale(seen), seen, smoothstep(0.0, 1.0, left)), picture);
  } else if (letter > 0.0 && luma(paper) > 0.18) {
    under = mix(seen, paper * through(depthOf(luma(seen) / luma(paper)) * left), wet);
  }
  if (u.uTorn > 0.5) {
    let shade = clamp(lip * 1.8, -0.5, 0.35) * exp(-max(-open, 0.0) * 0.09) * max(max(u.uDark, picture), 0.22);
    under = select(under + (1.0 - under) * shade * 0.16, under * (1.0 + shade), shade < 0.0);
    if (open > -0.6) {
      let grain = 0.55 + 0.9 * noise(mark * vec2f(0.42, 0.3)) * (0.5 + noise(mark * 1.1 + 5.0));
      let inside = mix(vec3f(0.26, 0.007, 0.009) * grain, vec3f(0.006, 0.0001, 0.0002), smoothstep(0.5, 6.5, open));
      let rim = mix(mix(paper, seen, 0.5) * vec3f(0.62, 0.30, 0.28), inside, smoothstep(0.4, 2.0, open));
      under = mix(under, rim, clamp(open * u.uDpr + 0.5, 0.0, 1.0));
    }
  }
  let depth = shadow * mix(0.42, 0.6, u.uDark);
  var result = under * (1.0 - vec3f(0.93, 1.0, 1.0) * depth);
  if (cover > 0.0) {
    let streak = 0.5 + 0.5 * noise(vec2f(lane.x * 0.17, lane.y * 0.010)) + 0.55 * noise(vec2f(lane.x * 0.043 + 9.0, lane.y * 0.006));
    let ridge = (m - 0.2) / 0.17;
    let rim = exp(-ridge * ridge) * smoothstep(0.35, 0.95, lower) * (0.3 + 1.2 * noise(mark * 0.06 + 11.0));
    let shelf = mix(smoothstep(0.42, 0.98, wide.r), 1.0, smoothstep(0.25, 0.7, lower));
    let residue = u.uStain * u.uThin * smoothstep(0.0, 0.2, m) * (streak + rim) * shelf * (1.0 - 0.93 * bare);
    var body = (max(skin.r, 0.0) * mix(shelf, 1.0, 0.35) + u.uFat * dome.x) * bulge;
    if (u.uTorn > 0.5) {
      body = max(body, tearing);
    }
    let d = body * u.uThick / sqrt(1.0 - (1.0 - up * up) / 1.85) + residue;
    let hide = 1.0 - exp(-d / u.uHide);
    if (open < 0.0) {
      var soft = tap(uSoft, origin).rgb;
      if (picture > 0.0) {
        soft = mix(soft, mix(pale(soft), soft, smoothstep(0.0, 1.0, left)), picture);
      }
      let inked = text * (under - paper) * exp(-d / (u.uHide * 2.6)) * mix(1.0, 0.5, u.uDark);
      var base = mix(under, soft, smoothstep(0.02, 0.09, d) * (1.0 - text));
      base = mix(base, paper, text);
      under = max(mix(base, u.uBody * vec3f(1.25, 0.42, 0.37), hide) + inked, vec3f(0.0));
    }
    let sheen = smoothstep(0.03, 0.6, m) * (1.0 - 0.4 * bare);
    var wetted = blood(under, surface, d, seat, blur, sheen);
    let stroke = text * step(open, 0.0) * clamp(abs(luma(seen) - luma(paper)) / max(luma(paper), 1.0 - luma(paper)), 0.0, 1.0) * smoothstep(0.02, 0.12, d);
    wetted = select(wetted * (1.0 - 0.72 * stroke), mix(wetted, vec3f(0.60, 0.17, 0.14), 0.5 * stroke), u.uDark > 0.5);
    result = mix(result, wetted, cover);
  }
  let graded = display(result) + (hash(v.spot.xy) - 0.5) / 255.0;
  if (u.uNative > 0.5) {
    return vec4f(graded, 1.0);
  }
  let drop = (shown - graded) / max(shown, vec3f(0.002));
  let lift = (graded - shown) / max(1.0 - shown, vec3f(0.002));
  var alpha = clamp(max(max(max(drop.r, drop.g), drop.b), max(max(lift.r, lift.g), lift.b)), 0.0, 1.0);
  alpha = max(alpha, max(cover, picture * (1.0 - left)));
  return vec4f(clamp(graded - shown * (1.0 - alpha), vec3f(0.0), vec3f(1.0)), alpha);
}
`;

const GLEAM_FRAG = `${SURFACE}
@fragment
fn paint(v: Screen) -> @location(0) vec4f {
  let skin = tap(uSkin, v.uv);
  let m = (skin.a - 0.5) * u.uBrim;
  if (m <= 0.0) {
    return vec4f(0.0);
  }
  let p = v.uv * u.uSpan;
  let mark = p + u.uFrom;
  let wide = tap(uBroad, v.uv);
  let bulge = brim(m);
  let dome = swell(wide.r) * u.uDome * smoothstep(0.0, 1.6, wide.a);
  var g = (skin.gb + dome.y * wide.gb) * bulge;
  if (m < 1.0) {
    g += (max(skin.r, 0.0) + dome.x) * (1.0 - m) / max(bulge, 0.06) * u.uBrim * tap(uTint, v.uv).ba;
  }
  var slope = u.uTall * g;
  slope *= min(1.0, 1.9 / max(length(slope), 0.001));
  slope += ripple(vec2f(dot(mark, vec2f(u.uDown.y, -u.uDown.x)), dot(mark, u.uDown))) * u.uSwell * mix(0.5, 1.0, smoothstep(0.1, 1.4, wide.a)) * smoothstep(0.0, 0.8, m);
  let up = 1.0 / sqrt(1.0 + dot(slope, slope));
  let fresnel = 0.0233 + 0.9767 * pow(1.0 - up, 5.0);
  let bare = clamp(tap(uAux, v.uv).a, 0.0, 1.0);
  let lit = 1.0 - exp(-0.5 * fresnel * u.uWindow * window(mirror(p + u.uShift, slope), 0.045) * u.uGloss * smoothstep(0.03, 0.6, m) * (1.0 - 0.4 * bare));
  return vec4f(lit, lit, 0.0, 0.0);
}
`;

const HALO_FRAG = `
@fragment
fn paint(v: Screen) -> @location(0) vec4f {
  let near = u.uStep * sqrt(1.96 - u.uTrim) / u.uCell;
  let wide = u.uStep * sqrt(27.04 - u.uTrim) / u.uCell;
  var sum = vec2f(0.0);
  var total = 0.0;
  for (var i = -7; i <= 7; i++) {
    let x = f32(i);
    let k = exp(-x * x / 18.0);
    sum += k * vec2f(tap(uImage, v.uv + near * x).r, tap(uImage, v.uv + wide * x).g);
    total += k;
  }
  return vec4f(sum / total, 0.0, 0.0);
}
`;

const GRAIN_FRAG = `${NOISE}
fn speck(p: vec2f) -> f32 {
  let q = p - 256.0 * floor(p / 256.0);
  return hash(q + 0.5) + hash(q + 91.7) + hash(q + 173.3) - 1.5;
}

@fragment
fn paint(v: Screen) -> @location(0) vec4f {
  let p = floor(v.spot.xy);
  var sum = 0.0;
  var power = 0.0;
  for (var j = -1; j <= 1; j++) {
    for (var i = -1; i <= 1; i++) {
      let o = vec2f(f32(i), f32(j));
      let k = exp(-dot(o, o) * 1.1);
      sum += k * speck(p + o);
      power += k * k;
    }
  }
  return vec4f(0.5 + sum / sqrt(power) * 0.34, 0.0, 0.0, 1.0);
}
`;

const FILM_FRAG = `${NOISE}
@fragment
fn paint(v: Screen) -> @location(0) vec4f {
  let at = v.uv * u.uView;
  let g = (at - u.uOrigin) / u.uReach;
  let blood = max(smoothstep(0.4, 0.62, tap(uSkin, g).a), step(u.uLine, at.y));
  let body = max(smoothstep(0.6, 0.95, tap(uZone, g).r), blood);
  let n = (textureSampleLevel(uGrain, looped, at / u.uSpeck + u.uSeed, 0.0).r - 0.5) * 5.9;
  let grit = min(abs(n) * u.uGrit * mix(0.16, 1.0, body), 1.0);
  let q = (v.uv - 0.5) * vec2f(1.0, 0.86);
  let shade = u.uVignette * smoothstep(0.3, 0.74, length(q)) + (hash(v.spot.xy) - 0.5) / 255.0 * step(0.001, u.uVignette);
  let halo = tap(uHalo, g).rg * u.uBloom;
  let light = halo.r * vec3f(1.0, 0.50, 0.42) * 0.7 + halo.g * vec3f(1.0, 0.17, 0.09) * 1.5;
  let speckle = select(vec3f(0.0), grit * mix(vec3f(1.0), vec3f(1.0, 0.34, 0.28), blood), n > 0.0);
  return vec4f(speckle + light, 1.0 - (1.0 - grit) * (1.0 - clamp(shade, 0.0, 1.0)));
}
`;

const WAVE_FRAG = `${NOISE}
@fragment
fn paint(v: Screen) -> @location(0) vec4f {
  let p = vec2i(v.spot.xy);
  let s = clip(uPool, p).rg;
  let side = clip(uPool, p + vec2i(1, 0)).r + clip(uPool, p - vec2i(1, 0)).r;
  let deep = clip(uPool, p + vec2i(0, 1)).r + clip(uPool, p - vec2i(0, 1)).r;
  let diag = clip(uPool, p + vec2i(1, 1)).r + clip(uPool, p + vec2i(1, -1)).r + clip(uPool, p + vec2i(-1, 1)).r + clip(uPool, p - vec2i(1, 1)).r;
  let bend = (4.0 * (side + deep) + diag - 20.0 * s.r) / 6.0;
  var fast = s.g + bend * 5200.0 * u.uDt;
  let x = v.uv.x * u.uView.x;
  if (p.y < 3) {
    let grid = vec2f(extent(uState));
    var film = 0.0;
    for (var i = -2; i <= 2; i++) {
      let at = vec2f(x + f32(i) * 3.0 - u.uShift.x, u.uLine - 9.0 - u.uShift.y) / u.uSpan;
      film += max(clip(uState, vec2i(floor(at * grid))).r - 2.4, 0.0) * 0.2;
    }
    let beat = noise(vec2f(x * 0.035, u.uClock * 9.0)) - 0.5;
    fast += min(film, 9.0) * beat * 190.0 * u.uDt;
  }
  let roll = noise(vec2f(x * 0.012 + 3.0, u.uClock * 1.3)) + 0.7 * noise(vec2f(x * 0.031 + 11.0, u.uClock * 2.1)) - 0.85;
  fast += roll * u.uSwell * (1.0 - smoothstep(0.0, 0.25, v.uv.y)) * u.uDt;
  let d = (vec2f(x, v.spot.y * u.uView.x / f32(extent(uPool).x)) - u.uPoke.xy) / max(u.uPoke.z, 1.0);
  fast -= u.uPoke.w * exp(-dot(d, d)) * u.uDt;
  fast *= exp(-u.uDt * (1.1 + 9.0 * smoothstep(0.86, 1.0, v.uv.y)));
  let y = (s.r + fast * u.uDt) * exp(-u.uDt * 1.4);
  let over = smoothstep(3.0, 9.0, abs(y));
  return vec4f(clamp(y * (1.0 - 0.10 * over), -11.0, 11.0), clamp(fast * (1.0 - 0.14 * over), -900.0, 900.0), 0.0, 0.0);
}
`;

const LAKE_FRAG = `${NOISE}${LINEAR}${DISPLAY}
fn pool(g: vec2f) -> f32 {
  let size = vec2f(extent(uPool));
  let x = g * size - 0.5;
  let i = floor(x);
  let f = x - i;
  let f2 = f * f;
  let f3 = f2 * f;
  let w0 = (1.0 - 3.0 * f + 3.0 * f2 - f3) / 6.0;
  let w1 = (4.0 - 6.0 * f2 + 3.0 * f3) / 6.0;
  let g0 = w0 + w1;
  let g1 = 1.0 - g0;
  let a = (w1 / g0 - 0.5 + i) / size;
  let b = (f3 / 6.0 / g1 + 1.5 + i) / size;
  let top = tap(uPool, a).r * g0.x + tap(uPool, vec2f(b.x, a.y)).r * g1.x;
  let low = tap(uPool, vec2f(a.x, b.y)).r * g0.x + tap(uPool, b).r * g1.x;
  return top * g0.y + low * g1.y;
}

fn mirrored(m: vec2f) -> vec4f {
  if (m.y < 0.0 || m.x < 0.0 || m.x > u.uView.x) {
    return vec4f(0.0);
  }
  let q = (m - u.uShift) / u.uSpan;
  let shown = tap(uPage, m / u.uView).rgb;
  let tone = tap(uTone, q);
  let picture = smoothstep(0.3, 0.7, tap(uZone, q).r);
  let written = smoothstep(0.08, 0.42, distance(shown, tone.rgb / max(tone.a, 0.5)) / 1.732) * (1.0 - picture);
  let letter = select(0.0, written, tone.a > 0.5);
  let colour = linear(shown);
  if (u.uDark > 0.5) {
    return vec4f(colour, 1.0);
  }
  let warm = max(max(colour.r, colour.g), colour.b);
  let hue = warm - min(min(colour.r, colour.g), colour.b);
  let solid = max(picture, smoothstep(0.05, 0.3, hue) * (1.0 - tone.a));
  return vec4f(mix(colour * solid, vec3f(0.86, 0.74, 0.68), letter), max(solid, letter));
}

@fragment
fn paint(v: Screen) -> @location(0) vec4f {
  let p = vec2f(v.uv.x * u.uSea.x, u.uLine - 24.0 + v.uv.y * (u.uSea.y + 24.0));
  let rise = pool(vec2f(p.x / u.uView.x, 0.004));
  let line = u.uLine - rise * 1.5 - 1.6 * (noise(vec2f(p.x * 0.011, 4.0)) - 0.5);
  let d = p.y - line;
  let edge = clamp(d * u.uDpr + 0.5, 0.0, 1.0);
  if (d < -7.0) {
    return vec4f(0.0);
  }
  let reach = max(d, 0.0);
  let far = reach / (0.24 + 0.55 * reach / max(u.uView.y, 1.0));
  let open = 1.0 + 0.35 * reach / u.uView.y;
  let g = vec2f((p.x - u.uView.x * 0.5) / open / u.uView.x + 0.5, far / u.uField.y);
  let e = vec2f(2.2 / u.uView.x, 2.2 / u.uField.y);
  let gx = (pool(g + vec2f(e.x, 0.0)) - pool(g - vec2f(e.x, 0.0))) / 4.4;
  let gz = (pool(g + vec2f(0.0, e.y)) - pool(g - vec2f(0.0, e.y))) / 4.4;
  let cosine = clamp(0.1 + 0.5 * reach / u.uView.y + gz * 0.55, 0.02, 1.0);
  let fresnel = 0.0233 + 0.9767 * pow(1.0 - cosine, 5.0);
  let bend = vec2f(gx * (26.0 + reach * 0.55), gz * (34.0 + reach * 0.8));
  let m = vec2f(p.x + bend.x, line - reach * 1.02 - 1.0 + bend.y);
  var seen = vec4f(0.0);
  let soft = 0.22 + reach * 0.0016 + 5.0 * abs(gz);
  for (var i = 0; i < 5; i++) {
    let k = f32(i) - 2.0;
    seen += mirrored(m + vec2f(k * 0.2, k) * soft) * select(select(0.13, 0.22, i == 1 || i == 3), 0.3, i == 2);
  }
  let sunk = smoothstep(0.0, 0.62, reach / u.uView.y);
  let hold = mix(0.95, 0.62, sunk) * u.uMirror;
  let haze = exp(-reach / (u.uView.y * 0.09));
  let body = mix(u.uDeepest, u.uShallow, 0.55 * haze + 0.22 * fresnel);
  var colour = body * (1.0 - seen.a * hold * 0.85) + seen.rgb * hold * mix(vec3f(1.0, 0.85, 0.79), vec3f(0.66, 0.20, 0.17), pow(sunk, 0.8));
  let crest = gz * 1.5 - gx * 0.9;
  let glint = smoothstep(0.10, 0.34, crest) * (0.25 + 0.75 * haze);
  colour += u.uGloss * vec3f(1.0, 0.74, 0.70) * glint * 0.1;
  let shore = (d - 1.4) / 1.1;
  let lip = exp(-shore * shore);
  let broken = 0.25 + 0.75 * noise(vec2f(p.x * 0.018, 9.0));
  colour += u.uGloss * lip * vec3f(0.85, 0.42, 0.38) * broken * 0.85;
  let graded = display(colour) + (hash(v.spot.xy) - 0.5) / 255.0;
  let shade = (1.0 - edge) * smoothstep(-5.0, 0.0, d) * 0.2;
  return vec4f(graded * edge, edge + shade * (1.0 - edge));
}
`;

const EMIT_FRAG = `
@fragment
fn paint(v: Drop) -> @location(0) vec4f {
  let slim = max(1.0 - v.ink.y * clamp(v.corner.x * 0.5 + 0.5, 0.0, 1.0), 0.06);
  let q = vec2f(v.corner.x, v.corner.y / slim) + 0.0001;
  let size = vec2f(v.box.z, v.box.w * slim);
  let r = length(q);
  let inner = min((1.0 - r) * r / length(q / size), min(size.x, size.y));
  return vec4f(v.ink.x * max(1.0 - r * r, 0.0), 0.0, v.ink.z * clamp(0.5 + inner / u.uBand, 0.0, 1.0), 0.0);
}
`;

const TRAIL_FRAG = `
@fragment
fn paint(v: Drop) -> @location(0) vec4f {
  let y = select(v.corner.y, min(v.corner.y + v.box.y, 0.0), v.corner.y < 0.0);
  let far = length(vec2f(v.corner.x, y));
  let head = length(vec2f(v.corner.x, select(v.corner.y, v.corner.y * 0.72, v.corner.y < 0.0)));
  return vec4f(0.0, clamp(0.5 + (v.box.x * 1.24 - head) / v.box.z, 0.0, 1.0), clamp(0.5 + (v.box.x - far) / v.box.z, 0.0, 1.0), 0.0);
}
`;

const BEAD_FRAG = `${MATTER}${LINEAR}${DISPLAY}
@fragment
fn paint(v: Drop) -> @location(0) vec4f {
  let r = length(v.corner);
  let size = min(v.box.z, v.box.w);
  let lift = v.ink.x;
  let blur = 1.0 + max(abs(lift) - 60.0, 0.0) * 0.045;
  if (v.ink.y < 0.0) {
    let soft = 0.9 + abs(lift) * 0.02;
    let shade = (1.0 - smoothstep(1.0 - min(soft, 0.95), 1.0, r)) * -v.ink.y;
    return vec4f(0.05 * shade, 0.0, 0.0, shade);
  }
  let feather = (0.5 / u.uDpr + blur - 1.0) / max(size, 0.5);
  let cover = (1.0 - smoothstep(1.0 - feather * 2.0, 1.0, r)) * v.ink.y;
  if (cover <= 0.002) {
    return vec4f(0.0);
  }
  let dome = sqrt(max(1.0 - r * r, 0.0));
  let tall = size * mix(0.62, 0.95, clamp(lift * 0.05, 0.0, 1.0));
  let c = cos(v.ink.w);
  let s = sin(v.ink.w);
  let q = v.corner / v.box.zw * tall / max(dome, 0.16);
  var slope = -vec2f(q.x * c - q.y * s, q.x * s + q.y * c);
  slope *= min(1.0, 7.0 / max(length(slope), 0.001));
  let h = max(dome * tall, 1.4);
  let page = tap(uPage, v.box.xy / u.uView + v.corner * 0.6 * size / u.uView).rgb;
  let under = linear(select(u.uPaper, page, u.uNative > 0.5));
  let colour = blood(under, slope, h * u.uThick * 2.0, mirror(v.box.xy, slope), 0.6 / max(size, 0.5), 1.0);
  return vec4f(display(colour) * cover, cover);
}
`;

const SCREEN_VERT = `
struct Screen {
  @builtin(position) spot: vec4f,
  @location(0) uv: vec2f,
}

@vertex
fn place(@builtin(vertex_index) i: u32) -> Screen {
  let uv = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
  return Screen(vec4f(uv * u.uPlace.xy + u.uPlace.zw, 0.0, 1.0), uv);
}
`;

const CORNER = `
fn cornerOf(i: u32) -> vec2f {
  return vec2f(f32((50u >> i) & 1u), f32((44u >> i) & 1u));
}
`;

const TILE_VERT = `${CORNER}
struct Screen {
  @builtin(position) spot: vec4f,
  @location(0) uv: vec2f,
}

@vertex
fn place(@builtin(vertex_index) n: u32) -> Screen {
  let i = n % 6u;
  let k = n / 6u;
  let across = extent(uTiles).x;
  let tile = vec2i(i32(k) % across, i32(k) / across);
  let uv = min((vec2f(tile) + cornerOf(i)) * u.uTileUv, vec2f(1.0));
  let at = select(vec2f(-2.0), uv * u.uPlace.xy + u.uPlace.zw, dot(fetch(uTiles, tile), u.uPick) >= 0.5);
  return Screen(vec4f(at, 0.0, 1.0), uv);
}
`;

const DROP = `${CORNER}
struct Drop {
  @builtin(position) spot: vec4f,
  @location(0) corner: vec2f,
  @location(1) box: vec4f,
  @location(2) ink: vec4f,
}
`;

const BOX_VERT = `${DROP}
@vertex
fn place(@builtin(vertex_index) i: u32, @builtin(instance_index) k: u32) -> Drop {
  let box = boxes[k * 2u];
  let ink = boxes[k * 2u + 1u];
  let corner = (cornerOf(i) * 2.0 - 1.0) * (1.0 + u.uGrow / box.zw);
  let c = cos(ink.w);
  let s = sin(ink.w);
  let o = corner * box.zw;
  let p = box.xy + vec2f(o.x * c - o.y * s, o.x * s + o.y * c);
  return Drop(vec4f(p / u.uSpan * u.uPlace.xy + u.uPlace.zw, 0.0, 1.0), corner, box, ink);
}
`;

const TRAIL_VERT = `${NOISE}${SITES}${DROP}
@vertex
fn place(@builtin(vertex_index) n: u32) -> Drop {
  let i = n % 6u;
  let k = n / 6u;
  let across = extent(uDrips).x;
  let id = vec2i(i32(k) % across, i32(k) / across);
  let d = fetch(uDrips, id);
  let corner = cornerOf(i) * 2.0 - 1.0;
  let trail = d.w * u.uDt;
  let wide = d.z * 1.75 + u.uBand * 0.5 + 1.0;
  let q = vec2f(corner.x * wide, select(-wide - trail, wide, corner.y > 0.0));
  let p = homeOf(vec2f(id) + u.uBase) + d.xy + u.uDown * q.y + vec2f(u.uDown.y, -u.uDown.x) * q.x;
  let at = select(vec2f(-2.0), p / u.uSpan * u.uPlace.xy + u.uPlace.zw, d.z > 0.0);
  return Drop(vec4f(at, 0.0, 1.0), q, vec4f(d.z, trail, u.uBand, 0.0), vec4f(0.0));
}
`;

const SHADERS = {
  depth: DEPTH_FRAG,
  copy: COPY_FRAG,
  shift: SHIFT_FRAG,
  regrid: REGRID_FRAG,
  crop: CROP_FRAG,
  soft: SOFT_FRAG,
  ink: INK_FRAG,
  feather: FEATHER_FRAG,
  flux: FLUX_FRAG,
  smooth: SMOOTH_FRAG,
  bank: BANK_FRAG,
  apply: APPLY_FRAG,
  drip: DRIP_FRAG,
  finger: FINGER_FRAG,
  melt: MELT_FRAG,
  drift: DRIFT_FRAG,
  tear: TEAR_FRAG,
  scout: SCOUT_FRAG,
  near: NEAR_FRAG,
  tiles: TILES_FRAG,
  grow: GROW_FRAG,
  lean: LEAN_FRAG,
  mass: MASS_FRAG,
  skin: SKIN_FRAG,
  broad: BROAD_FRAG,
  tint: TINT_FRAG,
  edge: EDGE_FRAG,
  light: LIGHT_FRAG,
  gleam: GLEAM_FRAG,
  halo: HALO_FRAG,
  grain: GRAIN_FRAG,
  film: FILM_FRAG,
  wave: WAVE_FRAG,
  lake: LAKE_FRAG,
};

const QUADS = { emit: BOX_VERT + EMIT_FRAG, bead: BOX_VERT + BEAD_FRAG, trail: TRAIL_VERT + TRAIL_FRAG };

type ShaderName = keyof typeof SHADERS;
type QuadName = keyof typeof QUADS;

const TILED = new Set<string>(["bank", "flux", "smooth", "apply", "melt", "drift", "lean", "mass", "skin", "broad", "tint", "light", "gleam", "halo", "edge"]);

const PICTURES = "img, video, picture, canvas, [data-blood-picture]";
const KEEP_NATIVE =
  "a, button, input, textarea, select, label, summary, pre, code, [contenteditable], [role=button], [role=slider], [role=tab], [data-blood-ignore]";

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

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max);
}

function mix(a: number, b: number, t: number) {
  return a + (b - a) * t;
}

function smoothstep(edge0: number, edge1: number, x: number) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function curve(points: [number, number][], i: number, t: number, part: 0 | 1) {
  const b = points[i][part];
  const c = points[i + 1][part];
  const a = i > 0 ? points[i - 1][part] : 2 * b - c;
  const d = i + 2 < points.length ? points[i + 2][part] : 2 * c - b;
  return b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
}

function wobble(x: number, seed: number) {
  const at = (i: number) => {
    const v = Math.sin(i * 127.1 + seed * 311.7) * 43758.5453;
    return v - Math.floor(v);
  };
  const i = Math.floor(x);
  return mix(at(i), at(i + 1), smoothstep(0, 1, x - i));
}

let probe: CanvasRenderingContext2D | null = null;
const probed = new Map<string, Quad>();

function readColor(value: string): Quad {
  const known = probed.get(value);
  if (known) return known;
  if (!probe) {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 1;
    probe = canvas.getContext("2d", { willReadFrequently: true });
  }
  if (!probe) return [0, 0, 0, 0];
  probe.clearRect(0, 0, 1, 1);
  probe.fillStyle = "rgba(0,0,0,0)";
  probe.fillStyle = value;
  probe.fillRect(0, 0, 1, 1);
  const [r, g, b, a] = probe.getImageData(0, 0, 1, 1).data;
  const color: Quad = [r, g, b, a / 255];
  if (probed.size > 400) probed.clear();
  probed.set(value, color);
  return color;
}

function toLinear(channel: number) {
  const v = channel / 255;
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
}

function luma([r, g, b]: Rgb) {
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

const NATURAL: Material = {
  mix: [0.473, 0.711, 0.568],
  near: [14.44, 53.5, 143.8],
  far: [2.97, 183.4, 62],
  rest: [0.0244, 0.0013, 0.0031],
  floor: [0.058, 0.0017, 0.0025],
};

function buildMaterial(value: string): Material {
  const color = value ? readColor(value) : null;
  if (!color || color[3] === 0) return NATURAL;
  const rgb = [toLinear(color[0]), toLinear(color[1]), toLinear(color[2])] as Rgb;
  const peak = Math.max(...rgb, 0.004);
  const weight = rgb.map((c) => clamp(-Math.log(Math.max(c / peak, 0.002)), 0, 6.2)) as Rgb;
  const dark = -Math.log(clamp(peak, 0.02, 0.9)) * 2.4;
  return {
    mix: [0.5, 0.5, 0.5],
    near: weight.map((w) => 3 + dark + w * 22) as Rgb,
    far: weight.map((w) => 2 + dark + w * 9) as Rgb,
    rest: rgb.map((c) => c * 0.04 + 0.001) as Rgb,
    floor: rgb.map((c) => c * 0.085 + 0.0015) as Rgb,
  };
}

interface Type {
  size: number;
  shade: string;
  bleeds: boolean;
  color: string;
  font: string;
  spacing: string;
}

interface Branch {
  next: ChildNode | null;
  element: Element;
  paper: Rgb | null;
  type?: Type | null;
  top: number;
  bottom: number;
  left: number;
  right: number;
}

function createBloodEngine(
  elements: BloodElements,
  options: BloodOptions,
  createGfx: (output: HTMLCanvasElement, ready: () => void) => Gfx | null,
): BloodInstance | null {
  const config = { ...DEFAULTS, ...resolveOptions(DEFAULTS, options) };
  const { output } = elements;
  const source = elements.source ?? null;
  const content = elements.content ?? null;
  const root = content ?? document.body;

  let wake = () => {};
  const made = createGfx(output, () => {
    syncSize();
    wake();
  });
  if (!made) return null;
  const gfx = made;

  const paintable = source as PaintableCanvas | null;
  const context = source ? (source.getContext("2d") as ElementImageContext | null) : null;
  const native = Boolean(
    !isHtmlInCanvasBlocked() &&
    source &&
    content &&
    source.contains(content) &&
    context &&
    typeof context.drawElementImage === "function" &&
    typeof paintable?.requestPaint === "function",
  );
  if (native) prepareHtmlInCanvas(source!, content!);

  let destroyed = false;
  let painted = false;
  let layoutDirty = true;
  let paints = 0;

  if (native) {
    paintable!.onpaint = () => {
      try {
        context!.reset();
        drawHtmlInCanvas(source!, context!, content!, true);
        painted = true;
        paints++;
        if (active) {
          layoutDirty = true;
          wake();
        }
      } catch {}
    };
  }

  const pinned = !content && getComputedStyle(output.parentElement ?? output).position === "fixed";
  const scrollX = () => (content ? content.scrollLeft : pinned ? window.scrollX : 0);
  const scrollY = () => (content ? content.scrollTop : pinned ? window.scrollY : 0);

  let page = gfx.plane({ format: "byte", smooth: true });
  let past = gfx.plane({ format: "byte", smooth: true });
  let tone = gfx.plane({ format: "byte", smooth: true });
  let zone = gfx.plane({ format: "byte", smooth: true });
  const toneSheet = gfx.plane({ format: "byte", smooth: true });
  const zoneSheet = gfx.plane({ format: "byte", smooth: true });
  let pastTone = gfx.plane({ format: "byte", smooth: true });
  let pastZone = gfx.plane({ format: "byte", smooth: true });
  const depth = gfx.plane({ format: "half", smooth: true });
  const still: Quad = [REST, 1, 0, 0];
  let state = gfx.plane({ format: "full", clear: still });
  let stateNext = gfx.plane({ format: "full", clear: still });
  let aux = gfx.plane({ format: "half", smooth: true });
  let auxNext = gfx.plane({ format: "half", smooth: true });
  let ink = gfx.plane({ format: "half" });
  const stencil = gfx.plane({ format: "half" });
  let feather = gfx.plane({ format: "half" });
  const soft = gfx.plane({ format: "half", smooth: true });
  const flux = gfx.plane({ format: "half", smooth: true });
  const fluxNext = gfx.plane({ format: "half", smooth: true });
  const bank = gfx.plane({ format: "half" });
  let finger = gfx.plane({ format: "full" });
  let fingerNext = gfx.plane({ format: "full" });
  let drips = gfx.plane({ format: "full" });
  let dripsNext = gfx.plane({ format: "full" });
  const emit = gfx.plane({ format: "half", smooth: true });
  const tear = gfx.plane({ format: "half", smooth: true, clear: [-64, 0, 0, -64] });
  const lean = gfx.plane({ format: "half" });
  const mass = gfx.plane({ format: "half" });
  const skin = gfx.plane({ format: "half", smooth: true });
  const tint = gfx.plane({ format: "half", smooth: true, clear: [1, 0, 0, 0] });
  const broad = gfx.plane({ format: "half", smooth: true });
  const broadNext = gfx.plane({ format: "half", smooth: true });
  const gleam = gfx.plane({ format: "half", smooth: true });
  const halo = gfx.plane({ format: "half", smooth: true });
  const haloNext = gfx.plane({ format: "half", smooth: true });
  const grain = gfx.plane({ format: "byte", smooth: true, tile: true });
  let pool = gfx.plane({ format: "half", smooth: true });
  let poolNext = gfx.plane({ format: "half", smooth: true });
  const scout = gfx.plane({ format: "byte" });
  const near = gfx.plane({ format: "byte" });
  const edge = gfx.plane({ format: "half", smooth: true });
  const tilesRaw = gfx.plane({ format: "byte" });
  const tiles = gfx.plane({ format: "byte" });
  const LIVE: Quad = [0, 0, 1, 0];
  const WET: Quad = [1, 0, 0, 0];
  const SEEN: Quad = [0, 1, 0, 1];

  let width = 1;
  let height = 1;
  let dpr = 1;
  let cell = 2;
  let gridW = 1;
  let gridH = 1;
  let originX = 0;
  let originY = 0;
  let filmX = 0;
  let filmY = 0;
  let siteX = 0;
  let siteY = 0;
  let material = buildMaterial(config.color);
  let depthDirty = true;
  let downX = 0;
  let downY = 1;
  let dark = false;
  let pastDark = false;
  let quality = 1;
  let laps: number[] = [];
  let warm = 0;
  let before = 0;
  let held = 1;
  let stuck = 0;
  let good = 0;
  let climbing = false;
  let tuned = false;

  function syncDirection() {
    const angle = (config.direction * Math.PI) / 180;
    downX = -Math.sin(angle);
    downY = Math.cos(angle);
    if (Math.abs(downX) < 0.0001) downX = 0;
    if (Math.abs(downY) < 0.0001) downY = 0;
  }

  function rescale() {
    dpr = gfx.ratio() * Math.max(quality, 0.7 / clamp(gfx.ratio(), 1, 1.4));
    gfx.resize(Math.max(1, Math.round(width * dpr)), Math.max(1, Math.round(height * dpr)));
  }

  function gridOf(): [number, number, number] {
    const size = Math.min(clamp(Math.sqrt((width * height) / CELL_BUDGET), 2, 5) / quality, 6);
    return [size, Math.ceil(width / size) + 1, Math.ceil((height + (width < 900 ? 140 : 0)) / size) + 1];
  }

  function match() {
    const same = { uMove: [0, 0], uBlank: [0, 0, 0, 0], uStays: [0, 0, 0, 0] };
    gfx.pass("shift", stateNext, { uImage: state, ...same });
    gfx.pass("shift", auxNext, { uImage: aux, ...same });
  }

  function regrid() {
    const [size, w, h] = gridOf();
    if (size === cell) return;
    const scale = size / cell;
    const x = Math.floor(scrollX() / size);
    const y = Math.floor(scrollY() / size);
    const move = [x * scale - originX, y * scale - originY];
    gfx.fit(stateNext, w, h);
    gfx.pass("regrid", stateNext, { uImage: state, uMove: move, uScale: scale });
    [state, stateNext] = [stateNext, state];
    gfx.fit(auxNext, w, h);
    gfx.pass("regrid", auxNext, { uImage: aux, uMove: move, uScale: scale });
    [aux, auxNext] = [auxNext, aux];
    filmX = x + (filmX - originX) / scale;
    filmY = y + (filmY - originY) / scale;
    originX = x;
    originY = y;
    cell = size;
    gridW = w;
    gridH = h;
    const nextX = Math.floor((filmX * cell) / SITE);
    const nextY = Math.floor((filmY * cell) / SITE);
    gfx.fit(dripsNext, Math.ceil((gridW * cell) / SITE) + 1, Math.ceil((gridH * cell) / SITE) + 1);
    gfx.pass("shift", dripsNext, { uImage: drips, uMove: [nextX - siteX, nextY - siteY], uBlank: [0, 0, 0, 0], uStays: [0, 0, 0, 0] });
    [drips, dripsNext] = [dripsNext, drips];
    siteX = nextX;
    siteY = nextY;
    fitPlanes();
    match();
    layoutDirty = true;
    scannedAt = -10;
    inkAt = -10;
    debt = Math.max(debt, STEP);
  }

  function keepPace(delta: number): boolean {
    if (tuned || delta > 1 || config.speed <= 0 || ++warm < 6) return false;
    laps.push(delta);
    const spent = laps.reduce((sum, lap) => sum + lap, 0);
    if (spent < 0.6 || (laps.length < 15 && spent < 1.5) || laps.length < 5) return false;
    const pace = laps.sort((a, b) => a - b)[laps.length >> 1];
    const last = quality;
    laps = [];
    warm = 0;
    if (pace <= 1 / 54) {
      before = stuck = 0;
      climbing = false;
      if (quality < 1 && ++good >= 6) {
        good = 0;
        held = quality;
        climbing = true;
        quality = Math.min(quality / 0.8, 1);
      }
    } else if (climbing) {
      quality = held;
      tuned = true;
    } else {
      good = 0;
      if (before > 0 && pace > before * 0.94) stuck++;
      else {
        stuck = 0;
        held = quality;
      }
      before = pace;
      if (stuck > 1 || (stuck > 0 && quality <= 0.5)) {
        quality = held;
        tuned = true;
      } else quality = Math.max(quality * clamp(Math.sqrt(1 / 60 / pace), 0.6, 0.85), 0.5);
    }
    if (quality === last) return false;
    rescale();
    regrid();
    return true;
  }

  function syncSize() {
    if (destroyed) return;
    const wide = Math.max(output.clientWidth, 1);
    const tall = Math.max(output.clientHeight, 1);
    if (wide !== width || Math.abs(tall - height) > 150) {
      quality = held = 1;
      before = stuck = good = 0;
      climbing = tuned = false;
    }
    width = wide;
    height = tall;
    rescale();
    if (native) {
      const ratio = gfx.ratio();
      const w = Math.max(1, Math.round(source!.clientWidth * ratio));
      const h = Math.max(1, Math.round(source!.clientHeight * ratio));
      if (source!.width !== w || source!.height !== h) {
        source!.width = w;
        source!.height = h;
      }
      paintable!.requestPaint!();
    }
    const [size, w, h] = gridOf();
    const fits = size === cell && w === gridW && gridH * cell >= height && Math.abs(h - gridH) * cell < 150;
    if (!fits) {
      cell = size;
      gridW = w;
      gridH = h;
      if (active) reset();
    }
    layoutDirty = true;
  }

  function fitPlanes() {
    for (const plane of [state, stateNext, aux, auxNext, ink, stencil, feather, soft, flux, fluxNext, bank, emit, tear, skin, tint, broad, broadNext, gleam, edge, lean, mass]) {
      gfx.fit(plane, gridW, gridH);
    }
    for (const plane of [drips, dripsNext]) {
      gfx.fit(plane, Math.ceil((gridW * cell) / SITE) + 1, Math.ceil((gridH * cell) / SITE) + 1);
    }
    for (const plane of [halo, haloNext]) gfx.fit(plane, Math.ceil(gridW / (cell < 3 ? 2 : 1)), Math.ceil(gridH / (cell < 3 ? 2 : 1)));
    gfx.fit(scout, Math.ceil(gridW / 4), Math.ceil(gridH / 4));
    gfx.fit(near, Math.ceil(gridW / 4), Math.ceil(gridH / 4));
    gfx.fit(tilesRaw, Math.ceil(gridW / TILE), Math.ceil(gridH / TILE));
    gfx.fit(tiles, Math.ceil(gridW / TILE), Math.ceil(gridH / TILE));
    gfx.fit(depth, 1024, 1);
    gfx.fit(finger, 1, 1);
    gfx.fit(fingerNext, 1, 1);
    gfx.fit(pool, SEA[0], SEA[1]);
    gfx.fit(poolNext, SEA[0], SEA[1]);
  }

  let time = 0;
  let active = false;
  let settleAt = 0;
  let healing = 0;
  let pull = 1;
  let fronts: Front[] = [];
  let cuts: Cut[] = [];
  let hits: Hit[] = [];
  let beads: Bead[] = [];
  let splashes: Splash[] = [];
  let press: Press | null = null;
  let activeCut: Cut | null = null;
  let freshAt = -1e9;
  let openedAt = 0;
  let torn = false;
  let surge = 1;
  let runs = 0;
  let mood = 0;
  let gazeX = 0;
  let gazeY = 0;
  const pointer = { x: 0, y: 0, fromX: 0, fromY: 0, vx: 0, vy: 0, at: 0, seen: false, moved: false };
  let tide = 0;
  let tideSpeed = 0;
  let turn: Turn | null = null;
  let poke: [number, number, number, number] = [0, 0, 1, 0];
  let owned: Front | null = null;

  let pictures: Area[] = [];
  let ledges: Area[] = [];
  let texts: (Area & { bleeds: boolean; words?: { text: string; pad: number; color: string; font: string; spacing: string } })[] = [];
  let scannedAt = -10;
  let scannedX = 0;
  let scannedY = 0;
  let slidAt = -10;

  function paperOf(element: Element | null) {
    const layers: Quad[] = [];
    for (let node = element; node; node = node.parentElement) {
      const style = getComputedStyle(node);
      if (style.backgroundImage !== "none") return null;
      const color = readColor(style.backgroundColor);
      if (color[3] > 0) layers.push(color);
      if (color[3] >= 0.99) break;
    }
    let out: Rgb = [255, 255, 255];
    for (const [r, g, b, a] of layers.reverse()) {
      out = [mix(out[0], r, a), mix(out[1], g, a), mix(out[2], b, a)];
    }
    return out;
  }

  function layer(under: Rgb | null, style: CSSStyleDeclaration): Rgb | null {
    if (style.backgroundImage !== "none") return null;
    const [r, g, b, a] = readColor(style.backgroundColor);
    if (a === 0) return under;
    if (a >= 0.99) return [r, g, b];
    return under && [mix(under[0], r, a), mix(under[1], g, a), mix(under[2], b, a)];
  }

  function typeOf(element: Element, paper: Rgb): Type | null {
    const style = getComputedStyle(element);
    if (style.visibility === "hidden") return null;
    const size = parseFloat(style.fontSize) || 0;
    return {
      size,
      shade: `rgb(${paper.map(Math.round).join()})`,
      bleeds: config.text > 0 && size >= 21 && !element.closest(KEEP_NATIVE),
      color: style.color,
      font: `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`,
      spacing: style.letterSpacing === "normal" ? "0px" : style.letterSpacing,
    };
  }

  const range = document.createRange();

  function* survey(): Generator<void> {
    const base = (content ?? output).getBoundingClientRect();
    const near = height * 0.8;
    const seen = (rect: DOMRect) =>
      rect.width > 1 && rect.height > 1 && rect.bottom > base.top - near && rect.top < base.top + height + near;
    const area = (rect: DOMRect, round: number, shade: string): Area => ({
      x: rect.left - base.left + scrollX(),
      y: rect.top - base.top + scrollY(),
      width: rect.width,
      height: rect.height,
      round,
      shade,
    });
    const ground = paperOf(root);
    const shade = ground ?? [255, 255, 255];
    const images: Area[] = [];
    const shelves: Area[] = [];
    const words: typeof texts = [];
    if (config.images > 0) {
      for (const element of root.querySelectorAll<HTMLElement>(PICTURES)) {
        yield;
        if (element === output || element === source || element.closest("[data-blood-ignore]")) continue;
        let rect = element.getBoundingClientRect();
        if (!seen(rect) || rect.width < 24 || rect.height < 24) continue;
        const style = getComputedStyle(element);
        if (style.visibility === "hidden" || Number(style.opacity) < 0.1) continue;
        let round = parseFloat(style.borderRadius) || 0;
        for (let node = element.parentElement; node && node !== root; node = node.parentElement) {
          const outer = getComputedStyle(node);
          if (outer.overflowX === "visible" && outer.overflowY === "visible") continue;
          const box = node.getBoundingClientRect();
          const left = Math.max(rect.left, box.left);
          const top = Math.max(rect.top, box.top);
          rect = new DOMRect(left, top, Math.min(rect.right, box.right) - left, Math.min(rect.bottom, box.bottom) - top);
          if (rect.width <= box.width + 1 && rect.height >= box.height - 2) round = Math.max(round, parseFloat(outer.borderRadius) || 0);
        }
        const exposed = exposure(element);
        if (!seen(rect) || (!native && exposed === 0)) continue;
        const stop = Math.round(((Math.log2(exposed || 1) + 3.5) / 6) * 255);
        images.push({ ...area(rect, round, `rgb(255,${stop},0)`), image: element });
      }
    }
    if (config.ledges) {
      for (const element of root.querySelectorAll<HTMLElement>(config.ledges)) {
        yield;
        const rect = element.getBoundingClientRect();
        if (!seen(rect) || rect.width < 28 || rect.width > width * 0.98) continue;
        shelves.push(area(rect, parseFloat(getComputedStyle(element).borderRadius) || 0, "rgb(128,0,0)"));
      }
    }
    let level: Branch | undefined = { next: root.firstChild, element: root, paper: ground, top: base.top + scrollY() - near, bottom: base.top + scrollY() + height + near, left: -1e9, right: 1e9 };
    const branches: Branch[] = [level];
    let visits = 0;
    while ((level = branches[branches.length - 1]) && words.length < 1200) {
      if (++visits % 12 === 0) yield;
      const node: ChildNode | null = level.next;
      if (!node) {
        branches.pop();
        continue;
      }
      level.next = node.nextSibling;
      if (node instanceof Text) {
        if (!level.paper || !node.data.trim()) continue;
        if (level.type === undefined) level.type = typeOf(level.element, level.paper);
        const { type } = level;
        if (!type) continue;
        range.selectNodeContents(node);
        const rows = range.getClientRects();
        const sx = scrollX();
        const sy = scrollY();
        const bleeds = type.bleeds && (native || rows.length === 1);
        for (const rect of rows) {
          if (rect.width <= 1 || rect.height <= 1 || rect.bottom + sy <= level.top || rect.top + sy >= level.bottom || rect.right + sx <= level.left || rect.left + sx >= level.right) continue;
          const pad = type.size * 0.14;
          words.push({
            ...area(new DOMRect(rect.left - pad, rect.top - 1, rect.width + pad * 2, rect.height + 2), 0, type.shade),
            bleeds,
            words: native || !bleeds ? undefined : { text: node.data.trim(), pad, color: type.color, font: type.font, spacing: type.spacing },
          });
        }
        continue;
      }
      if (!(node instanceof Element) || !node.firstChild || node.matches("script, style, noscript, option")) continue;
      const rect = node.getBoundingClientRect();
      const sx = scrollX();
      const sy = scrollY();
      if (rect.height > 0) {
        if (rect.top + sy >= level.bottom) continue;
        if (rect.bottom + sy <= level.top && rect.top + sy + node.scrollHeight <= level.top) continue;
      }
      const style = getComputedStyle(node);
      if (style.display === "none") continue;
      const clips = style.display !== "contents" && style.display !== "inline" && (style.overflowX !== "visible" || style.overflowY !== "visible");
      const branch: Branch = {
        next: node.firstChild,
        element: node,
        paper: layer(level.paper, style),
        top: clips ? Math.max(level.top, rect.top + sy) : level.top,
        bottom: clips ? Math.min(level.bottom, rect.bottom + sy) : level.bottom,
        left: clips ? Math.max(level.left, rect.left + sx) : level.left,
        right: clips ? Math.min(level.right, rect.right + sx) : level.right,
      };
      if (branch.bottom > branch.top && branch.right > branch.left) branches.push(branch);
    }
    dark = luma([toLinear(shade[0]), toLinear(shade[1]), toLinear(shade[2])]) < 0.18;
    pictures = images;
    ledges = shelves;
    texts = words;
  }

  let sweep: Generator<void> | null = null;

  function scan(budget = Infinity) {
    if (!sweep || budget === Infinity) {
      scannedAt = time;
      scannedX = scrollX();
      scannedY = scrollY();
      layoutDirty = false;
      sweep = survey();
    }
    const until = performance.now() + budget;
    while (!sweep.next().done) {
      if (performance.now() >= until) return false;
    }
    sweep = null;
    return true;
  }

  const known = new WeakMap<HTMLElement, number>();

  function exposure(element: HTMLElement) {
    const ready =
      element instanceof HTMLImageElement
        ? element.complete && element.naturalWidth > 0
        : element instanceof HTMLVideoElement
          ? element.readyState > 1
          : element instanceof HTMLCanvasElement && element.width > 0;
    if (!ready) return 0;
    const before = known.get(element);
    if (before !== undefined) return before;
    let value = 0;
    try {
      const test = document.createElement("canvas");
      test.width = test.height = 32;
      const ctx = test.getContext("2d", { willReadFrequently: true })!;
      ctx.drawImage(element as HTMLImageElement, 0, 0, 32, 32);
      const { data } = ctx.getImageData(0, 0, 32, 32);
      const tones: number[] = [];
      for (let i = 0; i < data.length; i += 4) {
        if (data[i + 3] > 128) tones.push(luma([toLinear(data[i]), toLinear(data[i + 1]), toLinear(data[i + 2])]));
      }
      tones.sort((a, b) => a - b);
      value = clamp(0.05 / Math.max(tones[Math.floor(tones.length * 0.24)] ?? 0.05, 0.001), 0.1, 2);
    } catch {}
    known.set(element, value);
    return value;
  }

  const shot = native ? null : document.createElement("canvas").getContext("2d");

  function snapshot() {
    if (!shot) return;
    const ratio = Math.min(dpr, 1.5);
    const w = Math.max(1, Math.round(width * ratio));
    const h = Math.max(1, Math.round(height * ratio));
    if (shot.canvas.width !== w || shot.canvas.height !== h) {
      shot.canvas.width = w;
      shot.canvas.height = h;
    }
    const paper = paperOf(root) ?? [255, 255, 255];
    shot.setTransform(w / width, 0, 0, h / height, 0, 0);
    shot.fillStyle = `rgb(${paper.map(Math.round).join()})`;
    shot.fillRect(0, 0, width, height);
    const base = (content ?? output).getBoundingClientRect();
    for (const item of texts) {
      shot.fillStyle = item.shade;
      shot.fillRect(item.x - scrollX(), item.y - scrollY(), item.width, item.height);
      if (!item.bleeds || !item.words) continue;
      shot.fillStyle = item.words.color;
      shot.font = item.words.font;
      shot.letterSpacing = item.words.spacing;
      const { fontBoundingBoxAscent } = shot.measureText(item.words.text);
      shot.fillText(item.words.text, item.x + item.words.pad - scrollX(), item.y + 1 + fontBoundingBoxAscent - scrollY());
    }
    for (const item of pictures) {
      const image = item.image as HTMLImageElement & HTMLVideoElement;
      const rect = image.getBoundingClientRect();
      const natural = [image.naturalWidth || image.videoWidth || image.width, image.naturalHeight || image.videoHeight || image.height];
      const fit = getComputedStyle(image).objectFit;
      let wide = rect.width;
      let tall = rect.height;
      if ((fit === "cover" || fit === "contain") && natural[0] > 0 && natural[1] > 0) {
        const k = (fit === "cover" ? Math.max : Math.min)(rect.width / natural[0], rect.height / natural[1]);
        wide = natural[0] * k;
        tall = natural[1] * k;
      }
      shot.save();
      shot.beginPath();
      shot.roundRect(item.x - scrollX(), item.y - scrollY(), item.width, item.height, item.round);
      shot.clip();
      try {
        shot.drawImage(image, rect.left - base.left + (rect.width - wide) / 2, rect.top - base.top + (rect.height - tall) / 2, wide, tall);
      } catch {}
      shot.restore();
    }
    gfx.send(page, shot.canvas);
  }

  const tones = document.createElement("canvas").getContext("2d")!;
  const zones = document.createElement("canvas").getContext("2d")!;

  function trace(ctx: CanvasRenderingContext2D, areas: Area[]) {
    for (const item of areas) {
      ctx.fillStyle = item.shade;
      ctx.beginPath();
      ctx.roundRect(item.x, item.y, item.width, item.height, Math.min(item.round, item.width / 2, item.height / 2));
      ctx.fill();
    }
  }

  const sheet = { x: 0, y: 0, columns: 0, rows: 0, spare: 0, cell: 0 };

  function crop() {
    const w = Math.ceil(gridW * cell);
    const h = Math.ceil(gridH * cell);
    const uCrop = [1, gridH / sheet.rows, 0, (originY - sheet.y) / sheet.rows];
    gfx.fit(tone, w, h);
    gfx.fit(zone, w, h);
    gfx.pass("crop", tone, { uImage: toneSheet, uCrop });
    gfx.pass("crop", zone, { uImage: zoneSheet, uCrop });
  }

  function place() {
    const near = sheet.cell === cell && sheet.columns === gridW && sheet.rows === gridH + sheet.spare * 2;
    if (near && originX === sheet.x && originY >= sheet.y && originY <= sheet.y + sheet.spare * 2) crop();
    else raster();
  }

  function raster() {
    const spare = Math.max(Math.min(Math.ceil(gridH * 0.4), Math.floor((8192 / cell - gridH) / 2)), 0);
    const rows = gridH + spare * 2;
    const top = originY - spare;
    Object.assign(sheet, { x: originX, y: top, columns: gridW, rows, spare, cell });
    const w = Math.ceil(gridW * cell);
    const h = Math.ceil(rows * cell);
    for (const ctx of [tones, zones]) {
      if (ctx.canvas.width !== w || ctx.canvas.height !== h) {
        ctx.canvas.width = w;
        ctx.canvas.height = h;
      }
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, w, h);
      const k = w / (gridW * cell);
      ctx.setTransform(k, 0, 0, h / (rows * cell), -originX * cell * k, (-top * cell * h) / (rows * cell));
    }
    zones.globalCompositeOperation = "source-over";
    zones.fillStyle = "#000";
    zones.fillRect(originX * cell, top * cell, gridW * cell, rows * cell);
    trace(zones, ledges);
    trace(zones, pictures);
    trace(tones, texts);
    zones.globalCompositeOperation = "lighter";
    for (const item of pictures) {
      zones.fillStyle = "rgb(0,0,32)";
      zones.fillRect(item.x - cell, item.y - cell, item.width + cell * 2, item.height + cell * 2);
      zones.fillStyle = "rgb(0,0,14)";
      for (let inset = 4; inset <= 60; inset += 4) {
        const w = item.width - inset * 2;
        const h = item.height - inset * 2;
        if (w <= 0 || h <= 0) break;
        zones.beginPath();
        zones.roundRect(item.x + inset, item.y + inset, w, h, Math.min(Math.max(item.round - inset, 2), w / 2, h / 2));
        zones.fill();
      }
    }
    for (const item of texts) {
      if (!item.bleeds) continue;
      const { x, y, width: w, height: h } = item;
      const count = Math.max(1, Math.round(w / 26));
      zones.fillStyle = "rgb(0,77,0)";
      zones.fillRect(x, y, w, h);
      for (let i = 0; i < count; i++) {
        const seat = x + (w * (i + 0.24 + 0.52 * wobble(i * 3.7 + y * 0.013, 5))) / count;
        const luck = wobble(i * 5.1 + y * 0.017, 9);
        const wide = Math.min(h * (0.12 + 0.16 * luck), 13);
        const foot = y + h * 0.76;
        const well = zones.createRadialGradient(seat, foot, 0, seat, foot, wide);
        const force = Math.round(90 + 88 * luck);
        well.addColorStop(0, `rgb(0,${force},0)`);
        well.addColorStop(0.5, `rgb(0,${Math.round(force * 0.78)},0)`);
        well.addColorStop(1, "rgb(0,0,0)");
        zones.fillStyle = well;
        zones.fillRect(seat - wide, foot - wide, wide * 2, wide * 2);
      }
    }
    gfx.send(toneSheet, tones.canvas);
    gfx.send(zoneSheet, zones.canvas);
    crop();
  }

  const span = (): [number, number] => [gridW * cell, gridH * cell];
  const from = (): [number, number] => [originX * cell, originY * cell];
  const film = (): [number, number] => [filmX * cell, filmY * cell];
  const shift = (): [number, number] => [originX * cell - scrollX(), originY * cell - scrollY()];

  const covered = () => turn !== null && turn.phase !== "fall";

  function absorb(night = covered() ? pastDark : dark): Inputs {
    const { mix: a, near, far, rest, floor } = material;
    const deep = mix(0.5, 1.5, clamp(config.density, 0, 1));
    const lift = night ? 0.2 : 0.7;
    return {
      uAbsorbA: [...a, rest[0]],
      uAbsorbB: [...near, rest[1]],
      uAbsorbC: [...far, rest[2]],
      uFloor: floor.map((c) => c * lift),
      uThick: 0.052 * deep,
    };
  }

  let inkAt = -10;
  let inkOwed = false;

  function soften() {
    gfx.pass("soft", soft, { uPage: page, uView: [width, height], uShift: shift(), uCell: cell });
  }

  function makeInk() {
    inkAt = time;
    inkOwed = false;
    soften();
    gfx.pass("ink", stencil, {
      uPage: page,
      uTone: tone,
      uZone: zone,
      uDepth: depth,
      uGrid: [gridW, gridH],
      uView: [width, height],
      uShift: shift(),
      uFrom: from(),
      uCell: cell,
      uText: config.text * 3,
      uImages: config.images * 0.48,
      uBare: clamp(config.keep, 0, 1),
      uKeep: 0.0085 * config.contrast + 0.012,
    });
    gfx.pass("feather", feather, { uImage: stencil, uInk: stencil, uFirst: 1, uCell: cell });
    gfx.pass("feather", ink, { uImage: feather, uInk: stencil, uFirst: 0, uCell: cell });
  }

  function reset() {
    fitPlanes();
    originX = Math.floor(scrollX() / cell);
    originY = Math.floor(scrollY() / cell);
    for (const plane of [state, stateNext, aux, auxNext, flux, fluxNext, bank, drips, dripsNext, finger, fingerNext, emit, tear]) gfx.wipe(plane);
    inkAt = -10;
    filmX = originX;
    filmY = originY;
    siteX = Math.floor((filmX * cell) / SITE);
    siteY = Math.floor((filmY * cell) / SITE);
  }

  function begin() {
    if (active) return;
    active = true;
    settling = 130;
    healing = 0;
    pull = 1;
    reset();
    painted = true;
    layoutDirty = true;
    scannedAt = -10;
  }

  function finish() {
    if (!active) return;
    active = false;
    fronts = [];
    cuts = [];
    hits = [];
    beads = [];
    splashes = [];
    activeCut = null;
    freshAt = -1e9;
    dealt = 0;
    owed = 0;
    wounds.length = 0;
    ring.fill(0);
    bulge = 0;
    mood = 0;
    gfx.begin();
    gfx.end();
    config.onSettle?.();
  }

  function stir(seconds: number) {
    settleAt = Math.max(settleAt, time + seconds);
  }

  const frontData = new Float32Array(MAX_FRONTS * 4);
  const boxes = new Float32Array(MAX_EMIT * QUAD);
  let boxCount = 0;

  function put(x: number, y: number, long: number, wide: number, amount: number, coat = 1, taper = 0, turn = 0) {
    if (boxCount >= MAX_EMIT) return;
    boxes.set([x - originX * cell, y - originY * cell, long, wide, amount, taper, coat, turn], boxCount++ * QUAD);
  }

  function inject(seconds = 0) {
    freshAt = Math.max(freshAt, time + seconds);
    healing = 0;
    stir(6);
  }

  const ring: number[] = [0, 0, 0, 0];
  let bulge = 0;

  function heart() {
    const power = clamp(config.pulse, 0, 1);
    ring.fill(0);
    bulge = 0;
    if (power === 0 || reducedMotion) {
      surge = 1;
      return;
    }
    const t = (time * config.bpm) / 60;
    const thump = (at: number, wide: number) => {
      const away = ((((t - at + 0.5) % 1) + 1) % 1) - 0.5;
      return Math.exp(-((away / wide) ** 2));
    };
    surge = mix(1, 0.25 + 2.7 * (thump(0.1, 0.075) + 0.5 * thump(0.33, 0.085)), power);
    if (healing === 0) stir(1.5);
    const force = native ? power * clamp(config.warp, 0, 1) * mood * Math.min(width / 900, 1) : 0;
    if (force < 0.002) return;
    for (const [i, at, weight] of [[0, 0.06, 1], [2, 0.29, 0.6]] as const) {
      const age = (((((t - at) % 1) + 1) % 1) * 60) / config.bpm;
      const kick = smoothstep(0, 0.05, age) * weight * force;
      bulge += 0.034 * kick * Math.exp(-age * 7.5) * Math.cos(age * 11);
      ring[i] = 0.04 + age * 2.1;
      ring[i + 1] = 30 * kick * Math.exp(-age * 3.6);
    }
    bulge = Math.max(bulge, 0);
  }

  let dealt = 0;
  let spared = -1;
  let owed = 0;
  let hurtY = 0;
  const wounds: { x: number; y: number; angle: number; size: number; seed: number }[] = [];

  const harm = () => (config.damage === spared ? 0 : clamp(config.damage, 0, 1));

  function wound() {
    const corner = Math.random() < 0.6;
    const along = corner ? Math.random() ** 1.7 * 0.3 : Math.random();
    const t = Math.random() < 0.5 ? along : 1 - along;
    const side = Math.random() * (width + height) < width;
    const far = Math.random() < 0.5;
    const x = side ? t * width : far ? width : 0;
    const y = side ? (far ? height : 0) : t * height;
    const angle = Math.atan2(height / 2 - y, width / 2 - x) + (Math.random() - 0.5) * 0.9;
    const ends = Math.abs(t - 0.5) * 2;
    return { x, y, angle, size: (14 + 34 * Math.random() ** 1.6) * (0.65 + 0.75 * ends * ends) * clamp(width / 1100, 0.55, 1.25), seed: Math.random() * 60 };
  }

  function hurt(dt: number) {
    const want = harm();
    if (want <= 0) {
      if (dealt > 0) freshAt = -1e9;
      dealt = 0;
      wounds.length = 0;
      return;
    }
    const full = (width + height) / 32;
    const scrolled = config.surface === "page" ? Math.abs(scrollY() - hurtY) / height : 0;
    hurtY = scrollY();
    if (dealt > want) dealt = Math.max(want, dealt - dt / Math.max(config.heal, 0.3));
    else if (dealt < want) {
      const more = Math.min(dt / 0.7, want - dealt);
      dealt += more;
      owed += more * full;
    }
    owed += scrolled * full * dealt * 0.6 + dt * 0.5 * Math.max(surge - 1.4, 0) * clamp(config.pulse, 0, 1);
    while (owed >= 1) {
      owed--;
      const hit = wound();
      wounds.push(hit);
      if (wounds.length > full) wounds.shift();
      const { x, y, angle, size } = hit;
      const sx = x + scrollX();
      const sy = y + scrollY();
      const flat = x === 0 || x === width ? Math.PI / 2 : 0;
      splash(sx, sy, size * (1.6 + Math.random()), size * 0.6, 3.6, 0, flat, 0);
      if (Math.random() < 0.8) burst(sx - Math.cos(angle) * 4, sy - Math.sin(angle) * 4, clamp((0.16 + 0.62 * Math.random() ** 1.8) * (0.6 + 0.6 * dealt), 0, 1), angle, 0.9);
      stir(8);
    }
    const push = Math.max(surge - 1, 0) * clamp(config.pulse, 0, 1);
    if (push < 0.05) return;
    for (const { x, y, size, seed } of wounds) {
      if (wobble(Math.floor((time * config.bpm) / 60) + seed, 5) < 0.6) continue;
      put(x + scrollX(), y + scrollY(), size * 0.9, size * 0.5, dt * 7 * push, 1, 0, x === 0 || x === width ? Math.PI / 2 : 0);
    }
  }

  function updateFronts(dt: number) {
    frontData.fill(0);
    let open = false;
    fronts = fronts.filter((front) => {
      if (!front.held && time > front.until) front.closing = true;
      if (front.closing) front.radius -= Math.max(front.radius * 1.6, 160) * (2.6 / Math.max(config.heal, 0.3)) * dt;
      else {
        open = true;
        front.radius = Math.min(front.radius + front.speed * dt, front.reach);
      }
      return front.radius > 0;
    });
    fronts.slice(-MAX_FRONTS).forEach((front, i) => {
      frontData.set([front.x - originX * cell, front.y - originY * cell, front.radius, 0], i * 4);
    });
    const kept = freshAt > -1e8 && (config.linger <= 0 || time < freshAt + config.linger);
    if (open || kept || activeCut || harm() > 0) {
      healing = 0;
      if (open && time < openedAt + 9) stir(1);
    } else {
      healing += dt;
      stir(1);
    }
    const want = healing === 0 ? 1 : -0.35;
    pull += (want - pull) * (1 - Math.exp(-dt * 6));
  }

  function splash(x: number, y: number, long: number, wide: number, amount: number, taper: number, angle: number, delay: number) {
    splashes.push({ at: time + delay, x, y, long, wide, amount, taper, turn: angle });
  }

  function updateSplashes() {
    if (splashes.length === 0) return;
    splashes = splashes.filter((item) => {
      if (time < item.at || boxCount >= MAX_EMIT) return true;
      put(item.x, item.y, item.long, item.wide, item.amount, 1, item.taper, item.turn);
      return false;
    });
    inject();
  }

  function burst(x: number, y: number, power: number, angle: number | null, bias: number) {
    const pick = () => {
      if (angle === null || Math.random() > bias) return Math.random() * Math.PI * 2;
      return angle + (Math.random() + Math.random() + Math.random() - 1.5) * (1.3 - bias * 0.6);
    };
    const core = 5 + 17 * power;
    const lead = angle === null ? 0 : bias * core * 0.6;
    const cx = x + Math.cos(angle ?? 0) * lead;
    const cy = y + Math.sin(angle ?? 0) * lead;
    splash(cx, cy, core, core * (0.8 + 0.2 * Math.random()), 5 + 3 * power, 0, Math.random() * 3, 0);
    const lumps = 4 + Math.round(power * 5);
    for (let i = 0; i < lumps; i++) {
      const a = pick();
      const d = core * (0.45 + 0.55 * Math.random());
      const r = core * (0.24 + 0.34 * Math.random());
      splash(cx + Math.cos(a) * d, cy + Math.sin(a) * d, r * (1 + 0.5 * Math.random()), r, 3 + 3 * Math.random(), 0, a, d / 2600);
    }
    const spines = Math.round(6 + power * 12);
    for (let i = 0; i < spines; i++) {
      const a = pick();
      const long = core * (0.5 + 1.3 * Math.random() ** 1.8);
      const wide = 1.3 + core * (0.05 + 0.1 * Math.random());
      const middle = core * 0.7 + long;
      splash(cx + Math.cos(a) * middle, cy + Math.sin(a) * middle, long, wide, 2.2 + 1.6 * Math.random(), 0.75, a, middle / 2600);
      if (Math.random() < 0.55) {
        const far = middle + long + 3 + 9 * Math.random();
        const r = wide * (0.7 + 0.5 * Math.random());
        splash(cx + Math.cos(a) * far, cy + Math.sin(a) * far, r * 1.3, r, 3, 0.2, a, far / 2600);
      }
    }
    const flecks = Math.round(26 + power * 130);
    for (let i = 0; i < flecks; i++) {
      const a = pick();
      const far = Math.random() ** 1.9;
      const d = core * (1.4 + (3.4 + 11 * power) * far);
      const r = 1 + (1 + 2.6 * power) * Math.random() ** 3.4 * (1.2 - 0.7 * far);
      const stretch = 1 + (0.3 + 2.4 * far) * Math.random();
      splash(cx + Math.cos(a) * d, cy + Math.sin(a) * d, r * stretch, r, 1.8 + r * 0.9, stretch > 1.8 ? 0.55 : 0, a, d / 2300 + 0.02 * Math.random());
    }
    const thrown = Math.round(power * 16);
    for (let i = 0; i < thrown && beads.length < MAX_BEADS; i++) {
      const a = pick();
      const speed = (60 + 420 * Math.random()) * (0.5 + power);
      beads.push({
        x: cx,
        y: cy,
        z: 4,
        vx: Math.cos(a) * speed,
        vy: Math.sin(a) * speed - 160 * power * Math.random(),
        vz: (260 + 620 * Math.random()) * (0.5 + 0.6 * power),
        size: 1.2 + 3.4 * Math.random() ** 2.4 * (0.6 + power),
        long: 1,
      });
    }
    hits.push({ x: cx, y: cy, power, born: time });
    if (hits.length > MAX_HITS) hits.shift();
    if (tide > 0) {
      const line = lineY() + scrollY();
      if (cy > line - core * 3) poke = [cx - scrollX(), Math.max(cy - line, 4), 24 + 30 * power, 5200 * power];
    }
    inject(0.4);
  }

  function updateBeads(dt: number) {
    hits = hits.filter((hit) => time - hit.born < 0.9);
    if (beads.length === 0) return;
    beads = beads.filter((bead) => {
      bead.vx += downX * 1500 * dt;
      bead.vy += downY * 1500 * dt;
      bead.vz -= 1500 * dt;
      bead.x += bead.vx * dt;
      bead.y += bead.vy * dt;
      bead.z += bead.vz * dt;
      if (bead.z > 0) return true;
      const speed = Math.hypot(bead.vx, bead.vy);
      const steep = clamp(speed / Math.max(-bead.vz, 60), 0, 2.6);
      const size = bead.size * 1.35;
      splash(bead.x, bead.y, size * (1 + steep * 0.8), size, 2.6 + size * 0.5, steep > 0.9 ? 0.5 : 0, Math.atan2(bead.vy, bead.vx), 0);
      return false;
    });
    inject();
  }

  const cutData = new Float32Array(MAX_POINTS * 4);
  const cutArea = [0, 0, 0, 0];
  let cutCount = 0;

  function beginCut(depth: number): Cut {
    begin();
    const open = cuts.filter((cut) => !cut.closing);
    if (open.length >= MAX_CUTS) open[0].closing = time;
    if (cuts.length > MAX_CUTS) cuts.shift();
    const cut: Cut = { points: [], depth, ended: 0, closing: 0, seed: Math.random() * 50 };
    cuts.push(cut);
    return cut;
  }

  function extendCut(cut: Cut, x: number, y: number) {
    const last = cut.points[cut.points.length - 1];
    const gap = cut.points.length > CUT_POINTS * 0.6 ? 26 : 12;
    if (last && Math.hypot(x - last.x, y - last.y) < gap) return;
    if (cut.points.length >= CUT_POINTS) {
      cut.points = cut.points.filter((_, i) => i % 2 === 0 || i === cut.points.length - 1);
    }
    const near = last ?? { x, y };
    cut.points.push({ x: mix(near.x, x, 0.9), y: mix(near.y, y, 0.9), born: time });
    inject(1);
    start();
  }

  function finishCut(cut: Cut) {
    cut.ended = time;
    const { points } = cut;
    if (points.length < 2) {
      cuts = cuts.filter((other) => other !== cut);
      return;
    }
    const a = points[points.length - 2];
    const b = points[points.length - 1];
    const angle = Math.atan2(b.y - a.y, b.x - a.x);
    for (let i = 0; i < 8 + 26 * cut.depth; i++) {
      const t = angle + (Math.random() - 0.5) * 0.8;
      const d = 10 + 190 * cut.depth * Math.random() ** 1.6;
      const r = 1 + 1.7 * Math.random() ** 2.6;
      splash(b.x + Math.cos(t) * d, b.y + Math.sin(t) * d, r * (1.4 + 2 * Math.random()), r, 2.6, 0.5, t, d / 2400);
    }
  }

  function cutWidth(cut: Cut, distance: number, total: number, born: number, index: number) {
    const taper = clamp(Math.min(distance, total - distance) / (total * 0.42 + 6), 0, 1) ** 0.7;
    const age = Math.max(time - born - 0.04, 0);
    const spring = 1 - Math.exp(-age * 5.2) * Math.cos(age * 9.5);
    const shut = cut.closing > 0 ? 1 - smoothstep(0, 1.8, time - cut.closing) : 1;
    const size = (2.5 + 12 * cut.depth) * clamp(total / 170, 0.35, 1.15);
    return size * taper * spring * shut * (1 + 0.1 * (surge - 1)) * (0.8 + 0.4 * wobble(index * 0.7, cut.seed));
  }

  function updateCuts(dt: number) {
    cutCount = 0;
    if (cuts.length === 0) return;
    if (healing > 0) for (const cut of cuts) cut.closing ||= time;
    cuts = cuts.filter((cut) => !cut.closing || time - cut.closing < 1.9);
    let left = 1e9;
    let top = 1e9;
    let right = -1e9;
    let bottom = -1e9;
    const push = (x: number, y: number, wide: number, fill: number) => {
      if (cutCount >= MAX_POINTS) return;
      cutData.set([x, y, wide, fill], cutCount++ * 4);
    };
    for (const cut of cuts) {
      const { points } = cut;
      if (points.length < 2) continue;
      const lengths = [0];
      for (let i = 1; i < points.length; i++) {
        lengths.push(lengths[i - 1] + Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y));
      }
      const total = lengths[lengths.length - 1];
      const widths = points.map((point, i) => cutWidth(cut, lengths[i], total, point.born, i));
      const place = points.map((point) => [point.x - originX * cell, point.y - originY * cell]);
      const age = time - (cut.ended || time);
      const flow = cut.closing ? 0 : Math.exp(-age / 2.6) * surge;
      if (cutCount > 0) push(place[0][0], place[0][1], 0, -100);
      points.forEach((point, i) => {
        const [x, y] = place[i];
        const well = smoothstep(0.1, 0.9, time - point.born);
        push(x, y, Math.max(widths[i], 0.01), well);
        const reach = 90 + widths[i] * 9;
        left = Math.min(left, x - reach);
        top = Math.min(top, y - reach);
        right = Math.max(right, x + reach);
        bottom = Math.max(bottom, y + reach);
        if (i === 0 || well <= 0) return;
        const last = points[i - 1];
        const turn = Math.atan2(point.y - last.y, point.x - last.x);
        const long = Math.hypot(point.x - last.x, point.y - last.y);
        const side = -Math.sin(turn) * downX + Math.cos(turn) * downY > 0 ? 1 : -1;
        const low = Math.abs(-Math.sin(turn) * downX + Math.cos(turn) * downY);
        const wide = (widths[i] + widths[i - 1]) / 2;
        const lively = wobble(i * 1.3 + cut.seed, 7) ** 2;
        for (const edge of [side, -side]) {
          const lower = edge === side;
          const off = (wide + 1) * edge;
          put(
            (point.x + last.x) / 2 - Math.sin(turn) * off,
            (point.y + last.y) / 2 + Math.cos(turn) * off,
            long * 0.62,
            lower ? 2.4 + 2.4 * well * low : 1.6,
            flow * dt * well * (lower ? (4 + 58 * lively) * (0.35 + 0.65 * low) * (0.4 + 0.9 * cut.depth) : 1.5),
            1,
            0,
            turn,
          );
        }
      });
    }
    const x = clamp(Math.floor(left / cell), 0, gridW);
    const y = clamp(Math.floor(top / cell), 0, gridH);
    cutArea[0] = x;
    cutArea[1] = y;
    cutArea[2] = clamp(Math.ceil(right / cell), 0, gridW) - x;
    cutArea[3] = clamp(Math.ceil(bottom / cell), 0, gridH) - y;
    if (cuts.some((cut) => cut.closing || time - (cut.ended || time) < 4)) stir(1.5);
    if (cuts.some((cut) => cut.closing)) stir(2.5);
  }

  function updatePress(dt: number) {
    const held = press?.held;
    if (!held) return;
    const age = time - held.until;
    const size = 5 + 15 * smoothstep(0, 1.6, age);
    put(pointer.x + scrollX(), pointer.y + scrollY(), size, size, dt * (10 + 22 * smoothstep(0, 1, age)) * surge);
    inject();
  }

  const lineY = () => (tide > 0.0005 ? height * (1 - tide) + 6 * (1 - smoothstep(0, 0.02, tide)) : 1e6);

  function turnPage(now: Turn, dt: number, want: number) {
    if (now.phase === "wait") return;
    now.time += dt;
    const half = now.duration * 0.46;
    const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (2 - 2 * t) ** 3 / 2);
    if (now.phase === "rise") {
      tide = mix(now.from, 1.05, ease(clamp(now.time / half, 0, 1)));
      if (now.time < half) return;
      now.cover?.();
      now.cover = null;
      now.phase = "fall";
      now.time = 0;
      for (const plane of [state, stateNext, aux, auxNext]) gfx.wipe(plane);
      fronts = fronts.filter((front) => front === owned);
      raster();
      makeInk();
      return;
    }
    const previous = lineY();
    tide = mix(1.05, want, ease(clamp((now.time - 0.12) / (now.duration - half - 0.12), 0, 1)));
    const line = lineY();
    const drop = Math.min(line, height) - Math.max(previous, 0);
    if (drop > 0.4 && line > 0) {
      const lanes = Math.round(width / 46);
      for (let i = 0; i < lanes; i++) {
        const luck = wobble(i * 1.7, 3);
        if (luck < 0.5) continue;
        const seat = (i + 0.2 + 0.6 * wobble(i * 2.3, 8)) * 46 + 7 * (wobble(line * 0.011 + i * 5, 4) - 0.5);
        const reach = height * wobble(i * 3.1, 6) ** 0.7;
        if (line - drop < reach * 0.55) continue;
        const thick = (0.9 + 3.6 * luck ** 4) * (0.7 + 0.6 * wobble(line * 0.02 + i * 9, 5));
        put(seat + scrollX(), line - drop / 2 - 5 + scrollY(), thick, drop * 0.75 + 5, 1.2 + thick * 0.8, 1);
      }
    }
    if (now.time >= now.duration - half) {
      turn = null;
      now.done();
    }
  }

  function updateTide(dt: number) {
    const want = clamp(config.level, 0, 1);
    const gap = want - tide;
    const before = tide;
    if (turn) {
      stir(3);
      turnPage(turn, dt, want);
      tideSpeed = dt > 0 ? (tide - before) / dt : 0;
      if (turn === null) tideSpeed = 0;
    } else if (Math.abs(gap) < 0.0004 && Math.abs(tideSpeed) < 0.002) {
      tide = want;
      tideSpeed = 0;
    } else {
      tideSpeed += (gap * 5 - tideSpeed * 4.2) * dt;
      tideSpeed = clamp(tideSpeed, -0.6, 0.42);
      tide = clamp(tide + tideSpeed * dt, 0, 1);
      stir(4);
    }
    if (tide <= 0 && want <= 0) return;
    const swell = 1500 * Math.min(Math.abs(tideSpeed) * 3, 1.6) + 160 * smoothstep(0, 3, settleAt - time);
    const parts = Math.max(Math.ceil(dt / 0.0075), 1);
    for (let i = 0; i < parts; i++) {
      gfx.pass("wave", poolNext, {
        uPool: pool,
        uState: state,
        uSpan: span(),
        uView: [width, height],
        uShift: shift(),
        uLine: lineY(),
        uDt: dt / parts,
        uSwell: swell,
        uClock: time,
        uPoke: poke,
      });
      [pool, poolNext] = [poolNext, pool];
    }
    poke = [0, 0, 1, 0];
  }

  const hitData = new Float32Array(MAX_HITS * 4);
  const forceData = new Float32Array(4);

  function updateHits() {
    hitData.fill(0);
    forceData.fill(0);
    hits.forEach((hit, i) => {
      hitData.set([hit.x - originX * cell, hit.y - originY * cell, time - hit.born, 7], i * 4);
      forceData[i] = hit.power;
    });
    const wants = cutCount > 1 || hits.length > 0;
    if (wants || torn) gfx.wipe(tear);
    torn = wants;
    if (!torn) return;
    let [x, y, w, h] = cutCount > 1 ? cutArea : [gridW, gridH, 0, 0];
    let right = x + w;
    let bottom = y + h;
    for (const hit of hits) {
      const reach = ((time - hit.born) * 760 + 150) / cell;
      const cx = hit.x / cell - originX;
      const cy = hit.y / cell - originY;
      x = Math.min(x, cx - reach);
      y = Math.min(y, cy - reach);
      right = Math.max(right, cx + reach);
      bottom = Math.max(bottom, cy + reach);
    }
    x = clamp(Math.floor(x), 0, gridW);
    y = clamp(Math.floor(y), 0, gridH);
    w = clamp(Math.ceil(right), 0, gridW) - x;
    h = clamp(Math.ceil(bottom), 0, gridH) - y;
    if (w <= 0 || h <= 0) return;
    gfx.pass("tear", tear, {
      uGrid: [gridW, gridH],
      uCell: cell,
      uCount: cutCount,
      uPoints: cutData,
      uHits: hitData,
      uForce: forceData,
      uDown: [downX, downY],
      uFrom: from(),
    }, undefined, [x, y, w, h]);
  }

  const brush: [number, number, number, number] = [0, 0, 0, 0];
  let touch = 0;

  function updateFinger(dt: number) {
    touch = 0;
    const strength = clamp(config.smear, 0, 1);
    if (pointer.moved && strength > 0 && !activeCut && !press?.held) {
      const fx = scrollX() - originX * cell;
      const fy = scrollY() - originY * cell;
      const far = Math.hypot(pointer.x - pointer.fromX, pointer.y - pointer.fromY);
      if (far > 0.4 && far < 420) {
        brush[0] = pointer.fromX + fx;
        brush[1] = pointer.fromY + fy;
        brush[2] = pointer.x + fx;
        brush[3] = pointer.y + fy;
        touch = strength;
        stir(3);
        gfx.pass("finger", fingerNext, {
          uState: state,
          uFinger: finger,
          uBrush: brush,
          uTouch: [FINGER, touch, 0, 0],
          uCell: cell,
          uRest: REST,
          uDt: dt,
        });
        [finger, fingerNext] = [fingerNext, finger];
      }
    }
    pointer.fromX = pointer.x;
    pointer.fromY = pointer.y;
    pointer.moved = false;
  }

  function step(dt: number, steps: number) {
    heart();
    updateFronts(dt);
    updateTide(dt);
    updateBeads(dt);
    updateSplashes();
    hurt(dt);
    updateCuts(dt);
    updatePress(dt);
    updateHits();
    updateFinger(dt);
    const clot = smoothstep(0, 2.5, settleAt - time);
    runs += dt * 30 * clot;
    const thin = mix(2, 0.42, clamp(config.viscosity, 0, 1) ** 0.8);
    const flow = STEP * (dt / (steps * STEP)) * clamp(thin, 0.2, 2) * clot;
    const gamma = GRAVITY * CAPILLARY * CAPILLARY * 0.22;
    const sigma = Math.max((2.5 * flow * steps * gamma * CAP ** 3) / 3, 0.0001) ** 0.25 / cell;
    const grid = { uGrid: [gridW, gridH], uCell: cell };
    const fall = 42 * config.gravity * pull * mix(1, surge, 0.35);
    const shock = { uHits: hitData, uForce: forceData, uStir: hits.length > 0 ? 1 : 0 };
    const finger1 = { uBrush: brush, uTouch: [FINGER, touch, 0, 0] };

    gfx.wipe(emit);
    const band = 4 * cell;
    gfx.quads("emit", emit, boxes, boxCount, { uSpan: span(), uBand: band, uGrow: band * 0.5 });
    boxCount = 0;
    const sites = { uBase: [siteX, siteY], uFrom: film(), uSite: SITE, uDown: [downX, downY], uDt: dt };
    if (clot > 0) {
      gfx.pass("drip", dripsNext, {
        ...sites,
        uDrips: drips,
        uState: state,
        uInk: ink,
        uCell: cell,
        uRest: REST,
        uDrop: 6.4 * mix(0.7, 1.3, clamp(config.tension, 0, 1)),
        uNeed: 3 * mix(0.75, 1.25, clamp(config.tension, 0, 1)),
        uCling: 1.6,
        uHaste: 46 * clamp(thin, 0.2, 2) * config.gravity * clot,
      });
      [drips, dripsNext] = [dripsNext, drips];
    }
    gfx.quads("trail", emit, null, drips.width * drips.height, { ...sites, uDrips: drips, uSpan: span(), uBand: band });

    gfx.pass("scout", scout, {
      ...grid,
      uZone: zone,
      uState: state,
      uAux: aux,
      uEmit: emit,
      uTear: tear,
      uRest: REST,
      uTorn: torn ? 1 : 0,
      uFronts: frontData,
      ...finger1,
    });
    gfx.pass("near", near, { uImage: scout });
    gfx.pass("tiles", tilesRaw, { uImage: scout });
    gfx.pass("grow", tiles, { uImage: tilesRaw });

    if (flow > 0) {
      const wetGrid = { ...grid, uNear: near };
      gfx.pass("bank", bank, { ...wetGrid, uState: state, uFall: [downX * fall, downY * fall], uDown: [downX, downY], uFrom: film(), uHold: 3.2, uVein: 2.4 }, LIVE);
      for (let i = 0; i < steps; i++) {
        if (i === 0) {
          gfx.wipe(flux);
          gfx.wipe(fluxNext);
          gfx.pass("flux", flux, { ...wetGrid, uState: state, uTension: (flow * gamma) / (6 * cell ** 4), uCap: CAP, uRest: REST, uWet: (flow / cell ** 2) * 900 }, LIVE);
          gfx.pass("smooth", fluxNext, { ...wetGrid, uFlux: flux, uStep: [1 / gridW, 0], uSigma: Math.max(sigma, 0.5) }, LIVE);
          gfx.pass("smooth", flux, { ...wetGrid, uFlux: fluxNext, uStep: [0, 1 / gridH], uSigma: Math.max(sigma, 0.5) }, LIVE);
        }
        gfx.pass("apply", stateNext, {
          ...wetGrid,
          ...shock,
          uState: state,
          uFlux: flux,
          uBank: bank,
          uRest: REST,
          uRate: flow / cell,
          uDeep: DEEP,
          uLevel: (14 * flow) / cell ** 2,
          uSlip: 0.3,
          uFall: [downX * fall, downY * fall],
        }, LIVE);
        [state, stateNext] = [stateNext, state];
      }
    }

    const back = smoothstep(0, 0.5, healing);
    gfx.pass("melt", stateNext, {
      ...grid,
      uState: state,
      uInk: ink,
      uPast: ink,
      uAux: aux,
      uEmit: emit,
      uTear: tear,
      uFronts: frontData,
      uFrom: from(),
      uDt: dt,
      uRest: REST,
      uMelt: 2.2 * surge,
      uPump: clamp(config.pulse, 0, 1) * surge * (healing === 0 ? 1 : 0),
      uShed: 3,
      uHeal: 3.4 * back * (2.6 / Math.max(config.heal, 0.3)),
      uSoak: 2.4 * back * (2.6 / Math.max(config.heal, 0.3)),
      uFade: 4,
      uDrain: 0.02,
      uSink: lineY() - shift()[1],
      uFillet: 0.15,
      uSag: 9,
      uClear: dealt > 0 && !config.bleeding ? 0.55 : 0,
      uOpen: mix(1.08, 0.72, dealt),
      uView: [width, height],
      uDown: [downX, downY],
      uTorn: torn ? 1 : 0,
      uFinger: finger,
      ...finger1,
    }, WET);
    [state, stateNext] = [stateNext, state];

    gfx.pass("drift", auxNext, {
      ...grid,
      uNear: near,
      ...shock,
      ...finger1,
      uFrom: film(),
      uDown: [downX, downY],
      uDry: 0.5,
      uState: state,
      uFlux: flux,
      uAux: aux,
      uInk: ink,
      uRest: REST,
      uDt: dt,
      uRate: Math.max(flow, 0.00001) / cell,
      uDeep: DEEP,
      uShed: 3,
      uHeal: 0.02 + 5 * back,
      uFall: [downX * fall, downY * fall],
    }, WET);
    [aux, auxNext] = [auxNext, aux];
  }

  function look(): Inputs {
    const old = covered();
    const tall = mix(0.45, 1.55, clamp(config.relief, 0, 1));
    return {
      ...absorb(),
      uPage: old ? past : page,
      uTone: old ? pastTone : tone,
      uZone: old ? pastZone : zone,
      uDepth: depth,
      uView: [width, height],
      uSpan: span(),
      uShift: shift(),
      uSlide: config.surface === "screen" ? shift() : [0, 0],
      uFrom: film(),
      uGrid: [gridW, gridH],
      uCell: cell,
      uDpr: dpr,
      uThin: 0.12,
      uBrim: 2.6,
      uTall: tall,
      uGaze: [gazeX, gazeY],
      uDown: [downX, downY],
      uDark: (old ? pastDark : dark) ? 1 : 0,
      uGloss: clamp(config.gloss, 0, 1),
      uWindow: 170,
      uGlow: (old ? pastDark : dark) ? 0.34 : 0.3,
      uBody: (old ? pastDark : dark) ? 0.11 : 0.3,
      uHide: 0.055,
      uStain: clamp(config.stain, 0, 1),
      uNative: native ? 1 : 0,
    };
  }

  const beadData = new Float32Array(MAX_BEADS * 2 * QUAD);

  function drawFilm() {
    const night = dark;
    const bloom = clamp(config.bloom, 0, 1);
    const grit = clamp(config.grain, 0, 1);
    const shade = clamp(config.vignette, 0, 1);
    if (mood < 0.004 || bloom + grit + shade === 0) return;
    const beat = Math.floor(time * 24);
    const [offX, offY] = shift();
    gfx.pass("film", null, {
      uGrain: grain,
      uHalo: halo,
      uZone: covered() ? pastZone : zone,
      uSkin: skin,
      uSpan: [width, height],
      uView: [width, height],
      uReach: span(),
      uOrigin: [offX, offY],
      uSeed: [wobble(beat, 11), wobble(beat, 23)],
      uSpeck: 256 * 0.56,
      uGrit: grit * mood * (night ? 0.11 : 0.065),
      uBloom: bloom * mood * (night ? 1 : 0.6),
      uVignette: shade * mood * (night ? 0.8 : 0.2) * (1 + 0.35 * dealt * Math.max(surge - 1, 0)),
      uLine: lineY(),
    });
  }

  function drawBeads(inputs: Inputs) {
    if (beads.length === 0) return;
    const sx = scrollX();
    const sy = scrollY();
    let count = 0;
    const add = (values: number[]) => beadData.set(values, count++ * QUAD);
    for (const bead of beads) {
      const soft = 1 + bead.z * 0.03;
      add([bead.x - sx + bead.z * 0.34, bead.y - sy + bead.z * 0.42, bead.size * soft, bead.size * soft, bead.z, -0.34 / soft, 0, 0]);
    }
    for (const bead of beads) {
      const speed = Math.hypot(bead.vx, bead.vy);
      const stretch = 1 + Math.min(speed * 0.0011, 1.1);
      const near = 1 + bead.z * 0.0016;
      add([bead.x - sx, bead.y - sy, bead.size * near * stretch, (bead.size * near) / Math.sqrt(stretch), bead.z, 1, 0, Math.atan2(bead.vy, bead.vx)]);
    }
    gfx.quads("bead", null, beadData, count, { ...inputs, uSpan: [width, height], uShift: [0, 0], uPaper: dark ? [0.04, 0.04, 0.04] : [0.98, 0.98, 0.98] });
  }

  function draw(moving: boolean) {
    const grid = { uGrid: [gridW, gridH], uCell: cell, uNear: near };
    for (const plane of [lean, mass, skin, broad, broadNext, tint]) gfx.wipe(plane);
    gfx.pass("lean", lean, { ...grid, uState: state, uTear: tear, uRest: REST, uTorn: torn ? 1 : 0 }, SEEN);
    gfx.pass("mass", mass, { ...grid, uState: state, uEmit: emit }, SEEN);
    gfx.pass("skin", skin, { ...grid, uLean: lean, uMass: mass }, SEEN);
    gfx.pass("broad", broadNext, { ...grid, uImage: state, uFirst: 1, uRest: REST }, SEEN);
    gfx.pass("broad", broad, { ...grid, uImage: broadNext, uFirst: 0, uRest: REST }, SEEN);
    gfx.pass("tint", tint, { ...grid, uState: state, uMass: mass }, SEEN);
    const inputs = look();
    const surface = {
      ...inputs,
      uSkin: skin,
      uBroad: broad,
      uSoft: soft,
      uDome: 3.5,
      uRough: 1,
      uFat: 0.35,
      uSwell: 0.21,
      uRun: runs,
      uTint: tint,
      uAux: aux,
      uTear: tear,
      uTorn: torn ? 1 : 0,
      uEdge: edge,
    };
    gfx.wipe(edge);
    gfx.pass("edge", edge, { ...surface, uNear: near }, SEEN);
    if (gfx.fit(grain, 256, 256)) gfx.pass("grain", grain, {});
    if (config.bloom > 0) {
      for (const plane of [gleam, haloNext, halo]) gfx.wipe(plane);
      const uTrim = cell < 3 ? cell * cell * 0.0833 : 0;
      gfx.pass("gleam", gleam, surface, SEEN);
      gfx.pass("halo", haloNext, { ...grid, uImage: gleam, uStep: [1 / gridW, 0], uTrim }, SEEN);
      gfx.pass("halo", halo, { ...grid, uImage: haloNext, uStep: [0, 1 / gridH], uTrim }, SEEN);
    }
    gfx.begin();
    const beating = { uRing: ring, uBulge: bulge };
    const full = native && (moving || covered() || bulge + Math.abs(ring[1]) + Math.abs(ring[3]) > 0.0001);
    if (full) gfx.pass("copy", null, { uPage: covered() ? past : page, uSpan: [width, height], uView: [width, height], ...beating });
    gfx.pass("light", null, { ...surface, ...beating, uFull: full ? 1 : 0 }, SEEN);
    drawBeads(inputs);
    if (tide > 0.0005) {
      const y = lineY();
      const { rest } = material;
      gfx.pass("lake", null, {
        uPage: page,
        uTone: tone,
        uZone: zone,
        uPool: pool,
        uSpan: span(),
        uShift: shift(),
        uView: [width, height],
        uSea: [width, Math.max(height - y, 1)],
        uField: [width, (width / SEA[0]) * SEA[1]],
        uPlace: [2, ((Math.max(height - y, 1) + 24) / height) * -2, -1, 1 - ((y - 24) / height) * 2],
        uLine: y,
        uDark: dark ? 1 : 0,
        uDpr: dpr,
        uGloss: clamp(config.gloss, 0, 1),
        uMirror: native ? clamp(config.mirror, 0, 1) : 0,
        uDeepest: [rest[0] * 0.46, rest[1] * 0.75, rest[2] * 0.6],
        uShallow: [rest[0] * 3.1, rest[1] * 1.6, rest[2] * 1.5],
      });
    }
    drawFilm();
    gfx.end();
  }

  let raf = 0;
  let last = 0;
  let running = false;
  let visible = true;
  let debt = 0;
  let shownX = Number.NaN;
  let shownY = Number.NaN;

  const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
  let reducedMotion = motionQuery.matches;

  let shotX = Number.NaN;
  let shotY = Number.NaN;
  let settling = 0;

  function sync(): boolean {
    const nextX = Math.floor(scrollX() / cell);
    const nextY = Math.floor(scrollY() / cell);
    let fresh = false;
    let scanned = false;
    if (depthDirty) {
      gfx.pass("depth", depth, absorb());
      depthDirty = false;
      fresh = true;
    }
    if (nextX !== originX || nextY !== originY) {
      const move = [nextX - originX, nextY - originY];
      originX = nextX;
      originY = nextY;
      const stays = config.surface === "screen";
      gfx.pass("shift", stateNext, { uImage: state, uMove: move, uBlank: still, uStays: stays ? [1, 0, 1, 1] : [0, 0, 0, 0] });
      [state, stateNext] = [stateNext, state];
      gfx.pass("shift", auxNext, { uImage: aux, uMove: move, uBlank: [0, 0, 0, 0], uStays: [0, 0, 0, stays ? 1 : 0] });
      [aux, auxNext] = [auxNext, aux];
      match();
      gfx.pass("shift", feather, { uImage: ink, uMove: move, uBlank: [0, 1, 0, 0], uStays: [0, 0, 0, 0] });
      [ink, feather] = [feather, ink];
      if (!stays) {
        filmX += move[0];
        filmY += move[1];
      }
      const nextSiteX = Math.floor((filmX * cell) / SITE);
      const nextSiteY = Math.floor((filmY * cell) / SITE);
      if (nextSiteX !== siteX || nextSiteY !== siteY) {
        gfx.pass("shift", dripsNext, { uImage: drips, uMove: [nextSiteX - siteX, nextSiteY - siteY], uBlank: [0, 0, 0, 0], uStays: [0, 0, 0, 0] });
        [drips, dripsNext] = [dripsNext, drips];
        siteX = nextSiteX;
        siteY = nextSiteY;
      }
      fresh = true;
    }
    const rushed = scannedAt < 0 || turn?.phase === "wait";
    const strayed = Math.hypot(scrollX() - scannedX, scrollY() - scannedY) > height * 0.3;
    const rest = time - slidAt < 0.15 && !strayed ? 0.8 : 0.2;
    if (sweep || (layoutDirty && (time - scannedAt > rest || rushed))) {
      scanned = scan(rushed ? Infinity : SCAN_MS);
      fresh ||= scanned;
    }
    if (painted) {
      painted = false;
      if (native) gfx.send(page, source!);
      fresh = true;
    }
    if (!native && (fresh || scrollX() !== shotX || scrollY() !== shotY)) {
      shotX = scrollX();
      shotY = scrollY();
      snapshot();
      fresh = true;
    }
    if (fresh) {
      if (scanned) raster();
      else place();
    }
    if ((fresh || inkOwed) && !covered()) {
      if (time - slidAt < 0.15 && time - inkAt < 0.1) {
        inkOwed = true;
        if (fresh) soften();
      } else makeInk();
    }
    return fresh;
  }

  function frame(now: number) {
    if (destroyed) return;
    raf = 0;
    if (!visible || gfx.state() !== "live") {
      running = false;
      return;
    }
    const passed = (now - last) / 1000;
    const delta = clamp(passed, 0, 1 / 24);
    last = now;
    if (!active) {
      running = false;
      return;
    }
    if (reducedMotion) {
      sync();
      if (!config.bleeding && fronts.length === 0 && harm() <= 0) {
        finish();
        running = false;
        return;
      }
      for (let i = 0; i < 8 && settling > 0; i++) {
        settling--;
        time += 1 / 30;
        step(1 / 30, 8);
      }
      if (settling > 0) {
        raf = requestAnimationFrame(frame);
        return;
      }
      mood = 1;
      draw(false);
      running = false;
      return;
    }
    const rescaled = keepPace(passed);
    const lean = clamp(config.follow, 0, 1) * 0.5;
    const wantX = pointer.seen ? (pointer.x / width - 0.5) * lean : 0;
    const wantY = pointer.seen ? (pointer.y / height - 0.5) * lean : 0;
    const moved = Math.abs(wantX - gazeX) + Math.abs(wantY - gazeY) > 0.002;
    if (moved) {
      const ease = 1 - Math.exp(-delta * 5);
      gazeX += (wantX - gazeX) * ease;
      gazeY += (wantY - gazeY) * ease;
    }
    const scrolled = scrollX() !== shownX || scrollY() !== shownY;
    if (scrolled) slidAt = time;
    shownX = scrollX();
    shownY = scrollY();
    const fresh = sync();
    debt = Math.min(debt + delta * clamp(config.speed, 0, 3), 8 * STEP);
    const steps = Math.floor(debt / STEP);
    if (steps > 0) {
      debt -= steps * STEP;
      const dt = steps * STEP;
      time += dt;
      step(dt, steps);
      const lit = healing > 0 && !turn && config.level <= 0 ? 0 : 1;
      mood += (lit - mood) * (1 - Math.exp(-dt * (lit ? 1.1 : 1.8)));
    }
    if (steps > 0 || fresh || scrolled || moved || rescaled) draw(scrolled);
    if (healing > Math.max(config.heal, 0.3) + 0.9 && fronts.length === 0 && tide <= 0 && config.level <= 0 && !turn) {
      finish();
      running = false;
      return;
    }
    if (time > settleAt && !painted && !scrolled && !moved && !sweep && fronts.every((front) => front.held)) {
      running = false;
      return;
    }
    raf = requestAnimationFrame(frame);
  }

  function start() {
    if (destroyed || running || !visible || !active || gfx.state() !== "live") return;
    running = true;
    laps = [];
    warm = 0;
    last = performance.now();
    raf = requestAnimationFrame(frame);
  }
  wake = start;

  function openFront(x: number, y: number, reach: number, duration: number): Front {
    begin();
    const front: Front = {
      x: x + scrollX(),
      y: y + scrollY(),
      radius: 1,
      reach,
      speed: Math.max(config.spread, 40),
      held: !Number.isFinite(duration),
      until: time + duration,
      closing: false,
    };
    fronts.push(front);
    if (fronts.length > MAX_FRONTS) fronts.shift();
    openedAt = time;
    stir(9);
    start();
    return front;
  }

  function closeAll() {
    for (const front of fronts) {
      front.held = false;
      front.until = time;
      front.closing = true;
    }
    stir(config.heal + 4);
    start();
  }

  function syncLevel() {
    if (config.level > 0) begin();
    if (config.level > 0 || tide > 0) {
      stir(4);
      start();
    }
  }

  function syncDamage() {
    if (config.damage !== spared) spared = -1;
    if (harm() <= 0) {
      if (dealt > 0) stir(config.heal + 4);
      return;
    }
    if (!active) hurtY = scrollY();
    begin();
    stir(8);
    start();
  }

  function syncBleeding() {
    openedAt = config.bleeding && !owned ? time : openedAt;
    if (config.bleeding && !owned) {
      const full = Math.hypot(width, height) + 160;
      owned = openFront(config.origin[0] * width, config.origin[1] * height, config.reach > 0 ? config.reach : full, Infinity);
    } else if (!config.bleeding && owned) {
      owned = null;
      closeAll();
    }
  }

  function holdPage() {
    begin();
    pastDark = dark;
    if (native) {
      if (layoutDirty || pictures.length + texts.length === 0) scan();
      pastDark = dark;
      raster();
      gfx.send(page, source!);
      [page, past] = [past, page];
      [tone, pastTone] = [pastTone, tone];
      [zone, pastZone] = [pastZone, zone];
    }
  }

  function openTurn(duration: number, cover: (() => void) | null): Promise<void> {
    turn?.done();
    return new Promise((done) => {
      turn = { phase: "wait", time: 0, duration, from: tide, cover, done };
      stir(4);
    });
  }

  function flood() {
    if (turn?.phase !== "wait") return;
    turn.phase = "rise";
    layoutDirty = true;
    painted = true;
    start();
  }

  const nextFrame = () => new Promise<void>((done) => requestAnimationFrame(() => done()));

  async function changePage(update: () => void | Promise<void>, duration: number) {
    if (destroyed || reducedMotion || !visible || gfx.state() !== "live") {
      await update();
      return;
    }
    if (!native) {
      begin();
      const finished = openTurn(duration, () => {
        void update();
        layoutDirty = true;
        scan();
      });
      flood();
      await finished;
      return;
    }
    holdPage();
    const finished = openTurn(duration, null);
    draw(false);
    start();
    await nextFrame();
    const seen = paints;
    await update();
    paintable!.requestPaint!();
    for (let i = 0; i < 12 && paints === seen; i++) await nextFrame();
    flood();
    await finished;
  }

  function onMotionChange() {
    reducedMotion = motionQuery.matches;
    settling = 130;
    start();
  }
  motionQuery.addEventListener("change", onMotionChange);

  const themes = new MutationObserver(() => {
    layoutDirty = true;
    start();
  });
  if (!native) {
    themes.observe(document.documentElement, { attributes: true, attributeFilter: ["class", "style", "data-theme"] });
  }

  function onLoad(event: Event) {
    if (event.target instanceof HTMLElement) known.delete(event.target);
    layoutDirty = true;
    if (active) stir(9);
    start();
  }
  root.addEventListener("load", onLoad, true);

  const observer = createCanvasResizeObserver(() => {
    syncSize();
    start();
  });
  observer.observe(output);
  if (content) observer.observe(content);

  let intersecting = true;
  function syncVisibility() {
    visible = intersecting && document.visibilityState !== "hidden";
    if (visible) start();
    else if (running) {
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

  const scroller: HTMLElement | Window | null = content ?? (pinned ? window : null);
  scroller?.addEventListener("scroll", start, { passive: true });
  const rects = createRectCache(output);
  const listener = (content ? (output.parentElement ?? output) : window) as HTMLElement;

  function localPoint(event: PointerEvent): [number, number, boolean] {
    const rect = rects.current;
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;
    return [x, y, x >= 0 && y >= 0 && x <= rect.width && y <= rect.height];
  }

  function onPointerMove(event: Event) {
    if (!(event instanceof PointerEvent) || reducedMotion) return;
    const [x, y, inside] = localPoint(event);
    const now = performance.now() / 1000;
    const gap = Math.max(now - pointer.at, 1 / 240);
    if (pointer.seen && gap < 0.2) {
      pointer.vx += (clamp((x - pointer.x) / gap, -3000, 3000) - pointer.vx) * 0.4;
      pointer.vy += (clamp((y - pointer.y) / gap, -3000, 3000) - pointer.vy) * 0.4;
    } else {
      pointer.vx = 0;
      pointer.vy = 0;
      pointer.fromX = x;
      pointer.fromY = y;
    }
    pointer.x = x;
    pointer.y = y;
    pointer.at = now;
    pointer.seen = true;
    if (press && press.id === event.pointerId && !press.held) {
      if (!activeCut && Math.hypot(x - press.x, y - press.y) > 7) {
        window.clearTimeout(press.timer);
        if (config.cut > 0 && !press.native) {
          activeCut = beginCut(clamp(config.cut, 0, 1));
          extendCut(activeCut, press.x + scrollX(), press.y + scrollY());
        }
      }
      if (activeCut) extendCut(activeCut, x + scrollX(), y + scrollY());
    }
    if (!inside || !active) return;
    pointer.moved = true;
    if (config.smear > 0 || config.follow > 0) start();
  }

  function onPointerDown(event: Event) {
    if (!(event instanceof PointerEvent) || reducedMotion || event.button > 0) return;
    const [x, y, inside] = localPoint(event);
    if (!inside) return;
    const down: Press = {
      x,
      y,
      id: event.pointerId,
      at: performance.now(),
      native: event.target instanceof Element && event.target.closest(KEEP_NATIVE) !== null,
      held: null,
      timer: 0,
    };
    pointer.x = x;
    pointer.y = y;
    press = down;
    if (config.hold <= 0 || down.native) return;
    down.timer = window.setTimeout(() => {
      if (destroyed || press !== down || activeCut) return;
      down.held = openFront(down.x, down.y, config.hold, Infinity);
      down.held.until = time;
    }, 200);
  }

  function letGo() {
    if (!press) return;
    window.clearTimeout(press.timer);
    if (press.held) {
      press.held.held = false;
      press.held.closing = true;
      stir(config.linger + config.heal + 4);
      start();
    }
    press = null;
  }

  function onPointerUp(event: Event) {
    if (!(event instanceof PointerEvent) || !press || press.id !== event.pointerId) return;
    const { x: fromX, y: fromY, at, held, native: control } = press;
    letGo();
    if (activeCut) {
      finishCut(activeCut);
      activeCut = null;
      start();
      return;
    }
    const [x, y, inside] = localPoint(event);
    if (held || control || !inside || config.splatter <= 0) return;
    if (Math.hypot(x - fromX, y - fromY) > 7 || performance.now() - at > 600) return;
    const pace = performance.now() / 1000 - pointer.at < 0.12 ? Math.hypot(pointer.vx, pointer.vy) : 0;
    const bias = clamp((pace - 80) / 700, 0, 0.92);
    begin();
    burst(x + scrollX(), y + scrollY(), clamp(config.splatter, 0, 1), bias > 0 ? Math.atan2(pointer.vy, pointer.vx) : null, bias);
    start();
  }

  function onPointerCancel(event: Event) {
    if (event instanceof PointerEvent && press && press.id !== event.pointerId) return;
    letGo();
    if (activeCut) finishCut(activeCut);
    activeCut = null;
    pointer.seen = false;
  }

  function onSelectStart(event: Event) {
    if (!press || press.native || reducedMotion) return;
    if (config.cut > 0 || press.held) event.preventDefault();
    else window.clearTimeout(press.timer);
  }

  listener.addEventListener("pointermove", onPointerMove, { passive: true });
  listener.addEventListener("pointerdown", onPointerDown, { passive: true });
  listener.addEventListener("selectstart", onSelectStart);
  window.addEventListener("pointerup", onPointerUp, { passive: true });
  window.addEventListener("pointercancel", onPointerCancel, { passive: true });

  function syncTouch() {
    if (content) content.style.touchAction = config.cut > 0 ? "pan-y pinch-zoom" : "";
  }

  const timers = new Set<number>();

  syncTouch();
  syncDirection();
  syncSize();
  syncBleeding();
  syncLevel();
  syncDamage();

  const instance: BloodInstance = {
    setOptions(next) {
      next = resolveOptions(DEFAULTS, next);
      let changed = false;
      for (const [key, value] of Object.entries(next)) {
        if (typeof value === "function" || key === "onReady" || key === "onSettle") continue;
        const current = config[key as keyof BloodOptions];
        if (Array.isArray(value) ? value.join() !== String(current) : current !== value) changed = true;
      }
      if (next.onSettle !== undefined) config.onSettle = next.onSettle;
      if (!changed) return;
      const recolor = next.color !== undefined && next.color !== config.color;
      Object.assign(config, next);
      if (recolor) {
        material = buildMaterial(config.color);
        depthDirty = true;
      }
      layoutDirty = true;
      syncTouch();
      syncDirection();
      syncBleeding();
      syncLevel();
      syncDamage();
      if (active) stir(3);
      start();
    },
    bleed(x, y, { reach = config.hold || 260, duration = Infinity } = {}) {
      if (!destroyed) openFront(x, y, reach, duration);
    },
    heal() {
      if (destroyed) return;
      freshAt = -1e9;
      if (config.damage > 0) spared = config.damage;
      for (const cut of cuts) cut.closing ||= time;
      closeAll();
    },
    splatter(x, y, { power = config.splatter || 0.6, angle } = {}) {
      if (destroyed || reducedMotion) return;
      begin();
      burst(x + scrollX(), y + scrollY(), clamp(power, 0, 1), angle === undefined ? null : (angle * Math.PI) / 180, angle === undefined ? 0 : 0.85);
      start();
    },
    cut(points, { depth = config.cut || 0.6, duration = 0.32 } = {}) {
      if (destroyed || reducedMotion || points.length < 2) return;
      const cut = beginCut(clamp(depth, 0.05, 1));
      const began = performance.now();
      const total = Math.max(duration, 0.02) * 1000;
      let reached = 0;
      const travel = () => {
        const reach = clamp((performance.now() - began) / total, 0, 1) * (points.length - 1);
        for (let j = 0; j <= 8; j++) {
          const at = mix(reached, reach, j / 8);
          const i = Math.min(Math.floor(at), points.length - 2);
          extendCut(cut, curve(points, i, at - i, 0) + scrollX(), curve(points, i, at - i, 1) + scrollY());
        }
        reached = reach;
        if (reach >= points.length - 1) {
          finishCut(cut);
          return;
        }
        const id = window.setTimeout(() => {
          timers.delete(id);
          if (!destroyed) travel();
        }, 14);
        timers.add(id);
      };
      travel();
      start();
    },
    transition: (update, { duration = 2.2 } = {}) => changePage(update, clamp(duration, 0.6, 8)),
    clear() {
      if (destroyed) return;
      owned = null;
      spared = -1;
      finish();
      syncBleeding();
      syncLevel();
      syncDamage();
    },
    resize() {
      syncSize();
      start();
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      cancelAnimationFrame(raf);
      for (const id of timers) window.clearTimeout(id);
      if (press) window.clearTimeout(press.timer);
      themes.disconnect();
      root.removeEventListener("load", onLoad, true);
      motionQuery.removeEventListener("change", onMotionChange);
      rects.destroy();
      listener.removeEventListener("pointermove", onPointerMove);
      listener.removeEventListener("pointerdown", onPointerDown);
      listener.removeEventListener("selectstart", onSelectStart);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("pointercancel", onPointerCancel);
      if (content) content.style.touchAction = "";
      observer.disconnect();
      intersection.disconnect();
      document.removeEventListener("visibilitychange", syncVisibility);
      scroller?.removeEventListener("scroll", start);
      gfx.destroy();
      if (native) paintable!.onpaint = null;
    },
  };
  config.onReady?.(instance);
  return instance;
}

const WIDTHS: Record<string, number> = {};
for (const [width, names] of [
  [2, "uBase uDown uFall uField uFrom uGaze uGrid uMove uOrigin uReach uSea uSeed uShift uSlide uSpan uStep uTileUv uView"],
  [3, "uDeepest uFloor uPaper uShallow"],
  [4, "uAbsorbA uAbsorbB uAbsorbC uBlank uBrush uForce uPick uPlace uPoke uRing uStays uTouch uCrop"],
  [16, "uHits"],
  [32, "uFronts"],
  [256, "uPoints"],
] as const) {
  for (const name of names.split(" ")) WIDTHS[name] = width;
}

interface Field {
  name: string;
  at: number;
  width: number;
}

function assemble(code: string) {
  const fields: Field[] = [];
  let floats = 0;
  for (const [, name] of code.matchAll(/\bu\.(u[A-Z]\w*)/g)) {
    if (fields.some((field) => field.name === name)) continue;
    const width = WIDTHS[name] ?? 1;
    const align = width < 3 ? width : 4;
    const at = Math.ceil(floats / align) * align;
    fields.push({ name, at, width });
    floats = at + width;
  }
  const planes = [...new Set(Array.from(code.matchAll(/[^.\w](u[A-Z]\w*)/g), (match) => match[1]))];
  const typeOf = (width: number) => (width > 4 ? `array<vec4f, ${width / 4}>` : width > 1 ? `vec${width}f` : "f32");
  const text = `${code.includes("fwidth") ? "diagnostic(off, derivative_uniformity);\n\n" : ""}struct Values {
${fields.map(({ name, width }) => `  ${name}: ${typeOf(width)},`).join("\n")}
}

@group(0) @binding(0) var<uniform> u: Values;
@group(1) @binding(0) var clamped: sampler;
@group(1) @binding(1) var looped: sampler;
@group(1) @binding(2) var<storage, read> boxes: array<vec4f>;
${planes.map((name, i) => `@group(1) @binding(${i + 3}) var ${name}: texture_2d<f32>;`).join("\n")}
${READ}${code}`;
  return { text, fields, planes, bytes: Math.ceil(floats / 4) * 16 };
}

const FORMATS: Record<PlaneFormat, GPUTextureFormat> = { full: "rgba32float", half: "rgba16float", byte: "rgba8unorm" };
const WRITES: Record<PlaneFormat | "screen", string[]> = {
  full: ["shift", "regrid", "apply", "drip", "finger", "melt"],
  half: ["depth", "shift", "regrid", "soft", "ink", "feather", "flux", "smooth", "bank", "drift", "tear", "lean", "mass", "skin", "edge", "broad", "tint", "gleam", "halo", "wave", "emit", "trail"],
  byte: ["crop", "scout", "near", "tiles", "grow", "grain"],
  screen: ["copy", "light", "bead", "lake", "film"],
};
const NOTHING: Quad = [0, 0, 0, 0];
const MOST = { src: "one", dst: "one", op: "max" } as const;
const BOXES = (MAX_EMIT + MAX_BEADS * 2) * QUAD;

interface GpuPlane extends Plane {
  options: PlaneOptions;
  target: Target | null;
  shot: Texture | null;
  stale: boolean;
}

interface Program {
  draw: Draw;
  planes: string[];
  bound: (Target | Texture | null)[];
  slot: UniformSlot<Inputs>;
}

interface Job {
  program: Program | null;
  to: GpuPlane | null;
  clear: Quad | false;
  planes: GpuPlane[];
  offset: number;
  vertices: number;
  instances: number;
  first: number;
  area?: Quad;
}

let sharedGpu: Promise<Gpu> | null = null;
const gpuLost = new Set<(device: Gpu) => void>();

function acquireGpu(): Promise<Gpu> {
  sharedGpu ??= gpuInit().then(
    (device) => {
      void device.gpu.lost.then(() => {
        sharedGpu = null;
        for (const listener of [...gpuLost]) listener(device);
      });
      return device;
    },
    (error) => {
      sharedGpu = null;
      throw error;
    },
  );
  return sharedGpu;
}

function free(value: Target | StorageBuffer | null) {
  (value as unknown as { destroy?: () => void } | null)?.destroy?.();
}

function createGpu(output: HTMLCanvasElement, ready: () => void): Gfx | null {
  let state: "waiting" | "live" | "still" = "waiting";
  let gone = false;
  let device: Gpu | null = null;
  let view: Surface | null = null;
  let pool: UniformPool | null = null;
  let boxes: StorageBuffer | null = null;
  let boxed = 0;
  let tiles: GpuPlane | null = null;
  let jobs: Job[] = [];
  let queued = false;
  const boxData = new Float32Array(BOXES);
  const planes: GpuPlane[] = [];
  const programs = new Map<string, Program>();

  function release() {
    if (device) gpuLost.delete(onLost);
    jobs = [];
    programs.clear();
    for (const plane of planes) {
      free(plane.target);
      plane.shot?.destroy();
      plane.target = null;
      plane.shot = null;
    }
    free(boxes);
    pool?.dispose();
    view?.dispose();
    boxes = null;
    pool = null;
    view = null;
    device = null;
  }

  function fail(error: unknown) {
    if (state === "still") return;
    state = "still";
    release();
    console.error("Blood: WebGPU rendering stopped.", error);
  }

  function onLost(lost: Gpu) {
    if (lost !== device) return;
    state = "still";
    release();
  }

  async function prepare(gpu: Gpu) {
    if (gone) return;
    device = gpu;
    gpuLost.add(onLost);
    const screen = gpuSurface(gpu, output, {
      size: [Math.max(output.width, 1), Math.max(output.height, 1)],
      autoResize: false,
      alphaMode: "premultiplied",
      clearColor: [0, 0, 0, 0],
      label: "blood",
    });
    view = screen;
    const memory = new UniformPool(gpu.device, { capacityBytes: 1 << 18 });
    pool = memory;
    boxes = gpuStorage(gpu, BOXES * 4, "read");
    const floats = new Float32Array(memory.cpuMirror);
    const filter = { magFilter: "linear", minFilter: "linear" } as const;
    const clamped = gpuSampler(gpu, { ...filter, addressModeU: "clamp-to-edge", addressModeV: "clamp-to-edge" });
    const looped = gpuSampler(gpu, { ...filter, addressModeU: "repeat", addressModeV: "repeat" });

    const add = (name: string, code: string, blend?: DrawOptions["blend"]) => {
      const { text, fields, planes: names, bytes } = assemble(code);
      const item = gpuDraw(gpu, { shader: text, blend, label: `blood.${name}` });
      const slot = memory.alloc<Inputs>({
        size: bytes,
        bindGroupLayout: item.layout(0, { dynamicOffsets: true }),
        encode(inputs, _bytes, offset) {
          for (const { name: key, at, width } of fields) {
            const value = inputs[key] as Value | undefined;
            const start = offset / 4 + at;
            if (typeof value === "number") floats[start] = value;
            else if (value) floats.set(value, start);
            else floats.fill(0, start, start + width);
          }
        },
      });
      item.group(0, slot.bindGroup);
      item.set({ clamped, looped, boxes: boxes! });
      programs.set(name, { draw: item, planes: names, bound: names.map(() => null), slot });
    };
    for (const [name, code] of Object.entries(SHADERS)) {
      add(name, (TILED.has(name) ? TILE_VERT : SCREEN_VERT) + code, name === "lake" || name === "film" ? "premultiplied" : undefined);
    }
    for (const [name, code] of Object.entries(QUADS)) {
      add(name, code, name === "bead" ? "premultiplied" : { color: MOST, alpha: MOST });
    }
    const compiled = Object.entries(WRITES).flatMap(([kind, names]) => {
      const format = kind === "screen" ? screen.format : FORMATS[kind as PlaneFormat];
      return names.map((name) => programs.get(name)!.draw.compile({ colors: [format] }));
    });
    await Promise.all(compiled);
    if (gone || device !== gpu) return;
    state = "live";
    ready();
  }

  acquireGpu()
    .then(prepare)
    .catch((error) => {
      if (!gone) fail(error);
    });

  function targetOf(plane: GpuPlane) {
    plane.target ??= gpuTarget(device!, {
      size: [plane.width, plane.height],
      format: FORMATS[plane.options.format],
      label: "blood.plane",
    });
    return plane.target;
  }

  function encode(pass: FramePass, job: Job) {
    const { program } = job;
    if (!program) return;
    program.planes.forEach((name, i) => {
      const value = job.planes[i].shot ?? targetOf(job.planes[i]);
      if (program.bound[i] === value) return;
      program.draw.set({ [name]: value });
      program.bound[i] = value;
    });
    pass.draw(program.draw, {
      vertices: job.vertices,
      instances: job.instances,
      firstInstance: job.first,
      offsets: { 0: [job.offset] },
    });
  }

  function flush() {
    if (jobs.length === 0 || state !== "live") return;
    const list = jobs;
    jobs = [];
    try {
      pool!.endFrame();
      if (boxed > 0) boxes!.write(boxData.subarray(0, boxed));
      gpuFrame(device!, (f) => {
        for (let i = 0; i < list.length; ) {
          const { to, clear, area } = list[i];
          f.pass({ target: to ? targetOf(to) : view!, clear, scissor: area }, (pass) => {
            do encode(pass, list[i++]);
            while (i < list.length && list[i].to === to && !list[i].clear && !list[i].area && !area);
          });
        }
      });
      pool!.beginFrame(0);
      boxed = 0;
    } catch (error) {
      fail(error);
    }
  }

  function add(job: Job) {
    jobs.push(job);
    if (queued) return;
    queued = true;
    queueMicrotask(() => {
      queued = false;
      flush();
    });
  }

  function blank(to: GpuPlane | null) {
    add({ program: null, to, clear: to?.options.clear ?? NOTHING, planes: [], offset: 0, vertices: 0, instances: 0, first: 0 });
  }

  function placeOf(inputs: Inputs): Value {
    if (inputs.uPlace) return inputs.uPlace as Value;
    const span = inputs.uSpan as number[];
    const shift = (inputs.uShift as number[] | undefined) ?? [0, 0];
    const size = (inputs.uView as number[] | undefined) ?? span;
    return [(span[0] / size[0]) * 2, (span[1] / size[1]) * -2, (shift[0] / size[0]) * 2 - 1, 1 - (shift[1] / size[1]) * 2];
  }

  function record(name: string, to: GpuPlane | null, inputs: Inputs, vertices: number, instances: number, first: number, area?: Quad) {
    if (pool!.usedBytes + 4096 > pool!.capacityBytes) flush();
    if (state !== "live") return;
    const program = programs.get(name)!;
    const sources = program.planes.map((key) => {
      const plane = inputs[key] as GpuPlane;
      if (plane.stale && !plane.shot) {
        plane.stale = false;
        blank(plane);
      }
      return plane;
    });
    const covers = vertices === 3 && !area;
    const clear = to && (to.stale || covers) ? (to.options.clear ?? NOTHING) : false;
    if (to) to.stale = false;
    const offset = program.slot.push({ ...inputs, uPlace: to ? [2, -2, -1, 1] : placeOf(inputs) });
    add({ program, to, clear, planes: sources, offset, vertices, instances, first, area });
  }

  return {
    state: () => state,
    ratio: () => getCanvasPixelRatio(output),
    resize(width, height) {
      if (view) {
        view.resize([width, height]);
        return;
      }
      if (output.width !== width) output.width = width;
      if (output.height !== height) output.height = height;
    },
    plane(options) {
      const value: GpuPlane = { width: 1, height: 1, options, target: null, shot: null, stale: true };
      planes.push(value);
      return value;
    },
    fit(plane, width, height) {
      if (plane.width === width && plane.height === height) return false;
      flush();
      const value = plane as GpuPlane;
      value.shot?.destroy();
      value.shot = null;
      value.width = width;
      value.height = height;
      value.target?.resize([width, height]);
      value.stale = true;
      return true;
    },
    wipe(plane) {
      (plane as GpuPlane).stale = true;
    },
    send(plane, canvas) {
      const { width, height } = canvas;
      if (state !== "live" || width < 1 || height < 1) return false;
      flush();
      const value = plane as GpuPlane;
      try {
        if (!value.shot || value.width !== width || value.height !== height) {
          value.shot?.destroy();
          value.shot = device!.device.createTexture({
            size: [width, height],
            format: "rgba8unorm",
            usage: ["texture_binding", "copy_dst", "render_attachment"],
            label: "blood.shot",
          });
          value.width = width;
          value.height = height;
        }
        device!.gpu.queue.copyExternalImageToTexture({ source: canvas }, { texture: value.shot.gpu, premultipliedAlpha: true }, [width, height]);
      } catch {
        return false;
      }
      return true;
    },
    begin() {
      if (state === "live") blank(null);
    },
    pass(name, to, inputs, pick, area) {
      if (state !== "live") return;
      if (name === "grow") tiles = to as GpuPlane;
      if (!pick) {
        record(name, to as GpuPlane | null, inputs, 3, 1, 0, area);
        return;
      }
      if (!tiles) return;
      const grid = inputs.uGrid as number[];
      record(name, to as GpuPlane | null, { ...inputs, uTiles: tiles, uTileUv: [TILE / grid[0], TILE / grid[1]], uPick: pick }, 6 * tiles.width * tiles.height, 1, 0);
    },
    quads(name, to, data, count, inputs) {
      if (count === 0 || state !== "live") return;
      let first = 0;
      if (data) {
        const size = count * QUAD;
        if (boxed + size > BOXES) flush();
        boxData.set(data.subarray(0, size), boxed);
        first = boxed / QUAD;
        boxed += size;
      }
      if (data) record(name, to as GpuPlane | null, inputs, 6, count, first);
      else record(name, to as GpuPlane | null, inputs, 6 * count, 1, 0);
    },
    end: flush,
    destroy() {
      gone = true;
      release();
    },
  };
}

export function supportsWebGPU(): boolean {
  return typeof navigator !== "undefined" && Boolean(navigator.gpu);
}

export function createBlood(elements: BloodElements, options: BloodOptions = {}): BloodInstance | null {
  if (typeof window === "undefined" || !supportsWebGPU()) return null;
  return createBloodEngine(elements, options, createGpu);
}
