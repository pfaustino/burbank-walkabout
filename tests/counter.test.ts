import { describe, expect, it } from 'vitest'
import { buyHint, counterOffer, paidLine, shortLine } from '../src/world/counter.ts'

describe('counter sales', () => {
  it('prices a cafe, a bakery, a restaurant, a market, and a clothing shop', () => {
    expect(counterOffer({ businessKind: 'cafe', title: 'Counter Coffee', room: 'restaurant' })).toMatchObject({
      item: 'a coffee',
      price: 3,
      carry: 'cup',
    })
    expect(counterOffer({ businessKind: 'bakery', title: 'Porto', room: 'restaurant' })?.item).toBe('a pastry')
    expect(counterOffer({ businessKind: 'ice_cream', title: 'Scoop', room: 'restaurant' })?.item).toBe('a scoop')
    expect(counterOffer({ businessKind: 'tea', title: 'Leaf', room: 'restaurant' })?.price).toBe(3)
    expect(counterOffer({ businessKind: 'restaurant', title: 'Grill', room: 'restaurant' })).toMatchObject({
      item: 'a plate',
      price: 6,
      carry: 'bag',
    })
    expect(counterOffer({ businessKind: 'fast_food', title: 'Stand', room: 'restaurant' })?.item).toBe('a plate')
    expect(counterOffer({ businessKind: 'bar', title: 'Room', room: 'restaurant' })).toMatchObject({
      item: 'a drink',
      price: 6,
      carry: 'cup',
    })
    expect(counterOffer({ businessKind: 'convenience', title: 'Mart', room: 'shop' })).toMatchObject({
      item: 'a cold drink',
      price: 2,
      carry: 'cup',
    })
    expect(counterOffer({ businessKind: 'supermarket', title: 'Market', room: 'shop' })?.price).toBe(2)
    expect(counterOffer({ businessKind: 'clothes', title: 'Rack', room: 'shop' })).toMatchObject({
      item: 'a jacket',
      price: 18,
      carry: 'jacket',
    })
  })

  it('reads the shop name when the business tag is generic', () => {
    expect(counterOffer({ businessKind: 'yes', title: "Porto's Bakery", room: 'shop' })?.item).toBe('a pastry')
    expect(counterOffer({ businessKind: null, title: 'Olive Boutique', room: 'shop' })?.item).toBe('a jacket')
    expect(counterOffer({ businessKind: null, title: 'Corner Grill', room: 'residential' })?.item).toBe('a plate')
  })

  it('sells a plate in a restaurant room and nothing in a home, office, hall, or pharmacy', () => {
    expect(counterOffer({ businessKind: null, title: 'Room', room: 'restaurant' })?.item).toBe('a plate')
    expect(counterOffer({ businessKind: null, title: 'Home', room: 'residential' })).toBeNull()
    expect(counterOffer({ businessKind: null, title: 'Office', room: 'office' })).toBeNull()
    expect(counterOffer({ businessKind: null, title: 'Burbank City Hall', room: 'civic' })).toBeNull()
    expect(counterOffer({ businessKind: null, title: 'Olive Inn', room: 'hotel' })).toBeNull()
    expect(counterOffer({ businessKind: 'pharmacy', title: 'Pharmacy', room: 'shop' })).toBeNull()
    expect(counterOffer({ businessKind: null, title: 'Shop', room: 'shop' })).toBeNull()
  })

  it('names the price on the hint and in the reply', () => {
    const coffee = counterOffer({ businessKind: 'cafe', title: 'Cafe', room: 'restaurant' })!
    expect(buyHint(coffee)).toBe('F to buy a coffee · $3')
    expect(paidLine(coffee)).toBe('Here you go, a coffee.')
    expect(shortLine(coffee)).toBe("That's $3.")
  })
})
