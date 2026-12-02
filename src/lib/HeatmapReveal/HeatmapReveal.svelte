<script module lang="ts">
  declare module "svelte/elements" {
    interface HTMLCanvasAttributes {
      layoutsubtree?: string;
    }
  }
</script>

<script lang="ts">
  import { onMount, tick, untrack } from "svelte";

  import {
    createHeatmapReveal,
    supportsHtmlInCanvas,
    type HeatmapRevealInstance,
    type HeatmapRevealOptions,
  } from "./HeatmapRevealVanilla";

  interface Props extends HeatmapRevealOptions {
    class?: string;
    style?: string;
    children?: import("svelte").Snippet;
  }

  let { class: className = "", style = "", children, ...options }: Props = $props();

  let sourceEl = $state<HTMLCanvasElement | null>(null);
  let contentEl = $state<HTMLDivElement | null>(null);
  let outputEl = $state<HTMLCanvasElement>()!;
  let supported = $state(false);
  let failed = $state(false);
  let mounted = $state(false);
  let instance: HeatmapRevealInstance | null = null;

  const native = $derived(supported && !failed && (options.layer ?? "page") === "page");
  const contentStyle = untrack(
    () =>
      `display: flow-root; width: 100%;${options.fill ? " height: 100%; overflow: auto;" : ""}${options.loading ? " opacity: 0;" : ""}`,
  );
  const sourceStyle = untrack(
    () => `display: block; width: 100%;${options.fill ? " height: 100%;" : ""}`,
  );

  onMount(() => {
    supported = supportsHtmlInCanvas();
    mounted = true;
  });

  $effect(() => {
    if (!mounted) return;
    const useNative = native;
    let disposed = false;
    (async () => {
      await tick();
      if (disposed || !contentEl || !outputEl) return;
      const content = contentEl;
      instance = createHeatmapReveal(
        { source: useNative ? sourceEl : null, content, output: outputEl },
        untrack(() => ({ ...options })),
      );
      if (!instance) {
        if (useNative) failed = true;
        else content.style.opacity = "";
      }
    })();
    return () => {
      disposed = true;
      instance?.destroy();
      instance = null;
    };
  });

  $effect(() => {
    instance?.setOptions({ ...options });
  });
</script>

<div class={className} style="position: relative; isolation: isolate; {style}">
  {#if native}
    <canvas bind:this={sourceEl} layoutsubtree="true" style={sourceStyle}>
      <div bind:this={contentEl} style={contentStyle}>
        {@render children?.()}
      </div>
    </canvas>
  {:else}
    <div bind:this={contentEl} style={contentStyle}>
      {@render children?.()}
    </div>
  {/if}
  <canvas
    bind:this={outputEl}
    aria-hidden="true"
    style="position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none;"
  ></canvas>
</div>
