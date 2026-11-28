import { recognitionAvailable } from '../voice/speech.ts'

export class Hud {
  private readonly handlers: {
    onSay: (text: string) => void
    onMic: () => void
    onHear: (enabled: boolean) => void
    onPay?: (which: 'fare' | 'tip') => void
    coinInto?: () => { x: number; y: number }
    onJobs: (deliveries: boolean, fares: boolean) => void
  }
  private readonly place: HTMLElement
  private readonly nearby: HTMLElement
  private readonly net: HTMLElement
  private readonly transcript: HTMLElement
  private readonly subtitle: HTMLElement
  private readonly input: HTMLInputElement
  private readonly mic: HTMLButtonElement
  private readonly order: HTMLElement
  private readonly orderLine: HTMLElement
  private readonly orderHint: HTMLElement
  private readonly orderAway: HTMLElement
  private readonly score: HTMLElement
  private readonly cashPop: HTMLElement
  private readonly coach: HTMLElement
  private readonly coachWalk: HTMLElement
  private readonly coachLook: HTMLElement
  private readonly coachMore: HTMLElement
  private cash = 0
  private readonly cashKey: string
  private subTimer = 0
  private fareHeld = false

  constructor(playerName: string, handlers: {
    onSay: (text: string) => void
    onMic: () => void
    onHear: (enabled: boolean) => void
    onPay?: (which: 'fare' | 'tip') => void
    coinInto?: () => { x: number; y: number }
    onJobs: (deliveries: boolean, fares: boolean) => void
  }) {
    this.handlers = handlers
    this.cashKey = cashKey(playerName)
    this.place = must('#place')
    this.nearby = must('#nearby')
    this.net = must('#net-status')
    this.transcript = must('#transcript')
    this.subtitle = must('#subtitle')
    this.input = must('#say-input') as HTMLInputElement
    this.mic = must('#mic') as HTMLButtonElement
    this.order = must('#order')
    this.orderLine = must('#order-line')
    this.orderHint = must('#order-hint')
    this.orderAway = must('#order-away')
    this.score = must('#score')
    this.cashPop = must('#cash-pop')
    this.cash = readCash(this.cashKey)
    this.score.textContent = `$${this.cash}`
    this.coach = must('#coach')
    this.coachWalk = must('#coach-walk')
    this.coachLook = must('#coach-look')
    this.coachMore = must('#coach-more')

    const form = must('#talk-bar') as HTMLFormElement
    form.addEventListener('submit', (event) => {
      event.preventDefault()
      const text = this.input.value
      this.input.value = ''
      this.handlers.onSay(text)
    })
    this.mic.addEventListener('click', () => this.handlers.onMic())
    if (!recognitionAvailable()) this.mic.title = 'This browser has no speech recognition. Type instead.'
    const hear = must('#hear') as HTMLInputElement
    hear.addEventListener('change', () => this.handlers.onHear(hear.checked))

    this.setStatus('WASD walk · Shift run · right-drag look · Space hop · E talk · V mic · F enter, drive, or ride · H helicopter · M map')
    this.mountJobs()
    this.mountCoach()
  }

  private mountJobs(): void {
    const deliveries = must('#job-deliveries') as HTMLButtonElement
    const fares = must('#job-fares') as HTMLButtonElement
    const toggle = (button: HTMLButtonElement) => {
      button.addEventListener('click', () => {
        const on = button.getAttribute('aria-pressed') !== 'true'
        button.setAttribute('aria-pressed', on ? 'true' : 'false')
        this.handlers.onJobs(deliveries.getAttribute('aria-pressed') === 'true', fares.getAttribute('aria-pressed') === 'true')
      })
    }
    toggle(deliveries)
    toggle(fares)
  }

  /** The fare ribbon stays hidden until they have walked and looked. */
  get holdingFare(): boolean {
    return this.fareHeld
  }

  /** WASD clears after enough keypresses, then the card moves on to looking. */
  markControls(walk: boolean, look: boolean): void {
    if (this.fareHeld) {
      this.coachWalk.hidden = walk
      this.coachLook.hidden = !walk
    }
    if (!this.fareHeld || !walk || !look) return
    this.fareHeld = false
    this.coach.hidden = true
    if (this.orderLine.textContent) this.order.hidden = false
    try {
      localStorage.setItem('burbank-coach', '1')
    } catch {
      /* The lesson stays finished for this visit. */
    }
  }

  private mountCoach(): void {
    const ok = must('#coach-ok') as HTMLButtonElement
    ok.addEventListener('click', () => {
      this.coach.hidden = true
      try {
        localStorage.setItem('burbank-coach', '1')
      } catch {
        /* The card stays dismissed for this visit. */
      }
    })
    this.dragCoach(this.coach)
    let seen = false
    try {
      seen = localStorage.getItem('burbank-coach') === '1'
    } catch {
      /* Private browsing still shows the card. */
    }
    this.fareHeld = !seen
    this.coach.hidden = seen
    this.coachMore.hidden = true
  }

  showCoach(): void {
    this.coach.hidden = false
    this.coachMore.hidden = this.fareHeld
  }

  private dragCoach(coach: HTMLElement): void {
    let drag: { x: number; y: number; pointer: number } | null = null
    const move = (event: PointerEvent): void => {
      if (!drag || event.pointerId !== drag.pointer) return
      const maxX = Math.max(0, window.innerWidth - coach.offsetWidth)
      const maxY = Math.max(0, window.innerHeight - coach.offsetHeight)
      const x = Math.min(maxX, Math.max(0, event.clientX - drag.x))
      const y = Math.min(maxY, Math.max(0, event.clientY - drag.y))
      coach.style.left = `${x}px`
      coach.style.top = `${y}px`
    }
    const stop = (event: PointerEvent): void => {
      if (!drag || event.pointerId !== drag.pointer) return
      drag = null
      coach.classList.remove('is-dragging')
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', stop)
      window.removeEventListener('pointercancel', stop)
    }
    coach.addEventListener('pointerdown', (event) => {
      if (event.button !== 0 || drag) return
      if ((event.target as HTMLElement).closest('button')) return
      const box = coach.getBoundingClientRect()
      drag = { x: event.clientX - box.left, y: event.clientY - box.top, pointer: event.pointerId }
      coach.style.left = `${box.left}px`
      coach.style.top = `${box.top}px`
      coach.style.transform = 'none'
      coach.classList.add('is-dragging')
      window.addEventListener('pointermove', move)
      window.addEventListener('pointerup', stop)
      window.addEventListener('pointercancel', stop)
    })
  }

  setPlace(text: string): void {
    if (this.place.textContent !== text) this.place.textContent = text
  }

  setNearby(text: string): void {
    if (this.nearby.textContent !== text) this.nearby.textContent = text
  }

  setNet(text: string): void {
    if (this.net.textContent !== text) this.net.textContent = text
  }

  setStatus(text: string): void {
    const status = must('#status')
    status.textContent = text
  }

  setOrder(text: string | null, dropoff = false): void {
    if (!text) {
      this.order.hidden = true
      this.orderLine.textContent = ''
      this.orderAway.textContent = ''
      this.orderHint.hidden = true
      this.order.classList.remove('dropoff')
      return
    }
    if (this.orderLine.textContent !== text) this.orderLine.textContent = text
    this.order.classList.toggle('dropoff', dropoff)
    this.order.hidden = this.fareHeld
  }

  /** Second line of the fare ribbon. Null hides it. */
  setJobHint(text: string | null): void {
    if (this.order.hidden) return
    if (!text) {
      this.orderHint.hidden = true
      return
    }
    if (this.orderHint.textContent !== text) this.orderHint.textContent = text
    this.orderHint.hidden = false
  }

  /** Metres to the stop, at the end of the fare ribbon. */
  setOrderDistance(text: string): void {
    if (this.orderAway.textContent !== text) this.orderAway.textContent = text
  }

  /** Take dollars for a counter purchase. False when the pocket is short, and the total stays. */
  spend(amount: number, into: { x: number; y: number }): boolean {
    if (amount < 1 || this.cash < amount) return false
    this.cash -= amount
    this.score.textContent = `$${this.cash}`
    writeCash(this.cashKey, this.cash)
    const pop = document.createElement('div')
    pop.className = 'cash-float spent'
    const base = document.createElement('strong')
    base.textContent = `-$${amount}`
    pop.append(base)
    pop.addEventListener('animationend', () => pop.remove())
    this.cashPop.append(pop)
    const from = this.score.getBoundingClientRect()
    this.flyCoins(from.left + from.width / 2, from.top + from.height / 2, into.x, into.y, 5, 0)
    return true
  }

  addPay(fare: number, tip: number): void {
    this.cash += fare + tip
    this.score.textContent = `$${this.cash}`
    writeCash(this.cashKey, this.cash)
    const pop = document.createElement('div')
    pop.className = 'cash-float'
    const base = document.createElement('strong')
    base.textContent = `+$${fare}`
    pop.append(base)
    let extra: HTMLElement | null = null
    if (tip > 0) {
      extra = document.createElement('span')
      extra.textContent = `+$${tip} tip`
      pop.append(extra)
    }
    pop.addEventListener('animationend', () => pop.remove())
    this.cashPop.append(pop)
    this.tossCoins(base, 5, 0)
    this.handlers.onPay?.('fare')
    if (extra) {
      this.tossCoins(extra, 4, 180)
      window.setTimeout(() => this.handlers.onPay?.('tip'), 180)
    }
  }

  private tossCoins(from: HTMLElement, count: number, delay: number): void {
    const into = this.handlers.coinInto?.()
    if (!into) return
    const box = from.getBoundingClientRect()
    this.flyCoins(box.left + box.width / 2, box.top + box.height / 2, into.x, into.y, count, delay)
  }

  private flyCoins(sx: number, sy: number, dx: number, dy: number, count: number, delay: number): void {
    for (let i = 0; i < count; i++) {
      const coin = document.createElement('div')
      coin.className = 'pay-coin'
      coin.append(document.createElement('i'))
      const spread = (i - (count - 1) / 2) * 16
      coin.style.left = `${sx + spread}px`
      coin.style.top = `${sy}px`
      document.body.append(coin)
      const ms = 760 + i * 30
      const wait = delay + i * 45
      window.setTimeout(() => {
        coin.style.transition = `left ${ms}ms cubic-bezier(0.2, 0.65, 0.2, 1), top ${ms}ms cubic-bezier(0.15, 0.55, 0.2, 1)`
        coin.style.left = `${dx + spread * 0.25}px`
        coin.style.top = `${dy}px`
      }, wait)
      window.setTimeout(() => coin.remove(), wait + ms + 60)
    }
  }

  setDraft(text: string): void {
    this.input.value = text
  }

  setPlaceholder(text: string): void {
    if (this.input.placeholder !== text) this.input.placeholder = text
  }

  setMic(active: boolean): void {
    this.mic.textContent = active ? 'Stop' : 'Mic'
    this.mic.setAttribute('aria-pressed', active ? 'true' : 'false')
  }

  focusTalk(): void {
    this.input.focus()
  }

  pushLine(speaker: string, text: string): void {
    const row = document.createElement('p')
    const who = document.createElement('strong')
    who.textContent = speaker
    row.append(who, document.createTextNode(` ${text}`))
    this.transcript.append(row)
    while (this.transcript.childElementCount > 12) this.transcript.firstElementChild?.remove()
    this.transcript.scrollTop = this.transcript.scrollHeight
  }

  setSubtitle(speaker: string, text: string): void {
    this.subtitle.textContent = `${speaker}: ${text}`
    window.clearTimeout(this.subTimer)
    this.subTimer = window.setTimeout(() => {
      this.subtitle.textContent = ''
    }, 7000)
  }
}

const CASH_KEY = 'burbank-cash'

function cashKey(name: string): string {
  return `${CASH_KEY}:${name}`
}

function parseCash(raw: string): number {
  const n = Number(raw)
  if (!Number.isFinite(n) || n < 0) return 0
  return Math.floor(n)
}

function readCash(key: string): number {
  try {
    const own = localStorage.getItem(key)
    if (own !== null) return parseCash(own)
    const shared = localStorage.getItem(CASH_KEY)
    if (shared === null) return 0
    const amount = parseCash(shared)
    localStorage.setItem(key, String(amount))
    localStorage.removeItem(CASH_KEY)
    return amount
  } catch {
    return 0
  }
}

function writeCash(key: string, cash: number): void {
  try {
    localStorage.setItem(key, String(cash))
  } catch {
    /* Private browsing keeps the total for this visit. */
  }
}

function must(selector: string): HTMLElement {
  const node = document.querySelector(selector)
  if (!(node instanceof HTMLElement)) throw new Error(`Missing ${selector}`)
  return node
}
