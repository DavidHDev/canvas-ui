import Link from "next/link";
import { ArrowRight } from "@/components/icons";

import { HeroPainting } from "@/components/landing/hero-painting";
import { HeroReveal } from "@/components/landing/hero-reveal";
import { HeroShowcase } from "@/components/landing/hero-showcase";
import { COMPONENTS } from "@/data/components";

const INSTALL_COMMAND =
  "npx shadcn@latest add @canvas-ui/particle-reveal-react";

export function Hero() {
  return (
    <section className="flex w-full flex-col px-5 pt-28 pb-2.5 sm:px-8 sm:pt-36">
      <div className="mx-auto flex w-full max-w-2xl flex-col items-start px-2.5 text-left sm:items-center sm:text-center">
        <h1
          style={{ "--enter-index": 0 } as React.CSSProperties}
          className="hero-enter text-[clamp(2.25rem,5.5vw,3.75rem)] leading-[1.04] font-medium tracking-tighter text-balance"
        >
          Creative components, in a new dimension.
        </h1>

        <p
          style={{ "--enter-index": 1 } as React.CSSProperties}
          className="hero-enter mt-5 max-w-md text-base leading-7 text-pretty text-muted-foreground"
        >
          An open source library of tasteful html-in-canvas components, in
          WebGL or WebGPU. Framework agnostic.
        </p>

        <div
          style={{ "--enter-index": 2 } as React.CSSProperties}
          className="hero-enter mt-8 flex w-full flex-col items-stretch gap-3 sm:w-auto sm:flex-row sm:items-center sm:gap-6"
        >
          <Link
            href="/docs"
            className="group inline-flex h-11 items-center justify-center gap-2 rounded-control bg-foreground px-6 text-[15px] font-medium tracking-[-0.01em] text-background transition-[opacity,transform] duration-150 ease-out hover:opacity-85 active:scale-[0.98]"
          >
            Get started
            <ArrowRight
              aria-hidden
              strokeWidth={2.25}
              className="-mr-1.5 size-[15px] transition-transform duration-200 ease-out group-hover:translate-x-0.5 motion-reduce:transition-none"
            />
          </Link>
          <Link
            href="/components"
            className="inline-flex h-11 items-center justify-center rounded-control bg-muted/60 px-6 text-[15px] font-medium text-foreground transition-colors duration-150 hover:bg-muted active:scale-[0.98] sm:h-auto sm:border-0 sm:bg-transparent sm:px-0 sm:hover:bg-transparent sm:hover:text-muted-foreground sm:active:scale-100"
          >
            Browse components
          </Link>
        </div>
      </div>

      <div
        data-hero-panel
        className="hero-panel-enter relative mx-auto mt-16 w-full overflow-hidden rounded-2xl bg-muted sm:mt-20"
      >
        <HeroReveal background={<HeroPainting />}>
          <HeroShowcase
            installCommand={INSTALL_COMMAND}
            componentCount={COMPONENTS.length}
          />
        </HeroReveal>
        <HeroShowcase
          skeleton
          installCommand={INSTALL_COMMAND}
          componentCount={COMPONENTS.length}
        />
      </div>
    </section>
  );
}
