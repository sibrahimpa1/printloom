import type * as Real from "../src/lib/urls";
import type { Asset } from "./store";

/** Browser versions of src/lib/urls: fonts sit under the site's base path, images are blobs from the browser's storage. */
export const fontUrl: typeof Real.fontUrl = (file) => `${import.meta.env.BASE_URL}fonts/${file}`;

const images = new Map<string, string>();
export const assetUrl: typeof Real.assetUrl = (block) => images.get(block.assetId ?? "");

export function showImage({ id, mime, data }: Asset) {
  if (!images.has(id)) images.set(id, URL.createObjectURL(new Blob([new Uint8Array(data)], { type: mime })));
}
