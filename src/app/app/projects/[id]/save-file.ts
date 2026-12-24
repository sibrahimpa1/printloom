import { attachmentName } from "@/lib/names";

/** Save an answer as a file under the name the server gave it. */
export async function saveFile(res: Response, fallback: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(await res.blob());
  a.download = attachmentName(res.headers.get("content-disposition")) ?? fallback;
  a.click();
  URL.revokeObjectURL(a.href);
}
