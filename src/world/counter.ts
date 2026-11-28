/** What the counter sells. `item` includes its article, as in "a coffee". */
export type CounterOffer = {
  item: string
  price: number
  /** A jacket recolors the shirt. A cup or a bag stays in the hand. */
  carry: 'cup' | 'bag' | 'jacket'
}

/** Worn after a clothing counter. Saved beside the cash, under the player's name. */
export const JACKET_COLOR = '#3d4f73'

const COFFEE: CounterOffer = { item: 'a coffee', price: 3, carry: 'cup' }
const PASTRY: CounterOffer = { item: 'a pastry', price: 3, carry: 'bag' }
const SCOOP: CounterOffer = { item: 'a scoop', price: 3, carry: 'cup' }
const PLATE: CounterOffer = { item: 'a plate', price: 6, carry: 'bag' }
const DRINK: CounterOffer = { item: 'a drink', price: 6, carry: 'cup' }
const COOLER: CounterOffer = { item: 'a cold drink', price: 2, carry: 'cup' }
const JACKET: CounterOffer = { item: 'a jacket', price: 18, carry: 'jacket' }

const BY_KIND: Record<string, CounterOffer> = {
  cafe: COFFEE,
  coffee: COFFEE,
  tea: COFFEE,
  bakery: PASTRY,
  pastry: PASTRY,
  confectionery: PASTRY,
  ice_cream: SCOOP,
  restaurant: PLATE,
  fast_food: PLATE,
  food_court: PLATE,
  deli: PLATE,
  bar: DRINK,
  pub: DRINK,
  biergarten: DRINK,
  convenience: COOLER,
  supermarket: COOLER,
  variety_store: COOLER,
  clothes: JACKET,
  department_store: JACKET,
}

const BY_TITLE: { test: RegExp; offer: CounterOffer }[] = [
  { test: /ice cream|gelato|\bscoop\b/i, offer: SCOOP },
  { test: /bakery|pastry|donut|doughnut/i, offer: PASTRY },
  { test: /coffee|cafe|café|\btea\b/i, offer: COFFEE },
  { test: /\bbar\b|\bpub\b|biergarten/i, offer: DRINK },
  { test: /restaurant|grill|diner|bistro|fast food|food court|\bdeli\b/i, offer: PLATE },
  { test: /convenience|supermarket|grocery|\bmarket\b/i, offer: COOLER },
  { test: /boutique|thrift|cloth|apparel|tailor|department/i, offer: JACKET },
]

/** One thing for sale, or nothing in a home, an office, a civic room, or a shop with no counter goods. */
export function counterOffer(input: {
  businessKind: string | null
  title: string
  room: string
}): CounterOffer | null {
  const known = input.businessKind ? BY_KIND[input.businessKind] : undefined
  if (known) return known
  for (const row of BY_TITLE) {
    if (row.test.test(input.title)) return row.offer
  }
  if (input.room === 'restaurant') return PLATE
  return null
}

/** The nearby line while you stand at the counter. */
export function buyHint(offer: CounterOffer): string {
  return `F to buy ${offer.item} · $${offer.price}`
}

export function paidLine(offer: CounterOffer): string {
  return `Here you go, ${offer.item}.`
}

export function shortLine(offer: CounterOffer): string {
  return `That's $${offer.price}.`
}
