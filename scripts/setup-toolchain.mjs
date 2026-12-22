// Cài bộ công cụ cho Fabrika IDE:
//  1. arduino-cli + core esp32:esp32  (biên dịch & nạp chương trình C/C++)
//  2. Firmware MicroPython cho ESP32-S3 (chạy Python & Khối lệnh qua USB/Bluetooth)
// Chạy: npm run setup
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const TOOLS = path.join(ROOT, 'tools')
const FW_DIR = path.join(ROOT, 'firmware', 'bin')
const ESP32_INDEX = 'https://espressif.github.io/arduino-esp32/package_esp32_index.json'
const isWin = process.platform === 'win32'
const CLI = path.join(TOOLS, isWin ? 'arduino-cli.exe' : 'arduino-cli')

fs.mkdirSync(TOOLS, { recursive: true })
fs.mkdirSync(FW_DIR, { recursive: true })

async function download(url, dest) {
  console.log(`↓ ${url}`)
  const res = await fetch(url)
  if (!res.ok) throw new Error(`HTTP ${res.status} khi tải ${url}`)
  fs.writeFileSync(dest, Buffer.from(await res.arrayBuffer()))
}

function cli(...args) {
  console.log(`$ arduino-cli ${args.join(' ')}`)
  execFileSync(CLI, [...args, '--additional-urls', ESP32_INDEX], { stdio: 'inherit' })
}

async function setupArduinoCli() {
  if (!fs.existsSync(CLI)) {
    const asset = isWin
      ? 'arduino-cli_latest_Windows_64bit.zip'
      : process.platform === 'darwin'
        ? 'arduino-cli_latest_macOS_64bit.tar.gz'
        : 'arduino-cli_latest_Linux_64bit.tar.gz'
    const archive = path.join(TOOLS, asset)
    await download(`https://downloads.arduino.cc/arduino-cli/${asset}`, archive)
    // Trên Windows dùng tar.exe của hệ thống (đọc được .zip; GNU tar của Git Bash hiểu "C:" là máy từ xa)
    const tar = isWin ? path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe') : 'tar'
    execFileSync(tar, ['-xf', archive, '-C', TOOLS], { stdio: 'inherit' })
    fs.rmSync(archive)
  }
  cli('core', 'update-index')
  cli('core', 'install', 'esp32:esp32')
}

async function setupMicroPython() {
  const existing = fs.readdirSync(FW_DIR).find((f) => f.endsWith('.bin'))
  if (existing) {
    console.log(`✓ Đã có firmware MicroPython: ${existing}`)
    return
  }
  const page = await (await fetch('https://micropython.org/download/ESP32_GENERIC_S3/')).text()
  const links = [...page.matchAll(/\/resources\/firmware\/(ESP32_GENERIC_S3-SPIRAM_OCT-[\w.-]+?\.bin)/g)]
    .map((m) => m[1])
    .filter((n) => !n.includes('preview'))
  if (!links.length) throw new Error('Không tìm thấy firmware MicroPython SPIRAM_OCT trên micropython.org')
  await download(`https://micropython.org/resources/firmware/${links[0]}`, path.join(FW_DIR, links[0]))
}

const only = process.argv[2]
try {
  if (!only || only === 'micropython') await setupMicroPython()
  if (!only || only === 'arduino') await setupArduinoCli()
  console.log('\n✓ Cài đặt bộ công cụ hoàn tất.')
} catch (err) {
  console.error('\n✗ Lỗi:', err.message)
  process.exit(1)
}
