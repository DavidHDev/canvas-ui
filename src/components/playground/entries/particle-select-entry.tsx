"use client";

import { DemoControls } from "@/components/demos/demo-controls";
import { EntryPage } from "@/components/playground/entries/shared";
import { useDemoControls } from "@/hooks/use-demo-controls";
import { ParticleSelect } from "@/components/docs/live/ParticleSelect";
import {
  PARTICLE_SELECT_CONTROLS,
  PARTICLE_SELECT_PRESETS,
  particleSelectProps,
} from "@/demos/particle-select-demo";

export function ParticleSelectEntry() {
  const controls = useDemoControls(PARTICLE_SELECT_CONTROLS);
  const props = particleSelectProps(controls.values);

  return (
    <>
      <EntryPage>
        <div className="frame relative flex min-h-[calc(100svh-8rem)] items-center justify-center overflow-hidden pb-24">
          <ParticleSelect
            {...props}
            defaultValue="react"
            side="bottom"
            className="w-[min(260px,calc(100%-3rem))]"
          />
        </div>
      </EntryPage>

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
