import { getCanvasPixelRatio, createCanvasResizeObserver } from "../canvas-viewport";
import { isHtmlInCanvasBlocked, prepareHtmlInCanvas, drawHtmlInCanvas } from "../html-in-canvas";
import { resolveOptions } from "../options";

export type HeatmapRevealLayer = "page" | "overlay";

export interface HeatmapRevealOptions {
  /** Shows the heatmap while true. Switching to false burns it away to reveal the content. */
  loading?: boolean;
  /** "page" draws the live content into the effect, so it surfaces through thermal colors and heat shimmer as the heat clears (html-in-canvas; elsewhere it falls back to "overlay"). "overlay" keeps the content in the page and draws the heat over it. */
  layer?: HeatmapRevealLayer;
  /** The element keeps its own size and the content scrolls inside it, instead of growing with the content. Use it to cover a whole page or a fixed panel. */
  fill?: boolean;
  /** Heat colors from cold to hot, as CSS colors. Leave it out for a thermal ramp that suits the page: blue to cream on dark backgrounds, blue to red on light ones. */
  colors?: string[];
  /** Color behind the heat, as any CSS color. "transparent" lets the page show through. */
  background?: string;
  /** How far the heat bleeds out around each block (0 to 1). */
  spread?: number;
  /** Soft light the heat gives off into the page around it (0 to 1). */
  glow?: number;
  /** How far past the element's edges the heat may glow, in CSS pixels, over whatever is next to it. Ignored with fill. */
  bleed?: number;
  /** How hot the blocks burn. Higher pushes more of the field into the hot colors (0 to 1). */
  intensity?: number;
  /** Hot spots drifting through the blocks while loading (0 to 1). */
  turbulence?: number;
  /** Isotherm lines rippling through the cool field (0 to 1). */
  contour?: number;
  /** Film grain over the heat (0 to 1). */
  grain?: number;
  /** Seconds the reveal takes. The heat paints in a little faster. */
  duration?: number;
  /** Speed of the drifting heat while loading. */
  speed?: number;
  /** Called when the reveal finishes. */
  onRevealed?: () => void;
}

export interface HeatmapRevealElements {
  /** The element whose layout becomes the heatmap. It is hidden while loading. */
  content: HTMLElement;
  /** Canvas the heat is drawn into, stacked over the content. */
  output: HTMLCanvasElement;
  /** canvas[layoutsubtree] holding the content, for layer "page". */
  source?: HTMLCanvasElement | null;
}

export interface HeatmapRevealInstance {
  setOptions: (options: HeatmapRevealOptions) => void;
  /** Re-reads the content's layout. Changes the engine can observe are picked up on their own. */
  refresh: () => void;
  resize: () => void;
  destroy: () => void;
}

type PaintableCanvas = HTMLCanvasElement & {
  onpaint?: (() => void) | null;
  requestPaint?: () => void;
};

type ElementImageContext = CanvasRenderingContext2D & {
  drawElementImage?: (element: Element, x: number, y: number) => void;
};

type Rgb = [number, number, number];
type Rgba = [number, number, number, number];
type Settings = Required<Omit<HeatmapRevealOptions, "onRevealed">>;

const DEFAULT_COLORS = [
  "#0b1238",
  "#1f3ca3",
  "#3265e7",
  "#6bd8ff",
  "#ffe77a",
  "#ff9a1f",
  "#ff4d00",
  "#fff3de",
];
const LIGHT_COLORS = [
  "#dbe8ff",
  "#b4d2ff",
  "#86cdfa",
  "#ffe48a",
  "#ffa13a",
  "#ff5a1f",
  "#e0301e",
];

const DEFAULTS: Settings = {
  loading: false,
  layer: "page",
  fill: false,
  colors: DEFAULT_COLORS,
  background: "transparent",
  spread: 0.5,
  glow: 0.6,
  bleed: 48,
  intensity: 0.5,
  turbulence: 0.5,
  contour: 0,
  grain: 0.1,
  duration: 1.6,
  speed: 1,
};

const MASK_MAX = 560;
const RAMP_SIZE = 256;
const FIELD_BLEND = 0.3;
const MEASURE_GAP = 0.12;
const PEAK_BINS = 64;
const REPLACED = new Set([
  "IMG",
  "VIDEO",
  "CANVAS",
  "IFRAME",
  "OBJECT",
  "EMBED",
  "INPUT",
  "TEXTAREA",
  "SELECT",
  "svg",
  "SVG",
]);

const VERT = `#version 300 es
layout(location = 0) in vec2 aPos;
out vec2 vUv;
void main() {
  vUv = vec2(aPos.x * 0.5 + 0.5, 0.5 - aPos.y * 0.5);
  gl_Position = vec4(aPos, 0.0, 1.0);
}`;

const FRAG = `#version 300 es
precision highp float;
precision highp int;
in vec2 vUv;
uniform sampler2D uField;
uniform sampler2D uFieldPrev;
uniform sampler2D uRamp;
uniform sampler2D uContent;
uniform vec2 uSize;
uniform float uTime;
uniform float uPaint;
uniform float uReveal;
uniform float uFade;
uniform float uFieldMix;
uniform vec4 uBackground;
uniform float uGain;
uniform float uTurbulence;
uniform float uContour;
uniform float uGrain;
uniform float uHaze;
uniform float uContentOn;
uniform float uFadeEnd;
uniform vec4 uContentRect;
uniform vec3 uPage;
uniform float uWarp;
uniform float uGlow;
uniform float uCool;
uniform float uEdge;
uniform float uHide;
out vec4 outColor;

uint pcg(uvec2 v) {
  v = v * 1664525u + 1013904223u;
  v.x += v.y * 1664525u;
  v.y += v.x * 1664525u;
  v ^= v >> 16u;
  v.x += v.y * 1664525u;
  v.y += v.x * 1664525u;
  v ^= v >> 16u;
  return v.x;
}

float hash(vec2 p) {
  return float(pcg(uvec2(ivec2(floor(p)) + 8192))) / 4294967296.0;
}

float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = p - i;
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash(i);
  float b = hash(i + vec2(1.0, 0.0));
  float c = hash(i + vec2(0.0, 1.0));
  float d = hash(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

vec3 ramp(float h) {
  return texture(uRamp, vec2(clamp(h, 0.0, 1.0) * 0.99609375 + 0.001953125, 0.5)).rgb;
}

float smax(float a, float b, float k) {
  float m = max(k - abs(a - b), 0.0) / k;
  return max(a, b) + m * m * k * 0.25;
}

void main() {
  vec2 p = vUv * uSize;
  float t = uTime;
  vec2 flow = vec2(
    vnoise(p / 210.0 + vec2(t * 0.14, 3.1)),
    vnoise(p / 210.0 + vec2(17.3, 5.7 - t * 0.13))
  ) - 0.5;
  flow += 0.5 * (vec2(
    vnoise(p / 70.0 + vec2(t * 0.27, 41.0)),
    vnoise(p / 70.0 + vec2(29.0, t * 0.24))
  ) - 0.5);
  vec2 fuv = vUv + flow * uWarp / uSize;
  vec4 f = mix(texture(uFieldPrev, fuv), texture(uField, fuv), uFieldMix);

  vec2 q = p / 110.0;
  float drift = 0.65 * vnoise(q + vec2(t * 0.11, -t * 0.07))
    + 0.35 * vnoise(q * 2.07 + vec2(11.3 - t * 0.13, 11.3 + t * 0.09));
  float heat = min(uGain * (0.3 * f.r + 0.55 * f.g + 0.5 * f.b), 1.04);
  heat -= uTurbulence * 0.3 * f.r * smoothstep(0.38, 0.78, drift);
  float glow = min(uGlow * 1.5, 1.0) * (1.0 - exp(-(3.0 + 4.0 * uGlow) * f.a));
  float h = smax(heat, 0.14 + 0.14 * glow, 0.12);

  float wob = vnoise(p / 64.0 + vec2(t * 0.05, t * 0.2)) - 0.5;
  float iso = fract(h * 8.0 - t * 0.12 + wob * 0.35);
  float line = smoothstep(0.0, 0.06, iso) * (1.0 - smoothstep(0.06, 0.16, iso));
  float cool = smoothstep(0.03, 0.12, h) * (1.0 - smoothstep(0.3, 0.55, h));
  h += uContour * line * cool * 0.12;
  float level = h;
  float body = pow(smoothstep(0.0, uFadeEnd, heat), 1.25);
  h += uGrain * 0.07 * body * (hash(p + floor(t * 24.0) * vec2(37.0, 91.0)) - 0.5);
  float a = 1.0 - (1.0 - body * (1.0 - 0.6 * uCool)) * (1.0 - glow * (1.0 - uCool));

  float sparkle = 0.0;
  float painted = 1.0;
  if (uPaint < 1.0) {
    float band = 0.14;
    float waver = (vnoise(vec2(p.x / 150.0, 3.0 + t * 0.6)) - 0.5) * 0.06;
    float front = mix(-band - 0.04, 1.04 + band, uPaint) + waver;
    float d = (front - vUv.y) / band;
    vec2 cell = floor(p / 3.0);
    float r1 = hash(cell + floor(t * 30.0) * vec2(31.0, 57.0));
    float r2 = hash(cell * 1.7 + 91.0);
    float k = clamp(d, 0.0, 1.0);
    float on = d >= 1.0 ? 1.0 : (d <= 0.0 ? 0.0 : step(r1, k * 1.25 + 0.18));
    float ui = smoothstep(0.15, 0.6, body);
    sparkle = d > 0.0 && d < 1.0 ? (1.0 - k) * on * ui : 0.0;
    h = mix(h, level + (1.04 - level) * (0.3 + 0.7 * r2), sparkle);
    painted = mix(smoothstep(0.0, 1.0, d), on, ui);
  }

  vec3 col = ramp(h);
  a = max(a, sparkle);

  float open = 0.0;
  float behind = 0.0;
  if (uReveal < 1.5) {
    float burn = 0.65 * vnoise(p / 130.0 + vec2(t * 0.18, 5.0))
      + 0.35 * vnoise(p / 46.0 + vec2(2.0, -t * 0.3)) - 0.5;
    float hn = level + burn * 0.2;
    open = smoothstep(uReveal - 0.04, uReveal + 0.16, hn);
    behind = open * (1.0 - smoothstep(uReveal, uReveal + 0.4, hn)) * uFade;
  }
  float shown = 1.0 - (1.0 - open) * uFade;

  vec2 inset = min(p, uSize - p);
  float frame = smoothstep(0.0, uEdge, min(inset.x, inset.y));
  float heatA = a * painted * (1.0 - open) * frame * uFade;
  float backA = uBackground.a * painted * (1.0 - shown);
  float hideA = 0.0;
  if (uHide > 0.5) {
    float near = mix(texture(uFieldPrev, vUv).g, texture(uField, vUv).g, uFieldMix);
    hideA = (1.0 - shown) * smoothstep(0.0, 0.2, near);
  }
  vec3 rgb = uBackground.rgb * backA + uPage * hideA * (1.0 - backA);
  float alpha = backA + hideA * (1.0 - backA);
  rgb = col * heatA + rgb * (1.0 - heatA);
  alpha = heatA + alpha * (1.0 - heatA);

  if (uContentOn > 0.5) {
    vec2 wave = vec2(
      vnoise(p / 22.0 + vec2(t * 1.3, 0.0)),
      vnoise(p / 22.0 + vec2(7.7, 7.7 + t * 1.1))
    ) - 0.5;
    vec2 cuv = (p - uContentRect.xy) / uContentRect.zw;
    bool inside = all(greaterThanEqual(cuv, vec2(0.0))) && all(lessThanEqual(cuv, vec2(1.0)));
    vec4 c = inside ? texture(uContent, cuv + wave * uHaze * behind * 8.0 / uContentRect.zw) : vec4(0.0);
    float contrast = clamp(length(c.rgb / max(c.a, 0.0001) - uPage) * 1.2, 0.0, 1.0) * c.a;
    vec3 thermal = ramp(0.15 + 0.85 * contrast) * c.a;
    c.rgb = mix(c.rgb, thermal, behind * 0.85 * uHaze * smoothstep(0.04, 0.2, contrast));
    c *= shown;
    rgb += c.rgb * (1.0 - alpha);
    alpha += c.a * (1.0 - alpha);
  }
  rgb += (hash(p * 1.37 + 0.5) - 0.5) / 255.0 * alpha;
  outColor = vec4(rgb, alpha);
}`;

interface FrameParams {
  width: number;
  height: number;
  time: number;
  paint: number;
  reveal: number;
  fade: number;
  fieldMix: number;
  background: Rgba;
  gain: number;
  turbulence: number;
  contour: number;
  grain: number;
  haze: number;
  content: boolean;
  fadeEnd: number;
  contentRect: [number, number, number, number];
  page: Rgb;
  warp: number;
  glow: number;
  cool: number;
  edge: number;
  hide: boolean;
}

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

const colorProbe: { ctx: CanvasRenderingContext2D | null } = { ctx: null };

function readColor(value: string): Rgba | null {
  if (typeof document === "undefined") return null;
  if (!colorProbe.ctx) {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 1;
    colorProbe.ctx = canvas.getContext("2d", { willReadFrequently: true });
  }
  const ctx = colorProbe.ctx;
  if (!ctx) return null;
  ctx.clearRect(0, 0, 1, 1);
  ctx.fillStyle = "#000";
  ctx.fillStyle = value;
  ctx.fillRect(0, 0, 1, 1);
  const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
  if (a === 0) return [0, 0, 0, 0];
  return [r / 255 / (a / 255), g / 255 / (a / 255), b / 255 / (a / 255), a / 255];
}

function toLinear(value: number) {
  return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
}

function toSrgb(value: number) {
  const v = Math.min(Math.max(value, 0), 1);
  return v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055;
}

function toOklab([r, g, b]: Rgb): Rgb {
  const lr = toLinear(r);
  const lg = toLinear(g);
  const lb = toLinear(b);
  const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
  const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
  const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

function fromOklab([L, A, B]: Rgb): Rgb {
  const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3;
  const m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3;
  const s = (L - 0.0894841775 * A - 1.291485548 * B) ** 3;
  return [
    toSrgb(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
    toSrgb(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
    toSrgb(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s),
  ];
}

function buildRamp(colors: string[]): Uint8Array {
  const stops = colors
    .map((value) => readColor(value))
    .filter((value): value is Rgba => value !== null)
    .map((value) => toOklab([value[0], value[1], value[2]]));
  const list = stops.length ? stops : DEFAULT_COLORS.map((value) => toOklab(readColor(value)!.slice(0, 3) as Rgb));
  if (list.length === 1) list.push(list[0]);
  const data = new Uint8Array(RAMP_SIZE * 4);
  for (let i = 0; i < RAMP_SIZE; i++) {
    const x = (i / (RAMP_SIZE - 1)) * (list.length - 1);
    const k = Math.min(Math.floor(x), list.length - 2);
    const f = x - k;
    const a = list[k];
    const b = list[k + 1];
    const rgb = fromOklab([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f]);
    data[i * 4] = Math.round(rgb[0] * 255);
    data[i * 4 + 1] = Math.round(rgb[1] * 255);
    data[i * 4 + 2] = Math.round(rgb[2] * 255);
    data[i * 4 + 3] = 255;
  }
  return data;
}

function colorAlpha(value: string): number {
  if (!value || value === "transparent") return 0;
  const slash = /\/\s*([\d.]+)(%?)\s*\)$/.exec(value);
  if (slash) return Number(slash[1]) / (slash[2] ? 100 : 1);
  const rgba = /^rgba\(([^)]+)\)$/.exec(value);
  if (rgba) return Number(rgba[1].split(",")[3] ?? 1);
  return 1;
}

const colorCache = new Map<string, Rgba | null>();

function cachedColor(value: string): Rgba | null {
  if (!colorCache.has(value)) {
    if (colorCache.size > 256) colorCache.clear();
    colorCache.set(value, readColor(value));
  }
  return colorCache.get(value) ?? null;
}

function mixOver(top: Rgba, under: Rgb): Rgb {
  const a = top[3];
  return [top[0] * a + under[0] * (1 - a), top[1] * a + under[1] * (1 - a), top[2] * a + under[2] * (1 - a)];
}

function colorDistance(a: Rgb, b: Rgb): number {
  return Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]), Math.abs(a[2] - b[2]));
}

function lengthOf(value: string, size: number): number {
  const amount = parseFloat(value) || 0;
  return value.trim().endsWith("%") ? (amount / 100) * size : amount;
}

function boxBlur(src: Float32Array, tmp: Float32Array, w: number, h: number, radius: number) {
  const r = Math.max(1, Math.round(radius));
  const inv = 1 / (2 * r + 1);
  for (let pass = 0; pass < 3; pass++) {
    for (let y = 0; y < h; y++) {
      const row = y * w;
      let acc = 0;
      for (let x = 0; x <= Math.min(r, w - 1); x++) acc += src[row + x];
      for (let x = 0; x < w; x++) {
        tmp[row + x] = acc * inv;
        const add = x + r + 1;
        const sub = x - r;
        if (add < w) acc += src[row + add];
        if (sub >= 0) acc -= src[row + sub];
      }
    }
    for (let x = 0; x < w; x++) {
      let acc = 0;
      for (let y = 0; y <= Math.min(r, h - 1); y++) acc += tmp[y * w + x];
      for (let y = 0; y < h; y++) {
        src[y * w + x] = acc * inv;
        const add = y + r + 1;
        const sub = y - r;
        if (add < h) acc += tmp[add * w + x];
        if (sub >= 0) acc -= tmp[sub * w + x];
      }
    }
  }
}

function clamp01(value: number) {
  return Math.min(Math.max(value, 0), 1);
}

export function createHeatmapReveal(
  elements: HeatmapRevealElements,
  options: HeatmapRevealOptions = {},
): HeatmapRevealInstance | null {
  const { content, output } = elements;
  const source = elements.source ?? null;
  const { onRevealed: firstCallback, ...firstOptions } = options;
  const config: Settings = { ...DEFAULTS, ...resolveOptions(DEFAULTS, firstOptions) };
  let onRevealed = firstCallback ?? null;

  const nested = Boolean(source && source.contains(content));
  const sourceCtx = nested ? (source!.getContext("2d") as ElementImageContext | null) : null;
  const paintable = source as PaintableCanvas | null;
  const htmlInCanvas = Boolean(
    nested &&
    !isHtmlInCanvasBlocked() &&
    sourceCtx &&
    typeof sourceCtx.drawElementImage === "function" &&
    typeof paintable?.requestPaint === "function",
  );
  if (nested && !htmlInCanvas) return null;
  if (!rendererSupported()) return null;
  if (htmlInCanvas) prepareHtmlInCanvas(source!, content);
  const pageMode = htmlInCanvas;

  type Phase = "idle" | "loading" | "revealing";
  let phase: Phase = "idle";
  let paint = 1;
  let reveal = 0;
  let clock = 0;
  let fieldMix = 1;
  let hasField = false;
  let fieldDirty = true;
  let lastMeasure = -Infinity;
  let contentDirty = false;
  let destroyed = false;
  let failed = false;
  let raf = 0;
  let running = false;
  let lastTime = 0;
  let visible = true;
  let intersecting = true;
  let dpr = 1;
  let cssW = 1;
  let cssH = 1;
  let background: Rgba = [0, 0, 0, 0];
  let fadeEnd = 0.2;
  let peakHeat = 1;
  let autoColors = !firstOptions.colors;
  let lightPage = false;
  let bleedApplied = -1;
  let contentRect: [number, number, number, number] = [0, 0, 1, 1];
  let pageRgb: Rgb = [1, 1, 1];
  const outputStyle = {
    inset: output.style.inset,
    width: output.style.width,
    height: output.style.height,
  };
  const sourceHeight = source?.style.height ?? "";
  let heightSet = false;
  let rampData = buildRamp(autoColors ? DEFAULT_COLORS : config.colors);
  let rampDirty = true;

  const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
  let reducedMotion = motionQuery.matches;

  const maskCanvas = document.createElement("canvas");
  const maskCtx = maskCanvas.getContext("2d", { willReadFrequently: true });
  const range = document.createRange();

  let gl: WebGL2RenderingContext | null = null;
  let glFailed = false;
  let glReady = false;
  let program: WebGLProgram | null = null;
  let uniforms: Record<string, WebGLUniformLocation | null> = {};
  let vao: WebGLVertexArrayObject | null = null;
  let quadBuffer: WebGLBuffer | null = null;
  let fieldTextures: WebGLTexture[] = [];
  let fieldIndex = 0;
  let rampTexture: WebGLTexture | null = null;
  let contentTexture: WebGLTexture | null = null;
  const shaders: WebGLShader[] = [];

  function rendererSupported() {
    return typeof WebGL2RenderingContext !== "undefined";
  }

  function compile(type: number, text: string) {
    const shader = gl!.createShader(type)!;
    gl!.shaderSource(shader, text);
    gl!.compileShader(shader);
    if (!gl!.getShaderParameter(shader, gl!.COMPILE_STATUS)) {
      console.error("HeatmapReveal shader error:", gl!.getShaderInfoLog(shader));
    }
    shaders.push(shader);
    return shader;
  }

  function makeTexture(filter: number) {
    const texture = gl!.createTexture()!;
    gl!.bindTexture(gl!.TEXTURE_2D, texture);
    gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_MIN_FILTER, filter);
    gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_MAG_FILTER, filter);
    gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_WRAP_S, gl!.CLAMP_TO_EDGE);
    gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_WRAP_T, gl!.CLAMP_TO_EDGE);
    gl!.texImage2D(gl!.TEXTURE_2D, 0, gl!.RGBA, 1, 1, 0, gl!.RGBA, gl!.UNSIGNED_BYTE, new Uint8Array(4));
    return texture;
  }

  function initRenderer() {
    const g = gl!;
    program = g.createProgram()!;
    g.attachShader(program, compile(g.VERTEX_SHADER, VERT));
    g.attachShader(program, compile(g.FRAGMENT_SHADER, FRAG));
    g.linkProgram(program);
    if (!g.getProgramParameter(program, g.LINK_STATUS)) {
      console.error("HeatmapReveal link error:", g.getProgramInfoLog(program));
      return false;
    }
    uniforms = {};
    const count = g.getProgramParameter(program, g.ACTIVE_UNIFORMS);
    for (let i = 0; i < count; i++) {
      const info = g.getActiveUniform(program, i);
      if (info) uniforms[info.name] = g.getUniformLocation(program, info.name);
    }
    vao = g.createVertexArray();
    g.bindVertexArray(vao);
    quadBuffer = g.createBuffer();
    g.bindBuffer(g.ARRAY_BUFFER, quadBuffer);
    g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), g.STATIC_DRAW);
    g.enableVertexAttribArray(0);
    g.vertexAttribPointer(0, 2, g.FLOAT, false, 0, 0);
    g.bindVertexArray(null);
    fieldTextures = [makeTexture(g.LINEAR), makeTexture(g.LINEAR)];
    fieldIndex = 0;
    rampTexture = makeTexture(g.LINEAR);
    contentTexture = makeTexture(g.LINEAR);
    return true;
  }

  function rendererReady() {
    if (glReady) return true;
    if (glFailed) return false;
    gl = output.getContext("webgl2", {
      alpha: true,
      premultipliedAlpha: true,
      antialias: false,
      depth: false,
      stencil: false,
    });
    if (!gl || gl.isContextLost()) {
      glFailed = true;
      return false;
    }
    output.addEventListener("webglcontextlost", onContextLost);
    glReady = initRenderer();
    if (!glReady) glFailed = true;
    return glReady;
  }

  function rendererFailed() {
    return glFailed;
  }

  function rendererResize(width: number, height: number) {
    if (output.width !== width || output.height !== height) {
      output.width = width;
      output.height = height;
    }
  }

  function rendererUploadField(data: Uint8Array, width: number, height: number) {
    if (!glReady) return;
    const g = gl!;
    fieldIndex = 1 - fieldIndex;
    g.bindTexture(g.TEXTURE_2D, fieldTextures[fieldIndex]);
    g.pixelStorei(g.UNPACK_ALIGNMENT, 1);
    g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, width, height, 0, g.RGBA, g.UNSIGNED_BYTE, data);
  }

  function rendererUploadRamp(data: Uint8Array) {
    if (!glReady) return;
    const g = gl!;
    g.bindTexture(g.TEXTURE_2D, rampTexture);
    g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, RAMP_SIZE, 1, 0, g.RGBA, g.UNSIGNED_BYTE, data);
  }

  function rendererUploadContent(image: TexImageSource) {
    if (!glReady) return;
    const g = gl!;
    g.bindTexture(g.TEXTURE_2D, contentTexture);
    g.pixelStorei(g.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, g.RGBA, g.UNSIGNED_BYTE, image);
    g.pixelStorei(g.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  }

  function rendererDraw(frame: FrameParams) {
    if (!glReady) return;
    const g = gl!;
    const u = uniforms;
    g.bindFramebuffer(g.FRAMEBUFFER, null);
    g.viewport(0, 0, output.width, output.height);
    g.disable(g.BLEND);
    g.useProgram(program);
    g.bindVertexArray(vao);
    g.activeTexture(g.TEXTURE0);
    g.bindTexture(g.TEXTURE_2D, fieldTextures[fieldIndex]);
    g.activeTexture(g.TEXTURE1);
    g.bindTexture(g.TEXTURE_2D, fieldTextures[1 - fieldIndex]);
    g.activeTexture(g.TEXTURE2);
    g.bindTexture(g.TEXTURE_2D, rampTexture);
    g.activeTexture(g.TEXTURE3);
    g.bindTexture(g.TEXTURE_2D, contentTexture);
    g.uniform1i(u.uField, 0);
    g.uniform1i(u.uFieldPrev, 1);
    g.uniform1i(u.uRamp, 2);
    g.uniform1i(u.uContent, 3);
    g.uniform2f(u.uSize, frame.width, frame.height);
    g.uniform1f(u.uTime, frame.time);
    g.uniform1f(u.uPaint, frame.paint);
    g.uniform1f(u.uReveal, frame.reveal);
    g.uniform1f(u.uFade, frame.fade);
    g.uniform1f(u.uFieldMix, frame.fieldMix);
    g.uniform4f(u.uBackground, ...frame.background);
    g.uniform1f(u.uGain, frame.gain);
    g.uniform1f(u.uTurbulence, frame.turbulence);
    g.uniform1f(u.uContour, frame.contour);
    g.uniform1f(u.uGrain, frame.grain);
    g.uniform1f(u.uHaze, frame.haze);
    g.uniform1f(u.uContentOn, frame.content ? 1 : 0);
    g.uniform1f(u.uFadeEnd, frame.fadeEnd);
    g.uniform4f(u.uContentRect, ...frame.contentRect);
    g.uniform3f(u.uPage, ...frame.page);
    g.uniform1f(u.uWarp, frame.warp);
    g.uniform1f(u.uGlow, frame.glow);
    g.uniform1f(u.uCool, frame.cool);
    g.uniform1f(u.uEdge, frame.edge);
    g.uniform1f(u.uHide, frame.hide ? 1 : 0);
    g.drawArrays(g.TRIANGLE_STRIP, 0, 4);
    g.bindVertexArray(null);
  }

  function rendererClear() {
    if (!glReady) return;
    const g = gl!;
    g.bindFramebuffer(g.FRAMEBUFFER, null);
    g.viewport(0, 0, output.width, output.height);
    g.clearColor(0, 0, 0, 0);
    g.clear(g.COLOR_BUFFER_BIT);
  }

  function rendererPixelRatio() {
    return gl ? getCanvasPixelRatio(output, gl) : getCanvasPixelRatio(output);
  }

  function rendererDestroy() {
    output.removeEventListener("webglcontextlost", onContextLost);
    if (!gl || gl.isContextLost()) return;
    const g = gl;
    g.deleteProgram(program);
    for (const shader of shaders) g.deleteShader(shader);
    g.deleteBuffer(quadBuffer);
    g.deleteVertexArray(vao);
    for (const texture of fieldTextures) g.deleteTexture(texture);
    g.deleteTexture(rampTexture);
    g.deleteTexture(contentTexture);
    glReady = false;
  }

  function onContextLost(event: Event) {
    event.preventDefault();
    glReady = false;
    glFailed = true;
    giveUp();
  }

  function setHidden(hidden: boolean) {
    content.style.opacity = hidden ? "0" : "";
    content.inert = hidden;
    if (hidden) content.setAttribute("aria-busy", "true");
    else content.removeAttribute("aria-busy");
    if (pageMode) source!.style.opacity = phase === "idle" ? "" : "0";
  }

  function giveUp() {
    if (failed) return;
    failed = true;
    phase = "idle";
    setHidden(false);
    if (pageMode) paintable!.requestPaint!();
  }

  if (htmlInCanvas) {
    paintable!.onpaint = () => {
      try {
        sourceCtx!.reset();
        if (phase === "loading" && !failed) return;
        drawHtmlInCanvas(source!, sourceCtx!, content);
        contentDirty = true;
        if (phase === "revealing") start();
      } catch {}
    };
  }

  function pageColor(): Rgb {
    for (let node = content.parentElement; node; node = node.parentElement) {
      const color = getComputedStyle(node).backgroundColor;
      if (colorAlpha(color) >= 0.5) {
        const rgba = cachedColor(color);
        if (rgba) return [rgba[0], rgba[1], rgba[2]];
      }
    }
    return [1, 1, 1];
  }

  function measure() {
    lastMeasure = performance.now() / 1000;
    fieldDirty = false;
    if (!maskCtx) return;
    const box = output.getBoundingClientRect();
    if (box.width < 1 || box.height < 1) return;
    const scale = Math.min(0.5, MASK_MAX / Math.max(box.width, box.height));
    const mw = Math.max(1, Math.round(box.width * scale));
    const mh = Math.max(1, Math.round(box.height * scale));
    maskCanvas.width = mw;
    maskCanvas.height = mh;
    const ctx = maskCtx;
    ctx.setTransform(scale, 0, 0, scale, -box.left * scale, -box.top * scale);
    ctx.fillStyle = "#fff";

    let budget = 2400;
    const fill = (x: number, y: number, w: number, h: number, radius: number, weight: number) => {
      if (w < 0.5 || h < 0.5 || budget-- <= 0) return;
      if (x + w < box.left || y + h < box.top || x > box.right || y > box.bottom) return;
      ctx.globalAlpha = weight;
      ctx.beginPath();
      const r = Math.min(radius, w / 2, h / 2);
      if (r > 0.5 && typeof ctx.roundRect === "function") ctx.roundRect(x, y, w, h, r);
      else ctx.rect(x, y, w, h);
      ctx.fill();
    };

    const boxArea = box.width * box.height;
    const walk = (parent: Element, shown: boolean, behind: Rgb) => {
      for (let node = parent.firstChild; node; node = node.nextSibling) {
        if (node.nodeType === 3) {
          if (!shown || !/\S/.test((node as Text).data)) continue;
          range.selectNodeContents(node);
          for (const rect of range.getClientRects()) {
            const bar = rect.height * 0.62;
            fill(rect.left, rect.top + (rect.height - bar) / 2, rect.width, bar, bar / 2, 1);
          }
          continue;
        }
        if (node.nodeType !== 1) continue;
        const element = node as Element;
        const style = getComputedStyle(element);
        if (style.display === "none" || parseFloat(style.opacity) === 0) continue;
        const own = style.visibility !== "hidden" && style.visibility !== "collapse";
        const replaced = REPLACED.has(element.tagName);
        const rect = element.getBoundingClientRect();
        const backdrop = rect.width * rect.height > boxArea * 0.6;
        let next = behind;
        let weight = 0;
        if (replaced) {
          weight = 1;
        } else {
          const tint = colorAlpha(style.backgroundColor) > 0.04 ? cachedColor(style.backgroundColor) : null;
          const seen = tint ? mixOver(tint, behind) : behind;
          const distinct = style.backgroundImage !== "none" || colorDistance(seen, behind) > 0.02;
          if (distinct && !backdrop) weight = 0.35;
          if (tint) next = seen;
          if (
            !weight &&
            !backdrop &&
            parseFloat(style.borderTopWidth) + parseFloat(style.borderBottomWidth) > 0 &&
            style.borderTopStyle !== "none" &&
            colorAlpha(style.borderTopColor) > 0.1
          ) {
            weight = 0.25;
          }
        }
        if (own && weight > 0) {
          const radius = lengthOf(style.borderTopLeftRadius, Math.min(rect.width, rect.height));
          fill(rect.left, rect.top, rect.width, rect.height, radius, weight);
        }
        if (!replaced) walk(element, own, next);
      }
    };
    ctx.clearRect(-1e5, -1e5, 2e5, 2e5);
    walk(content, true, pageColor());
    ctx.globalAlpha = 1;
    ctx.setTransform(1, 0, 0, 1, 0, 0);

    const pixels = ctx.getImageData(0, 0, mw, mh).data;
    const n = mw * mh;
    const raw = new Float32Array(n);
    for (let i = 0; i < n; i++) raw[i] = pixels[i * 4 + 3] / 255;
    const tmp = new Float32Array(n);
    const tight = raw.slice();
    const body = raw.slice();
    const halo = raw.slice();
    const glow = raw.slice();
    const spread = clamp01(config.spread);
    boxBlur(tight, tmp, mw, mh, 7 * scale);
    boxBlur(body, tmp, mw, mh, (16 + 14 * spread) * scale);
    boxBlur(halo, tmp, mw, mh, (28 + 36 * spread) * scale);
    boxBlur(glow, tmp, mw, mh, (80 + 100 * spread) * scale);
    const packed = new Uint8Array(n * 4);
    const bins = new Uint32Array(PEAK_BINS);
    let counted = 0;
    for (let i = 0; i < n; i++) {
      const r = clamp01(tight[i]);
      const g = clamp01(body[i]);
      const b = clamp01(halo[i]);
      packed[i * 4] = Math.round(r * 255);
      packed[i * 4 + 1] = Math.round(g * 255);
      packed[i * 4 + 2] = Math.round(b * 255);
      packed[i * 4 + 3] = Math.round(clamp01(glow[i]) * 255);
      const sum = 0.3 * r + 0.55 * g + 0.5 * b;
      if (sum > 0.08) {
        bins[Math.min(PEAK_BINS - 1, Math.floor((sum / 1.35) * PEAK_BINS))]++;
        counted++;
      }
    }
    let seen = 0;
    peakHeat = 0;
    for (let k = 0; k < PEAK_BINS; k++) {
      seen += bins[k];
      if (seen >= counted * 0.96) {
        peakHeat = ((k + 1) / PEAK_BINS) * 1.35;
        break;
      }
    }
    rendererUploadField(packed, mw, mh);
    fieldMix = hasField ? 0 : 1;
    hasField = true;
  }

  function syncSize() {
    const bleed = config.fill ? 0 : Math.max(0, Math.round(config.bleed));
    if (bleed !== bleedApplied) {
      bleedApplied = bleed;
      output.style.inset = `${-bleed}px`;
      output.style.width = `calc(100% + ${bleed * 2}px)`;
      output.style.height = `calc(100% + ${bleed * 2}px)`;
    }
    if (pageMode) {
      if (config.fill) {
        if (heightSet) source!.style.height = sourceHeight;
        heightSet = false;
      } else {
        const height = Math.ceil(content.getBoundingClientRect().height);
        if (height > 0 && source!.style.height !== `${height}px`) source!.style.height = `${height}px`;
        heightSet = height > 0;
      }
      contentRect = [bleed, bleed, Math.max(1, source!.clientWidth), Math.max(1, source!.clientHeight)];
    }
    dpr = rendererPixelRatio();
    cssW = Math.max(1, output.clientWidth);
    cssH = Math.max(1, output.clientHeight);
    rendererResize(Math.max(1, Math.round(cssW * dpr)), Math.max(1, Math.round(cssH * dpr)));
    if (pageMode) {
      const width = Math.max(1, Math.round(source!.clientWidth * dpr));
      const height = Math.max(1, Math.round(source!.clientHeight * dpr));
      if (source!.width !== width || source!.height !== height) {
        source!.width = width;
        source!.height = height;
      }
      paintable!.requestPaint!();
    }
  }

  function syncBackground() {
    background = readColor(config.background) ?? [0, 0, 0, 0];
    syncFade();
  }

  function syncFade() {
    let behind: Rgba | null = background[3] >= 0.5 ? background : null;
    for (let node = output.parentElement; !behind && node; node = node.parentElement) {
      const color = getComputedStyle(node).backgroundColor;
      if (colorAlpha(color) >= 0.5) behind = readColor(color);
    }
    const luma = (r: number, g: number, b: number) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
    const page = behind ? luma(behind[0], behind[1], behind[2]) : 1;
    const light = page > 0.5;
    if (autoColors && (light !== lightPage || rampData.length === 0)) {
      rampData = buildRamp(light ? LIGHT_COLORS : DEFAULT_COLORS);
      rampDirty = true;
    }
    lightPage = light;
    pageRgb = pageColor();
    const i = Math.round(0.1 * (RAMP_SIZE - 1)) * 4;
    const cold = luma(rampData[i] / 255, rampData[i + 1] / 255, rampData[i + 2] / 255);
    fadeEnd = 0.3 + 0.25 * Math.min(1, Math.abs(page - cold) * 1.25);
  }

  function heatGain() {
    return 0.75 + 0.5 * clamp01(config.intensity);
  }

  function burnFront(x: number) {
    const top = Math.min(Math.max(heatGain() * peakHeat + 0.1, 0.4), 1.16);
    const e = Math.min(1, x / 0.9);
    const s = 0.6 * e + 0.4 * e * e * (3 - 2 * e);
    return top - (top - 0.1) * s;
  }

  function ease(from: number, to: number, x: number) {
    const e = clamp01((x - from) / (to - from));
    return e * e * (3 - 2 * e);
  }

  function revealFade(x: number) {
    return reducedMotion ? 1 - x : 1 - ease(0.6, 1, x);
  }

  function draw() {
    const revealing = phase === "revealing";
    rendererDraw({
      width: cssW,
      height: cssH,
      time: clock,
      paint: paint >= 1 ? 1 : 1 - (1 - paint) ** 1.3,
      reveal: revealing && !reducedMotion ? burnFront(reveal) : 2,
      fade: revealing ? revealFade(reveal) : 1,
      fieldMix,
      background,
      gain: heatGain(),
      turbulence: clamp01(config.turbulence),
      contour: clamp01(config.contour),
      grain: clamp01(config.grain),
      haze: pageMode && revealing && !reducedMotion ? 1 : 0,
      content: pageMode && revealing,
      fadeEnd,
      contentRect,
      page: pageRgb,
      warp: 14 + 40 * clamp01(config.turbulence),
      glow: clamp01(config.glow),
      cool: revealing && !reducedMotion ? ease(0.2, 0.95, reveal) : 0,
      edge: Math.max(12, bleedApplied),
      hide: revealing && !pageMode,
    });
  }

  function finishReveal() {
    phase = "idle";
    setHidden(false);
    rendererClear();
    onRevealed?.();
  }

  function frame(now: number) {
    raf = 0;
    if (destroyed) return;
    if (!visible || failed || phase === "idle") {
      running = false;
      return;
    }
    const delta = Math.min(Math.max((now - lastTime) / 1000, 0), 1 / 20);
    lastTime = now;
    if (!rendererReady()) {
      if (rendererFailed()) {
        running = false;
        giveUp();
        return;
      }
      raf = requestAnimationFrame(frame);
      return;
    }
    if (rampDirty) {
      rendererUploadRamp(rampData);
      rampDirty = false;
    }
    if (fieldDirty && now / 1000 - lastMeasure >= MEASURE_GAP) measure();
    if (contentDirty) {
      if (phase === "revealing") rendererUploadContent(source!);
      contentDirty = false;
    }
    if (!reducedMotion) clock += delta * Math.max(config.speed, 0);
    fieldMix = Math.min(1, fieldMix + delta / FIELD_BLEND);
    const duration = Math.max(0.2, config.duration);
    if (paint < 1) paint = Math.min(1, paint + delta / (duration * 0.8));
    if (phase === "revealing") reveal = Math.min(1, reveal + delta / (reducedMotion ? 0.3 : duration));
    draw();
    if (phase === "revealing" && reveal >= 1) {
      finishReveal();
      running = false;
      return;
    }
    if (reducedMotion && phase === "loading" && fieldMix >= 1 && !fieldDirty) {
      running = false;
      return;
    }
    raf = requestAnimationFrame(frame);
  }

  function start() {
    if (destroyed || running || !visible || failed || phase === "idle") return;
    running = true;
    lastTime = performance.now();
    raf = requestAnimationFrame(frame);
  }

  function enterLoading() {
    syncFade();
    paint = reducedMotion || phase === "revealing" ? 1 : 0;
    phase = "loading";
    reveal = 0;
    fieldDirty = true;
    lastMeasure = -Infinity;
    setHidden(true);
    if (pageMode) sourceCtx!.reset();
    start();
  }

  function enterReveal() {
    phase = "revealing";
    reveal = 0;
    fieldDirty = true;
    lastMeasure = -Infinity;
    setHidden(false);
    if (pageMode) paintable!.requestPaint!();
    start();
  }

  function applyLoading() {
    if (failed) return;
    if (config.loading && phase !== "loading") enterLoading();
    else if (!config.loading && phase === "loading") enterReveal();
  }

  const resizer = createCanvasResizeObserver(() => {
    syncSize();
    fieldDirty = true;
    start();
  });
  resizer.observe(output);
  resizer.observe(content);

  const mutations = new MutationObserver(() => {
    fieldDirty = true;
    start();
  });
  mutations.observe(content, {
    subtree: true,
    childList: true,
    characterData: true,
    attributes: true,
    attributeFilter: ["class", "style", "src", "hidden"],
  });

  const onLoad = () => {
    fieldDirty = true;
    start();
  };
  content.addEventListener("load", onLoad, true);
  const onScroll = () => {
    if (!config.fill || phase === "idle") return;
    fieldDirty = true;
    start();
  };
  content.addEventListener("scroll", onScroll, { passive: true });
  document.fonts?.ready.then(onLoad, () => undefined);

  function syncVisibility() {
    visible = intersecting && document.visibilityState !== "hidden";
    if (visible) start();
    else if (running) {
      cancelAnimationFrame(raf);
      raf = 0;
      running = false;
    }
  }
  const intersection = new IntersectionObserver((entries) => {
    intersecting = entries[entries.length - 1]?.isIntersecting ?? true;
    syncVisibility();
  });
  intersection.observe(output);
  document.addEventListener("visibilitychange", syncVisibility);

  const themeObserver = new MutationObserver(syncFade);
  themeObserver.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["class", "style", "data-theme"],
  });
  const schemeQuery = window.matchMedia("(prefers-color-scheme: dark)");
  schemeQuery.addEventListener("change", syncFade);

  function onMotionChange() {
    reducedMotion = motionQuery.matches;
    if (reducedMotion && paint < 1) paint = 1;
    start();
  }
  motionQuery.addEventListener("change", onMotionChange);

  syncBackground();
  syncSize();
  if (!config.loading) setHidden(false);
  applyLoading();

  return {
    setOptions(next) {
      const { onRevealed: callback, ...rest } = next;
      if ("onRevealed" in next) onRevealed = callback ?? null;
      const resolved = resolveOptions(DEFAULTS, rest);
      let changed = false;
      for (const [key, value] of Object.entries(resolved)) {
        const prev = config[key as keyof Settings];
        if (Array.isArray(value) && Array.isArray(prev)) {
          if (value.length !== prev.length || value.some((item, i) => item !== prev[i])) {
            changed = true;
            break;
          }
        } else if (prev !== value) {
          changed = true;
          break;
        }
      }
      if (!changed) return;
      const before = { ...config };
      Object.assign(config, resolved);
      if ("colors" in rest) autoColors = !rest.colors;
      if (config.colors !== before.colors) {
        rampData = buildRamp(autoColors ? (lightPage ? LIGHT_COLORS : DEFAULT_COLORS) : config.colors);
        rampDirty = true;
      }
      if (config.background !== before.background || config.colors !== before.colors) syncBackground();
      if (config.spread !== before.spread) fieldDirty = true;
      if (config.fill !== before.fill || config.bleed !== before.bleed) {
        syncSize();
        fieldDirty = true;
      }
      applyLoading();
      start();
    },
    refresh() {
      fieldDirty = true;
      lastMeasure = -Infinity;
      start();
    },
    resize() {
      syncSize();
      fieldDirty = true;
      start();
    },
    destroy() {
      destroyed = true;
      cancelAnimationFrame(raf);
      resizer.disconnect();
      mutations.disconnect();
      intersection.disconnect();
      content.removeEventListener("load", onLoad, true);
      content.removeEventListener("scroll", onScroll);
      document.removeEventListener("visibilitychange", syncVisibility);
      motionQuery.removeEventListener("change", onMotionChange);
      themeObserver.disconnect();
      schemeQuery.removeEventListener("change", syncFade);
      if (htmlInCanvas) paintable!.onpaint = null;
      rendererDestroy();
      content.style.opacity = "";
      content.inert = false;
      content.removeAttribute("aria-busy");
      output.style.inset = outputStyle.inset;
      output.style.width = outputStyle.width;
      output.style.height = outputStyle.height;
      if (pageMode) {
        source!.style.opacity = "";
        if (heightSet) source!.style.height = sourceHeight;
      }
    },
  };
}
