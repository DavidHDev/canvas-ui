import type { Metadata } from "next";

import { ComponentDoc } from "@/components/docs/component-doc";
import { Footer } from "@/components/landing/footer";
import type { ApiProp } from "@/components/docs/api-reference";
import { getComponentSources } from "@/lib/registry";
import { CodeBlock } from "@/components/docs/code-block";
import { highlight } from "@/components/docs/highlight";
import { ParticleSelectDemo } from "@/demos/particle-select-demo";

export const metadata: Metadata = {
  title: "Particle Select",
  description:
    "An accessible select whose menu assembles out of pixel particles, an 8×8 Bayer dither or ASCII characters as it opens and dissolves back into the trigger in the picked option's color. Keyboard support, form submission and CSS variable theming are built in. Works in every browser; with html-in-canvas the particles come from the live menu. Works in any framework.",
  alternates: { canonical: "/docs/components/particle-select" },
};

const DESCRIPTION =
  "A select that builds its menu out of pixels. Particles pour out of the trigger and settle into the options, and picking one dissolves the menu in that option's color and draws it back into the value.";

const USAGE = [
  {
    title: "Give each option a color",
    body: "Particles take the color of the option being picked. Options without one use color, or the text color if that's left out too.",
    fileName: "framework.tsx",
    source: `const frameworks = [
  { value: "react", label: "React", color: "#58c4dc" },
  { value: "vue", label: "Vue", color: "#42b883" },
  { value: "svelte", label: "Svelte", color: "#ff3e00" },
];

<ParticleSelect label="Framework" items={frameworks} defaultValue="react" />`,
  },
  {
    title: "Draw it with dither or ASCII",
    body: "mode changes how the particles are drawn: square pixels by default, an 8×8 Bayer dither that the menu dissolves in through, or flickering ASCII characters. The motion stays the same.",
    fileName: "terminal.tsx",
    source: `<ParticleSelect label="Framework" items={frameworks} mode="ascii" />`,
  },
  {
    title: "Control the value",
    body: "Pass value and onChange to keep the selection in your own state. Leave value out and use defaultValue to let the select hold it.",
    fileName: "plan.tsx",
    source: `const [plan, setPlan] = useState("pro");

<ParticleSelect label="Plan" items={plans} value={plan} onChange={setPlan} />`,
  },
  {
    title: "Submit it with a form",
    body: "With a name, the select writes its value into a hidden input, so it posts with the form like a native select.",
    fileName: "checkout.tsx",
    source: `<form action="/checkout">
  <ParticleSelect name="size" placeholder="Pick a size" items={sizes} />
  <button type="submit">Continue</button>
</form>`,
  },
  {
    title: "Match your theme",
    body: "The select picks its light or dark look from the background behind it. To match your design system, set these CSS variables on the select or any parent. A radius of 999px turns the trigger into a pill.",
    fileName: "globals.css",
    source: `.checkout {
  --ps-bg: var(--popover);
  --ps-fg: var(--popover-foreground);
  --ps-muted: var(--muted-foreground);
  --ps-border: var(--border);
  --ps-hover: var(--accent);
  --ps-ring: var(--ring);
  --ps-radius: 999px;
  --ps-height: 44px;
}`,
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
    entry.fileName.endsWith(".css") ? "```css" : "```tsx",
    entry.source,
    "```",
    "",
  ]),
  "### Keyboard",
  "",
  "Arrow keys move through the options, Enter or Space picks one, Escape closes the menu, Home and End jump to the ends, and typing a letter jumps to the next option that starts with it. Focus stays on the trigger, which is announced as a combobox.",
  "",
  "### CSS variables",
  "",
  "`--ps-bg`, `--ps-fg`, `--ps-muted`, `--ps-border`, `--ps-hover`, `--ps-ring`, `--ps-shadow`, `--ps-radius`, `--ps-gap`, `--ps-height`, `--ps-font-size`, `--ps-max-height`.",
].join("\n");

const API_REFERENCE: ApiProp[] = [
  {
    name: "items",
    description:
      "The options. Each has a value, a label, and optionally a color and disabled.",
    type: "{ value: string; label: string; color?: string; disabled?: boolean }[]",
  },
  {
    name: "value",
    description:
      "Selected value. Pass it with onChange to control the select. null clears it.",
    type: "string | null",
  },
  {
    name: "defaultValue",
    description: "Value selected on mount when value isn't passed.",
    type: "string | null",
  },
  {
    name: "onChange",
    description: "Called with the new value when an option is picked.",
    type: "(value: string) => void",
  },
  {
    name: "onOpenChange",
    description: "Called when the menu opens or closes.",
    type: "(open: boolean) => void",
  },
  {
    name: "label",
    description:
      "Muted text before the value, inside the trigger. It also names the select for screen readers.",
    type: "string",
  },
  {
    name: "placeholder",
    description: "Text shown while nothing is selected.",
    type: "string",
    defaultValue: '"Select"',
  },
  {
    name: "name",
    description: "Name of a hidden input, so the value submits with a form.",
    type: "string",
  },
  {
    name: "disabled",
    description: "Turns the select off.",
    type: "boolean",
    defaultValue: "false",
  },
  {
    name: "color",
    description:
      "Particle color for options without their own, as any CSS color. Defaults to the text color.",
    type: "string",
  },
  {
    name: "mode",
    description:
      'How the particles are drawn: square pixels, an 8×8 Bayer dither, or ASCII characters. Capitalised values ("ASCII") work too.',
    type: '"particle" | "dither" | "ascii"',
    defaultValue: '"particle"',
  },
  {
    name: "particleSize",
    description: "Size of each particle in CSS pixels. In ASCII mode each character takes two.",
    type: "number",
    defaultValue: "4",
  },
  {
    name: "spread",
    description: "How far the cloud billows out around the menu (0 to 1).",
    type: "number",
    defaultValue: "0.5",
  },
  {
    name: "turbulence",
    description: "Swirl in the cloud while the particles fly (0 to 1).",
    type: "number",
    defaultValue: "0.5",
  },
  {
    name: "shade",
    description: "Light and dark variation between particles (0 to 1). In dither mode it shades broad patches of the sheet.",
    type: "number",
    defaultValue: "0.5",
  },
  {
    name: "speed",
    description: "Animation speed multiplier.",
    type: "number",
    defaultValue: "1",
  },
  {
    name: "swatches",
    description: "Show each option's color as a dot in the menu.",
    type: "boolean",
    defaultValue: "true",
  },
  {
    name: "side",
    description:
      'Which side the menu opens on. "auto" opens it upward when there isn\'t room below.',
    type: '"bottom" | "top" | "auto"',
    defaultValue: '"auto"',
  },
  {
    name: "ariaLabel",
    description: "Accessible name when there's no visible label.",
    type: "string",
  },
  {
    name: "className",
    description:
      "Classes applied to the wrapper element. Set a width here; the trigger fills it.",
    type: "string",
  },
];

export default async function ParticleSelectPage() {
  const variants = await Promise.all(
    getComponentSources("particle-select").map(async (file) => ({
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
      html: await highlight(
        entry.source,
        entry.fileName.endsWith(".css") ? "css" : "tsx",
      ),
    })),
  );

  return (
    <div className="page-enter">
      <ComponentDoc
        title="Particle Select"
        description={DESCRIPTION}
        variants={[...variants]}
        installItem="particle-select"
        apiReference={API_REFERENCE}
        usageMarkdown={USAGE_MARKDOWN}
        preview={<ParticleSelectDemo />}
        beforeInstall={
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
        }
      />
      <div className="mx-auto mt-24 w-full max-w-4xl">
        <Footer variant="docs" />
      </div>
    </div>
  );
}
