/** Date `days` days before now (kept out of components so render stays pure). */
export function daysAgo(days: number): Date {
  return new Date(Date.now() - days * 86_400_000);
}
