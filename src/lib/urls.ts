/** Where the browser finds fonts and uploaded images. The static demo replaces this file with its own. */
export const fontUrl = (file: string) => `/fonts/${file}`;
export const assetUrl = (block: { assetId?: string }): string | undefined => (block.assetId ? `/api/assets/${block.assetId}` : undefined);
