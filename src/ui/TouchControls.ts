/** On-screen W A S D, F, and M. A finger drag on the view looks around. */
type TouchActions = {
  hold(code: string): void
  release(code: string): void
  look(dx: number, dy: number): void
  use(): void
  map(): void
}

export class TouchControls {
  private readonly move = must('#touch-move')
  private readonly use = must<HTMLButtonElement>('#touch-use')
  private readonly map = must<HTMLButtonElement>('#touch-map')
  private readonly held = new Map<number, HTMLButtonElement>()
  private readonly canvas: HTMLCanvasElement
  private readonly actions: TouchActions
  private lookId = -1
  private lookX = 0
  private lookY = 0

  constructor(canvas: HTMLCanvasElement, actions: TouchActions) {
    this.canvas = canvas
    this.actions = actions
    for (const button of this.move.querySelectorAll<HTMLButtonElement>('button[data-key]')) {
      button.addEventListener('pointerdown', this.onHoldDown)
      button.addEventListener('pointerup', this.onHoldUp)
      button.addEventListener('pointercancel', this.onHoldUp)
    }
    this.use.addEventListener('pointerdown', this.onTapDown)
    this.use.addEventListener('pointerup', this.onUseUp)
    this.use.addEventListener('pointercancel', this.onTapCancel)
    this.map.addEventListener('pointerdown', this.onTapDown)
    this.map.addEventListener('pointerup', this.onMapUp)
    this.map.addEventListener('pointercancel', this.onTapCancel)
    this.move.addEventListener('contextmenu', this.onMenu)
    this.use.addEventListener('contextmenu', this.onMenu)
    this.map.addEventListener('contextmenu', this.onMenu)
    this.canvas.addEventListener('pointerdown', this.onLookDown)
    this.canvas.addEventListener('pointermove', this.onLookMove)
    this.canvas.addEventListener('pointerup', this.onLookUp)
    this.canvas.addEventListener('pointercancel', this.onLookUp)
    window.addEventListener('blur', this.onBlur)
    const look = document.querySelector('#coach-look')
    if (look && window.matchMedia('(max-width: 800px), (pointer: coarse)').matches) {
      look.textContent = 'Drag the view to look'
    }
  }

  dispose(): void {
    for (const button of this.move.querySelectorAll<HTMLButtonElement>('button[data-key]')) {
      button.removeEventListener('pointerdown', this.onHoldDown)
      button.removeEventListener('pointerup', this.onHoldUp)
      button.removeEventListener('pointercancel', this.onHoldUp)
    }
    this.use.removeEventListener('pointerdown', this.onTapDown)
    this.use.removeEventListener('pointerup', this.onUseUp)
    this.use.removeEventListener('pointercancel', this.onTapCancel)
    this.map.removeEventListener('pointerdown', this.onTapDown)
    this.map.removeEventListener('pointerup', this.onMapUp)
    this.map.removeEventListener('pointercancel', this.onTapCancel)
    this.move.removeEventListener('contextmenu', this.onMenu)
    this.use.removeEventListener('contextmenu', this.onMenu)
    this.map.removeEventListener('contextmenu', this.onMenu)
    this.canvas.removeEventListener('pointerdown', this.onLookDown)
    this.canvas.removeEventListener('pointermove', this.onLookMove)
    this.canvas.removeEventListener('pointerup', this.onLookUp)
    this.canvas.removeEventListener('pointercancel', this.onLookUp)
    window.removeEventListener('blur', this.onBlur)
  }

  private readonly onMenu = (event: Event): void => {
    event.preventDefault()
  }

  private capture(button: HTMLButtonElement, pointerId: number): void {
    try {
      button.setPointerCapture(pointerId)
    } catch {
      // The press still counts if the pointer is already gone.
    }
  }

  private readonly onHoldDown = (event: PointerEvent): void => {
    if (event.button !== 0) return
    const button = event.currentTarget
    if (!(button instanceof HTMLButtonElement)) return
    const code = button.dataset.key
    if (!code) return
    event.preventDefault()
    this.capture(button, event.pointerId)
    button.classList.add('is-held')
    this.held.set(event.pointerId, button)
    this.actions.hold(code)
  }

  private readonly onHoldUp = (event: PointerEvent): void => {
    const button = this.held.get(event.pointerId)
    if (!button) return
    this.held.delete(event.pointerId)
    button.classList.remove('is-held')
    const code = button.dataset.key
    if (code) this.actions.release(code)
  }

  private readonly onTapDown = (event: PointerEvent): void => {
    if (event.button !== 0) return
    const button = event.currentTarget
    if (!(button instanceof HTMLButtonElement)) return
    event.preventDefault()
    this.capture(button, event.pointerId)
    button.classList.add('is-held')
  }

  private readonly onTapCancel = (event: PointerEvent): void => {
    const button = event.currentTarget
    if (button instanceof HTMLButtonElement) button.classList.remove('is-held')
  }

  private readonly onUseUp = (): void => {
    if (!this.use.classList.contains('is-held')) return
    this.use.classList.remove('is-held')
    this.actions.use()
  }

  private readonly onMapUp = (): void => {
    if (!this.map.classList.contains('is-held')) return
    this.map.classList.remove('is-held')
    this.actions.map()
  }

  private readonly onLookDown = (event: PointerEvent): void => {
    if (event.pointerType === 'mouse' || this.lookId !== -1) return
    this.lookId = event.pointerId
    this.lookX = event.clientX
    this.lookY = event.clientY
  }

  private readonly onLookMove = (event: PointerEvent): void => {
    if (event.pointerId !== this.lookId) return
    const dx = event.clientX - this.lookX
    const dy = event.clientY - this.lookY
    this.lookX = event.clientX
    this.lookY = event.clientY
    if (dx !== 0 || dy !== 0) this.actions.look(dx, dy)
  }

  private readonly onLookUp = (event: PointerEvent): void => {
    if (event.pointerId === this.lookId) this.lookId = -1
  }

  private readonly onBlur = (): void => {
    for (const button of this.held.values()) {
      button.classList.remove('is-held')
      const code = button.dataset.key
      if (code) this.actions.release(code)
    }
    this.held.clear()
    this.use.classList.remove('is-held')
    this.map.classList.remove('is-held')
    this.lookId = -1
  }
}

function must<T extends Element>(selector: string): T {
  const node = document.querySelector(selector)
  if (!(node instanceof Element)) throw new Error(`Missing ${selector}`)
  return node as T
}
