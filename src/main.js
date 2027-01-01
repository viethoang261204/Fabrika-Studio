// Fabrika IDE – giao diện chính
import './platform/web.js' // chạy trong trình duyệt (điện thoại/iPad): dựng window.fabrika thay cho Electron
import * as ScratchBlocks from 'scratch-blocks'
import CodeMirror from 'codemirror'
import '@fontsource/nunito/600.css'
import '@fontsource/nunito/700.css'
import '@fontsource/nunito/800.css'
import '@fontsource/nunito/900.css'
import 'codemirror/lib/codemirror.css'
import 'codemirror/mode/python/python.js'
import 'codemirror/mode/clike/clike.js'
import 'codemirror/addon/edit/matchbrackets.js'
import 'codemirror/addon/edit/closebrackets.js'
import 'codemirror/addon/selection/active-line.js'

import bootPy from '../firmware/micropython/boot.py?raw'
import fabrikaBlePy from '../firmware/micropython/fabrika_ble.py?raw'
import { registerFabrikaBlocks } from './blocks/fabrika_blocks.js'
import { buildToolbox, createTheme, variablesCategory } from './blocks/toolbox.js'
import { loadBoard, saveBoard } from './board.js'
import { BleConnection, UsbConnection } from './device/connection.js'
import { MicroPython } from './device/micropython.js'
import { setMood } from './mascot.js'
import { boardChips, boardSvg } from './boardview.js'
import { setupTooltips } from './tooltip.js'
import { setupPhone } from './phone.js'
import { generateCode } from './gen/codegen.js'
import { DEFAULT_BLOCKS, DEFAULT_C, DEFAULT_PYTHON } from './templates.js'
import { boardSettingsDialog, celebrate, confirmDialog, promptDialog, setupBleChooser, toast } from './ui.js'
import {
  Bluetooth, Cpu, CodeXml, Download, Eraser, FilePlus, FolderOpen, Minus, Pencil, Play, Plug, Plus, Puzzle, Redo2, RefreshCw,
  RotateCcw, Save, ScrollText, Settings, Sparkles, Square, Terminal, Undo2, Unplug, X, createIcons,
} from 'lucide'

createIcons({
  icons: {
    Bluetooth, Cpu, CodeXml, Download, Eraser, FilePlus, FolderOpen, Minus, Pencil, Play, Plug, Plus, Puzzle, Redo2, RefreshCw,
    RotateCcw, Save, ScrollText, Settings, Sparkles, Square, Terminal, Undo2, Unplug, X,
  },
})

const Blockly = ScratchBlocks
window.addEventListener('error', (e) => console.error(e.error?.stack || e.message))
const $ = (id) => document.getElementById(id)
/** Bỏ phần tiền tố kỹ thuật của Electron để học sinh dễ đọc lỗi. */
const errMsg = (err) => {
  const msg = String(err?.message ?? err).replace(/^Error invoking remote method '[^']+': (\w*Error: )?/, '')
  if (/Access denied/i.test(msg))
    return 'Cổng USB đang bị chương trình khác dùng (cửa sổ Fabrika khác, Arduino IDE, Thonny…). Hãy đóng chương trình đó rồi thử lại.'
  if (/File not found/i.test(msg)) return 'Không thấy mạch ở cổng này. Hãy kiểm tra cáp USB rồi bấm quét lại cổng 🔄'
  return msg
}
const api = window.fabrika
const AUTOSAVE_KEY = 'fabrika.project'
const tooltips = setupTooltips()

const state = {
  mode: 'blocks',
  board: loadBoard(),
  conn: null, // UsbConnection | BleConnection
  mpy: null, // MicroPython
  firmware: null, // chuỗi phiên bản MicroPython, null nếu chưa có
  running: false,
  task: false, // đang biên dịch / nạp
  filePath: null,
  ports: [], // danh sách cổng USB lần quét gần nhất
  boardInfo: null, // thông tin chip do esptool đọc được (tên, flash, PSRAM…)
}
/** Thông tin chip đã đọc theo từng cổng, để lần kết nối sau không phải đọc lại. */
const boardInfoCache = new Map()

// ====================================================================== Khối lệnh
ScratchBlocks.ScratchMsgs.setLocale('vi')
registerFabrikaBlocks({ board: () => state.board, prompt: (msg, def) => promptDialog(msg, def, 'Chọn cổng') })

Blockly.dialog.setPrompt((message, defaultValue, callback) => promptDialog(message, defaultValue).then(callback))
ScratchBlocks.ScratchVariables.setPromptHandler((message, defaultValue, callback, title) =>
  promptDialog(message, defaultValue, title || 'Biến mới').then((name) => callback(name, [], { scope: 'global' })),
)

const workspace = ScratchBlocks.inject($('blocklyDiv'), {
  toolbox: buildToolbox(),
  media: './scratch-media/',
  theme: createTheme(),
  scratchTheme: 'classic',
  sounds: false,
  comments: true,
  trashcan: false,
  grid: { spacing: 32, length: 3, colour: '#ece6fb' },
  zoom: { controls: false, wheel: true, startScale: 0.85 },
  move: { scrollbars: true, drag: true, wheel: true },
})
workspace.registerToolboxCategoryCallback('VARIABLE', variablesCategory)

/** Viền màu bên trái mỗi danh mục (toolbox dạng danh sách kiểu MakeCode). */
function paintToolbox() {
  for (const item of workspace.getToolbox()?.getToolboxItems() || []) {
    const row = item.getDiv?.()?.querySelector('.blocklyToolboxCategory')
    if (row && item.colour_) row.style.setProperty('--cat', item.colour_)
  }
  Blockly.svgResize(workspace)
}
paintToolbox()

/**
 * Khay khối lệnh của Scratch rộng cố định 250px nên khối dài (vd "quay servo 360° … trong … giây") bị cắt.
 * Di chuột vào khay → khay nới rộng đè lên vùng lập trình cho thấy trọn khối; chuột rời đi → thu lại.
 */
function setupFlyoutHoverExpand() {
  const flyout = workspace.getFlyout()
  const svg = flyout?.svgGroup_
  if (!svg) return
  let expanded = false
  const neededWidth = () => {
    const fws = flyout.getWorkspace()
    const right = Math.max(0, ...fws.getTopBlocks(false).map((b) => b.getBoundingRectangle().right))
    return Math.ceil(right * fws.scale - fws.scrollX + 16)
  }
  const expand = () => {
    const width = neededWidth()
    if (width <= flyout.getWidth()) return
    expanded = true
    flyout.setBackgroundPath(width - flyout.CORNER_RADIUS, flyout.getHeight() - 2 * flyout.CORNER_RADIUS)
    flyout.positionAt_(width, flyout.getHeight(), flyout.getX(), flyout.getY())
    svg.classList.add('flyout-expanded')
  }
  const collapse = () => {
    if (!expanded) return
    expanded = false
    svg.classList.remove('flyout-expanded')
    flyout.position()
  }
  svg.addEventListener('mouseenter', expand)
  svg.addEventListener('mouseleave', collapse)
}
setupFlyoutHoverExpand()
const phone = setupPhone({
  workspace,
  Blockly,
  onShowCode: () => {
    Blockly.svgResize(workspace)
    pythonEditor.refresh()
    cEditor.refresh()
  },
})

function loadBlocksXml(text) {
  workspace.clear()
  if (!text) return
  ScratchBlocks.clearWorkspaceAndLoadFromXml(Blockly.utils.xml.textToDom(text), workspace)
}

function blocksXml() {
  return Blockly.Xml.domToText(Blockly.Xml.workspaceToDom(workspace))
}

// ====================================================================== Trình soạn thảo
const editorOptions = {
  lineNumbers: true,
  indentUnit: 4,
  tabSize: 4,
  matchBrackets: true,
  autoCloseBrackets: true,
  styleActiveLine: true,
  extraKeys: { Tab: (cm) => cm.execCommand(cm.somethingSelected() ? 'indentMore' : 'insertSoftTab') },
}
const pythonEditor = CodeMirror($('pythonEditor'), { ...editorOptions, mode: 'python' })
const cEditor = CodeMirror($('cEditor'), { ...editorOptions, mode: 'text/x-c++src', indentUnit: 2, tabSize: 2 })

function blocksLang() {
  return $('blocksLang').value
}

function generated() {
  return generateCode(blocksLang(), workspace, state.board)
}

let genTimer
function refreshGenerated() {
  clearTimeout(genTimer)
  genTimer = setTimeout(() => {
    autosave()
  }, 120)
}

workspace.addChangeListener((e) => {
  if (!e.isUiEvent) refreshGenerated()
})
$('blocksLang').addEventListener('change', refreshGenerated)
pythonEditor.on('change', () => autosave())
cEditor.on('change', () => autosave())

$('copyToEditor').addEventListener('click', () => {
  const lang = blocksLang()
  ;(lang === 'c' ? cEditor : pythonEditor).setValue(generated())
  setMode(lang)
  toast(`Mã ${lang === 'c' ? 'C' : 'Python'} đã sẵn sàng để bạn sửa ✏️`)
})

// ====================================================================== Chế độ
function setMode(mode) {
  state.mode = mode
  document.body.dataset.mode = mode
  document.querySelectorAll('.modes [data-mode]').forEach((b) => b.classList.toggle('active', b.dataset.mode === mode))
  document.querySelectorAll('.view').forEach((v) => v.classList.toggle('active', v.id === `view-${mode}`))
  document.querySelector('.blocks-tools').classList.toggle('hidden', mode !== 'blocks')
  if (mode === 'blocks') Blockly.svgResize(workspace)
  if (mode === 'python') pythonEditor.refresh()
  if (mode === 'c') cEditor.refresh()
  updateButtons()
  autosave()
}
document.querySelectorAll('.modes [data-mode]').forEach((b) => b.addEventListener('click', () => setMode(b.dataset.mode)))

/** Ngôn ngữ và mã của chế độ hiện tại. */
function currentProgram() {
  if (state.mode === 'blocks') return { lang: blocksLang(), code: generated() }
  if (state.mode === 'c') return { lang: 'c', code: cEditor.getValue() }
  return { lang: 'python', code: pythonEditor.getValue() }
}

// ====================================================================== Console
const serialOut = $('serialOut')
const logOut = $('logOut')
const MAX_CONSOLE = 200_000

function appendTo(pre, text, cls) {
  const stick = pre.scrollTop + pre.clientHeight >= pre.scrollHeight - 30
  if (cls) {
    const span = document.createElement('span')
    span.className = cls
    span.textContent = text
    pre.append(span)
  } else {
    pre.append(text)
  }
  if (pre.textContent.length > MAX_CONSOLE) pre.textContent = pre.textContent.slice(-MAX_CONSOLE / 2)
  if (stick) pre.scrollTop = pre.scrollHeight
}
const serialWrite = (text) => {
  text = text.replace(/\r\n/g, '\n')
  // Bấm Dừng sinh ra lỗi KeyboardInterrupt – ẩn đi cho học sinh đỡ hoang mang
  if (state.stopRequested) text = text.replace(/Traceback \(most recent call last\):\n(?:  .*\n)*KeyboardInterrupt:?\s*\n?/g, '')
  if (text) appendTo(serialOut, text)
  watchForMicroPython(text)
}

// Mạch dùng chip USB CH340 tự khởi động lại khi mở cổng: lúc "hỏi thăm" có thể mạch đang khởi động nên tưởng là chương trình C.
// Hễ thấy MicroPython chào (">>>") mà app còn chưa nhận ra firmware → hỏi thăm lại.
let bannerTail = ''
let redetecting = false
function watchForMicroPython(text) {
  if (state.firmware || !state.conn || state.task || state.running || redetecting) return void (bannerTail = '')
  bannerTail = (bannerTail + text).slice(-600)
  if (!/MicroPython v[\d.][\s\S]*>>> ?$/.test(bannerTail)) return
  bannerTail = ''
  redetecting = true
  setTimeout(async () => {
    try {
      if (state.conn && !state.firmware && !state.mpy?.busy) await detectFirmware(true)
    } finally {
      redetecting = false
    }
  }, 400)
}
const sysLine = (text, cls = 'sys') => appendTo(serialOut, `${text}\n`, cls)
const logLine = (text, cls) => appendTo(logOut, text, cls)

function showConsole(name) {
  document.querySelectorAll('[data-console]').forEach((b) => b.classList.toggle('active', b.dataset.console === name))
  serialOut.classList.toggle('active', name === 'serial')
  logOut.classList.toggle('active', name === 'log')
}
document.querySelectorAll('[data-console]').forEach((b) => b.addEventListener('click', () => showConsole(b.dataset.console)))
$('clearBtn').addEventListener('click', () => {
  ;(serialOut.classList.contains('active') ? serialOut : logOut).textContent = ''
})
api.tools.onLog((text) => logLine(text))

$('replForm').addEventListener('submit', async (e) => {
  e.preventDefault()
  const line = $('replInput').value
  $('replInput').value = ''
  if (!state.conn) return toast('Chưa kết nối mạch.', true)
  try {
    await state.conn.write(line + '\r')
  } catch (err) {
    toast(errMsg(err), true)
  }
})

// ====================================================================== Kết nối
async function refreshPorts() {
  const select = $('portSelect')
  const previous = select.value
  const ports = (await api.serial.list()).filter((p) => !p.isBluetooth)
  ports.sort((a, b) => Number(b.isEsp) - Number(a.isEsp))
  state.ports = ports
  select.replaceChildren()
  for (const p of ports) {
    const label = p.label || `${p.path} · ${p.isEsp ? p.chip : p.manufacturer || 'USB'}`
    select.append(new Option(label, p.path))
  }
  select.append(new Option('Bluetooth LE…', 'ble'))
  const keep = [...select.options].find((o) => o.value === previous)
  select.value = keep ? previous : ports.find((p) => p.isEsp)?.path || select.options[0].value
}

function setStatus(text, s = 'off') {
  $('status').textContent = text
  $('status').dataset.state = s
  updateMood()
  renderBoard()
}

// ====================================================================== Hình mạch & tên mạch
/** Dòng chip lấy từ os.uname().machine của MicroPython, ví dụ "… with ESP32S3". */
function familyFromText(text) {
  const m = String(text || '').match(/ESP32-?(S2|S3|C2|C3|C5|C6|H2|P4)?/i)
  return m ? `ESP32${m[1] ? `-${m[1].toUpperCase()}` : ''}` : null
}

function boardDisplay() {
  const info = state.boardInfo
  const conn = state.conn
  const mpVersion = state.firmware?.match(/MicroPython\s+v?([\d.]+)/)?.[1]
  const family = info?.family || familyFromText(state.firmware) || familyFromText(state.board.name) || 'ESP32'
  let name = null
  if (conn) {
    if (info?.name) name = info.name
    else if (state.firmware) name = familyFromText(state.firmware) || 'ESP32'
    else name = state.ports.find((p) => p.path === conn.path)?.chip || family
  }
  const extra = []
  if (conn) extra.push(conn.kind === 'ble' ? `Bluetooth · ${conn.label}` : `USB · ${conn.label}`)
  if (conn && mpVersion) extra.push(`MicroPython ${mpVersion}`)
  else if (conn && !state.firmware && $('status').dataset.state !== 'busy') extra.push('Chương trình C')
  return { family, name, extra }
}

let lastBoardKey = ''
function renderBoard() {
  const { family, name, extra } = boardDisplay()
  const connected = !!state.conn
  const key = [family, connected, state.running].join('|')
  if (key !== lastBoardKey) {
    lastBoardKey = key
    $('boardView').innerHTML = boardSvg({ family, connected, running: state.running })
  }
  $('boardName').textContent = name || 'Chưa kết nối mạch'
  $('headerBoard').textContent = name || 'Chưa kết nối'
  const chips = connected ? boardChips(state.boardInfo, extra) : []
  $('boardChips').replaceChildren(
    ...chips.map((c, i) => Object.assign(document.createElement('span'), { className: `chip${i >= chips.length - extra.length ? ' accent' : ''}`, textContent: c })),
  )
  if (state.boardInfo?.mac && connected) $('boardName').parentElement.dataset.tip = `MAC ${state.boardInfo.mac} · ${state.boardInfo.chip}`
  else delete $('boardName').parentElement.dataset.tip
}

/** Thông tin mạch suy ra từ MicroPython (khi không đọc được bằng esptool, ví dụ qua Bluetooth). */
function infoFromMicroPython(mp) {
  if (!mp?.machine) return null
  const family = familyFromText(mp.machine) || 'ESP32'
  const flashMB = mp.flash ? Math.round(mp.flash / 1048576) : 0
  const psramMB = mp.heap > 6e6 ? 8 : mp.heap > 3e6 ? 4 : mp.heap > 1.5e6 ? 2 : 0
  const mac = mp.uid?.length === 12 ? mp.uid.match(/../g).join(':') : ''
  const features = family === 'ESP32-S3' ? ['Wi-Fi', 'BT 5 (LE)', 'Dual Core', '240MHz'] : []
  return { family, chip: mp.machine, flashMB, psramMB, mac, features, name: `${family}${flashMB ? ` N${flashMB}` : ''}${psramMB ? `R${psramMB}` : ''}` }
}

/**
 * Mạch ESP32-S3 đổi số cổng COM khi đổi firmware (USB-JTAG ⇄ USB của MicroPython).
 * Tìm lại cổng của cùng một mạch theo số sê-ri (MAC), hoặc cổng ESP32 duy nhất đang cắm.
 */
async function findBoardPort(serial, waitMs = 0) {
  const until = Date.now() + waitMs
  do {
    await refreshPorts()
    const esp = state.ports.filter((p) => p.isEsp)
    const hit = (serial && esp.find((p) => p.serial === serial)) || (esp.length === 1 ? esp[0] : null)
    if (hit) return hit.path
    if (waitMs) await new Promise((r) => setTimeout(r, 800))
  } while (Date.now() < until)
  return null
}

/** Đọc loại chip qua esptool (chỉ với cáp USB). Không được thì trả về null. */
async function identifyBoard(portPath) {
  if (boardInfoCache.has(portPath)) return boardInfoCache.get(portPath)
  const port = state.ports.find((p) => p.path === portPath)
  if (port && !port.isEsp) return null
  // Cổng USB của chính MicroPython (303a:4001) không vào được chế độ nạp bằng DTR/RTS → hỏi MicroPython sau
  if (port?.vendorId === '303a' && port.productId !== '1001') return null
  const info = await api.tools.identifyBoard({ portPath, python: state.board.python }).catch(() => null)
  if (info) boardInfoCache.set(portPath, info)
  return info
}

/** Biểu cảm của Fabi theo trạng thái hiện tại. */
function updateMood(override) {
  const mood =
    override ||
    (state.running ? 'run' : state.task ? 'busy' : !state.conn ? 'sleep' : $('status').dataset.state === 'busy' ? 'busy' : 'happy')
  if (document.querySelector('[data-fabi]')?.dataset.mood !== mood) setMood(mood)
}

function updateButtons() {
  const { lang } = currentProgram()
  const connected = !!state.conn
  const needsMpy = lang === 'python'
  const btn = $('connectBtn')
  btn.querySelector('span').textContent = connected ? 'Ngắt' : 'Kết nối'
  btn.querySelector('.ic-connect').classList.toggle('hidden', connected)
  btn.querySelector('.ic-disconnect').classList.toggle('hidden', !connected)
  btn.classList.toggle('btn-error', connected)
  btn.classList.toggle('btn-soft', connected)
  btn.classList.toggle('btn-info', !connected)
  updateMood()
  renderBoard()
  $('runBtn').disabled = state.running || state.task || (needsMpy && !state.firmware)
  $('uploadBtn').disabled = state.running || state.task || (needsMpy && !state.firmware)
  $('stopBtn').disabled = !state.running && !state.task
  $('firmwareBtn').disabled = state.running || state.task
  $('portSelect').disabled = connected || state.task
  const viaBle = state.conn?.kind === 'ble'
  $('bleBtn').disabled = !!state.task || state.running
  $('bleBtn').classList.toggle('btn-soft', !viaBle)
  $('bleBtn').dataset.tip = viaBle ? 'Ngắt Bluetooth' : 'Kết nối qua Bluetooth (không cần dây)'
  $('resetBtn').disabled = !connected
  const hint = needsMpy && !state.firmware ? 'Kết nối mạch đã cài firmware Fabrika để chạy' : null
  $('runBtn').dataset.tip = hint || 'Chạy chương trình (F5)'
  $('uploadBtn').dataset.tip = hint || 'Nạp vào mạch – tự chạy cả khi rút USB'
  $('connectBtn').dataset.tip = connected ? 'Ngắt kết nối với mạch' : 'Kết nối với mạch đã chọn'
  tooltips.refresh()
}

async function connect() {
  let target = $('portSelect').value
  if (target !== 'ble') {
    // Cổng đã chọn có thể đã biến mất (mạch khởi động lại sang cổng khác) → tìm lại mạch
    const known = state.ports.find((p) => p.path === target)
    await refreshPorts()
    if (!state.ports.some((p) => p.path === target)) {
      const moved = await findBoardPort(known?.serial)
      if (!moved) {
        toast(`Không thấy mạch ở ${target}. Hãy kiểm tra cáp USB rồi bấm quét lại cổng 🔄`, true)
        return false
      }
      sysLine(`🔀 Mạch đã chuyển từ ${target} sang ${moved}.`)
      target = moved
      $('portSelect').value = moved
    }
  }
  const conn = target === 'ble' ? new BleConnection() : new UsbConnection(target)
  state.boardInfo = null
  if (target !== 'ble') {
    setStatus('Đang nhận diện mạch…', 'busy')
    $('connectBtn').disabled = true
    state.boardInfo = await identifyBoard(target)
    $('connectBtn').disabled = false
    if (state.boardInfo) sysLine(`🔍 Nhận ra mạch ${state.boardInfo.name} (${state.boardInfo.chip})`)
  }
  setStatus('Đang kết nối…', 'busy')
  try {
    await conn.open()
  } catch (err) {
    setStatus('Chưa kết nối')
    if (err.name !== 'NotFoundError') toast(errMsg(err), true)
    return false
  }
  state.conn = conn
  state.mpy = new MicroPython(conn, serialWrite)
  conn.onClose(() => {
    if (state.conn !== conn) return
    state.conn = state.mpy = state.firmware = state.boardInfo = null
    state.running = false
    setStatus('Chưa kết nối')
    sysLine('🔌 Đã ngắt kết nối. Fabi đi ngủ đây… 💤')
    updateButtons()
  })
  conn.onStatus?.((st) => {
    if (state.conn !== conn) return
    if (st === 'reconnecting') {
      setStatus('Bluetooth · đang nối lại…', 'busy')
      sysLine('📡 Mạch vừa khởi động lại / mất sóng – đang tự nối lại Bluetooth…')
    } else {
      setStatus('Bluetooth · sẵn sàng!', 'on')
      sysLine('✅ Đã nối lại Bluetooth!', 'ok')
    }
  })
  sysLine(`🔗 Đã kết nối ${conn.label}! Đang hỏi thăm mạch…`)
  setStatus(`Đã kết nối ${conn.kind === 'ble' ? 'Bluetooth' : 'USB'}`, 'busy')
  updateButtons()
  await detectFirmware()
  return true
}

async function detectFirmware(quiet = false) {
  try {
    // Thử vài lần: mạch có thể đang khởi động lại (CH340 reset khi mở cổng, boot.py bật Bluetooth mất ~1–2 giây)
    for (let attempt = 0; ; attempt++) {
      try {
        state.firmware = await state.mpy.probe()
        break
      } catch (err) {
        if (attempt >= 2 || !state.conn) throw err
        await new Promise((r) => setTimeout(r, 1500))
      }
    }
    if (!state.boardInfo) state.boardInfo = infoFromMicroPython(state.mpy.info)
    sysLine(`🤖 Xin chào! Mạch của bạn: ${state.firmware}`, 'ok')
    await ensureFabrikaLib()
    setStatus(`${state.conn.kind === 'ble' ? 'Bluetooth' : state.conn.label} · sẵn sàng!`, 'on')
  } catch {
    state.firmware = null
    if (quiet) {
      /* lần hỏi lại tự động: không báo gì thêm */
    } else if (state.conn) {
      setStatus(`${state.conn.label} · đang chạy chương trình C`, 'warn')
      sysLine('💡 Mạch đang chạy chương trình C. Bạn vẫn nạp được C; muốn chạy Python hãy bấm "✨ Cài firmware".')
    } else {
      sysLine('🙈 Mạch chưa có firmware Fabrika nên chưa nói chuyện được. Bấm "✨ Cài firmware" để cài, hoặc chọn chế độ C rồi bấm 🚀 Nạp.', 'err')
    }
  }
  updateButtons()
}

/** Có MicroPython nhưng thiếu thư viện Bluetooth của Fabrika (ví dụ lần cài trước bị ngắt giữa chừng) → cài bổ sung. */
async function ensureFabrikaLib() {
  if (state.conn?.kind !== 'usb') return
  try {
    const files = await state.mpy.listFiles()
    if (files.includes('fabrika_ble.py')) return
    sysLine('📦 Mạch chưa có thư viện Bluetooth của Fabrika, đang cài thêm…')
    await state.mpy.writeFiles({ 'fabrika_ble.py': fabrikaBlePy, 'boot.py': bootPy })
    await state.mpy.softReset()
    sysLine('✅ Đã cài thư viện Fabrika. Mạch giờ có Bluetooth tên "Fabrika-xxxx" 📡', 'ok')
  } catch (err) {
    sysLine(`Không cài được thư viện Fabrika: ${errMsg(err)}`, 'err')
  }
}

async function disconnect() {
  const conn = state.conn
  if (conn) await conn.close().catch(() => {})
}

$('connectBtn').addEventListener('click', () => (state.conn ? disconnect() : connect()))
$('refreshBtn').addEventListener('click', refreshPorts)
$('bleBtn').addEventListener('click', async () => {
  if (state.conn?.kind === 'ble') return disconnect()
  if (state.conn) await disconnect() // đang nối USB → chuyển sang Bluetooth
  $('portSelect').value = 'ble'
  connect()
})
$('resetBtn').addEventListener('click', async () => {
  if (state.conn?.kind === 'usb') await api.serial.reset()
  else await state.mpy?.softReset()
})

// ====================================================================== Chạy / nạp
function setTask(text) {
  state.task = !!text
  $('taskState').textContent = text || ''
  updateButtons()
}

function usbPortForUpload() {
  const target = state.conn?.kind === 'usb' ? state.conn.path : $('portSelect').value
  if (!target || target === 'ble') throw new Error('Nạp chương trình C cần cáp USB: hãy chọn cổng USB của mạch.')
  return target
}

async function buildAndUploadC(code) {
  const portPath = usbPortForUpload()
  const wasConnected = !!state.conn
  if (wasConnected) await disconnect()
  logOut.textContent = ''
  showConsole('log')
  setTask('Đang biên dịch và nạp chương trình C… (lần đầu hơi lâu một chút)')
  try {
    await api.tools.buildC({ code, fqbn: state.board.fqbn, portPath, upload: true })
    logLine('\n🎉 Nạp chương trình C thành công!\n', 'ok')
    toast('Tuyệt vời! Chương trình đã nằm trong mạch rồi 🎉')
    celebrate()
    // Mở lại cổng để xem Serial (mạch tự khởi động lại sau khi nạp)
    await new Promise((r) => setTimeout(r, 1500))
    showConsole('serial')
    $('portSelect').value = portPath
    const conn = new UsbConnection(portPath)
    await conn.open()
    state.conn = conn
    state.mpy = new MicroPython(conn, serialWrite)
    state.firmware = null
    state.boardInfo = boardInfoCache.get(portPath) || null
    conn.onClose(() => {
      if (state.conn !== conn) return
      state.conn = state.mpy = state.boardInfo = null
      setStatus('Chưa kết nối')
      updateButtons()
    })
    setStatus(`${portPath} · đang chạy chương trình C`, 'on')
    sysLine(`👀 Đang nghe mạch nói gì trên ${portPath}…`)
  } catch (err) {
    logLine(`\n✗ ${errMsg(err)}\n`, 'err')
    toast(errMsg(err), true)
  } finally {
    setTask(null)
  }
}

async function run() {
  const { lang, code } = currentProgram()
  if (lang === 'c') return buildAndUploadC(code)
  if (!state.mpy || !state.firmware) return toast('Hãy kết nối mạch (đã cài firmware Fabrika) trước nhé!', true)
  showConsole('serial')
  sysLine('▶ Bắt đầu chạy! Bấm ■ Dừng để dừng lại.')
  state.running = true
  state.stopRequested = false
  updateButtons()
  try {
    await state.mpy.run(code)
    sysLine(state.stopRequested ? '⏹ Đã dừng chương trình.' : '🏁 Chương trình đã chạy xong.')
  } catch (err) {
    sysLine(errMsg(err), 'err')
  } finally {
    state.running = false
    updateButtons()
  }
}

async function upload() {
  const { lang, code } = currentProgram()
  if (lang === 'c') return buildAndUploadC(code)
  if (!state.mpy || !state.firmware) return toast('Hãy kết nối mạch (đã cài firmware Fabrika) trước nhé!', true)
  showConsole('serial')
  const viaBle = state.conn.kind === 'ble'
  setTask(viaBle ? 'Đang nạp qua Bluetooth…' : 'Đang nạp chương trình vào mạch…')
  const t0 = Date.now()
  let ok = false
  try {
    await state.mpy.writeFile('main.py', code)
    sysLine(`🎉 Đã nạp xong (${((Date.now() - t0) / 1000).toFixed(1)} giây)! Từ giờ mỗi lần bật mạch, chương trình sẽ tự chạy.`, 'ok')
    celebrate()
    ok = true
    // USB: khởi động lại mềm để chạy main.py. Bluetooth: khởi động lại sẽ tắt Bluetooth (rớt kết nối),
    // nên chạy luôn chương trình vừa nạp ngay trên kết nối hiện tại.
    if (!viaBle) await state.mpy.softReset()
  } catch (err) {
    sysLine(errMsg(err), 'err')
    toast(errMsg(err), true)
  } finally {
    setTask(null)
  }
  if (ok && viaBle) run()
}

async function stop() {
  if (state.task) return api.tools.cancel()
  state.stopRequested = true
  if (state.mpy) await state.mpy.stop().catch((err) => toast(errMsg(err), true))
}

$('runBtn').addEventListener('click', run)
$('uploadBtn').addEventListener('click', upload)
$('stopBtn').addEventListener('click', stop)

// ====================================================================== Firmware
$('firmwareBtn').addEventListener('click', async () => {
  if (api.isWeb) return toast('Cài firmware cần FabrikaStudio trên máy tính (cắm cáp USB). Cài một lần là dùng Bluetooth trên điện thoại được.', true)
  let portPath
  try {
    portPath = usbPortForUpload()
  } catch {
    return toast('Cài firmware cần cáp USB: hãy chọn cổng USB của mạch.', true)
  }
  const tools = await api.tools.status()
  const ok = await confirmDialog(
    'Cài firmware Fabrika',
    [
      Object.assign(document.createElement('div'), {
        className: 'alert alert-warning alert-soft font-bold',
        textContent: `⚠️ Sẽ XOÁ toàn bộ chương trình đang có trên mạch ở ${portPath} và cài MicroPython + Bluetooth LE của Fabrika.`,
      }),
      Object.assign(document.createElement('p'), {
        className: 'text-sm font-semibold opacity-70',
        textContent: tools.micropythonFirmware
          ? `Firmware: ${tools.micropythonFirmware.split(/[\\/]/).pop()}`
          : 'Chưa có file firmware: hãy chạy "npm run setup" trước.',
      }),
    ],
    'Xoá và cài đặt',
  )
  if (!ok) return
  const boardSerial = state.ports.find((p) => p.path === portPath)?.serial
  await disconnect()
  logOut.textContent = ''
  showConsole('log')
  setTask('Đang cài firmware…')
  try {
    await api.tools.flashMicroPython({ portPath, python: state.board.python })
    logLine('\n✓ Đã ghi MicroPython. Đang cài thư viện Fabrika…\n', 'ok')
    logLine('Đang chờ mạch khởi động lại…\n')
    await new Promise((r) => setTimeout(r, 2000))
    // Sau khi cài, mạch hiện ra ở cổng COM khác (USB của MicroPython)
    const newPort = await findBoardPort(boardSerial, 15000)
    if (!newPort) throw new Error('Không thấy mạch sau khi cài. Hãy rút ra cắm lại rồi bấm Kết nối.')
    if (newPort !== portPath) logLine(`Mạch giờ ở cổng ${newPort}.\n`)
    await new Promise((r) => setTimeout(r, 800))
    setTask(null)
    $('portSelect').value = newPort
    if (!(await connect()) || !state.firmware) throw new Error('Không kết nối lại được mạch sau khi cài.')
    setTask('Đang cài thư viện Fabrika…')
    await state.mpy.writeFiles({ 'fabrika_ble.py': fabrikaBlePy, 'boot.py': bootPy })
    await state.mpy.softReset()
    logLine('✓ Cài firmware Fabrika hoàn tất.\n', 'ok')
    toast('Cài xong rồi! Mạch giờ có Bluetooth tên "Fabrika-xxxx" 📡')
    celebrate()
    showConsole('serial')
  } catch (err) {
    logLine(`\n✗ ${errMsg(err)}\n`, 'err')
    toast(errMsg(err), true)
  } finally {
    setTask(null)
  }
})

// ====================================================================== Cấu hình mạch
$('settingsBtn').addEventListener('click', async () => {
  const board = await boardSettingsDialog(state.board)
  if (!board) return
  state.board = board
  saveBoard(board)
  workspace.updateToolbox(buildToolbox())
  paintToolbox()
  phone.renderCats()
  workspace.getAllBlocks(false).forEach((b) => b.render?.())
  refreshGenerated()
  toast('Đã lưu cấu hình mạch 🛠️')
})

// ====================================================================== Dự án
function projectData() {
  return {
    format: 'fabrika',
    version: 1,
    name: projectName(),
    mode: state.mode,
    blocksLang: blocksLang(),
    blocks: blocksXml(),
    python: pythonEditor.getValue(),
    c: cEditor.getValue(),
  }
}

function loadProject(data) {
  if (data?.format !== 'fabrika') throw new Error('Tệp không phải dự án Fabrika.')
  $('projectName').value = data.name || 'Dự án của tôi'
  $('blocksLang').value = data.blocksLang === 'c' ? 'c' : 'python'
  loadBlocksXml(data.blocks)
  requestAnimationFrame(() => phone.fitProgram())
  pythonEditor.setValue(data.python ?? '')
  cEditor.setValue(data.c ?? '')
  setMode(['blocks', 'python', 'c'].includes(data.mode) ? data.mode : 'blocks')
  refreshGenerated()
}

function projectName() {
  return $('projectName').value.trim()
}
/** Tên tệp gợi ý từ tên dự án (bỏ dấu, thay ký tự lạ bằng gạch ngang). */
function suggestedFileName() {
  const slug = projectName()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .replace(/[^\w-]+/g, '-')
    .replace(/^-+|-+$/g, '')
  return `${slug || 'du-an'}.fabrika`
}
$('projectName').addEventListener('input', () => autosave())
$('projectName').addEventListener('keydown', (e) => e.key === 'Enter' && e.target.blur())

let saveTimer
function autosave() {
  clearTimeout(saveTimer)
  saveTimer = setTimeout(() => localStorage.setItem(AUTOSAVE_KEY, JSON.stringify(projectData())), 500)
}

async function saveProject() {
  const path = await api.file.save({
    content: JSON.stringify(projectData(), null, 2),
    kind: 'fabrika',
    suggestedName: suggestedFileName(),
    filePath: state.filePath,
  })
  if (path) {
    state.filePath = path
    if (!projectName()) $('projectName').value = path.split(/[\\/]/).pop().replace(/\.fabrika$/i, '')
    document.title = `FabrikaStudio – ${path.split(/[\\/]/).pop()}`
    toast('Đã lưu dự án 💾')
  }
}

async function openProject() {
  openProjectFile(await api.file.open({ kind: 'fabrika' }))
}

/** Nạp tệp dự án { path, content } – từ hộp thoại Mở hoặc khi bấm đúp tệp .fabrika. */
function openProjectFile(file) {
  if (!file) return
  try {
    loadProject(JSON.parse(file.content))
    state.filePath = file.path
    if (!projectName()) $('projectName').value = file.path.split(/[\\/]/).pop().replace(/\.fabrika$/i, '')
    document.title = `FabrikaStudio – ${file.path.split(/[\\/]/).pop()}`
  } catch (err) {
    toast(`Không mở được: ${errMsg(err)}`, true)
  }
}

async function newProject() {
  if (!(await confirmDialog('Dự án mới', 'Xoá chương trình hiện tại và bắt đầu dự án mới?', 'Tạo mới'))) return
  state.filePath = null
  document.title = 'FabrikaStudio'
  loadProject({ format: 'fabrika', name: 'Dự án mới', mode: state.mode, blocks: DEFAULT_BLOCKS, python: DEFAULT_PYTHON, c: DEFAULT_C })
}

$('saveBtn').addEventListener('click', saveProject)
$('openBtn').addEventListener('click', openProject)
$('newBtn').addEventListener('click', newProject)

// ====================================================================== Hoàn tác / phóng to
function activeEditor() {
  return state.mode === 'python' ? pythonEditor : state.mode === 'c' ? cEditor : null
}
$('undoBtn').addEventListener('click', () => (activeEditor() ? activeEditor().undo() : workspace.undo(false)))
$('redoBtn').addEventListener('click', () => (activeEditor() ? activeEditor().redo() : workspace.undo(true)))
let codeSize = 14.5
function zoom(step) {
  if (!activeEditor()) return workspace.zoomCenter(step)
  codeSize = Math.min(24, Math.max(11, codeSize + step))
  document.documentElement.style.setProperty('--code-size', `${codeSize}px`)
  pythonEditor.refresh()
  cEditor.refresh()
}
$('zoomInBtn').addEventListener('click', () => zoom(1))
$('zoomOutBtn').addEventListener('click', () => zoom(-1))

document.addEventListener('keydown', (e) => {
  if (e.ctrlKey && e.key.toLowerCase() === 's') {
    e.preventDefault()
    saveProject()
  } else if (e.ctrlKey && e.key.toLowerCase() === 'o') {
    e.preventDefault()
    openProject()
  } else if (e.key === 'F5') {
    e.preventDefault()
    if (!$('runBtn').disabled) run()
  }
})

// Bấm đúp tệp .fabrika khi app đang mở
api.file.onOpened?.((file) => openProjectFile(file))

// ====================================================================== Khởi động
setupBleChooser()
try {
  loadProject(JSON.parse(localStorage.getItem(AUTOSAVE_KEY)))
} catch {
  loadProject({ format: 'fabrika', name: 'Dự án đầu tiên', mode: 'blocks', blocks: DEFAULT_BLOCKS, python: DEFAULT_PYTHON, c: DEFAULT_C })
}
// App được mở bằng cách bấm đúp một tệp .fabrika
api.file.pending?.().then(openProjectFile)
const startMode = new URLSearchParams(location.search).get('mode')
if (startMode) setMode(startMode)
refreshPorts()
updateButtons()
sysLine('👋 Chào bạn! Mình là Fabi. Cắm mạch vào máy, chọn cổng rồi bấm 🔌 Kết nối nhé!')
window.addEventListener('resize', () => Blockly.svgResize(workspace))
window.__fabrika = { workspace, state, setMode, showConsole, renderBoard } // để kiểm thử
