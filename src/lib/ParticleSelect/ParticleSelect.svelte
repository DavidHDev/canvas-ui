<script lang="ts">
  import { onMount } from "svelte";

  import {
    createParticleSelect,
    type ParticleSelectInstance,
    type ParticleSelectOptions,
  } from "./ParticleSelectVanilla";

  interface Props extends Omit<ParticleSelectOptions, "value"> {
    value?: string | null;
    class?: string;
    style?: string;
  }

  let {
    value = $bindable(),
    class: className = "",
    style = "",
    ...options
  }: Props = $props();

  let rootEl = $state<HTMLDivElement>()!;
  let instance: ParticleSelectInstance | null = null;

  function current(): ParticleSelectOptions {
    return {
      ...options,
      value,
      onChange: (next) => {
        value = next;
        options.onChange?.(next);
      },
    };
  }

  onMount(() => {
    instance = createParticleSelect({ root: rootEl }, current());
    return () => {
      instance?.destroy();
      instance = null;
    };
  });

  $effect(() => {
    const next = current();
    instance?.setOptions(next);
  });
</script>

<div
  bind:this={rootEl}
  class={className}
  style="display: inline-block; vertical-align: middle; min-height: 40px; {style}"
></div>
