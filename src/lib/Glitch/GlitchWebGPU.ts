import { getCanvasPixelRatio, createCanvasResizeObserver } from "../canvas-viewport";
import { isHtmlInCanvasBlocked, prepareHtmlInCanvas, drawHtmlInCanvas } from "../html-in-canvas";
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
} from "vgpu";
import type { Texture } from "vgpu";
import { resolveOptions } from "../options";
import { createRectCache } from "../rect-cache";

export type GlitchPreset =
  | "signal"
  | "subtle"
  | "static"
  | "datamosh"
  | "stretch"
  | "mosaic"
  | "corrupt"
  | "sync"
  | "split"
  | "meltdown";
export type GlitchTrigger = "auto" | "hover" | "click" | "scroll" | "manual";
export type GlitchFit = "cover" | "contain" | "fill";
export type GlitchColor = [number, number, number];
export type GlitchMedia = HTMLImageElement | HTMLVideoElement | HTMLCanvasElement;

export interface GlitchOptions {
  /** Look to start from. Every option you pass overrides it. */
  preset?: GlitchPreset;
  /** Image or video URL to glitch. Works in every browser, with or without children. */
  src?: string;
  /** An image, video or canvas element to glitch instead of a URL. */
  media?: GlitchMedia | null;
  /** How the image or video fills the frame. */
  fit?: GlitchFit;
  /** What sets a glitch off. Pass an array to combine several. */
  trigger?: GlitchTrigger | GlitchTrigger[];
  /** Change this value to fire one burst, whatever the trigger. */
  burstKey?: string | number;
  /** Overall strength of the glitch (0 to 2). */
  intensity?: number;
  /** Seconds between glitch bursts. 0 keeps the glitch running constantly. */
  interval?: number;
  /** How long each burst lasts in seconds. */
  duration?: number;
  /** How many times a second the glitch pattern changes. Lower is calmer. */
  rate?: number;
  /** Limits the glitch to this many CSS pixels around the cursor. 0 covers everything. */
  radius?: number;
  /** How strongly text is protected (0 to 1). Destructive effects skip text, and text only glitches for a share of the time. Needs html-in-canvas. */
  legibility?: number;
  /** Number of slices the tear snaps to. Lower is chunkier. */
  slices?: number;
  /** How far the torn slices shift, in CSS pixels. */
  shift?: number;
  /** Direction the slices shift, in degrees. 0 tears sideways, 90 tears up and down. */
  angle?: number;
  /** Amount of displaced block artifacts during bursts (0 to 1). */
  blocks?: number;
  /** Height of a block, in CSS pixels. */
  blockSize?: number;
  /** Sideways wobble, in CSS pixels. */
  wave?: number;
  /** Per-line shake, in CSS pixels. */
  jitter?: number;
  /** How fast the picture rolls vertically during a burst (0 to 1). */
  roll?: number;
  /** Amount of pixel-stretch streaks (0 to 1). */
  smear?: number;
  /** Share of the frame that drops to a mosaic (0 to 1). */
  pixelate?: number;
  /** Size of a mosaic cell, in CSS pixels. */
  pixelSize?: number;
  /** Datamosh: blocks hold the last frame and drag it along (0 to 1). */
  mosh?: number;
  /** Chromatic split during bursts, in CSS pixels. */
  rgbShift?: number;
  /** Direction of the chromatic split, in degrees. */
  rgbAngle?: number;
  /** First split and artifact color, as RGB from 0 to 1. */
  colorA?: GlitchColor;
  /** Second split and artifact color, as RGB from 0 to 1. */
  colorB?: GlitchColor;
  /** Amount of color corruption: swapped channels, inverted and two-tone blocks (0 to 1). */
  corrupt?: number;
  /** Amount of solid dropout bars (0 to 1). */
  bars?: number;
  /** Analog noise and line flicker during bursts (0 to 1). */
  noise?: number;
  /** Scanline strength during bursts (0 to 1). */
  scanlines?: number;
  /** Brightness flicker during bursts (0 to 1). */
  flicker?: number;
}

export interface GlitchElements {
  output: HTMLCanvasElement;
  source?: HTMLCanvasElement | null;
  content?: HTMLElement | null;
}

export interface GlitchInstance {
  setOptions: (options: GlitchOptions) => void;
  burst: () => void;
  resize: () => void;
  destroy: () => void;
}

const DEFAULTS: Required<GlitchOptions> = {
  preset: "signal",
  src: "",
  media: null,
  fit: "cover",
  trigger: "auto",
  burstKey: 0,
  intensity: 1,
  interval: 3,
  duration: 0.4,
  rate: 24,
  radius: 0,
  legibility: 0.8,
  slices: 24,
  shift: 30,
  angle: 0,
  blocks: 0.5,
  blockSize: 64,
  wave: 0,
  jitter: 0,
  roll: 0,
  smear: 0,
  pixelate: 0,
  pixelSize: 10,
  mosh: 0,
  rgbShift: 4,
  rgbAngle: 0,
  colorA: [1, 0, 0],
  colorB: [0, 0, 1],
  corrupt: 0,
  bars: 0,
  noise: 0.35,
  scanlines: 0,
  flicker: 0,
};

export const GLITCH_PRESETS: Record<GlitchPreset, GlitchOptions> = {
  signal: {},
  subtle: { intensity: 0.5, interval: 5, rgbShift: 2, blocks: 0.15 },
  static: {
    interval: 0,
    intensity: 0.6,
    rate: 14,
    shift: 14,
    blocks: 0.2,
    jitter: 1,
    rgbShift: 1.5,
    noise: 0.55,
    scanlines: 0.4,
    flicker: 0.25,
  },
  datamosh: {
    interval: 2.5,
    duration: 1.4,
    rate: 16,
    shift: 10,
    blocks: 0.9,
    blockSize: 44,
    mosh: 1,
    corrupt: 0.12,
    rgbShift: 1.5,
    noise: 0.05,
  },
  stretch: {
    interval: 2.5,
    duration: 0.9,
    rate: 12,
    slices: 48,
    shift: 8,
    blocks: 0,
    smear: 1,
    rgbShift: 2,
    noise: 0.1,
  },
  mosaic: {
    interval: 2.5,
    duration: 0.8,
    rate: 10,
    shift: 12,
    blocks: 0.3,
    pixelate: 0.75,
    pixelSize: 9,
    rgbShift: 3,
    noise: 0.15,
  },
  corrupt: {
    interval: 2.5,
    duration: 0.7,
    rate: 14,
    shift: 22,
    blocks: 0.7,
    corrupt: 1,
    bars: 0.7,
    rgbShift: 5,
    colorA: [1, 0.1, 0.55],
    colorB: [0, 0.9, 1],
    noise: 0.2,
  },
  sync: {
    interval: 3,
    duration: 1.1,
    shift: 6,
    blocks: 0,
    wave: 14,
    jitter: 2,
    roll: 0.5,
    rgbShift: 3,
    noise: 0.45,
    scanlines: 0.5,
    flicker: 0.4,
  },
  split: {
    interval: 2.5,
    duration: 0.6,
    slices: 14,
    shift: 18,
    blocks: 0.15,
    rgbShift: 9,
    rgbAngle: 18,
    colorA: [1, 0.05, 0.4],
    colorB: [0, 1, 0.95],
    noise: 0.12,
  },
  meltdown: {
    intensity: 2,
    interval: 1.5,
    duration: 0.9,
    shift: 80,
    smear: 0.35,
    mosh: 0.4,
    corrupt: 0.35,
    bars: 0.4,
    flicker: 0.3,
  },
};

type PaintableCanvas = HTMLCanvasElement & {
  onpaint?: (() => void) | null;
  requestPaint?: () => void;
};

type ElementImageContext = CanvasRenderingContext2D & {
  drawElementImage?: (element: Element, x: number, y: number) => void;
};

const VIDEO_URL = /\.(?:mp4|webm|mov|m4v|ogv)(?:[?#]|$)/i;

const INK_SHADER = `
struct Params {
  texel: vec2f,
}

@group(0) @binding(0) var<uniform> params: Params;
@group(0) @binding(1) var uContent: texture_2d<f32>;
@group(0) @binding(2) var uSampler: sampler;

fn tone(p: vec2f) -> f32 {
  return dot(textureSampleLevel(uContent, uSampler, p, 0.0).rgb, vec3f(0.299, 0.587, 0.114));
}

@fragment fn fs_main(@location(0) uv: vec2f) -> @location(0) vec4f {
  let across = vec2f(params.texel.x, 0.0);
  let down = vec2f(0.0, params.texel.y);
  var sx = 0.0;
  var sy = 0.0;
  for (var y = 0; y < 6; y++) {
    for (var x = 0; x < 6; x++) {
      let p = uv + (vec2f(f32(x), f32(y)) - 2.5) * 1.3333 * params.texel;
      let gx = tone(p + across) - tone(p - across);
      let gy = tone(p + down) - tone(p - down);
      sx += gx * gx * gx * gx;
      sy += gy * gy * gy * gy;
    }
  }
  return vec4f(vec3f(pow(min(sx, sy) / 36.0, 0.25)), 1.0);
}`;

const POOL_SHADER = `
struct Params {
  reach: vec2f,
}

@group(0) @binding(0) var<uniform> params: Params;
@group(0) @binding(1) var uInk: texture_2d<f32>;
@group(0) @binding(2) var uSampler: sampler;

@fragment fn fs_main(@location(0) uv: vec2f) -> @location(0) vec4f {
  var ink = 0.0;
  for (var y = -1; y <= 1; y++) {
    for (var x = -1; x <= 1; x++) {
      let trace = textureSampleLevel(uInk, uSampler, uv + vec2f(f32(x), f32(y)) * params.reach, 0.0).r;
      ink += smoothstep(0.09, 0.17, trace)
        * (2.0 - abs(f32(x))) * (2.0 - abs(f32(y)));
    }
  }
  return vec4f(vec3f(smoothstep(0.0, 0.75, ink / 16.0)), 1.0);
}`;

const COPY_SHADER = `
@group(0) @binding(0) var uFrameTex: texture_2d<f32>;
@group(0) @binding(1) var uSampler: sampler;

@fragment fn fs_main(@location(0) uv: vec2f) -> @location(0) vec4f {
  return textureSampleLevel(uFrameTex, uSampler, uv, 0.0);
}`;

const SHADER = `
struct Params {
  frame: vec4f,
  tex: vec4f,
  focus: vec4f,
  colorA: vec4f,
  colorB: vec4f,
  mixA: vec4f,
  mixB: vec4f,
  mixC: vec4f,
  size: vec2f,
  axis: vec2f,
  split: vec2f,
  radius: f32,
  pixelRatio: f32,
  hasContent: f32,
  hasKeep: f32,
  seed: f32,
  hold: f32,
  time: f32,
  amp: f32,
  textAmp: f32,
  legibility: f32,
  veil: f32,
  slices: f32,
  shift: f32,
  blocks: f32,
  blockSize: f32,
  wave: f32,
  jitter: f32,
  roll: f32,
  smear: f32,
  pixelate: f32,
  pixelSize: f32,
  mosh: f32,
  moshStep: f32,
  corrupt: f32,
  bars: f32,
  noise: f32,
  scanlines: f32,
  flicker: f32,
}

@group(0) @binding(0) var<uniform> params: Params;
@group(0) @binding(1) var uContent: texture_2d<f32>;
@group(0) @binding(2) var uPrev: texture_2d<f32>;
@group(0) @binding(3) var uKeep: texture_2d<f32>;
@group(0) @binding(4) var uSampler: sampler;

fn hash12(p: vec2f) -> f32 {
  var p3 = fract(vec3f(p.x, p.y, p.x) * 0.1031);
  p3 += dot(p3, p3.yzx + vec3f(33.33));
  return fract((p3.x + p3.y) * p3.z);
}

fn frameUv(P: vec2f) -> vec2f {
  var p = P / params.frame.zw;
  if (params.roll != 0.0) {
    p.y = fract(p.y);
  }
  return clamp(p, vec2f(0.0005), vec2f(0.9995));
}

fn page(P: vec2f) -> vec4f {
  let t = frameUv(P) * params.tex.xy + params.tex.zw;
  let inside = step(vec2f(0.0), t) * step(t, vec2f(1.0));
  return textureSampleLevel(uContent, uSampler, t, 0.0) * inside.x * inside.y;
}

fn snap(P: vec2f, grid: f32) -> vec2f {
  if (grid > 0.0) {
    return (floor(P / grid) + 0.5) * grid;
  }
  return P;
}

fn keepAt(P: vec2f) -> f32 {
  return textureSampleLevel(uKeep, uSampler, frameUv(P) * params.tex.xy + params.tex.zw, 0.0).r;
}

fn veil(c: vec4f, tint: vec3f, amount: f32) -> vec4f {
  let o = clamp(amount, 0.0, 1.0);
  let next = o + c.a * (1.0 - o);
  return vec4f((tint * o + c.rgb * c.a * (1.0 - o)) / max(next, 0.0001), next);
}

@fragment fn fs_main(@location(0) uv: vec2f) -> @location(0) vec4f {
  let S = uv * params.size;
  let P = S - params.frame.xy;
  let framed = step(0.0, P.x) * step(0.0, P.y)
    * step(P.x, params.frame.z) * step(P.y, params.frame.w);
  let content = params.hasContent * framed > 0.5;
  let keeping = params.hasKeep > 0.5 && content;

  var e = params.amp;
  if (params.focus.z > 0.0 && e > 0.0) {
    let spot = floor(S / 28.0);
    let d = distance((spot + 0.5) * 28.0, params.focus.xy) / params.focus.z;
    let local = 1.0 - smoothstep(0.35, 1.0, d);
    e *= step(hash12(spot + vec2f(params.seed * 0.37)) * 0.998 + 0.001, local);
  }
  let e1 = min(e, 1.0);

  let T = params.axis;
  let N = vec2f(-params.axis.y, params.axis.x);
  let extent = abs(N.x) * params.frame.z + abs(N.y) * params.frame.w;
  let span = abs(T.x) * params.frame.z + abs(T.y) * params.frame.w;
  let across = dot(P, N) - min(0.0, N.x * params.frame.z) - min(0.0, N.y * params.frame.w);
  let tBase = min(0.0, T.x * params.frame.z) + min(0.0, T.y * params.frame.w);
  let thick = extent / params.slices;
  let band = floor(across / thick);

  var Pd = P;
  var torn = 0.0;
  var tornDir = 0.0;
  var jumped = 0.0;

  if (e > 0.001) {
    Pd += T * (sin(across * 0.035 + params.time * 9.0) + 0.5 * sin(across * 0.091 - params.time * 14.0))
      * params.wave * e * 0.67;

    let row = floor(across / 2.0);
    Pd += T * (hash12(vec2f(row, params.seed + 57.0)) - 0.5) * 2.0 * params.jitter * e;

    let pick = hash12(vec2f(band, params.seed));
    let tear = step(1.0 - 0.3 * e1, pick);
    tornDir = hash12(vec2f(band, params.seed + 13.0)) * 2.0 - 1.0;
    Pd += T * tear * tornDir * e * params.shift;
    torn = tear;

    let sub = floor(across / thick * 7.0);
    Pd += T * (hash12(vec2f(sub, params.seed + 29.0)) - 0.5) * e * params.noise * 2.0;

    let cell = floor(Pd / vec2f(params.blockSize * 1.75, params.blockSize));
    let br = hash12(cell + vec2f(params.seed * 0.0173));
    if (br > 1.0 - 0.14 * params.blocks * e1) {
      let jump = vec2f(
        hash12(cell + vec2f(params.seed + 3.1)) - 0.5,
        hash12(cell + vec2f(params.seed + 7.7)) - 0.5,
      );
      Pd += jump * vec2f(1.5, 0.25) * params.blockSize * e;
      jumped = 1.0;
    }

    Pd.y += params.roll * params.frame.w;
  }

  var k = 0.0;
  var still = 0.0;
  if (keeping) {
    k = max(keepAt(P), keepAt(Pd));
    still = step(0.5, k) * (1.0 - params.textAmp);
    if (still > 0.5) {
      Pd = P;
    }
  }

  var Px = Pd;
  var grid = 0.0;
  if (e > 0.001) {
    if (params.smear > 0.0) {
      let wide = floor(across / (thick * 1.5));
      var lane = floor(across / (thick * 0.375));
      if (hash12(vec2f(wide, params.hold + 3.0)) > 0.5) {
        lane = wide * 7.0 + 0.5;
      }
      let chance = hash12(vec2f(lane, params.hold + 71.0));
      if (chance > 1.0 - 0.45 * params.smear * e1) {
        let anchor = tBase + hash12(vec2f(lane, params.hold + 83.0)) * span;
        let reach = (0.15 + 0.85 * hash12(vec2f(lane, params.hold + 97.0))) * span * 0.7 * e1;
        let way = select(-1.0, 1.0, hash12(vec2f(lane, params.hold + 101.0)) > 0.5);
        let rel = (dot(Pd, T) - anchor) * way;
        if (rel > 0.0 && rel < reach) {
          Px -= T * rel * way;
        }
      }
    }
    if (params.pixelate > 0.0) {
      let region = floor(P / (params.blockSize * vec2f(3.5, 2.0)));
      if (hash12(region + vec2f(params.hold * 0.731 + 5.0)) < params.pixelate * e1) {
        grid = params.pixelSize * exp2(floor(hash12(region + vec2f(params.hold + 19.0)) * 3.0));
      }
    }
  }

  var calm = 1.0;
  if (keeping) {
    k = max(k, keepAt(snap(Px, grid)));
    calm = 1.0 - clamp(k * params.legibility * 2.0, 0.0, 1.0);
    if (calm < 0.5) {
      Px = Pd;
      grid = 0.0;
    }
  }

  var col = vec4f(0.0);
  var cap = 1.0;
  if (content) {
    var split = params.split * e * (1.0 - still);
    if (keeping && params.textAmp < 0.5 && max(keepAt(Px + split), keepAt(Px - split)) > 0.5) {
      split = vec2f(0.0);
    }
    let c = page(snap(Px, grid));
    col = vec4f(
      c.rgb * params.mixC.rgb
        + page(snap(Px + split, grid)).rgb * params.mixA.rgb
        + page(snap(Px - split, grid)).rgb * params.mixB.rgb,
      c.a,
    );
  } else {
    cap = params.veil;
  }

  let A = params.colorA.rgb;
  let B = params.colorB.rgb;

  if (e > 0.001) {
    if (!content) {
      let edge = 1.0 - step(1.5, fract(across / thick) * thick);
      col = veil(col, select(B, A, tornDir > 0.0), torn * abs(tornDir) * 0.16 * cap);
      col = veil(col, vec3f(1.0), torn * edge * 0.5 * e1 * cap);
      col = veil(col, B, jumped * 0.2 * cap);
    }

    if (params.corrupt > 0.0) {
      let form = hash12(vec2f(params.hold, 3.0));
      var shape = vec2f(0.875, 0.5);
      if (form < 0.34) {
        shape = vec2f(1.75, 1.0);
      } else if (form < 0.67) {
        shape = vec2f(3.5, 0.5);
      }
      let cc = floor(P / (shape * params.blockSize));
      if (hash12(cc + vec2f(params.hold * 1.37 + 11.0)) < 0.3 * params.corrupt * e1) {
        let op = floor(hash12(cc + vec2f(params.hold + 23.0)) * 5.0);
        if (content) {
          var x = col.rgb;
          if (op < 1.0) {
            x = x.gbr;
          } else if (op < 2.0) {
            x = vec3f(1.0) - x;
          } else if (op < 3.0) {
            x = mix(A, B, step(0.5, dot(x, vec3f(0.299, 0.587, 0.114))));
          } else if (op < 4.0) {
            x = abs(x - B);
          } else {
            x = floor(x * 3.0 + 0.5) / 3.0;
          }
          col = vec4f(mix(col.rgb, x, calm), col.a);
        } else {
          col = veil(col, select(B, A, op < 2.5), 0.45 * cap);
        }
      }
    }

    if (params.bars > 0.0) {
      for (var i = 0; i < 2; i++) {
        let tall = select(17.0, 5.0, i == 0);
        let lane = floor(across / tall) + f32(i) * 311.0;
        if (hash12(vec2f(lane, params.seed + 61.0)) < 0.07 * params.bars * e1) {
          let start = tBase + hash12(vec2f(lane, params.seed + 67.0)) * span;
          let len = 40.0 + hash12(vec2f(lane, params.seed + 73.0)) * span * 0.6;
          let at = dot(P, T);
          if (at > start && at < start + len) {
            let kind = hash12(vec2f(lane, params.seed + 79.0));
            var tint = vec3f(hash12(floor(S / 2.0) + vec2f(params.seed * 3.1)));
            if (kind < 0.3) {
              tint = A;
            } else if (kind < 0.6) {
              tint = B;
            } else if (kind < 0.72) {
              tint = vec3f(1.0);
            } else if (kind < 0.84) {
              tint = vec3f(0.0);
            }
            col = veil(col, tint, calm * cap);
          }
        }
      }
    }

    if (params.noise > 0.001) {
      let grain = hash12(S * params.pixelRatio + vec2f(params.seed * 5.3)) - 0.5;
      let line = floor(S.y * params.pixelRatio);
      let flick = hash12(vec2f(line, params.seed + 41.0));
      let lines = step(0.985 - 0.01 * params.noise * e, flick);
      let add = (grain * 0.22 + lines * 0.35) * params.noise * e1;
      if (content) {
        col = vec4f(col.rgb + add * col.a, col.a);
      } else {
        col = veil(col, vec3f(step(0.0, add)), abs(add) * 1.6 * cap);
      }
    }

    if (params.scanlines > 0.0) {
      let stripe = floor(S.y / 2.0);
      let dark = (stripe - 2.0 * floor(stripe / 2.0)) * 0.35 * params.scanlines * e1;
      if (content) {
        col = vec4f(col.rgb * (1.0 - dark), col.a);
      } else {
        col = veil(col, vec3f(0.0), dark * cap);
      }
    }

    if (params.flicker > 0.0) {
      let f = (hash12(vec2f(params.seed, 91.0)) - 0.65) * 0.6 * params.flicker * e1;
      if (content) {
        col = vec4f(col.rgb * (1.0 + f), col.a);
      } else {
        col = veil(col, vec3f(step(0.0, f)), abs(f) * 0.6 * cap);
      }
    }

    if (params.roll != 0.0 && content) {
      let turn = fract(Px.y / params.frame.w);
      let seam = min(turn, 1.0 - turn) * params.frame.w;
      col = vec4f(
        col.rgb * (1.0 - (1.0 - smoothstep(0.0, 12.0, seam)) * 0.85 * (1.0 - still)),
        col.a,
      );
    }
  }

  var cur = vec4f(clamp(col.rgb, vec3f(0.0), vec3f(1.0)) * col.a, col.a);
  if (content) {
    let mid = params.frame.zw * 0.5;
    let q = abs(P - mid) - mid + vec2f(params.radius);
    let sd = length(max(q, vec2f(0.0))) + min(max(q.x, q.y), 0.0) - params.radius;
    cur *= clamp(0.5 - sd * params.pixelRatio, 0.0, 1.0);
  }

  if (params.mosh > 0.0 && e > 0.001 && content) {
    let mc = floor(P / vec2f(params.blockSize * 1.75, params.blockSize));
    if (hash12(mc + vec2f(params.hold * 0.513 + 31.0)) < 0.75 * params.mosh * e1) {
      var drift = vec2f(
        hash12(mc + vec2f(params.hold + 41.0)),
        hash12(mc + vec2f(params.hold + 43.0)),
      ) - 0.5;
      drift = normalize(drift + vec2f(0.0001)) * (1.0 + 5.0 * hash12(mc + vec2f(47.0))) * params.moshStep;
      let source = clamp((S + drift) / params.size, vec2f(0.001), vec2f(0.999));
      cur = mix(cur, textureSampleLevel(uPrev, uSampler, source, 0.0), calm);
    }
  }

  return cur;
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

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max);
}

function sameValue(a: unknown, b: unknown) {
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((item, index) => item === b[index]);
  }
  return a === b;
}

export function resolveGlitchOptions(options: GlitchOptions): Required<GlitchOptions> {
  const preset = options.preset ?? DEFAULTS.preset;
  const base: Required<GlitchOptions> = {
    ...DEFAULTS,
    ...(GLITCH_PRESETS[preset] ?? {}),
    preset,
  };
  return { ...base, ...resolveOptions(base, options) };
}

function mediaSize(media: GlitchMedia): [number, number] {
  if (media instanceof HTMLVideoElement) return [media.videoWidth, media.videoHeight];
  if (media instanceof HTMLImageElement) return [media.naturalWidth, media.naturalHeight];
  return [media.width, media.height];
}

function mediaReady(media: GlitchMedia) {
  if (media instanceof HTMLVideoElement) return media.readyState >= 2 && media.videoWidth > 0;
  if (media instanceof HTMLImageElement) return media.complete && media.naturalWidth > 0;
  return media.width > 0 && media.height > 0;
}

function fitTransform(
  fit: string,
  frameW: number,
  frameH: number,
  mediaW: number,
  mediaH: number,
  posX = 0.5,
  posY = 0.5,
): [number, number, number, number] {
  const frame = frameW / Math.max(frameH, 1);
  const media = mediaW / Math.max(mediaH, 1);
  let sx = 1;
  let sy = 1;
  if (fit === "cover") {
    if (media > frame) sx = frame / media;
    else sy = media / frame;
  } else if (fit !== "fill") {
    if (media > frame) sy = media / frame;
    else sx = frame / media;
  }
  return [sx, sy, (1 - sx) * posX, (1 - sy) * posY];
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
  (value as unknown as { destroy(): void } | null)?.destroy();
}

export function createGlitch(
  elements: GlitchElements,
  options: GlitchOptions = {},
): GlitchInstance | null {
  if (!supportsWebGPU()) return null;
  let raw: GlitchOptions = { ...options };
  const config = resolveGlitchOptions(raw);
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

  let contentDirty = false;
  let destroyed = false;
  let wake = () => {};

  if (htmlInCanvas) {
    paintable!.onpaint = () => {
      try {
        sourceCtx!.reset();
        drawHtmlInCanvas(source!, sourceCtx!, content!);
        contentDirty = true;
        wake();
      } catch {}
    };
  }

  let gpu: Gpu | null = null;
  let screen: Surface | null = null;
  let screenFx: Effect | null = null;
  let targetFx: Effect | null = null;
  let inkFx: Effect | null = null;
  let poolFx: Effect | null = null;
  let copyFx: Effect | null = null;
  let contentTexture: Texture | null = null;
  let inkTarget: Target | null = null;
  let keepTarget: Target | null = null;
  let feedback: [Target, Target] | null = null;
  let fallback2d: CanvasRenderingContext2D | null = null;
  let hasKeep = false;
  let feedbackIndex = 0;
  let primed = false;

  const styleWidth = output.style.width;
  const styleHeight = output.style.height;

  let dpr = 1;
  let contentScaleX = 1;
  let contentScaleY = 1;

  function syncCanvasSize() {
    if (htmlInCanvas) {
      const cw = content!.clientWidth;
      const ch = content!.clientHeight;
      if (cw > 0 && ch > 0) {
        const wpx = `${cw}px`;
        const hpx = `${ch}px`;
        if (output.style.width !== wpx) output.style.width = wpx;
        if (output.style.height !== hpx) output.style.height = hpx;
      }
      contentScaleX = Math.min(1, cw / Math.max(source!.clientWidth, 1));
      contentScaleY = Math.min(1, ch / Math.max(source!.clientHeight, 1));
    }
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
    if (htmlInCanvas) {
      const sourceWidth = Math.max(1, Math.round(source!.clientWidth * dpr));
      const sourceHeight = Math.max(1, Math.round(source!.clientHeight * dpr));
      if (source!.width !== sourceWidth || source!.height !== sourceHeight) {
        source!.width = sourceWidth;
        source!.height = sourceHeight;
      }
      paintable!.requestPaint!();
    }
    stale = true;
  }

  function ensureTexture(width: number, height: number): Texture {
    const w = Math.max(1, Math.round(width));
    const h = Math.max(1, Math.round(height));
    if (
      !contentTexture ||
      contentTexture.size[0] !== w ||
      contentTexture.size[1] !== h
    ) {
      contentTexture?.destroy();
      contentTexture = gpu!.device.createTexture({
        size: [w, h],
        format: "rgba8unorm",
        usage: ["texture_binding", "copy_dst", "render_attachment"],
        label: "glitch.content",
      });
    }
    return contentTexture;
  }

  function sizedTarget(current: Target | null, size: [number, number], label: string) {
    if (!current) {
      return target(gpu!, {
        size,
        format: "rgba8unorm",
        clearColor: [0, 0, 0, 0],
        label,
      });
    }
    if (current.size[0] !== size[0] || current.size[1] !== size[1]) {
      current.resize(size);
    }
    return current;
  }

  function uploadContent() {
    if (!htmlInCanvas || !contentDirty || !gpu) return;
    contentDirty = false;
    const texture = ensureTexture(source!.width, source!.height);
    gpu.gpu.queue.copyExternalImageToTexture(
      { source: source! },
      { texture: texture.gpu },
      [source!.width, source!.height],
    );

    if (clamp(config.legibility, 0, 1) <= 0 || !inkFx || !poolFx) {
      hasKeep = false;
      return;
    }
    const cssW = Math.max(source!.clientWidth, 1);
    const cssH = Math.max(source!.clientHeight, 1);
    const size: [number, number] = [
      Math.max(1, Math.ceil(cssW / 8)),
      Math.max(1, Math.ceil(cssH / 8)),
    ];
    inkTarget = sizedTarget(inkTarget, size, "glitch.ink");
    keepTarget = sizedTarget(keepTarget, size, "glitch.keep");
    inkFx.set({ uContent: texture, params: { texel: [1 / cssW, 1 / cssH] } });
    inkFx.draw(inkTarget);
    poolFx.set({ uInk: inkTarget, params: { reach: [10 / cssW, 10 / cssH] } });
    poolFx.draw(keepTarget);
    hasKeep = true;
  }

  let owned: HTMLImageElement | HTMLVideoElement | null = null;
  let ownedSrc = "";
  let media: GlitchMedia | null = null;
  let found: HTMLImageElement | HTMLVideoElement | null = null;
  let foundRadius = 0;
  let foundFit = "fill";
  let foundAt = -1;
  let uploaded: GlitchMedia | null = null;
  let mediaDirty = false;
  let lastVideoTime = -1;
  let mediaW = 1;
  let mediaH = 1;
  const blocked = new WeakSet<Element>();

  function releaseOwned() {
    if (owned instanceof HTMLVideoElement) {
      owned.pause();
      owned.removeAttribute("src");
      owned.load();
    } else if (owned) {
      owned.onload = null;
      owned.onerror = null;
    }
    owned = null;
    ownedSrc = "";
  }

  function syncMedia() {
    if (htmlInCanvas) return;
    if (config.media) {
      releaseOwned();
      media = config.media;
    } else if (config.src) {
      if (config.src !== ownedSrc) {
        releaseOwned();
        const url = config.src;
        ownedSrc = url;
        const settle = () => {
          if (destroyed || ownedSrc !== url) return;
          mediaDirty = true;
          wake();
        };
        if (VIDEO_URL.test(url)) {
          const video = document.createElement("video");
          video.crossOrigin = "anonymous";
          video.muted = true;
          video.loop = true;
          video.playsInline = true;
          video.preload = "auto";
          video.addEventListener("loadeddata", settle);
          video.addEventListener("error", () => {
            if (!destroyed) console.warn("Glitch could not load its video:", url);
          });
          video.src = url;
          video.play().catch(() => {});
          owned = video;
        } else {
          const img = new Image();
          img.crossOrigin = "anonymous";
          img.decoding = "async";
          img.onload = settle;
          img.onerror = () => {
            if (!destroyed) console.warn("Glitch could not load its image:", url);
          };
          img.src = url;
          owned = img;
        }
      }
      media = owned;
    } else {
      releaseOwned();
      media = null;
    }
    uploaded = null;
    mediaDirty = true;
  }

  function findMedia() {
    found = null;
    if (!content) return;
    const bounds = rectCache.current;
    let best = 0;
    for (const el of content.querySelectorAll<HTMLImageElement | HTMLVideoElement>(
      "img, video",
    )) {
      if (blocked.has(el) || !mediaReady(el)) continue;
      const rect = el.getBoundingClientRect();
      if (rect.width < 48 || rect.height < 48) continue;
      const w = Math.min(rect.right, bounds.right) - Math.max(rect.left, bounds.left);
      const h = Math.min(rect.bottom, bounds.bottom) - Math.max(rect.top, bounds.top);
      if (w <= 0 || h <= 0 || w * h <= best) continue;
      best = w * h;
      found = el;
    }
    if (found) {
      const style = getComputedStyle(found);
      foundRadius = parseFloat(style.borderTopLeftRadius) || 0;
      foundFit = style.objectFit || "fill";
    }
  }

  let scaled: HTMLCanvasElement | null = null;
  let uploadedW = 0;

  function fitted(target: HTMLImageElement, needW: number, needH: number) {
    const scale = Math.min(
      1,
      Math.max(needW / target.naturalWidth, needH / target.naturalHeight) / 0.67,
    );
    scaled ??= document.createElement("canvas");
    scaled.width = Math.max(1, Math.round(target.naturalWidth * scale));
    scaled.height = Math.max(1, Math.round(target.naturalHeight * scale));
    const ctx = scaled.getContext("2d");
    if (!ctx) return null;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(target, 0, 0, scaled.width, scaled.height);
    return scaled;
  }

  function uploadMedia(target: GlitchMedia, needW: number, needH: number): boolean {
    if (!gpu || !mediaReady(target)) return false;
    const video = target instanceof HTMLVideoElement ? target : null;
    const image = target instanceof HTMLImageElement ? target : null;
    const fresh =
      uploaded !== target ||
      (image ? needW > uploadedW * 1.25 || needW < uploadedW * 0.5 : false) ||
      (video ? video.currentTime !== lastVideoTime : target instanceof HTMLCanvasElement);
    if (!fresh) return true;
    try {
      const from = image ? fitted(image, needW, needH) : target;
      if (!from) return false;
      const [w, h] = from instanceof HTMLVideoElement ? mediaSize(from) : [from.width, from.height];
      const texture = ensureTexture(w, h);
      gpu.gpu.queue.copyExternalImageToTexture(
        { source: from },
        { texture: texture.gpu },
        [w, h],
      );
    } catch (error) {
      blocked.add(target);
      if (target === media) {
        console.warn("Glitch could not read its media (is it missing CORS headers?):", error);
        media = null;
      }
      return false;
    }
    uploaded = target;
    uploadedW = needW;
    if (video) lastVideoTime = video.currentTime;
    [mediaW, mediaH] = mediaSize(target);
    return true;
  }

  let auto = true;
  let onHover = false;
  let onClick = false;
  let onScroll = false;

  function syncTriggers() {
    const list = Array.isArray(config.trigger) ? config.trigger : [config.trigger];
    auto = list.includes("auto");
    onHover = list.includes("hover");
    onClick = list.includes("click");
    onScroll = list.includes("scroll");
    if (auto && burstAt === Infinity) burstAt = time + 0.6;
  }

  let time = 0;
  let burstAt = Infinity;
  let burstSeed = 1;
  let envelope = 0;
  let energy = 0;
  let rollAt = 0;
  let tokens = Infinity;
  let textOpen = true;
  let stale = true;

  function hash(n: number) {
    const s = Math.sin(n * 127.1) * 43758.5453;
    return s - Math.floor(s);
  }

  function advanceTimeline(delta: number) {
    time += delta;
    const rate = clamp(config.rate, 1, 60);
    const stutter = 0.7 + 0.3 * hash(burstSeed + Math.floor(time * rate));
    const duration = Math.max(config.duration, 0.05);
    let level = 0;

    if (auto && config.interval <= 0) {
      level = 1;
    } else {
      const sinceBurst = time - burstAt;
      if (sinceBurst >= 0 && sinceBurst < duration) {
        level = (1 - Math.pow(sinceBurst / duration, 2)) * stutter;
      } else if (sinceBurst >= duration) {
        burstSeed = Math.floor(Math.random() * 1000);
        burstAt = auto
          ? time + Math.max(config.interval, 0.3) * (0.75 + 0.5 * Math.random())
          : Infinity;
      }
    }

    energy *= Math.pow(0.5, delta / (duration * 0.6));
    if (energy < 0.02) energy = 0;
    envelope = Math.max(level, Math.min(energy, 1) * stutter);

    if (envelope > 0 && config.roll > 0) {
      rollAt += delta * config.roll * (0.5 + 2 * hash(burstSeed + 5)) * (hash(burstSeed + 9) > 0.5 ? 1 : -1);
    } else {
      rollAt = 0;
    }

    const guard = clamp(config.legibility, 0, 1);
    if (guard <= 0) {
      textOpen = true;
    } else if (guard >= 1) {
      textOpen = false;
    } else {
      const share = 1 - guard;
      const most = share * 3.4;
      if (tokens > most) tokens = most;
      if (envelope > 0 && textOpen) {
        tokens -= delta;
        if (tokens <= 0) {
          tokens = 0;
          textOpen = false;
        }
      } else {
        tokens = Math.min(most, tokens + (delta * share) / (1 - share));
        if (tokens >= most * 0.7) textOpen = true;
      }
    }
  }

  const rectCache = createRectCache(output);
  let pointerX = 0;
  let pointerY = 0;
  let hasPointer = false;
  let lastX = 0;
  let lastY = 0;
  let tracking = false;

  function mixWeights() {
    const a = config.colorA;
    const b = config.colorB;
    const wa: number[] = [];
    const wb: number[] = [];
    const wc: number[] = [];
    for (let i = 0; i < 3; i++) {
      const x = clamp(a[i] ?? 0, 0, 1);
      const y = clamp(b[i] ?? 0, 0, 1);
      const rest = Math.max(0, 1 - x - y);
      const total = x + y + rest;
      wa.push(x / total);
      wb.push(y / total);
      wc.push(rest / total);
    }
    return { wa, wb, wc };
  }

  function render(delta: number) {
    if (!gpu || !screen || !screenFx || !targetFx || !copyFx) return;
    mediaDirty = false;
    uploadContent();
    const [width, height] = screen.size;
    const cssW = Math.max(output.clientWidth, 1);
    const cssH = Math.max(output.clientHeight, 1);
    const amp = envelope * Math.max(config.intensity, 0);

    let hasContent = htmlInCanvas;
    let frameX = 0;
    let frameY = 0;
    let frameW = cssW;
    let frameH = cssH;
    let radius = 0;
    let tex: [number, number, number, number] = [contentScaleX, contentScaleY, 0, 0];

    if (!htmlInCanvas) {
      if (media) {
        hasContent = uploadMedia(media, width, height);
        if (hasContent) tex = fitTransform(config.fit, cssW, cssH, mediaW, mediaH);
      }
      if (!media && amp > 0) {
        if (!found || !found.isConnected || time - foundAt > 0.5) {
          findMedia();
          foundAt = time;
        }
        const ratio = width / cssW;
        while (found) {
          const size = found.getBoundingClientRect();
          if (uploadMedia(found, size.width * ratio, size.height * ratio)) break;
          findMedia();
        }
        if (found) {
          const bounds = output.getBoundingClientRect();
          const rect = found.getBoundingClientRect();
          hasContent = true;
          frameX = rect.left - bounds.left;
          frameY = rect.top - bounds.top;
          frameW = Math.max(rect.width, 1);
          frameH = Math.max(rect.height, 1);
          radius = Math.min(foundRadius, frameW / 2, frameH / 2);
          tex = fitTransform(
            foundFit === "cover" || foundFit === "fill" ? foundFit : "contain",
            frameW,
            frameH,
            mediaW,
            mediaH,
          );
        }
      }
    }

    const moshing = config.mosh > 0 && amp > 0 && hasContent;
    if (moshing) {
      const size: [number, number] = [width, height];
      if (!feedback) {
        feedback = [
          sizedTarget(null, size, "glitch.feedback-a"),
          sizedTarget(null, size, "glitch.feedback-b"),
        ];
        primed = false;
      } else if (feedback[0].size[0] !== width || feedback[0].size[1] !== height) {
        feedback[0].resize(size);
        feedback[1].resize(size);
        primed = false;
      }
    } else {
      primed = false;
    }

    const rate = clamp(config.rate, 1, 60);
    const angle = (config.angle * Math.PI) / 180;
    const splitAngle = (config.rgbAngle * Math.PI) / 180;
    const split = Math.max(config.rgbShift, 0);
    const guard = clamp(config.legibility, 0, 1);
    const { wa, wb, wc } = mixWeights();
    const texture = contentTexture ?? ensureTexture(1, 1);
    const fx = moshing ? targetFx : screenFx;

    fx.set({
      uContent: texture,
      uPrev: moshing ? feedback![feedbackIndex] : texture,
      uKeep: htmlInCanvas && hasKeep && keepTarget ? keepTarget : texture,
      params: {
        frame: [frameX, frameY, frameW, frameH],
        tex,
        focus: [pointerX, pointerY, hasPointer ? Math.max(config.radius, 0) : 0, 0],
        colorA: [config.colorA[0], config.colorA[1], config.colorA[2], 0],
        colorB: [config.colorB[0], config.colorB[1], config.colorB[2], 0],
        mixA: [wa[0], wa[1], wa[2], 0],
        mixB: [wb[0], wb[1], wb[2], 0],
        mixC: [wc[0], wc[1], wc[2], 0],
        size: [cssW, cssH],
        axis: [Math.cos(angle), Math.sin(angle)],
        split: [Math.cos(splitAngle) * split, Math.sin(splitAngle) * split],
        radius,
        pixelRatio: width / cssW,
        hasContent: hasContent ? 1 : 0,
        hasKeep: htmlInCanvas && hasKeep && guard > 0 ? 1 : 0,
        seed: Math.floor(time * rate) + burstSeed,
        hold: Math.floor((time * rate) / 4) + burstSeed,
        time: time % 1000,
        amp,
        textAmp: textOpen ? 1 : 0,
        legibility: guard,
        veil: 1 - 0.7 * guard,
        slices: Math.max(config.slices, 3),
        shift: Math.max(config.shift, 0),
        blocks: clamp(config.blocks, 0, 1),
        blockSize: Math.max(config.blockSize, 8),
        wave: Math.max(config.wave, 0),
        jitter: Math.max(config.jitter, 0),
        roll: hasContent ? rollAt : 0,
        smear: clamp(config.smear, 0, 1),
        pixelate: clamp(config.pixelate, 0, 1),
        pixelSize: Math.max(config.pixelSize, 2),
        mosh: moshing && primed ? clamp(config.mosh, 0, 1) : 0,
        moshStep: Math.min(delta * 60, 2),
        corrupt: clamp(config.corrupt, 0, 1),
        bars: clamp(config.bars, 0, 1),
        noise: clamp(config.noise, 0, 1),
        scanlines: clamp(config.scanlines, 0, 1),
        flicker: clamp(config.flicker, 0, 1),
      },
    });

    if (moshing) {
      const next = feedback![1 - feedbackIndex];
      targetFx.draw(next);
      copyFx.set({ uFrameTex: next });
      gpuFrame(gpu, (f) => f.pass(screen!, copyFx!));
      feedbackIndex = 1 - feedbackIndex;
      primed = true;
    } else {
      gpuFrame(gpu, (f) => f.pass(screen!, screenFx!));
    }
  }

  function renderFallback() {
    if (!fallback2d) return;
    if (htmlInCanvas) {
      if (!contentDirty) return;
      contentDirty = false;
      fallback2d.clearRect(0, 0, output.width, output.height);
      fallback2d.drawImage(source!, 0, 0, output.width, output.height);
    } else if (media && mediaReady(media)) {
      const [w, h] = mediaSize(media);
      const [sx, sy, ox, oy] = fitTransform(config.fit, output.width, output.height, w, h);
      fallback2d.clearRect(0, 0, output.width, output.height);
      fallback2d.drawImage(
        media,
        0,
        0,
        w,
        h,
        (-ox / sx) * output.width,
        (-oy / sy) * output.height,
        output.width / sx,
        output.height / sy,
      );
    }
  }

  let raf = 0;
  let lastTime = performance.now();
  let running = false;
  let visible = true;

  const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
  let reducedMotion = motionQuery.matches;

  function playing() {
    return (
      media instanceof HTMLVideoElement && !media.paused && !media.ended
    );
  }

  function frame(now: number) {
    if (destroyed) return;
    if (!visible) {
      running = false;
      return;
    }
    if (fallback2d) {
      renderFallback();
      if (!playing()) {
        running = false;
        return;
      }
      raf = requestAnimationFrame(frame);
      return;
    }
    if (!gpu) {
      running = false;
      return;
    }
    const delta = Math.min(Math.max((now - lastTime) / 1000, 0), 1 / 30);
    lastTime = now;
    const wasActive = envelope > 0;
    if (!reducedMotion) {
      advanceTimeline(delta);
    } else {
      envelope = 0;
      energy = 0;
    }
    const fresh =
      playing() &&
      (media as HTMLVideoElement).currentTime !== lastVideoTime;
    if (envelope > 0 || wasActive || contentDirty || mediaDirty || fresh || stale) {
      stale = false;
      render(delta);
    }
    if (reducedMotion && !contentDirty && !mediaDirty && !playing()) {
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
  syncCanvasSize();
  syncTriggers();
  syncMedia();

  acquireGpu()
    .then((device) => {
      if (destroyed) return;
      gpu = device;
      screen = surface(gpu, output, {
        autoResize: false,
        alphaMode: "premultiplied",
        label: "glitch",
      });
      const linear = sampler(gpu, {
        minFilter: "linear",
        magFilter: "linear",
        addressModeU: "clamp-to-edge",
        addressModeV: "clamp-to-edge",
      });
      const blank = ensureTexture(1, 1);
      const bindings = { uSampler: linear, uContent: blank, uPrev: blank, uKeep: blank };
      screenFx = gpuEffect(gpu, SHADER, { label: "glitch", set: bindings });
      targetFx = gpuEffect(gpu, SHADER, { label: "glitch.feedback", set: bindings });
      inkFx = gpuEffect(gpu, INK_SHADER, {
        label: "glitch.ink",
        set: { uSampler: linear, uContent: blank },
      });
      poolFx = gpuEffect(gpu, POOL_SHADER, {
        label: "glitch.pool",
        set: { uSampler: linear, uInk: blank },
      });
      copyFx = gpuEffect(gpu, COPY_SHADER, {
        label: "glitch.copy",
        set: { uSampler: linear, uFrameTex: blank },
      });
      syncCanvasSize();
      start();
    })
    .catch((error) => {
      if (destroyed) return;
      console.warn("Glitch: WebGPU unavailable, showing content without the effect.", error);
      fallback2d = output.getContext("2d");
      contentDirty = true;
      start();
    });

  function onMotionChange() {
    reducedMotion = motionQuery.matches;
    stale = true;
    start();
  }
  motionQuery.addEventListener("change", onMotionChange);

  const observer = createCanvasResizeObserver(() => {
    syncCanvasSize();
    start();
  });
  observer.observe(output);
  if (content) observer.observe(content);

  let intersecting = true;
  function syncVisibility() {
    visible = intersecting && document.visibilityState !== "hidden";
    if (owned instanceof HTMLVideoElement) {
      if (visible) owned.play().catch(() => {});
      else owned.pause();
    }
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

  function locate(event: PointerEvent) {
    const rect = rectCache.current;
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;
    if (x < 0 || y < 0 || x > rect.width || y > rect.height) {
      tracking = false;
      return false;
    }
    pointerX = x;
    pointerY = y;
    hasPointer = true;
    return true;
  }

  function fire() {
    burstAt = time;
    burstSeed = Math.floor(Math.random() * 1000);
    start();
  }

  function onPointerMove(event: PointerEvent) {
    if (!locate(event)) return;
    if (tracking && onHover && !reducedMotion) {
      energy = Math.min(
        energy + Math.hypot(event.clientX - lastX, event.clientY - lastY) / 220,
        1.5,
      );
      start();
    }
    lastX = event.clientX;
    lastY = event.clientY;
    tracking = true;
  }

  function onPointerDown(event: PointerEvent) {
    if (locate(event) && onClick && !reducedMotion) fire();
  }

  const scrolled = new WeakMap<object, number>();
  function onScrollMove(event: Event) {
    if (!onScroll || reducedMotion) return;
    const target = event.target;
    const top =
      target instanceof Element
        ? target.scrollTop
        : window.scrollY;
    const key = target instanceof Element ? target : document;
    const before = scrolled.get(key);
    scrolled.set(key, top);
    if (before === undefined) return;
    if (target instanceof Element && !target.contains(output) && !output.parentElement?.contains(target)) {
      return;
    }
    energy = Math.min(energy + Math.min(Math.abs(top - before) / 400, 0.6), 1.5);
    start();
  }

  window.addEventListener("pointermove", onPointerMove, { passive: true });
  window.addEventListener("pointerdown", onPointerDown, { passive: true });
  window.addEventListener("scroll", onScrollMove, { capture: true, passive: true });

  return {
    setOptions(next) {
      raw = { ...raw, ...next };
      const resolved = resolveGlitchOptions(raw);
      const changed = (Object.keys(resolved) as (keyof GlitchOptions)[]).filter(
        (key) => !sameValue(config[key], resolved[key]),
      );
      if (!changed.length) return;
      Object.assign(config, resolved);
      if (changed.includes("src") || changed.includes("media")) syncMedia();
      if (changed.includes("trigger") || changed.includes("preset")) syncTriggers();
      if (changed.includes("legibility") && htmlInCanvas) contentDirty = true;
      if (changed.includes("burstKey") && !reducedMotion) fire();
      stale = true;
      start();
    },
    burst() {
      if (!reducedMotion) fire();
    },
    resize() {
      syncCanvasSize();
      start();
    },
    destroy() {
      destroyed = true;
      cancelAnimationFrame(raf);
      observer.disconnect();
      intersection.disconnect();
      rectCache.destroy();
      document.removeEventListener("visibilitychange", syncVisibility);
      motionQuery.removeEventListener("change", onMotionChange);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("scroll", onScrollMove, true);
      releaseOwned();
      output.style.width = styleWidth;
      output.style.height = styleHeight;
      contentTexture?.destroy();
      destroyTarget(inkTarget);
      destroyTarget(keepTarget);
      if (feedback) {
        destroyTarget(feedback[0]);
        destroyTarget(feedback[1]);
      }
      screen?.dispose();
      if (htmlInCanvas) paintable!.onpaint = null;
    },
  };
}
