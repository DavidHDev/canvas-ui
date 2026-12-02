"use client";

import type { CSSProperties, ReactNode } from "react";

import { CopyButton } from "@/components/docs/copy-button";
import { useHeroPainting, usePaintingReady } from "@/components/landing/hero-painting";
import { RefractiveGlass } from "@/components/landing/refractive-glass";

const FRAMEWORKS = ["React", "Vue", "Svelte", "Solid", "Preact", "Vanilla JS"];
const RENDERERS = ["WebGL", "WebGPU"];

const PANEL_PADDING =
  "p-[max(1rem,calc((100%-36rem)/2))] sm:p-[max(1.5rem,calc((100%-56rem)/2))]";

function Chip({ children }: { children: string }) {
  return (
    <span className="rounded-[8px] bg-white/12 px-2 py-1 text-[12.5px] leading-4 font-medium text-white/90">
      {children}
    </span>
  );
}

function TileLabel({ title, detail }: { title: string; detail: string }) {
  return (
    <div>
      <p className="text-[15px] leading-snug font-medium tracking-tight">{title}</p>
      <p className="mt-0.5 text-[13px] leading-snug text-white/65">{detail}</p>
    </div>
  );
}

export function HeroShowcase({
  installCommand,
  componentCount,
  skeleton = false,
}: {
  installCommand: string;
  componentCount: number;
  skeleton?: boolean;
}) {
  const painting = useHeroPainting();
  const ready = usePaintingReady();
  const split = installCommand.lastIndexOf(" ");
  const cli = installCommand.slice(0, split);
  const pkg = installCommand.slice(split + 1);

  const tile = (index: number, className: string, children: ReactNode) => {
    if (skeleton) {
      return (
        <div className={`rounded-[28px] bg-foreground/[0.06] ${className}`}>
          <div className="invisible contents">{children}</div>
        </div>
      );
    }
    const style: CSSProperties = { transitionDelay: ready ? `${160 + index * 70}ms` : "0ms" };
    return (
      <RefractiveGlass
        painting={painting}
        style={style}
        className={`transition-[opacity,translate] duration-700 ease-out motion-reduce:translate-y-0 ${
          ready ? "translate-y-0 opacity-100" : "translate-y-2.5 opacity-0"
        } ${className}`}
      >
        {children}
      </RefractiveGlass>
    );
  };

  return (
    <div
      aria-hidden={skeleton || undefined}
      inert={skeleton || undefined}
      className={
        skeleton
          ? `hero-shimmer pointer-events-none relative transition-opacity duration-500 ease-out ${
              ready ? "opacity-0" : "opacity-100"
            } ${PANEL_PADDING}`
          : `absolute inset-0 ${PANEL_PADDING}`
      }
    >
      <div className="grid grid-cols-2 gap-3 text-white sm:grid-cols-3 sm:gap-4">
        {tile(
          0,
          "flex min-h-40 flex-col justify-between gap-8 p-5 sm:min-h-48 sm:p-6",
          <>
            <p className="text-[clamp(2.25rem,12vw,3rem)] leading-none font-medium tracking-tighter sm:text-6xl">
              {componentCount}
            </p>
            <TileLabel title="Components" detail="And counting" />
          </>,
        )}
        {tile(
          1,
          "flex min-h-40 flex-col justify-between gap-8 p-5 sm:min-h-48 sm:p-6",
          <>
            <p className="text-[clamp(2.25rem,12vw,3rem)] leading-none font-medium tracking-tighter sm:text-6xl">
              100%
            </p>
            <TileLabel title="Open source" detail="Free forever" />
          </>,
        )}
        {tile(
          2,
          "hidden min-h-48 flex-col justify-between gap-6 p-6 sm:flex",
          <>
            <div className="flex flex-wrap gap-1.5">
              {FRAMEWORKS.map((framework) => (
                <Chip key={framework}>{framework}</Chip>
              ))}
            </div>
            <TileLabel title="Any stack" detail="Same props everywhere" />
          </>,
        )}
        {tile(
          3,
          "col-span-2 flex flex-col justify-between gap-1 p-2",
          <>
            <div className="flex items-center justify-between gap-4 px-3 pt-2 pb-3 sm:px-4">
              <p className="text-[15px] leading-snug font-medium tracking-tight">Install</p>
              <p className="hidden text-[13px] leading-snug text-white/65 sm:block">
                One command, then it is your code
              </p>
            </div>
            <div className="flex items-center gap-2 rounded-[20px] bg-black/30 py-2 pr-1.5 pl-3.5 sm:py-1.5 sm:pl-4">
              <code className="min-w-0 flex-1 font-mono text-[clamp(10.5px,3.1vw,12px)] leading-5 tracking-tight text-white/90 sm:truncate sm:text-[12.5px]">
                {cli} <span className="whitespace-nowrap">{pkg}</span>
              </code>
              <CopyButton text={installCommand} className="shrink-0 text-white/70 hover:text-white" />
            </div>
          </>,
        )}
        {tile(
          4,
          "hidden flex-col justify-between gap-4 px-6 py-5 sm:flex",
          <>
            <div className="flex gap-1.5">
              {RENDERERS.map((renderer) => (
                <Chip key={renderer}>{renderer}</Chip>
              ))}
            </div>
            <TileLabel title="Two renderers" detail="Every effect ships both" />
          </>,
        )}
      </div>
    </div>
  );
}
