"use client";

import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from "react";

import { PaintingImage } from "@/components/landing/hero-painting";
import type { Painting } from "@/lib/paintings";

const RADIUS = 28;
const MARGIN = 72;
const REFRACTION = 104;
const MAGNIFY = 0.1;
const FROST = 4;

interface GlassLayout {
  width: number;
  height: number;
  left: number;
  top: number;
  panelWidth: number;
  panelHeight: number;
  map: string;
}

const mapCache = new Map<string, string>();

function displacementMap(width: number, height: number) {
  const key = `${width}x${height}`;
  const cached = mapCache.get(key);
  if (cached) return cached;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return "";
  const image = ctx.createImageData(width, height);
  const radius = Math.min(RADIUS, width / 2, height / 2);
  const bevel = radius;
  const halfW = width / 2;
  const halfH = height / 2;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const px = x + 0.5 - halfW;
      const py = y + 0.5 - halfH;
      const qx = Math.abs(px) - (halfW - radius);
      const qy = Math.abs(py) - (halfH - radius);
      const inset = radius - (Math.min(Math.max(qx, qy), 0) + Math.hypot(Math.max(qx, 0), Math.max(qy, 0)));
      let dx = -MAGNIFY * (px / halfW);
      let dy = -MAGNIFY * (py / halfH);
      if (inset < bevel) {
        let nx = 0;
        let ny = 0;
        if (qx > 0 && qy > 0) {
          const length = Math.hypot(qx, qy) || 1;
          nx = qx / length;
          ny = qy / length;
        } else if (qx > qy) {
          nx = 1;
        } else {
          ny = 1;
        }
        const rim = 1 - Math.max(0, inset) / bevel;
        const strength = rim * rim * (3 - 2 * rim);
        dx -= Math.sign(px) * nx * strength;
        dy -= Math.sign(py) * ny * strength;
      }
      const i = (y * width + x) * 4;
      image.data[i] = Math.round(128 + 127 * Math.max(-1, Math.min(1, dx)));
      image.data[i + 1] = Math.round(128 + 127 * Math.max(-1, Math.min(1, dy)));
      image.data[i + 2] = 128;
      image.data[i + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);
  const url = canvas.toDataURL("image/png");
  mapCache.set(key, url);
  return url;
}

export function RefractiveGlass({
  painting,
  className = "",
  style,
  children,
}: {
  painting: Painting | null;
  className?: string;
  style?: CSSProperties;
  children: ReactNode;
}) {
  const cardRef = useRef<HTMLDivElement>(null);
  const filterId = `glass-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const [layout, setLayout] = useState<GlassLayout | null>(null);

  useEffect(() => {
    const card = cardRef.current;
    const panel = card?.closest<HTMLElement>("[data-hero-panel]");
    if (!card || !panel) return;
    let frame = 0;
    const measure = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const width = card.offsetWidth;
        const height = card.offsetHeight;
        if (width < 2 || height < 2) return;
        let left = 0;
        let top = 0;
        let node: HTMLElement | null = card;
        while (node && node !== panel) {
          left += node.offsetLeft;
          top += node.offsetTop;
          node = node.offsetParent as HTMLElement | null;
        }
        if (node !== panel) {
          const cardRect = card.getBoundingClientRect();
          const panelRect = panel.getBoundingClientRect();
          left = cardRect.left - panelRect.left;
          top = cardRect.top - panelRect.top;
        }
        const next = {
          width,
          height,
          left,
          top,
          panelWidth: panel.clientWidth,
          panelHeight: panel.clientHeight,
        };
        setLayout((prev) =>
          prev &&
          prev.width === next.width &&
          prev.height === next.height &&
          Math.abs(prev.left - next.left) < 0.5 &&
          Math.abs(prev.top - next.top) < 0.5 &&
          Math.abs(prev.panelWidth - next.panelWidth) < 0.5 &&
          Math.abs(prev.panelHeight - next.panelHeight) < 0.5
            ? prev
            : { ...next, map: displacementMap(width, height) },
        );
      });
    };
    const observer = new ResizeObserver(measure);
    observer.observe(card);
    observer.observe(panel);
    window.addEventListener("resize", measure);
    card.addEventListener("transitionend", measure);
    measure();
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener("resize", measure);
      card.removeEventListener("transitionend", measure);
    };
  }, []);

  const regionWidth = layout ? layout.width + MARGIN * 2 : 0;
  const regionHeight = layout ? layout.height + MARGIN * 2 : 0;

  return (
    <div
      ref={cardRef}
      style={style}
      className={`relative isolate overflow-hidden rounded-[28px] shadow-[0_18px_40px_-18px_rgb(0_0_0/0.55)] ${className}`}
    >
      {painting && layout?.map ? (
        <>
          <svg aria-hidden width="0" height="0" className="absolute">
            <filter
              id={filterId}
              x="0"
              y="0"
              width={regionWidth}
              height={regionHeight}
              filterUnits="userSpaceOnUse"
              primitiveUnits="userSpaceOnUse"
              colorInterpolationFilters="sRGB"
            >
              <feGaussianBlur in="SourceGraphic" stdDeviation={FROST} result="frost" />
              <feImage
                href={layout.map}
                x={MARGIN}
                y={MARGIN}
                width={layout.width}
                height={layout.height}
                preserveAspectRatio="none"
                result="map"
              />
              {[1, 1.07, 1.14].map((spread, channel) => (
                <feDisplacementMap
                  key={channel}
                  in="frost"
                  in2="map"
                  scale={REFRACTION * spread}
                  xChannelSelector="R"
                  yChannelSelector="G"
                  result={`bent${channel}`}
                />
              ))}
              <feColorMatrix
                in="bent0"
                type="matrix"
                values="1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0"
                result="red"
              />
              <feColorMatrix
                in="bent1"
                type="matrix"
                values="0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0"
                result="green"
              />
              <feColorMatrix
                in="bent2"
                type="matrix"
                values="0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0"
                result="blue"
              />
              <feBlend in="red" in2="green" mode="screen" result="redGreen" />
              <feBlend in="redGreen" in2="blue" mode="screen" result="bent" />
              <feColorMatrix in="bent" type="saturate" values="1.1" />
            </filter>
          </svg>
          <div
            aria-hidden
            className="absolute -z-10 overflow-hidden"
            style={{
              left: -MARGIN,
              top: -MARGIN,
              width: regionWidth,
              height: regionHeight,
              filter: `url(#${filterId})`,
            }}
          >
            <PaintingImage
              painting={painting}
              className="absolute max-w-none"
              style={{
                left: MARGIN - layout.left,
                top: MARGIN - layout.top,
                width: layout.panelWidth,
                height: layout.panelHeight,
              }}
            />
          </div>
        </>
      ) : null}
      <div aria-hidden className="absolute inset-0 -z-10 bg-black/35" />
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 rounded-[inherit] shadow-[inset_0_1px_0_rgb(255_255_255/0.4),inset_0_0_0_1px_rgb(255_255_255/0.12),inset_0_-1px_0_rgb(255_255_255/0.06)]"
      />
      {children}
    </div>
  );
}
