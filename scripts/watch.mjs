// Chế độ phát triển tự động: sửa code là app tự build lại và mở lại bản mới nhất.
//  - src/**      → vite build --watch build lại → khởi động lại app
//  - electron/** → khởi động lại app
// Chạy: npm run watch   (Ctrl+C để thoát)
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const require = createRequire(import.meta.url)
const electronExe = require('electron') // đường dẫn tới electron.exe
const viteBin = path.join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js')

const log = (msg) => console.log(`\x1b[36m[watch]\x1b[0m ${msg}`)

let app = null
let restarting = false

function startApp() {
  app = spawn(electronExe, ['.'], { cwd: ROOT, stdio: 'inherit' })
  const me = app
  app.on('exit', () => {
    if (app === me) app = null
    if (!restarting) log('App đã đóng. Sửa code là app tự mở lại (Ctrl+C để thoát hẳn).')
  })
  log('▶ Đã mở FabrikaStudio bản mới nhất')
}

async function restartApp(reason) {
  if (restarting) return
  restarting = true
  log(`↻ ${reason} – khởi động lại app…`)
  if (app) {
    const old = app
    await new Promise((resolve) => {
      old.once('exit', resolve)
      old.kill()
      setTimeout(resolve, 3000) // phòng khi không thoát
    })
  }
  restarting = false
  startApp()
}

// 1. vite build --watch: mỗi lần build xong ("built in …") thì mở lại app
const vite = spawn(process.execPath, [viteBin, 'build', '--watch'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'inherit'] })
let firstBuild = true
vite.stdout.on('data', (buf) => {
  const text = buf.toString()
  process.stdout.write(text)
  if (!/built in/.test(text)) return
  if (firstBuild) {
    firstBuild = false
    startApp()
  } else {
    restartApp('Code giao diện đã đổi')
  }
})

// 2. Thay đổi ở tiến trình chính (electron/*.cjs) thì vite không build, nhưng vẫn phải mở lại app
let timer = null
fs.watch(path.join(ROOT, 'electron'), { recursive: true }, (_event, file) => {
  if (!file || firstBuild) return
  clearTimeout(timer)
  timer = setTimeout(() => restartApp(`electron/${file} đã đổi`), 300)
})

function shutdown() {
  restarting = true
  app?.kill()
  vite.kill()
  process.exit(0)
}
process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)
