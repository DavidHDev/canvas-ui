import { getCanvasPixelRatio } from "../canvas-viewport";
import { isHtmlInCanvasBlocked, prepareHtmlInCanvas, drawHtmlInCanvas } from "../html-in-canvas";
import { resolveOptions } from "../options";
import {
  draw as gpuDraw,
  frame as gpuFrame,
  geometry as gpuGeometry,
  init as gpuInit,
  sampler as gpuSampler,
  storage as gpuStorage,
  surface as gpuSurface,
  target as gpuTarget,
  type Draw,
  type Geometry,
  type Gpu,
  type StorageBuffer,
  type Surface,
  type Target,
  type Texture,
} from "vgpu";

export interface ParticleSelectItem {
  /** Value reported to onChange and submitted with forms. */
  value: string;
  /** Text shown in the menu and in the trigger. */
  label: string;
  /** Particle color for this item, as any CSS color. Falls back to `color`. */
  color?: string;
  /** Shows the item but skips it for selection. */
  disabled?: boolean;
}

export type ParticleSelectSide = "bottom" | "top" | "auto";

export type ParticleSelectMode = "particle" | "dither" | "ascii";

export interface ParticleSelectOptions {
  /** The choices. */
  items?: ParticleSelectItem[];
  /** Selected value. Pass it to control the select, or leave it out and use defaultValue. null clears it. */
  value?: string | null;
  /** Value selected on mount when `value` isn't passed. */
  defaultValue?: string | null;
  /** Muted text before the value, inside the trigger. Also names the select for screen readers. */
  label?: string;
  /** Text shown while nothing is selected. */
  placeholder?: string;
  /** Name of a hidden input, so the select submits with a form. */
  name?: string;
  /** Turns the select off. */
  disabled?: boolean;
  /** Particle color for items without their own, as any CSS color. Defaults to the text color. */
  color?: string;
  /** How the particles are drawn: square pixels, a 1-bit ordered dither, or ASCII characters. */
  mode?: ParticleSelectMode;
  /** Particle size in CSS pixels. ASCII characters take two. */
  particleSize?: number;
  /** How far the cloud billows out around the menu (0 to 1). */
  spread?: number;
  /** Swirl in the cloud while particles fly (0 to 1). */
  turbulence?: number;
  /** Light and dark variation between particles (0 to 1). */
  shade?: number;
  /** Animation speed multiplier. */
  speed?: number;
  /** Show each item's color as a dot in the menu. */
  swatches?: boolean;
  /** Which side the menu opens on. "auto" flips it up when there's no room below. */
  side?: ParticleSelectSide;
  /** Accessible name when there's no visible label. */
  ariaLabel?: string;
  /** Called with the new value when the user picks an item. */
  onChange?: ((value: string) => void) | null;
  /** Called when the menu opens or closes. */
  onOpenChange?: ((open: boolean) => void) | null;
}

export interface ParticleSelectElements {
  /** Element the select builds itself inside. */
  root: HTMLElement;
}

export interface ParticleSelectInstance {
  setOptions: (options: ParticleSelectOptions) => void;
  open: () => void;
  close: () => void;
  focus: () => void;
  destroy: () => void;
}

type Config = Required<
  Omit<
    ParticleSelectOptions,
    "items" | "value" | "defaultValue" | "onChange" | "onOpenChange"
  >
>;

const DEFAULTS: Config = {
  label: "",
  placeholder: "Select",
  name: "",
  disabled: false,
  color: "",
  mode: "particle",
  particleSize: 4,
  spread: 0.5,
  turbulence: 0.5,
  shade: 0.5,
  speed: 1,
  swatches: true,
  side: "auto",
  ariaLabel: "",
};

type PaintableCanvas = HTMLCanvasElement & {
  onpaint?: (() => void) | null;
  requestPaint?: () => void;
};

type ElementImageContext = CanvasRenderingContext2D & {
  drawElementImage?: (element: Element, x: number, y: number) => void;
};

type RGB = [number, number, number];

/* room around the menu for its shadow, in CSS pixels */
const PAD = 40;
/* floats per particle in the instance buffer */
const STRIDE = 12;
/* seconds a landed cell takes to sharpen into the real menu */
const LAND = 0.12;
const MAX_CELLS = 16000;
const MAX_TEXT = 6000;
const CHECK_PATH = "M3.5 8.5 6.5 11.5 12.5 4.5";
const CHEVRON_PATH = "M4 6 8 10 12 6";
const STYLE_ID = "cui-particle-select-style";
/* ASCII mode's characters, light to dense */
const GLYPHS = ".:-=+*#%@";
/* dither mode: splat radius in cells, and the ink a particle adds at its
   center. Wide splats keep the field smooth enough for the Bayer levels to
   read as patterns. The field is stored at half scale and eased toward solid
   (1 - e^-2.4x) when drawn, so a flat sheet comes out about half ink and
   only heavy folds fill in */
const DITHER_SPLAT = 2.5;
const DITHER_INK = 0.04;
const SVG_NS = "http://www.w3.org/2000/svg";
const EASE = "cubic-bezier(.23,1,.32,1)";

const CSS = `.cui-ps{--cui-ps-bg:#fff;--cui-ps-fg:#171717;--cui-ps-muted:#737373;--cui-ps-border:rgb(0 0 0/.1);--cui-ps-hover:rgb(0 0 0/.045);--cui-ps-ring:#a3a3a3;--cui-ps-shadow:0 1px 2px rgb(0 0 0/.04),0 14px 36px -12px rgb(0 0 0/.16);position:relative;display:block;font-family:inherit;font-size:var(--ps-font-size,14px);line-height:20px;color:var(--ps-fg,var(--cui-ps-fg));-webkit-tap-highlight-color:transparent}
.cui-ps[data-scheme=dark]{--cui-ps-bg:#171717;--cui-ps-fg:#fafafa;--cui-ps-muted:#a3a3a3;--cui-ps-border:rgb(255 255 255/.1);--cui-ps-hover:rgb(255 255 255/.06);--cui-ps-ring:#737373;--cui-ps-shadow:0 1px 2px rgb(0 0 0/.3),0 16px 40px -12px rgb(0 0 0/.65)}
.cui-ps-trigger{all:unset;box-sizing:border-box;position:relative;display:flex;align-items:center;gap:8px;width:100%;height:var(--ps-height,40px);padding:0 12px 0 14px;border-radius:var(--ps-radius,10px);background:var(--ps-bg,var(--cui-ps-bg));box-shadow:inset 0 0 0 1px var(--ps-border,var(--cui-ps-border)),0 1px 2px rgb(0 0 0/.04);color:var(--ps-fg,var(--cui-ps-fg));font:inherit;cursor:pointer;user-select:none;-webkit-user-select:none;transition:background-color .15s ${EASE},transform .12s ${EASE}}
.cui-ps-trigger:hover{background:color-mix(in oklab,var(--ps-bg,var(--cui-ps-bg)),var(--ps-fg,var(--cui-ps-fg)) 3%)}
.cui-ps-trigger:active{transform:scale(.98)}
.cui-ps-trigger:focus-visible{outline:2px solid var(--ps-ring,var(--cui-ps-ring));outline-offset:2px}
.cui-ps-trigger:disabled{opacity:.5;cursor:not-allowed;transform:none}
.cui-ps-label{flex:none;color:var(--ps-muted,var(--cui-ps-muted))}
.cui-ps-value{display:grid;flex:1 1 auto;min-width:0;font-weight:500;text-align:left}
.cui-ps-value>span{grid-area:1/1;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
.cui-ps-value>[data-sizer]{visibility:hidden}
.cui-ps-value[data-empty]>[data-current]{color:var(--ps-muted,var(--cui-ps-muted));font-weight:400}
.cui-ps-value[data-morph]>[data-current]{color:transparent}
.cui-ps-chevron{flex:none;width:14px;height:14px;margin-left:auto;color:var(--ps-muted,var(--cui-ps-muted));transition:transform .2s ${EASE}}
.cui-ps[data-open] .cui-ps-chevron{transform:rotate(180deg)}
.cui-ps-host{position:absolute;z-index:50;margin:0;padding:0;border:0;pointer-events:none}
.cui-ps-box{box-sizing:border-box;width:100%;height:100%;padding:${PAD}px;pointer-events:none}
.cui-ps-popup{box-sizing:border-box;display:flex;flex-direction:column;margin:0;padding:8px;max-height:var(--ps-max-height,320px);overflow-y:auto;overscroll-behavior:contain;scrollbar-width:thin;border-radius:min(calc(var(--ps-radius,10px) + 8px),22px);background:var(--ps-bg,var(--cui-ps-bg));box-shadow:var(--ps-shadow,var(--cui-ps-shadow));color:var(--ps-muted,var(--cui-ps-muted));outline:none;pointer-events:auto}
.cui-ps-option{box-sizing:border-box;display:flex;flex:none;align-items:center;gap:10px;padding:6px 8px 6px 10px;border-radius:min(var(--ps-radius,10px),14px);color:var(--ps-muted,var(--cui-ps-muted));cursor:pointer;white-space:nowrap;user-select:none;-webkit-user-select:none;transition:background-color .15s ${EASE},color .15s ${EASE}}
.cui-ps-option[data-highlighted]{background:var(--ps-hover,var(--cui-ps-hover));color:var(--ps-fg,var(--cui-ps-fg))}
.cui-ps-option[aria-selected=true]{color:var(--ps-fg,var(--cui-ps-fg));font-weight:500}
.cui-ps-option[aria-disabled=true]{opacity:.45;cursor:not-allowed}
.cui-ps-swatch{flex:none;width:8px;height:8px;border-radius:999px}
.cui-ps-check{flex:none;width:14px;height:14px;margin-left:auto;opacity:0}
.cui-ps-option[aria-selected=true] .cui-ps-check{opacity:1}
.cui-ps-canvas{position:absolute;z-index:60;display:block;pointer-events:none}`;

/* ---------- shaders (WebGPU) ---------- */

/* threshold of one dot in the 8x8 Bayer matrix, built by interleaving the
   bits of x ^ y and y instead of a 64-entry table */
const BAYER8_WGSL = `
fn bayer8(p: vec2f) -> f32 {
  let q = vec2u(p) % vec2u(8u);
  let s = q.x ^ q.y;
  let v = ((s & 1u) << 5u) | ((q.y & 1u) << 4u) | ((s & 2u) << 2u) | ((q.y & 2u) << 1u) | ((s & 4u) >> 1u) | ((q.y & 4u) >> 2u);
  return (f32(v) + 0.5) / 64.0;
}`;

/* the real menu, shown cell by cell as particles land on it. The quad maps
   CSS pixels to clip space like the WebGL build; texture rows load top first
   in both APIs, so the uv needs no flip. An empty grid reads the zeroed 1x1
   mask, as an incomplete GL texture reads 0. In dither mode the landed share
   is blended between cell centers and comes through the dots the ink leaves
   free (1 - threshold), so the two never leave holes; position is top-left
   like gl_FragCoord flipped in the WebGL build */
const PANEL_SHADER = `
struct PanelParams {
  rect: vec4f,
  popup: vec4f,
  res: vec2f,
  size: vec2f,
  grid: vec2f,
  cell: f32,
  shadow: f32,
  mode: f32,
  ditherPx: f32,
}

struct PanelOut {
  @builtin(position) position: vec4f,
  @location(0) uv: vec2f,
}

@group(0) @binding(0) var<uniform> params: PanelParams;
@group(0) @binding(1) var uPanel: texture_2d<f32>;
@group(0) @binding(2) var uMask: texture_2d<f32>;
@group(0) @binding(3) var uSampler: sampler;

@vertex fn vs_main(@location(0) pos: vec2f) -> PanelOut {
  var out: PanelOut;
  out.uv = pos;
  let p = params.rect.xy + pos * params.rect.zw;
  let clip = p / params.res * 2.0 - 1.0;
  out.position = vec4f(clip.x, -clip.y, 0.0, 1.0);
  return out;
}
${BAYER8_WGSL}

fn smoothMask(local: vec2f) -> f32 {
  let last = max(params.grid - vec2f(1.0), vec2f(0.0));
  let g = clamp(local / params.cell - vec2f(0.5), vec2f(0.0), last);
  let i0 = floor(g);
  let f = g - i0;
  let a = vec2i(i0);
  let b = vec2i(min(i0 + vec2f(1.0), last));
  let m00 = textureLoad(uMask, a, 0).r;
  let m10 = textureLoad(uMask, vec2i(b.x, a.y), 0).r;
  let m01 = textureLoad(uMask, vec2i(a.x, b.y), 0).r;
  let m11 = textureLoad(uMask, b, 0).r;
  return mix(mix(m00, m10, f.x), mix(m01, m11, f.x), f.y);
}

@fragment fn fs_main(in: PanelOut) -> @location(0) vec4f {
  let uv = in.uv;
  let c = textureSampleLevel(uPanel, uSampler, uv, 0.0);
  let local = uv * params.size - params.popup.xy;
  var m = params.shadow;
  let inside = local.x >= 0.0 && local.y >= 0.0 && local.x < params.popup.z && local.y < params.popup.w;
  if (params.mode > 0.5 && params.mode < 1.5) {
    if (inside) {
      m = smoothMask(local);
    }
    m = select(0.0, 1.0, 1.0 - bayer8(floor(in.position.xy / params.ditherPx)) < m);
  } else if (inside) {
    let last = max(vec2i(params.grid) - vec2i(1), vec2i(0));
    let cell = min(vec2i(local / params.cell), last);
    m = textureLoad(uMask, cell, 0).r;
  }
  return c * m;
}`;

/* one instance per particle, read from a storage buffer by instance_index:
   x, y, size, alpha | r, g, b, texMix | homeU, homeV, occlude, style. Cloud
   particles pass behind the trigger, text particles sit on it. Mode 0 draws
   squares and 2 an ASCII glyph per particle; style -1 is a plain text dot,
   the only kind this pass draws in dither mode, where the cloud goes through
   the density field instead */
const PARTICLE_SHADER = `
struct ParticleParams {
  trigger: vec4f,
  res: vec2f,
  tap: vec2f,
  radius: f32,
  mode: f32,
  glyphCount: f32,
}

struct Particle {
  a: vec4f,
  b: vec4f,
  c: vec4f,
}

struct ParticleOut {
  @builtin(position) position: vec4f,
  @location(0) rgb: vec3f,
  @location(1) pos: vec2f,
  @location(2) occlude: f32,
  @location(3) uv: vec2f,
  @location(4) @interpolate(flat) style: f32,
  @location(5) alpha: f32,
}

@group(0) @binding(0) var<uniform> params: ParticleParams;
@group(0) @binding(1) var<storage, read> particles: array<Particle>;
@group(0) @binding(2) var uPanel: texture_2d<f32>;
@group(0) @binding(3) var uSampler: sampler;
@group(0) @binding(4) var uGlyphs: texture_2d<f32>;

@vertex fn vs_main(
  @location(0) corner: vec2f,
  @builtin(instance_index) instance: u32,
) -> ParticleOut {
  let particle = particles[instance];
  let a = particle.a;
  let b = particle.b;
  let c = particle.c;
  var size = a.z;
  if (params.mode > 0.5 && params.mode < 1.5 && c.w > -0.5) {
    size = 0.0;
  }
  let p = a.xy + corner * size;
  var color = b.rgb;
  if (b.a > 0.001) {
    let tap = params.tap;
    var t = textureSampleLevel(uPanel, uSampler, c.xy + vec2f(-tap.x, -tap.y), 0.0)
      + textureSampleLevel(uPanel, uSampler, c.xy + vec2f(tap.x, -tap.y), 0.0)
      + textureSampleLevel(uPanel, uSampler, c.xy + vec2f(-tap.x, tap.y), 0.0)
      + textureSampleLevel(uPanel, uSampler, c.xy + vec2f(tap.x, tap.y), 0.0);
    t *= 0.25;
    var cellColor = color;
    if (t.a > 0.004) {
      cellColor = t.rgb / t.a;
    }
    color = mix(color, cellColor, b.a);
  }
  var out: ParticleOut;
  out.rgb = color;
  out.alpha = a.w;
  out.pos = p;
  out.occlude = c.z;
  out.uv = corner + vec2f(0.5);
  out.style = c.w;
  let clip = p / params.res * 2.0 - 1.0;
  out.position = vec4f(clip.x, -clip.y, 0.0, 1.0);
  return out;
}

@fragment fn fs_main(in: ParticleOut) -> @location(0) vec4f {
  var a = 1.0;
  if (in.occlude > 0.5) {
    let h = params.trigger.zw * 0.5;
    let q = abs(in.pos - params.trigger.xy - h) - h + params.radius;
    let d = length(max(q, vec2f(0.0))) + min(max(q.x, q.y), 0.0) - params.radius;
    a = clamp(d + 0.5, 0.0, 1.0);
  }
  let uv = clamp(in.uv, vec2f(0.0), vec2f(1.0));
  let glyph = textureSampleLevel(
    uGlyphs,
    uSampler,
    vec2f((max(in.style, 0.0) + uv.x) / max(params.glyphCount, 1.0), uv.y),
    0.0,
  ).a;
  if (in.style < -0.5 || params.mode < 1.5) {
    return vec4f(in.rgb * in.alpha, in.alpha) * a;
  }
  return vec4f(in.rgb, 1.0) * (glyph * in.alpha * a);
}`;

/* dither mode, step one: every cloud particle adds a soft splat to a density
   field with one texel per dither dot. Row 0 is the top, like the output */
const DENSITY_SHADER = `
struct DensityParams {
  res: vec2f,
  pad: vec2f,
}

struct Particle {
  a: vec4f,
  b: vec4f,
  c: vec4f,
}

struct DensityOut {
  @builtin(position) position: vec4f,
  @location(0) uv: vec2f,
  @location(1) weight: f32,
}

@group(0) @binding(0) var<uniform> params: DensityParams;
@group(0) @binding(1) var<storage, read> particles: array<Particle>;

@vertex fn vs_main(
  @location(0) corner: vec2f,
  @builtin(instance_index) instance: u32,
) -> DensityOut {
  let particle = particles[instance];
  var radius = particle.a.z * ${DITHER_SPLAT.toFixed(2)};
  if (particle.c.w < -0.5) {
    radius = 0.0;
  }
  let p = particle.a.xy + corner * radius * 2.0;
  var out: DensityOut;
  out.uv = corner * 2.0;
  out.weight = particle.a.w;
  let clip = p / params.res * 2.0 - 1.0;
  out.position = vec4f(clip.x, -clip.y, 0.0, 1.0);
  return out;
}

@fragment fn fs_main(in: DensityOut) -> @location(0) vec4f {
  let r2 = dot(in.uv, in.uv);
  if (r2 >= 1.0) {
    discard;
  }
  let f = 1.0 - r2;
  return vec4f(in.weight * f * f, 0.0, 0.0, 0.0);
}`;

/* step two: each dot is ink where the field beats its 8x8 Bayer threshold.
   The cloud still passes behind the trigger */
const COMPOSITE_SHADER = `
struct CompositeParams {
  trigger: vec4f,
  ink: vec4f,
  scale: vec2f,
  radius: f32,
  ditherPx: f32,
}

struct CompositeOut {
  @builtin(position) position: vec4f,
}

@group(0) @binding(0) var<uniform> params: CompositeParams;
@group(0) @binding(1) var uDensity: texture_2d<f32>;

@vertex fn vs_main(@location(0) pos: vec2f) -> CompositeOut {
  var out: CompositeOut;
  let clip = pos * 2.0 - 1.0;
  out.position = vec4f(clip.x, -clip.y, 0.0, 1.0);
  return out;
}
${BAYER8_WGSL}

@fragment fn fs_main(in: CompositeOut) -> @location(0) vec4f {
  let tile = floor(in.position.xy / params.ditherPx);
  let last = vec2i(textureDimensions(uDensity)) - vec2i(1);
  let d = textureLoad(uDensity, min(vec2i(tile), last), 0).r;
  if (bayer8(tile) >= 1.0 - exp(-2.4 * d)) {
    discard;
  }
  let pos = in.position.xy / params.scale;
  let h = params.trigger.zw * 0.5;
  let q = abs(pos - params.trigger.xy - h) - h + params.radius;
  if (length(max(q, vec2f(0.0))) + min(max(q.x, q.y), 0.0) - params.radius < 0.0) {
    discard;
  }
  return vec4f(params.ink.rgb, 1.0);
}`;

/* ---------- end shaders ---------- */

interface FrameParams {
  /** Output size in CSS pixels. */
  width: number;
  height: number;
  /** Whether the menu texture is drawn at all this frame. */
  panel: boolean;
  /** Menu texture rect in output CSS pixels. */
  panelRect: [number, number, number, number];
  /** Menu rect inside the texture, in CSS pixels. */
  popupRect: [number, number, number, number];
  cell: number;
  cols: number;
  rows: number;
  shadow: number;
  /** Trigger rect in output CSS pixels, and its corner radius. */
  trigger: [number, number, number, number];
  radius: number;
  /** UV offset of the four color taps a particle averages. */
  tap: [number, number];
  /** 0 particle, 1 dither, 2 ascii. */
  mode: number;
  /** Size of one dither dot in device pixels, a whole number. */
  ditherPx: number;
  /** Dither ink, 0-1 RGB. */
  ink: RGB;
  /** Glyphs in the ASCII atlas. */
  glyphCount: number;
}

let instanceSeed = 0;

/* mulberry32: seeded so the WebGL and WebGPU builds draw identical frames */
function createRandom(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
let probeCtx: CanvasRenderingContext2D | null = null;
const colorCache = new Map<string, RGB>();

function parseColor(input: string): RGB {
  const cached = colorCache.get(input);
  if (cached) return cached;
  if (!probeCtx) {
    const probe = document.createElement("canvas");
    probe.width = 1;
    probe.height = 1;
    probeCtx = probe.getContext("2d", { willReadFrequently: true });
  }
  if (!probeCtx) return [0, 0, 0];
  probeCtx.clearRect(0, 0, 1, 1);
  probeCtx.fillStyle = "#000";
  probeCtx.fillStyle = input;
  probeCtx.fillRect(0, 0, 1, 1);
  const d = probeCtx.getImageData(0, 0, 1, 1).data;
  const rgb: RGB = [d[0] / 255, d[1] / 255, d[2] / 255];
  if (colorCache.size > 256) colorCache.clear();
  colorCache.set(input, rgb);
  return rgb;
}

function colorAlpha(input: string): number {
  if (!input || input === "transparent") return 0;
  const slash = /\/\s*([\d.]+)(%?)\s*\)$/.exec(input);
  if (slash) return Number(slash[1]) / (slash[2] ? 100 : 1);
  const rgba = /^rgba\(([^)]+)\)$/.exec(input);
  if (rgba) return Number(rgba[1].split(",")[3] ?? 1);
  return 1;
}

function luminance(c: RGB) {
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}

/* keeps a particle color visible on the menu's background */
function legible(c: RGB, dark: boolean): RGB {
  const lum = luminance(c);
  if (dark && lum < 0.3) {
    const t = (0.3 - lum) / (1 - lum);
    return [c[0] + (1 - c[0]) * t, c[1] + (1 - c[1]) * t, c[2] + (1 - c[2]) * t];
  }
  if (!dark && lum > 0.8) {
    const t = 0.8 / lum;
    return [c[0] * t, c[1] * t, c[2] * t];
  }
  return c;
}

function rgbString(c: RGB) {
  return `rgb(${Math.round(c[0] * 255)} ${Math.round(c[1] * 255)} ${Math.round(c[2] * 255)})`;
}

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (a: number, b: number, v: number) => {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const easeOut = (s: number) => 1 - (1 - s) * (1 - s) * (1 - s);
const hash01 = (n: number) => {
  const x = Math.sin(n) * 43758.5453;
  return x - Math.floor(x);
};
const easeInOut = (s: number) =>
  s < 0.5 ? 4 * s * s * s : 1 - Math.pow(-2 * s + 2, 3) / 2;

function bezier(a: number, b: number, c: number, d: number, t: number) {
  const u = 1 - t;
  return u * u * u * a + 3 * u * u * t * b + 3 * u * t * t * c + t * t * t * d;
}

interface Shadow {
  x: number;
  y: number;
  blur: number;
  spread: number;
  color: string;
  inset: boolean;
}

function parseShadows(value: string): Shadow[] {
  if (!value || value === "none") return [];
  const layers: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < value.length; i++) {
    const ch = value[i];
    if (ch === "(") depth++;
    else if (ch === ")") depth--;
    else if (ch === "," && depth === 0) {
      layers.push(value.slice(start, i));
      start = i + 1;
    }
  }
  layers.push(value.slice(start));
  const shadows: Shadow[] = [];
  for (const layer of layers) {
    const tokens =
      layer.match(/[a-z-]+\([^)]*\)|#[0-9a-f]+|-?[\d.]+(?:px)?|[a-z]+/gi) ?? [];
    let color = "rgba(0, 0, 0, 0)";
    let inset = false;
    const lengths: number[] = [];
    for (const token of tokens) {
      if (token === "inset") inset = true;
      else if (/^-?[\d.]+(px)?$/.test(token)) lengths.push(parseFloat(token));
      else color = token;
    }
    shadows.push({
      x: lengths[0] ?? 0,
      y: lengths[1] ?? 0,
      blur: lengths[2] ?? 0,
      spread: lengths[3] ?? 0,
      color,
      inset,
    });
  }
  return shadows;
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function fontOf(style: CSSStyleDeclaration) {
  return `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
}

function svgIcon(path: string, className: string, strokeWidth: string) {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("class", className);
  svg.setAttribute("viewBox", "0 0 16 16");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", strokeWidth);
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");
  const p = document.createElementNS(SVG_NS, "path");
  p.setAttribute("d", path);
  svg.append(p);
  return svg;
}

function injectStyles(root: HTMLElement) {
  const node = root.getRootNode();
  const scope: Document | ShadowRoot =
    typeof ShadowRoot !== "undefined" && node instanceof ShadowRoot
      ? node
      : document;
  if (scope.getElementById(STYLE_ID)) return;
  const style = document.createElement("style");
  style.id = STYLE_ID;
  style.textContent = CSS;
  if (scope === document) document.head.append(style);
  else (scope as ShadowRoot).prepend(style);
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

export function supportsWebGPU(): boolean {
  return typeof navigator !== "undefined" && Boolean(navigator.gpu);
}

let sharedGpu: Promise<Gpu> | null = null;
/* live instances, told when the shared device is lost; a set rather than one
   lost.then() per instance, so destroyed instances aren't kept alive */
const gpuLost = new Set<(device: Gpu) => void>();

/* one device per page, never disposed; a lost device is replaced on next use */
function acquireGpu(): Promise<Gpu> {
  if (!sharedGpu) {
    sharedGpu = gpuInit().then(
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
  }
  return sharedGpu;
}

export function createParticleSelect(
  elements: ParticleSelectElements,
  options: ParticleSelectOptions = {},
): ParticleSelectInstance | null {
  const { root } = elements;
  if (!root || typeof document === "undefined") return null;
  injectStyles(root);

  const config: Config = { ...DEFAULTS, ...pickConfig(options) };
  let items: ParticleSelectItem[] = Array.isArray(options.items) ? options.items : [];
  let itemsKey = keyOf(items);
  let controlledValue = options.value;
  let selected: string | null =
    options.value !== undefined ? options.value : (options.defaultValue ?? null);
  let onChange = options.onChange ?? null;
  let onOpenChange = options.onOpenChange ?? null;

  const uid = `cui-ps-${++instanceSeed}`;
  const random = createRandom(0x9e3779b9 ^ (instanceSeed * 0x85ebca6b));
  const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
  const schemeQuery = window.matchMedia("(prefers-color-scheme: dark)");
  let reducedMotion = motionQuery.matches;
  let dark = false;

  /* ---------- DOM ---------- */

  const container = document.createElement("div");
  container.className = "cui-ps";

  const trigger = document.createElement("button");
  trigger.type = "button";
  trigger.className = "cui-ps-trigger";
  trigger.setAttribute("role", "combobox");
  trigger.setAttribute("aria-haspopup", "listbox");
  trigger.setAttribute("aria-expanded", "false");
  trigger.setAttribute("aria-controls", `${uid}-list`);
  trigger.setAttribute("aria-autocomplete", "none");

  const labelEl = document.createElement("span");
  labelEl.className = "cui-ps-label";
  labelEl.id = `${uid}-label`;

  const valueEl = document.createElement("span");
  valueEl.className = "cui-ps-value";
  const currentEl = document.createElement("span");
  currentEl.dataset.current = "";
  currentEl.id = `${uid}-value`;

  const chevron = svgIcon(CHEVRON_PATH, "cui-ps-chevron", "1.5");
  trigger.append(labelEl, valueEl, chevron);

  const htmlInCanvasAvailable = supportsHtmlInCanvas();
  let native = htmlInCanvasAvailable;

  let host: HTMLElement = native
    ? document.createElement("canvas")
    : document.createElement("div");
  host.className = "cui-ps-host";
  host.style.display = "none";
  const box = document.createElement("div");
  box.className = "cui-ps-box";
  const popup = document.createElement("div");
  popup.className = "cui-ps-popup";
  popup.id = `${uid}-list`;
  popup.setAttribute("role", "listbox");
  popup.tabIndex = -1;
  box.append(popup);
  host.append(box);

  const output = document.createElement("canvas");
  output.className = "cui-ps-canvas";
  output.setAttribute("aria-hidden", "true");
  output.style.display = "none";

  const input = document.createElement("input");
  input.type = "hidden";

  container.append(trigger, host, output);
  root.append(container);

  let sourceCtx: ElementImageContext | null = null;
  if (native) {
    sourceCtx = (host as HTMLCanvasElement).getContext("2d") as ElementImageContext | null;
    if (!sourceCtx || typeof sourceCtx.drawElementImage !== "function") {
      native = false;
    } else {
      prepareHtmlInCanvas(host as HTMLCanvasElement, box);
    }
  }
  if (!native && host instanceof HTMLCanvasElement) swapToDivHost();

  /* ---------- GPU renderer (WebGPU) ---------- */

  /* The device comes up asynchronously: until it and both pipelines exist,
     rendererReady() stays false and the menu opens with plain fades. Any
     failure turns the particles off for good, like a lost WebGL context. */

  let gpu: Gpu | null = null;
  let outputSurface: Surface | null = null;
  let panelDraw: Draw | null = null;
  let particleDraw: Draw | null = null;
  let panelGeometry: Geometry | null = null;
  let particleGeometry: Geometry | null = null;
  let instanceStorage: StorageBuffer | null = null;
  let panelTexture: Texture | null = null;
  let maskTexture: Texture | null = null;
  let glyphTexture: Texture | null = null;
  let densityTarget: Target | null = null;
  let densityDraw: Draw | null = null;
  let compositeDraw: Draw | null = null;
  let gpuReady = false;
  let gpuDisposed = false;
  let readyObserver: MutationObserver | null = null;

  function panelTextureOf(width: number, height: number) {
    return gpu!.device.createTexture({
      size: [width, height],
      format: "rgba8unorm",
      usage: ["texture_binding", "copy_dst", "render_attachment"],
      label: "particle-select.panel",
    });
  }

  function glyphTextureOf(width: number, height: number) {
    return gpu!.device.createTexture({
      size: [width, height],
      format: "rgba8unorm",
      usage: ["texture_binding", "copy_dst", "render_attachment"],
      label: "particle-select.glyphs",
    });
  }

  function maskTextureOf(width: number, height: number) {
    return gpu!.device.createTexture({
      size: [width, height],
      format: "r8unorm",
      usage: ["texture_binding", "copy_dst"],
      label: "particle-select.mask",
    });
  }

  function destroyStorage(buffer: StorageBuffer | null) {
    (buffer as unknown as { destroy?: () => void } | null)?.destroy?.();
  }

  function destroyTarget(target: Target | null) {
    (target as unknown as { destroy?: () => void } | null)?.destroy?.();
  }

  function imageSize(image: TexImageSource): [number, number] {
    if ("displayWidth" in image) return [image.displayWidth, image.displayHeight];
    if ("videoWidth" in image) return [image.videoWidth, image.videoHeight];
    if ("naturalWidth" in image) return [image.naturalWidth, image.naturalHeight];
    return [image.width, image.height];
  }

  /* readiness only flips while the menu is closed: a menu that opened with a
     plain fade built no particle grid, so it has to close with a fade too. The
     observer runs after closeMenu() has picked its path. */
  function becomeReady() {
    if (!container.hasAttribute("data-open")) {
      gpuReady = true;
      return;
    }
    readyObserver = new MutationObserver(() => {
      if (container.hasAttribute("data-open")) return;
      readyObserver?.disconnect();
      readyObserver = null;
      gpuReady = true;
    });
    readyObserver.observe(container, { attributes: true, attributeFilter: ["data-open"] });
  }

  function releaseGpu() {
    gpuReady = false;
    readyObserver?.disconnect();
    readyObserver = null;
    gpuLost.delete(onGpuLost);
    destroyStorage(instanceStorage);
    instanceStorage = null;
    panelTexture?.destroy();
    panelTexture = null;
    maskTexture?.destroy();
    maskTexture = null;
    glyphTexture?.destroy();
    glyphTexture = null;
    destroyTarget(densityTarget);
    densityTarget = null;
    panelGeometry?.destroy();
    panelGeometry = null;
    particleGeometry?.destroy();
    particleGeometry = null;
    outputSurface?.dispose();
    outputSurface = null;
    panelDraw = null;
    particleDraw = null;
    densityDraw = null;
    compositeDraw = null;
    gpu = null;
  }

  function onGpuLost(device: Gpu) {
    if (device !== gpu) return;
    readyObserver?.disconnect();
    readyObserver = null;
    if (!gpuReady) return;
    gpuReady = false;
    finishAll();
  }

  function gpuFail(error: unknown) {
    if (!gpuReady) return;
    gpuReady = false;
    console.warn("ParticleSelect: WebGPU rendering failed, menus open with plain fades.", error);
    finishAll();
  }

  async function initRenderer(device: Gpu) {
    gpu = device;
    const view = gpuSurface(device, output, {
      size: [output.width, output.height],
      autoResize: false,
      alphaMode: "premultiplied",
      clearColor: [0, 0, 0, 0],
      label: "particle-select",
    });
    outputSurface = view;
    const linear = gpuSampler(device, {
      minFilter: "linear",
      magFilter: "linear",
      addressModeU: "clamp-to-edge",
      addressModeV: "clamp-to-edge",
    });
    const panel = panelTextureOf(1, 1);
    const cells = maskTextureOf(1, 1);
    const glyphs = glyphTextureOf(1, 1);
    const instances = gpuStorage(device, STRIDE * 4, "read");
    panelTexture = panel;
    maskTexture = cells;
    glyphTexture = glyphs;
    instanceStorage = instances;
    panelGeometry = gpuGeometry(device, {
      buffers: [
        {
          data: new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]),
          attributes: { pos: "float32x2" },
        },
      ],
      vertexCount: 4,
      topology: "triangle-strip",
      label: "particle-select.panel",
    });
    particleGeometry = gpuGeometry(device, {
      buffers: [
        {
          data: new Float32Array([-0.5, -0.5, 0.5, -0.5, -0.5, 0.5, 0.5, 0.5]),
          attributes: { corner: "float32x2" },
        },
      ],
      vertexCount: 4,
      topology: "triangle-strip",
      label: "particle-select.quads",
    });
    const panelPass = gpuDraw(device, {
      shader: PANEL_SHADER,
      geometry: panelGeometry,
      blend: "premultiplied",
      label: "particle-select.panel",
      set: { uPanel: panel, uMask: cells, uSampler: linear },
    });
    const particlePass = gpuDraw(device, {
      shader: PARTICLE_SHADER,
      geometry: particleGeometry,
      blend: "premultiplied",
      label: "particle-select.particles",
      set: { particles: instances, uPanel: panel, uGlyphs: glyphs, uSampler: linear },
    });
    /* dither mode: splats add up in a field with one texel per dot, which the
       composite thresholds with the 8x8 Bayer matrix */
    const density = gpuTarget(device, {
      size: [1, 1],
      format: "rgba8unorm",
      clearColor: [0, 0, 0, 0],
      label: "particle-select.density",
    });
    densityTarget = density;
    const densityPass = gpuDraw(device, {
      shader: DENSITY_SHADER,
      geometry: particleGeometry,
      blend: "additive",
      label: "particle-select.density",
      set: { particles: instances },
    });
    const compositePass = gpuDraw(device, {
      shader: COMPOSITE_SHADER,
      geometry: panelGeometry,
      blend: "premultiplied",
      label: "particle-select.dither",
      set: { uDensity: density },
    });
    panelDraw = panelPass;
    particleDraw = particlePass;
    densityDraw = densityPass;
    compositeDraw = compositePass;
    const signature = { colors: [view.format] };
    await Promise.all([
      panelPass.compile(signature),
      particlePass.compile(signature),
      densityPass.compile({ colors: ["rgba8unorm"] }),
      compositePass.compile(signature),
    ]);
    if (gpuDisposed) return;
    gpuLost.add(onGpuLost);
    becomeReady();
  }

  function rendererResize(width: number, height: number) {
    if (outputSurface) {
      const [w, h] = outputSurface.size;
      if (w !== width || h !== height) outputSurface.resize([width, height]);
    } else if (output.width !== width || output.height !== height) {
      output.width = width;
      output.height = height;
    }
  }

  function rendererUploadPanel(image: TexImageSource) {
    if (!gpuReady) return;
    const [width, height] = imageSize(image);
    if (width < 1 || height < 1) return;
    try {
      let texture = panelTexture!;
      if (texture.size[0] !== width || texture.size[1] !== height) {
        texture.destroy();
        texture = panelTextureOf(width, height);
        panelTexture = texture;
        panelDraw!.set({ uPanel: texture });
        particleDraw!.set({ uPanel: texture });
      }
      gpu!.gpu.queue.copyExternalImageToTexture(
        { source: image },
        { texture: texture.gpu, premultipliedAlpha: true },
        [width, height],
      );
    } catch (error) {
      gpuFail(error);
    }
  }

  function rendererUploadGlyphs(image: TexImageSource) {
    if (!gpuReady) return;
    const [width, height] = imageSize(image);
    if (width < 1 || height < 1) return;
    try {
      let texture = glyphTexture!;
      if (texture.size[0] !== width || texture.size[1] !== height) {
        texture.destroy();
        texture = glyphTextureOf(width, height);
        glyphTexture = texture;
        particleDraw!.set({ uGlyphs: texture });
      }
      gpu!.gpu.queue.copyExternalImageToTexture(
        { source: image },
        { texture: texture.gpu, premultipliedAlpha: true },
        [width, height],
      );
    } catch (error) {
      gpuFail(error);
    }
  }

  function rendererUploadMask(data: Uint8Array, cols: number, rows: number) {
    if (!gpuReady) return;
    try {
      /* an empty grid keeps a zeroed 1x1 mask: the panel shader reads 0 from it */
      const width = Math.max(1, cols);
      const height = Math.max(1, rows);
      let texture = maskTexture!;
      if (texture.size[0] !== width || texture.size[1] !== height) {
        texture.destroy();
        texture = maskTextureOf(width, height);
        maskTexture = texture;
        panelDraw!.set({ uMask: texture });
      }
      if (cols > 0 && rows > 0) {
        gpu!.gpu.queue.writeTexture(
          { texture: texture.gpu },
          data as Uint8Array<ArrayBuffer>,
          { bytesPerRow: cols, rowsPerImage: rows },
          [cols, rows],
        );
      }
    } catch (error) {
      gpuFail(error);
    }
  }

  function rendererDraw(frame: FrameParams, data: Float32Array, count: number) {
    if (!gpuReady) return;
    try {
      const device = gpu!;
      const view = outputSurface!;
      const panel = panelDraw!;
      const particles = particleDraw!;
      const density = densityDraw!;
      const composite = compositeDraw!;
      const dither = frame.mode === 1 && count > 0;
      if (frame.panel) {
        panel.set({
          params: {
            rect: frame.panelRect,
            popup: frame.popupRect,
            res: [frame.width, frame.height],
            size: [frame.panelRect[2], frame.panelRect[3]],
            grid: [frame.cols, frame.rows],
            cell: frame.cell,
            shadow: frame.shadow,
            mode: frame.mode,
            ditherPx: frame.ditherPx,
          },
        });
      }
      if (count > 0) {
        let buffer = instanceStorage!;
        if (buffer.size < data.length * 4) {
          destroyStorage(buffer);
          buffer = gpuStorage(device, data.length * 4, "read");
          instanceStorage = buffer;
          particles.set({ particles: buffer });
          density.set({ particles: buffer });
        }
        buffer.write(data.subarray(0, count * STRIDE) as Float32Array<ArrayBuffer>);
        particles.set({
          params: {
            trigger: frame.trigger,
            res: [frame.width, frame.height],
            tap: frame.tap,
            radius: frame.radius,
            mode: frame.mode,
            glyphCount: Math.max(frame.glyphCount, 1),
          },
        });
      }
      const field = densityTarget!;
      if (dither) {
        /* the field covers the output from its top left, one texel per dot */
        const dot = Math.max(1, frame.ditherPx);
        const [ow, oh] = view.size;
        const width = Math.max(1, Math.ceil(ow / dot));
        const height = Math.max(1, Math.ceil(oh / dot));
        if (field.size[0] !== width || field.size[1] !== height) {
          field.resize([width, height]);
          composite.set({ uDensity: field });
        }
        density.set({
          params: {
            res: [
              (width * dot * frame.width) / Math.max(1, ow),
              (height * dot * frame.height) / Math.max(1, oh),
            ],
            pad: [0, 0],
          },
        });
        composite.set({
          params: {
            trigger: frame.trigger,
            ink: [frame.ink[0], frame.ink[1], frame.ink[2], 1],
            scale: [ow / Math.max(1, frame.width), oh / Math.max(1, frame.height)],
            radius: frame.radius,
            ditherPx: dot,
          },
        });
      }
      gpuFrame(device, (f) => {
        if (dither) {
          f.pass({ target: field, clear: [0, 0, 0, 0] }, (pass) => {
            pass.draw(density, { instances: count });
          });
        }
        f.pass({ target: view, clear: [0, 0, 0, 0] }, (pass) => {
          if (frame.panel) pass.draw(panel);
          if (dither) pass.draw(composite);
          if (count > 0) pass.draw(particles, { instances: count });
        });
      });
    } catch (error) {
      gpuFail(error);
    }
  }

  function rendererClear() {
    if (!gpuReady) return;
    try {
      const view = outputSurface!;
      gpuFrame(gpu!, (f) => {
        f.pass({ target: view, clear: [0, 0, 0, 0] }, () => undefined);
      });
    } catch (error) {
      gpuFail(error);
    }
  }

  function rendererDestroy() {
    gpuDisposed = true;
    releaseGpu();
  }

  function rendererReady() {
    return gpuReady;
  }

  function rendererPixelRatio() {
    return getCanvasPixelRatio(output);
  }

  if (supportsWebGPU()) {
    acquireGpu()
      .then((device) => (gpuDisposed ? undefined : initRenderer(device)))
      .catch((error) => {
        if (gpuDisposed) return;
        releaseGpu();
        console.warn("ParticleSelect: WebGPU unavailable, menus open with plain fades.", error);
      });
  }

  /* ---------- end renderer ---------- */

  /* ---------- state ---------- */

  type Phase = "closed" | "opening" | "open" | "closing";
  let phase: Phase = "closed";
  let side: 1 | -1 = 1;
  let highlighted = -1;
  let destroyed = false;
  let raf = 0;
  let handoffPending = false;
  /* end of an html-in-canvas open: the capture waits off screen for one frame */
  let handoffQueued = false;
  let handoffCopy: HTMLCanvasElement | null = null;
  let closePending: { accent: RGB } | null = null;
  let closeTimer = 0;
  let panelReady = false;
  /* a menu that opened with a plain fade has no particle grid to dissolve */
  let openedWithParticles = false;
  let replica: HTMLCanvasElement | null = null;

  /* geometry, in CSS pixels relative to the container (trigger top-left) */
  let tw = 0;
  let th = 0;
  let triggerRadius = 10;
  let pw = 0;
  let ph = 0;
  let hostX = 0;
  let hostY = 0;
  let popupRadius = 18;
  let outX = 0;
  let outY = 0;
  let outW = 1;
  let outH = 1;
  let dpr = 1;

  /* menu grid */
  let cell = 4;
  let cols = 0;
  let rows = 0;
  let mask = new Uint8Array(1);
  let cellOf = new Int32Array(0);
  /* grid cells outside the rounded menu: they follow its shadow */
  let cornerCells = new Int32Array(0);

  /* panel particles: one per menu cell */
  let count = 0;
  let homeX = new Float32Array(0);
  let homeY = new Float32Array(0);
  /* 0 next to the trigger, 1 at the menu's far edge */
  let far = new Float32Array(0);
  let rand = new Float32Array(0);
  let shadeC = new Float32Array(0);
  let mode = new Uint8Array(0);
  /* opening: came out of the trigger (1) or turned around mid-flight (0);
     closing: left from its cell (1) or from mid-flight (0) */
  let wasHome = new Uint8Array(0);
  let t0 = new Float32Array(0);
  let dur = new Float32Array(0);
  let ax = new Float32Array(0);
  let ay = new Float32Array(0);
  let c1x = new Float32Array(0);
  let c1y = new Float32Array(0);
  let c2x = new Float32Array(0);
  let c2y = new Float32Array(0);
  let bx = new Float32Array(0);
  let by = new Float32Array(0);
  let spin = new Float32Array(0);
  let startTex = new Float32Array(0);
  let startSize = new Float32Array(0);
  let valueRect = { x: 0, y: 0, w: 0, h: 0 };
  let newInk: Float32Array = new Float32Array(0);
  let shadowFrom = 0;
  let shadowTo = 0;
  let shadowStart = 0;
  let shadowDur = 1;

  /* text particles (trigger value morph) */
  let textCount = 0;
  let txFrom = new Float32Array(0);
  let tyFrom = new Float32Array(0);
  let txTo = new Float32Array(0);
  let tyTo = new Float32Array(0);
  let tt0 = new Float32Array(0);
  let tdur = new Float32Array(0);
  let tcov = new Float32Array(0);
  let tkind = new Uint8Array(0);
  let tcolor = new Float32Array(0);
  let tcell = new Float32Array(0);
  let morphEnd = 0;
  let morphActive = false;

  let instances = new Float32Array(0);

  const MODE_HOME = 0;
  const MODE_IN = 1;
  const MODE_OUT = 2;
  const MODE_GONE = 3;

  /* ---------- helpers ---------- */

  function pickConfig(next: ParticleSelectOptions): Partial<Config> {
    const resolved = resolveOptions(DEFAULTS, next) as Partial<Config> &
      ParticleSelectOptions;
    const picked: Partial<Config> = {};
    for (const key of Object.keys(DEFAULTS) as (keyof Config)[]) {
      if (key in resolved) {
        (picked as Record<string, unknown>)[key] = resolved[key];
      }
    }
    return picked;
  }

  function keyOf(list: ParticleSelectItem[]) {
    return list
      .map(
        (item) =>
          `${item.value}\u0001${item.label}\u0001${item.color ?? ""}\u0001${item.disabled ? 1 : 0}`,
      )
      .join("\u0002");
  }

  function indexOf(value: string | null) {
    if (value === null) return -1;
    return items.findIndex((item) => item.value === value);
  }

  function speed() {
    return Math.max(config.speed, 0.05);
  }

  /* 0 particle, 1 dither, 2 ascii; capitalised values work too */
  function modeIndex() {
    const value = String(config.mode).toLowerCase();
    return value === "dither" ? 1 : value === "ascii" ? 2 : 0;
  }

  function particlesOn() {
    return rendererReady() && !reducedMotion;
  }

  function relRect(el: Element | Range) {
    const r = el.getBoundingClientRect();
    const c = container.getBoundingClientRect();
    return { x: r.left - c.left, y: r.top - c.top, w: r.width, h: r.height };
  }

  function fgColor(): RGB {
    return parseColor(getComputedStyle(container).color);
  }

  function accentFor(index: number): RGB {
    const raw = (index >= 0 ? items[index]?.color : "") || config.color;
    return legible(raw ? parseColor(raw) : fgColor(), dark);
  }

  /* light or dark from the nearest opaque background behind the select */
  function detectScheme() {
    let el: Element | null = root.parentElement ?? root;
    while (el) {
      const bg = getComputedStyle(el).backgroundColor;
      if (colorAlpha(bg) > 0.5) return luminance(parseColor(bg)) < 0.5;
      el = el.parentElement;
    }
    return schemeQuery.matches;
  }

  function syncScheme() {
    const next = detectScheme();
    if (next === dark && container.dataset.scheme) return;
    dark = next;
    container.dataset.scheme = dark ? "dark" : "light";
    paintSwatches();
  }

  /* ---------- DOM sync ---------- */

  function swapToDivHost() {
    const div = document.createElement("div");
    div.className = "cui-ps-host";
    div.style.display = host.style.display;
    div.style.left = host.style.left;
    div.style.top = host.style.top;
    div.style.width = host.style.width;
    div.style.height = host.style.height;
    div.append(box);
    host.replaceWith(div);
    host = div;
    sourceCtx = null;
  }

  function renderItems() {
    popup.textContent = "";
    valueEl.textContent = "";
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      const option = document.createElement("div");
      option.className = "cui-ps-option";
      option.id = `${uid}-opt-${i}`;
      option.setAttribute("role", "option");
      option.dataset.index = String(i);
      if (item.disabled) option.setAttribute("aria-disabled", "true");
      if (config.swatches) {
        const swatch = document.createElement("span");
        swatch.className = "cui-ps-swatch";
        swatch.setAttribute("aria-hidden", "true");
        option.append(swatch);
      }
      const text = document.createElement("span");
      text.className = "cui-ps-text";
      text.textContent = item.label;
      option.append(text, svgIcon(CHECK_PATH, "cui-ps-check", "1.75"));
      popup.append(option);

      const sizer = document.createElement("span");
      sizer.dataset.sizer = "";
      sizer.setAttribute("aria-hidden", "true");
      sizer.textContent = item.label;
      valueEl.append(sizer);
    }
    const placeholderSizer = document.createElement("span");
    placeholderSizer.dataset.sizer = "";
    placeholderSizer.setAttribute("aria-hidden", "true");
    placeholderSizer.textContent = config.placeholder;
    valueEl.append(placeholderSizer, currentEl);
    paintSwatches();
    syncSelection();
  }

  function paintSwatches() {
    if (!config.swatches) return;
    const swatches = popup.querySelectorAll<HTMLElement>(".cui-ps-swatch");
    swatches.forEach((swatch, i) => {
      swatch.style.background = rgbString(accentFor(i));
    });
  }

  function syncSelection() {
    const index = indexOf(selected);
    const options = popup.children;
    for (let i = 0; i < options.length; i++) {
      options[i].setAttribute("aria-selected", i === index ? "true" : "false");
    }
    currentEl.textContent = index >= 0 ? items[index].label : config.placeholder;
    if (index >= 0) delete valueEl.dataset.empty;
    else valueEl.dataset.empty = "";
    input.value = index >= 0 ? items[index].value : "";
  }

  function syncStatic() {
    labelEl.textContent = config.label;
    labelEl.style.display = config.label ? "" : "none";
    if (config.label) {
      trigger.setAttribute("aria-labelledby", `${uid}-label ${uid}-value`);
      popup.setAttribute("aria-labelledby", `${uid}-label`);
      trigger.removeAttribute("aria-label");
    } else {
      trigger.removeAttribute("aria-labelledby");
      popup.removeAttribute("aria-labelledby");
      if (config.ariaLabel) {
        trigger.setAttribute("aria-label", config.ariaLabel);
        popup.setAttribute("aria-label", config.ariaLabel);
      } else {
        trigger.removeAttribute("aria-label");
        popup.removeAttribute("aria-label");
      }
    }
    trigger.disabled = config.disabled;
    if (config.name) {
      input.name = config.name;
      if (!input.isConnected) container.append(input);
    } else if (input.isConnected) {
      input.remove();
    }
  }

  function setHighlight(index: number, scroll = true) {
    if (highlighted === index) return;
    const options = popup.children;
    if (highlighted >= 0 && options[highlighted]) {
      options[highlighted].removeAttribute("data-highlighted");
    }
    highlighted = index;
    if (index >= 0 && options[index]) {
      const el = options[index] as HTMLElement;
      el.setAttribute("data-highlighted", "");
      trigger.setAttribute("aria-activedescendant", el.id);
      if (scroll && phase === "open") el.scrollIntoView({ block: "nearest" });
    } else {
      trigger.removeAttribute("aria-activedescendant");
    }
  }

  function enabledFrom(start: number, step: 1 | -1) {
    const n = items.length;
    for (let k = 0; k < n; k++) {
      const i = start + step * k;
      if (i < 0 || i >= n) break;
      if (!items[i].disabled) return i;
    }
    return -1;
  }

  /* ---------- geometry ---------- */

  function measure() {
    tw = trigger.offsetWidth;
    th = trigger.offsetHeight;
    triggerRadius = parseFloat(getComputedStyle(trigger).borderTopLeftRadius) || 0;
    const gap = parseFloat(getComputedStyle(container).getPropertyValue("--ps-gap")) || 8;

    host.style.display = "block";
    hideMenu(true);
    popup.style.width = "max-content";
    popup.style.minWidth = `${tw}px`;
    const natural = popup.getBoundingClientRect();
    pw = Math.ceil(natural.width);
    ph = Math.ceil(natural.height);
    popup.style.width = `${pw}px`;
    popupRadius = parseFloat(getComputedStyle(popup).borderTopLeftRadius) || 0;

    if (config.side === "top") side = -1;
    else if (config.side === "bottom") side = 1;
    else {
      const rect = trigger.getBoundingClientRect();
      const below = window.innerHeight - rect.bottom;
      const above = rect.top;
      side = below < ph + gap + 12 && above > below ? -1 : 1;
    }

    hostX = -PAD;
    hostY = side > 0 ? th + gap - PAD : -gap - ph - PAD;
    const hw = pw + PAD * 2;
    const hh = ph + PAD * 2;
    host.style.left = `${hostX}px`;
    host.style.top = `${hostY}px`;
    host.style.width = `${hw}px`;
    host.style.height = `${hh}px`;

    /* room for the sheet's overshoot, the swell below the menu and the
       swirl over the trigger */
    const marginX = Math.max(56, pw * 0.22) + 24;
    const minX = Math.min(0, hostX) - marginX;
    const maxX = Math.max(tw, hostX + hw) + marginX;
    let minY: number;
    let maxY: number;
    if (side > 0) {
      minY = -110;
      maxY = hostY + hh + 110;
    } else {
      minY = hostY - 110;
      maxY = th + 110;
    }
    outX = Math.floor(minX);
    outY = Math.floor(minY);
    outW = Math.ceil(maxX - outX);
    outH = Math.ceil(maxY - outY);
    output.style.left = `${outX}px`;
    output.style.top = `${outY}px`;
    output.style.width = `${outW}px`;
    output.style.height = `${outH}px`;

    valueRect = textRect(currentEl) ?? { x: tw * 0.3, y: th * 0.5 - 6, w: tw * 0.4, h: 12 };
    dpr = rendererPixelRatio();
    rendererResize(Math.max(1, Math.round(outW * dpr)), Math.max(1, Math.round(outH * dpr)));
    if (native && host instanceof HTMLCanvasElement) {
      const width = Math.max(1, Math.round(hw * dpr));
      const height = Math.max(1, Math.round(hh * dpr));
      if (host.width !== width || host.height !== height) {
        host.width = width;
        host.height = height;
      }
    }
  }

  function textRect(el: HTMLElement) {
    const node = el.firstChild;
    if (!node || !el.textContent) return null;
    const range = document.createRange();
    range.selectNodeContents(el);
    const r = relRect(range);
    range.detach?.();
    if (r.w <= 0 || r.h <= 0) return null;
    const box = relRect(el);
    const w = Math.min(r.w, Math.max(box.x + box.w - r.x, 1));
    return { x: r.x, y: r.y, w, h: r.h };
  }

  /* ---------- menu grid ---------- */

  function buildGrid() {
    cell = Math.max(1, config.particleSize) * (modeIndex() === 2 ? 2 : 1);
    while (Math.ceil(pw / cell) * Math.ceil(ph / cell) > MAX_CELLS) cell += 0.5;
    cols = Math.max(1, Math.ceil(pw / cell));
    rows = Math.max(1, Math.ceil(ph / cell));
    mask = new Uint8Array(cols * rows);

    const popupX = hostX + PAD;
    const popupY = hostY + PAD;
    const list: number[] = [];
    const corners: number[] = [];
    const r = popupRadius;
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++) {
        const cx = (col + 0.5) * cell;
        const cy = (row + 0.5) * cell;
        const qx = Math.max(Math.abs(cx - pw / 2) - (pw / 2 - r), 0);
        const qy = Math.max(Math.abs(cy - ph / 2) - (ph / 2 - r), 0);
        if (cx > pw || cy > ph || qx * qx + qy * qy > r * r) {
          corners.push(row * cols + col);
          continue;
        }
        list.push(row * cols + col);
      }
    }
    count = list.length;
    cellOf = Int32Array.from(list);
    cornerCells = Int32Array.from(corners);
    homeX = new Float32Array(count);
    homeY = new Float32Array(count);
    far = new Float32Array(count);
    rand = new Float32Array(count * 6);
    shadeC = new Float32Array(count * 3);
    mode = new Uint8Array(count).fill(MODE_GONE);
    wasHome = new Uint8Array(count);
    t0 = new Float32Array(count);
    dur = new Float32Array(count).fill(1);
    ax = new Float32Array(count);
    ay = new Float32Array(count);
    c1x = new Float32Array(count);
    c1y = new Float32Array(count);
    c2x = new Float32Array(count);
    c2y = new Float32Array(count);
    bx = new Float32Array(count);
    by = new Float32Array(count);
    spin = new Float32Array(count);
    startTex = new Float32Array(count);
    startSize = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      const index = cellOf[i];
      const col = index % cols;
      const row = (index - col) / cols;
      homeX[i] = popupX + (col + 0.5) * cell;
      homeY[i] = popupY + (row + 0.5) * cell;
      far[i] = side > 0 ? (row + 0.5) / rows : 1 - (row + 0.5) / rows;
      for (let k = 0; k < 6; k++) rand[i * 6 + k] = random();
    }
  }

  let glyphAtlas: HTMLCanvasElement | null = null;
  let glyphSize = 0;

  function uploadGlyphs() {
    if (modeIndex() !== 2) return;
    const px = Math.max(8, Math.round(cell * dpr));
    if (!glyphAtlas) glyphAtlas = document.createElement("canvas");
    if (px !== glyphSize) {
      glyphSize = px;
      glyphAtlas.width = px * GLYPHS.length;
      glyphAtlas.height = px;
      const ctx = glyphAtlas.getContext("2d");
      if (!ctx) return;
      ctx.clearRect(0, 0, glyphAtlas.width, px);
      ctx.fillStyle = "#fff";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font = `600 ${Math.round(px * 0.92)}px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace`;
      for (let g = 0; g < GLYPHS.length; g++) {
        ctx.fillText(GLYPHS[g], g * px + px / 2, px * 0.54);
      }
    }
    rendererUploadGlyphs(glyphAtlas);
  }

  /* the transition's color before shading: dither mode inks with it alone */
  let ink: RGB = [0, 0, 0];

  function shadeAll(accent: RGB) {
    ink = accent;
    const amount = clamp01(config.shade);
    for (let i = 0; i < count; i++) {
      const v = (rand[i * 6 + 5] * 2 - 1) * amount;
      for (let k = 0; k < 3; k++) {
        const c = accent[k];
        shadeC[i * 3 + k] = v >= 0 ? c + (1 - c) * v * 0.85 : c * (1 + v * 0.5);
      }
    }
  }

  /* ---------- menu capture ---------- */

  function drawReplica() {
    const hw = pw + PAD * 2;
    const hh = ph + PAD * 2;
    if (!replica) replica = document.createElement("canvas");
    const width = Math.max(1, Math.round(hw * dpr));
    const height = Math.max(1, Math.round(hh * dpr));
    if (replica.width !== width || replica.height !== height) {
      replica.width = width;
      replica.height = height;
    }
    const ctx = replica.getContext("2d");
    if (!ctx) return null;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, width, height);
    const sx = width / hw;
    const sy = height / hh;
    ctx.setTransform(sx, 0, 0, sy, PAD * sx, PAD * sy);

    const style = getComputedStyle(popup);
    const radius = parseFloat(style.borderTopLeftRadius) || 0;
    const popupBox = popup.getBoundingClientRect();

    /* outer shadows, clipped to outside the panel like CSS does */
    const shadows = parseShadows(style.boxShadow);
    if (shadows.length) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(-PAD, -PAD, hw, hh);
      roundRect(ctx, 0, 0, pw, ph, radius);
      ctx.clip("evenodd");
      const offset = hw + 200;
      for (let s = shadows.length - 1; s >= 0; s--) {
        const shadow = shadows[s];
        if (shadow.inset || colorAlpha(shadow.color) <= 0) continue;
        ctx.save();
        ctx.shadowColor = shadow.color;
        ctx.shadowBlur = shadow.blur * sx;
        ctx.shadowOffsetX = (shadow.x + offset) * sx;
        ctx.shadowOffsetY = shadow.y * sy;
        ctx.fillStyle = "#000";
        ctx.beginPath();
        roundRect(
          ctx,
          -shadow.spread - offset,
          -shadow.spread,
          pw + shadow.spread * 2,
          ph + shadow.spread * 2,
          Math.max(0, radius + shadow.spread),
        );
        ctx.fill();
        ctx.restore();
      }
      ctx.restore();
    }

    ctx.save();
    ctx.beginPath();
    roundRect(ctx, 0, 0, pw, ph, radius);
    ctx.fillStyle = style.backgroundColor;
    ctx.fill();
    ctx.clip();
    const borderWidth = parseFloat(style.borderTopWidth) || 0;
    if (borderWidth > 0 && colorAlpha(style.borderTopColor) > 0) {
      ctx.lineWidth = borderWidth;
      ctx.strokeStyle = style.borderTopColor;
      ctx.beginPath();
      roundRect(ctx, borderWidth / 2, borderWidth / 2, pw - borderWidth, ph - borderWidth, radius);
      ctx.stroke();
    }

    const options = popup.children;
    for (let i = 0; i < options.length; i++) {
      const option = options[i] as HTMLElement;
      const os = getComputedStyle(option);
      const rect = option.getBoundingClientRect();
      const x = rect.left - popupBox.left;
      const y = rect.top - popupBox.top;
      if (y > ph || y + rect.height < 0) continue;
      ctx.save();
      ctx.globalAlpha = parseFloat(os.opacity) || 1;
      if (colorAlpha(os.backgroundColor) > 0) {
        ctx.beginPath();
        roundRect(ctx, x, y, rect.width, rect.height, parseFloat(os.borderTopLeftRadius) || 0);
        ctx.fillStyle = os.backgroundColor;
        ctx.fill();
      }
      for (const child of Array.from(option.children)) {
        const cs = getComputedStyle(child);
        if (cs.display === "none" || parseFloat(cs.opacity) === 0) continue;
        const cr = child.getBoundingClientRect();
        const cx = cr.left - popupBox.left;
        const cy = cr.top - popupBox.top;
        if (child.classList.contains("cui-ps-swatch")) {
          ctx.beginPath();
          ctx.arc(cx + cr.width / 2, cy + cr.height / 2, cr.width / 2, 0, Math.PI * 2);
          ctx.fillStyle = cs.backgroundColor;
          ctx.fill();
        } else if (child.classList.contains("cui-ps-check")) {
          ctx.save();
          ctx.translate(cx, cy);
          ctx.scale(cr.width / 16, cr.height / 16);
          ctx.lineWidth = 1.75;
          ctx.lineCap = "round";
          ctx.lineJoin = "round";
          ctx.strokeStyle = cs.color;
          ctx.stroke(new Path2D(CHECK_PATH));
          ctx.restore();
        } else if (child.textContent) {
          drawText(ctx, child as HTMLElement, popupBox.left, popupBox.top);
        }
      }
      ctx.restore();
    }
    ctx.restore();
    return replica;
  }

  function drawText(
    ctx: CanvasRenderingContext2D,
    el: HTMLElement,
    originX: number,
    originY: number,
  ) {
    const text = el.textContent ?? "";
    if (!text) return;
    const style = getComputedStyle(el);
    const range = document.createRange();
    range.selectNodeContents(el);
    const r = range.getBoundingClientRect();
    ctx.font = fontOf(style);
    const spacing = style.letterSpacing;
    if ("letterSpacing" in ctx) {
      (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing =
        spacing === "normal" ? "0px" : spacing;
    }
    ctx.fillStyle = style.color;
    ctx.textBaseline = "alphabetic";
    const ascent = ctx.measureText(text).fontBoundingBoxAscent;
    ctx.fillText(text, r.left - originX, r.top - originY + ascent);
  }

  /* ink cells of a text span, at device-pixel resolution */
  function inkOf(el: HTMLElement) {
    const rect = textRect(el);
    const text = el.textContent ?? "";
    if (!rect || !text) return null;
    const style = getComputedStyle(el);
    const color = parseColor(style.color);
    const pad = 2;
    const step = 1 / dpr;
    const width = Math.ceil((rect.w + pad * 2) * dpr);
    const height = Math.ceil((rect.h + pad * 2) * dpr);
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, width);
    canvas.height = Math.max(1, height);
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return null;
    ctx.scale(dpr, dpr);
    ctx.beginPath();
    ctx.rect(pad, pad, rect.w, rect.h);
    ctx.clip();
    ctx.font = fontOf(style);
    const spacing = style.letterSpacing;
    if ("letterSpacing" in ctx) {
      (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing =
        spacing === "normal" ? "0px" : spacing;
    }
    ctx.fillStyle = "#fff";
    ctx.textBaseline = "alphabetic";
    const ascent = ctx.measureText(text).fontBoundingBoxAscent;
    ctx.fillText(text, pad, pad + ascent);
    const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    let stride = 1;
    let inkCount = 0;
    for (let i = 3; i < data.length; i += 4) if (data[i] > 20) inkCount++;
    while (inkCount / (stride * stride) > MAX_TEXT) stride++;
    const cells: number[] = [];
    for (let y = 0; y < canvas.height; y += stride) {
      for (let x = 0; x < canvas.width; x += stride) {
        let a = 0;
        for (let yy = 0; yy < stride && y + yy < canvas.height; yy++) {
          for (let xx = 0; xx < stride && x + xx < canvas.width; xx++) {
            a = Math.max(a, data[((y + yy) * canvas.width + x + xx) * 4 + 3]);
          }
        }
        if (a <= 20) continue;
        cells.push(
          rect.x - pad + (x + stride / 2) * step,
          rect.y - pad + (y + stride / 2) * step,
          a / 255,
        );
      }
    }
    return { cells: Float32Array.from(cells), color, size: step * stride, rect };
  }

  /* ---------- transitions ---------- */

  /* Opening follows the reference: the sheet slides out from under the
     trigger's edge below the value, runs sideways under the trigger a little
     past its ends, sags into a V and settles into the menu, nearest rows
     first. Closing swells the menu out in the picked item's color, then
     swirls it up past and behind the trigger and into the new value. */

  function origin(i: number, out: [number, number]) {
    out[0] = valueRect.x + rand[i * 6] * valueRect.w;
    out[1] = (side > 0 ? th - cell * 0.8 : cell * 0.8) + (rand[i * 6 + 1] - 0.5) * cell * 0.6;
  }

  const state = { x: 0, y: 0, size: 0, tex: 0, alpha: 0, mask: 0 };

  function evaluate(i: number, t: number) {
    const m = mode[i];
    const size = cell;
    if (m === MODE_HOME) {
      state.x = homeX[i];
      state.y = homeY[i];
      state.size = size;
      state.tex = 1;
      state.alpha = 0;
      state.mask = 1;
      return;
    }
    if (m === MODE_GONE) {
      state.x = bx[i];
      state.y = by[i];
      state.size = 0;
      state.tex = 0;
      state.alpha = 0;
      state.mask = 0;
      return;
    }
    const start = t0[i];
    const s = clamp01((t - start) / dur[i]);
    if (m === MODE_IN) {
      /* sideways first with an overshoot, then down: the sheet runs out under
         the trigger, sags into a V and settles into the menu */
      const over = c1x[i];
      const lag = c1y[i];
      const u = s - 1;
      const across = 1 + (over + 1) * u * u * u + over * u * u;
      const sv = clamp01((s - lag) / (1 - lag));
      const down = 1 - Math.pow(1 - sv, 2.4);
      let x = ax[i] + (bx[i] - ax[i]) * across + c2x[i] * Math.sin(Math.PI * s);
      let y = ay[i] + (by[i] - ay[i]) * down + c2y[i] * Math.sin(Math.PI * sv);
      const wobble = Math.pow(Math.sin(Math.PI * s), 1.2) * config.turbulence * 20;
      if (wobble > 0.01) {
        x += wobble * noiseX(i, t);
        y += wobble * 0.7 * noiseY(i, t);
      }
      if (wasHome[i]) {
        /* hangs off the trigger and overshoots its ends only a little. Past
           the ends the sheet droops away in a curve, its edge stays ragged
           while it runs out, and anything above that edge is eased back
           rather than pinned, so no straight line forms */
        const slack = pw * 0.15 + 8;
        const left = hostX + PAD - slack;
        x = Math.min(Math.max(x, left), left + pw + slack * 2);
        const loose = 1 - smooth(0.55, 1, s);
        const beyond = Math.max(0, -x, x - tw);
        const droop =
          (beyond * 0.65 + beyond * beyond * 0.006) * loose * (0.7 + 0.6 * rand[i * 6 + 3]);
        const rough = 1 - smooth(0.15, 0.85, s);
        const ragged =
          (rand[i * 6 + 1] * 3 + noiseY(i, t) * 0.8) * cell * rough;
        y += side * (droop + ragged);
        const top = (side > 0 ? th - cell : cell) + side * droop;
        const over = side > 0 ? top - y : y - top;
        if (over > 0) y += side * over * 0.7;
      }
      const landed = smooth(start + dur[i], start + dur[i] + LAND / speed(), t);
      state.x = x;
      state.y = y;
      state.size = startSize[i] + (size - startSize[i]) * smooth(0, 0.35, s);
      state.tex = startTex[i] + (1 - startTex[i]) * smooth(0.5, 1, s);
      state.alpha = 1 - landed;
      state.mask = landed;
      return;
    }
    /* MODE_OUT */
    if (t < start) {
      state.x = ax[i];
      state.y = ay[i];
      state.size = startSize[i];
      state.tex = startTex[i];
      state.alpha = wasHome[i] ? 0 : 1;
      state.mask = wasHome[i] ? 1 : 0;
      return;
    }
    const e = easeInOut(s);
    let x = bezier(ax[i], c1x[i], c2x[i], bx[i], e);
    let y = bezier(ay[i], c1y[i], c2y[i], by[i], e);
    /* closing in, each particle orbits the value it is headed for, so the
       cloud turns as it drains in */
    const ox = x - bx[i];
    const oy = y - by[i];
    const turn = spin[i] * smooth(0.2, 1, s) * clamp01(1 - Math.hypot(ox, oy) / 240);
    if (turn !== 0) {
      const cs = Math.cos(turn);
      const sn = Math.sin(turn);
      const squash = 1 - 0.3 * Math.min(1, Math.abs(turn));
      x = bx[i] + ox * cs - oy * sn;
      y = by[i] + (ox * sn + oy * cs) * squash;
    }
    const wobble = Math.pow(Math.sin(Math.PI * s), 1.1) * config.turbulence * 24;
    if (wobble > 0.01) {
      x += wobble * noiseX(i, t);
      y += wobble * noiseY(i, t);
    }
    state.x = x;
    state.y = y;
    state.size = startSize[i] * (1 - 0.6 * smooth(0.6, 1, s));
    state.tex = startTex[i] * (1 - smooth(0, 0.3, s));
    state.alpha = 1 - smooth(0.82, 1, s);
    state.mask = 0;
    if (s >= 1) mode[i] = MODE_GONE;
  }

  function noiseX(i: number, t: number) {
    const hx = homeX[i];
    const hy = homeY[i];
    const r = rand[i * 6 + 2];
    return (
      Math.sin(t * 2.3 + hy * 0.045 + r * 1.7) +
      0.5 * Math.sin(t * 4.1 + hx * 0.07 + r * 4.0)
    ) * 0.66;
  }

  function noiseY(i: number, t: number) {
    const hx = homeX[i];
    const hy = homeY[i];
    const r = rand[i * 6 + 3];
    return (
      Math.cos(t * 1.9 + hx * 0.05 + r * 2.1) +
      0.5 * Math.cos(t * 3.6 + hy * 0.06 + r * 3.3)
    ) * 0.66;
  }

  function beginOpen(t: number) {
    const k = speed();
    const spread = clamp01(config.spread);
    const centerX = hostX + PAD + pw / 2;
    const o: [number, number] = [0, 0];
    let maxDist = 1;
    for (let i = 0; i < count; i++) {
      origin(i, o);
      maxDist = Math.max(maxDist, Math.hypot(homeX[i] - o[0], homeY[i] - o[1]));
    }
    /* the V's point sits between the value and the menu's middle */
    const axis = (valueRect.x + valueRect.w / 2 + centerX) / 2;
    const reach = Math.max(axis - (hostX + PAD), hostX + PAD + pw - axis, 1);
    for (let i = 0; i < count; i++) {
      evaluate(i, t);
      const r = i * 6;
      const tx = homeX[i];
      const ty = homeY[i];
      if (mode[i] === MODE_OUT && t < t0[i] && wasHome[i]) {
        mode[i] = MODE_HOME;
        continue;
      }
      if (mode[i] === MODE_HOME) continue;
      if (mode[i] === MODE_OUT && state.alpha > 0.01) {
        /* caught on its way out: turn around from where it is */
        ax[i] = state.x;
        ay[i] = state.y;
        startSize[i] = Math.max(state.size, cell * 0.5);
        startTex[i] = state.tex;
        t0[i] = t;
        dur[i] = (0.3 + 0.16 * rand[r + 4]) / k;
        c1x[i] = 0;
        c1y[i] = 0;
        c2x[i] = 0;
        c2y[i] = 0;
        wasHome[i] = 0;
      } else {
        origin(i, o);
        ax[i] = o[0];
        ay[i] = o[1];
        startSize[i] = cell * 0.9;
        startTex[i] = 0;
        const dist = Math.hypot(tx - o[0], ty - o[1]) / maxDist;
        const across = Math.abs(tx - axis) / reach;
        t0[i] = t + (rand[r + 4] * 0.08) / k;
        dur[i] = (0.4 + 0.28 * dist + 0.1 * rand[r + 5]) / k;
        c1x[i] = (0.6 + 2.6 * spread) * (0.6 + 0.4 * rand[r + 2]);
        c1y[i] = Math.min(0.62, 0.5 * Math.pow(across, 1.1) * (0.75 + 0.5 * rand[r + 3]));
        c2x[i] = ((tx - centerX) / (pw / 2)) * spread * (8 + 24 * rand[r + 5]);
        c2y[i] = side * (rand[r + 1] - 0.5) * 10;
        wasHome[i] = 1;
      }
      bx[i] = tx;
      by[i] = ty;
      mode[i] = MODE_IN;
    }
    shadowFrom = currentShadow(t);
    shadowTo = 1;
    shadowStart = t + 0.42 / k;
    shadowDur = 0.4 / k;
  }

  function beginClose(t: number) {
    const k = speed();
    const spread = clamp01(config.spread);
    const centerX = hostX + PAD + pw / 2;
    const inkCount = newInk.length / 3;
    /* the whole cloud turns one way, rising on the far side and curling over
       into the value; a few particles tumble against it */
    const turnSign = -side;
    for (let i = 0; i < count; i++) {
      evaluate(i, t);
      const r = i * 6;
      const m = mode[i];
      if (m === MODE_GONE) continue;
      if (m === MODE_IN && t < t0[i]) {
        mode[i] = MODE_GONE;
        bx[i] = ax[i];
        by[i] = ay[i];
        continue;
      }
      let sx: number;
      let sy: number;
      if (m === MODE_HOME || (m === MODE_IN && state.mask > 0.5)) {
        /* the far end of the menu lets go first */
        sx = homeX[i];
        sy = homeY[i];
        wasHome[i] = 1;
        startTex[i] = 1;
        startSize[i] = cell;
        t0[i] = t + (0.03 + (1 - far[i]) * 0.16 + rand[r + 4] * 0.06) / k;
        dur[i] = (0.46 + 0.12 * rand[r + 5]) / k;
      } else {
        sx = state.x;
        sy = state.y;
        wasHome[i] = 0;
        startTex[i] = state.tex;
        startSize[i] = Math.max(state.size, cell * 0.3);
        t0[i] = t;
        dur[i] = (0.36 + 0.1 * rand[r + 5]) / k;
      }
      let ex = valueRect.x + valueRect.w * rand[r];
      let ey = valueRect.y + valueRect.h * 0.5;
      if (inkCount > 0) {
        const pick = Math.min(inkCount - 1, Math.floor(rand[r + 1] * inkCount));
        ex = newInk[pick * 3];
        ey = newInk[pick * 3 + 1];
      }
      /* swell down and out first, then up past the trigger */
      const out = (sx - centerX) / (pw / 2);
      ax[i] = sx;
      ay[i] = sy;
      c1x[i] = sx + out * (0.3 + spread) * (18 + 40 * rand[r + 2]);
      c1y[i] = sy + side * (0.3 + spread) * (40 + 60 * rand[r + 3]);
      c2x[i] = ex + (rand[r + 4] - 0.5) * spread * 150;
      c2y[i] = ey - side * (26 + 54 * rand[r + 1]) * (0.4 + spread);
      bx[i] = ex;
      by[i] = ey;
      spin[i] =
        turnSign *
        (rand[r + 5] < 0.86 ? 1 : -0.7) *
        (0.35 + 0.55 * rand[r + 2]) *
        Math.PI *
        (0.4 + config.turbulence);
      mode[i] = MODE_OUT;
    }
    shadowFrom = currentShadow(t);
    shadowTo = 0;
    shadowStart = t;
    shadowDur = 0.36 / k;
  }

  function currentShadow(t: number) {
    const s = smooth(0, 1, (t - shadowStart) / Math.max(shadowDur, 1e-3));
    return shadowFrom + (shadowTo - shadowFrom) * s;
  }

  /* old value text scatters, the new one forms from incoming particles */
  function beginMorph(t: number, oldInk: ReturnType<typeof inkOf>, nextInk: ReturnType<typeof inkOf>) {
    const k = speed();
    const oldN = oldInk ? oldInk.cells.length / 3 : 0;
    const newN = nextInk ? nextInk.cells.length / 3 : 0;
    textCount = oldN + newN;
    txFrom = new Float32Array(textCount);
    tyFrom = new Float32Array(textCount);
    txTo = new Float32Array(textCount);
    tyTo = new Float32Array(textCount);
    tt0 = new Float32Array(textCount);
    tdur = new Float32Array(textCount);
    tcov = new Float32Array(textCount);
    tkind = new Uint8Array(textCount);
    tcolor = new Float32Array(textCount * 3);
    tcell = new Float32Array(textCount);
    morphEnd = t;
    let n = 0;
    if (oldInk) {
      const { cells, color, size, rect } = oldInk;
      for (let j = 0; j < oldN; j++, n++) {
        const x = cells[j * 3];
        const y = cells[j * 3 + 1];
        const xFrac = (x - rect.x) / Math.max(rect.w, 1);
        txFrom[n] = x;
        tyFrom[n] = y;
        txTo[n] = x + (random() - 0.5) * 16;
        tyTo[n] = y + (random() - 0.5) * 9 + side * 3;
        tt0[n] = t + (0.02 + random() * 0.1 + xFrac * 0.06) / k;
        tdur[n] = (0.3 + random() * 0.12) / k;
        tcov[n] = cells[j * 3 + 2];
        tkind[n] = 0;
        tcolor.set(color, n * 3);
        tcell[n] = size;
        morphEnd = Math.max(morphEnd, tt0[n] + tdur[n]);
      }
    }
    if (nextInk) {
      const { cells, color, size, rect } = nextInk;
      for (let j = 0; j < newN; j++, n++) {
        const x = cells[j * 3];
        const y = cells[j * 3 + 1];
        const xFrac = (x - rect.x) / Math.max(rect.w, 1);
        txFrom[n] = x + (random() - 0.5) * 44;
        tyFrom[n] = y + (random() - 0.5) * 26 + side * 4;
        txTo[n] = x;
        tyTo[n] = y;
        tt0[n] = t + (0.26 + random() * 0.16 + xFrac * 0.1) / k;
        tdur[n] = (0.22 + random() * 0.06) / k;
        tcov[n] = cells[j * 3 + 2];
        tkind[n] = 1;
        tcolor.set(color, n * 3);
        tcell[n] = size;
        morphEnd = Math.max(morphEnd, tt0[n] + tdur[n]);
      }
    }
    morphActive = textCount > 0;
    if (morphActive) valueEl.dataset.morph = "";
  }

  function endMorph() {
    morphActive = false;
    textCount = 0;
    delete valueEl.dataset.morph;
  }

  /* ---------- frame ---------- */

  function ensureInstances(n: number) {
    if (instances.length < n * STRIDE) {
      instances = new Float32Array(Math.ceil(n * 1.25) * STRIDE);
    }
  }

  function step(t: number) {
    let busy = false;
    let n = 0;
    ensureInstances(count + textCount);
    const data = instances;
    const ox = outX;
    const oy = outY;
    const hw = pw + PAD * 2;
    const hh = ph + PAD * 2;
    /* particles sit on the menu's pixel grid, like the reference mosaic */
    const gridX = hostX + PAD;
    const gridY = hostY + PAD;
    let allLanded = true;
    let allGone = true;
    const drawMode = modeIndex();
    const dither = drawMode === 1;
    const shading = clamp01(config.shade);
    /* ASCII characters flicker about 15 times a second while they fly */
    const tick = Math.floor(t * 15);
    for (let i = 0; i < count; i++) {
      evaluate(i, t);
      const m = mode[i];
      /* in dither mode a departing cell gives way only as its ink comes in,
         so the menu breaks into dots instead of opening holes */
      const leaving = dither && m !== MODE_IN && wasHome[i] === 1;
      mask[cellOf[i]] = Math.round((leaving ? Math.max(state.mask, state.tex) : state.mask) * 255);
      if (m === MODE_IN && state.mask < 1) allLanded = false;
      if (m !== MODE_GONE) allGone = false;
      if (state.alpha <= 0.004 || state.size <= 0.05) continue;
      const o = n * STRIDE;
      if (dither) {
        /* a soft splat in the density field the 8x8 Bayer matrix thresholds,
           at its unsnapped position so the field moves smoothly. Shade paints
           broad light and dark patches onto the sheet rather than per
           particle, so they come out as different patterns, not noise */
        const hx = homeX[i];
        const hy = homeY[i];
        const patch =
          0.6 * Math.sin(hx * 0.05 + 0.6 * Math.sin(hy * 0.04)) * Math.cos(hy * 0.07 - 0.8) +
          0.4 * Math.sin((hx * 0.7 - hy) * 0.035 + 2.1);
        const weight =
          state.alpha *
          DITHER_INK *
          (1 + shading * 0.8 * patch) *
          (leaving ? 1 - state.tex : 1);
        if (weight <= 0.002) continue;
        data[o] = state.x - ox;
        data[o + 1] = state.y - oy;
        data[o + 2] = state.size;
        data[o + 3] = weight;
        data[o + 4] = ink[0];
        data[o + 5] = ink[1];
        data[o + 6] = ink[2];
        data[o + 7] = 0;
        data[o + 8] = 0;
        data[o + 9] = 0;
        data[o + 10] = 1;
        data[o + 11] = 0;
        n++;
        continue;
      }
      data[o] = gridX + (Math.floor((state.x - gridX) / cell) + 0.5) * cell - ox;
      data[o + 1] = gridY + (Math.floor((state.y - gridY) / cell) + 0.5) * cell - oy;
      let style = 0;
      if (drawMode === 2) {
        /* the character gets denser as the particle lands */
        const energy = 0.3 + 0.7 * rand[i * 6 + 5];
        const fill = energy + (1 - energy) * state.tex;
        style = Math.min(GLYPHS.length - 1, Math.floor(fill * GLYPHS.length));
        if (hash01(i * 12.9898 + tick * 78.233) < 0.35 * (1 - state.tex)) {
          style = Math.floor(hash01(i * 4.1414 + tick * 31.7) * GLYPHS.length);
        }
      }
      data[o + 2] = state.size;
      data[o + 3] = state.alpha;
      data[o + 4] = shadeC[i * 3];
      data[o + 5] = shadeC[i * 3 + 1];
      data[o + 6] = shadeC[i * 3 + 2];
      data[o + 7] = state.tex;
      data[o + 8] = (homeX[i] - hostX) / hw;
      data[o + 9] = (homeY[i] - hostY) / hh;
      data[o + 10] = 1;
      data[o + 11] = style;
      n++;
    }
    for (let j = 0; j < textCount; j++) {
      const s = clamp01((t - tt0[j]) / tdur[j]);
      let x: number;
      let y: number;
      let alpha: number;
      let size: number;
      if (tkind[j] === 0) {
        const e = 1 - (1 - s) * (1 - s);
        x = txFrom[j] + (txTo[j] - txFrom[j]) * e;
        y = tyFrom[j] + (tyTo[j] - tyFrom[j]) * e;
        alpha = tcov[j] * (1 - smooth(0.05, 0.9, s));
        size = tcell[j] * (1 + 1.2 * s);
      } else {
        if (t < tt0[j]) continue;
        const e = easeOut(s);
        x = txFrom[j] + (txTo[j] - txFrom[j]) * e;
        y = tyFrom[j] + (tyTo[j] - tyFrom[j]) * e;
        alpha = tcov[j] * smooth(0, 0.3, s);
        size = tcell[j] * (1 + 1.5 * (1 - e));
      }
      if (alpha <= 0.004) continue;
      const o = n * STRIDE;
      data[o] = x - ox;
      data[o + 1] = y - oy;
      data[o + 2] = size;
      data[o + 3] = alpha;
      data[o + 4] = tcolor[j * 3];
      data[o + 5] = tcolor[j * 3 + 1];
      data[o + 6] = tcolor[j * 3 + 2];
      data[o + 7] = 0;
      data[o + 8] = 0;
      data[o + 9] = 0;
      data[o + 10] = 0;
      data[o + 11] = -1;
      n++;
    }

    const shadow = currentShadow(t);
    const panelVisible = panelReady && (phase === "opening" || phase === "closing");
    if (panelVisible) {
      const corner = Math.round(shadow * 255);
      for (let i = 0; i < cornerCells.length; i++) mask[cornerCells[i]] = corner;
      rendererUploadMask(mask, cols, rows);
    }
    const frame: FrameParams = {
      width: outW,
      height: outH,
      panel: panelVisible,
      panelRect: [hostX - ox, hostY - oy, hw, hh],
      popupRect: [PAD, PAD, pw, ph],
      cell,
      cols,
      rows,
      shadow,
      trigger: [-ox, -oy, tw, th],
      radius: triggerRadius,
      tap: [cell / 4 / hw, cell / 4 / hh],
      mode: drawMode,
      /* half a particle per dot: two CSS pixels at the default size */
      ditherPx: Math.max(1, Math.round(Math.max(1, Math.round(cell / 2)) * dpr)),
      ink,
      glyphCount: GLYPHS.length,
    };
    rendererDraw(frame, data, n);

    const shadowDone = t >= shadowStart + shadowDur;
    if (phase === "opening") {
      if (allLanded && shadowDone) finishOpen();
      else busy = true;
    } else if (phase === "closing") {
      if (allGone && shadowDone) finishClose();
      else busy = true;
    }
    if (morphActive) {
      if (t >= morphEnd) {
        endMorph();
        if (phase === "closed" || phase === "open") rendererClear();
      } else busy = true;
    }
    if (!busy && phase === "closed" && !morphActive) {
      output.style.display = "none";
    }
    return busy;
  }

  function loop() {
    raf = 0;
    if (destroyed) return;
    const busy = step(performance.now() / 1000);
    if (busy && document.visibilityState !== "hidden") {
      raf = requestAnimationFrame(loop);
    }
  }

  function kick() {
    if (!raf && !destroyed) raf = requestAnimationFrame(loop);
  }

  /* ---------- open / close ---------- */

  function setOpenAttr(open: boolean) {
    if (open) container.dataset.open = "";
    else delete container.dataset.open;
    trigger.setAttribute("aria-expanded", open ? "true" : "false");
  }

  /* fallback mode fades the DOM menu out while the canvas draws it, and keeps
     it clickable so an option can be picked as it forms; html-in-canvas mode
     keeps the source canvas painted (blank) so captures keep arriving */
  function hideMenu(hidden: boolean) {
    host.style.opacity = hidden && !native ? "0" : "";
  }

  function openMenu() {
    if (destroyed || config.disabled || items.length === 0) return;
    if (phase === "open" || phase === "opening") return;
    const wasClosing = phase === "closing";
    cancelClosePending();
    setOpenAttr(true);
    popup.style.pointerEvents = "";
    const index = indexOf(selected);
    setHighlight(index >= 0 && !items[index].disabled ? index : enabledFrom(0, 1), false);
    onOpenChange?.(true);

    if (!particlesOn()) {
      if (morphActive) finishAll();
      phase = "open";
      openedWithParticles = false;
      measure();
      hideMenu(false);
      popup.animate(
        reducedMotion
          ? [{ opacity: 0 }, { opacity: 1 }]
          : [
              { opacity: 0, transform: `translateY(${-4 * side}px) scale(.98)` },
              { opacity: 1, transform: "none" },
            ],
        { duration: 150, easing: EASE },
      );
      requestNativePaint();
      scrollHighlightIntoView();
      return;
    }

    output.style.display = "block";
    if (!wasClosing) {
      measure();
      buildGrid();
      panelReady = false;
    } else {
      host.style.display = "block";
    }
    hideMenu(true);
    phase = "opening";
    openedWithParticles = true;
    uploadGlyphs();
    shadeAll(accentFor(indexOf(selected)));
    const t = performance.now() / 1000;
    if (native) {
      requestNativePaint();
    } else {
      const image = drawReplica();
      if (image) {
        rendererUploadPanel(image);
        panelReady = true;
      }
    }
    beginOpen(t);
    step(t);
    kick();
  }

  function closeMenu(pick?: number) {
    if (destroyed) return;
    if (phase === "closed" || phase === "closing") {
      if (pick !== undefined) applyPick(pick, true);
      return;
    }
    const t = performance.now() / 1000;
    const changed = pick !== undefined && pick >= 0 && items[pick]?.value !== selected;
    const animated = particlesOn() && (phase === "opening" || openedWithParticles);
    const oldInk = changed && animated ? inkOf(currentEl) : null;
    if (pick !== undefined) applyPick(pick, false);
    setOpenAttr(false);
    setHighlight(-1);
    popup.style.pointerEvents = "none";
    onOpenChange?.(false);
    const accent = accentFor(indexOf(selected));

    if (!animated) {
      phase = "closed";
      const animation = popup.animate([{ opacity: 1 }, { opacity: 0 }], {
        duration: 100,
        easing: EASE,
      });
      animation.onfinish = () => {
        if (phase === "closed") host.style.display = "none";
      };
      return;
    }

    valueRect = textRect(currentEl) ?? valueRect;
    const nextInk = inkOf(currentEl);
    newInk = nextInk ? nextInk.cells : new Float32Array(0);
    if (changed) beginMorph(t, oldInk, nextInk);

    const wasOpen = phase === "open";
    phase = "closing";
    output.style.display = "block";
    if (wasOpen && native) {
      /* wait for one capture with the new selection drawn in; until then the
         source canvas keeps showing the menu */
      panelReady = false;
      closePending = { accent };
      requestNativePaint();
      closeTimer = window.setTimeout(() => {
        if (!closePending) return;
        /* no fresh capture came: dissolve the last one the source still shows */
        if (host instanceof HTMLCanvasElement) {
          rendererUploadPanel(host);
          panelReady = true;
        }
        startClose(performance.now() / 1000);
      }, 120);
      step(t);
      kick();
      return;
    }
    if (wasOpen) {
      const image = drawReplica();
      if (image) {
        rendererUploadPanel(image);
        panelReady = true;
      }
    }
    uploadGlyphs();
    shadeAll(accent);
    hideMenu(true);
    beginClose(t);
    step(t);
    kick();
  }

  function startClose(t: number) {
    if (!closePending) return;
    const { accent } = closePending;
    cancelClosePending();
    uploadGlyphs();
    shadeAll(accent);
    beginClose(t);
    step(t);
    kick();
    /* a GPU frame drawn now reaches the screen a frame later, so clearing the
       source canvas right away would blank the menu for that frame */
    const canvas = host;
    const ctx = sourceCtx;
    if (ctx && canvas instanceof HTMLCanvasElement) {
      requestAnimationFrame(() => {
        if (phase === "closing" && host === canvas) {
          ctx.clearRect(0, 0, canvas.width, canvas.height);
        }
      });
    }
  }

  function cancelClosePending() {
    closePending = null;
    if (closeTimer) {
      window.clearTimeout(closeTimer);
      closeTimer = 0;
    }
  }

  function applyPick(index: number, animate: boolean) {
    const item = items[index];
    if (!item || item.disabled || item.value === selected) return;
    let oldInk: ReturnType<typeof inkOf> = null;
    if (animate && particlesOn()) {
      if (phase === "closed") {
        output.style.display = "block";
        measure();
        host.style.display = "none";
      }
      oldInk = inkOf(currentEl);
    }
    selected = item.value;
    syncSelection();
    onChange?.(item.value);
    if (animate && oldInk) morphTo(oldInk);
  }

  /* value changed without the menu (typeahead while closed, a new `value` prop) */
  function morphTo(oldInk: ReturnType<typeof inkOf>) {
    if (!particlesOn()) return;
    valueRect = textRect(currentEl) ?? valueRect;
    const nextInk = inkOf(currentEl);
    if (phase === "closed") newInk = nextInk ? nextInk.cells : new Float32Array(0);
    output.style.display = "block";
    beginMorph(performance.now() / 1000, oldInk, nextInk);
    kick();
  }

  function finishOpen() {
    phase = "open";
    for (let i = 0; i < count; i++) mode[i] = MODE_HOME;
    if (native) {
      handoffPending = true;
      requestNativePaint();
    } else {
      hideMenu(false);
      if (!morphActive) rendererClear();
    }
    scrollHighlightIntoView();
  }

  function finishClose() {
    phase = "closed";
    host.style.display = "none";
    panelReady = false;
    if (!morphActive) {
      rendererClear();
      output.style.display = "none";
    }
  }

  /* drops every running transition at its end state */
  function finishAll() {
    cancelClosePending();
    if (morphActive) endMorph();
    if (phase === "opening") {
      phase = "open";
      for (let i = 0; i < count; i++) mode[i] = MODE_HOME;
      hideMenu(false);
      requestNativePaint();
    } else if (phase === "closing") {
      phase = "closed";
      for (let i = 0; i < count; i++) mode[i] = MODE_GONE;
      host.style.display = "none";
    }
    if (handoffPending || handoffQueued) requestNativePaint();
    handoffPending = false;
    handoffQueued = false;
    rendererClear();
    output.style.display = "none";
  }

  function scrollHighlightIntoView() {
    const el = highlighted >= 0 ? (popup.children[highlighted] as HTMLElement) : null;
    if (el && popup.scrollHeight > popup.clientHeight) {
      el.scrollIntoView({ block: "nearest" });
    }
  }

  function requestNativePaint() {
    if (native && host instanceof HTMLCanvasElement) {
      (host as PaintableCanvas).requestPaint?.();
    }
  }

  /* ---------- html-in-canvas capture ---------- */

  let paintRetries = 0;

  function stashCapture(canvas: HTMLCanvasElement) {
    if (!handoffCopy) handoffCopy = document.createElement("canvas");
    if (handoffCopy.width !== canvas.width || handoffCopy.height !== canvas.height) {
      handoffCopy.width = canvas.width;
      handoffCopy.height = canvas.height;
    }
    const ctx = handoffCopy.getContext("2d");
    if (!ctx || !sourceCtx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(canvas, 0, 0);
    sourceCtx.clearRect(0, 0, canvas.width, canvas.height);
  }

  /* runs before the next paint, so the clear and the capture land together */
  function finishHandoff() {
    if (!handoffQueued) return;
    handoffQueued = false;
    if (phase !== "open" || !sourceCtx || !handoffCopy) return;
    if (!(host instanceof HTMLCanvasElement)) return;
    if (!morphActive) rendererClear();
    sourceCtx.drawImage(handoffCopy, 0, 0);
  }

  function onPaint() {
    if (!native || !sourceCtx || !(host instanceof HTMLCanvasElement)) return;
    /* a closed menu has nothing to capture (and no paint record to capture) */
    if (phase === "closed" || host.style.display === "none") return;
    const canvas = host;
    try {
      sourceCtx.reset();
      drawHtmlInCanvas(canvas, sourceCtx, box);
      paintRetries = 0;
    } catch (error) {
      /* the first paint after the menu appears has no paint record yet */
      if (paintRetries < 6 && error instanceof DOMException && error.name === "InvalidStateError") {
        paintRetries++;
        requestAnimationFrame(() => requestNativePaint());
        return;
      }
      console.warn("ParticleSelect: html-in-canvas capture failed, drawing the menu itself.", error);
      native = false;
      swapToDivHost();
      if (phase === "opening" || phase === "closing") {
        hideMenu(true);
        const image = drawReplica();
        if (image) {
          rendererUploadPanel(image);
          panelReady = true;
        }
      }
      if (phase === "open") hideMenu(false);
      return;
    }
    if (phase === "open") {
      if (handoffPending || handoffQueued) {
        /* the GPU frame with the finished menu is still on screen, and a clear
           issued here only lands next frame; showing the capture now would draw
           the menu (and its shadow) twice, so hold it until then */
        stashCapture(canvas);
        if (handoffPending) {
          handoffPending = false;
          handoffQueued = true;
          requestAnimationFrame(finishHandoff);
        }
      }
      return;
    }
    /* while the particles run, the capture only feeds the GPU */
    rendererUploadPanel(canvas);
    const t = performance.now() / 1000;
    if (closePending) {
      /* startClose clears the source a frame later, once the GPU shows the menu */
      panelReady = true;
      startClose(t);
      return;
    }
    sourceCtx.clearRect(0, 0, canvas.width, canvas.height);
    if (phase === "opening") panelReady = true;
    step(t);
    kick();
  }

  if (native && host instanceof HTMLCanvasElement) {
    (host as PaintableCanvas).onpaint = onPaint;
  }

  /* ---------- input ---------- */

  let typeBuffer = "";
  let typeTimer = 0;

  /* a repeated letter cycles through matches, a longer query refines in place */
  function typeahead(char: string) {
    const n = items.length;
    if (!n) return;
    window.clearTimeout(typeTimer);
    typeBuffer += char.toLowerCase();
    typeTimer = window.setTimeout(() => {
      typeBuffer = "";
    }, 600);
    const open = phase === "open" || phase === "opening";
    const current = open ? highlighted : indexOf(selected);
    const repeated = typeBuffer.split("").every((c) => c === typeBuffer[0]);
    const query = repeated ? typeBuffer[0] : typeBuffer;
    const start = current < 0 ? 0 : query.length === 1 ? current + 1 : current;
    for (let k = 0; k < n; k++) {
      const index = (start + k) % n;
      const item = items[index];
      if (item.disabled || !item.label.toLowerCase().startsWith(query)) continue;
      if (open) setHighlight(index);
      else applyPick(index, true);
      return;
    }
  }

  function onKeyDown(event: KeyboardEvent) {
    if (config.disabled) return;
    const open = phase === "open" || phase === "opening";
    const n = items.length;
    switch (event.key) {
      case "ArrowDown": {
        event.preventDefault();
        if (!open) {
          openMenu();
          return;
        }
        if (event.altKey) {
          closeMenu(highlighted >= 0 ? highlighted : undefined);
          return;
        }
        const next = enabledFrom(highlighted + 1, 1);
        if (next >= 0) setHighlight(next);
        return;
      }
      case "ArrowUp": {
        event.preventDefault();
        if (!open) {
          openMenu();
          if (indexOf(selected) < 0) setHighlight(enabledFrom(n - 1, -1), false);
          return;
        }
        if (event.altKey) {
          closeMenu(highlighted >= 0 ? highlighted : undefined);
          return;
        }
        const previous = enabledFrom(highlighted < 0 ? n - 1 : highlighted - 1, -1);
        if (previous >= 0) setHighlight(previous);
        return;
      }
      case "Home":
      case "PageUp":
        event.preventDefault();
        if (!open) openMenu();
        setHighlight(enabledFrom(0, 1));
        return;
      case "End":
      case "PageDown":
        event.preventDefault();
        if (!open) openMenu();
        setHighlight(enabledFrom(n - 1, -1));
        return;
      case "Enter":
        event.preventDefault();
        if (open) closeMenu(highlighted >= 0 ? highlighted : undefined);
        else openMenu();
        return;
      case " ":
        if (typeBuffer) {
          event.preventDefault();
          typeahead(" ");
          return;
        }
        event.preventDefault();
        if (open) closeMenu(highlighted >= 0 ? highlighted : undefined);
        else openMenu();
        return;
      case "Escape":
        if (open) {
          event.preventDefault();
          event.stopPropagation();
          closeMenu();
        }
        return;
      case "Tab":
        if (open) closeMenu();
        return;
      default:
        if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
          typeahead(event.key);
        }
    }
  }

  function onTriggerClick() {
    if (config.disabled) return;
    if (phase === "open" || phase === "opening") closeMenu();
    else openMenu();
  }

  function optionIndex(target: EventTarget | null) {
    const el = (target as Element | null)?.closest?.(".cui-ps-option") as HTMLElement | null;
    if (!el || !popup.contains(el)) return -1;
    return Number(el.dataset.index ?? -1);
  }

  function onPopupPointerMove(event: PointerEvent) {
    if (phase !== "open" && phase !== "opening") return;
    const index = optionIndex(event.target);
    if (index >= 0 && !items[index]?.disabled) setHighlight(index, false);
  }

  function onPopupClick(event: MouseEvent) {
    if (phase !== "open" && phase !== "opening") return;
    const index = optionIndex(event.target);
    if (index < 0 || items[index]?.disabled) return;
    /* mousedown on the menu is cancelled, so focus never left the trigger */
    closeMenu(index);
  }

  function onPopupMouseDown(event: MouseEvent) {
    event.preventDefault();
  }

  function onDocumentPointerDown(event: PointerEvent) {
    if (phase !== "open" && phase !== "opening") return;
    const target = event.target as Node | null;
    if (target && container.contains(target)) return;
    closeMenu();
  }

  function onFocusOut(event: FocusEvent) {
    if (phase !== "open" && phase !== "opening") return;
    const next = event.relatedTarget as Node | null;
    if (next && container.contains(next)) return;
    if (!next && document.hasFocus()) return;
    closeMenu();
  }

  function onVisibility() {
    if (document.visibilityState === "hidden") {
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
      if (phase === "opening" || phase === "closing" || morphActive) finishAll();
    }
  }

  function onMotionChange() {
    reducedMotion = motionQuery.matches;
    if (reducedMotion) finishAll();
  }

  /* the GPU context is made on hover or focus, ahead of the first click */
  function prewarm() {
    if (!config.disabled && !reducedMotion) rendererReady();
  }

  trigger.addEventListener("click", onTriggerClick);
  trigger.addEventListener("keydown", onKeyDown);
  trigger.addEventListener("pointerenter", prewarm);
  trigger.addEventListener("focus", prewarm);
  popup.addEventListener("pointermove", onPopupPointerMove);
  popup.addEventListener("click", onPopupClick);
  box.addEventListener("mousedown", onPopupMouseDown);
  container.addEventListener("focusout", onFocusOut);
  document.addEventListener("pointerdown", onDocumentPointerDown, true);
  document.addEventListener("visibilitychange", onVisibility);
  motionQuery.addEventListener("change", onMotionChange);
  schemeQuery.addEventListener("change", syncScheme);
  const themeObserver = new MutationObserver(syncScheme);
  themeObserver.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["class", "style", "data-theme", "data-mode"],
  });
  if (document.body) {
    themeObserver.observe(document.body, {
      attributes: true,
      attributeFilter: ["class", "style", "data-theme", "data-mode"],
    });
  }

  /* the trigger follows its container; a resize re-fits the open menu, and
     jumps a running transition to its end since its geometry is stale */
  let observedWidth = -1;
  const resizeObserver = new ResizeObserver(() => {
    if (destroyed) return;
    const width = trigger.offsetWidth;
    if (width === observedWidth) return;
    observedWidth = width;
    if (phase === "opening" || phase === "closing") finishAll();
    if (phase !== "open") return;
    measure();
    hideMenu(false);
    requestNativePaint();
  });
  resizeObserver.observe(trigger);

  syncStatic();
  renderItems();
  syncScheme();

  return {
    setOptions(next) {
      if (destroyed) return;
      if (next.onChange !== undefined) onChange = next.onChange ?? null;
      if (next.onOpenChange !== undefined) onOpenChange = next.onOpenChange ?? null;
      const picked = pickConfig(next);
      const changedKeys = (Object.keys(picked) as (keyof Config)[]).filter(
        (key) => config[key] !== picked[key],
      );
      const nextItems = Array.isArray(next.items) ? next.items : null;
      const nextKey = nextItems ? keyOf(nextItems) : itemsKey;
      const itemsChanged = nextKey !== itemsKey;
      const valueChanged =
        next.value !== undefined && next.value !== controlledValue;
      if (!changedKeys.length && !itemsChanged && !valueChanged) return;
      Object.assign(config, picked);

      if (itemsChanged && nextItems) {
        items = nextItems;
        itemsKey = nextKey;
        if (phase === "opening" || phase === "closing") finishAll();
        renderItems();
        if (phase === "open") {
          measure();
          hideMenu(false);
          requestNativePaint();
        }
      } else if (
        changedKeys.some((key) => key === "swatches" || key === "placeholder")
      ) {
        renderItems();
      } else if (changedKeys.includes("color")) {
        paintSwatches();
      }
      if (changedKeys.some((key) => key === "label" || key === "ariaLabel" || key === "disabled" || key === "name")) {
        syncStatic();
        if (config.disabled && phase !== "closed") closeMenu();
      }
      if (valueChanged) {
        controlledValue = next.value;
        const target = next.value ?? null;
        if (target !== selected) {
          const oldInk = particlesOn() && phase === "closed" ? inkOf(currentEl) : null;
          selected = target;
          syncSelection();
          if (oldInk) morphTo(oldInk);
          else if (phase === "open") requestNativePaint();
        }
      }
    },
    open: openMenu,
    close: () => closeMenu(),
    focus: () => trigger.focus(),
    destroy() {
      destroyed = true;
      cancelClosePending();
      if (raf) cancelAnimationFrame(raf);
      window.clearTimeout(typeTimer);
      trigger.removeEventListener("click", onTriggerClick);
      trigger.removeEventListener("keydown", onKeyDown);
      trigger.removeEventListener("pointerenter", prewarm);
      trigger.removeEventListener("focus", prewarm);
      popup.removeEventListener("pointermove", onPopupPointerMove);
      popup.removeEventListener("click", onPopupClick);
      box.removeEventListener("mousedown", onPopupMouseDown);
      container.removeEventListener("focusout", onFocusOut);
      document.removeEventListener("pointerdown", onDocumentPointerDown, true);
      document.removeEventListener("visibilitychange", onVisibility);
      motionQuery.removeEventListener("change", onMotionChange);
      schemeQuery.removeEventListener("change", syncScheme);
      themeObserver.disconnect();
      resizeObserver.disconnect();
      if (host instanceof HTMLCanvasElement) (host as PaintableCanvas).onpaint = null;
      rendererDestroy();
      container.remove();
    },
  };
}
