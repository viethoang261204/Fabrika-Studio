// Fabi – linh vật robot của Fabrika. Biểu cảm thay đổi theo trạng thái của mạch.
//   sleep: chưa kết nối · happy: đã kết nối · run: đang chạy · busy: đang nạp · oops: có lỗi · wow: thành công

const EYE = '#7CFFCB'

const faces = {
  sleep: `
    <path d="M33 52h12M55 52h12" stroke="${EYE}" stroke-width="4" stroke-linecap="round"/>
    <path d="M46 62q4 2 8 0" stroke="${EYE}" stroke-width="3" fill="none" stroke-linecap="round"/>
    <text x="74" y="20" font-size="13" font-weight="900" fill="#8E9BC7" font-family="Nunito, sans-serif">z</text>
    <text x="83" y="11" font-size="9" font-weight="900" fill="#B6C0E0" font-family="Nunito, sans-serif">z</text>`,
  happy: `
    <path d="M33 54q6-9 12 0M55 54q6-9 12 0" stroke="${EYE}" stroke-width="4" fill="none" stroke-linecap="round"/>
    <path d="M43 60q7 7 14 0" stroke="${EYE}" stroke-width="3.5" fill="none" stroke-linecap="round"/>`,
  run: `
    <circle cx="39" cy="50" r="6.5" fill="${EYE}"/><circle cx="61" cy="50" r="6.5" fill="${EYE}"/>
    <circle cx="41" cy="48" r="2.2" fill="#fff"/><circle cx="63" cy="48" r="2.2" fill="#fff"/>
    <path d="M42 60q8 9 16 0z" fill="${EYE}"/>`,
  busy: `
    <circle cx="39" cy="51" r="5" fill="${EYE}"/><circle cx="61" cy="51" r="5" fill="${EYE}"/>
    <circle cx="40" cy="49" r="1.8" fill="#fff"/><circle cx="62" cy="49" r="1.8" fill="#fff"/>
    <circle cx="50" cy="62" r="2.6" fill="${EYE}"/>`,
  oops: `
    <path d="M34 47l9 6-9 6M66 47l-9 6 9 6" stroke="#FF9E9E" stroke-width="4" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M44 64q6-5 12 0" stroke="#FF9E9E" stroke-width="3.5" fill="none" stroke-linecap="round"/>`,
  wow: `
    <path d="M39 43l2.2 4.6 5 .7-3.6 3.5.9 5-4.5-2.4-4.5 2.4.9-5-3.6-3.5 5-.7z" fill="#FFE066"/>
    <path d="M61 43l2.2 4.6 5 .7-3.6 3.5.9 5-4.5-2.4-4.5 2.4.9-5-3.6-3.5 5-.7z" fill="#FFE066"/>
    <path d="M42 61q8 8 16 0" stroke="${EYE}" stroke-width="3.5" fill="none" stroke-linecap="round"/>`,
}

export function mascotSvg(mood = 'sleep') {
  return `<svg class="fabi fabi-${mood}" viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
  <line x1="50" y1="24" x2="50" y2="11" stroke="#5B6489" stroke-width="4" stroke-linecap="round"/>
  <circle class="fabi-bulb" cx="50" cy="9" r="6" fill="#FF6B3D"/>
  <rect x="5" y="42" width="11" height="20" rx="5" fill="#FFB703"/>
  <rect x="84" y="42" width="11" height="20" rx="5" fill="#FFB703"/>
  <rect x="12" y="22" width="76" height="62" rx="24" fill="#8FD3FF"/>
  <rect x="12" y="22" width="76" height="62" rx="24" fill="url(#fabiShine)"/>
  <rect x="21" y="33" width="58" height="40" rx="15" fill="#2B3254"/>
  <ellipse cx="29" cy="66" rx="5" ry="3" fill="#FF8FB1" opacity=".8"/>
  <ellipse cx="71" cy="66" rx="5" ry="3" fill="#FF8FB1" opacity=".8"/>
  <g class="fabi-face">${faces[mood] || faces.sleep}</g>
  <defs><linearGradient id="fabiShine" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#fff" stop-opacity=".45"/><stop offset=".5" stop-color="#fff" stop-opacity="0"/>
  </linearGradient></defs>
</svg>`
}

/** Đổi biểu cảm của tất cả Fabi có thuộc tính data-fabi trên trang. */
export function setMood(mood) {
  document.querySelectorAll('[data-fabi]').forEach((el) => {
    el.innerHTML = mascotSvg(mood)
    el.dataset.mood = mood
  })
}
