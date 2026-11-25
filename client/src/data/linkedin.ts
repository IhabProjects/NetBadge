/** Accepts "linkedin.com/in/x", "www.linkedin.com/in/x/", full https URL. Returns canonical URL or null. */
export function normalizeLinkedIn(input: string): string | null {
  const s = input.trim();
  if (!s) return null;
  const m = s.match(/^(?:https?:\/\/)?(?:[a-z]{2,3}\.)?(?:www\.)?linkedin\.com\/in\/([A-Za-z0-9\-_%]{3,100})\/?(?:[?#].*)?$/i);
  return m ? `https://www.linkedin.com/in/${m[1]}` : null;
}

/** "mahmoud-tatari-4b2a1" -> "Mahmoud Tatari". A suggestion only; the user confirms. */
export function nameFromLinkedIn(url: string): string {
  const slug = url.split('/in/')[1]?.replace(/\/$/, '') ?? '';
  return decodeURIComponent(slug)
    .split('-')
    .filter((w) => w && !/\d/.test(w) && w.length > 1)
    .slice(0, 3)
    .map((w) => w[0].toUpperCase() + w.slice(1).toLowerCase())
    .join(' ');
}
