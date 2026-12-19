/** Plain facts for the home screen: recency and free space. */

/** "Just now", "12 min ago", "3 h ago", "Yesterday", "Tuesday", "Dec 4". */
export function timeAgo(at: number, now: Date): string {
  const diff = Math.max(0, now.getTime() - at);
  const min = Math.floor(diff / 60_000);
  if (min < 1) return 'Just now';
  if (min < 60) return `${min} min ago`;
  const then = new Date(at);
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  if (at >= startOfToday) return `${Math.floor(min / 60)} h ago`;
  const days = Math.ceil((startOfToday - at) / 86_400_000);
  if (days <= 1) return 'Yesterday';
  if (days < 7) return then.toLocaleDateString('en-US', { weekday: 'long' });
  return then.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

/** "5.2 GB free", "14 GB free", "640 MB free" (decimal units, like Android's storage screen). */
export function freeSpace(bytes: number): string {
  const gb = bytes / 1e9;
  if (gb < 1) return `${Math.round(bytes / 1e6)} MB free`;
  return `${gb >= 10 ? Math.round(gb) : gb.toFixed(1)} GB free`;
}
