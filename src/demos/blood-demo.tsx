"use client";

import { useCallback, useEffect, useMemo, useRef } from "react";

import {
  presets,
  radio,
  scrub,
  toggle,
  type CustomControl,
} from "@/components/demos/control-schema";
import { DemoControls } from "@/components/demos/demo-controls";
import { StageHint } from "@/components/demos/demo-stage";
import { useDemoSurface, type DemoProps } from "@/components/demos/demo-surface";
import { useDemoControls } from "@/hooks/use-demo-controls";
import { Blood } from "@/components/docs/live/Blood";
import type { BloodInstance } from "@/lib/Blood/BloodVanilla";
import { DocsScene } from "@/demos/scenes";

const BLOOD_TINTS = {
  blood: undefined,
  ichor: "#0c0709",
  acid: "#4be03a",
  royal: "#1f35d6",
  honey: "#e39a12",
} satisfies Record<string, string | undefined>;

const BLOOD_ACTIONS: CustomControl<string> & { group: string } = {
  kind: "custom",
  defaultValue: "",
  group: "Try it",
};

const BLOOD_CONTROLS = {
  actions: BLOOD_ACTIONS,
  bleeding: toggle("Bleeding", true, { group: "Try it" }),
  hold: scrub("Hold to bleed", 260, { min: 0, max: 600, step: 10, decimals: 0, group: "Try it" }),
  splatter: scrub("Click splatter", 0.6, { min: 0, max: 1, step: 0.05, group: "Try it" }),
  cut: scrub("Drag to cut", 0, { min: 0, max: 1, step: 0.05, group: "Try it" }),
  smear: scrub("Cursor smear", 0.6, { min: 0, max: 1, step: 0.05, group: "Try it" }),
  tint: radio(
    "Color",
    "blood",
    [
      { value: "blood", label: "Blood" },
      { value: "ichor", label: "Ichor" },
      { value: "acid", label: "Acid" },
      { value: "royal", label: "Royal" },
      { value: "honey", label: "Honey" },
    ],
    { group: "Blood" },
  ),
  images: scrub("From pictures", 1, { min: 0, max: 3, step: 0.1, group: "Blood" }),
  text: scrub("From headings", 1.4, { min: 0, max: 6, step: 0.1, decimals: 1, group: "Blood" }),
  level: scrub("Pool", 0, { min: 0, max: 1, step: 0.02, group: "Blood" }),
  pulse: scrub("Heartbeat", 0, { min: 0, max: 1, step: 0.05, group: "Blood" }),
  bpm: scrub("Heart rate", 66, {
    min: 40,
    max: 180,
    step: 1,
    decimals: 0,
    group: "Blood",
    when: (values) => Number(values.pulse) > 0,
  }),
  warp: scrub("Page warp", 0.5, {
    min: 0,
    max: 1,
    step: 0.05,
    group: "Blood",
    when: (values) => Number(values.pulse) > 0,
  }),
  damage: scrub("Damage", 0, { min: 0, max: 1, step: 0.05, group: "Blood" }),
  surface: radio(
    "On scroll",
    "page",
    [
      { value: "page", label: "Moves with the page" },
      { value: "screen", label: "Stays on screen" },
    ],
    { group: "Flow" },
  ),
  direction: radio(
    "Flow",
    "0",
    [
      { value: "0", label: "Down" },
      { value: "180", label: "Up" },
      { value: "90", label: "Left" },
      { value: "270", label: "Right" },
    ],
    { group: "Flow" },
  ),
  viscosity: scrub("Thickness", 0.5, { min: 0, max: 1, step: 0.05, group: "Flow" }),
  tension: scrub("Drop size", 0.5, { min: 0, max: 1, step: 0.05, group: "Flow" }),
  gravity: scrub("Gravity", 1, { min: 0, max: 2, step: 0.05, group: "Flow" }),
  spread: scrub("Spreads at", 620, { min: 80, max: 2000, step: 20, decimals: 0, group: "Flow" }),
  speed: scrub("Speed", 1, { min: 0.2, max: 2, step: 0.05, group: "Flow" }),
  linger: scrub("Stays for", 6, { min: 0, max: 30, step: 1, decimals: 0, group: "Healing" }),
  heal: scrub("Heals in", 2.6, { min: 0.5, max: 8, step: 0.1, decimals: 1, group: "Healing" }),
  grain: scrub("Grain", 0.4, { min: 0, max: 1, step: 0.05, group: "Film" }),
  bloom: scrub("Highlight glow", 0.5, { min: 0, max: 1, step: 0.05, group: "Film" }),
  vignette: scrub("Vignette", 0.4, { min: 0, max: 1, step: 0.05, group: "Film" }),
  density: scrub("Opacity", 0.5, { min: 0, max: 1, step: 0.05, group: "Surface", advanced: true }),
  gloss: scrub("Gloss", 1, { min: 0, max: 1, step: 0.05, group: "Surface", advanced: true }),
  relief: scrub("Relief", 0.5, { min: 0, max: 1, step: 0.05, group: "Surface", advanced: true }),
  stain: scrub("Stain", 0.6, { min: 0, max: 1, step: 0.05, group: "Surface", advanced: true }),
  mirror: scrub("Pool mirror", 1, { min: 0, max: 1, step: 0.05, group: "Surface", advanced: true }),
  follow: scrub("Light follows cursor", 0.4, {
    min: 0,
    max: 1,
    step: 0.05,
    group: "Surface",
    advanced: true,
  }),
};

const BLOOD_PRESETS = presets(BLOOD_CONTROLS, [
  { label: "Open vein", values: { bleeding: false, cut: 0.85, splatter: 0.4, linger: 12 } },
  { label: "Crime scene", values: { bleeding: false, splatter: 1, linger: 16, viscosity: 0.35 } },
  {
    label: "Critical hit",
    values: {
      bleeding: false,
      damage: 0.8,
      pulse: 0.9,
      bpm: 96,
      warp: 0.7,
      surface: "screen",
      viscosity: 0.4,
      vignette: 0.7,
    },
  },
  { label: "Black mirror", values: { level: 0.36 } },
  { label: "Heartbeat", values: { pulse: 1, bpm: 58, viscosity: 0.35 } },
  { label: "Upside down", values: { direction: "180" } },
  { label: "Ichor", values: { tint: "ichor", viscosity: 0.8, tension: 0.9, density: 1 } },
  { label: "Honey", values: { tint: "honey", viscosity: 0.85, tension: 0.9, density: 0.15 } },
]);

type BloodSpot = [x: number, y: number];
type BloodMoment = (blood: BloodInstance, at: (x: number, y: number) => BloodSpot, wait: BloodWait) => void;
type BloodWait = (ms: number, run: () => void) => void;

const bloodSlash: BloodMoment = (blood, at) => {
  const tilt = Math.random() * 0.16 - 0.08;
  const top = 0.3 + Math.random() * 0.25;
  blood.cut(
    [at(0.16, top + tilt), at(0.38, top + 0.03), at(0.6, top - 0.04), at(0.86, top - tilt)],
    { depth: 0.9 },
  );
};

const bloodClaw: BloodMoment = (blood, at, wait) => {
  for (let i = 0; i < 4; i++) {
    const x = 0.34 + i * 0.105;
    const drop = Math.abs(i - 1.4) * 0.03;
    wait(i * 45, () =>
      blood.cut(
        [
          at(x + 0.1, 0.16 + drop),
          at(x + 0.045, 0.36 + drop),
          at(x - 0.005, 0.56),
          at(x - 0.07, 0.8 - drop * 1.6),
        ],
        { depth: 0.75 + 0.25 * Math.sin(i * 1.3 + 0.8), duration: 0.24 },
      ),
    );
  }
};

const bloodScene: BloodMoment = (blood, at, wait) => {
  blood.splatter(...at(0.66, 0.3), { power: 1, angle: 200 });
  wait(260, () => blood.splatter(...at(0.86, 0.2), { power: 0.6, angle: 330 }));
  for (let i = 0; i < 9; i++) {
    const t = i / 8;
    wait(620 + i * 38, () =>
      blood.splatter(...at(0.12 + 0.62 * t, 0.62 - 0.34 * Math.sin(t * 2.6)), {
        power: 0.12 + 0.24 * Math.sin(t * Math.PI),
        angle: -40 + 80 * t,
      }),
    );
  }
  wait(1250, () => blood.splatter(...at(0.3, 0.7), { power: 0.85 }));
};

const BLOOD_MOMENTS: Record<string, BloodMoment> = {
  "Crime scene": bloodScene,
  "Open vein": bloodSlash,
};

function bloodPresetName(values: Record<string, unknown>) {
  const all = [{ label: "Default", values: {} }, ...BLOOD_PRESETS];
  return all.find((preset) =>
    Object.entries(BLOOD_CONTROLS).every(([key, control]) => {
      const wanted = (preset.values as Record<string, unknown>)[key] ?? control.defaultValue;
      return values[key] === wanted;
    }),
  )?.label;
}

function BloodActionsRow({
  run,
  flood,
  heal,
}: {
  run: (moment: BloodMoment) => void;
  flood: () => void;
  heal: () => void;
}) {
  const actions: [string, () => void][] = [
    [
      "Splatter",
      () =>
        run((blood, at) =>
          blood.splatter(...at(0.2 + Math.random() * 0.6, 0.2 + Math.random() * 0.5), {
            power: 0.5 + Math.random() * 0.5,
          }),
        ),
    ],
    ["Slash", () => run(bloodSlash)],
    ["Claw", () => run(bloodClaw)],
    ["Flood", flood],
    ["Heal", heal],
  ];
  return (
    <div className="grid grid-cols-2 gap-1.5">
      {actions.map(([label, onClick]) => (
        <button
          key={label}
          type="button"
          onClick={onClick}
          className="pressable h-8 cursor-pointer rounded-control bg-muted/60 px-3 text-[12.5px] font-medium text-foreground/90 transition-colors duration-150 ease-out hover:bg-muted/80"
        >
          {label}
        </button>
      ))}
    </div>
  );
}

export function BloodDemo({ children }: DemoProps) {
  const controls = useDemoControls(BLOOD_CONTROLS);
  const surface = useDemoSurface(children, <DocsScene slug="blood" photo={0} />);
  const frameRef = useRef<HTMLDivElement>(null);
  const bloodRef = useRef<BloodInstance | null>(null);
  const timers = useRef(new Set<number>());

  const { actions: _actions, tint, direction, ...values } = controls.values;
  void _actions;
  const props = {
    ...values,
    color: BLOOD_TINTS[tint],
    direction: Number(direction),
  };
  const presetName = useMemo(() => bloodPresetName(controls.values), [controls.values]);

  const wait = useCallback<BloodWait>((ms, run) => {
    const id = window.setTimeout(() => {
      timers.current.delete(id);
      run();
    }, ms);
    timers.current.add(id);
  }, []);

  const run = useCallback(
    (moment: BloodMoment) => {
      const blood = bloodRef.current;
      const frame = frameRef.current?.firstElementChild;
      if (!blood || !frame) return;
      const { width, height } = frame.getBoundingClientRect();
      const inset = surface.page && window.innerWidth >= 1024 ? 288 : 0;
      moment(blood, (x, y) => [inset + (width - inset) * x, height * y], wait);
    },
    [surface.page, wait],
  );

  const flood = useCallback(() => {
    void bloodRef.current?.transition(() => {}, { duration: 2.6 });
  }, []);

  const wash = useCallback(() => {
    for (const id of timers.current) window.clearTimeout(id);
    timers.current.clear();
    bloodRef.current?.clear();
  }, []);

  const { setValue } = controls;
  const heal = useCallback(() => {
    for (const id of timers.current) window.clearTimeout(id);
    timers.current.clear();
    setValue("bleeding", false);
    setValue("damage", 0);
    bloodRef.current?.heal();
  }, [setValue]);

  const shown = useRef<string | null>(null);
  useEffect(() => {
    if (!presetName || shown.current === presetName) return;
    const first = shown.current === null;
    const pending = timers.current;
    const id = window.setTimeout(() => {
      shown.current = presetName;
      if (!first) wash();
      const moment = BLOOD_MOMENTS[presetName];
      if (moment) wait(first ? 0 : 500, () => run(moment));
    }, first ? 1100 : 0);
    pending.add(id);
    return () => {
      window.clearTimeout(id);
      pending.delete(id);
    };
  }, [presetName, run, wait, wash]);

  useEffect(() => {
    const pending = timers.current;
    return () => {
      for (const id of pending) window.clearTimeout(id);
      pending.clear();
    };
  }, []);

  return (
    <>
      <div ref={frameRef} className="contents">
        <Blood
          {...props}
          {...surface.props}
          onReady={(blood) => {
            bloodRef.current = blood;
          }}
        />
      </div>
      <StageHint
        gesture="click"
        label={props.cut > 0 ? "Drag to cut, click to splatter" : "Hold to bleed, click to splatter"}
        touchLabel={props.cut > 0 ? "Drag to cut, tap to splatter" : "Hold to bleed, tap to splatter"}
      />
      <DemoControls
        title="Blood controls"
        controls={controls}
        presets={BLOOD_PRESETS}
        rows={{ actions: <BloodActionsRow run={run} flood={flood} heal={heal} /> }}
        snippet={{ component: "Blood", props }}
      />
    </>
  );
}
