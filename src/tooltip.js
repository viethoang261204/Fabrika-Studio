// Tooltip cho mọi phần tử có thuộc tính data-tip, định vị bằng Floating UI:
// tự lật (flip) và dời (shift) để luôn nằm gọn trong cửa sổ, không bị cắt ở mép.
import { arrow, autoUpdate, computePosition, flip, offset, shift } from '@floating-ui/dom'

export function setupTooltips() {
  const tip = document.createElement('div')
  tip.className = 'fab-tooltip'
  tip.setAttribute('role', 'tooltip')
  const text = document.createElement('span')
  const arrowEl = document.createElement('div')
  arrowEl.className = 'fab-tooltip-arrow'
  tip.append(text, arrowEl)
  document.body.append(tip)

  let current = null
  let cleanup = null
  let showTimer = null

  function place() {
    if (!current) return
    computePosition(current, tip, {
      placement: 'bottom',
      strategy: 'fixed',
      middleware: [offset(8), flip({ padding: 8 }), shift({ padding: 8 }), arrow({ element: arrowEl, padding: 10 })],
    }).then(({ x, y, placement, middlewareData }) => {
      Object.assign(tip.style, { left: `${x}px`, top: `${y}px` })
      const side = placement.split('-')[0]
      const opposite = { top: 'bottom', bottom: 'top', left: 'right', right: 'left' }[side]
      const { x: ax, y: ay } = middlewareData.arrow || {}
      Object.assign(arrowEl.style, {
        left: ax != null ? `${ax}px` : '',
        top: ay != null ? `${ay}px` : '',
        right: '',
        bottom: '',
        [opposite]: '-5px',
      })
    })
  }

  function show(el) {
    const label = el.dataset.tip
    if (!label) return
    current = el
    text.textContent = label
    tip.classList.add('visible')
    cleanup?.()
    cleanup = autoUpdate(el, tip, place)
  }

  function hide() {
    clearTimeout(showTimer)
    current = null
    tip.classList.remove('visible')
    cleanup?.()
    cleanup = null
  }

  // Bắt sự kiện ở document để hiện được cả trên nút đang bị vô hiệu hoá.
  document.addEventListener('pointerover', (e) => {
    if (e.pointerType !== 'mouse') return // chạm tay (điện thoại, iPad): không hiện tooltip
    const el = e.target.closest?.('[data-tip]')
    if (el === current) return
    hide()
    if (el) showTimer = setTimeout(() => show(el), 350)
  })
  document.addEventListener('pointerdown', hide, true)
  document.addEventListener('keydown', hide, true)
  window.addEventListener('blur', hide)
  // Nút đổi nội dung tooltip khi đang hiện
  return {
    refresh() {
      if (current) text.textContent = current.dataset.tip || ''
    },
  }
}
