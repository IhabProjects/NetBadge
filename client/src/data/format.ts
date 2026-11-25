const pad = (n: number) => String(n).padStart(2, '0');

/** 18:42 */
export const clock = (ms: number) => {
  const d = new Date(ms);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

/** 02:14 (offset into a recording) */
export const offset = (sec: number) => `${pad(Math.floor(sec / 60))}:${pad(Math.floor(sec % 60))}`;

/** 6 min / <1 min */
export const minutes = (sec: number) => (sec < 60 ? '<1 min' : `${Math.round(sec / 60)} min`);

export const LOW_CONFIDENCE = 0.7;

/** "Today" / "Yesterday" / "Mon 24 Nov" */
export const dayLabel = (ms: number) => {
  const d = new Date(ms);
  const start = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((start(new Date()) - start(d)) / 86_400_000);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Yesterday';
  return d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
};
