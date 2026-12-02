/** @jsxImportSource solid-js */

import {
  createEffect,
  createSignal,
  onCleanup,
  onMount,
  splitProps,
  untrack,
  type JSX,
} from "solid-js";

import {
  createHeatmapReveal,
  supportsHtmlInCanvas,
  type HeatmapRevealInstance,
  type HeatmapRevealLayer,
  type HeatmapRevealOptions,
} from "./HeatmapRevealVanilla";

declare module "solid-js" {
  namespace JSX {
    interface ExplicitAttributes {
      layoutsubtree: string;
    }
  }
}

export interface HeatmapRevealProps extends HeatmapRevealOptions {
  children?: JSX.Element;
  class?: string;
  style?: JSX.CSSProperties;
}

export function HeatmapReveal(props: HeatmapRevealProps) {
  const [local, options] = splitProps(props, ["children", "class", "style"]);
  const [mounted, setMounted] = createSignal(false);
  const [supported, setSupported] = createSignal(false);
  const [failed, setFailed] = createSignal(false);
  const startHidden = untrack(() => Boolean(options.loading));
  const native = () => supported() && !failed() && (options.layer ?? "page") === "page";
  const contentStyle = (): JSX.CSSProperties => ({
    display: "flow-root",
    width: "100%",
    height: options.fill ? "100%" : undefined,
    overflow: options.fill ? "auto" : undefined,
    opacity: startHidden ? "0" : undefined,
  });

  let outputEl!: HTMLCanvasElement;
  let instance: HeatmapRevealInstance | null = null;
  const [sourceEl, setSourceEl] = createSignal<HTMLCanvasElement>();
  const [contentEl, setContentEl] = createSignal<HTMLDivElement>();

  onMount(() => {
    setSupported(supportsHtmlInCanvas());
    setMounted(true);
  });

  createEffect(() => {
    if (!mounted()) return;
    const useNative = native();
    const source = sourceEl();
    const content = contentEl();
    if (!content || (useNative && !source)) return;
    const next = createHeatmapReveal(
      { source: useNative ? source : null, content, output: outputEl },
      untrack(() => ({ ...options })),
    );
    instance = next;
    if (!next) {
      if (useNative) setFailed(true);
      else content.style.opacity = "";
    }
    onCleanup(() => {
      next?.destroy();
      if (instance === next) instance = null;
    });
  });

  createEffect(() => {
    instance?.setOptions({ ...options });
  });

  return (
    <div class={local.class} style={{ position: "relative", isolation: "isolate", ...local.style }}>
      {native() ? (
        <canvas
          ref={setSourceEl}
          attr:layoutsubtree="true"
          style={{ display: "block", width: "100%", height: options.fill ? "100%" : undefined }}
        >
          <div ref={setContentEl} style={contentStyle()}>
            {local.children}
          </div>
        </canvas>
      ) : (
        <div ref={setContentEl} style={contentStyle()}>
          {local.children}
        </div>
      )}
      <canvas
        ref={outputEl}
        aria-hidden="true"
        style={{
          position: "absolute",
          inset: "0",
          width: "100%",
          height: "100%",
          "pointer-events": "none",
        }}
      />
    </div>
  );
}

export type { HeatmapRevealInstance, HeatmapRevealLayer, HeatmapRevealOptions };

export default HeatmapReveal;
