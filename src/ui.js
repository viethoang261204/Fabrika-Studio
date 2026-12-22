// Hộp thoại và thông báo của Fabrika – dựng bằng component daisyUI (modal, alert, fieldset, input…).
import confetti from 'canvas-confetti'
import { DEFAULT_BOARD } from './board.js'
import { mascotSvg } from './mascot.js'

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag)
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null) continue
    if (k === 'class') node.className = v
    else if (k.startsWith('on')) node.addEventListener(k.slice(2), v)
    else node.setAttribute(k, v)
  }
  for (const c of children.flat()) {
    if (c != null) node.append(c instanceof Node ? c : document.createTextNode(String(c)))
  }
  return node
}

function fabi(mood, cls) {
  const span = el('span', { class: cls })
  span.innerHTML = mascotSvg(mood)
  return span
}

/**
 * Mở hộp thoại daisyUI. Mỗi nút: { label, class, submit?, value: () => any }.
 * Trả về giá trị của nút được bấm (Esc / bấm nền → null).
 */
function openModal(title, body, buttons, mood = 'happy', wide = false) {
  return new Promise((resolve) => {
    let result = null
    const dialog = el('dialog', { class: 'modal' })
    const finish = (value) => {
      result = value
      dialog.close()
    }
    const actions = buttons.map((b) =>
      el(
        'button',
        {
          type: b.submit ? 'submit' : 'button',
          class: `btn ${b.class || 'btn-ghost'}`,
          onclick: (e) => {
            e.preventDefault()
            finish(b.value())
          },
        },
        b.label,
      ),
    )
    const form = el(
      'form',
      {
        class: `modal-box rounded-3xl ${wide ? 'max-w-2xl' : 'max-w-lg'}`,
        onsubmit: (e) => {
          e.preventDefault()
          const submit = buttons.find((b) => b.submit)
          if (submit) finish(submit.value())
        },
      },
      el('div', { class: 'flex items-center gap-3 mb-3' }, fabi(mood, 'modal-fabi'), el('h3', { class: 'text-xl font-black' }, title)),
      el('div', { class: 'space-y-3' }, body),
      el('div', { class: 'modal-action' }, actions),
    )
    dialog.append(form, el('form', { method: 'dialog', class: 'modal-backdrop' }, el('button', {}, 'đóng')))
    dialog.addEventListener('close', () => {
      dialog.remove()
      resolve(result)
    })
    document.getElementById('modalRoot').append(dialog)
    dialog.showModal()
  })
}

/** Thay cho window.prompt (Electron không hỗ trợ prompt). */
export function promptDialog(message, defaultValue = '', title = 'FabrikaStudio') {
  const input = el('input', { type: 'text', class: 'input input-lg w-full font-bold', value: defaultValue })
  requestAnimationFrame(() => input.select())
  return openModal(title, [el('p', { class: 'font-semibold' }, message), input], [
    { label: 'Huỷ', value: () => null },
    { label: 'Đồng ý', class: 'btn-success', submit: true, value: () => input.value },
  ])
}

export function confirmDialog(title, message, okLabel = 'Đồng ý', mood = 'busy') {
  const body = Array.isArray(message) ? message : [el('p', { class: 'font-semibold' }, message)]
  return openModal(title, body, [
    { label: 'Huỷ', value: () => false },
    { label: okLabel, class: 'btn-success', submit: true, value: () => true },
  ], mood)
}

/** Thông báo nhỏ ở góc màn hình, có Fabi. */
export function toast(message, isError = false) {
  const root = document.getElementById('toastRoot')
  const alert = el(
    'div',
    { role: 'alert', class: `alert ${isError ? 'alert-error alert-soft' : 'alert-success alert-soft'} rounded-2xl max-w-md whitespace-normal` },
    fabi(isError ? 'oops' : 'wow', 'toast-fabi'),
    el('span', {}, message),
  )
  root.replaceChildren(alert)
  setTimeout(() => alert.remove(), isError ? 6000 : 3200)
}

/** Pháo giấy chúc mừng 🎉 */
export function celebrate() {
  const colors = ['#ff6b3d', '#ffd166', '#2fc46f', '#4da3ff', '#9b7bff']
  confetti({ particleCount: 90, spread: 75, origin: { x: 0.8, y: 0.15 }, colors })
  setTimeout(() => confetti({ particleCount: 60, spread: 100, origin: { x: 0.5, y: 0.3 }, colors }), 180)
}

/** Hộp chọn thiết bị Bluetooth. Tiến trình chính cập nhật danh sách liên tục khi quét. */
export function setupBleChooser() {
  let list = null
  let chosen = null
  window.fabrika.ble.onDevices((devices) => {
    if (!list) {
      chosen = null
      list = el('ul', { class: 'menu bg-base-200 rounded-box w-full min-h-32 gap-1' })
      openModal(
        'Tìm mạch Fabrika qua Bluetooth',
        [
          el(
            'p',
            { class: 'flex items-center gap-2 text-sm font-semibold opacity-70' },
            el('span', { class: 'loading loading-dots loading-sm text-info' }),
            'Đang quét… Mạch cần đã cài firmware Fabrika và đang bật nguồn.',
          ),
          list,
        ],
        [
          { label: 'Huỷ', value: () => null },
          { label: 'Kết nối', class: 'btn-info', submit: true, value: () => chosen },
        ],
        'busy',
      ).then((id) => {
        window.fabrika.ble.choose(id || '')
        list = null
      })
    }
    list.replaceChildren(
      ...(devices.length
        ? devices.map((d) => {
            const a = el(
              'a',
              { class: `flex justify-between font-bold ${d.id === chosen ? 'menu-active' : ''}` },
              el('span', {}, `🤖 ${d.name}`),
              el('span', { class: 'badge badge-ghost badge-sm' }, d.id),
            )
            a.addEventListener('click', () => {
              chosen = d.id
              list.querySelectorAll('a').forEach((x) => x.classList.toggle('menu-active', x === a))
            })
            a.addEventListener('dblclick', () => list.closest('form').requestSubmit())
            return el('li', {}, a)
          })
        : [el('li', { class: 'menu-disabled' }, el('span', { class: 'justify-center' }, '🔍 Chưa thấy mạch nào…'))]),
    )
  })
}

/** Hộp thoại cấu hình mạch: chân motor, cổng cảm biến, LED RGB, FQBN. */
export async function boardSettingsDialog(board) {
  const inputs = {}
  const numInput = (key, value) =>
    (inputs[key] = el('input', { type: 'number', min: '0', max: '48', value: String(value), class: 'input input-sm w-full font-bold' }))
  const driver = el(
    'select',
    { class: 'select select-sm w-full font-bold' },
    el('option', { value: 'in1in2' }, 'IN1 + IN2 (L298N, TB6612, DRV8833…)'),
    el('option', { value: 'dirpwm' }, 'DIR + PWM (chân chiều + chân tốc độ)'),
  )
  driver.value = board.motorDriver
  const head1 = el('span', { class: 'text-xs font-extrabold opacity-60' })
  const head2 = el('span', { class: 'text-xs font-extrabold opacity-60' })
  const updateHeads = () => {
    head1.textContent = driver.value === 'dirpwm' ? 'Chân DIR' : 'Chân IN1'
    head2.textContent = driver.value === 'dirpwm' ? 'Chân PWM' : 'Chân IN2'
  }
  driver.addEventListener('change', updateHeads)
  updateHeads()

  const portBadge = (name, color) => el('span', { class: `badge badge-soft ${color} font-black` }, name)
  const motorRows = Object.entries(board.motors).flatMap(([m, [a, b]]) => [
    portBadge(m, 'badge-primary'),
    numInput(`${m}.0`, a),
    numInput(`${m}.1`, b),
  ])
  const sensorRows = Object.entries(board.sensors).flatMap(([s, pin]) => [portBadge(s, 'badge-info'), numInput(s, pin)])
  const rgb = numInput('rgb', board.rgbPin)
  const fqbn = el('input', { type: 'text', value: board.fqbn, class: 'input input-sm w-full font-mono' })
  const python = el('input', { type: 'text', value: board.python, class: 'input input-sm w-full font-mono' })

  const box = (legend, ...content) =>
    el('fieldset', { class: 'fieldset bg-base-200 border-base-300 rounded-box border-2 p-3' }, el('legend', { class: 'fieldset-legend text-sm font-black' }, legend), ...content)

  const body = [
    el('p', { class: 'text-sm font-semibold opacity-70' }, `Mạch: ${board.name}. Đổi số chân cho khớp với mạch Fabrika của bạn.`),
    el(
      'div',
      { class: 'grid grid-cols-2 gap-3' },
      box(
        '⚙️ Cổng motor',
        driver,
        el('div', { class: 'grid grid-cols-[3rem_1fr_1fr] gap-2 items-center mt-2' }, el('span'), head1, head2, motorRows),
      ),
      box(
        '📡 Cổng cảm biến / IO',
        el('div', { class: 'grid grid-cols-[3rem_1fr] gap-2 items-center' }, sensorRows),
        el('p', { class: 'label text-xs whitespace-normal' }, 'Trong khối lệnh vẫn chọn được "✎ Nhập số chân…" để dùng GPIO bất kỳ.'),
      ),
    ),
    box(
      '🧰 Khác',
      el(
        'div',
        { class: 'grid grid-cols-[5.5rem_1fr] gap-2 items-center' },
        el('span', { class: 'font-bold text-sm' }, '🌈 LED RGB'),
        rgb,
        el('span', { class: 'font-bold text-sm' }, 'FQBN'),
        fqbn,
        el('span', { class: 'font-bold text-sm' }, 'Python'),
        python,
      ),
    ),
  ]

  const result = await openModal('Cấu hình mạch', body, [
    { label: '↺ Mặc định', class: 'btn-ghost mr-auto', value: () => 'reset' },
    { label: 'Huỷ', value: () => null },
    { label: 'Lưu', class: 'btn-success', submit: true, value: () => 'save' },
  ], 'happy', true)
  if (result === 'reset') return structuredClone(DEFAULT_BOARD)
  if (result !== 'save') return null

  const pin = (key, fallback) => {
    const n = parseInt(inputs[key].value, 10)
    return Number.isInteger(n) && n >= 0 && n <= 48 ? n : fallback
  }
  return {
    ...board,
    motorDriver: driver.value,
    motors: Object.fromEntries(Object.entries(board.motors).map(([m, [a, b]]) => [m, [pin(`${m}.0`, a), pin(`${m}.1`, b)]])),
    sensors: Object.fromEntries(Object.entries(board.sensors).map(([s, p]) => [s, pin(s, p)])),
    rgbPin: pin('rgb', board.rgbPin),
    fqbn: fqbn.value.trim() || board.fqbn,
    python: python.value.trim() || board.python,
  }
}
