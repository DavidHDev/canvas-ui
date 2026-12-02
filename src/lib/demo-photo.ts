import { PAINTINGS } from "@/lib/paintings";

export type PhotoTone = "light" | "dark";

const PHOTO_IDS = PAINTINGS.map((painting) => painting.id);

export function photoUrl(index = 0, tone?: PhotoTone, width = 1600) {
  void tone;
  const id = PHOTO_IDS[((index % PHOTO_IDS.length) + PHOTO_IDS.length) % PHOTO_IDS.length];
  return `https://images.unsplash.com/${id}?q=72&w=${width}&auto=format&fit=crop`;
}

export function photoSrcSet(index: number) {
  return [1280, 1920, 2800].map((width) => `${photoUrl(index, undefined, width)} ${width}w`).join(", ");
}

export const PHOTOS = PHOTO_IDS.map((_, index) => photoUrl(index));
