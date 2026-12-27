import { getCanvasPixelRatio, createCanvasResizeObserver } from "../canvas-viewport";
import { isHtmlInCanvasBlocked, prepareHtmlInCanvas, drawHtmlInCanvas } from "../html-in-canvas";
import { createRectCache } from "../rect-cache";
import { resolveOptions } from "../options";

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

const NOISE = `
float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
    mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}
`;

const NEAR = `
uniform sampler2D uNear;

vec4 nearAt(ivec2 p) {
  return texelFetch(uNear, p / 4, 0);
}
`;

const SITES = `
uniform vec2 uBase;
uniform vec2 uFrom;
uniform float uSite;

vec4 luckOf(vec2 key) {
  return vec4(hash(key), hash(key + 17.3), hash(key + 41.7), hash(key + 71.9));
}

vec2 homeOf(vec2 key) {
  return (key + 0.5 + 0.8 * (vec2(hash(key), hash(key + 17.3)) - 0.5)) * uSite - uFrom;
}
`;

const LINEAR = `
vec3 linear(vec3 c) {
  return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(vec3(0.04045), c));
}
`;

const TONES = `${LINEAR}
vec3 display(vec3 c) {
  vec3 x = clamp(c, 0.0, 1.0);
  return mix(12.92 * x, 1.055 * pow(x, vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), x));
}

float luma(vec3 c) {
  return dot(c, vec3(0.2126, 0.7152, 0.0722));
}

float depthOf(float y) {
  return texture(uDepth, vec2(sqrt(clamp(y, 0.0, 1.0)) * 0.998046875 + 0.0009765625, 0.5)).r;
}
`;

const DEPTH_FRAG = `
uniform vec4 uAbsorbA;
uniform vec4 uAbsorbB;
uniform vec4 uAbsorbC;

float glow(float d) {
  vec3 a = uAbsorbA.rgb * exp(-uAbsorbB.rgb * d) + (1.0 - uAbsorbA.rgb) * exp(-uAbsorbC.rgb * d);
  vec3 rest = vec3(uAbsorbA.a, uAbsorbB.a, uAbsorbC.a);
  return dot(rest + (1.0 - rest) * a, vec3(0.2126, 0.7152, 0.0722));
}

void main() {
  float root = floor(gl_FragCoord.x) / 1023.0;
  float want = root * root;
  float low = 0.0;
  float high = 2.6;
  for (int i = 0; i < 24; i++) {
    float middle = (low + high) * 0.5;
    if (glow(middle) > want) low = middle;
    else high = middle;
  }
  outColor = vec4((low + high) * 0.5, 0.0, 0.0, 1.0);
}
`;

const BEAT = `
uniform vec4 uRing;
uniform float uBulge;

vec2 beatAt(vec2 at) {
  if (uBulge + abs(uRing.y) + abs(uRing.w) < 0.00001) return vec2(0.0);
  vec2 q = at - 0.5 * uView;
  float span = 0.5 * length(uView);
  float far = length(q);
  float r = far / span + 0.09 * (noise(q * 0.0045 + 40.0) - 0.5);
  float a = (r - uRing.x) / 0.15;
  float b = (r - uRing.z) / 0.15;
  vec2 rim = smoothstep(vec2(0.0), vec2(90.0), min(at, uView - at));
  float push = (uRing.y * a * exp(-a * a) + uRing.w * b * exp(-b * b)) * rim.x * rim.y;
  float lens = max(1.15 - 0.95 * (far / span) * (far / span), 0.0);
  return q / max(far, 1.0) * push - q * uBulge * lens;
}

vec3 pageAt(sampler2D image, vec2 at, vec2 moved) {
  vec3 shown = textureLod(image, at / uView, 0.0).rgb;
  if (dot(moved, moved) < 0.04) return shown;
  vec2 fringe = moved * 0.11 * smoothstep(0.15, 0.8, length(at - 0.5 * uView) / length(0.5 * uView));
  return vec3(textureLod(image, (at + fringe) / uView, 0.0).r, shown.g, textureLod(image, (at - fringe) / uView, 0.0).b);
}
`;

const COPY_FRAG = `
uniform sampler2D uPage;
uniform vec2 uView;
${NOISE}${BEAT}
void main() {
  vec2 at = vUv * uView;
  vec2 moved = beatAt(at);
  outColor = vec4(pageAt(uPage, at + moved, moved), 1.0);
}
`;

const CROP_FRAG = `
uniform sampler2D uImage;
uniform vec4 uCrop;

void main() {
  outColor = texture(uImage, vUv * uCrop.xy + uCrop.zw);
}
`;

const REGRID_FRAG = `
uniform sampler2D uImage;
uniform vec2 uMove;
uniform float uScale;

void main() {
  ivec2 lim = textureSize(uImage, 0) - 1;
  vec2 g = gl_FragCoord.xy * uScale + uMove - 0.5;
  ivec2 p = ivec2(floor(g));
  vec2 f = g - floor(g);
  vec4 top = mix(texelFetch(uImage, clamp(p, ivec2(0), lim), 0), texelFetch(uImage, clamp(p + ivec2(1, 0), ivec2(0), lim), 0), f.x);
  vec4 low = mix(texelFetch(uImage, clamp(p + ivec2(0, 1), ivec2(0), lim), 0), texelFetch(uImage, clamp(p + 1, ivec2(0), lim), 0), f.x);
  outColor = mix(top, low, f.y);
}
`;

const SHIFT_FRAG = `
uniform sampler2D uImage;
uniform vec2 uMove;
uniform vec4 uBlank;
uniform vec4 uStays;

void main() {
  ivec2 size = textureSize(uImage, 0);
  ivec2 p = ivec2(gl_FragCoord.xy) + ivec2(uMove);
  bool inside = p.x >= 0 && p.y >= 0 && p.x < size.x && p.y < size.y;
  outColor = mix(inside ? texelFetch(uImage, p, 0) : uBlank, texelFetch(uImage, ivec2(gl_FragCoord.xy), 0), uStays);
}
`;

const INK_FRAG = `
uniform sampler2D uPage;
uniform sampler2D uTone;
uniform sampler2D uZone;
uniform sampler2D uDepth;
uniform vec2 uView;
uniform vec2 uShift;
uniform vec2 uFrom;
uniform float uCell;
uniform float uText;
uniform float uImages;
uniform float uBare;
uniform float uKeep;
${NOISE}${TONES}
void main() {
  vec4 zone = texture(uZone, vUv);
  vec4 tone = texture(uTone, vUv);
  float picture = step(0.08, zone.b);
  float text = step(0.25, zone.g) * step(0.3, tone.a) * (1.0 - picture);
  float low = smoothstep(0.3, 1.0, zone.g);
  vec3 paper = linear(tone.rgb / max(tone.a, 0.01));
  float ground = luma(paper);
  float mass = 0.0;
  float depth = 0.0;
  float spread = picture > 0.5 ? 9.0 : uCell;
  float expose = exp2(zone.g * 6.0 - 3.5);
  for (int j = 0; j < 4; j++) {
    for (int i = 0; i < 4; i++) {
      vec2 at = gl_FragCoord.xy * uCell + (vec2(float(i), float(j)) - 1.5) * 0.25 * spread + uShift;
      if (at.x < 0.0 || at.y < 0.0 || at.x > uView.x || at.y > uView.y) continue;
      float y = luma(linear(texture(uPage, at / uView).rgb));
      float deep = 0.0;
      if (picture > 0.5) {
        deep = clamp(log(0.112 / max(y * expose, 0.0008)) / 2.97, 0.0, 1.6);
      } else if (text > 0.5) {
        deep = ground > 0.18 ? min(depthOf(y / ground), 1.6) : 1.2 * clamp((y - ground) / (1.0 - ground), 0.0, 1.0);
      }
      mass += picture > 0.5 ? 9.0 * smoothstep(0.10, 0.95, deep) : 9.0 * (1.0 - exp(-deep / 0.45));
      depth += deep;
    }
  }
  vec2 q = gl_FragCoord.xy * uCell + uFrom;
  float inset = clamp((zone.b - 0.11) / 0.84, 0.0, 1.0);
  float shore = 1.15 * smoothstep(0.22, 0.86, noise(q * 0.0072 + 7.0)) + 0.24 * noise(q * 0.031 + 2.0) - 0.08;
  mass *= mix(1.0, smoothstep(shore, shore + 0.3, inset), picture);
  mass *= mix(1.0, 0.3 + 1.4 * noise(q * vec2(0.027, 0.015) + 3.0) * (0.5 + noise(q * vec2(0.09, 0.045) + 13.0)), picture);
  mass *= mix(1.0, smoothstep(0.30, 0.54, 0.68 * noise(q * vec2(0.0125, 0.0095) + 19.0) + 0.32 * noise(q * 0.031 + 3.0)), picture);
  float least = mix(clamp(4.0 * uKeep / max(depth / 16.0, 0.0001), 0.0, 1.0), uBare, picture);
  outColor = vec4(mass / 16.0 * mix(uText * low, uImages, picture), least, max(picture, step(0.3, zone.r) * 0.5), 0.0);
}
`;

const FEATHER_FRAG = `
uniform sampler2D uImage;
uniform sampler2D uInk;
uniform float uFirst;
uniform float uCell;

void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  ivec2 lim = textureSize(uImage, 0) - 1;
  vec4 ink = texelFetch(uInk, p, 0);
  float wide = 11.0 / uCell;
  float sum = 0.0;
  float total = 0.0;
  for (int i = -7; i <= 7; i++) {
    float x = float(i);
    float k = exp(-x * x / (2.0 * wide * wide));
    vec4 s = texelFetch(uImage, clamp(p + (uFirst > 0.5 ? ivec2(i, 0) : ivec2(0, i)), ivec2(0), lim), 0);
    sum += k * (uFirst > 0.5 ? s.r * step(0.9, s.b) : s.r);
    total += k;
  }
  sum /= total;
  if (uFirst > 0.5) outColor = vec4(sum, 0.0, 0.0, 0.0);
  else outColor = vec4(ink.b > 0.9 ? sum * 1.75 * smoothstep(0.22, 0.7, sum) : ink.r, ink.gba);
}
`;

const FLUX_FRAG = `${NEAR}
uniform sampler2D uState;
uniform float uTension;
uniform float uCap;
uniform float uRest;
uniform float uWet;

vec4 at(ivec2 p) {
  return texelFetch(uState, clamp(p, ivec2(0), textureSize(uState, 0) - 1), 0);
}

float cling(vec4 s) {
  float r = uRest / max(s.r, uRest * 0.7);
  return uWet * smoothstep(0.35, 0.8, s.a) * r * r * r;
}

float ease(float a, float b) {
  float x = clamp(a - uRest * 0.8, 0.0, uCap);
  float y = clamp(b - uRest * 0.8, 0.0, uCap);
  return 2.0 * x * x * y * y / (3.0 * (x + y) + 0.00001);
}

void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  if (nearAt(p).r < 0.5) {
    outColor = vec4(0.0);
    return;
  }
  ivec2 lim = textureSize(uState, 0) - 1;
  vec4 c = at(p);
  vec4 e = at(p + ivec2(1, 0));
  vec4 d = at(p + ivec2(0, 1));
  float w = at(p - ivec2(1, 0)).r;
  float t = at(p - ivec2(0, 1)).r;
  float ed = at(p + ivec2(1, 1)).r;
  float et = at(p + ivec2(1, -1)).r;
  float wd = at(p + ivec2(-1, 1)).r;
  float wt = at(p - ivec2(1, 1)).r;
  float ee = at(p + ivec2(2, 0)).r;
  float eed = at(p + ivec2(2, 1)).r;
  float eet = at(p + ivec2(2, -1)).r;
  float dd = at(p + ivec2(0, 2)).r;
  float dde = at(p + ivec2(1, 2)).r;
  float ddw = at(p + ivec2(-1, 2)).r;
  float pc = -uTension * (4.0 * (e.r + w + d.r + t) + ed + et + wd + wt - 20.0 * c.r) - cling(c);
  float pe = -uTension * (4.0 * (ee + c.r + ed + et) + eed + eet + d.r + t - 20.0 * e.r) - cling(e);
  float pd = -uTension * (4.0 * (ed + wd + dd + c.r) + dde + ddw + e.r + w - 20.0 * d.r) - cling(d);
  float x = p.x >= lim.x ? 0.0 : ease(c.r, e.r) * (pc - pe);
  float y = p.y >= lim.y ? 0.0 : ease(c.r, d.r) * (pc - pd);
  outColor = vec4(x, y, 0.0, 0.0);
}
`;

const SMOOTH_FRAG = `${NEAR}
uniform sampler2D uFlux;
uniform vec2 uStep;
uniform float uSigma;

float bell(float x, float reach) {
  float t = x / (reach + 1.0);
  return exp(-x * x / (2.0 * uSigma * uSigma)) * max(1.0 - t * t, 0.0);
}

void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  if (nearAt(p).r < 0.5) {
    outColor = vec4(0.0);
    return;
  }
  float reach = ceil(uSigma * 3.6);
  vec2 sum = texture(uFlux, vUv).rg;
  float total = 1.0;
  for (int i = 0; i < 8; i++) {
    float near = float(i) * 2.0 + 1.0;
    if (near > reach) break;
    float a = bell(near, reach);
    float b = bell(near + 1.0, reach);
    float weight = a + b;
    vec2 off = uStep * (near + b / weight);
    sum += weight * (texture(uFlux, vUv + off).rg + texture(uFlux, vUv - off).rg);
    total += 2.0 * weight;
  }
  outColor = vec4(sum / total, 0.0, 0.0);
}
`;

const STIR = `
uniform vec4 uHits[4];
uniform vec4 uForce;

vec2 stirAt(vec2 p) {
  vec2 sum = vec2(0.0);
  for (int i = 0; i < 4; i++) {
    float power = uForce[i];
    if (power > 0.0) {
      vec2 d = p - uHits[i].xy;
      float r = length(d);
      float reach = 40.0 + 70.0 * power;
      sum += d / max(r, 1.0) * power * 900.0 * exp(-uHits[i].z * 11.0) * exp(-r * r / (reach * reach)) * min(r * 0.08, 1.0);
    }
  }
  return sum;
}
`;

const BANK_FRAG = `
uniform sampler2D uState;
uniform vec2 uFall;
uniform vec2 uDown;
uniform vec2 uFrom;
uniform float uCell;
uniform float uHold;
uniform float uVein;
${NOISE}
${NEAR}
float vein(vec2 a) {
  return noise(vec2(a.x * 0.040 + 1.7 * noise(a * 0.011), a.y * 0.0052)) + 0.5 * noise(vec2(a.x * 0.105 + 9.0, a.y * 0.013));
}

float at(ivec2 p) {
  return texelFetch(uState, clamp(p, ivec2(0), textureSize(uState, 0) - 1), 0).a;
}

void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  if (nearAt(p).b < 0.5) {
    outColor = vec4(0.0);
    return;
  }
  float e = at(p + ivec2(1, 0));
  float w = at(p - ivec2(1, 0));
  float d = at(p + ivec2(0, 1));
  float t = at(p - ivec2(0, 1));
  float ed = at(p + ivec2(1, 1));
  float et = at(p + ivec2(1, -1));
  float wd = at(p + ivec2(-1, 1));
  float wt = at(p - ivec2(1, 1));
  float c = at(p);
  vec2 slope = vec2(2.0 * (e - w) + ed + et - wd - wt, 2.0 * (d - t) + ed + wd - et - wt) / 8.0;
  float steep = length(slope);
  vec2 out2 = -slope / max(steep, 0.0001);
  float edge = smoothstep(0.03, 0.12, steep) * (1.0 - smoothstep(0.75, 1.0, c));
  float hang = 0.0;
  if (uHold > 0.0 && dot(uFall, uDown) > 0.0) {
    for (int i = 1; i <= 6; i++) {
      float k = float(i) * 1.5;
      hang = max(hang, (1.0 - smoothstep(0.3, 0.6, at(p + ivec2(floor(uDown * k + 0.5))))) * (1.0 - (k - 1.5) / 9.5));
    }
  }
  vec2 side = vec2(uDown.y, -uDown.x);
  vec2 q = gl_FragCoord.xy * uCell + uFrom;
  vec2 a = vec2(dot(q, side), dot(q, uDown));
  float lean = clamp((vein(a + vec2(5.0, 0.0)) - vein(a - vec2(5.0, 0.0))) * uVein, -0.7, 0.7);
  vec2 fall = uFall * (0.7 + 0.4 * vein(a)) + side * dot(uFall, uDown) * lean;
  outColor = vec4(fall - out2 * max(dot(fall, out2), 0.0) * edge, smoothstep(0.3, 0.55, c), uHold * hang * hang * (3.0 - 2.0 * hang));
}
`;

const APPLY_FRAG = `
uniform sampler2D uState;
uniform sampler2D uFlux;
uniform sampler2D uBank;
uniform float uRest;
uniform float uRate;
uniform float uDeep;
uniform float uLevel;
uniform float uSlip;
uniform float uCell;
uniform float uStir;
uniform vec2 uFall;
${NEAR}${STIR}
vec4 at(ivec2 p) {
  return texelFetch(uState, clamp(p, ivec2(0), textureSize(uState, 0) - 1), 0);
}

vec4 bankAt(ivec2 p) {
  return texelFetch(uBank, clamp(p, ivec2(0), textureSize(uBank, 0) - 1), 0);
}

float sink(float h, float hold) {
  float x = max(h - uRest * 1.02 - hold, 0.0);
  float k = min(x, uDeep);
  return (k * k / 3.0 + uSlip * k / (k + 1.0)) * x;
}

float carry(float h) {
  float x = max(h - uRest * 1.02, 0.0);
  return x * smoothstep(0.0, 2.0, x);
}

float face(float q, float pull, float push, float a, float b, vec4 near, vec4 next) {
  float gate = min(near.z, next.z);
  float fall = pull > 0.0 ? sink(a, near.w) : sink(b, next.w);
  float ride = push > 0.0 ? carry(a) : carry(b);
  float thin = max(min(a, b) - uRest, 0.0);
  float f = gate * (q + uRate * (pull * fall + push * ride) + min(uLevel * thin * thin * thin, 0.11) * (a - b));
  float most = f * pull > 0.0 ? mix(0.16, 0.42, min(abs(pull) / max(length(uFall), 0.0001), 1.0)) : 0.16;
  return clamp(f, -most * max(b - uRest * 0.7, 0.0), most * max(a - uRest * 0.7, 0.0));
}

float spill(float pull, float h) {
  return clamp(uRate * max(pull, 0.0) * sink(h, 0.0), 0.0, 0.42 * max(h - uRest * 0.7, 0.0));
}

void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  ivec2 lim = textureSize(uState, 0) - 1;
  vec4 s = texelFetch(uState, p, 0);
  if (nearAt(p).b < 0.5) {
    outColor = s;
    return;
  }
  float h = s.r;
  vec2 q = texelFetch(uFlux, p, 0).rg;
  float qw = texelFetch(uFlux, max(p - ivec2(1, 0), ivec2(0)), 0).r;
  float qt = texelFetch(uFlux, max(p - ivec2(0, 1), ivec2(0)), 0).g;
  vec4 c = bankAt(p);
  vec4 e = bankAt(p + ivec2(1, 0));
  vec4 w = bankAt(p - ivec2(1, 0));
  vec4 d = bankAt(p + ivec2(0, 1));
  vec4 t = bankAt(p - ivec2(0, 1));
  vec4 push = vec4(0.0);
  if (uStir > 0.5) {
    vec2 m = gl_FragCoord.xy * uCell;
    push = vec4(
      stirAt(m + vec2(0.5 * uCell, 0.0)).x,
      stirAt(m - vec2(0.5 * uCell, 0.0)).x,
      stirAt(m + vec2(0.0, 0.5 * uCell)).y,
      stirAt(m - vec2(0.0, 0.5 * uCell)).y
    );
  }
  float fe = p.x >= lim.x ? spill(uFall.x, h) : face(q.x, 0.5 * (c.x + e.x), push.x, h, at(p + ivec2(1, 0)).r, c, e);
  float fw = p.x <= 0 ? -spill(-uFall.x, h) : face(qw, 0.5 * (w.x + c.x), push.y, at(p - ivec2(1, 0)).r, h, w, c);
  float fd = p.y >= lim.y ? spill(uFall.y, h) : face(q.y, 0.5 * (c.y + d.y), push.z, h, at(p + ivec2(0, 1)).r, c, d);
  float ft = p.y <= 0 ? -spill(-uFall.y, h) : face(qt, 0.5 * (t.y + c.y), push.w, at(p - ivec2(0, 1)).r, h, t, c);
  outColor = vec4(h - fe + fw - fd + ft, s.gba);
}
`;

const DRIP_FRAG = `
uniform sampler2D uDrips;
uniform sampler2D uState;
uniform sampler2D uInk;
uniform float uCell;
uniform float uRest;
uniform float uDt;
uniform float uDrop;
uniform float uNeed;
uniform float uCling;
uniform float uHaste;
uniform vec2 uDown;
${NOISE}${SITES}
vec4 look(vec2 p) {
  return texelFetch(uState, clamp(ivec2(p / uCell), ivec2(0), textureSize(uState, 0) - 1), 0);
}

float filmAt(vec2 p) {
  return max(look(p).r - uRest, 0.0);
}

void main() {
  vec4 d = texelFetch(uDrips, ivec2(gl_FragCoord.xy), 0);
  vec2 key = floor(gl_FragCoord.xy) + uBase;
  vec4 luck = luckOf(key);
  vec2 home = homeOf(key);
  vec2 side = vec2(-uDown.y, uDown.x);
  vec2 size = vec2(textureSize(uState, 0)) * uCell;
  if (d.z <= 0.0) {
    vec4 here = look(home);
    if (d.z < 0.0) {
      outColor = here.a < 0.1 ? vec4(0.0) : d;
      return;
    }
    float wet = max(look(home + uDown * 13.0).a, look(home + uDown * 24.0).a);
    float inside = step(0.0, home.x) * step(0.0, home.y) * step(home.x, size.x) * step(home.y, size.y);
    float ready = inside * step(0.6, here.a) * step(wet, 0.1);
    float need = uNeed + 4.0 * luck.z * luck.z;
    if (ready > 0.0) {
      float gap = mix(16.0, 170.0, luck.y * luck.y);
      ivec2 lim = textureSize(uDrips, 0) - 1;
      for (int j = -3; j <= 3; j++) {
        for (int i = -7; i <= 7; i++) {
          ivec2 id = ivec2(gl_FragCoord.xy) + ivec2(i, j);
          if (id.x < 0 || id.y < 0 || id.x > lim.x || id.y > lim.y || (i == 0 && j == 0)) continue;
          vec4 other = texelFetch(uDrips, id, 0);
          if (other.z == 0.0) continue;
          float away = abs(dot(homeOf(key + vec2(float(i), float(j))) - home, side));
          need += 5.0 * (1.0 - smoothstep(gap * 0.7, gap, away)) * (other.z > 0.0 ? 1.0 : 0.5);
        }
      }
      need = min(need, uNeed + 9.0);
    }
    float charge = ready * max(d.w + clamp(here.r - uRest - need, -1.0, 6.0) * uDt * 1.8, 0.0);
    outColor = charge > 0.3 ? vec4(0.0, 0.0, uDrop * 0.4, 1.0) : vec4(0.0, 0.0, 0.0, charge);
    return;
  }
  vec2 p = home + d.xy;
  float r = d.z;
  vec2 q = p + uFrom;
  float film = 0.34 * filmAt(p) + 0.22 * (filmAt(p - uDown * r * 0.7) + filmAt(p + side * r * 0.5) + filmAt(p - side * r * 0.5));
  float ledge = step(0.4, texelFetch(uInk, clamp(ivec2((p + uDown * r) / uCell), ivec2(0), textureSize(uInk, 0) - 1), 0).b)
    - step(0.4, texelFetch(uInk, clamp(ivec2((p - uDown * r) / uCell), ivec2(0), textureSize(uInk, 0) - 1), 0).b);
  float gone2 = dot(d.xy, uDown);
  float limit = luck.x < 0.42 ? 4000.0 : 14.0 + 130.0 * luck.y;
  float hold = uCling + 1.5 * noise(q * vec2(0.035, 0.021) + luck.x * 31.0) + 2.2 * max(ledge, 0.0) + 4.5 * smoothstep(limit * 0.6, limit, gone2);
  float want = min(uHaste * max(film - hold, 0.0), 460.0);
  float speed = mix(d.w, want, 1.0 - exp(-uDt * (want > d.w ? 3.2 : 9.0)));
  float along = dot(q, uDown);
  float sway = 0.34 * (noise(vec2(along * 0.013, luck.w * 57.0)) - 0.5) + 0.22 * (noise(vec2(along * 0.05, luck.w * 91.0)) - 0.5);
  vec2 move = (uDown + side * sway) * speed * uDt;
  float slow = 1.0 - smoothstep(12.0, 110.0, speed);
  float goal = uDrop * (0.42 + 0.75 * luck.w * luck.w * luck.w + 0.6 * smoothstep(1.5, 8.0, film)) * (0.86 + 0.28 * noise(vec2(along * 0.03, luck.x * 90.0))) * (1.0 + 0.22 * slow);
  r += (goal - r) * (1.0 - exp(-uDt * 3.5));
  float ahead = min(look(p + uDown * (r * 1.3 + 6.0)).a, look(p + uDown * (r * 3.0 + 8.0)).a);
  bool gone = look(p).a < 0.25 || ahead > 0.6 || p.y > size.y + 40.0 || p.y < -40.0 || p.x < -40.0 || p.x > size.x + 40.0;
  outColor = gone ? vec4(0.0, 0.0, -1.0, 0.0) : vec4(d.xy + move, r, speed);
}
`;

const FINGER_FRAG = `
uniform sampler2D uState;
uniform sampler2D uFinger;
uniform vec4 uBrush;
uniform vec4 uTouch;
uniform float uCell;
uniform float uRest;
uniform float uDt;

void main() {
  float load = texelFetch(uFinger, ivec2(0), 0).r * exp(-uDt * 0.35);
  vec2 along = uBrush.zw - uBrush.xy;
  float far = length(along);
  vec2 side = vec2(-along.y, along.x) / max(far, 0.0001) * uTouch.x * 0.5;
  float film = 0.0;
  for (int j = -1; j <= 1; j++) {
    for (int i = 0; i < 4; i++) {
      vec2 p = uBrush.xy + along * (float(i) + 0.5) * 0.25 + side * float(j);
      vec4 s = texelFetch(uState, clamp(ivec2(p / uCell), ivec2(0), textureSize(uState, 0) - 1), 0);
      film += max(s.r - uRest, 0.0) * step(0.5, s.a) / 12.0;
    }
  }
  load *= exp(-far / 210.0);
  load += max(film - load, 0.0) * (1.0 - exp(-far / 22.0));
  outColor = vec4(min(load, 5.0), 0.0, 0.0, 1.0);
}
`;

const SWEEP = `
uniform vec4 uBrush;
uniform vec4 uTouch;

vec2 sweptOff(vec2 m) {
  vec2 along = uBrush.zw - uBrush.xy;
  return m - uBrush.xy - along * clamp(dot(m - uBrush.xy, along) / max(dot(along, along), 0.0001), 0.0, 1.0);
}

vec3 sweep(vec2 m) {
  vec2 along = uBrush.zw - uBrush.xy;
  vec2 way = along / max(length(along), 0.0001);
  vec2 off = sweptOff(m);
  float far = length(off) / uTouch.x;
  vec2 page = m + uFrom;
  float lane = dot(page, vec2(-way.y, way.x));
  float run = dot(page, way);
  float comb = 0.15 + 1.5 * smoothstep(0.35, 0.8, noise(vec2(lane * 0.26, run * 0.012)) * 0.7 + 0.45 * noise(vec2(lane * 0.62 + 5.0, run * 0.025)));
  float aside = abs(dot(off, vec2(-way.y, way.x))) / max(length(off), 0.0001);
  float side = smoothstep(0.7, 1.0, far) * (1.0 - smoothstep(1.05, 1.45, far)) * smoothstep(0.86, 0.98, aside) * min(length(along) / uTouch.x, 1.0);
  return vec3((1.0 - smoothstep(0.55, 0.95, far)) * uTouch.y, side * uTouch.y, comb);
}
`;

const FRONT = `
uniform vec4 uFronts[8];
uniform vec2 uFrom;

float reachAt(vec2 p) {
  vec2 q = p + uFrom;
  float rough = 90.0 * (noise(q * 0.009) - 0.5) + 26.0 * (noise(q * 0.028 + 3.0) - 0.5);
  float most = 0.0;
  for (int i = 0; i < 8; i++) {
    vec4 f = uFronts[i];
    if (f.z > 0.0) {
      most = max(most, 1.0 - smoothstep(-26.0, 6.0, length(p - f.xy) + rough * min(f.z / 150.0, 1.0) - f.z));
    }
  }
  return most;
}
`;

const MELT_FRAG = `
uniform sampler2D uState;
uniform sampler2D uInk;
uniform sampler2D uPast;
uniform sampler2D uAux;
uniform sampler2D uEmit;
uniform sampler2D uTear;
uniform float uDt;
uniform float uRest;
uniform float uCell;
uniform float uMelt;
uniform float uShed;
uniform float uHeal;
uniform float uSoak;
uniform float uFade;
uniform float uDrain;
uniform float uTorn;
uniform float uSink;
uniform float uFillet;
uniform float uSag;
uniform vec2 uDown;
uniform sampler2D uFinger;
uniform float uPump;
uniform float uClear;
uniform float uOpen;
uniform vec2 uView;
${NOISE}${FRONT}${SWEEP}
float coatAt(ivec2 p) {
  return texelFetch(uState, clamp(p, ivec2(0), textureSize(uState, 0) - 1), 0).a;
}

vec2 round2(vec2 v) {
  return floor(v + 0.5);
}

void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  vec4 s = texelFetch(uState, p, 0);
  vec4 ink = texelFetch(uInk, p, 0);
  vec4 fed = texelFetch(uEmit, p, 0);
  float past = texelFetch(uAux, p, 0).b;
  float below = gl_FragCoord.y * uCell - uSink;
  if (below > 16.0) {
    outColor = vec4(uRest, 1.0, 0.0, 0.0);
    return;
  }
  float reach = reachAt(gl_FragCoord.xy * uCell);
  float calm = 1.0 - reach;
  float h = s.r + fed.r + texelFetch(uPast, p, 0).r * past * (1.0 - exp(-uShed * uDt));
  float film = smoothstep(uRest * 1.25, uRest * 1.9, h);
  float wet = max(max(s.b, reach), film);
  float least = ink.g;
  float left = s.g;
  vec2 spot = gl_FragCoord.xy * uCell + uFrom;
  float seep = 0.62 * noise(spot * 0.024 + 31.0) + 0.38 * noise(spot * 0.071 + 5.0);
  float pace = uMelt * reach * (1.0 - min(uHeal, 1.0) * calm)
    * mix(
      0.1 + 0.4 * noise(spot * 0.06),
      mix(0.75 + 0.5 * noise(spot * 0.012), 0.12 + 2.4 * smoothstep(0.54, 0.74, seep) + 1.5 * smoothstep(0.0, 1.2, h - uRest) + 0.8 * (1.0 - left), smoothstep(0.3, 1.6, ink.r)),
      step(0.9, ink.b)
    );
  float after = left > least ? max(left * exp(-pace * uDt), least) : left;
  h += ink.r * (left - after);
  h += uPump * uDt * 9.0 * reach * step(0.9, ink.b) * smoothstep(1.2, 3.0, ink.r) * smoothstep(0.56, 0.8, noise(spot * vec2(0.021, 0.013) + 57.0));
  left = after + (1.0 - after) * (1.0 - exp(-uHeal * calm * uDt));
  h = uRest + (h - uRest) * exp(-uSoak * calm * uDt);
  if (uTorn > 0.5 && texelFetch(uTear, p, 0).r > 0.5) h = min(h, uRest);
  wet *= 1.0 - calm * (1.0 - film) * smoothstep(0.9, 1.0, left) * (1.0 - exp(-uFade * uDt));
  float coat = max(max(s.a, fed.b), smoothstep(uRest * 1.15, uRest * 2.1, h));
  if (coat < 0.999 && calm < 0.5) {
    float ring = coatAt(p + ivec2(3, 0)) + coatAt(p - ivec2(3, 0)) + coatAt(p + ivec2(0, 3)) + coatAt(p - ivec2(0, 3))
      + coatAt(p + ivec2(2, 2)) + coatAt(p + ivec2(-2, 2)) + coatAt(p + ivec2(2, -2)) + coatAt(p - ivec2(2, 2));
    float round = 0.5 + (ring / 8.0 - 0.5 - uFillet) * 2.6;
    float shut = coatAt(p + ivec2(7, 0)) + coatAt(p - ivec2(7, 0)) + coatAt(p + ivec2(0, 7)) + coatAt(p - ivec2(0, 7))
      + coatAt(p + ivec2(5, 5)) + coatAt(p + ivec2(-5, 5)) + coatAt(p + ivec2(5, -5)) + coatAt(p - ivec2(5, 5));
    coat = max(coat, min(max(clamp(round, 0.0, 1.0), smoothstep(0.78, 0.94, shut / 8.0)), coat + uDt * 4.0));
    ivec2 up = ivec2(round2(-uDown));
    float load = max(texelFetch(uState, clamp(p + up * 2, ivec2(0), textureSize(uState, 0) - 1), 0).r, texelFetch(uState, clamp(p + up * 4, ivec2(0), textureSize(uState, 0) - 1), 0).r) - uRest;
    vec2 q = gl_FragCoord.xy * uCell + uFrom;
    float hold = 2.4 + 5.5 * noise(q * vec2(0.03, 0.01) + 21.0);
    float creep = uSag * smoothstep(hold, hold + 3.0, load);
    coat += uDt / uCell * creep * max(coatAt(p + up) - s.a, 0.0);
  }
  coat *= exp(-(uDrain + uSoak * calm * 0.8) * uDt);
  if (uClear > 0.0) {
    vec2 k = pow(abs(gl_FragCoord.xy * uCell / uView * 2.0 - 1.0), vec2(3.0));
    float inner = 1.0 - smoothstep(uOpen - 0.16, uOpen + 0.12, pow(k.x + k.y, 0.3333) + 0.16 * (noise(spot * 0.011 + 3.0) - 0.5));
    h = uRest + (h - uRest) * exp(-uClear * inner * uDt);
    coat *= exp(-uClear * 0.7 * inner * uDt);
  }
  if (uTouch.y > 0.0) {
    vec3 swept = sweep(gl_FragCoord.xy * uCell);
    float carried = texelFetch(uFinger, ivec2(0), 0).r;
    float wetted = step(uRest * 1.1, h) * step(0.5, coat);
    h = mix(h, uRest + min(carried * 0.5 * swept.z, 1.1), swept.x * 0.92);
    h += swept.y * (0.7 * carried + 0.9 * wetted);
    coat = max(coat, clamp(0.5 + (uTouch.x * 0.86 * (0.8 + 0.3 * swept.z) - length(sweptOff(gl_FragCoord.xy * uCell))) / (4.0 * uCell), 0.0, 1.0) * smoothstep(0.05, 0.3, carried * (0.4 + swept.z)));
    wet = max(wet, swept.x * smoothstep(0.1, 0.4, carried));
  }
  if (calm > 0.99 && left > 0.996) left = 1.0;
  if (wet < 0.004) wet = 0.0;
  if (coat < 0.004) coat = 0.0;
  if (below > 0.0) h = mix(h, uRest, 0.25);
  outColor = vec4(max(h, uRest * 0.4), left, wet, coat);
}
`;

const DRIFT_FRAG = `
uniform sampler2D uState;
uniform sampler2D uFlux;
uniform sampler2D uAux;
uniform sampler2D uInk;
uniform vec2 uGrid;
uniform vec2 uFall;
uniform float uRest;
uniform float uDt;
uniform float uRate;
uniform float uCell;
uniform float uDeep;
uniform float uShed;
uniform float uHeal;
uniform float uStir;
uniform float uDry;
uniform vec2 uFrom;
uniform vec2 uDown;
${NEAR}${NOISE}${STIR}${SWEEP}
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  ivec2 lim = textureSize(uState, 0) - 1;
  vec2 speed = vec2(0.0);
  float wet = texelFetch(uState, p, 0).b;
  bool wetted = nearAt(p).b > 0.5;
  for (int j = -1; wetted && j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      ivec2 q = clamp(p + ivec2(i, j) * 2, ivec2(0), lim);
      float x = max(texelFetch(uState, q, 0).r - uRest * 1.02, 0.0);
      float k = min(x, uDeep);
      vec2 flow = texelFetch(uFlux, q, 0).rg / (uRate * max(x, 1.5));
      speed += (uFall * k * k / 3.0 + clamp(flow, vec2(-220.0), vec2(220.0)) * smoothstep(0.0, 1.0, x)) / 9.0;
    }
  }
  float picture = step(0.75, texelFetch(uInk, p, 0).b);
  speed *= 0.5 * wet * picture;
  if (uStir > 0.5) speed += stirAt(gl_FragCoord.xy * uCell) * 0.35 * mix(0.25, 1.0, wet * picture);
  speed *= min(1.0, 420.0 / max(length(speed), 0.001));
  vec4 aux = texture(uAux, vUv - speed * uDt / (uCell * uGrid));
  vec2 moved = (aux.rg + speed * uDt) * exp(-uHeal * uDt);
  if (dot(moved, moved) < 0.0025) moved = vec2(0.0);
  vec2 kept = texelFetch(uAux, p, 0).ba;
  float past = kept.x * exp(-uShed * uDt);
  vec4 here = texelFetch(uState, p, 0);
  float film = here.r - uRest;
  float wiped = kept.y * exp(-uDt * 1.8 * smoothstep(1.0, 2.8, film));
  vec2 page = gl_FragCoord.xy * uCell + uFrom;
  vec2 lane = vec2(page.x * uDown.y - page.y * uDown.x, dot(page, uDown));
  float comb = smoothstep(0.2, 0.75, 0.65 * noise(lane * vec2(0.085, 0.006)) + 0.35 * noise(lane * vec2(0.21, 0.012) + 9.0));
  float dry = (1.0 - smoothstep(0.35, 1.5, film)) * smoothstep(0.5, 0.9, here.a);
  wiped += (0.35 + 0.6 * comb - wiped) * step(wiped, 0.35 + 0.6 * comb) * (1.0 - exp(-uDt * uDry * dry));
  if (uTouch.y > 0.0) {
    vec3 swept = sweep(gl_FragCoord.xy * uCell);
    wiped = mix(wiped, clamp(1.15 - 0.6 * swept.z, 0.0, 1.0), swept.x);
  }
  outColor = vec4(moved, past < 0.004 ? 0.0 : past, wiped < 0.004 ? 0.0 : wiped);
}
`;

const TEAR_FRAG = `
uniform vec2 uGrid;
uniform float uCell;
uniform int uCount;
uniform vec4 uPoints[64];
uniform vec4 uHits[4];
uniform vec4 uForce;
uniform vec2 uDown;
uniform vec2 uFrom;
${NOISE}
void main() {
  vec2 p = vUv * uGrid * uCell;
  vec2 page = p + uFrom;
  float ragged = (noise(page * 0.16) - 0.5) * 0.9 + (noise(page * 0.45 + 7.0) - 0.5) * 0.5;
  float open = -64.0;
  float blood = -64.0;
  vec3 pull = vec3(0.0);
  vec2 sum = vec2(0.0);
  for (int i = 0; i < 63; i++) {
    if (i >= uCount - 1) break;
    vec4 a = uPoints[i];
    vec4 b = uPoints[i + 1];
    if (b.w < -50.0) {
      sum += pull.xy / max(pull.z, 0.0000001);
      pull = vec3(0.0);
    } else if (a.w > -50.0) {
      vec2 along = b.xy - a.xy;
      vec2 q = p - a.xy;
      float t = clamp(dot(q, along) / max(dot(along, along), 0.001), 0.0, 1.0);
      vec2 d = q - along * t;
      float len = length(d);
      float wide = mix(a.z, b.z, t);
      wide += ragged * min(wide * 0.3, 1.6);
      vec2 side = vec2(-along.y, along.x) / max(length(along), 0.001);
      if (dot(side, uDown) < 0.0) side = -side;
      float across = dot(d, side);
      float margin = wide - len;
      open = max(open, margin);
      float full = mix(a.w, b.w, t) * (0.62 + 0.5 * noise(page * 0.045 + 3.0));
      blood = max(blood, min(margin + 0.8, across + wide - 2.0 * wide * (1.0 - full)));
      float far = max(len - wide, 0.0) / (16.0 + wide * 2.6);
      float weight = exp(-len * 0.11);
      pull += vec3(d / max(len, 0.01) * wide * exp(-far * far * 1.6 - far * 0.5), 1.0) * weight;
    }
  }
  if (pull.z > 0.0) sum += pull.xy / max(pull.z, 0.0000001);
  for (int i = 0; i < 4; i++) {
    vec4 hit = uHits[i];
    float power = uForce[i];
    if (power > 0.0) {
      vec2 d = p - hit.xy;
      float r = length(d);
      float s = (r - hit.z * 760.0) / (26.0 + 44.0 * power);
      float fade = exp(-hit.z * 5.5) * power / (1.0 + r * 0.004);
      sum += d / max(r, 1.0) * fade * hit.w * (exp(-s * s) - 0.7 * exp(-(s + 1.6) * (s + 1.6) * 0.8));
      sum -= d / max(r, 1.0) * power * 0.7 * hit.w * exp(-hit.z * 9.0) * exp(-r * r / (900.0 + 5200.0 * power)) * min(r * 0.05, 1.0);
    }
  }
  outColor = vec4(max(open, -64.0), sum, max(blood, -64.0));
}
`;

const SCOUT_FRAG = `
uniform sampler2D uState;
uniform sampler2D uAux;
uniform sampler2D uEmit;
uniform sampler2D uTear;
uniform sampler2D uZone;
uniform float uRest;
uniform float uCell;
uniform float uTorn;
uniform vec4 uFronts[8];
uniform vec4 uBrush;
uniform vec4 uTouch;

void main() {
  ivec2 corner = ivec2(gl_FragCoord.xy) * 4;
  ivec2 lim = textureSize(uState, 0) - 1;
  vec2 middle = (floor(gl_FragCoord.xy) + 0.5) * 4.0 * uCell;
  float front = 0.0;
  for (int i = 0; i < 8; i++) {
    if (uFronts[i].z > 0.0 && length(middle - uFronts[i].xy) < uFronts[i].z + 80.0 + 4.0 * uCell) front = 1.0;
  }
  float live = 0.0;
  if (uTouch.y > 0.0) {
    vec2 along = uBrush.zw - uBrush.xy;
    float t = clamp(dot(middle - uBrush.xy, along) / max(dot(along, along), 0.0001), 0.0, 1.0);
    if (length(middle - uBrush.xy - along * t) < uTouch.x + 4.0 * uCell) live = 1.0;
  }
  float most = 0.0;
  float fed = 0.0;
  float coat = 0.0;
  float marks = 0.0;
  float past = 0.0;
  for (int j = 0; j < 4; j++) {
    for (int i = 0; i < 4; i++) {
      ivec2 q = min(corner + ivec2(i, j), lim);
      vec4 s = texelFetch(uState, q, 0);
      most = max(most, abs(s.r - uRest));
      coat = max(coat, s.a);
      past = max(past, s.b);
      marks = max(marks, 1.0 - s.g);
      if (s.b > 0.0) marks = max(marks, step(0.2, texelFetch(uZone, ivec2((vec2(q) + 0.5) * uCell), 0).g));
      if (uTorn > 0.5) {
        vec4 tear = texelFetch(uTear, q, 0);
        if (tear.r > -2.0 || abs(tear.g) + abs(tear.b) > 0.12) marks = 1.0;
        if (max(tear.r, tear.a) > -2.0) coat = 1.0;
      }
    }
  }
  for (int j = 0; j < 2; j++) {
    for (int i = 0; i < 2; i++) {
      vec2 at = (vec2(corner) + 1.0 + 2.0 * vec2(float(i), float(j))) / vec2(lim + 1);
      vec4 e = texture(uEmit, at);
      vec4 a = texture(uAux, at);
      fed = max(fed, e.r + e.g + e.b);
      past = max(past, a.b + abs(a.r) + abs(a.g));
    }
  }
  live = max(live, max(step(uRest * (front > 0.5 ? 0.02 : 0.12), most), step(0.000001, fed)));
  float wet = max(live, max(step(uRest * 0.03, most), step(0.000001, coat)));
  marks = step(0.000001, marks);
  outColor = vec4(max(max(wet, marks), max(front, step(0.000001, past))), marks, live, wet);
}
`;

const NEAR_FRAG = `
uniform sampler2D uImage;

void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  ivec2 lim = textureSize(uImage, 0) - 1;
  vec4 most = vec4(0.0);
  for (int j = -2; j <= 2; j++) {
    for (int i = -2; i <= 2; i++) {
      vec4 s = texelFetch(uImage, clamp(p + ivec2(i, j), ivec2(0), lim), 0);
      most = max(most, vec4(s.a, max(abs(i), abs(j)) < 2 ? vec3(s.g, s.a, 0.0) : vec3(0.0)));
    }
  }
  outColor = most;
}
`;

const TILES_FRAG = `
uniform sampler2D uImage;

void main() {
  ivec2 corner = ivec2(gl_FragCoord.xy) * 4;
  ivec2 lim = textureSize(uImage, 0) - 1;
  vec4 most = vec4(0.0);
  for (int j = 0; j < 4; j++) {
    for (int i = 0; i < 4; i++) {
      most = max(most, texelFetch(uImage, min(corner + ivec2(i, j), lim), 0));
    }
  }
  outColor = most;
}
`;

const GROW_FRAG = `
uniform sampler2D uImage;

void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  ivec2 lim = textureSize(uImage, 0) - 1;
  vec4 most = vec4(0.0);
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      most = max(most, texelFetch(uImage, clamp(p + ivec2(i, j), ivec2(0), lim), 0));
    }
  }
  outColor = most;
}
`;

const LEAN_FRAG = `
uniform sampler2D uState;
uniform sampler2D uTear;
uniform float uRest;
uniform float uTorn;
${NEAR}
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  if (nearAt(p).b < 0.5) {
    outColor = vec4(0.0);
    return;
  }
  ivec2 lim = textureSize(uState, 0) - 1;
  vec4 sum = vec4(0.0);
  for (int i = -3; i <= 3; i++) {
    float x = float(i);
    ivec2 q = clamp(p + ivec2(i, 0), ivec2(0), lim);
    vec4 s = texelFetch(uState, q, 0);
    if (uTorn > 0.5 && texelFetch(uTear, q, 0).r >= 0.5) continue;
    float k = exp(-x * x / 5.2) * smoothstep(0.25, 0.7, s.a);
    sum += k * vec4(1.0, x, vec2(1.0, x) * (s.r - uRest));
  }
  outColor = sum;
}
`;

const MASS_FRAG = `
uniform sampler2D uState;
uniform sampler2D uEmit;
${NEAR}
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  if (nearAt(p).b < 0.5) {
    outColor = vec4(0.0);
    return;
  }
  ivec2 lim = textureSize(uState, 0) - 1;
  vec3 sum = vec3(0.0);
  float mass = 0.0;
  for (int i = -3; i <= 3; i++) {
    float x = float(i);
    ivec2 q = clamp(p + ivec2(i, 0), ivec2(0), lim);
    float a = texelFetch(uState, q, 0).a;
    float k = exp(-x * x * 0.5);
    sum.x += k * max(a, texelFetch(uEmit, q, 0).g);
    mass += k;
    if (abs(i) < 3) sum.yz += k * vec2(1.0, x) * a;
  }
  outColor = vec4(sum.x / mass, sum.yz, 0.0);
}
`;

const SKIN_FRAG = `
uniform sampler2D uLean;
uniform sampler2D uMass;
uniform float uCell;
${NEAR}
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  if (nearAt(p).b < 0.5) {
    outColor = vec4(0.0);
    return;
  }
  ivec2 lim = textureSize(uLean, 0) - 1;
  float sum = 0.0;
  float total = 0.0001;
  float coat = 0.0;
  float mass = 0.0;
  vec2 slope = vec2(0.0);
  vec2 centre = vec2(0.0);
  for (int j = -3; j <= 3; j++) {
    float y = float(j);
    ivec2 q = clamp(p + ivec2(0, j), ivec2(0), lim);
    vec4 s = texelFetch(uLean, q, 0);
    float k = exp(-y * y / 5.2);
    float near = exp(-y * y * 0.5);
    coat += near * texelFetch(uMass, q, 0).r;
    mass += near;
    total += k * s.r;
    centre += k * vec2(s.g, y * s.r);
    sum += k * s.b;
    slope += k * vec2(s.a, y * s.b);
  }
  sum /= total;
  outColor = vec4(max(sum, 0.0), (slope - sum * centre) / (total * uCell * 1.35), coat / mass);
}
`;

const BROAD_FRAG = `
uniform sampler2D uImage;
uniform float uFirst;
uniform float uRest;
uniform float uCell;
${NEAR}
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  if (nearAt(p).r < 0.5) {
    outColor = vec4(0.0);
    return;
  }
  ivec2 lim = textureSize(uImage, 0) - 1;
  float wide = 5.4 / uCell;
  vec4 sum = vec4(0.0);
  float total = 0.0;
  for (int i = -7; i <= 7; i++) {
    float x = float(i);
    float k = exp(-x * x / (2.0 * wide * wide));
    vec4 s = texelFetch(uImage, clamp(p + (uFirst > 0.5 ? ivec2(i, 0) : ivec2(0, i)), ivec2(0), lim), 0);
    if (uFirst > 0.5) sum += k * vec4(s.a, s.a * x, max(s.r - uRest, 0.0) * s.a, 0.0);
    else sum += k * vec4(s.r, s.g, s.r * x, s.b);
    total += k;
  }
  float slope = 1.0 / (wide * wide * uCell);
  outColor = uFirst > 0.5 ? sum / total * vec4(1.0, slope, 1.0, 1.0) : sum / total * vec4(1.0, 1.0, slope, 1.0);
}
`;

const TINT_FRAG = `
uniform sampler2D uState;
uniform sampler2D uMass;
uniform float uCell;
${NEAR}
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  vec4 near = nearAt(p);
  if (max(near.g, near.b) < 0.5) {
    outColor = vec4(1.0, 0.0, 0.0, 0.0);
    return;
  }
  ivec2 lim = textureSize(uState, 0) - 1;
  vec2 sum = vec2(0.0);
  vec2 slope = vec2(0.0);
  float total = 0.0;
  for (int j = -2; j <= 2; j++) {
    float y = float(j);
    float k = exp(-y * y * 0.5);
    vec2 s = texelFetch(uMass, clamp(p + ivec2(0, j), ivec2(0), lim), 0).gb;
    slope += k * vec2(s.y, y * s.x);
    total += k;
    if (abs(j) > 1) continue;
    for (int i = -1; i <= 1; i++) {
      sum += (i == 0 ? 2.0 : 1.0) * (j == 0 ? 2.0 : 1.0) * texelFetch(uState, clamp(p + ivec2(i, j), ivec2(0), lim), 0).gb;
    }
  }
  outColor = vec4(sum / 16.0, slope / (total * total * uCell));
}
`;

const SOFT_FRAG = `
uniform sampler2D uPage;
uniform vec2 uView;
uniform vec2 uShift;
uniform float uCell;
${LINEAR}
void main() {
  vec3 sum = vec3(0.0);
  float total = 0.0001;
  for (int j = 0; j < 4; j++) {
    for (int i = 0; i < 4; i++) {
      vec2 at = gl_FragCoord.xy * uCell + (vec2(float(i), float(j)) - 1.5) * 4.6 + uShift;
      if (at.x < 0.0 || at.y < 0.0 || at.x > uView.x || at.y > uView.y) continue;
      sum += linear(texture(uPage, at / uView).rgb);
      total += 1.0;
    }
  }
  outColor = vec4(sum / total, 1.0);
}
`;

const MATTER = `
uniform vec2 uView;
uniform vec2 uGaze;
uniform vec2 uDown;
uniform float uDark;
uniform float uThick;
uniform float uGloss;
uniform float uWindow;
uniform float uGlow;
uniform vec3 uFloor;
uniform vec4 uAbsorbA;
uniform vec4 uAbsorbB;
uniform vec4 uAbsorbC;
${NOISE}
const vec2 SUN = vec2(-0.64, -0.77);

vec3 through(float d) {
  vec3 a = uAbsorbA.rgb * exp(-uAbsorbB.rgb * d) + (1.0 - uAbsorbA.rgb) * exp(-uAbsorbC.rgb * d);
  vec3 rest = vec3(uAbsorbA.a, uAbsorbB.a, uAbsorbC.a);
  return rest + (1.0 - rest) * a;
}

float slab(float x, float size, float blur) {
  return clamp((size + blur - abs(x)) / (2.0 * blur), 0.0, min(1.0, size / blur));
}

vec2 mirror(vec2 at, vec2 slope) {
  vec3 n = normalize(vec3(-slope, 1.0));
  vec3 view = normalize(vec3((uView * 0.5 - at) / (3.4 * uView.x), 1.0));
  vec3 r = reflect(-view, n);
  vec2 q = r.z < 0.03 ? normalize(r.xy + 0.00001) * 33.0 : r.xy / r.z;
  return q + uGaze;
}

float window(vec2 q, float blur) {
  vec2 w = q - vec2(-0.40, -0.34);
  w.x += w.y * 0.10;
  float sash = slab(w.x + 0.105, 0.085, blur) + slab(w.x - 0.085, 0.075, blur);
  return sash * slab(w.y, 0.25, blur) * (1.0 - 0.92 * slab(w.y + 0.02, 0.016, blur)) * mix(1.0, 0.6, smoothstep(-0.2, 0.25, w.y));
}

float room(vec2 q, float blur) {
  float b = 0.012 + blur;
  float crisp = window(q, b) * smoothstep(0.10, 0.34, 0.2 / b);
  float halo = window(q, b + 0.12) * 0.018;
  float lamp = slab(q.x - 0.78, 0.13, b + 0.05) * slab(q.y + 0.30, 0.26, b + 0.05) * 0.05;
  return uWindow * (crisp + halo + lamp) + 0.02;
}

vec3 blood(vec3 under, vec2 slope, float d, vec2 q, float blur, float wet) {
  float steep = length(slope);
  float tilt = min(steep, 1.4);
  float up = 1.0 / sqrt(1.0 + tilt * tilt);
  float away = clamp(dot(slope, SUN) * 1.1, 0.0, 1.0);
  vec3 colour = under * through(d) + uFloor * (1.0 - exp(-5.0 * d));
  colour += uGlow * away * away * exp(-d * 4.5) * (1.0 - exp(-d * 40.0)) * through(0.05);
  float fresnel = 0.0233 + 0.9767 * pow(1.0 - up, 5.0);
  float spec = fresnel * room(q, blur) * wet * uGloss;
  return 1.0 - (1.0 - colour) * exp(-spec * vec3(1.0, 0.975, 0.955));
}
`;

const SURFACE = `
uniform sampler2D uPage;
uniform sampler2D uSoft;
uniform sampler2D uSkin;
uniform sampler2D uTint;
uniform sampler2D uAux;
uniform sampler2D uTone;
uniform sampler2D uZone;
uniform sampler2D uTear;
uniform sampler2D uDepth;
uniform sampler2D uBroad;
uniform vec2 uGrid;
uniform vec2 uSpan;
uniform vec2 uShift;
uniform vec2 uFrom;
uniform float uCell;
uniform float uDpr;
uniform float uDome;
uniform float uThin;
uniform float uBrim;
uniform float uRough;
uniform float uFat;
uniform float uTall;
uniform float uStain;
uniform float uTorn;
uniform float uNative;
uniform float uFull;
uniform float uRun;
uniform float uSwell;
uniform float uBody;
uniform float uHide;
uniform vec2 uSlide;
${TONES}${MATTER}
struct Taps {
  vec4 at;
  vec4 share;
};

Taps tapsAt(vec2 g) {
  vec2 x = g - 0.5;
  vec2 i = floor(x);
  vec2 f = x - i;
  vec2 f2 = f * f;
  vec2 f3 = f2 * f;
  vec2 w0 = (1.0 - 3.0 * f + 3.0 * f2 - f3) / 6.0;
  vec2 w1 = (4.0 - 6.0 * f2 + 3.0 * f3) / 6.0;
  vec2 g0 = w0 + w1;
  vec2 g1 = 1.0 - g0;
  vec2 a = (w1 / g0 - 0.5 + i) / uGrid;
  vec2 b = (f3 / 6.0 / g1 + 1.5 + i) / uGrid;
  return Taps(vec4(a, b), vec4(g0, g1));
}

vec4 blend(sampler2D image, Taps t) {
  vec4 top = texture(image, t.at.xy) * t.share.x + texture(image, t.at.zy) * t.share.z;
  vec4 low = texture(image, t.at.xw) * t.share.x + texture(image, t.at.zw) * t.share.z;
  return top * t.share.y + low * t.share.w;
}

vec4 spline(sampler2D image, vec2 g) {
  return blend(image, tapsAt(g));
}

float brim(float m) {
  float x = clamp(m, 0.0, 1.0);
  return sqrt(x * (2.0 - x));
}

vec2 swell(float w) {
  float t = clamp((w - 0.25) / 0.75, 0.0, 1.0);
  return vec2(t * t * (3.0 - 2.0 * t), 8.0 * t * (1.0 - t));
}

vec2 rill(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  vec2 d = 6.0 * f * (1.0 - f);
  float a = hash(i);
  float b = hash(i + vec2(1.0, 0.0));
  float c = hash(i + vec2(0.0, 1.0));
  float e = hash(i + vec2(1.0, 1.0));
  return d * vec2(mix(b - a, e - c, u.y), mix(c - a, e - b, u.x));
}

float heightAt(vec2 p) {
  vec4 s = texture(uSkin, (p + uSlide) / uSpan);
  float x = 0.0;
  if (s.a > 0.5) {
    vec4 w = texture(uBroad, (p + uSlide) / uSpan);
    x = (s.r + uDome * swell(w.r).x * smoothstep(0.0, 1.6, w.a)) * brim((s.a - 0.5) * uBrim);
  }
  if (uTorn > 0.5) x = max(x, texture(uTear, p / uSpan).a);
  return uTall * x;
}

vec3 pale(vec3 c) {
  float g = max(log(max(c.r, 0.0008) / max(c.g, 0.0008)), 0.0);
  float b = max(log(max(c.r, 0.0008) / max(c.b, 0.0008)), 0.0);
  vec3 k = vec3(c.r, c.g * exp(0.85 * g), c.b * exp(0.72 * b));
  float y = max(luma(k), 0.0004);
  k = mix(k, vec3(y), 0.62) * vec3(0.975, 1.0, 1.03);
  float lifted = uDark > 0.5 ? 0.018 + 0.6 * pow(y, 0.66) : 0.08 + 0.85 * pow(y, 0.4);
  return k / y * lifted;
}

vec2 ripple(vec2 lane) {
  vec2 wave = 0.62 * rill(vec2(lane.x * 0.021, lane.y * 0.0062 - uRun * 0.0062)) + 0.38 * rill(vec2(lane.x * 0.047 + 7.0, lane.y * 0.013 - uRun * 0.013 + 3.0));
  return vec2(uDown.y, -uDown.x) * wave.x + uDown * wave.y * 0.8;
}
`;

const EDGE_FRAG = `${SURFACE}${NEAR}
void main() {
  ivec2 q = ivec2(gl_FragCoord.xy);
  vec4 near = nearAt(q);
  if (max(near.g, near.b) < 0.5) {
    outColor = vec4(0.0);
    return;
  }
  vec2 p = gl_FragCoord.xy * uCell - uSlide;
  float shadow = 0.0;
  float total = 0.0;
  for (int j = -1; j <= 1; j++) {
    for (int i = 0; i < 3; i++) {
      float f = (float(i) + 0.4) / 3.0;
      float weight = 1.0 - f * 0.7;
      vec2 aside = vec2(-SUN.y, SUN.x) * float(j) * (0.8 + 4.0 * f);
      shadow += weight * min(heightAt(p + SUN * (0.6 + 9.0 * f) + aside), 5.0);
      total += weight;
    }
  }
  shadow /= total;
  float seen = max(near.g, max(step(0.1, texelFetch(uSkin, q, 0).a), step(0.02, shadow)));
  outColor = vec4(seen, shadow, 0.0, 0.0);
}
`;

const LIGHT_FRAG = `${SURFACE}${BEAT}
uniform sampler2D uEdge;

void main() {
  vec2 p = vUv * uSpan;
  vec4 edge = texture(uEdge, vUv + uSlide / uSpan);
  if (edge.r <= 0.0) discard;
  vec2 at = p + uShift;
  vec2 film = p + uSlide;
  vec2 mark = film + uFrom;
  vec2 lane = vec2(dot(mark, vec2(uDown.y, -uDown.x)), dot(mark, uDown));
  Taps taps = tapsAt(film / uCell);
  vec4 skin = blend(uSkin, taps);
  vec4 tint = blend(uTint, taps);
  vec4 aux = texture(uAux, vUv);
  vec4 wide = blend(uBroad, taps);
  float coat = skin.a;
  if (coat * (1.0 - coat) > 0.001) coat += ((noise(mark * 0.23) - 0.5) * 0.10 + (noise(mark * 0.075 + 5.0) - 0.5) * 0.24) * uRough * 4.0 * coat * max(1.0 - coat, 0.0);
  float bare = clamp(aux.a, 0.0, 1.0);
  vec2 out2 = -tint.ba / max(length(tint.ba), 0.0001);
  float lower = clamp(dot(out2, uDown) * 0.5 + 0.5, 0.0, 1.0);
  float full = smoothstep(0.0, 1.6, wide.a);
  vec2 dome = swell(wide.r) * uDome * full;
  float x = max(skin.r, 0.0) + dome.x;
  float m = (coat - 0.5) * uBrim;
  float round = brim(m);
  vec2 g = (skin.gb + dome.y * wide.gb) * round;
  if (m > 0.0 && m < 1.0) g += x * (1.0 - m) / max(round, 0.06) * uBrim * tint.ba;
  x *= round;
  vec2 drift = aux.rg * uNative;
  vec2 pull = vec2(0.0);
  float open = -64.0;
  float lip = 0.0;
  float tearing = 0.0;
  float cover = clamp((coat - 0.5) / max(length(tint.ba), 0.004) * uDpr * 0.7 + 0.5, 0.0, 1.0) * step(0.02, coat);
  if (uTorn > 0.5) {
    vec4 tear = spline(uTear, p / uCell);
    vec4 tx = spline(uTear, (p + vec2(1.0, 0.0)) / uCell) - spline(uTear, (p - vec2(1.0, 0.0)) / uCell);
    vec4 ty = spline(uTear, (p + vec2(0.0, 1.0)) / uCell) - spline(uTear, (p - vec2(0.0, 1.0)) / uCell);
    pull = tear.gb * uNative;
    open = tear.r;
    float pooled = max(tear.a, 0.0);
    tearing = 3.0 * (1.0 - exp(-pooled / 2.2));
    if (tearing > x || open > 0.0) {
      x = tearing;
      g = vec2(tx.a, ty.a) * 0.5 * 1.36 * exp(-pooled / 2.2);
      m = pooled;
      cover = max(cover * step(open, 0.0), clamp(tear.a * uDpr + 0.5, 0.0, 1.0));
    }
    lip = (tx.g + ty.b) * 0.5;
  }
  vec2 slope = uTall * g;
  slope *= min(1.0, 1.9 / max(length(slope), 0.001));
  vec2 wave = m > 0.0 ? ripple(lane) : vec2(0.0);
  float liquid = smoothstep(0.1, 1.4, wide.a);
  vec2 surface = slope + wave * uSwell * mix(0.5, 1.0, liquid) * smoothstep(0.0, 0.8, m);
  vec2 seat = mirror(at, surface);
  vec2 rate = fwidth(seat);
  float blur = clamp(0.55 * max(rate.x, rate.y), 0.0, 6.0);
  if (at.x < 0.0 || at.y < 0.0 || at.x > uView.x || at.y > uView.y) {
    outColor = vec4(0.0);
    return;
  }
  float shadow = smoothstep(0.0, 3.4, edge.g);
  float still = max(max(cover, 1.0 - tint.r), max(shadow * (1.0 - cover), tint.g * step(0.25, texture(uZone, vUv).g))) + dot(abs(pull), vec2(1.0)) + step(-1.0, open);
  vec2 moved = beatAt(at);
  vec2 here = at + moved;
  if (still < 0.002) {
    outColor = uFull > 0.5 ? vec4(pageAt(uPage, here, moved), 1.0) : vec4(0.0);
    return;
  }
  float h = uTall * x;
  float up = 1.0 / sqrt(1.0 + dot(slope, slope));
  vec2 bend = -slope * up * h * 0.36 * uNative;
  bend *= min(1.0, 3.0 / max(length(bend), 0.001));

  vec2 from = here - pull - (drift - bend) * cover;
  if (step(0.5, texture(uZone, (here - uShift) / uSpan).r) != step(0.5, texture(uZone, (from - uShift) / uSpan).r)) from = here;
  vec2 origin = (from - uShift) / uSpan;
  vec4 tone = texture(uTone, origin);
  vec3 paper = linear(tone.rgb / max(tone.a, 0.01));
  vec4 zoned = texture(uZone, origin);
  float picture = smoothstep(0.3, 0.7, zoned.r);
  float text = step(0.5, tone.a) * (1.0 - picture);
  float type = text * step(0.25, zoned.g);
  vec3 shown = pageAt(uPage, from, moved);
  vec3 seen = linear(shown);
  float left = clamp(texture(uTint, origin).r, 0.0, 1.0);
  float wet = smoothstep(0.15, 0.85, tint.g);
  vec3 under = seen;
  if (picture > 0.0) {
    under = mix(seen, mix(pale(seen), seen, smoothstep(0.0, 1.0, left)), picture);
  } else if (type > 0.0 && luma(paper) > 0.18) {
    under = mix(seen, paper * through(depthOf(luma(seen) / luma(paper)) * left), wet);
  }
  if (uTorn > 0.5) {
    float shade = clamp(lip * 1.8, -0.5, 0.35) * exp(-max(-open, 0.0) * 0.09) * max(max(uDark, picture), 0.22);
    under = shade < 0.0 ? under * (1.0 + shade) : under + (1.0 - under) * shade * 0.16;
    if (open > -0.6) {
      float grain = 0.55 + 0.9 * noise(mark * vec2(0.42, 0.3)) * (0.5 + noise(mark * 1.1 + 5.0));
      vec3 inside = mix(vec3(0.26, 0.007, 0.009) * grain, vec3(0.006, 0.0001, 0.0002), smoothstep(0.5, 6.5, open));
      vec3 rim = mix(mix(paper, seen, 0.5) * vec3(0.62, 0.30, 0.28), inside, smoothstep(0.4, 2.0, open));
      under = mix(under, rim, clamp(open * uDpr + 0.5, 0.0, 1.0));
    }
  }
  float depth = shadow * mix(0.42, 0.6, uDark);
  vec3 result = under * (1.0 - vec3(0.93, 1.0, 1.0) * depth);
  if (cover > 0.0) {
    float streak = 0.5 + 0.5 * noise(vec2(lane.x * 0.17, lane.y * 0.010)) + 0.55 * noise(vec2(lane.x * 0.043 + 9.0, lane.y * 0.006));
    float brink = (m - 0.2) / 0.17;
    float rim = exp(-brink * brink) * smoothstep(0.35, 0.95, lower) * (0.3 + 1.2 * noise(mark * 0.06 + 11.0));
    float shelf = mix(smoothstep(0.42, 0.98, wide.r), 1.0, smoothstep(0.25, 0.7, lower));
    float residue = uStain * uThin * smoothstep(0.0, 0.2, m) * (streak + rim) * shelf * (1.0 - 0.93 * bare);
    float body = (max(skin.r, 0.0) * mix(shelf, 1.0, 0.35) + uFat * dome.x) * round;
    if (uTorn > 0.5) body = max(body, tearing);
    float d = body * uThick / sqrt(1.0 - (1.0 - up * up) / 1.85) + residue;
    float hide = 1.0 - exp(-d / uHide);
    if (open < 0.0) {
      vec3 soft = texture(uSoft, origin).rgb;
      if (picture > 0.0) soft = mix(soft, mix(pale(soft), soft, smoothstep(0.0, 1.0, left)), picture);
      vec3 inked = text * (under - paper) * exp(-d / (uHide * 2.6)) * mix(1.0, 0.5, uDark);
      vec3 base = mix(under, soft, smoothstep(0.02, 0.09, d) * (1.0 - text));
      base = mix(base, paper, text);
      under = max(mix(base, uBody * vec3(1.25, 0.42, 0.37), hide) + inked, 0.0);
    }
    float sheen = smoothstep(0.03, 0.6, m) * (1.0 - 0.4 * bare);
    vec3 wetted = blood(under, surface, d, seat, blur, sheen);
    float stroke = text * step(open, 0.0) * clamp(abs(luma(seen) - luma(paper)) / max(luma(paper), 1.0 - luma(paper)), 0.0, 1.0) * smoothstep(0.02, 0.12, d);
    wetted = uDark > 0.5 ? mix(wetted, vec3(0.60, 0.17, 0.14), 0.5 * stroke) : wetted * (1.0 - 0.72 * stroke);
    result = mix(result, wetted, cover);
  }
  vec3 final = display(result) + (hash(gl_FragCoord.xy) - 0.5) / 255.0;
  if (uNative > 0.5) {
    outColor = vec4(final, 1.0);
    return;
  }
  vec3 drop = (shown - final) / max(shown, vec3(0.002));
  vec3 lift = (final - shown) / max(1.0 - shown, vec3(0.002));
  float alpha = clamp(max(max(max(drop.r, drop.g), drop.b), max(max(lift.r, lift.g), lift.b)), 0.0, 1.0);
  alpha = max(alpha, max(cover, picture * (1.0 - left)));
  outColor = vec4(clamp(final - shown * (1.0 - alpha), 0.0, 1.0), alpha);
}
`;

const GLEAM_FRAG = `${SURFACE}
void main() {
  vec4 skin = texture(uSkin, vUv);
  float m = (skin.a - 0.5) * uBrim;
  if (m <= 0.0) {
    outColor = vec4(0.0);
    return;
  }
  vec2 p = vUv * uSpan;
  vec2 mark = p + uFrom;
  vec4 wide = texture(uBroad, vUv);
  float round = brim(m);
  vec2 dome = swell(wide.r) * uDome * smoothstep(0.0, 1.6, wide.a);
  vec2 g = (skin.gb + dome.y * wide.gb) * round;
  if (m < 1.0) g += (max(skin.r, 0.0) + dome.x) * (1.0 - m) / max(round, 0.06) * uBrim * texture(uTint, vUv).ba;
  vec2 slope = uTall * g;
  slope *= min(1.0, 1.9 / max(length(slope), 0.001));
  slope += ripple(vec2(dot(mark, vec2(uDown.y, -uDown.x)), dot(mark, uDown))) * uSwell * mix(0.5, 1.0, smoothstep(0.1, 1.4, wide.a)) * smoothstep(0.0, 0.8, m);
  float up = 1.0 / sqrt(1.0 + dot(slope, slope));
  float fresnel = 0.0233 + 0.9767 * pow(1.0 - up, 5.0);
  float bare = clamp(texture(uAux, vUv).a, 0.0, 1.0);
  float lit = 1.0 - exp(-0.5 * fresnel * uWindow * window(mirror(p + uShift, slope), 0.045) * uGloss * smoothstep(0.03, 0.6, m) * (1.0 - 0.4 * bare));
  outColor = vec4(lit, lit, 0.0, 0.0);
}
`;

const HALO_FRAG = `
uniform sampler2D uImage;
uniform vec2 uStep;
uniform float uCell;
uniform float uTrim;

void main() {
  vec2 near = uStep * sqrt(1.96 - uTrim) / uCell;
  vec2 wide = uStep * sqrt(27.04 - uTrim) / uCell;
  vec2 sum = vec2(0.0);
  float total = 0.0;
  for (int i = -7; i <= 7; i++) {
    float x = float(i);
    float k = exp(-x * x / 18.0);
    sum += k * vec2(texture(uImage, vUv + near * x).r, texture(uImage, vUv + wide * x).g);
    total += k;
  }
  outColor = vec4(sum / total, 0.0, 0.0);
}
`;

const GRAIN_FRAG = `
${NOISE}
float speck(vec2 p) {
  vec2 q = mod(p, 256.0);
  return hash(q + 0.5) + hash(q + 91.7) + hash(q + 173.3) - 1.5;
}

void main() {
  vec2 p = floor(gl_FragCoord.xy);
  float sum = 0.0;
  float power = 0.0;
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec2 v = vec2(float(i), float(j));
      float k = exp(-dot(v, v) * 1.1);
      sum += k * speck(p + v);
      power += k * k;
    }
  }
  outColor = vec4(0.5 + sum / sqrt(power) * 0.34, 0.0, 0.0, 1.0);
}
`;

const FILM_FRAG = `
uniform sampler2D uGrain;
uniform sampler2D uHalo;
uniform sampler2D uZone;
uniform sampler2D uSkin;
uniform vec2 uView;
uniform vec2 uReach;
uniform vec2 uOrigin;
uniform vec2 uSeed;
uniform float uSpeck;
uniform float uGrit;
uniform float uBloom;
uniform float uVignette;
uniform float uLine;
${NOISE}
void main() {
  vec2 at = vUv * uView;
  vec2 g = (at - uOrigin) / uReach;
  float blood = max(smoothstep(0.4, 0.62, texture(uSkin, g).a), step(uLine, at.y));
  float body = max(smoothstep(0.6, 0.95, texture(uZone, g).r), blood);
  float n = (texture(uGrain, at / uSpeck + uSeed).r - 0.5) * 5.9;
  float grit = min(abs(n) * uGrit * mix(0.16, 1.0, body), 1.0);
  vec2 q = (vUv - 0.5) * vec2(1.0, 0.86);
  float shade = uVignette * smoothstep(0.3, 0.74, length(q)) + (hash(gl_FragCoord.xy) - 0.5) / 255.0 * step(0.001, uVignette);
  vec2 halo = texture(uHalo, g).rg * uBloom;
  vec3 light = halo.r * vec3(1.0, 0.50, 0.42) * 0.7 + halo.g * vec3(1.0, 0.17, 0.09) * 1.5;
  vec3 speckle = n > 0.0 ? grit * mix(vec3(1.0), vec3(1.0, 0.34, 0.28), blood) : vec3(0.0);
  outColor = vec4(speckle + light, 1.0 - (1.0 - grit) * (1.0 - clamp(shade, 0.0, 1.0)));
}
`;

const WAVE_FRAG = `
uniform sampler2D uPool;
uniform sampler2D uState;
uniform vec2 uSpan;
uniform vec2 uView;
uniform vec2 uShift;
uniform float uLine;
uniform float uDt;
uniform float uSwell;
uniform float uClock;
uniform vec4 uPoke;
${NOISE}
vec2 at(ivec2 p) {
  ivec2 lim = textureSize(uPool, 0) - 1;
  return texelFetch(uPool, clamp(p, ivec2(0), lim), 0).rg;
}

void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  vec2 s = at(p);
  float side = at(p + ivec2(1, 0)).r + at(p - ivec2(1, 0)).r;
  float deep = at(p + ivec2(0, 1)).r + at(p - ivec2(0, 1)).r;
  float diag = at(p + ivec2(1, 1)).r + at(p + ivec2(1, -1)).r + at(p + ivec2(-1, 1)).r + at(p - ivec2(1, 1)).r;
  float bend = (4.0 * (side + deep) + diag - 20.0 * s.r) / 6.0;
  float v = s.g + bend * 5200.0 * uDt;
  float x = vUv.x * uView.x;
  if (p.y < 3) {
    float film = 0.0;
    for (int i = -2; i <= 2; i++) {
      film += max(texture(uState, vec2((x + float(i) * 3.0 - uShift.x) / uSpan.x, (uLine - 9.0 - uShift.y) / uSpan.y)).r - 2.4, 0.0) * 0.2;
    }
    float beat = noise(vec2(x * 0.035, uClock * 9.0)) - 0.5;
    v += min(film, 9.0) * beat * 190.0 * uDt;
  }
  float roll = noise(vec2(x * 0.012 + 3.0, uClock * 1.3)) + 0.7 * noise(vec2(x * 0.031 + 11.0, uClock * 2.1)) - 0.85;
  v += roll * uSwell * (1.0 - smoothstep(0.0, 0.25, vUv.y)) * uDt;
  vec2 d = (vec2(x, gl_FragCoord.y * uView.x / float(textureSize(uPool, 0).x)) - uPoke.xy) / max(uPoke.z, 1.0);
  v -= uPoke.w * exp(-dot(d, d)) * uDt;
  v *= exp(-uDt * (1.1 + 9.0 * smoothstep(0.86, 1.0, vUv.y)));
  float y = (s.r + v * uDt) * exp(-uDt * 1.4);
  float over = smoothstep(3.0, 9.0, abs(y));
  outColor = vec4(clamp(y * (1.0 - 0.10 * over), -11.0, 11.0), clamp(v * (1.0 - 0.14 * over), -900.0, 900.0), 0.0, 0.0);
}
`;

const LAKE_FRAG = `
uniform sampler2D uPage;
uniform sampler2D uTone;
uniform sampler2D uZone;
uniform sampler2D uPool;
uniform vec2 uSpan;
uniform vec2 uShift;
uniform vec2 uView;
uniform vec2 uSea;
uniform vec2 uField;
uniform float uLine;
uniform float uDark;
uniform float uDpr;
uniform float uGloss;
uniform float uMirror;
uniform vec3 uDeepest;
uniform vec3 uShallow;
${NOISE}
vec3 straight(vec3 c) {
  return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(vec3(0.04045), c));
}

vec3 curved(vec3 c) {
  vec3 x = clamp(c, 0.0, 1.0);
  return mix(12.92 * x, 1.055 * pow(x, vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), x));
}

float pool(vec2 g) {
  vec2 size = vec2(textureSize(uPool, 0));
  vec2 x = g * size - 0.5;
  vec2 i = floor(x);
  vec2 f = x - i;
  vec2 f2 = f * f;
  vec2 f3 = f2 * f;
  vec2 w0 = (1.0 - 3.0 * f + 3.0 * f2 - f3) / 6.0;
  vec2 w1 = (4.0 - 6.0 * f2 + 3.0 * f3) / 6.0;
  vec2 g0 = w0 + w1;
  vec2 g1 = 1.0 - g0;
  vec2 a = (w1 / g0 - 0.5 + i) / size;
  vec2 b = (f3 / 6.0 / g1 + 1.5 + i) / size;
  float top = texture(uPool, a).r * g0.x + texture(uPool, vec2(b.x, a.y)).r * g1.x;
  float low = texture(uPool, vec2(a.x, b.y)).r * g0.x + texture(uPool, b).r * g1.x;
  return top * g0.y + low * g1.y;
}

vec4 mirrored(vec2 m) {
  if (m.y < 0.0 || m.x < 0.0 || m.x > uView.x) return vec4(0.0);
  vec2 q = (m - uShift) / uSpan;
  vec3 shown = texture(uPage, m / uView).rgb;
  vec4 tone = texture(uTone, q);
  float picture = smoothstep(0.3, 0.7, texture(uZone, q).r);
  float letter = tone.a > 0.5 ? smoothstep(0.08, 0.42, distance(shown, tone.rgb / tone.a) / 1.732) * (1.0 - picture) : 0.0;
  vec3 colour = straight(shown);
  if (uDark > 0.5) return vec4(colour, 1.0);
  float warm = max(max(colour.r, colour.g), colour.b);
  float hue = warm - min(min(colour.r, colour.g), colour.b);
  float solid = max(picture, smoothstep(0.05, 0.3, hue) * (1.0 - tone.a));
  vec3 bone = vec3(0.86, 0.74, 0.68);
  return vec4(mix(colour * solid, bone, letter), max(solid, letter));
}

void main() {
  vec2 p = vec2(vUv.x * uSea.x, uLine - 24.0 + vUv.y * (uSea.y + 24.0));
  float rise = pool(vec2(p.x / uView.x, 0.004));
  float line = uLine - rise * 1.5 - 1.6 * (noise(vec2(p.x * 0.011, 4.0)) - 0.5);
  float d = p.y - line;
  float edge = clamp(d * uDpr + 0.5, 0.0, 1.0);
  if (d < -7.0) {
    outColor = vec4(0.0);
    return;
  }
  float reach = max(d, 0.0);
  float far = reach / (0.24 + 0.55 * reach / max(uView.y, 1.0));
  float open = 1.0 + 0.35 * reach / uView.y;
  vec2 g = vec2((p.x - uView.x * 0.5) / open / uView.x + 0.5, far / uField.y);
  vec2 e = vec2(2.2 / uView.x, 2.2 / uField.y);
  float gx = (pool(g + vec2(e.x, 0.0)) - pool(g - vec2(e.x, 0.0))) / 4.4;
  float gz = (pool(g + vec2(0.0, e.y)) - pool(g - vec2(0.0, e.y))) / 4.4;
  float cosine = clamp(0.1 + 0.5 * reach / uView.y + gz * 0.55, 0.02, 1.0);
  float fresnel = 0.0233 + 0.9767 * pow(1.0 - cosine, 5.0);
  vec2 bend = vec2(gx * (26.0 + reach * 0.55), gz * (34.0 + reach * 0.8));
  vec2 m = vec2(p.x + bend.x, line - reach * 1.02 - 1.0 + bend.y);
  vec4 seen = vec4(0.0);
  float soft = 0.22 + reach * 0.0016 + 5.0 * abs(gz);
  for (int i = 0; i < 5; i++) {
    float k = float(i) - 2.0;
    seen += mirrored(m + vec2(k * 0.2, k) * soft) * (i == 2 ? 0.3 : (i == 1 || i == 3 ? 0.22 : 0.13));
  }
  float sunk = smoothstep(0.0, 0.62, reach / uView.y);
  float hold = mix(0.95, 0.62, sunk) * uMirror;
  float haze = exp(-reach / (uView.y * 0.09));
  vec3 body = mix(uDeepest, uShallow, 0.55 * haze + 0.22 * fresnel);
  vec3 colour = body * (1.0 - seen.a * hold * 0.85) + seen.rgb * hold * mix(vec3(1.0, 0.85, 0.79), vec3(0.66, 0.20, 0.17), pow(sunk, 0.8));
  float crest = gz * 1.5 - gx * 0.9;
  float glint = smoothstep(0.10, 0.34, crest) * (0.25 + 0.75 * haze);
  colour += uGloss * vec3(1.0, 0.74, 0.70) * glint * 0.1;
  float shore = (d - 1.4) / 1.1;
  float lip = exp(-shore * shore);
  float broken = 0.25 + 0.75 * noise(vec2(p.x * 0.018, 9.0));
  colour += uGloss * lip * vec3(0.85, 0.42, 0.38) * broken * 0.85;
  vec3 final = curved(colour) + (hash(gl_FragCoord.xy) - 0.5) / 255.0;
  float shade = (1.0 - edge) * smoothstep(-5.0, 0.0, d) * 0.2;
  outColor = vec4(final * edge, edge + shade * (1.0 - edge));
}
`;

const EMIT_FRAG = `
uniform float uBand;

void main() {
  float slim = max(1.0 - vInk.y * clamp(vCorner.x * 0.5 + 0.5, 0.0, 1.0), 0.06);
  vec2 q = vec2(vCorner.x, vCorner.y / slim) + 0.0001;
  vec2 size = vec2(vBox.z, vBox.w * slim);
  float r = length(q);
  float inner = min((1.0 - r) * r / length(q / size), min(size.x, size.y));
  outColor = vec4(vInk.x * max(1.0 - r * r, 0.0), 0.0, vInk.z * clamp(0.5 + inner / uBand, 0.0, 1.0), 0.0);
}
`;

const TRAIL_VERT = `
out vec2 vCorner;
out vec4 vBox;
out vec4 vInk;
uniform vec4 uPlace;
uniform sampler2D uDrips;
uniform vec2 uSpan;
uniform vec2 uDown;
uniform float uDt;
uniform float uBand;
${NOISE}${SITES}
void main() {
  ivec2 size = textureSize(uDrips, 0);
  int drop = gl_VertexID / 6;
  int k = gl_VertexID % 6;
  k = k > 2 ? k - 2 : k;
  ivec2 id = ivec2(drop % size.x, drop / size.x);
  vec4 d = texelFetch(uDrips, id, 0);
  vec2 corner = vec2(float(k & 1), float(k >> 1)) * 2.0 - 1.0;
  float trail = d.w * uDt;
  float halfWide = d.z * 1.75 + uBand * 0.5 + 1.0;
  vec2 q = vec2(corner.x * halfWide, corner.y > 0.0 ? halfWide : -halfWide - trail);
  vCorner = q;
  vBox = vec4(d.z, trail, uBand, 0.0);
  vInk = vec4(0.0);
  vec2 p = homeOf(vec2(id) + uBase) + d.xy + uDown * q.y + vec2(uDown.y, -uDown.x) * q.x;
  gl_Position = d.z > 0.0 ? vec4(p / uSpan * uPlace.xy + uPlace.zw, 0.0, 1.0) : vec4(-2.0, -2.0, 0.0, 1.0);
}
`;

const TRAIL_FRAG = `
void main() {
  float y = vCorner.y < 0.0 ? min(vCorner.y + vBox.y, 0.0) : vCorner.y;
  float far = length(vec2(vCorner.x, y));
  float head = length(vec2(vCorner.x, vCorner.y < 0.0 ? vCorner.y * 0.72 : vCorner.y));
  outColor = vec4(0.0, clamp(0.5 + (vBox.x * 1.24 - head) / vBox.z, 0.0, 1.0), clamp(0.5 + (vBox.x - far) / vBox.z, 0.0, 1.0), 0.0);
}
`;

const BEAD_FRAG = `
uniform sampler2D uPage;
uniform float uDpr;
uniform float uNative;
uniform vec3 uPaper;
${MATTER}
vec3 straight(vec3 c) {
  return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(vec3(0.04045), c));
}

vec3 curved(vec3 c) {
  vec3 x = clamp(c, 0.0, 1.0);
  return mix(12.92 * x, 1.055 * pow(x, vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), x));
}

void main() {
  float r = length(vCorner);
  float size = min(vBox.z, vBox.w);
  float lift = vInk.x;
  float blur = 1.0 + max(abs(lift) - 60.0, 0.0) * 0.045;
  if (vInk.y < 0.0) {
    float soft = 0.9 + abs(lift) * 0.02;
    float shade = (1.0 - smoothstep(1.0 - min(soft, 0.95), 1.0, r)) * -vInk.y;
    outColor = vec4(0.05 * shade, 0.0, 0.0, shade);
    return;
  }
  float feather = (0.5 / uDpr + blur - 1.0) / max(size, 0.5);
  float cover = (1.0 - smoothstep(1.0 - feather * 2.0, 1.0, r)) * vInk.y;
  if (cover <= 0.002) discard;
  float dome = sqrt(max(1.0 - r * r, 0.0));
  float tall = size * mix(0.62, 0.95, clamp(lift * 0.05, 0.0, 1.0));
  float c = cos(vInk.w);
  float s = sin(vInk.w);
  vec2 q = vCorner / vBox.zw * tall / max(dome, 0.16);
  vec2 slope = vec2(q.x * c - q.y * s, q.x * s + q.y * c) * -1.0;
  slope *= min(1.0, 7.0 / max(length(slope), 0.001));
  float h = max(dome * tall, 1.4);
  vec3 under = uNative > 0.5 ? straight(texture(uPage, vBox.xy / uView + vCorner * 0.6 * size / uView).rgb) : straight(uPaper);
  vec3 colour = blood(under, slope, h * uThick * 2.0, mirror(vBox.xy, slope), 0.6 / max(size, 0.5), 1.0);
  outColor = vec4(curved(colour) * cover, cover);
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
  edge: EDGE_FRAG,
  tiles: TILES_FRAG,
  grow: GROW_FRAG,
  lean: LEAN_FRAG,
  mass: MASS_FRAG,
  skin: SKIN_FRAG,
  broad: BROAD_FRAG,
  tint: TINT_FRAG,
  light: LIGHT_FRAG,
  gleam: GLEAM_FRAG,
  halo: HALO_FRAG,
  grain: GRAIN_FRAG,
  film: FILM_FRAG,
  wave: WAVE_FRAG,
  lake: LAKE_FRAG,
};

const QUADS = { emit: EMIT_FRAG, bead: BEAD_FRAG, trail: TRAIL_FRAG };

type ShaderName = keyof typeof SHADERS;
type QuadName = keyof typeof QUADS;

const TILED = new Set<ShaderName>(["bank", "flux", "smooth", "apply", "melt", "drift", "lean", "mass", "skin", "broad", "tint", "light", "gleam", "halo", "edge"]);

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

const HEAD = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
`;

const SCREEN_VERT = `${HEAD}
out vec2 vUv;
uniform vec4 uPlace;
void main() {
  vUv = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  gl_Position = vec4(vUv * uPlace.xy + uPlace.zw, 0.0, 1.0);
}
`;

const TILE_VERT = `${HEAD}
out vec2 vUv;
uniform vec4 uPlace;
uniform sampler2D uTiles;
uniform vec2 uTileUv;
uniform vec4 uPick;
void main() {
  ivec2 size = textureSize(uTiles, 0);
  int id = gl_VertexID / 6;
  int k = gl_VertexID % 6;
  k = k > 2 ? k - 2 : k;
  ivec2 tile = ivec2(id % size.x, id / size.x);
  float on = step(0.5, dot(texelFetch(uTiles, tile, 0), uPick));
  vec2 corner = vec2(float(k & 1), float(k >> 1));
  vUv = min((vec2(tile) + corner) * uTileUv, vec2(1.0));
  gl_Position = vec4(mix(vec2(-2.0), vUv * uPlace.xy + uPlace.zw, on), 0.0, 1.0);
}
`;

const QUAD_VERT = `${HEAD}
layout(location = 0) in vec4 aBox;
layout(location = 1) in vec4 aInk;
out vec2 vCorner;
out vec4 vBox;
out vec4 vInk;
uniform vec4 uPlace;
uniform vec2 uSpan;
uniform float uGrow;
void main() {
  vCorner = (vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1)) * 2.0 - 1.0) * (1.0 + uGrow / aBox.zw);
  vBox = aBox;
  vInk = aInk;
  float c = cos(aInk.w);
  float s = sin(aInk.w);
  vec2 o = vCorner * aBox.zw;
  vec2 p = aBox.xy + vec2(o.x * c - o.y * s, o.x * s + o.y * c);
  gl_Position = vec4(p / uSpan * uPlace.xy + uPlace.zw, 0.0, 1.0);
}
`;

interface GlPlane extends Plane {
  texture: WebGLTexture;
  frame: WebGLFramebuffer;
  options: PlaneOptions;
}

interface GlProgram {
  program: WebGLProgram;
  uniforms: Map<string, [WebGLUniformLocation, number]> | null;
}

function createGl(output: HTMLCanvasElement, ready: () => void): Gfx | null {
  const context = output.getContext("webgl2", {
    alpha: true,
    depth: false,
    stencil: false,
    antialias: false,
    premultipliedAlpha: true,
    powerPreference: "high-performance",
  });
  if (!context || context.isContextLost()) return null;
  const gl = context;
  const wide = gl.getExtension("EXT_color_buffer_float");
  if (!wide && !gl.getExtension("EXT_color_buffer_half_float")) return null;
  const parallel = gl.getExtension("KHR_parallel_shader_compile");

  let state: "waiting" | "live" | "still" = "waiting";
  let lost = false;
  let gone = false;
  let tiles: GlPlane | null = null;
  const planes: GlPlane[] = [];
  const shaders: WebGLShader[] = [];
  const programs = new Map<string, GlProgram>();

  function shader(type: number, text: string) {
    const value = gl.createShader(type)!;
    gl.shaderSource(value, text);
    gl.compileShader(value);
    shaders.push(value);
    return value;
  }

  function link(name: string, vertex: WebGLShader, fragment: WebGLShader) {
    const program = gl.createProgram()!;
    gl.attachShader(program, vertex);
    gl.attachShader(program, fragment);
    gl.linkProgram(program);
    programs.set(name, { program, uniforms: null });
  }

  function compile() {
    const screenVertex = shader(gl.VERTEX_SHADER, SCREEN_VERT);
    const tileVertex = shader(gl.VERTEX_SHADER, TILE_VERT);
    const quadVertex = shader(gl.VERTEX_SHADER, QUAD_VERT);
    for (const [name, text] of Object.entries(SHADERS)) {
      const fragment = shader(gl.FRAGMENT_SHADER, `${HEAD}in vec2 vUv;\nout vec4 outColor;\n${text}`);
      link(name, screenVertex, fragment);
      if (TILED.has(name as ShaderName)) link(`${name}*`, tileVertex, fragment);
    }
    const trailVertex = shader(gl.VERTEX_SHADER, HEAD + TRAIL_VERT);
    for (const [name, text] of Object.entries(QUADS)) {
      link(name, name === "trail" ? trailVertex : quadVertex, shader(gl.FRAGMENT_SHADER, `${HEAD}in vec2 vCorner;\nin vec4 vBox;\nin vec4 vInk;\nout vec4 outColor;\n${text}`));
    }
    poll();
  }

  const blank = gl.createVertexArray()!;
  const boxes = gl.createBuffer()!;
  const boxArray = gl.createVertexArray()!;
  gl.bindVertexArray(boxArray);
  gl.bindBuffer(gl.ARRAY_BUFFER, boxes);
  gl.bufferData(gl.ARRAY_BUFFER, Math.max(MAX_EMIT, MAX_BEADS * 2) * QUAD * 4, gl.DYNAMIC_DRAW);
  for (let i = 0; i < 2; i++) {
    gl.enableVertexAttribArray(i);
    gl.vertexAttribPointer(i, 4, gl.FLOAT, false, QUAD * 4, i * 16);
    gl.vertexAttribDivisor(i, 1);
  }

  function finish() {
    for (const [name, entry] of programs) {
      const { program } = entry;
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
        const logs = gl.getAttachedShaders(program)?.map((item) => gl.getShaderInfoLog(item)).filter(Boolean).join("\n");
        console.error(`Blood: the "${name}" shader failed.`, logs || gl.getProgramInfoLog(program));
        state = "still";
        return;
      }
      entry.uniforms = new Map();
      const total = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS);
      for (let i = 0; i < total; i++) {
        const info = gl.getActiveUniform(program, i)!;
        const key = info.name.replace("[0]", "");
        entry.uniforms.set(key, [gl.getUniformLocation(program, info.name)!, info.type]);
      }
    }
    for (const item of shaders) gl.deleteShader(item);
    state = "live";
  }

  let timer = 0;
  function poll() {
    if (lost || gone || state !== "waiting") return;
    if (parallel) {
      for (const { program } of programs.values()) {
        if (!gl.getProgramParameter(program, parallel.COMPLETION_STATUS_KHR)) {
          timer = window.setTimeout(poll, 16);
          return;
        }
      }
    }
    finish();
    ready();
  }
  timer = window.setTimeout(compile, 0);

  function onLost(event: Event) {
    event.preventDefault();
    lost = true;
    state = "still";
  }
  output.addEventListener("webglcontextlost", onLost);

  function bind(entry: GlProgram, inputs: Inputs) {
    let unit = 0;
    for (const [name, value] of Object.entries(inputs)) {
      const slot = entry.uniforms!.get(name);
      if (!slot) continue;
      const [at, type] = slot;
      if (type === gl.SAMPLER_2D) {
        gl.activeTexture(gl.TEXTURE0 + unit);
        gl.bindTexture(gl.TEXTURE_2D, (value as GlPlane).texture);
        gl.uniform1i(at, unit++);
      } else if (type === gl.INT) gl.uniform1i(at, value as number);
      else if (type === gl.FLOAT) gl.uniform1f(at, value as number);
      else if (type === gl.FLOAT_VEC2) gl.uniform2fv(at, value as number[]);
      else if (type === gl.FLOAT_VEC3) gl.uniform3fv(at, value as number[]);
      else gl.uniform4fv(at, value as number[]);
    }
  }

  function aim(to: Plane | null, inputs: Inputs): Inputs {
    const target = to as GlPlane | null;
    gl.bindFramebuffer(gl.FRAMEBUFFER, target ? target.frame : null);
    gl.viewport(0, 0, target ? target.width : output.width, target ? target.height : output.height);
    if (target) return { ...inputs, uPlace: [2, 2, -1, -1] };
    if (inputs.uPlace) return inputs;
    const span = inputs.uSpan as number[];
    const shift = (inputs.uShift as number[] | undefined) ?? [0, 0];
    const view = (inputs.uView as number[] | undefined) ?? span;
    return {
      ...inputs,
      uPlace: [
        (span[0] / view[0]) * 2,
        (span[1] / view[1]) * -2,
        (shift[0] / view[0]) * 2 - 1,
        1 - (shift[1] / view[1]) * 2,
      ],
    };
  }

  function allocate(plane: GlPlane, width: number, height: number) {
    const { format, smooth } = plane.options;
    gl.bindTexture(gl.TEXTURE_2D, plane.texture);
    const filter = smooth ? gl.LINEAR : gl.NEAREST;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    const wrap = plane.options.tile ? gl.REPEAT : gl.CLAMP_TO_EDGE;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
    const inner = format === "byte" ? gl.RGBA8 : format === "full" && wide ? gl.RGBA32F : gl.RGBA16F;
    const type = format === "byte" ? gl.UNSIGNED_BYTE : format === "full" && wide ? gl.FLOAT : gl.HALF_FLOAT;
    gl.texImage2D(gl.TEXTURE_2D, 0, inner, width, height, 0, gl.RGBA, type, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, plane.frame);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, plane.texture, 0);
    plane.width = width;
    plane.height = height;
  }

  const self: Gfx = {
    state: () => state,
    ratio: () => getCanvasPixelRatio(output, gl),
    resize(width, height) {
      if (output.width !== width) output.width = width;
      if (output.height !== height) output.height = height;
    },
    plane(planeOptions) {
      const value: GlPlane = {
        texture: gl.createTexture()!,
        frame: gl.createFramebuffer()!,
        width: 0,
        height: 0,
        options: planeOptions,
      };
      allocate(value, 1, 1);
      self.wipe(value);
      planes.push(value);
      return value;
    },
    fit(plane, width, height) {
      if (plane.width === width && plane.height === height) return false;
      allocate(plane as GlPlane, width, height);
      self.wipe(plane);
      return true;
    },
    wipe(plane) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, (plane as GlPlane).frame);
      gl.clearBufferfv(gl.COLOR, 0, ((plane as GlPlane).options.clear ?? [0, 0, 0, 0]) as number[]);
    },
    send(plane, canvas) {
      if (lost) return false;
      const target = plane as GlPlane;
      gl.bindTexture(gl.TEXTURE_2D, target.texture);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      try {
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
      } catch {
        return false;
      }
      target.width = canvas.width;
      target.height = canvas.height;
      return true;
    },
    begin() {
      gl.disable(gl.BLEND);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
    },
    pass(name, to, inputs, pick, area) {
      if (name === "grow") tiles = to as GlPlane;
      const tiled = pick !== undefined && tiles !== null;
      const entry = programs.get(tiled ? `${name}*` : name)!;
      gl.useProgram(entry.program);
      gl.bindVertexArray(blank);
      const all = aim(to, inputs);
      if (!tiled) {
        bind(entry, all);
        if (name === "lake" || name === "film") {
          gl.enable(gl.BLEND);
          gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        }
        if (area) {
          gl.enable(gl.SCISSOR_TEST);
          gl.scissor(area[0], area[1], area[2], area[3]);
        }
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        gl.disable(gl.SCISSOR_TEST);
        gl.disable(gl.BLEND);
        return;
      }
      const grid = inputs.uGrid as number[];
      bind(entry, { ...all, uTiles: tiles!, uTileUv: [TILE / grid[0], TILE / grid[1]], uPick: pick });
      gl.drawArrays(gl.TRIANGLES, 0, 6 * tiles!.width * tiles!.height);
    },
    quads(name, to, data, count, inputs) {
      if (count === 0) return;
      const entry = programs.get(name)!;
      gl.useProgram(entry.program);
      gl.bindVertexArray(data ? boxArray : blank);
      if (data) {
        gl.bindBuffer(gl.ARRAY_BUFFER, boxes);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, data, 0, count * QUAD);
      }
      bind(entry, aim(to, inputs));
      gl.enable(gl.BLEND);
      gl.blendEquation(to ? gl.MAX : gl.FUNC_ADD);
      gl.blendFunc(gl.ONE, to ? gl.ONE : gl.ONE_MINUS_SRC_ALPHA);
      if (data) gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
      else gl.drawArrays(gl.TRIANGLES, 0, 6 * count);
      gl.blendEquation(gl.FUNC_ADD);
      gl.disable(gl.BLEND);
    },
    end() {},
    destroy() {
      gone = true;
      window.clearTimeout(timer);
      output.removeEventListener("webglcontextlost", onLost);
      if (lost) return;
      for (const { program } of programs.values()) gl.deleteProgram(program);
      for (const plane of planes) {
        gl.deleteTexture(plane.texture);
        gl.deleteFramebuffer(plane.frame);
      }
      gl.deleteBuffer(boxes);
      gl.deleteVertexArray(boxArray);
      gl.deleteVertexArray(blank);
    },
  };
  return self;
}

export function createBlood(elements: BloodElements, options: BloodOptions = {}): BloodInstance | null {
  if (typeof window === "undefined") return null;
  return createBloodEngine(elements, options, createGl);
}
