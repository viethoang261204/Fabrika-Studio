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
    (inputs[key] = el('input', { type: 'number', min: '0', max: '48', value: String(value), class: 'input input-sm w-16 font-bold text-center' }))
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

  const fqbn = el('input', { type: 'text', value: board.fqbn, class: 'input input-sm w-full font-mono' })
  const python = el('input', { type: 'text', value: board.python, class: 'input input-sm w-full font-mono' })
  const s360 = board.servo360 || DEFAULT_BOARD.servo360
  const smallNum = (value, min, max) => el('input', { type: 'number', min, max, value: String(value), class: 'input input-sm w-20 font-bold text-center' })
  const s360Dps = smallNum(s360.degPerSec, '10', '3000')
  const s360Center = smallNum(s360.center ?? 1500, '1000', '2000')
  const s360Span = smallNum(s360.span ?? 200, '20', '1000')

  // Một dòng trong danh sách cổng: [huy hiệu cổng] [mô tả cắm gì] [ô số chân GPIO]
  const pinBox = (key, value) => el('label', { class: 'flex items-center gap-1 text-xs font-bold opacity-80' }, 'GPIO', numInput(key, value))
  const row = (name, color, icon, desc, ...pins) =>
    el(
      'li',
      { class: 'flex items-center gap-3 rounded-box bg-base-100 border-2 border-base-300 px-3 py-1.5' },
      el('span', { class: `badge ${color} font-black w-12 shrink-0` }, name),
      el('span', { class: 'flex-1 text-sm font-semibold' }, `${icon} ${desc}`),
      el('div', { class: 'flex gap-2 w-56 shrink-0 justify-end' }, ...pins),
    )
  const sectionTitle = (text) => el('li', { class: 'text-xs font-black uppercase opacity-50 mt-2 px-1' }, text)

  const body = [
    el('p', { class: 'text-sm font-semibold opacity-70' }, `Mạch: ${board.name}. Mỗi cổng trên mạch nối với một chân GPIO bên dưới.`),
    el(
      'ul',
      { class: 'flex flex-col gap-1.5 max-h-[55vh] overflow-y-auto pr-1' },
      sectionTitle('📡 Cổng S — cảm biến, servo, LED, nút nhấn'),
      ...Object.entries(board.sensors).map(([s, pin]) => row(s, 'badge-info', '🔌', 'Cảm biến / Servo / LED', pinBox(s, pin))),
      sectionTitle('⚙️ Cổng M — động cơ (motor)'),
      ...Object.entries(board.motors).map(([m, [a, b]]) =>
        row(m, 'badge-primary', '🛞', 'Động cơ DC', pinBox(`${m}.0`, a), pinBox(`${m}.1`, b)),
      ),
      sectionTitle('✨ Có sẵn trên mạch'),
      row('RGB', 'badge-secondary', '🌈', 'Đèn LED màu', pinBox('rgb', board.rgbPin)),
    ),
    el(
      'details',
      { class: 'collapse collapse-arrow bg-base-200 border-2 border-base-300 rounded-box' },
      el('summary', { class: 'collapse-title text-sm font-black min-h-0 py-2' }, '🧰 Nâng cao'),
      el(
        'div',
        { class: 'collapse-content grid grid-cols-[6rem_1fr] gap-2 items-center' },
        el('span', { class: 'font-bold text-sm' }, 'Kiểu driver'),
        driver,
        el('span'),
        el('span', { class: 'text-xs opacity-60' }, head1, ' / ', head2, ' = 2 ô GPIO của mỗi cổng M'),
        el('span', { class: 'font-bold text-sm' }, 'Servo 360°'),
        el(
          'div',
          { class: 'flex flex-wrap items-center gap-2 text-xs font-bold' },
          'quay hết tốc độ được',
          s360Dps,
          '° mỗi giây',
        ),
        el('span'),
        el(
          'span',
          { class: 'text-xs opacity-60 whitespace-normal' },
          'Chỉnh để khối "quay servo 360° một góc" quay đúng hơn: cho servo quay 1 giây, đo nó quay được bao nhiêu độ rồi điền vào.',
        ),
        el('span', { class: 'font-bold text-sm' }, 'Xung servo 360°'),
        el(
          'div',
          { class: 'flex flex-wrap items-center gap-2 text-xs font-bold' },
          'đứng yên',
          s360Center,
          'µs, nhanh nhất ±',
          s360Span,
          'µs',
        ),
        el('span'),
        el(
          'span',
          { class: 'text-xs opacity-60 whitespace-normal' },
          'Tốc độ 30% với 100% mà quay như nhau → giảm "nhanh nhất" (vd 120). Tốc độ thấp mà không quay → tăng lên.',
        ),
        el('span', { class: 'font-bold text-sm' }, 'FQBN'),
        fqbn,
        el('span', { class: 'font-bold text-sm', title: 'Chỉ dùng khi không tự cài được esptool' }, 'Python (dự phòng)'),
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
    servo360: {
      degPerSec: Math.min(3000, Math.max(10, parseFloat(s360Dps.value) || s360.degPerSec)),
      center: Math.min(2000, Math.max(1000, parseInt(s360Center.value, 10) || 1500)),
      span: Math.min(1000, Math.max(20, parseInt(s360Span.value, 10) || 200)),
    },
  }
}
