const JACKET_KEY = 'burbank-jacket'

function jacketKey(name: string): string {
  return `${JACKET_KEY}:${name}`
}

/** The shirt color saved for this name, or nothing if they have not bought a jacket. */
export function readJacket(name: string): string | null {
  try {
    const raw = localStorage.getItem(jacketKey(name))
    if (!raw || !/^#[0-9a-fA-F]{6}$/.test(raw)) return null
    return raw
  } catch {
    return null
  }
}

export function writeJacket(name: string, color: string): void {
  try {
    localStorage.setItem(jacketKey(name), color)
  } catch {
    /* Private browsing keeps the jacket for this visit. */
  }
}
