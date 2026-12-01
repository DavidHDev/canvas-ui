/** @jsxImportSource solid-js */

import {
  createEffect,
  onCleanup,
  onMount,
  splitProps,
  untrack,
  type JSX,
} from "solid-js";

import {
  createParticleSelect,
  type ParticleSelectInstance,
  type ParticleSelectItem,
  type ParticleSelectOptions,
  type ParticleSelectSide,
} from "./ParticleSelectVanilla";

export interface ParticleSelectProps extends ParticleSelectOptions {
  class?: string;
  style?: JSX.CSSProperties;
}

export function ParticleSelect(props: ParticleSelectProps) {
  const [local, options] = splitProps(props, ["class", "style"]);
  let rootEl!: HTMLDivElement;
  let instance: ParticleSelectInstance | null = null;

  onMount(() => {
    instance = createParticleSelect(
      { root: rootEl },
      untrack(() => ({ ...options })),
    );
    onCleanup(() => {
      instance?.destroy();
      instance = null;
    });
  });

  createEffect(() => {
    const next = { ...options };
    instance?.setOptions(next);
  });

  return (
    <div
      ref={rootEl}
      class={local.class}
      style={{
        display: "inline-block",
        "vertical-align": "middle",
        "min-height": "40px",
        ...local.style,
      }}
    />
  );
}

export type {
  ParticleSelectInstance,
  ParticleSelectItem,
  ParticleSelectOptions,
  ParticleSelectSide,
};

export default ParticleSelect;
