import type { Metadata } from "next";

import { ComponentDoc } from "@/components/docs/component-doc";
import { Footer } from "@/components/landing/footer";
import type { ApiProp } from "@/components/docs/api-reference";
import { getComponentSources } from "@/lib/registry";
import { CodeBlock } from "@/components/docs/code-block";
import { highlight } from "@/components/docs/highlight";
import { HeatmapRevealDemo } from "@/demos/heatmap-reveal-demo";
import { PageDemoPhoto } from "@/demos/scenes";

export const metadata: Metadata = {
  title: "Heatmap Reveal",
  description:
    "A loading state that draws your layout as a live heatmap. Text, images and cards glow hot while data loads, then the heat burns away from the hottest spots to reveal the content. Works in every browser; with html-in-canvas the content surfaces through thermal colors and heat shimmer. Works in any framework.",
  alternates: { canonical: "/docs/components/heatmap-reveal" },
};

const DESCRIPTION =
  "A loading state that shows your layout as heat. Text, images and cards glow while the data loads, then the heat burns away from the hottest spots outward and the content appears.";

const USAGE = [
  {
    title: "Wrap what's loading",
    body: "While loading is true the content is hidden and its layout glows instead: text lines, images and anything with a background or border become heat. Set it to false and the heat burns off to reveal the content.",
    fileName: "feed.tsx",
    source: `<HeatmapReveal loading={isLoading}>
  <Feed posts={posts} />
</HeatmapReveal>`,
  },
  {
    title: "Give it something to heat",
    body: "The heat follows whatever is inside, so render placeholder rows or your real component with placeholder data while it loads. If the real content arrives in the same render that loading turns false, the heat blends into the new layout as it burns off.",
    fileName: "profile.tsx",
    source: `<HeatmapReveal loading={!user}>
  {user ? <Profile user={user} /> : <ProfilePlaceholder />}
</HeatmapReveal>`,
  },
  {
    title: "Cover a whole page",
    body: "With fill the element keeps its own size and the content scrolls inside it, so a whole screen can load as heat. Give it a size, here the viewport.",
    fileName: "dashboard.tsx",
    source: `<HeatmapReveal loading={!data} fill className="fixed inset-0">
  <Dashboard data={data} />
</HeatmapReveal>`,
  },
  {
    title: "Pick the colors",
    body: "Left out, colors follows the page: navy to cream on dark backgrounds and pale blue to red on light ones. Pass your own ramp from cold to hot, and set background to fill the cold areas instead of letting the page show through.",
    fileName: "ember.tsx",
    source: `<HeatmapReveal
  loading={isLoading}
  colors={["#120403", "#a3200b", "#f0560f", "#ffb02e", "#fff1c9"]}
  background="#0a0302"
>
  <Orders />
</HeatmapReveal>`,
  },
  {
    title: "Know when it's done",
    body: "onRevealed fires once the last of the heat is gone, for example to move focus into the new content.",
    fileName: "results.tsx",
    source: `<HeatmapReveal loading={isLoading} onRevealed={() => listRef.current?.focus()}>
  <Results ref={listRef} items={items} />
</HeatmapReveal>`,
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
  "### One per region",
  "",
  "Wrap a whole section rather than each item in a list. Every instance draws into its own canvas, and browsers limit how many GPU canvases a page can hold.",
  "",
  "### Accessibility",
  "",
  "While loading, the content is marked aria-busy and made inert, so screen readers and the keyboard skip the placeholder. With reduced motion the heat holds still and the reveal is a short fade.",
].join("\n");

const API_REFERENCE: ApiProp[] = [
  {
    name: "loading",
    description:
      "Shows the heatmap while true. Switching to false burns it away to reveal the content.",
    type: "boolean",
    defaultValue: "false",
  },
  {
    name: "fill",
    description:
      "The element keeps its own size and the content scrolls inside it, instead of growing with the content. Use it to cover a whole page or a fixed panel.",
    type: "boolean",
    defaultValue: "false",
  },
  {
    name: "colors",
    description:
      "Heat colors from cold to hot, as CSS colors. Left out, the ramp suits the page: navy to cream on dark backgrounds, pale blue to red on light ones.",
    type: "string[]",
  },
  {
    name: "background",
    description:
      'Color behind the heat, as any CSS color. "transparent" lets the page show through.',
    type: "string",
    defaultValue: '"transparent"',
  },
  {
    name: "spread",
    description: "How far the heat bleeds out around each block (0 to 1).",
    type: "number",
    defaultValue: "0.5",
  },
  {
    name: "glow",
    description: "Soft light the heat gives off into the page around it (0 to 1).",
    type: "number",
    defaultValue: "0.6",
  },
  {
    name: "bleed",
    description:
      "How far past the element's edges the heat may glow, in CSS pixels, over whatever is next to it. Ignored with fill.",
    type: "number",
    defaultValue: "48",
  },
  {
    name: "intensity",
    description:
      "How hot the blocks burn. Higher pushes more of the field into the hot colors (0 to 1).",
    type: "number",
    defaultValue: "0.5",
  },
  {
    name: "turbulence",
    description: "Hot spots drifting through the blocks while loading (0 to 1).",
    type: "number",
    defaultValue: "0.5",
  },
  {
    name: "contour",
    description: "Isotherm lines rippling through the cool field (0 to 1). Off by default.",
    type: "number",
    defaultValue: "0",
  },
  {
    name: "grain",
    description: "Film grain over the heat (0 to 1).",
    type: "number",
    defaultValue: "0.1",
  },
  {
    name: "duration",
    description: "Seconds the reveal takes. The heat paints in a little faster.",
    type: "number",
    defaultValue: "1.6",
  },
  {
    name: "speed",
    description: "Speed of the drifting heat while loading.",
    type: "number",
    defaultValue: "1",
  },
  {
    name: "layer",
    description:
      '"page" draws the live content into the effect, so it surfaces through thermal colors and heat shimmer as the heat clears (html-in-canvas; elsewhere it falls back to "overlay"). "overlay" keeps the content in the page and draws the heat over it.',
    type: '"page" | "overlay"',
    defaultValue: '"page"',
  },
  {
    name: "onRevealed",
    description: "Called when the reveal finishes.",
    type: "() => void",
  },
  {
    name: "className",
    description: "Classes applied to the wrapper element.",
    type: "string",
  },
];

export default async function HeatmapRevealPage() {
  const variants = await Promise.all(
    getComponentSources("heatmap-reveal").map(async (file) => ({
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
    <HeatmapRevealDemo>
      <ComponentDoc
        title="Heatmap Reveal"
        description={DESCRIPTION}
        variants={[...variants]}
        installItem="heatmap-reveal"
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
    </HeatmapRevealDemo>
  );
}
