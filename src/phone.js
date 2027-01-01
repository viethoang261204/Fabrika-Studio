// Giao diện điện thoại (màn hẹp ≤ 760px): cùng các nút của bản máy tính, chỉ sắp xếp lại bằng CSS.
// - Thanh tab dưới cùng: Lập trình / Mạch / Serial / Dự án (body[data-pane]).
// - Dải nhóm khối nằm ngang thay cho cột danh mục của Scratch.
// - Khay khối lệnh (flyout thật của Scratch) trượt lên từ đáy khi chọn một nhóm, đóng lại khi kéo khối ra.

export const phoneQuery = window.matchMedia('(max-width: 760px)')
export const isPhone = () => phoneQuery.matches

const SHEET_MAX = 470

export function setupPhone({ workspace, Blockly, onShowCode }) {
  const app = document.body
  const cats = document.getElementById('phoneCats')
  const closeBtn = document.getElementById('sheetClose')
  const flyout = workspace.getFlyout()
  const toolbox = workspace.getToolbox()

  // ------------------------------------------------------------ Tab
  function setPane(pane) {
    app.dataset.pane = pane
    document.querySelectorAll('[data-pane-btn]').forEach((b) => b.classList.toggle('active', b.dataset.paneBtn === pane))
    if (pane !== 'code') closeSheet()
    requestAnimationFrame(() => {
      if (pane === 'code') onShowCode()
      const out = document.querySelector('.console-out.active')
      if (out && (pane === 'serial' || pane === 'board')) out.scrollTop = out.scrollHeight
    })
  }
  document.querySelectorAll('[data-pane-btn]').forEach((b) => b.addEventListener('click', () => setPane(b.dataset.paneBtn)))
  setPane('code')

  // ------------------------------------------------------------ Khay khối dạng tấm trượt
  let open = false
  const sheetRect = () => {
    const w = workspace.getParentSvg().clientWidth || window.innerWidth
    const h = workspace.getParentSvg().clientHeight || window.innerHeight
    const height = Math.round(Math.min(SHEET_MAX, h * 0.62))
    return { width: w, height, x: 0, y: h - height }
  }
  function placeSheet() {
    if (!open) return
    const { width, height, x, y } = sheetRect()
    const r = flyout.CORNER_RADIUS
    flyout.setBackgroundPath(width - r, height - 2 * r)
    flyout.positionAt_(width, height, x, y)
    closeBtn.style.top = `${y + 8}px`
  }
  function openSheet() {
    open = true
    app.classList.add('sheet-open')
    placeSheet()
  }
  function closeSheet() {
    if (!open) return
    open = false
    app.classList.remove('sheet-open')
    markActive(null)
  }

  // Trên điện thoại khay khối không chiếm chỗ bên trái vùng lập trình (nó nổi lên từ đáy khi cần).
  const origWidth = flyout.getWidth.bind(flyout)
  flyout.getWidth = () => (isPhone() ? 0 : origWidth())
  const origPosition = flyout.position.bind(flyout)
  flyout.position = () => (isPhone() ? placeSheet() : origPosition())

  closeBtn.addEventListener('click', closeSheet)
  workspace.addChangeListener((e) => {
    if (!open) return
    // Bắt đầu kéo một khối (từ khay ra) hoặc chạm vào nền vùng lập trình → thu khay
    if (e.type === Blockly.Events.BLOCK_DRAG && e.isStart) closeSheet()
    else if (e.type === Blockly.Events.CLICK && e.targetType === 'workspace') closeSheet()
  })

  // ------------------------------------------------------------ Dải nhóm khối
  function markActive(id) {
    cats.querySelectorAll('.phone-cat').forEach((b) => b.classList.toggle('active', b.dataset.id === id))
  }
  function renderCats() {
    const items = toolbox?.getToolboxItems() || []
    cats.replaceChildren(
      ...items
        .filter((item) => item.getName?.())
        .map((item) => {
          const b = document.createElement('button')
          b.className = 'phone-cat'
          b.dataset.id = item.getId()
          b.style.setProperty('--cat', item.colour_ || '#ccc')
          const icon = item.getDiv?.()?.querySelector('.categoryIconBubble')
          if (icon) b.append(icon.cloneNode(true))
          b.append(Object.assign(document.createElement('span'), { textContent: item.getName() }))
          b.addEventListener('click', () => {
            if (open && b.classList.contains('active')) return closeSheet()
            openSheet()
            toolbox.setSelectedItem(item)
            markActive(item.getId())
            b.scrollIntoView({ inline: 'nearest', block: 'nearest', behavior: 'smooth' })
          })
          return b
        }),
    )
  }
  renderCats()

  // Vùng lập trình hẹp: đưa chương trình về sát góc trên bên trái cho thấy trọn khối
  function fitProgram() {
    if (!isPhone()) return
    Blockly.svgResize(workspace)
    const box = workspace.getBlocksBoundingBox()
    if (!workspace.getTopBlocks(false).length) return
    workspace.scroll(14 - box.left * workspace.scale, 14 - box.top * workspace.scale)
  }
  requestAnimationFrame(fitProgram)

  // Xoay máy / đổi cỡ cửa sổ qua lại giữa máy tính và điện thoại
  phoneQuery.addEventListener('change', () => {
    closeSheet()
    if (!isPhone()) origPosition()
    Blockly.svgResize(workspace)
  })

  return { renderCats, closeSheet, setPane, fitProgram }
}
