// FabrikaStudio – tiến trình chính (Electron main process)
// Quản lý: cửa sổ, cổng USB serial, chọn thiết bị Bluetooth LE, biên dịch & nạp C (arduino-cli),
// nạp firmware MicroPython (esptool), mở/lưu dự án.
const { app, BrowserWindow, ipcMain, dialog, shell } = require('electron')
const { spawn } = require('node:child_process')
const fs = require('node:fs')
const path = require('node:path')
const { SerialPort } = require('serialport')

const ROOT = path.resolve(__dirname, '..')
const isDev = process.argv.includes('--dev')
// Khi đã đóng gói (exe/app): tools/ và firmware/ nằm ngoài app.asar, trong thư mục resources
const RES = app.isPackaged ? process.resourcesPath : ROOT
// Chế độ chụp màn hình để kiểm thử: vẽ bằng CPU cho ảnh chụp ổn định
if (process.argv.some((a) => a.startsWith('--screenshot='))) {
  app.disableHardwareAcceleration()
  // Dữ liệu riêng cho kiểm thử: không đụng tới dự án người dùng đang mở
  app.setPath('userData', path.join(require('node:os').tmpdir(), 'fabrika-test-profile'))
  // Cửa sổ bị che vẫn phải vẽ để chụp được
  app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion')
  app.commandLine.appendSwitch('disable-renderer-backgrounding')
}

// VID của các chip USB thường gặp trên mạch ESP32
const ESP_VIDS = {
  '303a': 'ESP32',
  '10c4': 'CP210x',
  '1a86': 'CH340/CH9102',
  '0403': 'FTDI',
}

/** @type {BrowserWindow} */
let win
/** @type {SerialPort | null} */
let port = null
/** @type {((id: string) => void) | null} */
let bleCallback = null
/** @type {import('node:child_process').ChildProcess | null} */
let task = null

function send(channel, ...args) {
  if (win && !win.isDestroyed()) win.webContents.send(channel, ...args)
}

function createWindow() {
  const [w, h] = (process.argv.find((a) => a.startsWith('--size='))?.slice(7) || '1440x900').split('x').map(Number)
  win = new BrowserWindow({
    width: w,
    height: h,
    minWidth: 1000,
    minHeight: 640,
    title: 'FabrikaStudio',
    backgroundColor: '#f4f6fb',
    icon: path.join(ROOT, 'src/public/fabrika.png'),
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false,
    },
  })

  const arg = (name) => process.argv.find((a) => a.startsWith(`--${name}=`))?.split('=').slice(1).join('=')
  const mode = arg('mode')
  win.loadFile(path.join(ROOT, 'dist/index.html'), mode ? { query: { mode } } : undefined)
  if (isDev) win.webContents.openDevTools({ mode: 'detach' })

  // Dùng khi kiểm thử: --screenshot=<tệp.png> chụp cửa sổ sau khi tải xong rồi thoát.
  const shot = arg('screenshot')
  if (shot) {
    win.webContents.on('console-message', (e) => {
      const { level, message } = e
      if (level === 'error' || level === 'warning') console.log(`[renderer ${level}] ${message}`)
    })
    win.webContents.once('did-finish-load', () => {
      setTimeout(async () => {
        const js = arg('eval')
        if (js) {
          console.log('[eval]', await win.webContents.executeJavaScript(js).catch((e) => String(e)))
          await new Promise((r) => setTimeout(r, 1200))
        }
        const img = await win.webContents.capturePage()
        fs.writeFileSync(shot, img.toPNG())
        app.quit()
      }, Number(arg('delay') || 2500))
    })
  }

  // Web Bluetooth: Chromium gọi sự kiện này mỗi khi quét thấy thiết bị mới.
  // Gửi danh sách cho giao diện để người dùng chọn.
  win.webContents.on('select-bluetooth-device', (event, devices, callback) => {
    event.preventDefault()
    bleCallback = callback
    send(
      'ble:devices',
      devices.map((d) => ({ id: d.deviceId, name: d.deviceName || '(không tên)' })),
    )
  })

  win.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url)
    return { action: 'deny' }
  })
}

// ---------------------------------------------------------------- Bluetooth
ipcMain.on('ble:choose', (_e, deviceId) => {
  if (bleCallback) bleCallback(deviceId || '')
  bleCallback = null
})

// ---------------------------------------------------------------- USB serial
ipcMain.handle('serial:list', async () => {
  const ports = await SerialPort.list()
  return ports.map((p) => {
    const vid = (p.vendorId || '').toLowerCase()
    return {
      path: p.path,
      vendorId: vid,
      productId: (p.productId || '').toLowerCase(),
      manufacturer: p.manufacturer || '',
      chip: ESP_VIDS[vid] || '',
      isEsp: vid in ESP_VIDS,
      isBluetooth: (p.pnpId || '').startsWith('BTHENUM'),
      // Số sê-ri chuẩn hoá (mạch ESP32 dùng MAC) – để nhận ra cùng một mạch khi nó đổi sang cổng COM khác
      serial: (p.serialNumber || '').replace(/[^0-9a-f]/gi, '').slice(0, 12).toUpperCase(),
    }
  })
})

function closePort() {
  return new Promise((resolve) => {
    if (!port) return resolve()
    const p = port
    port = null
    if (!p.isOpen) return resolve()
    p.close(() => resolve())
  })
}

ipcMain.handle('serial:open', async (_e, portPath, baudRate = 115200) => {
  await closePort()
  return new Promise((resolve, reject) => {
    const p = new SerialPort({ path: portPath, baudRate, autoOpen: false, hupcl: false })
    p.open((err) => {
      if (err) return reject(new Error(`Không mở được ${portPath}: ${err.message}`))
      // Không giữ DTR/RTS: trên ESP32 hai chân này điều khiển reset / chế độ nạp.
      p.set({ dtr: false, rts: false }, () => {
        port = p
        p.on('data', (buf) => send('serial:data', new Uint8Array(buf)))
        p.on('close', () => {
          if (port === p) port = null
          send('serial:closed')
        })
        p.on('error', (e) => send('serial:error', e.message))
        resolve(true)
      })
    })
  })
})

ipcMain.handle('serial:write', async (_e, data) => {
  if (!port) throw new Error('Chưa kết nối cổng USB')
  const p = port
  // Cổng USB-Serial/JTAG của ESP32-S3 không nhận dữ liệu khi firmware trên mạch không đọc nó:
  // khi đó lệnh ghi treo mãi, nên phải có thời hạn.
  let timer
  try {
    await Promise.race([
      new Promise((resolve, reject) =>
        p.write(Buffer.from(data), (err) => (err ? reject(err) : p.drain(() => resolve()))),
      ),
      new Promise((_, reject) => {
        timer = setTimeout(
          () =>
            reject(
              new Error('Mạch không nhận dữ liệu. Có thể mạch chưa cài firmware Fabrika (MicroPython).'),
            ),
          4000,
        )
      }),
    ])
  } catch (err) {
    if (port === p) await closePort() // huỷ lệnh ghi đang treo
    throw err
  } finally {
    clearTimeout(timer)
  }
})

ipcMain.handle('serial:close', () => closePort())

// Khởi động lại mạch (giống nút RESET): RTS kéo EN xuống rồi thả ra
ipcMain.handle('serial:reset', async () => {
  if (!port) return
  const set = (s) => new Promise((r) => port.set(s, () => r()))
  await set({ dtr: false, rts: true })
  await new Promise((r) => setTimeout(r, 120))
  await set({ dtr: false, rts: false })
})

// ---------------------------------------------------------------- Công cụ ngoài
function findArduinoCli() {
  const local = path.join(RES, 'tools', process.platform === 'win32' ? 'arduino-cli.exe' : 'arduino-cli')
  return fs.existsSync(local) ? local : 'arduino-cli'
}

function findMicroPythonFirmware() {
  const dir = path.join(RES, 'firmware', 'bin')
  if (!fs.existsSync(dir)) return null
  const bin = fs
    .readdirSync(dir)
    .filter((f) => f.endsWith('.bin'))
    .sort()
    .pop()
  return bin ? path.join(dir, bin) : null
}

// ---------------------------------------------------------------- esptool (tự cài, không cần Python)
// Dùng bản esptool chạy độc lập của Espressif. Thứ tự tìm: kèm trong bộ cài → đã tải về trước đó →
// tự tải từ GitHub (lần đầu) → cuối cùng mới dùng "python -m esptool".
const ESPTOOL_VERSION = 'v5.7.0'
const ESPTOOL_EXE = process.platform === 'win32' ? 'esptool.exe' : 'esptool'

function esptoolTarget() {
  const arm = process.arch === 'arm64'
  if (process.platform === 'win32') return { name: 'windows-amd64', ext: 'zip' }
  if (process.platform === 'darwin') return { name: arm ? 'macos-arm64' : 'macos-amd64', ext: 'tar.gz' }
  return { name: arm ? 'linux-aarch64' : 'linux-amd64', ext: 'tar.gz' }
}

const esptoolUserDir = () => path.join(app.getPath('userData'), 'tools', 'esptool', ESPTOOL_VERSION)

function findEsptool() {
  const candidates = [
    path.join(RES, 'tools', 'esptool', ESPTOOL_EXE), // kèm trong bộ cài
    path.join(ROOT, 'tools', 'esptool', `${process.platform}-${process.arch}`, ESPTOOL_EXE), // khi chạy từ mã nguồn
    path.join(esptoolUserDir(), ESPTOOL_EXE), // đã tự tải trước đó
  ]
  return candidates.find((f) => fs.existsSync(f)) || null
}

async function downloadEsptool() {
  const { name, ext } = esptoolTarget()
  const url = `https://github.com/espressif/esptool/releases/download/${ESPTOOL_VERSION}/esptool-${ESPTOOL_VERSION}-${name}.${ext}`
  const dest = esptoolUserDir()
  const tmp = path.join(app.getPath('temp'), `fabrika-esptool-${Date.now()}`)
  fs.mkdirSync(tmp, { recursive: true })
  try {
    send('task:log', `📦 Lần đầu dùng: đang tự cài công cụ nạp mạch (esptool ${ESPTOOL_VERSION})…\n`)
    const res = await fetch(url)
    if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`)
    const total = Number(res.headers.get('content-length')) || 0
    const chunks = []
    let got = 0
    let shown = 0
    for await (const chunk of res.body) {
      chunks.push(chunk)
      got += chunk.length
      const pct = total ? Math.floor((got / total) * 100) : 0
      if (pct >= shown + 20) {
        shown = pct - (pct % 20)
        send('task:log', `   … ${shown}%\n`)
      }
    }
    const archive = path.join(tmp, `esptool.${ext}`)
    fs.writeFileSync(archive, Buffer.concat(chunks))
    // tar có sẵn trên Windows 10+ (đọc được cả .zip) và macOS/Linux
    const tar = process.platform === 'win32' ? path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe') : 'tar'
    await new Promise((resolve, reject) => {
      const child = spawn(tar, ['-xf', archive, '-C', tmp], { windowsHide: true })
      child.on('error', reject)
      child.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`giải nén lỗi (mã ${code})`))))
    })
    const exe = path.join(tmp, `esptool-${name}`, ESPTOOL_EXE)
    if (!fs.existsSync(exe)) throw new Error('không thấy esptool trong gói tải về')
    fs.mkdirSync(dest, { recursive: true })
    fs.copyFileSync(exe, path.join(dest, ESPTOOL_EXE))
    fs.chmodSync(path.join(dest, ESPTOOL_EXE), 0o755)
    send('task:log', '✓ Đã cài esptool.\n')
    return path.join(dest, ESPTOOL_EXE)
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true })
  }
}

let esptoolDownload = null
/** Trả về { cmd, pre }: lệnh esptool và các tham số đứng trước (với Python là -m esptool). */
async function ensureEsptool(python) {
  const found = findEsptool()
  if (found) return { cmd: found, pre: [] }
  try {
    esptoolDownload ??= downloadEsptool()
    return { cmd: await esptoolDownload, pre: [] }
  } catch (err) {
    esptoolDownload = null
    send('task:log', `⚠ Không tự tải được esptool (${err.message}). Thử dùng Python có sẵn trên máy…\n`)
    return { cmd: python || (process.platform === 'win32' ? 'python' : 'python3'), pre: ['-m', 'esptool'] }
  }
}

/** Chạy một lệnh, gửi từng dòng log về giao diện. */
function runTask(cmd, args, opts = {}) {
  return new Promise((resolve, reject) => {
    if (task) return reject(new Error('Đang có tác vụ khác chạy'))
    send('task:log', `$ ${path.basename(cmd)} ${args.join(' ')}\n`)
    const child = spawn(cmd, args, { windowsHide: true, ...opts })
    task = child
    child.stdout.on('data', (d) => send('task:log', d.toString()))
    child.stderr.on('data', (d) => send('task:log', d.toString()))
    child.on('error', (err) => {
      task = null
      reject(err.code === 'ENOENT' ? new Error(`Không tìm thấy "${cmd}". Hãy chạy: npm run setup`) : err)
    })
    child.on('close', (code) => {
      task = null
      code === 0 ? resolve() : reject(new Error(`${path.basename(cmd)} kết thúc với mã lỗi ${code}`))
    })
  })
}

ipcMain.handle('task:cancel', () => {
  if (task) task.kill()
})

ipcMain.handle('tools:status', () => {
  const cli = findArduinoCli()
  return {
    arduinoCli: cli !== 'arduino-cli' ? cli : null,
    micropythonFirmware: findMicroPythonFirmware(),
    esptool: findEsptool(),
  }
})

// Biên dịch (và nạp) chương trình C/C++ cho ESP32 bằng arduino-cli
ipcMain.handle('arduino:build', async (_e, { code, fqbn, portPath, upload }) => {
  const sketchDir = path.join(app.getPath('userData'), 'sketch', 'fabrika_sketch')
  fs.mkdirSync(sketchDir, { recursive: true })
  fs.writeFileSync(path.join(sketchDir, 'fabrika_sketch.ino'), code)

  const args = ['compile', '--fqbn', fqbn, sketchDir]
  if (upload) {
    if (!portPath) throw new Error('Chưa chọn cổng USB để nạp')
    await closePort() // arduino-cli cần độc quyền cổng serial
    args.push('--upload', '-p', portPath)
  }
  await runTask(findArduinoCli(), args, {
    env: {
      ...process.env,
      ARDUINO_BOARD_MANAGER_ADDITIONAL_URLS: 'https://espressif.github.io/arduino-esp32/package_esp32_index.json',
    },
  })
})

// Nhận diện mạch: hỏi trực tiếp con chip bằng esptool (loại chip, flash, PSRAM, MAC).
// Lưu ý: esptool khởi động lại mạch khi xong.
function parseChipInfo(text) {
  const chipLine = text.match(/Chip type:\s*(.+)/)?.[1] || text.match(/Chip is (.+)/)?.[1]
  if (!chipLine) return null
  const family = chipLine.match(/ESP32(-[A-Z]\d+)?/i)?.[0].toUpperCase() || 'ESP32'
  const features = (text.match(/Features:\s*(.+)/)?.[1] || '').split(',').map((f) => f.trim()).filter(Boolean)
  const psramMB = Number(text.match(/PSRAM (\d+)MB/)?.[1]) || 0
  const flashMB = Number(text.match(/Detected flash size:\s*(\d+)MB/)?.[1]) || 0
  return {
    family,
    chip: chipLine.trim(),
    revision: chipLine.match(/revision (v[\d.]+)/)?.[1] || '',
    package: chipLine.match(/\((QFN\d+|[A-Z]+\d*)\)/)?.[1] || '',
    features,
    flashMB,
    psramMB,
    mac: text.match(/MAC:\s*([0-9a-f:]{17})/i)?.[1] || '',
    usbMode: text.match(/USB mode:\s*(.+)/)?.[1]?.trim() || '',
    name: `${family}${flashMB ? ` N${flashMB}` : ''}${psramMB ? `R${psramMB}` : ''}`,
  }
}

ipcMain.handle('board:identify', async (_e, { portPath, python }) => {
  if (task) return null
  await closePort()
  const esp = await ensureEsptool(python)
  const out = await new Promise((resolve) => {
    let text = ''
    const child = spawn(esp.cmd, [...esp.pre, '--port', portPath, 'flash-id'], { windowsHide: true })
    const timer = setTimeout(() => child.kill(), 20000)
    child.stdout.on('data', (d) => (text += d))
    child.stderr.on('data', (d) => (text += d))
    child.on('error', () => resolve(''))
    child.on('close', () => {
      clearTimeout(timer)
      resolve(text)
    })
  })
  return parseChipInfo(out)
})

// Nạp firmware MicroPython (xoá flash rồi ghi) bằng esptool
ipcMain.handle('micropython:flash', async (_e, { portPath, python }) => {
  const fw = findMicroPythonFirmware()
  if (!fw) throw new Error('Chưa có firmware MicroPython. Hãy chạy: npm run setup')
  await closePort()
  const esp = await ensureEsptool(python)
  await runTask(esp.cmd, [...esp.pre, '--chip', 'esp32s3', '--port', portPath, 'erase-flash'])
  await runTask(esp.cmd, [...esp.pre, '--chip', 'esp32s3', '--port', portPath, 'write-flash', '0', fw])
})

// ---------------------------------------------------------------- Tệp dự án
const FILTERS = {
  fabrika: [{ name: 'Dự án Fabrika', extensions: ['fabrika'] }],
  py: [{ name: 'Python', extensions: ['py'] }],
  c: [{ name: 'C/C++ (Arduino)', extensions: ['ino', 'cpp', 'c'] }],
}

ipcMain.handle('file:save', async (_e, { content, kind, suggestedName, filePath }) => {
  let target = filePath
  if (!target) {
    const r = await dialog.showSaveDialog(win, { defaultPath: suggestedName, filters: FILTERS[kind] })
    if (r.canceled || !r.filePath) return null
    target = r.filePath
  }
  fs.writeFileSync(target, content, 'utf8')
  return target
})

ipcMain.handle('file:open', async (_e, { kind }) => {
  const r = await dialog.showOpenDialog(win, {
    properties: ['openFile'],
    filters: [...FILTERS[kind], { name: 'Tất cả', extensions: ['*'] }],
  })
  if (r.canceled || !r.filePaths.length) return null
  return { path: r.filePaths[0], content: fs.readFileSync(r.filePaths[0], 'utf8') }
})

// ---------------------------------------------------------------- Mở tệp .fabrika (bấm đúp ngoài Explorer/Finder)
/** Tệp .fabrika đang chờ giao diện nhận (khi app vừa mở và giao diện chưa tải xong). */
let pendingFile = null
const fabrikaArg = (argv) => argv.slice(1).find((a) => /\.fabrika$/i.test(a) && fs.existsSync(a)) || null

function openFabrikaFile(filePath) {
  if (!filePath) return
  let file
  try {
    file = { path: filePath, content: fs.readFileSync(filePath, 'utf8') }
  } catch {
    return
  }
  if (win && !win.isDestroyed() && !win.webContents.isLoading()) {
    if (win.isMinimized()) win.restore()
    win.focus()
    send('file:opened', file)
  } else {
    pendingFile = file
  }
}
ipcMain.handle('file:pending', () => {
  const f = pendingFile
  pendingFile = null
  return f
})

// Chỉ một cửa sổ FabrikaStudio: bấm đúp tệp khác thì mở trong cửa sổ đang chạy
const isTestRun = process.argv.some((a) => a.startsWith('--screenshot='))
const gotLock = isTestRun || app.requestSingleInstanceLock()
if (!gotLock) app.quit()
app.on('second-instance', (_e, argv) => {
  const f = fabrikaArg(argv)
  if (f) openFabrikaFile(f)
  else if (win && !win.isDestroyed()) {
    if (win.isMinimized()) win.restore()
    win.focus()
  }
})
// macOS gửi sự kiện này (kể cả trước khi app sẵn sàng)
app.on('open-file', (e, filePath) => {
  e.preventDefault()
  openFabrikaFile(filePath)
})
pendingFile = (() => {
  const f = fabrikaArg(process.argv)
  try {
    return f ? { path: f, content: fs.readFileSync(f, 'utf8') } : null
  } catch {
    return null
  }
})()

// ---------------------------------------------------------------- Vòng đời
app.whenReady().then(() => {
  if (!gotLock) return
  createWindow()
  // Chưa có esptool thì tải ngầm ngay từ đầu, để lúc cần nạp mạch là dùng được luôn
  if (!findEsptool() && !process.argv.some((a) => a.startsWith('--screenshot='))) {
    esptoolDownload ??= downloadEsptool()
    esptoolDownload.catch(() => (esptoolDownload = null))
  }
})
app.on('window-all-closed', async () => {
  await closePort()
  if (task) task.kill()
  app.quit()
})
