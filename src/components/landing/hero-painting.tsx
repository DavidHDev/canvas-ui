"use client";

import { useEffect, useState, useSyncExternalStore, type CSSProperties } from "react";

export interface HeroPaintingEntry {
  /** Unsplash photo id of the museum's scan. */
  id: string;
  /** Title as the museum lists it. */
  title: string;
  /** Artist, left out when the museum does not name one. */
  artist?: string;
  /** Year or span the work is dated to, left out when undated. */
  date?: string;
  /** Museum that holds the work. */
  museum: string;
}

const PAINTINGS: HeroPaintingEntry[] = [
  {
    id: "photo-1787486432807-f2a89455b82c",
    title: "October in the Marshes",
    artist: "John Frederick Kensett",
    date: "1872",
    museum: "The Metropolitan Museum of Art",
  },
  {
    id: "photo-1703593191680-03d4faa034b3",
    title: "Romantic Landscape",
    artist: "Attributed to Eugen Ruckteschell",
    date: "1850",
    museum: "Art Museum of Estonia",
  },
  {
    id: "photo-1774013655447-0c95a010baa5",
    title: "Chestnut Trees in Bloom",
    artist: "William Henry Holmes",
    museum: "Smithsonian American Art Museum",
  },
  {
    id: "photo-1681238336972-6161627c314a",
    title: "Pelorus Sound, New Zealand",
    artist: "William Baker",
    museum: "Te Papa Tongarewa",
  },
  {
    id: "photo-1700407413528-5814c40b3ad6",
    title: "Italian Landscape with Draftsman",
    date: "1650–1692",
    museum: "Rijksmuseum",
  },
  {
    id: "photo-1685391722227-df9eec0583ec",
    title: "Mount Starr King, Yosemite",
    artist: "Albert Bierstadt",
    date: "1866",
    museum: "The Cleveland Museum of Art",
  },
  {
    id: "photo-1763491905755-185326526e9e",
    title: "Banks of the Seine, Vétheuil",
    artist: "Claude Monet",
    date: "1880",
    museum: "National Gallery of Art",
  },
];

const LAST_PAINTING_KEY = "canvasui:hero-painting";

let chosenPainting: number | null = null;

function readLastPainting() {
  try {
    const stored = window.sessionStorage.getItem(LAST_PAINTING_KEY);
    return stored === null ? -1 : Number(stored);
  } catch {
    return -1;
  }
}

function storeLastPainting(index: number) {
  try {
    window.sessionStorage.setItem(LAST_PAINTING_KEY, String(index));
  } catch {
    return;
  }
}

function pickPainting() {
  if (chosenPainting === null) {
    const last = readLastPainting();
    const options = PAINTINGS.map((_, index) => index).filter((index) => index !== last);
    chosenPainting = options[Math.floor(Math.random() * options.length)] ?? 0;
    storeLastPainting(chosenPainting);
  }
  return chosenPainting;
}

const subscribeToNothing = () => () => {};

export function useHeroPainting(): HeroPaintingEntry | null {
  const index = useSyncExternalStore(subscribeToNothing, pickPainting, () => null);
  return index === null ? null : PAINTINGS[index];
}

function paintingUrl(id: string, width: number) {
  return `https://images.unsplash.com/${id}?q=75&w=${width}&auto=format&fit=crop&vib=50&sat=10&con=10`;
}

export function paintingImageProps(painting: HeroPaintingEntry) {
  return {
    src: paintingUrl(painting.id, 2032),
    srcSet: [1280, 1920, 2800]
      .map((width) => `${paintingUrl(painting.id, width)} ${width}w`)
      .join(", "),
    sizes: "(min-width: 1152px) 72rem, 100vw",
    crossOrigin: "anonymous" as const,
  };
}

export function PaintingImage({
  painting,
  className = "",
  style,
}: {
  painting: HeroPaintingEntry;
  className?: string;
  style?: CSSProperties;
}) {
  const [loaded, setLoaded] = useState(false);

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      {...paintingImageProps(painting)}
      alt=""
      onLoad={() => setLoaded(true)}
      style={style}
      className={`object-cover transition-opacity duration-700 ease-out motion-reduce:transition-none ${
        loaded ? "opacity-100" : "opacity-0"
      } ${className}`}
    />
  );
}

let paintingReady = false;
const readyListeners = new Set<() => void>();

function markPaintingReady() {
  if (paintingReady) return;
  paintingReady = true;
  for (const listener of readyListeners) listener();
}

function subscribeToReady(listener: () => void) {
  readyListeners.add(listener);
  return () => {
    readyListeners.delete(listener);
  };
}

export function usePaintingReady() {
  return useSyncExternalStore(
    subscribeToReady,
    () => paintingReady,
    () => false,
  );
}

export function HeroPainting() {
  const painting = useHeroPainting();
  const ready = usePaintingReady();

  useEffect(() => {
    if (!painting) return;
    const timer = window.setTimeout(markPaintingReady, 8000);
    return () => window.clearTimeout(timer);
  }, [painting]);

  if (!painting) return null;

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      {...paintingImageProps(painting)}
      alt=""
      decoding="async"
      onLoad={(event) => {
        event.currentTarget.decode().catch(() => undefined).finally(markPaintingReady);
      }}
      onError={markPaintingReady}
      className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-[900ms] ease-out motion-reduce:duration-300 ${
        ready ? "opacity-100" : "opacity-0"
      }`}
    />
  );
}
