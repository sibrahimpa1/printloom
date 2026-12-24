/** Date `days` days before now (kept out of components so render stays pure). */
export function daysAgo(days: number): Date {
  return new Date(Date.now() - days * 86_400_000);
}

export const date = (d: Date) => d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
export const dateTime = (d: Date) => d.toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

export function timeAgo(d: Date): string {
  const s = Math.round((Date.now() - d.getTime()) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return s < 30 * 86400 ? `${Math.round(s / 86400)} d ago` : date(d);
}
