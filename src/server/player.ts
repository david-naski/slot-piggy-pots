/**
 * The player to use when the launch URL names none (`?playerId=`).
 *
 * Every visitor gets their own random guest player instead of one shared default, so
 * balances, bonus states and round history never mix between people. The id is kept in
 * sessionStorage: a reload in the same tab keeps the same player (an unfinished bonus
 * resumes), a new tab or a new visitor starts a fresh one. The engine creates the player
 * with the default balance on its first /init.
 *
 * The same id is returned for the whole page, so every Connector of the page agrees.
 * (Same as guestPlayerId() in @naskistudios/slot-kit 0.6.1+, kept here so it works with any kit version.)
 */
const STORAGE_KEY = "naski.guestPlayerId";
let cached: string | undefined;

function randomId(): string {
  const c = typeof crypto !== "undefined" ? crypto : undefined;
  if (c && typeof c.randomUUID === "function") return c.randomUUID();
  const bytes = new Uint8Array(16);
  if (c && typeof c.getRandomValues === "function") c.getRandomValues(bytes);
  else for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

export function guestPlayerId(): string {
  if (cached) return cached;
  try {
    cached = sessionStorage.getItem(STORAGE_KEY) || undefined;
  } catch {
    /* storage blocked (private mode, sandboxed iframe): keep it for this page only */
  }
  if (!cached) {
    cached = `guest-${randomId()}`;
    try {
      sessionStorage.setItem(STORAGE_KEY, cached);
    } catch {
      /* see above */
    }
  }
  return cached;
}
