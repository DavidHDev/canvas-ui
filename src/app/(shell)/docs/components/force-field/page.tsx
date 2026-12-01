import type { Metadata } from "next";

import { ComponentDoc } from "@/components/docs/component-doc";
import { Footer } from "@/components/landing/footer";
import type { ApiProp } from "@/components/docs/api-reference";
import { getComponentSources } from "@/lib/registry";
import { CodeBlock } from "@/components/docs/code-block";
import { highlight } from "@/components/docs/highlight";
import { ForceFieldDemo } from "@/demos/force-field-demo";
import { PageDemoPhoto } from "@/demos/scenes";

export const metadata: Metadata = {
  title: "Force Field",
  description:
    "An energy shield that frames your page and keeps the middle clear for reading. Cells charge up as the cursor crosses them, and every click sends a shockwave through the lattice. With html-in-canvas the shockwave bends your live HTML; in every other browser the field sits behind or over your content. Works in any framework.",
  alternates: { canonical: "/docs/components/force-field" },
};

const DESCRIPTION =
  "An energy shield that frames your page and keeps the middle clear for reading. Cells charge up as the cursor crosses them, and every click sends a shockwave that bends the content behind it.";

const USAGE = [
  {
    title: "A shield over a page",
    body: "Wrap a page and the field gathers at its edges while the middle stays clear. Clicks send shockwaves that bend the content. Bending needs html-in-canvas (Chrome 157 and later); elsewhere the field draws over your content.",
    fileName: "page.tsx",
    source: `<ForceField className="h-svh">
  <Page />
</ForceField>`,
  },
  {
    title: "Behind a hero",
    body: "With layer=\"background\" the field sits behind the content in every browser. Give the content a transparent background so the field shows through.",
    fileName: "hero.tsx",
    source: `<ForceField layer="background" vignette={0.4} lattice={0.6}>
  <Hero />
</ForceField>`,
  },
  {
    title: "Over a whole site",
    body: "Leave out children and pass fixed with layer=\"foreground\" to frame every page. It never blocks clicks, and a click anywhere still sends a shockwave.",
    fileName: "layout.tsx",
    source: `<body>
  {children}
  <ForceField fixed layer="foreground" intensity={0.5} />
</body>`,
  },
  {
    title: "Your own color",
    body: "Pass the color as RGB in the 0 to 1 range. On light pages the field draws in a deeper shade of the same color, so it stays visible on white.",
    fileName: "alert.tsx",
    source: `<ForceField color={[1, 0.27, 0.2]} flicker={0.9} flow={0.8}>
  <Status />
</ForceField>`,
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
    name: "layer",
    description:
      "\"page\" draws your content into the field so shockwaves can bend it (html-in-canvas; falls back to \"foreground\"). \"background\" sits behind the content, \"foreground\" over it.",
    type: '"page" | "background" | "foreground"',
    defaultValue: '"page"',
  },
  {
    name: "fixed",
    description:
      "Pin the field to the viewport. Without children it never blocks clicks.",
    type: "boolean",
    defaultValue: "false",
  },
  {
    name: "shape",
    description: "Cell shape of the lattice.",
    type: '"hexagon" | "triangle" | "square"',
    defaultValue: '"hexagon"',
  },
  {
    name: "color",
    description:
      "Field color as [r, g, b] in the 0 to 1 range. Light pages get a deeper shade of it.",
    type: "[number, number, number]",
    defaultValue: "[0.15, 0.68, 1]",
  },
  {
    name: "intensity",
    description: "Overall strength of the field (0 to 1).",
    type: "number",
    defaultValue: "0.7",
  },
  {
    name: "cellScale",
    description: "Cells across the shorter side (4 to 80).",
    type: "number",
    defaultValue: "16",
  },
  {
    name: "vignette",
    description:
      "How clear the middle stays. 0 spreads the field evenly, 1 keeps it to the edges (0 to 1).",
    type: "number",
    defaultValue: "0.85",
  },
  {
    name: "lattice",
    description: "Visibility of the lattice lines at rest (0 to 1).",
    type: "number",
    defaultValue: "0.4",
  },
  {
    name: "flow",
    description:
      "Energy drifting through the cells, with a pulse running out to the rim now and then (0 to 1).",
    type: "number",
    defaultValue: "0.5",
  },
  {
    name: "flicker",
    description: "Cells flashing on at random (0 to 1).",
    type: "number",
    defaultValue: "0.4",
  },
  {
    name: "edgeGlow",
    description: "Glow along the edges of the element (0 to 1).",
    type: "number",
    defaultValue: "0.4",
  },
  {
    name: "charge",
    description:
      "Cells charge up as the cursor crosses them, then fade back (0 to 1).",
    type: "number",
    defaultValue: "0.6",
  },
  {
    name: "chargeRadius",
    description: "Reach of the cursor in CSS pixels (40 to 600).",
    type: "number",
    defaultValue: "140",
  },
  {
    name: "ripple",
    description: "Brightness of click shockwaves (0 to 1).",
    type: "number",
    defaultValue: "0.6",
  },
  {
    name: "rippleSpeed",
    description: "Shockwave speed multiplier.",
    type: "number",
    defaultValue: "1",
  },
  {
    name: "refraction",
    description:
      "How far shockwaves bend the page, with layer \"page\" (0 to 1).",
    type: "number",
    defaultValue: "0.5",
  },
  {
    name: "aberration",
    description: "Color fringe where the page bends (0 to 1).",
    type: "number",
    defaultValue: "0.3",
  },
  {
    name: "bloom",
    description: "Soft glow around bright energy (0 to 1).",
    type: "number",
    defaultValue: "0.5",
  },
  {
    name: "reveal",
    description:
      "1 is fully there, 0 burns the field away through noise. Animate it to bring the shield up or down.",
    type: "number",
    defaultValue: "1",
  },
  {
    name: "speed",
    description: "Animation speed multiplier.",
    type: "number",
    defaultValue: "1",
  },
  {
    name: "clickRipples",
    description: "Send a shockwave on click.",
    type: "boolean",
    defaultValue: "true",
  },
  {
    name: "onHit",
    description:
      "Called with the impact position in CSS pixels after each click.",
    type: "((x: number, y: number) => void) | null",
  },
  {
    name: "className",
    description: "Classes applied to the wrapper element.",
    type: "string",
  },
];

export default async function ForceFieldPage() {
  const variants = await Promise.all(
    getComponentSources("force-field").map(async (file) => ({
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
    <ForceFieldDemo>
      <ComponentDoc
        title="Force Field"
        description={DESCRIPTION}
        variants={[...variants]}
        installItem="force-field"
        apiReference={API_REFERENCE}
        usageMarkdown={USAGE_MARKDOWN}
        beforeInstall={
          <>
            <PageDemoPhoto photo={3} />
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
    </ForceFieldDemo>
  );
}
