import { createApi, type Api } from "./api";
import { seed } from "./seed";
import { openStore, type Store } from "./store";
import { showImage } from "./urls";

export let api: Api;
export let store: Store;

/** Open the browser's storage, fill it on the first visit and answer the app's own API calls from it. */
export async function start() {
  store = await openStore();
  await seed(store);
  api = createApi(store, showImage);
  window.fetch = async (input, init) => {
    const req = new Request(input instanceof Request ? input : new URL(input, location.origin), init);
    if (new URL(req.url).pathname.startsWith("/api/")) return api.fetch(req);
    throw new TypeError("The demo makes no network requests.");
  };
}

export const reset = () => seed(store, true);
