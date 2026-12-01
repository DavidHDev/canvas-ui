import { getCanvasPixelRatio, createCanvasResizeObserver } from "../canvas-viewport";
import { isHtmlInCanvasBlocked, prepareHtmlInCanvas, drawHtmlInCanvas } from "../html-in-canvas";
import { createRectCache } from "../rect-cache";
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

const VERT = `#version 300 es
precision highp float;
layout(location = 0) in vec2 aPos;
out vec2 vUv;
void main () {
  vUv = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
}`;

const FIELD_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
layout(location = 0) out vec4 outColor;
layout(location = 1) out vec4 outEmission;
uniform sampler2D uContent;
uniform float uHasContent;
uniform vec2 uResolution;
uniform float uDpr;
uniform float uTime;
uniform float uClock;
uniform float uShape;
uniform vec3 uColor;
uniform float uIntensity;
uniform float uCellPx;
uniform float uVignette;
uniform float uLattice;
uniform float uFlow;
uniform float uFlicker;
uniform float uEdgeGlow;
uniform vec3 uMouse;
uniform vec3 uTrail[16];
uniform float uCharge;
uniform float uChargeRadius;
uniform vec2 uHitPos[10];
uniform float uHitTime[10];
uniform float uRipple;
uniform float uRippleDuration;
uniform float uRippleReach;
uniform float uRefraction;
uniform float uAberration;
uniform float uReveal;
uniform float uLight;
uniform float uScroll;

vec3 mod289v3(vec3 x){ return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec4 mod289v4(vec4 x){ return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec4 permute(vec4 x){ return mod289v4(((x * 34.0) + 1.0) * x); }
vec4 taylorInvSqrt(vec4 r){ return 1.79284291400159 - 0.85373472095314 * r; }

float snoise(vec3 v){
  const vec2 C = vec2(1.0 / 6.0, 1.0 / 3.0);
  const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);
  vec3 i = floor(v + dot(v, C.yyy));
  vec3 x0 = v - i + dot(i, C.xxx);
  vec3 g = step(x0.yzx, x0.xyz);
  vec3 l = 1.0 - g;
  vec3 i1 = min(g.xyz, l.zxy);
  vec3 i2 = max(g.xyz, l.zxy);
  vec3 x1 = x0 - i1 + C.xxx;
  vec3 x2 = x0 - i2 + C.yyy;
  vec3 x3 = x0 - D.yyy;
  i = mod289v3(i);
  vec4 p = permute(permute(permute(
    i.z + vec4(0.0, i1.z, i2.z, 1.0))
    + i.y + vec4(0.0, i1.y, i2.y, 1.0))
    + i.x + vec4(0.0, i1.x, i2.x, 1.0));
  float n_ = 0.142857142857;
  vec3 ns = n_ * D.wyz - D.xzx;
  vec4 j = p - 49.0 * floor(p * ns.z * ns.z);
  vec4 x_ = floor(j * ns.z);
  vec4 y_ = floor(j - 7.0 * x_);
  vec4 x = x_ * ns.x + ns.yyyy;
  vec4 y = y_ * ns.x + ns.yyyy;
  vec4 h = 1.0 - abs(x) - abs(y);
  vec4 b0 = vec4(x.xy, y.xy);
  vec4 b1 = vec4(x.zw, y.zw);
  vec4 s0 = floor(b0) * 2.0 + 1.0;
  vec4 s1 = floor(b1) * 2.0 + 1.0;
  vec4 sh = -step(h, vec4(0.0));
  vec4 a0 = b0.xzyw + s0.xzyw * sh.xxyy;
  vec4 a1 = b1.xzyw + s1.xzyw * sh.zzww;
  vec3 p0 = vec3(a0.xy, h.x);
  vec3 p1 = vec3(a0.zw, h.y);
  vec3 p2 = vec3(a1.xy, h.z);
  vec3 p3 = vec3(a1.zw, h.w);
  vec4 norm = taylorInvSqrt(vec4(dot(p0, p0), dot(p1, p1), dot(p2, p2), dot(p3, p3)));
  p0 *= norm.x; p1 *= norm.y; p2 *= norm.z; p3 *= norm.w;
  vec4 m = max(0.6 - vec4(dot(x0, x0), dot(x1, x1), dot(x2, x2), dot(x3, x3)), 0.0);
  m = m * m;
  return 42.0 * dot(m * m, vec4(dot(p0, x0), dot(p1, x1), dot(p2, x2), dot(p3, x3)));
}

float hash21(vec2 p){
  p = fract(p * vec2(234.34, 435.345));
  p += dot(p, p + 34.23);
  return fract(p.x * p.y);
}

/* each cell returns (distance metric, metric at the edge, cell center) in
   lattice units, so whole cells can light up together */
vec4 hexCell(vec2 p){
  const vec2 s = vec2(1.0, 1.7320508);
  vec4 hC = floor(vec4(p, p - vec2(0.5, 1.0)) / s.xyxy) + 0.5;
  vec4 h = vec4(p - hC.xy * s, p - (hC.zw + 0.5) * s);
  bool first = dot(h.xy, h.xy) < dot(h.zw, h.zw);
  vec2 local = first ? h.xy : h.zw;
  vec2 cell = abs(local);
  float d = max(dot(cell, s * 0.5), cell.x);
  return vec4(d, 0.5, p - local);
}

vec4 triCell(vec2 p){
  vec2 l = vec2(p.x - p.y * 0.57735027, p.y * 1.15470054);
  vec2 id = floor(l);
  vec2 f = l - id;
  float upper = step(1.0, f.x + f.y);
  vec2 w = vec2(f.x + f.y * 0.5, f.y * 0.8660254);
  w = mix(w, vec2(1.5, 0.8660254) - w, upper);
  float d = min(
    w.y,
    min(
      dot(w, vec2(0.8660254, -0.5)),
      dot(w - vec2(1.0, 0.0), vec2(-0.8660254, -0.5))
    )
  );
  vec2 c = id + mix(vec2(1.0 / 3.0), vec2(2.0 / 3.0), upper);
  return vec4(0.2886751 - d, 0.2886751, vec2(c.x + c.y * 0.5, c.y * 0.8660254));
}

vec4 squareCell(vec2 p){
  vec2 f = fract(p) - 0.5;
  vec2 a = abs(f);
  return vec4(max(a.x, a.y), 0.5, p - f);
}

vec4 cellInfo(vec2 p){
  if (uShape < 0.5) return hexCell(p);
  if (uShape < 1.5) return triCell(p);
  return squareCell(p);
}

/* rounded-rectangle radius: 0 in the middle, 1 at the edges */
float rimRadius(vec2 px){
  vec2 q = abs(px / uResolution * 2.0 - 1.0);
  q = q * q;
  return sqrt(sqrt(q.x * q.x + q.y * q.y));
}

float vignette(float r){
  float m = smoothstep(0.32, 1.0, r);
  float c = 1.0 - uVignette;
  return mix(c * sqrt(c), 1.0, m * m);
}

void main(){
  vec2 frag = gl_FragCoord.xy;
  float minAxis = min(uResolution.x, uResolution.y);

  vec2 latticePx = frag - vec2(0.0, uScroll);
  vec4 info = cellInfo(latticePx / uCellPx);
  float edgePx = max(info.y - info.x, 0.0) * uCellPx;
  vec2 cellLat = info.zw;
  vec2 centerPx = cellLat * uCellPx + vec2(0.0, uScroll);
  float key = hash21(floor(cellLat * 3.0 + 0.5) + 0.37);

  float core = 1.0 - smoothstep(uDpr * 0.45, uDpr * 1.45, edgePx);
  float halo = exp(-edgePx / (uDpr * 4.0));
  float bevel = exp(-edgePx / (uCellPx * 0.16));

  float t = uTime;
  float breathe = snoise(vec3(cellLat * 0.21, t * 0.11)) * 0.07;
  float rimCell = rimRadius(centerPx);
  float mCell = vignette(rimCell + breathe);

  float drift = t * 0.05;
  float n1 = snoise(vec3(cellLat * 0.15 + vec2(drift, drift * 0.6), t * 0.09));
  float n2 = snoise(vec3(cellLat * 0.36 - vec2(drift * 0.7, 0.0) + 11.0, t * 0.16));
  float flowE = smoothstep(0.3, 0.9, (n1 * 0.65 + n2 * 0.35) * 0.5 + 0.5);
  flowE = flowE * flowE * uFlow;

  float front = fract(t / 6.5) * 1.5 - 0.15;
  float pulseD = (rimCell + breathe * 0.5 - front) / 0.045;
  float pulse = exp(-pulseD * pulseD) * (1.0 - smoothstep(0.85, 1.2, front)) * uFlow;

  float slotT = t / 0.9 + key * 13.0;
  float slot = floor(slotT);
  float local = fract(slotT);
  float fire = step(1.0 - 0.07 * uFlicker, hash21(vec2(key * 91.7, slot)));
  float flick = fire * smoothstep(0.0, 0.05, local) * exp(-local * 4.0);

  /* lines and fills add up separately: dark pages glow with both, light
     pages ink mostly the lines so the cells stay clean */
  float lineE = uLattice * mCell * 0.55 + flowE * 1.3 + pulse * 1.0 + flick * 1.6;
  float fillE = flowE * 0.16 + pulse * 0.06 + flick * 0.35;
  float lines = mCell * (core + halo * 0.2) * lineE;
  float fills = mCell * bevel * fillE;

  vec2 bd = min(frag, uResolution - frag) / uDpr;
  float edge = 1.0 - (1.0 - exp(-bd.x / 60.0)) * (1.0 - exp(-bd.y / 60.0));
  edge *= uEdgeGlow * (0.8 + 0.2 * sin(t * 0.9));
  lines += edge * core * 0.35;
  fills += edge * (0.12 + bevel * 0.1);

  float chargeE = 0.0;
  for (int i = 0; i < 16; i++) {
    vec3 tp = uTrail[i];
    float age = uClock - tp.z;
    if (age < 0.0 || age > 1.6) continue;
    float d = distance(centerPx, tp.xy) / uChargeRadius;
    chargeE = max(chargeE, exp(-d * d * 2.2) * exp(-age * 2.6));
  }
  float mdc = distance(centerPx, uMouse.xy) / uChargeRadius;
  chargeE = max(chargeE, exp(-mdc * mdc * 2.2) * uMouse.z);
  float md = distance(frag, uMouse.xy) / uChargeRadius;
  float light = exp(-md * md * 1.4) * uMouse.z;
  lines += ((core * 1.5 + halo * 0.4) * chargeE + core * light * 0.45) * uCharge;
  fills += (bevel * chargeE * 0.3 + light * 0.05) * uCharge;

  vec2 push = vec2(0.0);
  for (int i = 0; i < 10; i++) {
    float ht = uHitTime[i];
    float age = uClock - ht;
    if (ht < -100.0 || age < 0.0 || age > uRippleDuration) continue;
    float a = age / uRippleDuration;
    float r = uRippleReach * (1.0 - pow(1.0 - a, 2.6));
    float fade = pow(1.0 - a, 1.6);
    float w = uCellPx * 0.8 + 12.0 * uDpr;
    float dc = distance(centerPx, uHitPos[i]);
    float bc = (dc - r) / w;
    float cellRing = exp(-bc * bc) * fade;
    float sparkle = step(dc, r) * exp(-(r - dc) / (uCellPx * 2.5))
      * step(0.7, hash21(vec2(key * 37.0, floor(uClock * 14.0)))) * fade;
    float flare = exp(-pow(dc / (uCellPx * 1.4), 2.0)) * exp(-age * 6.0);
    vec2 toP = frag - uHitPos[i];
    float dp = length(toP);
    float bp = (dp - r) / (w * 0.7);
    float wave = exp(-bp * bp);
    vec2 dirP = dp > 0.5 ? toP / dp : vec2(0.0);
    push += dirP * (-bp * wave) * fade * smoothstep(0.0, w, r);
    lines += ((core + halo * 0.4) * (cellRing * 2.0 + sparkle * 1.4 + flare * 2.0)) * uRipple;
    fills += (bevel * (cellRing * 0.4 + flare * 0.8 + sparkle * 0.35) + wave * fade * 0.3) * uRipple;
  }

  vec2 st = frag / minAxis;
  float revealMask = 1.0;
  float burn = 0.0;
  if (uReveal < 0.999) {
    float n = snoise(vec3(st * 3.5, 3.7)) * 0.5 + 0.5;
    float bw = 0.05;
    float gate = uReveal * (1.0 + bw * 2.0) - bw;
    revealMask = 1.0 - smoothstep(gate - bw, gate, 1.0 - n);
    float lo = smoothstep(gate - bw, gate - bw * 0.2, 1.0 - n);
    float hi = smoothstep(gate - bw * 0.15, gate, 1.0 - n);
    burn = lo * (1.0 - hi) * step(0.001, uReveal);
  }

  float gain = uIntensity * revealMask;
  float e = (lines + fills) * gain;

  vec2 uv = vec2(vUv.x, 1.0 - vUv.y);
  vec4 content = vec4(0.0);
  if (uHasContent > 0.5) {
    vec2 offset = push * uRefraction * revealMask;
    vec2 base = clamp(uv - offset / uResolution * vec2(1.0, -1.0), 0.0, 1.0);
    content = texture(uContent, base);
    float ab = uAberration * min(length(offset) / uDpr, 10.0) / 10.0;
    if (ab > 0.01) {
      vec2 ao = normalize(offset + 1e-5) * ab * 2.5 * uDpr / uResolution * vec2(1.0, -1.0);
      content.r = texture(uContent, clamp(base - ao, 0.0, 1.0)).r;
      content.b = texture(uContent, clamp(base + ao, 0.0, 1.0)).b;
    }
  }

  vec3 hot = uColor * e + max(e - 0.75, 0.0) * 0.45 * (uColor + 0.5) + (uColor + 0.4) * burn * 2.0;
  vec3 glow = hot / (1.0 + 0.5 * max(max(hot.r, hot.g), hot.b));
  float glowA = clamp(max(max(glow.r, glow.g), glow.b), 0.0, 1.0);
  vec3 darkCol = content.rgb + glow;
  float darkA = max(content.a, glowA);

  vec3 ink = pow(uColor, vec3(1.5)) * 0.85;
  float inkA = clamp((lines * 0.8 + fills * 0.4) * gain + burn, 0.0, 0.9);
  vec3 lightCol = content.rgb * (1.0 - inkA) + ink * inkA;
  float lightA = content.a * (1.0 - inkA) + inkA;

  float darkMix = clamp((1.0 - uLight) * 1.4 - 0.2, 0.0, 1.0);
  float alpha = mix(lightA, darkA, darkMix);
  vec3 col = min(mix(lightCol, darkCol, darkMix), vec3(alpha));
  outColor = vec4(col, alpha);
  outEmission = vec4(hot, 1.0);
}`;

const BRIGHT_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 outColor;
uniform sampler2D uScene;
uniform float uThreshold;
void main(){
  vec4 c = texture(uScene, vUv);
  float lum = dot(c.rgb, vec3(0.2126, 0.7152, 0.0722));
  float gate = smoothstep(uThreshold, uThreshold + 0.25, lum);
  outColor = vec4(c.rgb * gate, 1.0);
}`;

const KAWASE_DOWN_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 outColor;
uniform sampler2D uScene;
uniform vec2 uTexel;
void main(){
  vec2 o = uTexel;
  vec4 sum = texture(uScene, vUv) * 4.0;
  sum += texture(uScene, vUv - o);
  sum += texture(uScene, vUv + o);
  sum += texture(uScene, vUv + vec2(o.x, -o.y));
  sum += texture(uScene, vUv - vec2(o.x, -o.y));
  outColor = sum * 0.125;
}`;

const KAWASE_UP_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 outColor;
uniform sampler2D uScene;
uniform sampler2D uBase;
uniform vec2 uTexel;
void main(){
  vec2 o = uTexel;
  vec4 sum = texture(uScene, vUv + vec2(-o.x * 2.0, 0.0));
  sum += texture(uScene, vUv + vec2(-o.x, o.y)) * 2.0;
  sum += texture(uScene, vUv + vec2(0.0, o.y * 2.0));
  sum += texture(uScene, vUv + vec2(o.x, o.y)) * 2.0;
  sum += texture(uScene, vUv + vec2(o.x * 2.0, 0.0));
  sum += texture(uScene, vUv + vec2(o.x, -o.y)) * 2.0;
  sum += texture(uScene, vUv + vec2(0.0, -o.y * 2.0));
  sum += texture(uScene, vUv + vec2(-o.x, -o.y)) * 2.0;
  outColor = mix(texture(uBase, vUv), sum / 12.0, 0.62);
}`;

const COMPOSITE_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 outColor;
uniform sampler2D uScene;
uniform sampler2D uBloom;
uniform float uBloomStrength;
uniform vec3 uColor;
uniform float uLight;
void main(){
  vec4 scene = texture(uScene, vUv);
  vec3 bloom = texture(uBloom, vUv).rgb * uBloomStrength;
  float bMax = max(max(bloom.r, bloom.g), bloom.b);
  vec3 darkCol = scene.rgb + bloom;
  float darkA = max(scene.a, clamp(bMax, 0.0, 1.0));
  vec3 ink = pow(uColor, vec3(1.5)) * 0.85;
  float inkA = clamp(bMax * 0.22, 0.0, 0.28);
  vec3 lightCol = scene.rgb * (1.0 - inkA) + ink * inkA;
  float lightA = scene.a * (1.0 - inkA) + inkA;
  float darkMix = clamp((1.0 - uLight) * 1.4 - 0.2, 0.0, 1.0);
  float alpha = mix(lightA, darkA, darkMix);
  vec3 col = min(mix(lightCol, darkCol, darkMix), vec3(alpha));
  outColor = vec4(col, alpha);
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

const SHAPE_INDEX: Record<ForceFieldShape, number> = {
  hexagon: 0,
  triangle: 1,
  square: 2,
};

export function createForceField(
  elements: ForceFieldElements,
  options: ForceFieldOptions = {},
): ForceFieldInstance | null {
  const config = { ...DEFAULTS, ...resolveOptions(DEFAULTS, options) };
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

  const hdr = Boolean(
    gl.getExtension("EXT_color_buffer_float") ||
    gl.getExtension("EXT_color_buffer_half_float"),
  );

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

  function compile(type: number, text: string): WebGLShader {
    const shader = gl!.createShader(type)!;
    gl!.shaderSource(shader, text);
    gl!.compileShader(shader);
    if (!gl!.getShaderParameter(shader, gl!.COMPILE_STATUS)) {
      console.error("ForceField shader error:", gl!.getShaderInfoLog(shader));
    }
    return shader;
  }

  function link(frag: string): {
    program: WebGLProgram;
    uniforms: Record<string, WebGLUniformLocation>;
    shaders: WebGLShader[];
  } {
    const vs = compile(gl!.VERTEX_SHADER, VERT);
    const fs = compile(gl!.FRAGMENT_SHADER, frag);
    const program = gl!.createProgram()!;
    gl!.attachShader(program, vs);
    gl!.attachShader(program, fs);
    gl!.linkProgram(program);
    const uniforms: Record<string, WebGLUniformLocation> = {};
    const count = gl!.getProgramParameter(program, gl!.ACTIVE_UNIFORMS);
    for (let i = 0; i < count; i++) {
      const info = gl!.getActiveUniform(program, i)!;
      const name = info.name.replace(/\[0\]$/, "");
      uniforms[name] = gl!.getUniformLocation(program, info.name)!;
    }
    return { program, uniforms, shaders: [vs, fs] };
  }

  const fieldPass = link(FIELD_FRAG);
  const brightPass = link(BRIGHT_FRAG);
  const downPass = link(KAWASE_DOWN_FRAG);
  const upPass = link(KAWASE_UP_FRAG);
  const compositePass = link(COMPOSITE_FRAG);

  const quad = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, quad);
  gl.bufferData(
    gl.ARRAY_BUFFER,
    new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
    gl.STATIC_DRAW,
  );
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

  function makeTexture(): WebGLTexture {
    const texture = gl!.createTexture()!;
    gl!.bindTexture(gl!.TEXTURE_2D, texture);
    gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_MIN_FILTER, gl!.LINEAR);
    gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_MAG_FILTER, gl!.LINEAR);
    gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_WRAP_S, gl!.CLAMP_TO_EDGE);
    gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_WRAP_T, gl!.CLAMP_TO_EDGE);
    return texture;
  }

  const contentTexture = makeTexture();
  gl.texImage2D(
    gl.TEXTURE_2D,
    0,
    gl.RGBA,
    1,
    1,
    0,
    gl.RGBA,
    gl.UNSIGNED_BYTE,
    new Uint8Array([0, 0, 0, 0]),
  );

  interface Target {
    texture: WebGLTexture;
    emissionTexture: WebGLTexture | null;
    framebuffer: WebGLFramebuffer;
    width: number;
    height: number;
    float: boolean;
  }

  function allocPixels(width: number, height: number, float: boolean) {
    if (float && hdr) {
      gl!.texImage2D(
        gl!.TEXTURE_2D,
        0,
        gl!.RGBA16F,
        width,
        height,
        0,
        gl!.RGBA,
        gl!.HALF_FLOAT,
        null,
      );
    } else {
      gl!.texImage2D(
        gl!.TEXTURE_2D,
        0,
        gl!.RGBA,
        width,
        height,
        0,
        gl!.RGBA,
        gl!.UNSIGNED_BYTE,
        null,
      );
    }
  }

  function makeTarget(
    width: number,
    height: number,
    emission = false,
    float = false,
  ): Target {
    const texture = makeTexture();
    allocPixels(width, height, float);
    let emissionTexture: WebGLTexture | null = null;
    if (emission) {
      emissionTexture = makeTexture();
      allocPixels(width, height, true);
    }
    const framebuffer = gl!.createFramebuffer()!;
    gl!.bindFramebuffer(gl!.FRAMEBUFFER, framebuffer);
    gl!.framebufferTexture2D(
      gl!.FRAMEBUFFER,
      gl!.COLOR_ATTACHMENT0,
      gl!.TEXTURE_2D,
      texture,
      0,
    );
    if (emissionTexture) {
      gl!.framebufferTexture2D(
        gl!.FRAMEBUFFER,
        gl!.COLOR_ATTACHMENT1,
        gl!.TEXTURE_2D,
        emissionTexture,
        0,
      );
      gl!.drawBuffers([gl!.COLOR_ATTACHMENT0, gl!.COLOR_ATTACHMENT1]);
    }
    gl!.bindFramebuffer(gl!.FRAMEBUFFER, null);
    return { texture, emissionTexture, framebuffer, width, height, float };
  }

  function resizeTarget(target: Target, width: number, height: number) {
    if (target.width === width && target.height === height) return;
    target.width = width;
    target.height = height;
    gl!.bindTexture(gl!.TEXTURE_2D, target.texture);
    allocPixels(width, height, target.float);
    if (target.emissionTexture) {
      gl!.bindTexture(gl!.TEXTURE_2D, target.emissionTexture);
      allocPixels(width, height, true);
    }
  }

  const MIPS = 4;
  const sceneTarget = makeTarget(2, 2, true);
  const brightTarget = makeTarget(2, 2, false, true);
  const downTargets: Target[] = [];
  const upTargets: Target[] = [];
  for (let i = 0; i < MIPS; i++) {
    downTargets.push(makeTarget(2, 2, false, true));
    upTargets.push(makeTarget(2, 2, false, true));
  }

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

  let dpr = 1;

  function syncCanvasSize() {
    dpr = getCanvasPixelRatio(output, gl!);
    const width = Math.max(1, Math.round(output.clientWidth * dpr));
    const height = Math.max(1, Math.round(output.clientHeight * dpr));
    if (output.width !== width || output.height !== height) {
      output.width = width;
      output.height = height;
    }
    resizeTarget(sceneTarget, width, height);
    let bw = Math.max(1, width >> 1);
    let bh = Math.max(1, height >> 1);
    resizeTarget(brightTarget, bw, bh);
    for (let i = 0; i < MIPS; i++) {
      bw = Math.max(1, bw >> 1);
      bh = Math.max(1, bh >> 1);
      resizeTarget(downTargets[i], bw, bh);
    }
    for (let i = MIPS - 1; i >= 0; i--) {
      const up =
        i === 0
          ? { width: brightTarget.width, height: brightTarget.height }
          : downTargets[i - 1];
      resizeTarget(upTargets[i], up.width, up.height);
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
  }

  syncBacking();
  syncCanvasSize();

  function pageMode() {
    return htmlInCanvas && config.layer === "page";
  }

  /* outside page mode the capture stays on the source canvas, so switching
     layer on a live instance never blanks the content */
  function uploadContent() {
    if (!htmlInCanvas || !contentDirty) return;
    contentDirty = false;
    if (!pageMode()) return;
    gl!.bindTexture(gl!.TEXTURE_2D, contentTexture);
    gl!.texImage2D(
      gl!.TEXTURE_2D,
      0,
      gl!.RGBA,
      gl!.RGBA,
      gl!.UNSIGNED_BYTE,
      source!,
    );
    sourceCtx!.clearRect(0, 0, source!.width, source!.height);
  }

  function drawQuad() {
    gl!.drawArrays(gl!.TRIANGLE_STRIP, 0, 4);
  }

  function bindTargetTexture(unit: number, texture: WebGLTexture) {
    gl!.activeTexture(gl!.TEXTURE0 + unit);
    gl!.bindTexture(gl!.TEXTURE_2D, texture);
  }

  function rippleDuration() {
    return 1.8 / clamp(config.rippleSpeed, 0.2, 4);
  }

  let time = 3.7;
  let clock = 10;

  function render() {
    uploadContent();
    const width = output.width;
    const height = output.height;
    const [r, g, b] = config.color;

    gl!.bindFramebuffer(gl!.FRAMEBUFFER, sceneTarget.framebuffer);
    gl!.viewport(0, 0, width, height);
    gl!.useProgram(fieldPass.program);
    const fu = fieldPass.uniforms;
    bindTargetTexture(0, contentTexture);
    gl!.uniform1i(fu.uContent, 0);
    gl!.uniform1f(fu.uHasContent, pageMode() ? 1 : 0);
    gl!.uniform2f(fu.uResolution, width, height);
    gl!.uniform1f(fu.uDpr, dpr);
    gl!.uniform1f(fu.uTime, time);
    gl!.uniform1f(fu.uClock, clock);
    gl!.uniform1f(fu.uShape, SHAPE_INDEX[config.shape] ?? 0);
    gl!.uniform3f(fu.uColor, r, g, b);
    gl!.uniform1f(fu.uIntensity, clamp(config.intensity, 0, 1));
    gl!.uniform1f(
      fu.uCellPx,
      Math.min(width, height) / clamp(config.cellScale, 4, 80),
    );
    gl!.uniform1f(fu.uVignette, clamp(config.vignette, 0, 1));
    gl!.uniform1f(fu.uLattice, clamp(config.lattice, 0, 1));
    gl!.uniform1f(fu.uFlow, clamp(config.flow, 0, 1));
    gl!.uniform1f(fu.uFlicker, clamp(config.flicker, 0, 1));
    gl!.uniform1f(fu.uEdgeGlow, clamp(config.edgeGlow, 0, 1));
    gl!.uniform3f(
      fu.uMouse,
      mouseX * dpr,
      height - mouseY * dpr,
      mouseFade,
    );
    gl!.uniform3fv(fu.uTrail, trail);
    gl!.uniform1f(fu.uCharge, clamp(config.charge, 0, 1));
    gl!.uniform1f(
      fu.uChargeRadius,
      clamp(config.chargeRadius, 40, 600) * dpr,
    );
    gl!.uniform2fv(fu.uHitPos, hitPos);
    gl!.uniform1fv(fu.uHitTime, hitTime);
    gl!.uniform1f(fu.uRipple, clamp(config.ripple, 0, 1));
    gl!.uniform1f(fu.uRippleDuration, rippleDuration());
    gl!.uniform1f(fu.uRippleReach, Math.hypot(width, height) * 0.42);
    gl!.uniform1f(fu.uRefraction, clamp(config.refraction, 0, 1) * 34 * dpr);
    gl!.uniform1f(fu.uAberration, clamp(config.aberration, 0, 1));
    gl!.uniform1f(fu.uReveal, clamp(config.reveal, 0, 1));
    gl!.uniform1f(fu.uLight, pageLight);
    gl!.uniform1f(
      fu.uScroll,
      (content ? content.scrollTop : 0) * dpr * PARALLAX,
    );
    drawQuad();

    const bloomOn = config.bloom > 0.001;
    if (bloomOn) {
      gl!.bindFramebuffer(gl!.FRAMEBUFFER, brightTarget.framebuffer);
      gl!.viewport(0, 0, brightTarget.width, brightTarget.height);
      gl!.useProgram(brightPass.program);
      bindTargetTexture(0, sceneTarget.emissionTexture!);
      gl!.uniform1i(brightPass.uniforms.uScene, 0);
      gl!.uniform1f(brightPass.uniforms.uThreshold, 0.2);
      drawQuad();

      let src: Target = brightTarget;
      for (let i = 0; i < MIPS; i++) {
        gl!.bindFramebuffer(gl!.FRAMEBUFFER, downTargets[i].framebuffer);
        gl!.viewport(0, 0, downTargets[i].width, downTargets[i].height);
        gl!.useProgram(downPass.program);
        bindTargetTexture(0, src.texture);
        gl!.uniform1i(downPass.uniforms.uScene, 0);
        gl!.uniform2f(
          downPass.uniforms.uTexel,
          0.5 / src.width,
          0.5 / src.height,
        );
        drawQuad();
        src = downTargets[i];
      }
      for (let i = MIPS - 1; i >= 0; i--) {
        const base = i === 0 ? brightTarget : downTargets[i - 1];
        gl!.bindFramebuffer(gl!.FRAMEBUFFER, upTargets[i].framebuffer);
        gl!.viewport(0, 0, upTargets[i].width, upTargets[i].height);
        gl!.useProgram(upPass.program);
        bindTargetTexture(0, src.texture);
        gl!.uniform1i(upPass.uniforms.uScene, 0);
        bindTargetTexture(1, base.texture);
        gl!.uniform1i(upPass.uniforms.uBase, 1);
        gl!.uniform2f(upPass.uniforms.uTexel, 1 / src.width, 1 / src.height);
        drawQuad();
        src = upTargets[i];
      }
    }

    gl!.bindFramebuffer(gl!.FRAMEBUFFER, null);
    gl!.viewport(0, 0, width, height);
    gl!.useProgram(compositePass.program);
    const cu = compositePass.uniforms;
    bindTargetTexture(0, sceneTarget.texture);
    gl!.uniform1i(cu.uScene, 0);
    bindTargetTexture(1, bloomOn ? upTargets[0].texture : sceneTarget.texture);
    gl!.uniform1i(cu.uBloom, 1);
    gl!.uniform1f(
      cu.uBloomStrength,
      bloomOn ? clamp(config.bloom, 0, 1) * 1.6 : 0,
    );
    gl!.uniform3f(cu.uColor, r, g, b);
    gl!.uniform1f(cu.uLight, pageLight);
    drawQuad();
  }

  let raf = 0;
  let lastTime = performance.now();
  let lastDraw = 0;
  let lastInput = -999;
  let destroyed = false;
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
      gl!.deleteTexture(contentTexture);
      gl!.deleteTexture(sceneTarget.texture);
      if (sceneTarget.emissionTexture)
        gl!.deleteTexture(sceneTarget.emissionTexture);
      gl!.deleteFramebuffer(sceneTarget.framebuffer);
      gl!.deleteTexture(brightTarget.texture);
      gl!.deleteFramebuffer(brightTarget.framebuffer);
      for (const target of [...downTargets, ...upTargets]) {
        gl!.deleteTexture(target.texture);
        gl!.deleteFramebuffer(target.framebuffer);
      }
      for (const pass of [
        fieldPass,
        brightPass,
        downPass,
        upPass,
        compositePass,
      ]) {
        gl!.deleteProgram(pass.program);
        for (const shader of pass.shaders) gl!.deleteShader(shader);
      }
      gl!.deleteBuffer(quad);
      if (htmlInCanvas) paintable!.onpaint = null;
    },
  };
}
