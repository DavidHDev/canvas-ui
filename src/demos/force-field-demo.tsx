"use client";

import {
  color,
  hexToRgb,
  presets,
  radio,
  scrub,
} from "@/components/demos/control-schema";
import { DemoControls } from "@/components/demos/demo-controls";
import { StageHint } from "@/components/demos/demo-stage";
import { useDemoSurface, type DemoProps } from "@/components/demos/demo-surface";
import { useDemoControls } from "@/hooks/use-demo-controls";
import { ForceField } from "@/components/docs/live/ForceField";
import { DocsScene } from "@/demos/scenes";

const CONTROLS = {
  layer: radio(
    "Layer",
    "page",
    [
      { value: "page", label: "Page" },
      { value: "background", label: "Behind" },
      { value: "foreground", label: "Over" },
    ],
    { group: "Field" },
  ),
  color: color("Color", "#26adff", { group: "Field" }),
  shape: radio(
    "Cells",
    "hexagon",
    [
      { value: "hexagon", label: "Hex" },
      { value: "triangle", label: "Triangle" },
      { value: "square", label: "Square" },
    ],
    { group: "Field" },
  ),
  intensity: scrub("Intensity", 0.7, { min: 0, max: 1, step: 0.05, group: "Field" }),
  vignette: scrub("Clear center", 0.85, { min: 0, max: 1, step: 0.05, group: "Field" }),
  cellScale: scrub("Cells across", 16, {
    min: 6,
    max: 60,
    step: 1,
    decimals: 0,
    group: "Field",
  }),
  lattice: scrub("Lattice", 0.4, { min: 0, max: 1, step: 0.05, group: "Energy" }),
  flow: scrub("Energy flow", 0.5, { min: 0, max: 1, step: 0.05, group: "Energy" }),
  flicker: scrub("Flicker", 0.4, { min: 0, max: 1, step: 0.05, group: "Energy" }),
  edgeGlow: scrub("Edge glow", 0.4, { min: 0, max: 1, step: 0.05, group: "Energy" }),
  charge: scrub("Cursor charge", 0.6, { min: 0, max: 1, step: 0.05, group: "Cursor" }),
  chargeRadius: scrub("Cursor reach", 140, {
    min: 40,
    max: 600,
    step: 10,
    decimals: 0,
    group: "Cursor",
    advanced: true,
  }),
  ripple: scrub("Shockwave", 0.6, { min: 0, max: 1, step: 0.05, group: "Click" }),
  rippleSpeed: scrub("Wave speed", 1, { min: 0.2, max: 3, step: 0.05, group: "Click" }),
  refraction: scrub("Page bend", 0.5, {
    min: 0,
    max: 1,
    step: 0.05,
    group: "Click",
    when: (values) => values.layer === "page",
  }),
  aberration: scrub("Color fringe", 0.3, {
    min: 0,
    max: 1,
    step: 0.05,
    group: "Click",
    advanced: true,
    when: (values) => values.layer === "page",
  }),
  bloom: scrub("Bloom", 0.5, { min: 0, max: 1, step: 0.05, group: "Energy", advanced: true }),
  speed: scrub("Speed", 1, { min: 0, max: 3, step: 0.05, group: "Energy", advanced: true }),
  reveal: scrub("Materialize", 1, { min: 0, max: 1, step: 0.01, group: "Energy", advanced: true }),
};

const PRESETS = presets(CONTROLS, [
  {
    label: "Shield",
    values: { vignette: 0.45, lattice: 0.6, flow: 0.8, edgeGlow: 0.7, intensity: 0.8 },
  },
  {
    label: "Shockwave",
    values: { ripple: 1, refraction: 1, rippleSpeed: 0.7, aberration: 0.6 },
  },
  {
    label: "Red alert",
    values: { color: "#ff4433", flicker: 0.9, flow: 0.8, edgeGlow: 0.8, rippleSpeed: 1.4 },
  },
  {
    label: "Quiet",
    values: { intensity: 0.5, lattice: 0.25, flow: 0.25, flicker: 0.15, edgeGlow: 0.2 },
  },
]);

export function ForceFieldDemo({ children }: DemoProps) {
  const controls = useDemoControls(CONTROLS);
  const surface = useDemoSurface(
    children,
    <DocsScene slug="force-field" photo={3} />,
  );

  const { color: fieldColor, ...values } = controls.values;
  const props = { ...values, color: hexToRgb(fieldColor) };
  const behind = values.layer === "background";

  return (
    <>
      <ForceField
        {...props}
        {...surface.props}
        className={[
          surface.props.className,
          behind ? "[&_[data-page-demo]]:bg-transparent" : "",
        ]
          .filter(Boolean)
          .join(" ")}
      />
      <StageHint
        gesture="click"
        label="Click to send a shockwave"
        touchLabel="Tap to send a shockwave"
      />
      <DemoControls
        title="Force Field controls"
        controls={controls}
        presets={PRESETS}
        snippet={{ component: "ForceField", props }}
      />
    </>
  );
}
