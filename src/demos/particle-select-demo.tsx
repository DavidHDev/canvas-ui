"use client";

import { useEffect, useRef, useState } from "react";

import {
  color,
  presets,
  radio,
  scrub,
  toggle,
  type SchemaValues,
} from "@/components/demos/control-schema";
import { DemoControls } from "@/components/demos/demo-controls";
import { StageHint, useStageAutoplay } from "@/components/demos/demo-stage";
import { useDemoControls } from "@/hooks/use-demo-controls";
import { ParticleSelect } from "@/components/docs/live/ParticleSelect";

export const PARTICLE_SELECT_FRAMEWORKS = [
  { value: "react", label: "React", color: "#58c4dc" },
  { value: "vue", label: "Vue", color: "#42b883" },
  { value: "svelte", label: "Svelte", color: "#ff3e00" },
  { value: "solid", label: "Solid", color: "#446b9e" },
  { value: "preact", label: "Preact", color: "#673ab8" },
  { value: "vanilla", label: "Vanilla", color: "#e8c547" },
];

export const PARTICLE_SELECT_CONTROLS = {
  mode: radio(
    "Mode",
    "particle",
    [
      { value: "particle", label: "Particle" },
      { value: "dither", label: "Dither" },
      { value: "ascii", label: "ASCII" },
    ],
    { group: "Particles" },
  ),
  particleSize: scrub("Particle size", 4, {
    min: 2,
    max: 10,
    step: 1,
    decimals: 0,
    group: "Particles",
  }),
  spread: scrub("Spread", 0.5, { min: 0, max: 1, step: 0.05, group: "Particles" }),
  turbulence: scrub("Swirl", 0.5, { min: 0, max: 1, step: 0.05, group: "Particles" }),
  shade: scrub("Shade", 0.5, { min: 0, max: 1, step: 0.05, group: "Particles" }),
  speed: scrub("Speed", 1, { min: 0.25, max: 2.5, step: 0.05, group: "Particles" }),
  palette: radio(
    "Colors",
    "items",
    [
      { value: "items", label: "Per item" },
      { value: "single", label: "Single" },
    ],
    { group: "Menu" },
  ),
  color: color("Color", "#6366f1", {
    group: "Menu",
    when: (values) => values.palette === "single",
  }),
  swatches: toggle("Color dots", true, { group: "Menu" }),
  shape: radio(
    "Shape",
    "rounded",
    [
      { value: "rounded", label: "Rounded" },
      { value: "pill", label: "Pill" },
    ],
    { group: "Menu" },
  ),
};

export const PARTICLE_SELECT_PRESETS = presets(PARTICLE_SELECT_CONTROLS, [
  { label: "Fine", values: { particleSize: 2, spread: 0.35, turbulence: 0.3 } },
  { label: "Chunky", values: { particleSize: 7, shade: 0.75, spread: 0.6 } },
  { label: "Storm", values: { spread: 1, turbulence: 1, speed: 0.8 } },
  { label: "Calm", values: { spread: 0.15, turbulence: 0.1, speed: 1.25 } },
  { label: "1-bit", values: { mode: "dither" } },
  { label: "Terminal", values: { mode: "ascii", palette: "single", color: "#4ade80" } },
]);

/* opens the select and picks the next framework while nobody is around:
   it waits while the pointer is over the preview frame (stage and controls)
   or focus is inside it, and stops for good once someone clicks or types */
function useParticleSelectAutoplay(stageRef: React.RefObject<HTMLDivElement | null>) {
  const [touched, setTouched] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const stepRef = useRef(0);

  useEffect(() => {
    const root = stageRef.current;
    if (!root) return;
    const area =
      root.closest<HTMLElement>("[data-demo-stage]") ??
      root.closest<HTMLElement>("[data-demo-body]") ??
      root;
    const stop = (event: Event) => {
      if (event.isTrusted) setTouched(true);
    };
    const enter = (event: PointerEvent) => {
      if (event.isTrusted && event.pointerType !== "touch") setHovered(true);
    };
    const leave = (event: PointerEvent) => {
      if (event.isTrusted) setHovered(false);
    };
    const focusIn = () => setFocused(true);
    const focusOut = (event: FocusEvent) => {
      if (!area.contains(event.relatedTarget as Node | null)) setFocused(false);
    };
    setHovered(area.matches(":hover"));
    area.addEventListener("pointerenter", enter);
    area.addEventListener("pointerleave", leave);
    area.addEventListener("focusin", focusIn);
    area.addEventListener("focusout", focusOut);
    root.addEventListener("pointerdown", stop, { capture: true });
    root.addEventListener("keydown", stop, { capture: true });
    return () => {
      area.removeEventListener("pointerenter", enter);
      area.removeEventListener("pointerleave", leave);
      area.removeEventListener("focusin", focusIn);
      area.removeEventListener("focusout", focusOut);
      root.removeEventListener("pointerdown", stop, { capture: true });
      root.removeEventListener("keydown", stop, { capture: true });
    };
  }, [stageRef]);

  useStageAutoplay(
    () => {
      const root = stageRef.current;
      const trigger = root?.querySelector<HTMLButtonElement>(".cui-ps-trigger");
      if (!root || !trigger) return;
      const open = trigger.getAttribute("aria-expanded") === "true";
      if (stepRef.current++ % 2 === 0) {
        if (!open) trigger.click();
        return;
      }
      const options = root.querySelectorAll<HTMLElement>(".cui-ps-option");
      const current = Array.from(options).findIndex(
        (option) => option.getAttribute("aria-selected") === "true",
      );
      options[(current + 1) % options.length]?.click();
    },
    1700,
    !touched && !hovered && !focused,
  );
}

export function particleSelectProps(
  values: SchemaValues<typeof PARTICLE_SELECT_CONTROLS>,
) {
  const { palette, color: single, shape, ...rest } = values;
  const items =
    palette === "single"
      ? PARTICLE_SELECT_FRAMEWORKS.map(({ value, label }) => ({ value, label }))
      : PARTICLE_SELECT_FRAMEWORKS;
  return {
    label: "Framework",
    items,
    ...rest,
    ...(palette === "single" ? { color: single } : {}),
    ...(shape === "pill"
      ? { style: { "--ps-radius": "999px" } as React.CSSProperties }
      : {}),
  };
}

export function ParticleSelectDemo() {
  const controls = useDemoControls(PARTICLE_SELECT_CONTROLS);
  const stageRef = useRef<HTMLDivElement>(null);
  useParticleSelectAutoplay(stageRef);
  const props = particleSelectProps(controls.values);

  return (
    <>
      <div
        ref={stageRef}
        className="absolute inset-0 flex items-center justify-center bg-background px-6 pb-10 sm:pb-0"
      >
        <ParticleSelect
          {...props}
          defaultValue="react"
          side="bottom"
          className="w-[min(260px,100%)]"
        />
      </div>
      <StageHint
        gesture="click"
        label="Pick a framework"
        touchLabel="Tap to pick a framework"
        autopilot={false}
      />
      <DemoControls
        title="Particle Select controls"
        controls={controls}
        presets={PARTICLE_SELECT_PRESETS}
        snippet={{
          component: "ParticleSelect",
          props: { ...props, defaultValue: "react" },
          selfClosing: true,
        }}
      />
    </>
  );
}
