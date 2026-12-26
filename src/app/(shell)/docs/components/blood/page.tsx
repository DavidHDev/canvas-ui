import type { Metadata } from "next";

import { ComponentDoc } from "@/components/docs/component-doc";
import { Footer } from "@/components/landing/footer";
import type { ApiProp } from "@/components/docs/api-reference";
import { getComponentSources } from "@/lib/registry";
import { CodeBlock } from "@/components/docs/code-block";
import { highlight } from "@/components/docs/highlight";
import { BloodDemo } from "@/demos/blood-demo";
import { PageDemoPhoto } from "@/demos/scenes";

export const metadata: Metadata = {
  title: "Blood",
  description:
    "Realistic blood for any page. Pictures drain to silver and headings bleed into real liquid that runs, pools, smears and heals. Click to splatter, hold to bleed, drag to cut. With html-in-canvas it works on your live HTML; in every other browser it runs over the top. Works in any framework.",
  alternates: { canonical: "/docs/components/blood" },
};

const DESCRIPTION =
  "Your page bleeds. Pictures drain to silver, headings let go of their ink, and it all runs down the page as wet, living blood. Let go and the page heals.";

const USAGE = [
  {
    title: "Bleed a page",
    body: "Wrap any section and turn bleeding on. Dark parts of pictures and large type turn into blood and run. Turn it off and the page takes it all back, pixel for pixel. Click to splatter, press and hold to bleed one spot.",
    fileName: "hero.tsx",
    source: `<Blood bleeding={open} className="h-svh">
  <Hero />
</Blood>`,
  },
  {
    title: "Hold to delete",
    body: "onReady hands you the instance. Call bleed, heal, splatter, cut or clear with points in pixels from the top left of the element.",
    fileName: "delete-account.tsx",
    source: `const blood = useRef<BloodInstance | null>(null);

<Blood className="h-svh" onReady={(instance) => (blood.current = instance)}>
  <button
    onPointerDown={(event) => blood.current?.bleed(event.clientX, event.clientY, { reach: 900 })}
    onPointerUp={() => blood.current?.heal()}
  >
    Hold to delete
  </button>
</Blood>`,
  },
  {
    title: "Change the page under blood",
    body: "transition floods the old page, runs your update while it is hidden, then drains away from the new one. Use it for routes, tabs or a theme switch.",
    fileName: "next-page.tsx",
    source: `await blood.current?.transition(() => router.push("/next"), { duration: 2.4 });`,
  },
  {
    title: "A pool that mirrors the page",
    body: "level fills the element from the bottom. With html-in-canvas (Chrome 157 and later) your live HTML is reflected in it, upside down and in full color.",
    fileName: "pool.tsx",
    source: `<Blood bleeding level={0.36} pulse={0.8} bpm={58}>
  <Hero />
</Blood>`,
  },
  {
    title: "Take damage",
    body: "damage throws blood at the edges of the screen and closes in as it rises. Tie it to health, and let pulse and warp bend the page with every heartbeat. Lower it and the glass clears.",
    fileName: "damage.tsx",
    source: `<Blood
  damage={1 - health}
  surface="screen"
  pulse={health < 0.4 ? 0.9 : 0}
  bpm={96}
  warp={0.7}
>
  <Game />
</Blood>`,
  },
  {
    title: "Grade it like film",
    body: "Grain, a glow on the wet highlights and a vignette fade in while the page bleeds and leave with the blood. Turn each one up, or set it to 0 for a clean page.",
    fileName: "film.tsx",
    source: `<Blood bleeding grain={0.7} bloom={0.8} vignette={0.6}>
  <Hero />
</Blood>`,
  },
  {
    title: "Anything that runs",
    body: "Pass any color and tune the thickness. Add data-blood-ignore to anything that should never bleed or be cut.",
    fileName: "honey.tsx",
    source: `<Blood bleeding color="#e39a12" viscosity={0.85} tension={0.9} density={0.15}>
  <Menu />
</Blood>`,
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
    name: "bleeding",
    description:
      "The page lets go of its ink while this is true and takes it back when it turns false.",
    type: "boolean",
    defaultValue: "false",
  },
  {
    name: "origin",
    description:
      "Where the bleeding starts, as a fraction of the width and height.",
    type: "[number, number]",
    defaultValue: "[0.34, 0.38]",
  },
  {
    name: "reach",
    description:
      "How far it spreads from there, in pixels. 0 covers the whole page.",
    type: "number",
    defaultValue: "0",
  },
  {
    name: "spread",
    description:
      "How fast it spreads, in pixels per second.",
    type: "number",
    defaultValue: "620",
  },
  {
    name: "images",
    description:
      "How much blood sits behind pictures (0 to 3).",
    type: "number",
    defaultValue: "1",
  },
  {
    name: "text",
    description:
      "How much blood sits behind large type (0 to 6).",
    type: "number",
    defaultValue: "1.4",
  },
  {
    name: "keep",
    description:
      "How much of a picture stays in color once it has bled out (0 to 1).",
    type: "number",
    defaultValue: "0.06",
  },
  {
    name: "contrast",
    description:
      "Lowest contrast ratio bleeding text may fall to.",
    type: "number",
    defaultValue: "4.5",
  },
  {
    name: "hold",
    description:
      "Radius a press and hold bleeds, in pixels. 0 turns it off.",
    type: "number",
    defaultValue: "260",
  },
  {
    name: "splatter",
    description:
      "How hard a click hits the page (0 to 1). 0 turns it off.",
    type: "number",
    defaultValue: "0.6",
  },
  {
    name: "cut",
    description:
      "How far a drag cuts the page open (0 to 1). 0 leaves text selection alone.",
    type: "number",
    defaultValue: "0",
  },
  {
    name: "smear",
    description:
      "How strongly the cursor drags wet blood along (0 to 1).",
    type: "number",
    defaultValue: "0.6",
  },
  {
    name: "linger",
    description:
      "Seconds the blood from a click, a cut or a hold stays before the page takes it back. 0 keeps it.",
    type: "number",
    defaultValue: "6",
  },
  {
    name: "heal",
    description:
      "Seconds the page takes to pull its blood back in.",
    type: "number",
    defaultValue: "2.6",
  },
  {
    name: "level",
    description:
      "How high blood stands on the page, as a fraction of its height.",
    type: "number",
    defaultValue: "0",
  },
  {
    name: "mirror",
    description:
      "How clearly the pool mirrors the page, with html-in-canvas (0 to 1).",
    type: "number",
    defaultValue: "1",
  },
  {
    name: "pulse",
    description:
      "Strength of a heartbeat that pushes blood out in surges (0 to 1).",
    type: "number",
    defaultValue: "0",
  },
  {
    name: "bpm",
    description:
      "Heart rate for pulse, in beats per minute.",
    type: "number",
    defaultValue: "66",
  },
  {
    name: "warp",
    description:
      "How far each heartbeat bends the page, with html-in-canvas (0 to 1).",
    type: "number",
    defaultValue: "0.5",
  },
  {
    name: "damage",
    description:
      "How badly the screen is hurt: blood hits the edges and closes in as this rises (0 to 1).",
    type: "number",
    defaultValue: "0",
  },
  {
    name: "surface",
    description:
      "Whether blood scrolls with the page or stays on the screen like a visor.",
    type: '"page" | "screen"',
    defaultValue: '"page"',
  },
  {
    name: "color",
    description:
      "Blood color, as any CSS color. Leave it empty for real blood.",
    type: "string",
    defaultValue: '""',
  },
  {
    name: "density",
    description:
      "From thin and translucent to thick and dark (0 to 1).",
    type: "number",
    defaultValue: "0.5",
  },
  {
    name: "viscosity",
    description:
      "From watery and fast to syrupy and slow (0 to 1).",
    type: "number",
    defaultValue: "0.5",
  },
  {
    name: "tension",
    description:
      "From fine threads to heavy drops (0 to 1).",
    type: "number",
    defaultValue: "0.5",
  },
  {
    name: "gloss",
    description:
      "Wet highlights on the surface (0 to 1).",
    type: "number",
    defaultValue: "1",
  },
  {
    name: "relief",
    description:
      "How far the blood stands up off the page (0 to 1).",
    type: "number",
    defaultValue: "0.5",
  },
  {
    name: "stain",
    description:
      "The film left behind where blood has run (0 to 1).",
    type: "number",
    defaultValue: "0.6",
  },
  {
    name: "follow",
    description:
      "How much the highlights follow the cursor (0 to 1).",
    type: "number",
    defaultValue: "0.4",
  },
  {
    name: "grain",
    description:
      "Film grain over the page while it bleeds (0 to 1). 0 turns it off.",
    type: "number",
    defaultValue: "0.4",
  },
  {
    name: "bloom",
    description:
      "Glow around the wet highlights (0 to 1). 0 turns it off.",
    type: "number",
    defaultValue: "0.5",
  },
  {
    name: "vignette",
    description:
      "Darkens the corners of the frame while the page bleeds (0 to 1). 0 turns it off.",
    type: "number",
    defaultValue: "0.4",
  },
  {
    name: "gravity",
    description:
      "Strength of the pull (0 to 2).",
    type: "number",
    defaultValue: "1",
  },
  {
    name: "direction",
    description:
      "Which way the blood runs, in degrees. 0 is down, 180 is up.",
    type: "number",
    defaultValue: "0",
  },
  {
    name: "speed",
    description:
      "Animation speed multiplier.",
    type: "number",
    defaultValue: "1",
  },
  {
    name: "ledges",
    description:
      "CSS selector for elements blood collects on before it pours over them.",
    type: "string",
    defaultValue: '"button, input, textarea, select, pre, [data-blood-ledge]"',
  },
  {
    name: "onReady",
    description:
      "Called with the instance, to bleed, cut, splatter or change the page from your own code.",
    type: "(instance: BloodInstance) => void",
  },
  {
    name: "onSettle",
    description:
      "Called when the page is whole again and nothing is moving.",
    type: "() => void",
  },
  {
    name: "fixed",
    description:
      "Pin the effect to the viewport. Without children it never blocks clicks.",
    type: "boolean",
    defaultValue: "false",
  },
  {
    name: "className",
    description:
      "Classes applied to the wrapper element.",
    type: "string",
  },
];

export default async function BloodPage() {
  const variants = await Promise.all(
    getComponentSources("blood").map(async (file) => ({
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
    <BloodDemo>
      <ComponentDoc
        title="Blood"
        description={DESCRIPTION}
        variants={[...variants]}
        installItem="blood"
        apiReference={API_REFERENCE}
        usageMarkdown={USAGE_MARKDOWN}
        beforeInstall={
          <>
            <PageDemoPhoto photo={0} />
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
    </BloodDemo>
  );
}
