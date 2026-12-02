"use client";

import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";

import {
  createHeatmapReveal,
  supportsHtmlInCanvas,
  type HeatmapRevealInstance,
  type HeatmapRevealLayer,
  type HeatmapRevealOptions,
} from "./HeatmapRevealVanilla";

export interface HeatmapRevealProps extends HeatmapRevealOptions {
  children?: ReactNode;
  className?: string;
  style?: React.CSSProperties;
}

const emptySubscribe = () => () => {};
const useIsomorphicLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

export function HeatmapReveal({
  children,
  className,
  style,
  ...options
}: HeatmapRevealProps) {
  const sourceRef = useRef<HTMLCanvasElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const outputRef = useRef<HTMLCanvasElement>(null);
  const instanceRef = useRef<HeatmapRevealInstance | null>(null);
  const latestRef = useRef(options);
  const [failed, setFailed] = useState(false);
  const [startHidden] = useState(Boolean(options.loading));

  const supported = useSyncExternalStore(
    emptySubscribe,
    supportsHtmlInCanvas,
    () => false,
  );
  const native = supported && !failed && (options.layer ?? "page") === "page";
  const fill = Boolean(options.fill);

  useEffect(() => {
    latestRef.current = options;
  });

  useIsomorphicLayoutEffect(() => {
    const content = contentRef.current;
    const output = outputRef.current;
    if (!content || !output) return;
    instanceRef.current = createHeatmapReveal(
      { source: sourceRef.current, content, output },
      latestRef.current,
    );
    if (!instanceRef.current) {
      if (native) {
        setFailed(true);
      } else {
        content.style.opacity = "";
      }
    }
    return () => {
      instanceRef.current?.destroy();
      instanceRef.current = null;
    };
  }, [native]);

  useEffect(() => {
    instanceRef.current?.setOptions(options);
  });

  const content = (
    <div
      ref={contentRef}
      style={{
        display: "flow-root",
        width: "100%",
        height: fill ? "100%" : undefined,
        overflow: fill ? "auto" : undefined,
        opacity: startHidden ? 0 : undefined,
      }}
    >
      {children}
    </div>
  );

  return (
    <div className={className} style={{ position: "relative", isolation: "isolate", ...style }}>
      {native ? (
        <canvas
          ref={sourceRef}
          // @ts-expect-error experimental html-in-canvas attribute
          layoutsubtree="true"
          suppressHydrationWarning
          style={{ display: "block", width: "100%", height: fill ? "100%" : undefined }}
        >
          {content}
        </canvas>
      ) : (
        content
      )}
      <canvas
        ref={outputRef}
        aria-hidden
        style={{
          position: "absolute",
          inset: 0,
          width: "100%",
          height: "100%",
          pointerEvents: "none",
        }}
      />
    </div>
  );
}

export type { HeatmapRevealInstance, HeatmapRevealLayer, HeatmapRevealOptions };

export default HeatmapReveal;
