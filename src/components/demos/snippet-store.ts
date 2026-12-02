export interface DemoSnippet {
  component: string;
  props: Record<string, unknown>;
  /** The component takes no children (a control rather than a wrapper). */
  selfClosing?: boolean;
}

export class JsxCode {
  constructor(readonly code: string) {}
}

let current: DemoSnippet | null = null;

export function publishDemoSnippet(snippet: DemoSnippet | null) {
  current = snippet;
}

export function getDemoSnippet(): DemoSnippet | null {
  return current;
}

const fmtNum = (n: number) => String(Math.round(n * 10000) / 10000);

function fmtJsxProp(key: string, value: unknown): string | null {
  if (value === undefined || value === null || typeof value === "function") {
    return null;
  }
  if (value instanceof JsxCode) return `${key}={${value.code}}`;
  if (typeof value === "string") return `${key}=${JSON.stringify(value)}`;
  if (typeof value === "boolean") return value ? key : `${key}={false}`;
  if (typeof value === "number") return `${key}={${fmtNum(value)}}`;
  if (Array.isArray(value)) {
    const items = value.map((item) =>
      typeof item === "number" ? fmtNum(item) : JSON.stringify(item),
    );
    return `${key}={[${items.join(", ")}]}`;
  }
  return `${key}={${JSON.stringify(value)}}`;
}

export function buildConfiguredJsx(
  component: string,
  props: Record<string, unknown>,
  selfClosing = false,
) {
  const lines = Object.entries(props)
    .map(([key, value]) => fmtJsxProp(key, value))
    .filter((line): line is string => line !== null)
    .map((line) => `  ${line}`);
  if (selfClosing) return [`<${component}`, ...lines, `/>`].join("\n");
  return [
    `<${component}`,
    ...lines,
    `>`,
    `  {/* your content */}`,
    `</${component}>`,
  ].join("\n");
}
