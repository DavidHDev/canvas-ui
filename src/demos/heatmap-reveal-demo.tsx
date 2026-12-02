"use client";

import { RotateCcw } from "@/components/icons";
import { useCallback, useEffect, useRef, useState } from "react";

import {
  color,
  custom,
  presets,
  radio,
  scrub,
  type SchemaValues,
} from "@/components/demos/control-schema";
import { DemoControls } from "@/components/demos/demo-controls";
import { JsxCode } from "@/components/demos/snippet-store";
import { StageHint, useStageAutoplay } from "@/components/demos/demo-stage";
import { useDemoSurface, type DemoProps } from "@/components/demos/demo-surface";
import { useDemoControls } from "@/hooks/use-demo-controls";
import { HeatmapReveal } from "@/components/docs/live/HeatmapReveal";
import { DocsScene } from "@/demos/scenes";

export const HEATMAP_REVEAL_PALETTES = {
  camera: ["#0b1238", "#1d3fd8", "#17b6f2", "#3fe58f", "#ffe14a", "#ff4a1c", "#fff2da"],
  ember: ["#120403", "#4a0d06", "#a3200b", "#f0560f", "#ffb02e", "#fff1c9"],
  night: ["#020a05", "#06331a", "#0f7a37", "#3fdc6a", "#c8ffd9"],
} as const;

export const HEATMAP_REVEAL_CONTROLS = {
  palette: radio(
    "Palette",
    "thermal",
    [
      { value: "thermal", label: "Thermal" },
      { value: "camera", label: "Camera" },
      { value: "ember", label: "Ember" },
      { value: "night", label: "Night" },
    ],
    { group: "Heat" },
  ),
  spread: scrub("Spread", 0.5, { min: 0, max: 1, step: 0.05, group: "Heat" }),
  glow: scrub("Glow", 0.6, { min: 0, max: 1, step: 0.05, group: "Heat" }),
  intensity: scrub("Intensity", 0.5, { min: 0, max: 1, step: 0.05, group: "Heat" }),
  turbulence: scrub("Drift", 0.5, { min: 0, max: 1, step: 0.05, group: "Heat" }),
  contour: scrub("Isotherms", 0, { min: 0, max: 1, step: 0.05, group: "Heat", advanced: true }),
  grain: scrub("Grain", 0.1, { min: 0, max: 1, step: 0.05, group: "Heat" }),
  background: color("Backdrop", "", {
    auto: { label: "None", swatch: "#ffffff" },
    group: "Heat",
  }),
  duration: scrub("Reveal time", 1.6, {
    min: 0.4,
    max: 3,
    step: 0.1,
    decimals: 1,
    group: "Reveal",
  }),
  speed: scrub("Speed", 1, { min: 0, max: 3, step: 0.05, group: "Reveal" }),
  layer: radio(
    "Layer",
    "page",
    [
      { value: "page", label: "Page" },
      { value: "overlay", label: "Overlay" },
    ],
    { group: "Reveal", advanced: true },
  ),
  reload: custom(0, { group: "Reveal" }),
};

export const HEATMAP_REVEAL_PRESETS = presets(HEATMAP_REVEAL_CONTROLS, [
  {
    label: "Thermal",
    values: {
      palette: "thermal",
      spread: 0.5,
      intensity: 0.5,
      turbulence: 0.5,
      contour: 0,
      grain: 0.1,
      background: "",
    },
  },
  {
    label: "Thermal camera",
    values: { palette: "camera", background: "#05081a", grain: 0.25 },
  },
  {
    label: "Ember",
    values: { palette: "ember", spread: 0.65, intensity: 0.6, grain: 0.45, background: "" },
  },
  {
    label: "Night vision",
    values: {
      palette: "night",
      spread: 0.6,
      grain: 0.7,
      background: "#020a05",
    },
  },
]);

export function heatmapRevealProps(values: SchemaValues<typeof HEATMAP_REVEAL_CONTROLS>) {
  const { palette, background, reload, ...rest } = values;
  void reload;
  return {
    ...rest,
    ...(palette === "thermal" ? {} : { colors: [...HEATMAP_REVEAL_PALETTES[palette]] }),
    ...(background ? { background } : {}),
  };
}

const HEATMAP_LOAD_TICKS = 3;
const HEATMAP_SHOW_TICKS = 5;

function useHeatmapAutoplay(stageRef: React.RefObject<HTMLDivElement | null>, cycle: boolean) {
  const [loading, setLoading] = useState(true);
  const [touched, setTouched] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const ticksRef = useRef(0);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const root = stageRef.current;
    if (!root) return;
    const area =
      root.closest<HTMLElement>("[data-demo-stage]") ??
      root.closest<HTMLElement>("[data-demo-body]") ??
      root;
    const enter = (event: PointerEvent) => {
      if (event.isTrusted && event.pointerType !== "touch") setHovered(true);
    };
    const leave = (event: PointerEvent) => {
      if (event.isTrusted) setHovered(false);
    };
    const focusIn = () => setFocused(true);
    const focusOut = (event: FocusEvent) => {
      if (!root.contains(event.relatedTarget as Node | null)) setFocused(false);
    };
    setHovered(area.matches(":hover"));
    area.addEventListener("pointerenter", enter);
    area.addEventListener("pointerleave", leave);
    root.addEventListener("focusin", focusIn);
    root.addEventListener("focusout", focusOut);
    return () => {
      area.removeEventListener("pointerenter", enter);
      area.removeEventListener("pointerleave", leave);
      root.removeEventListener("focusin", focusIn);
      root.removeEventListener("focusout", focusOut);
    };
  }, [stageRef]);

  useEffect(() => {
    timerRef.current = setTimeout(() => setLoading(false), 2600);
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  useStageAutoplay(
    () => {
      ticksRef.current += 1;
      if (loading && ticksRef.current >= HEATMAP_LOAD_TICKS) {
        ticksRef.current = 0;
        setLoading(false);
      } else if (!loading && ticksRef.current >= HEATMAP_SHOW_TICKS) {
        ticksRef.current = 0;
        setLoading(true);
      }
    },
    1000,
    cycle && !touched && !hovered && !focused,
  );

  const reload = useCallback(() => {
    setTouched(true);
    setLoading(true);
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => setLoading(false), 2400);
  }, []);

  return { loading, reload };
}

function HeatmapReloadRow({ loading, onReload }: { loading: boolean; onReload: () => void }) {
  return (
    <button
      type="button"
      onClick={onReload}
      disabled={loading}
      className="flex h-8 w-full shrink-0 cursor-pointer items-center justify-between rounded-control bg-muted/60 px-3 transition-colors duration-150 ease-out hover:bg-muted/80 disabled:cursor-default"
    >
      <span className="text-[12.5px] font-medium text-foreground/90">
        {loading ? "Loading" : "Replay the loading"}
      </span>
      <RotateCcw aria-hidden className="size-3.5 text-muted-foreground" />
    </button>
  );
}

export function HeatmapRevealDemo({ children }: DemoProps) {
  const controls = useDemoControls(HEATMAP_REVEAL_CONTROLS);
  const stageRef = useRef<HTMLDivElement>(null);
  const surface = useDemoSurface(
    children,
    <div ref={stageRef} className="h-full">
      <DocsScene slug="heatmap-reveal" photo={0} />
    </div>,
  );
  const { loading, reload } = useHeatmapAutoplay(stageRef, !surface.page);
  const props = heatmapRevealProps(controls.values);

  return (
    <>
      <HeatmapReveal {...props} {...surface.props} fill loading={loading} />
      <StageHint
        gesture="click"
        label="Replay in Controls"
        touchLabel="Replay in Controls"
        autopilot={false}
      />
      <DemoControls
        title="Heatmap Reveal controls"
        controls={controls}
        presets={HEATMAP_REVEAL_PRESETS}
        rows={{ reload: <HeatmapReloadRow loading={loading} onReload={reload} /> }}
        snippet={{
          component: "HeatmapReveal",
          props: { loading: new JsxCode("isLoading"), ...props },
        }}
      />
    </>
  );
}
