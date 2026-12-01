/** @jsxImportSource preact */

import { useEffect, useRef } from "preact/hooks";
import type { JSX } from "preact";

import {
  createParticleSelect,
  type ParticleSelectInstance,
  type ParticleSelectItem,
  type ParticleSelectOptions,
  type ParticleSelectSide,
} from "./ParticleSelectVanilla";

export interface ParticleSelectProps extends ParticleSelectOptions {
  className?: string;
  style?: JSX.CSSProperties;
}

export function ParticleSelect({
  className,
  style,
  ...options
}: ParticleSelectProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const instanceRef = useRef<ParticleSelectInstance | null>(null);
  /* a rebuilt engine starts from the latest props and keeps an uncontrolled pick */
  const latestRef = useRef(options);
  const pickedRef = useRef<string | undefined>(undefined);

  useEffect(() => {
    latestRef.current = options;
  });

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const current = latestRef.current;
    instanceRef.current = createParticleSelect(
      { root },
      { ...current, defaultValue: pickedRef.current ?? current.defaultValue },
    );
    return () => {
      instanceRef.current?.destroy();
      instanceRef.current = null;
    };
  }, []);

  useEffect(() => {
    instanceRef.current?.setOptions({
      ...options,
      onChange: (value) => {
        pickedRef.current = value;
        options.onChange?.(value);
      },
    });
  });

  return (
    <div
      ref={rootRef}
      className={className}
      style={{
        display: "inline-block",
        verticalAlign: "middle",
        minHeight: 40,
        ...style,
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
