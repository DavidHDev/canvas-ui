import { COMPONENTS, type ComponentEntry } from "@/data/components";

export const ORDERED_COMPONENTS: ComponentEntry[] = COMPONENTS;

export const NEWEST_COMPONENTS: ComponentEntry[] = [...COMPONENTS].sort((a, b) =>
  b.added.localeCompare(a.added),
);

const BY_HREF = new Map(COMPONENTS.map((entry) => [entry.href, entry]));

export const getComponent = (href: string) => BY_HREF.get(href);
