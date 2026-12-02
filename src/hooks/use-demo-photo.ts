import { useSyncExternalStore } from "react";

import { PAINTINGS } from "@/lib/paintings";

const pageOffsets = new Map<string, number>();

function readLastOffset(key: string) {
  try {
    const stored = window.sessionStorage.getItem(key);
    return stored === null ? -1 : Number(stored);
  } catch {
    return -1;
  }
}

function storeLastOffset(key: string, offset: number) {
  try {
    window.sessionStorage.setItem(key, String(offset));
  } catch {
    return;
  }
}

function pageOffset() {
  const page = window.location.pathname;
  let offset = pageOffsets.get(page);
  if (offset === undefined) {
    const key = `canvasui:demo-photo:${page}`;
    const last = readLastOffset(key);
    const options = PAINTINGS.map((_, index) => index).filter((index) => index !== last);
    offset = options[Math.floor(Math.random() * options.length)] ?? 0;
    pageOffsets.set(page, offset);
    storeLastOffset(key, offset);
  }
  return offset;
}

const subscribeToNothing = () => () => {};

export function useDemoPhotoOffset(): number | null {
  return useSyncExternalStore(subscribeToNothing, pageOffset, () => null);
}
