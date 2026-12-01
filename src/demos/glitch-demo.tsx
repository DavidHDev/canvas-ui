"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useTheme } from "next-themes";

import {
  color,
  custom,
  hexToRgb,
  presets,
  radio,
  scrub,
} from "@/components/demos/control-schema";
import { DemoControls } from "@/components/demos/demo-controls";
import { StageHint } from "@/components/demos/demo-stage";
import { useDemoSurface, type DemoProps } from "@/components/demos/demo-surface";
import { SegmentedRow } from "@/components/demos/segmented-row";
import { useDemoControls } from "@/hooks/use-demo-controls";
import { Glitch } from "@/components/docs/live/Glitch";
import { DocsScene, PageDemoPhoto } from "@/demos/scenes";
import { photoUrl } from "@/lib/demo-photo";
import {
  GLITCH_PRESETS,
  type GlitchPreset,
  type GlitchTrigger,
} from "@/lib/Glitch/GlitchVanilla";

type Source = "page" | "image" | "video";

const SOURCES = [
  { id: "page", label: "Page" },
  { id: "image", label: "Image" },
  { id: "video", label: "Video" },
] as const;

const onTimer = (values: Record<string, unknown>) => values.trigger === "auto";
const onPage = (values: Record<string, unknown>) => values.source === "page";

const CONTROLS = {
  preset: custom<GlitchPreset>("signal", { group: "Bursts" }),
  source: custom<Source>("page", { group: "Bursts" }),
  trigger: radio<GlitchTrigger>(
    "Trigger",
    "auto",
    [
      { value: "auto", label: "Timer" },
      { value: "hover", label: "Hover" },
      { value: "click", label: "Click" },
      { value: "scroll", label: "Scroll" },
    ],
    { group: "Bursts" },
  ),
  intensity: scrub("Intensity", 1, { min: 0, max: 2, step: 0.05, group: "Bursts" }),
  interval: scrub("Every (s)", 3, {
    min: 0,
    max: 8,
    step: 0.25,
    group: "Bursts",
    when: onTimer,
  }),
  duration: scrub("Burst length (s)", 0.4, { min: 0.1, max: 2, step: 0.05, group: "Bursts" }),
  radius: scrub("Cursor reach", 0, {
    min: 0,
    max: 400,
    step: 10,
    decimals: 0,
    group: "Bursts",
  }),
  legibility: scrub("Text protection", 0.8, {
    min: 0,
    max: 1,
    step: 0.05,
    group: "Bursts",
    when: onPage,
  }),
  rate: scrub("Changes per second", 24, {
    min: 2,
    max: 60,
    step: 1,
    decimals: 0,
    group: "Bursts",
    advanced: true,
  }),
  shift: scrub("Tear distance", 30, {
    min: 0,
    max: 120,
    step: 2,
    decimals: 0,
    group: "Displace",
  }),
  blocks: scrub("Block jumps", 0.5, { min: 0, max: 1, step: 0.02, group: "Displace" }),
  wave: scrub("Wobble", 0, { min: 0, max: 40, step: 1, decimals: 0, group: "Displace" }),
  roll: scrub("Vertical roll", 0, { min: 0, max: 1, step: 0.05, group: "Displace" }),
  jitter: scrub("Line shake", 0, {
    min: 0,
    max: 8,
    step: 0.25,
    group: "Displace",
  }),
  slices: scrub("Slices", 24, {
    min: 4,
    max: 80,
    step: 1,
    decimals: 0,
    group: "Displace",
    advanced: true,
  }),
  angle: scrub("Tear angle", 0, {
    min: 0,
    max: 180,
    step: 5,
    decimals: 0,
    group: "Displace",
    advanced: true,
  }),
  blockSize: scrub("Block size", 64, {
    min: 16,
    max: 160,
    step: 4,
    decimals: 0,
    group: "Displace",
    advanced: true,
  }),
  smear: scrub("Pixel stretch", 0, { min: 0, max: 1, step: 0.02, group: "Destroy" }),
  pixelate: scrub("Mosaic", 0, { min: 0, max: 1, step: 0.02, group: "Destroy" }),
  mosh: scrub("Datamosh", 0, { min: 0, max: 1, step: 0.02, group: "Destroy" }),
  corrupt: scrub("Color corruption", 0, { min: 0, max: 1, step: 0.02, group: "Destroy" }),
  bars: scrub("Dropout bars", 0, { min: 0, max: 1, step: 0.02, group: "Destroy" }),
  pixelSize: scrub("Mosaic cell", 10, {
    min: 3,
    max: 40,
    step: 1,
    decimals: 0,
    group: "Destroy",
    advanced: true,
  }),
  rgbShift: scrub("Color split", 4, {
    min: 0,
    max: 20,
    step: 0.5,
    decimals: 1,
    group: "Signal",
  }),
  colorA: color("Split color A", "#ff0000", { group: "Signal" }),
  colorB: color("Split color B", "#0000ff", { group: "Signal" }),
  noise: scrub("Noise", 0.35, { min: 0, max: 1, step: 0.02, group: "Signal" }),
  scanlines: scrub("Scanlines", 0, { min: 0, max: 1, step: 0.02, group: "Signal" }),
  flicker: scrub("Flicker", 0, { min: 0, max: 1, step: 0.02, group: "Signal" }),
  rgbAngle: scrub("Split angle", 0, {
    min: 0,
    max: 360,
    step: 5,
    decimals: 0,
    group: "Signal",
    advanced: true,
  }),
};

function toHex(rgb: readonly number[]) {
  return `#${rgb
    .map((channel) =>
      Math.round(Math.min(Math.max(channel, 0), 1) * 255)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;
}

function look(preset: GlitchPreset) {
  const picked: Record<string, number | string> = { preset };
  for (const [key, value] of Object.entries(GLITCH_PRESETS[preset])) {
    if (!(key in CONTROLS)) continue;
    picked[key] = Array.isArray(value) ? toHex(value as number[]) : (value as number | string);
  }
  return picked;
}

const PRESETS = presets(CONTROLS, [
  { label: "Subtle", values: look("subtle") },
  { label: "Static", values: look("static") },
  { label: "Datamosh", values: look("datamosh") },
  { label: "Stretch", values: look("stretch") },
  { label: "Mosaic", values: look("mosaic") },
  { label: "Corrupt", values: look("corrupt") },
  { label: "Lost sync", values: look("sync") },
  { label: "Split", values: look("split") },
  { label: "Meltdown", values: look("meltdown") },
  {
    label: "Cursor",
    values: { trigger: "hover", radius: 170, intensity: 1.3, duration: 0.5, corrupt: 0.3 },
  },
]);

const VIDEO = {
  light: "/assets/fallback-hero-light.mp4",
  dark: "/assets/fallback-hero-dark.mp4",
} as const;

function useGlitchProps() {
  const { resolvedTheme } = useTheme();
  const controls = useDemoControls(CONTROLS);
  const tone = resolvedTheme === "dark" ? "dark" : "light";
  const { source, colorA, colorB, preset, ...values } = controls.values;
  const media = source === "image" ? photoUrl(0, tone, 1600) : VIDEO[tone];
  const props = {
    ...values,
    preset: preset as GlitchPreset,
    colorA: hexToRgb(colorA),
    colorB: hexToRgb(colorB),
  };
  return { controls, source: source as Source, media, props };
}

const TRIGGER_HINTS: Partial<Record<GlitchTrigger, { gesture: "move" | "click" | "scroll"; label: string; touchLabel: string }>> = {
  hover: {
    gesture: "move",
    label: "Move your cursor to glitch",
    touchLabel: "Drag to glitch",
  },
  click: { gesture: "click", label: "Click to glitch", touchLabel: "Tap to glitch" },
  scroll: {
    gesture: "scroll",
    label: "Scroll to glitch",
    touchLabel: "Swipe to glitch",
  },
};

export function GlitchDemo({ children }: DemoProps) {
  const { controls, source, media, props } = useGlitchProps();
  const surface = useDemoSurface(
    children,
    <DocsScene slug="glitch" photo={0} />,
  );
  const hint = TRIGGER_HINTS[props.trigger];
  const scrollTop = useRef(0);

  useEffect(() => {
    if (!surface.page) return;
    const remember = (event: Event) => {
      const target = event.target;
      if (target instanceof HTMLElement && target.querySelector(":scope > [data-page-demo]")) {
        scrollTop.current = target.scrollTop;
      }
    };
    window.addEventListener("scroll", remember, { capture: true, passive: true });
    return () => window.removeEventListener("scroll", remember, true);
  }, [surface.page]);

  useLayoutEffect(() => {
    if (!surface.page) return;
    const scroller = document.querySelector("[data-page-demo]")?.parentElement;
    if (scroller) scroller.scrollTop = scrollTop.current;
  }, [surface.page, source]);

  const stage =
    source === "page" ? (
      <Glitch {...props} {...surface.props} />
    ) : surface.page ? (
      <div className={surface.props.className} style={surface.props.style}>
        <div className="relative h-full w-full overflow-auto">
          {surface.props.children}
        </div>
      </div>
    ) : (
      <Glitch
        {...props}
        src={media}
        className={surface.props.className}
        style={surface.props.style}
      />
    );

  return (
    <>
      {stage}
      {hint ? <StageHint key={props.trigger} {...hint} /> : null}
      <DemoControls
        title="Glitch controls"
        controls={controls}
        presets={PRESETS}
        snippet={{
          component: "Glitch",
          props: source === "page" ? props : { src: media, ...props },
        }}
        rows={{
          source: (
            <SegmentedRow
              label="Source"
              options={SOURCES}
              value={source}
              onValueChange={(next) => controls.setValue("source", next)}
              className="w-fit max-w-full"
            />
          ),
        }}
      />
    </>
  );
}

export function GlitchMediaFigure() {
  const { source, media, props } = useGlitchProps();
  const frameRef = useRef<HTMLElement>(null);
  const [nested, setNested] = useState(false);

  useLayoutEffect(() => {
    setNested(Boolean(frameRef.current?.closest("canvas[layoutsubtree]")));
  }, [source]);

  if (source === "page" || nested) {
    return (
      <div ref={frameRef as React.RefObject<HTMLDivElement>}>
        <PageDemoPhoto photo={0} />
      </div>
    );
  }
  return (
    <figure ref={frameRef} className="frame mt-8 overflow-hidden">
      <Glitch
        key={media}
        {...props}
        src={media}
        className="aspect-[16/9] w-full overflow-hidden rounded-control"
      />
    </figure>
  );
}
