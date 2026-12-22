// Hình mạch ESP32 ở panel bên trái (giống trình mô phỏng của MakeCode).
// Vẽ theo loại chip đã nhận diện; xám khi chưa kết nối, đèn RGB nhấp nháy khi đang chạy.

const PIN_COUNT = 20

function pins(y) {
  let out = ''
  for (let i = 0; i < PIN_COUNT; i++) {
    const x = 44 + i * 12.6
    out += `<rect x="${x}" y="${y}" width="8" height="8" rx="1.5" fill="#d8b25a"/><circle cx="${x + 4}" cy="${y + 4}" r="1.8" fill="#3a2f12"/>`
  }
  return out
}

/**
 * @param {{ family?: string, connected?: boolean, running?: boolean }} opts
 */
export function boardSvg({ family = 'ESP32-S3', connected = false, running = false } = {}) {
  const isClassic = family === 'ESP32'
  const usbPorts = family === 'ESP32-S3' ? [44, 92] : [68] // S3 DevKit có 2 cổng USB-C
  const usb = usbPorts
    .map(
      (y) => `
      <rect x="296" y="${y}" width="26" height="${isClassic ? 14 : 18}" rx="${isClassic ? 2 : 6}" fill="#c3c8d3" stroke="#8d94a3" stroke-width="1.5"/>
      <rect x="302" y="${y + (isClassic ? 5 : 6)}" width="16" height="${isClassic ? 4 : 6}" rx="${isClassic ? 1 : 3}" fill="#4b5262"/>`,
    )
    .join('')
  const ledClass = running ? 'led-run' : connected ? 'led-on' : ''

  return `<svg viewBox="0 0 330 160" xmlns="http://www.w3.org/2000/svg" class="board-svg ${connected ? 'board-on' : 'board-off'}" role="img" aria-label="Mạch ${family}">
  <defs>
    <linearGradient id="pcb" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#25366b"/><stop offset="1" stop-color="#1a2852"/></linearGradient>
    <linearGradient id="shield" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#e4e7ee"/><stop offset="1" stop-color="#b9bfcc"/></linearGradient>
    <radialGradient id="glow"><stop offset="0" stop-color="#7cf3ff" stop-opacity=".9"/><stop offset="1" stop-color="#7cf3ff" stop-opacity="0"/></radialGradient>
  </defs>
  <rect x="14" y="16" width="290" height="128" rx="6" fill="url(#pcb)" stroke="#0e1838" stroke-width="2"/>
  ${pins(22)}${pins(130)}
  <!-- Module ESP32 -->
  <rect x="6" y="40" width="126" height="80" rx="3" fill="#1b2346"/>
  <rect x="8" y="42" width="30" height="76" fill="#2b3d78"/>
  <path d="M14 48h18v8H16v8h16v8H16v8h16v8H16v8h16" fill="none" stroke="#d8b25a" stroke-width="2"/>
  <rect x="42" y="44" width="86" height="72" rx="3" fill="url(#shield)" stroke="#9aa1b0"/>
  <text x="85" y="78" text-anchor="middle" font-family="Segoe UI, sans-serif" font-size="14" font-weight="800" fill="#3a4256">${family}</text>
  <text x="85" y="93" text-anchor="middle" font-family="Segoe UI, sans-serif" font-size="8" font-weight="600" fill="#5d667c">${isClassic ? 'WROOM-32' : 'WROOM-1'}</text>
  <!-- Linh kiện -->
  <rect x="160" y="58" width="22" height="22" rx="2" fill="#11182e" stroke="#2f3f73"/>
  <rect x="196" y="52" width="6" height="10" fill="#c9a24c"/><rect x="196" y="72" width="6" height="10" fill="#c9a24c"/>
  <rect x="212" y="62" width="8" height="5" fill="#d9dce3"/>
  <!-- Đèn RGB -->
  <circle cx="236" cy="70" r="14" fill="url(#glow)" class="board-glow ${ledClass}"/>
  <rect x="230" y="64" width="12" height="12" rx="2" fill="#f4f4f4" stroke="#bfc4cf" class="board-led ${ledClass}"/>
  <text x="236" y="92" text-anchor="middle" font-family="Segoe UI, sans-serif" font-size="7" font-weight="700" fill="#9fb0e0">RGB</text>
  <!-- Nút BOOT / RST -->
  <rect x="262" y="40" width="16" height="16" rx="2" fill="#e9eaee"/><circle cx="270" cy="48" r="4.5" fill="#2c2f38"/>
  <rect x="262" y="104" width="16" height="16" rx="2" fill="#e9eaee"/><circle cx="270" cy="112" r="4.5" fill="#2c2f38"/>
  <text x="270" y="66" text-anchor="middle" font-family="Segoe UI, sans-serif" font-size="7" font-weight="700" fill="#9fb0e0">BOOT</text>
  <text x="270" y="100" text-anchor="middle" font-family="Segoe UI, sans-serif" font-size="7" font-weight="700" fill="#9fb0e0">RST</text>
  <!-- Đèn nguồn -->
  <rect x="210" y="104" width="6" height="4" rx="1" class="board-power" fill="${connected ? '#ff4d4d' : '#5a2a2a'}"/>
  <text x="160" y="112" font-family="Segoe UI, sans-serif" font-size="9" font-weight="800" fill="#c7d2f5" letter-spacing="1">FABRIKA</text>
  ${usb}
</svg>`
}

/** Huy hiệu thông số mạch. */
export function boardChips(info, extra = []) {
  const chips = []
  if (info?.flashMB) chips.push(`Flash ${info.flashMB}MB`)
  if (info?.psramMB) chips.push(`PSRAM ${info.psramMB}MB`)
  for (const f of info?.features || []) {
    if (/^Wi-?Fi$/i.test(f)) chips.push('Wi-Fi')
    else if (/^BT/i.test(f) || /BLE/i.test(f)) chips.push(f.replace(/\s*\(LE\)/, ' LE').replace('BT 5', 'Bluetooth 5'))
    else if (/Dual Core/i.test(f)) chips.push('2 nhân')
    else if (/\d+MHz/.test(f)) chips.push(f)
  }
  return [...new Set([...chips, ...extra])]
}
