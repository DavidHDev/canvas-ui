import type { Metadata } from "next";

import { ComponentDoc } from "@/components/docs/component-doc";
import { Footer } from "@/components/landing/footer";
import type { ApiProp } from "@/components/docs/api-reference";
import { getComponentSources } from "@/lib/registry";
import { CodeBlock } from "@/components/docs/code-block";
import { highlight } from "@/components/docs/highlight";
import { GlitchDemo, GlitchMediaFigure } from "@/demos/glitch-demo";

export const metadata: Metadata = {
  title: "Glitch",
  description:
    "Glitch a page, an image or a video: torn slices, color splits, datamosh, pixel stretch, mosaic, color corruption, dropout bars and lost sync, in timed bursts or on hover, click and scroll. With html-in-canvas it glitches your live HTML and keeps the text readable. No dependencies, works in any framework.",
  alternates: { canonical: "/docs/components/glitch" },
};

const DESCRIPTION =
  "Glitch a page, an image or a video. Tears, color splits, datamosh, pixel stretch, mosaic and dropout bars hit in bursts, then settle back to a clean read.";

const USAGE = [
  {
    title: "Glitch a page",
    body: "Wrap your content. With html-in-canvas (Chrome 157 and later) the live HTML is glitched and stays interactive. In other browsers the largest image or video inside is glitched in place and the rest gets signal artifacts over it.",
    fileName: "hero.tsx",
    source: `<Glitch preset="datamosh">
  <Hero />
</Glitch>`,
  },
  {
    title: "Glitch an image or a video",
    body: "Pass src and the picture is drawn and glitched by the component itself, in every browser. Children sit on top of it, untouched. Use media to hand over an element you already have, such as a webcam video.",
    fileName: "cover.tsx",
    source: `<Glitch src="/reel.mp4" preset="stretch" className="aspect-video">
  <h1>Showreel 2026</h1>
</Glitch>`,
  },
  {
    title: "Follow the cursor",
    body: "trigger chooses what sets a glitch off: a timer, pointer movement, a click or scrolling. radius keeps it within that many pixels of the cursor.",
    fileName: "card.tsx",
    source: `<Glitch trigger="hover" radius={170} corrupt={0.3}>
  <Card />
</Glitch>`,
  },
  {
    title: "Fire it yourself",
    body: "Set trigger to manual and change burstKey whenever you want one burst, for example on a route change or a failed request.",
    fileName: "status.tsx",
    source: `<Glitch trigger="manual" burstKey={errorCount} preset="corrupt">
  <Status />
</Glitch>`,
  },
  {
    title: "Over a whole site",
    body: "Leave out children and pass fixed. Signal artifacts flicker over every page without touching the layout.",
    fileName: "layout.tsx",
    source: `<body>
  {children}
  <Glitch fixed preset="static" />
</body>`,
  },
];

const USAGE_MARKDOWN = [
  "## Usage",
  "",
  ...USAGE.flatMap((entry) => [
    `### ${entry.title}`,
    "",
    entry.body,
    "",
    "```tsx",
    entry.source,
    "```",
    "",
  ]),
].join("\n");

const API_REFERENCE: ApiProp[] = [
  {
    name: "preset",
    description: "Look to start from. Every option you pass overrides it.",
    type: '"signal" | "subtle" | "static" | "datamosh" | "stretch" | "mosaic" | "corrupt" | "sync" | "split" | "meltdown"',
    defaultValue: '"signal"',
  },
  {
    name: "src",
    description:
      "Image or video URL to glitch. Works in every browser, with or without children. A video is recognised by its file extension, plays muted and loops.",
    type: "string",
  },
  {
    name: "media",
    description:
      "An image, video or canvas element to glitch instead of a URL. It must be readable: same origin, or served with CORS headers and crossorigin set.",
    type: "HTMLImageElement | HTMLVideoElement | HTMLCanvasElement",
  },
  {
    name: "fit",
    description: "How the image or video fills the frame.",
    type: '"cover" | "contain" | "fill"',
    defaultValue: '"cover"',
  },
  {
    name: "trigger",
    description:
      "What sets a glitch off: a timer, pointer movement, a click, scrolling, or only your own calls. Pass an array to combine several.",
    type: '"auto" | "hover" | "click" | "scroll" | "manual"',
    defaultValue: '"auto"',
  },
  {
    name: "burstKey",
    description: "Change this value to fire one burst, whatever the trigger.",
    type: "string | number",
  },
  {
    name: "intensity",
    description: "Overall strength of the glitch (0 to 2).",
    type: "number",
    defaultValue: "1",
  },
  {
    name: "interval",
    description:
      "Seconds between timed bursts. 0 keeps the glitch running constantly.",
    type: "number",
    defaultValue: "3",
  },
  {
    name: "duration",
    description: "How long each burst lasts in seconds.",
    type: "number",
    defaultValue: "0.4",
  },
  {
    name: "rate",
    description:
      "How many times a second the glitch pattern changes. Lower is calmer.",
    type: "number",
    defaultValue: "24",
  },
  {
    name: "radius",
    description:
      "Limits the glitch to this many CSS pixels around the cursor. 0 covers everything.",
    type: "number",
    defaultValue: "0",
  },
  {
    name: "legibility",
    description:
      "How strongly text is protected (0 to 1). Destructive effects skip text, and text only glitches for a share of the time. Needs html-in-canvas.",
    type: "number",
    defaultValue: "0.8",
  },
  {
    name: "shift",
    description: "How far the torn slices shift, in CSS pixels.",
    type: "number",
    defaultValue: "30",
  },
  {
    name: "slices",
    description: "Number of slices the tear snaps to. Lower is chunkier.",
    type: "number",
    defaultValue: "24",
  },
  {
    name: "angle",
    description:
      "Direction the slices shift, in degrees. 0 tears sideways, 90 tears up and down.",
    type: "number",
    defaultValue: "0",
  },
  {
    name: "blocks",
    description: "Amount of displaced block artifacts (0 to 1).",
    type: "number",
    defaultValue: "0.5",
  },
  {
    name: "blockSize",
    description: "Height of a block, in CSS pixels.",
    type: "number",
    defaultValue: "64",
  },
  {
    name: "wave",
    description: "Sideways wobble, in CSS pixels.",
    type: "number",
    defaultValue: "0",
  },
  {
    name: "jitter",
    description: "Per-line shake, in CSS pixels.",
    type: "number",
    defaultValue: "0",
  },
  {
    name: "roll",
    description: "How fast the picture rolls vertically during a burst (0 to 1).",
    type: "number",
    defaultValue: "0",
  },
  {
    name: "smear",
    description: "Amount of pixel-stretch streaks (0 to 1).",
    type: "number",
    defaultValue: "0",
  },
  {
    name: "pixelate",
    description: "Share of the frame that drops to a mosaic (0 to 1).",
    type: "number",
    defaultValue: "0",
  },
  {
    name: "pixelSize",
    description: "Size of a mosaic cell, in CSS pixels.",
    type: "number",
    defaultValue: "10",
  },
  {
    name: "mosh",
    description:
      "Datamosh: blocks hold the last frame and drag it along (0 to 1).",
    type: "number",
    defaultValue: "0",
  },
  {
    name: "rgbShift",
    description: "Color split during bursts, in CSS pixels.",
    type: "number",
    defaultValue: "4",
  },
  {
    name: "rgbAngle",
    description: "Direction of the color split, in degrees.",
    type: "number",
    defaultValue: "0",
  },
  {
    name: "colorA",
    description: "First split and artifact color, as RGB from 0 to 1.",
    type: "[number, number, number]",
    defaultValue: "[1, 0, 0]",
  },
  {
    name: "colorB",
    description: "Second split and artifact color, as RGB from 0 to 1.",
    type: "[number, number, number]",
    defaultValue: "[0, 0, 1]",
  },
  {
    name: "corrupt",
    description:
      "Amount of color corruption: swapped channels, inverted and two-tone blocks (0 to 1).",
    type: "number",
    defaultValue: "0",
  },
  {
    name: "bars",
    description: "Amount of solid dropout bars (0 to 1).",
    type: "number",
    defaultValue: "0",
  },
  {
    name: "noise",
    description: "Analog noise and line flicker during bursts (0 to 1).",
    type: "number",
    defaultValue: "0.35",
  },
  {
    name: "scanlines",
    description: "Scanline strength during bursts (0 to 1).",
    type: "number",
    defaultValue: "0",
  },
  {
    name: "flicker",
    description: "Brightness flicker during bursts (0 to 1).",
    type: "number",
    defaultValue: "0",
  },
  {
    name: "fixed",
    description:
      "Pin the effect to the viewport, over the page or, with src, behind it.",
    type: "boolean",
    defaultValue: "false",
  },
  {
    name: "children",
    description:
      "Content to glitch. Optional: leave it out to show only src, or only the artifacts.",
    type: "ReactNode",
  },
  {
    name: "className",
    description: "Classes applied to the wrapper element.",
    type: "string",
  },
];

export default async function GlitchPage() {
  const variants = await Promise.all(
    getComponentSources("glitch").map(async (file) => ({
      id: file.id,
      label: file.label,
      fileName: file.fileName,
      source: file.source,
      html: await highlight(file.source, file.lang),
    })),
  );
  const usage = await Promise.all(
    USAGE.map(async (entry) => ({
      ...entry,
      html: await highlight(entry.source, "tsx"),
    })),
  );

  return (
    <GlitchDemo>
      <ComponentDoc
        title="Glitch"
        description={DESCRIPTION}
        variants={[...variants]}
        installItem="glitch"
        tags={["html-in-canvas"]}
        apiReference={API_REFERENCE}
        usageMarkdown={USAGE_MARKDOWN}
        beforeInstall={
          <>
            <GlitchMediaFigure />
            <section className="mt-12" aria-label="Usage">
              <h2
                id="usage"
                className="scroll-mt-24 text-xl font-medium tracking-tight"
              >
                Usage
              </h2>
              <div className="mt-3 flex flex-col gap-6">
                {usage.map((entry) => (
                  <div key={entry.title}>
                    <h3 className="text-[15px] font-medium tracking-tight">
                      {entry.title}
                    </h3>
                    <p className="mt-1 mb-3 max-w-xl text-[13px] leading-6 text-muted-foreground">
                      {entry.body}
                    </p>
                    <CodeBlock
                      html={entry.html}
                      source={entry.source}
                      fileName={entry.fileName}
                    />
                  </div>
                ))}
              </div>
            </section>
          </>
        }
      />
      <div className="mx-auto mt-24 w-full max-w-4xl">
        <Footer variant="docs" />
      </div>
    </GlitchDemo>
  );
}
