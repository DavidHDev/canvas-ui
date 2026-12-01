import { getCanvasPixelRatio, createCanvasResizeObserver } from "../canvas-viewport";
import { isHtmlInCanvasBlocked, prepareHtmlInCanvas, drawHtmlInCanvas } from "../html-in-canvas";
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

const VERT = `#version 300 es
precision highp float;
layout(location = 0) in vec2 aPos;
out vec2 vUv;
void main () {
  vUv = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
}`;

const INK_FRAG = `#version 300 es
precision highp float;
out vec4 outColor;
uniform sampler2D uContent;
uniform vec2 uResolution;
uniform vec2 uTexel;

float tone (vec2 p) {
  return dot(textureLod(uContent, p, 0.0).rgb, vec3(0.299, 0.587, 0.114));
}

void main () {
  vec2 uv = gl_FragCoord.xy / uResolution;
  vec2 across = vec2(uTexel.x, 0.0);
  vec2 down = vec2(0.0, uTexel.y);
  float sx = 0.0;
  float sy = 0.0;
  for (int y = 0; y < 6; y++) {
    for (int x = 0; x < 6; x++) {
      vec2 p = uv + (vec2(float(x), float(y)) - 2.5) * 1.3333 * uTexel;
      float gx = tone(p + across) - tone(p - across);
      float gy = tone(p + down) - tone(p - down);
      sx += gx * gx * gx * gx;
      sy += gy * gy * gy * gy;
    }
  }
  outColor = vec4(vec3(pow(min(sx, sy) / 36.0, 0.25)), 1.0);
}`;

const POOL_FRAG = `#version 300 es
precision highp float;
out vec4 outColor;
uniform sampler2D uInk;
uniform vec2 uResolution;
uniform vec2 uReach;

void main () {
  vec2 uv = gl_FragCoord.xy / uResolution;
  float ink = 0.0;
  for (int y = -1; y <= 1; y++) {
    for (int x = -1; x <= 1; x++) {
      float trace = texture(uInk, uv + vec2(float(x), float(y)) * uReach).r;
      ink += smoothstep(0.09, 0.17, trace)
        * (2.0 - abs(float(x))) * (2.0 - abs(float(y)));
    }
  }
  outColor = vec4(vec3(smoothstep(0.0, 0.75, ink / 16.0)), 1.0);
}`;

const COPY_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 outColor;
uniform sampler2D uFrameTex;
void main () {
  outColor = texture(uFrameTex, vUv);
}`;

const FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 outColor;
uniform sampler2D uContent;
uniform sampler2D uPrev;
uniform sampler2D uKeep;
uniform vec2 uSize;
uniform vec4 uFrame;
uniform vec4 uTex;
uniform float uRadius;
uniform float uPixelRatio;
uniform float uHasContent;
uniform float uHasKeep;
uniform float uSeed;
uniform float uHold;
uniform float uTime;
uniform float uAmp;
uniform float uTextAmp;
uniform float uLegibility;
uniform float uVeil;
uniform vec3 uFocus;
uniform vec2 uAxis;
uniform float uSlices;
uniform float uShift;
uniform float uBlocks;
uniform float uBlockSize;
uniform float uWave;
uniform float uJitter;
uniform float uRoll;
uniform float uSmear;
uniform float uPixelate;
uniform float uPixelSize;
uniform float uMosh;
uniform float uMoshStep;
uniform float uCorrupt;
uniform float uBars;
uniform float uNoise;
uniform float uScanlines;
uniform float uFlicker;
uniform vec2 uSplit;
uniform vec3 uColorA;
uniform vec3 uColorB;
uniform vec3 uMixA;
uniform vec3 uMixB;
uniform vec3 uMixC;

float hash12 (vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

vec2 frameUv (vec2 P) {
  vec2 p = P / uFrame.zw;
  if (uRoll != 0.0) p.y = fract(p.y);
  return clamp(p, 0.0005, 0.9995);
}

vec4 page (vec2 P) {
  vec2 t = frameUv(P) * uTex.xy + uTex.zw;
  vec2 inside = step(vec2(0.0), t) * step(t, vec2(1.0));
  return texture(uContent, t) * inside.x * inside.y;
}

vec2 snap (vec2 P, float grid) {
  return grid > 0.0 ? (floor(P / grid) + 0.5) * grid : P;
}

float keepAt (vec2 P) {
  return texture(uKeep, frameUv(P) * uTex.xy + uTex.zw).r;
}

void veil (inout vec3 rgb, inout float a, vec3 tint, float o) {
  o = clamp(o, 0.0, 1.0);
  float next = o + a * (1.0 - o);
  rgb = (tint * o + rgb * a * (1.0 - o)) / max(next, 0.0001);
  a = next;
}

void main () {
  vec2 S = vec2(vUv.x, 1.0 - vUv.y) * uSize;
  vec2 P = S - uFrame.xy;
  float framed = step(0.0, P.x) * step(0.0, P.y)
    * step(P.x, uFrame.z) * step(P.y, uFrame.w);
  bool content = uHasContent * framed > 0.5;

  float e = uAmp;
  if (uFocus.z > 0.0 && e > 0.0) {
    vec2 spot = floor(S / 28.0);
    float d = distance((spot + 0.5) * 28.0, uFocus.xy) / uFocus.z;
    float local = 1.0 - smoothstep(0.35, 1.0, d);
    e *= step(hash12(spot + uSeed * 0.37) * 0.998 + 0.001, local);
  }
  float e1 = min(e, 1.0);

  vec2 T = uAxis;
  vec2 N = vec2(-uAxis.y, uAxis.x);
  float extent = abs(N.x) * uFrame.z + abs(N.y) * uFrame.w;
  float span = abs(T.x) * uFrame.z + abs(T.y) * uFrame.w;
  float across = dot(P, N) - min(0.0, N.x * uFrame.z) - min(0.0, N.y * uFrame.w);
  float tBase = min(0.0, T.x * uFrame.z) + min(0.0, T.y * uFrame.w);
  float thick = extent / uSlices;
  float band = floor(across / thick);

  vec2 Pd = P;
  float torn = 0.0;
  float tornDir = 0.0;
  float jumped = 0.0;

  if (e > 0.001) {
    Pd += T * (sin(across * 0.035 + uTime * 9.0) + 0.5 * sin(across * 0.091 - uTime * 14.0))
      * uWave * e * 0.67;

    float row = floor(across / 2.0);
    Pd += T * (hash12(vec2(row, uSeed + 57.0)) - 0.5) * 2.0 * uJitter * e;

    float pick = hash12(vec2(band, uSeed));
    float tear = step(1.0 - 0.3 * e1, pick);
    tornDir = hash12(vec2(band, uSeed + 13.0)) * 2.0 - 1.0;
    Pd += T * tear * tornDir * e * uShift;
    torn = tear;

    float sub = floor(across / thick * 7.0);
    Pd += T * (hash12(vec2(sub, uSeed + 29.0)) - 0.5) * e * uNoise * 2.0;

    vec2 cell = floor(Pd / vec2(uBlockSize * 1.75, uBlockSize));
    float br = hash12(cell + uSeed * 0.0173);
    if (br > 1.0 - 0.14 * uBlocks * e1) {
      vec2 jump = vec2(
        hash12(cell + uSeed + 3.1) - 0.5,
        hash12(cell + uSeed + 7.7) - 0.5
      );
      Pd += jump * vec2(1.5, 0.25) * uBlockSize * e;
      jumped = 1.0;
    }

    Pd.y += uRoll * uFrame.w;
  }

  float k = 0.0;
  float still = 0.0;
  if (uHasKeep > 0.5 && content) {
    k = max(keepAt(P), keepAt(Pd));
    still = step(0.5, k) * (1.0 - uTextAmp);
    if (still > 0.5) Pd = P;
  }

  vec2 Px = Pd;
  float grid = 0.0;
  if (e > 0.001) {
    if (uSmear > 0.0) {
      float wide = floor(across / (thick * 1.5));
      float lane = hash12(vec2(wide, uHold + 3.0)) > 0.5
        ? wide * 7.0 + 0.5
        : floor(across / (thick * 0.375));
      float chance = hash12(vec2(lane, uHold + 71.0));
      if (chance > 1.0 - 0.45 * uSmear * e1) {
        float anchor = tBase + hash12(vec2(lane, uHold + 83.0)) * span;
        float reach = (0.15 + 0.85 * hash12(vec2(lane, uHold + 97.0))) * span * 0.7 * e1;
        float way = hash12(vec2(lane, uHold + 101.0)) > 0.5 ? 1.0 : -1.0;
        float rel = (dot(Pd, T) - anchor) * way;
        if (rel > 0.0 && rel < reach) Px -= T * rel * way;
      }
    }
    if (uPixelate > 0.0) {
      vec2 region = floor(P / (uBlockSize * vec2(3.5, 2.0)));
      if (hash12(region + uHold * 0.731 + 5.0) < uPixelate * e1) {
        grid = uPixelSize * exp2(floor(hash12(region + uHold + 19.0) * 3.0));
      }
    }
  }

  float calm = 1.0;
  if (uHasKeep > 0.5 && content) {
    k = max(k, keepAt(snap(Px, grid)));
    calm = 1.0 - clamp(k * uLegibility * 2.0, 0.0, 1.0);
    if (calm < 0.5) {
      Px = Pd;
      grid = 0.0;
    }
  }

  vec3 rgb = vec3(0.0);
  float a = 0.0;
  float cap = 1.0;
  if (content) {
    vec2 split = uSplit * e * (1.0 - still);
    if (uHasKeep > 0.5 && uTextAmp < 0.5 && max(keepAt(Px + split), keepAt(Px - split)) > 0.5) {
      split = vec2(0.0);
    }
    vec4 c = page(snap(Px, grid));
    rgb = c.rgb * uMixC
      + page(snap(Px + split, grid)).rgb * uMixA
      + page(snap(Px - split, grid)).rgb * uMixB;
    a = c.a;
  } else {
    cap = uVeil;
  }

  if (e > 0.001) {
    if (!content) {
      float edge = 1.0 - step(1.5, fract(across / thick) * thick);
      veil(rgb, a, tornDir > 0.0 ? uColorA : uColorB, torn * abs(tornDir) * 0.16 * cap);
      veil(rgb, a, vec3(1.0), torn * edge * 0.5 * e1 * cap);
      veil(rgb, a, uColorB, jumped * 0.2 * cap);
    }

    if (uCorrupt > 0.0) {
      float form = hash12(vec2(uHold, 3.0));
      vec2 shape = form < 0.34 ? vec2(1.75, 1.0)
        : form < 0.67 ? vec2(3.5, 0.5)
        : vec2(0.875, 0.5);
      vec2 cc = floor(P / (shape * uBlockSize));
      if (hash12(cc + uHold * 1.37 + 11.0) < 0.3 * uCorrupt * e1) {
        float op = floor(hash12(cc + uHold + 23.0) * 5.0);
        if (content) {
          vec3 x = rgb;
          if (op < 1.0) x = x.gbr;
          else if (op < 2.0) x = 1.0 - x;
          else if (op < 3.0) x = mix(uColorA, uColorB, step(0.5, dot(x, vec3(0.299, 0.587, 0.114))));
          else if (op < 4.0) x = abs(x - uColorB);
          else x = floor(x * 3.0 + 0.5) / 3.0;
          rgb = mix(rgb, x, calm);
        } else {
          veil(rgb, a, op < 2.5 ? uColorA : uColorB, 0.45 * cap);
        }
      }
    }

    if (uBars > 0.0) {
      for (int i = 0; i < 2; i++) {
        float tall = i == 0 ? 5.0 : 17.0;
        float lane = floor(across / tall) + float(i) * 311.0;
        if (hash12(vec2(lane, uSeed + 61.0)) < 0.07 * uBars * e1) {
          float from = tBase + hash12(vec2(lane, uSeed + 67.0)) * span;
          float len = 40.0 + hash12(vec2(lane, uSeed + 73.0)) * span * 0.6;
          float at = dot(P, T);
          if (at > from && at < from + len) {
            float kind = hash12(vec2(lane, uSeed + 79.0));
            vec3 tint = kind < 0.3 ? uColorA
              : kind < 0.6 ? uColorB
              : kind < 0.72 ? vec3(1.0)
              : kind < 0.84 ? vec3(0.0)
              : vec3(hash12(floor(S / 2.0) + uSeed * 3.1));
            veil(rgb, a, tint, calm * cap);
          }
        }
      }
    }

    if (uNoise > 0.001) {
      float grain = hash12(S * uPixelRatio + uSeed * 5.3) - 0.5;
      float line = floor(S.y * uPixelRatio);
      float flick = hash12(vec2(line, uSeed + 41.0));
      float lines = step(0.985 - 0.01 * uNoise * e, flick);
      float add = (grain * 0.22 + lines * 0.35) * uNoise * e1;
      if (content) rgb += add * a;
      else veil(rgb, a, vec3(step(0.0, add)), abs(add) * 1.6 * cap);
    }

    if (uScanlines > 0.0) {
      float dark = mod(floor(S.y / 2.0), 2.0) * 0.35 * uScanlines * e1;
      if (content) rgb *= 1.0 - dark;
      else veil(rgb, a, vec3(0.0), dark * cap);
    }

    if (uFlicker > 0.0) {
      float f = (hash12(vec2(uSeed, 91.0)) - 0.65) * 0.6 * uFlicker * e1;
      if (content) rgb *= 1.0 + f;
      else veil(rgb, a, vec3(step(0.0, f)), abs(f) * 0.6 * cap);
    }

    if (uRoll != 0.0 && content) {
      float turn = fract(Px.y / uFrame.w);
      float seam = min(turn, 1.0 - turn) * uFrame.w;
      rgb *= 1.0 - (1.0 - smoothstep(0.0, 12.0, seam)) * 0.85 * (1.0 - still);
    }
  }

  vec4 cur = vec4(clamp(rgb, 0.0, 1.0) * a, a);
  if (content) {
    vec2 mid = uFrame.zw * 0.5;
    vec2 q = abs(P - mid) - mid + uRadius;
    float sd = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - uRadius;
    cur *= clamp(0.5 - sd * uPixelRatio, 0.0, 1.0);
  }

  if (uMosh > 0.0 && e > 0.001 && content) {
    vec2 mc = floor(P / vec2(uBlockSize * 1.75, uBlockSize));
    if (hash12(mc + uHold * 0.513 + 31.0) < 0.75 * uMosh * e1) {
      vec2 drift = vec2(hash12(mc + uHold + 41.0), hash12(mc + uHold + 43.0)) - 0.5;
      drift = normalize(drift + 0.0001) * (1.0 + 5.0 * hash12(mc + 47.0)) * uMoshStep;
      vec2 from = clamp((S + drift) / uSize, 0.001, 0.999);
      cur = mix(cur, texture(uPrev, vec2(from.x, 1.0 - from.y)), calm);
    }
  }

  outColor = cur;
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

export function createGlitch(
  elements: GlitchElements,
  options: GlitchOptions = {},
): GlitchInstance | null {
  let raw: GlitchOptions = { ...options };
  const config = resolveGlitchOptions(raw);
  const { output } = elements;
  const source = elements.source ?? null;
  const content = elements.content ?? null;

  const gl = output.getContext("webgl2", {
    alpha: true,
    depth: false,
    stencil: false,
    antialias: false,
    premultipliedAlpha: true,
  });
  if (!gl || gl.isContextLost()) return null;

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

  function compile(type: number, text: string): WebGLShader {
    const shader = gl!.createShader(type)!;
    gl!.shaderSource(shader, text);
    gl!.compileShader(shader);
    if (!gl!.getShaderParameter(shader, gl!.COMPILE_STATUS)) {
      console.error("Glitch shader error:", gl!.getShaderInfoLog(shader));
    }
    return shader;
  }

  function link(fragSource: string) {
    const vs = compile(gl!.VERTEX_SHADER, VERT);
    const fs = compile(gl!.FRAGMENT_SHADER, fragSource);
    const program = gl!.createProgram()!;
    gl!.attachShader(program, vs);
    gl!.attachShader(program, fs);
    gl!.linkProgram(program);
    const uniforms: Record<string, WebGLUniformLocation> = {};
    const count = gl!.getProgramParameter(program, gl!.ACTIVE_UNIFORMS);
    for (let i = 0; i < count; i++) {
      const info = gl!.getActiveUniform(program, i)!;
      uniforms[info.name] = gl!.getUniformLocation(program, info.name)!;
    }
    return { program, vs, fs, uniforms };
  }

  const glitch = link(FRAG);
  const inkPass = link(INK_FRAG);
  const poolPass = link(POOL_FRAG);
  const copyPass = link(COPY_FRAG);

  const quad = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, quad);
  gl.bufferData(
    gl.ARRAY_BUFFER,
    new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
    gl.STATIC_DRAW,
  );
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

  function makeTexture() {
    const texture = gl!.createTexture()!;
    gl!.bindTexture(gl!.TEXTURE_2D, texture);
    gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_MIN_FILTER, gl!.LINEAR);
    gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_MAG_FILTER, gl!.LINEAR);
    gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_WRAP_S, gl!.CLAMP_TO_EDGE);
    gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_WRAP_T, gl!.CLAMP_TO_EDGE);
    gl!.texImage2D(
      gl!.TEXTURE_2D,
      0,
      gl!.RGBA,
      1,
      1,
      0,
      gl!.RGBA,
      gl!.UNSIGNED_BYTE,
      new Uint8Array([0, 0, 0, 0]),
    );
    return texture;
  }

  const contentTexture = makeTexture();
  const inkTexture = makeTexture();
  const keepTexture = makeTexture();
  const feedback = [makeTexture(), makeTexture()];
  const fbo = gl.createFramebuffer()!;
  let inkW = 1;
  let inkH = 1;
  let hasKeep = false;
  let feedbackW = 0;
  let feedbackH = 0;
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
    dpr = getCanvasPixelRatio(output, gl!);
    const width = Math.max(1, Math.round(output.clientWidth * dpr));
    const height = Math.max(1, Math.round(output.clientHeight * dpr));
    if (output.width !== width || output.height !== height) {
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

  function drawTo(texture: WebGLTexture | null, width: number, height: number) {
    gl!.bindFramebuffer(gl!.FRAMEBUFFER, texture ? fbo : null);
    if (texture) {
      gl!.framebufferTexture2D(
        gl!.FRAMEBUFFER,
        gl!.COLOR_ATTACHMENT0,
        gl!.TEXTURE_2D,
        texture,
        0,
      );
    }
    gl!.viewport(0, 0, width, height);
  }

  function uploadContent() {
    if (!htmlInCanvas || !contentDirty) return;
    contentDirty = false;
    gl!.bindTexture(gl!.TEXTURE_2D, contentTexture);
    gl!.texImage2D(
      gl!.TEXTURE_2D,
      0,
      gl!.RGBA,
      gl!.RGBA,
      gl!.UNSIGNED_BYTE,
      source!,
    );

    if (clamp(config.legibility, 0, 1) <= 0) {
      hasKeep = false;
      return;
    }
    const cssW = Math.max(source!.clientWidth, 1);
    const cssH = Math.max(source!.clientHeight, 1);
    const nextW = Math.max(1, Math.ceil(cssW / 8));
    const nextH = Math.max(1, Math.ceil(cssH / 8));
    if (nextW !== inkW || nextH !== inkH) {
      inkW = nextW;
      inkH = nextH;
      for (const texture of [inkTexture, keepTexture]) {
        gl!.bindTexture(gl!.TEXTURE_2D, texture);
        gl!.texImage2D(
          gl!.TEXTURE_2D,
          0,
          gl!.RGBA,
          inkW,
          inkH,
          0,
          gl!.RGBA,
          gl!.UNSIGNED_BYTE,
          null,
        );
      }
    }
    gl!.activeTexture(gl!.TEXTURE0);
    drawTo(inkTexture, inkW, inkH);
    gl!.useProgram(inkPass.program);
    gl!.bindTexture(gl!.TEXTURE_2D, contentTexture);
    gl!.uniform1i(inkPass.uniforms.uContent, 0);
    gl!.uniform2f(inkPass.uniforms.uResolution, inkW, inkH);
    gl!.uniform2f(inkPass.uniforms.uTexel, 1 / cssW, 1 / cssH);
    gl!.drawArrays(gl!.TRIANGLE_STRIP, 0, 4);

    drawTo(keepTexture, inkW, inkH);
    gl!.useProgram(poolPass.program);
    gl!.bindTexture(gl!.TEXTURE_2D, inkTexture);
    gl!.uniform1i(poolPass.uniforms.uInk, 0);
    gl!.uniform2f(poolPass.uniforms.uResolution, inkW, inkH);
    gl!.uniform2f(poolPass.uniforms.uReach, 10 / cssW, 10 / cssH);
    gl!.drawArrays(gl!.TRIANGLE_STRIP, 0, 4);
    gl!.bindFramebuffer(gl!.FRAMEBUFFER, null);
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
    const scale = Math.max(needW / target.naturalWidth, needH / target.naturalHeight);
    if (scale >= 0.67) return target;
    scaled ??= document.createElement("canvas");
    scaled.width = Math.max(1, Math.round(target.naturalWidth * scale));
    scaled.height = Math.max(1, Math.round(target.naturalHeight * scale));
    const ctx = scaled.getContext("2d");
    if (!ctx) return target;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(target, 0, 0, scaled.width, scaled.height);
    return scaled;
  }

  function uploadMedia(target: GlitchMedia, needW: number, needH: number): boolean {
    if (!mediaReady(target)) return false;
    const video = target instanceof HTMLVideoElement ? target : null;
    const image = target instanceof HTMLImageElement ? target : null;
    const fresh =
      uploaded !== target ||
      (image ? needW > uploadedW * 1.25 || needW < uploadedW * 0.5 : false) ||
      (video ? video.currentTime !== lastVideoTime : target instanceof HTMLCanvasElement);
    if (!fresh) return true;
    try {
      gl!.bindTexture(gl!.TEXTURE_2D, contentTexture);
      gl!.texImage2D(
        gl!.TEXTURE_2D,
        0,
        gl!.RGBA,
        gl!.RGBA,
        gl!.UNSIGNED_BYTE,
        image ? fitted(image, needW, needH) : target,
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

  function ensureFeedback() {
    if (feedbackW === output.width && feedbackH === output.height) return;
    feedbackW = output.width;
    feedbackH = output.height;
    for (const texture of feedback) {
      gl!.bindTexture(gl!.TEXTURE_2D, texture);
      gl!.texImage2D(
        gl!.TEXTURE_2D,
        0,
        gl!.RGBA,
        feedbackW,
        feedbackH,
        0,
        gl!.RGBA,
        gl!.UNSIGNED_BYTE,
        null,
      );
    }
    primed = false;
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
    mediaDirty = false;
    uploadContent();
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
        hasContent = uploadMedia(media, output.width, output.height);
        if (hasContent) tex = fitTransform(config.fit, cssW, cssH, mediaW, mediaH);
      }
      if (!media && amp > 0) {
        if (!found || !found.isConnected || time - foundAt > 0.5) {
          findMedia();
          foundAt = time;
        }
        const ratio = output.width / cssW;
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
      if (!media && amp <= 0) {
        gl!.bindFramebuffer(gl!.FRAMEBUFFER, null);
        gl!.viewport(0, 0, output.width, output.height);
        gl!.clearColor(0, 0, 0, 0);
        gl!.clear(gl!.COLOR_BUFFER_BIT);
        primed = false;
        return;
      }
    }

    const moshing = config.mosh > 0 && amp > 0 && hasContent;
    if (moshing) ensureFeedback();
    else primed = false;

    const rate = clamp(config.rate, 1, 60);
    const angle = (config.angle * Math.PI) / 180;
    const splitAngle = (config.rgbAngle * Math.PI) / 180;
    const split = Math.max(config.rgbShift, 0);
    const guard = clamp(config.legibility, 0, 1);
    const { wa, wb, wc } = mixWeights();
    const u = glitch.uniforms;

    gl!.useProgram(glitch.program);
    gl!.activeTexture(gl!.TEXTURE0);
    gl!.bindTexture(gl!.TEXTURE_2D, contentTexture);
    gl!.uniform1i(u.uContent, 0);
    gl!.activeTexture(gl!.TEXTURE1);
    gl!.bindTexture(gl!.TEXTURE_2D, feedback[feedbackIndex]);
    gl!.uniform1i(u.uPrev, 1);
    gl!.activeTexture(gl!.TEXTURE2);
    gl!.bindTexture(gl!.TEXTURE_2D, keepTexture);
    gl!.uniform1i(u.uKeep, 2);
    gl!.activeTexture(gl!.TEXTURE0);

    gl!.uniform2f(u.uSize, cssW, cssH);
    gl!.uniform4f(u.uFrame, frameX, frameY, frameW, frameH);
    gl!.uniform4f(u.uTex, tex[0], tex[1], tex[2], tex[3]);
    gl!.uniform1f(u.uRadius, radius);
    gl!.uniform1f(u.uPixelRatio, output.width / cssW);
    gl!.uniform1f(u.uHasContent, hasContent ? 1 : 0);
    gl!.uniform1f(u.uHasKeep, htmlInCanvas && hasKeep && guard > 0 ? 1 : 0);
    gl!.uniform1f(u.uSeed, Math.floor(time * rate) + burstSeed);
    gl!.uniform1f(u.uHold, Math.floor((time * rate) / 4) + burstSeed);
    gl!.uniform1f(u.uTime, time % 1000);
    gl!.uniform1f(u.uAmp, amp);
    gl!.uniform1f(u.uTextAmp, textOpen ? 1 : 0);
    gl!.uniform1f(u.uLegibility, guard);
    gl!.uniform1f(u.uVeil, 1 - 0.7 * guard);
    gl!.uniform3f(
      u.uFocus,
      pointerX,
      pointerY,
      hasPointer ? Math.max(config.radius, 0) : 0,
    );
    gl!.uniform2f(u.uAxis, Math.cos(angle), Math.sin(angle));
    gl!.uniform1f(u.uSlices, Math.max(config.slices, 3));
    gl!.uniform1f(u.uShift, Math.max(config.shift, 0));
    gl!.uniform1f(u.uBlocks, clamp(config.blocks, 0, 1));
    gl!.uniform1f(u.uBlockSize, Math.max(config.blockSize, 8));
    gl!.uniform1f(u.uWave, Math.max(config.wave, 0));
    gl!.uniform1f(u.uJitter, Math.max(config.jitter, 0));
    gl!.uniform1f(u.uRoll, hasContent ? rollAt : 0);
    gl!.uniform1f(u.uSmear, clamp(config.smear, 0, 1));
    gl!.uniform1f(u.uPixelate, clamp(config.pixelate, 0, 1));
    gl!.uniform1f(u.uPixelSize, Math.max(config.pixelSize, 2));
    gl!.uniform1f(u.uMosh, moshing && primed ? clamp(config.mosh, 0, 1) : 0);
    gl!.uniform1f(u.uMoshStep, Math.min(delta * 60, 2));
    gl!.uniform1f(u.uCorrupt, clamp(config.corrupt, 0, 1));
    gl!.uniform1f(u.uBars, clamp(config.bars, 0, 1));
    gl!.uniform1f(u.uNoise, clamp(config.noise, 0, 1));
    gl!.uniform1f(u.uScanlines, clamp(config.scanlines, 0, 1));
    gl!.uniform1f(u.uFlicker, clamp(config.flicker, 0, 1));
    gl!.uniform2f(u.uSplit, Math.cos(splitAngle) * split, Math.sin(splitAngle) * split);
    gl!.uniform3f(u.uColorA, config.colorA[0], config.colorA[1], config.colorA[2]);
    gl!.uniform3f(u.uColorB, config.colorB[0], config.colorB[1], config.colorB[2]);
    gl!.uniform3f(u.uMixA, wa[0], wa[1], wa[2]);
    gl!.uniform3f(u.uMixB, wb[0], wb[1], wb[2]);
    gl!.uniform3f(u.uMixC, wc[0], wc[1], wc[2]);

    if (moshing) {
      const next = feedback[1 - feedbackIndex];
      drawTo(next, feedbackW, feedbackH);
      gl!.drawArrays(gl!.TRIANGLE_STRIP, 0, 4);
      drawTo(null, output.width, output.height);
      gl!.useProgram(copyPass.program);
      gl!.bindTexture(gl!.TEXTURE_2D, next);
      gl!.uniform1i(copyPass.uniforms.uFrameTex, 0);
      gl!.drawArrays(gl!.TRIANGLE_STRIP, 0, 4);
      feedbackIndex = 1 - feedbackIndex;
      primed = true;
    } else {
      drawTo(null, output.width, output.height);
      gl!.drawArrays(gl!.TRIANGLE_STRIP, 0, 4);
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
  start();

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
      for (const texture of [contentTexture, inkTexture, keepTexture, ...feedback]) {
        gl!.deleteTexture(texture);
      }
      gl!.deleteFramebuffer(fbo);
      for (const pass of [glitch, inkPass, poolPass, copyPass]) {
        gl!.deleteProgram(pass.program);
        gl!.deleteShader(pass.vs);
        gl!.deleteShader(pass.fs);
      }
      gl!.deleteBuffer(quad);
      if (htmlInCanvas) paintable!.onpaint = null;
    },
  };
}
