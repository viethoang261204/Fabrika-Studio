// Icon tròn cho từng danh mục khối (SVG dạng data URI, dùng cho thuộc tính iconURI của toolbox).

const glyphs = {
  // tia sét – sự kiện
  events: '<path d="M22 6l-9 15h7l-3 13 10-17h-7z" fill="#fff"/>',
  // mũi tên vòng – điều khiển
  control:
    '<path d="M28 18a8 8 0 1 1-3-6.2" stroke="#fff" stroke-width="3.4" fill="none" stroke-linecap="round"/><path d="M27 6l.5 7-7 .2z" fill="#fff"/>',
  // bánh răng – motor
  motor:
    '<path d="M20 9l2.2.3.8 3 2.6 1.1 2.7-1.6 1.6 1.6-1.6 2.7 1.1 2.6 3 .8.3 2.2-.3 2.2-3 .8-1.1 2.6 1.6 2.7-1.6 1.6-2.7-1.6-2.6 1.1-.8 3-2.2.3-2.2-.3-.8-3-2.6-1.1-2.7 1.6-1.6-1.6 1.6-2.7-1.1-2.6-3-.8L7 22l.3-2.2 3-.8 1.1-2.6-1.6-2.7 1.6-1.6 2.7 1.6 2.6-1.1.8-3z" fill="#fff"/><circle cx="20" cy="20" r="4" fill="currentColor"/>',
  // sóng – cảm biến
  sensor:
    '<circle cx="13" cy="27" r="3" fill="#fff"/><path d="M13 19a8 8 0 0 1 8 8M13 12a15 15 0 0 1 15 15" stroke="#fff" stroke-width="3.2" fill="none" stroke-linecap="round"/>',
  // phích cắm – chân I/O
  io: '<path d="M15 8v7M25 8v7" stroke="#fff" stroke-width="3.2" stroke-linecap="round"/><path d="M10 15h20v4a10 10 0 0 1-20 0z" fill="#fff"/><path d="M20 29v5" stroke="#fff" stroke-width="3.2" stroke-linecap="round"/>',
  // bong bóng chat – serial
  serial:
    '<path d="M9 11h22a3 3 0 0 1 3 3v11a3 3 0 0 1-3 3H18l-6 5v-5H9a3 3 0 0 1-3-3V14a3 3 0 0 1 3-3z" fill="#fff"/><circle cx="14" cy="19.5" r="2" fill="currentColor"/><circle cx="20" cy="19.5" r="2" fill="currentColor"/><circle cx="26" cy="19.5" r="2" fill="currentColor"/>',
  // cộng trừ – toán tử
  operators:
    '<path d="M13 9v10M8 14h10M23 26h10M10 25l6 6M16 25l-6 6M28 9v0" stroke="#fff" stroke-width="3.2" stroke-linecap="round"/><circle cx="28" cy="10" r="2" fill="#fff"/><circle cx="28" cy="18" r="2" fill="#fff"/><path d="M23 14h10" stroke="#fff" stroke-width="3.2" stroke-linecap="round"/>',
  // hộp – biến
  variables:
    '<path d="M8 15l12-6 12 6v12l-12 6-12-6z" fill="#fff"/><path d="M8 15l12 6 12-6M20 21v12" stroke="currentColor" stroke-width="2" fill="none" stroke-linejoin="round"/>',
}

/** Icon dạng nét màu của danh mục (kiểu danh sách MakeCode): hình vẽ mang màu danh mục, chi tiết bên trong màu trắng. */
export function categoryIcon(id, colour) {
  const glyph = (glyphs[id] || '').replaceAll('#fff', '__C__').replaceAll('currentColor', '#fff').replaceAll('__C__', colour)
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="5 5 30 30">${glyph}</svg>`
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
}
