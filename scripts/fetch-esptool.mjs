// Tải bản esptool chạy độc lập (không cần Python) để đóng kèm vào bộ cài.
// Dùng: node scripts/fetch-esptool.mjs [platform-arch ...]   vd. win32-x64 darwin-arm64 darwin-x64
// Không truyền gì thì tải cho máy đang chạy. Kết quả: tools/esptool/<platform>-<arch>/esptool(.exe)
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const VERSION = 'v5.7.0' // giữ trùng với ESPTOOL_VERSION trong electron/main.cjs
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const ASSETS = {
  'win32-x64': 'windows-amd64.zip',
  'darwin-arm64': 'macos-arm64.tar.gz',
  'darwin-x64': 'macos-amd64.tar.gz',
  'linux-x64': 'linux-amd64.tar.gz',
  'linux-arm64': 'linux-aarch64.tar.gz',
}

const targets = process.argv.slice(2).length ? process.argv.slice(2) : [`${process.platform}-${process.arch}`]
for (const target of targets) {
  const asset = ASSETS[target]
  if (!asset) throw new Error(`Không có esptool cho ${target}`)
  const exeName = target.startsWith('win32') ? 'esptool.exe' : 'esptool'
  const outDir = path.join(ROOT, 'tools', 'esptool', target)
  const out = path.join(outDir, exeName)
  if (fs.existsSync(out)) {
    console.log(`✓ Đã có ${path.relative(ROOT, out)}`)
    continue
  }
  const url = `https://github.com/espressif/esptool/releases/download/${VERSION}/esptool-${VERSION}-${asset}`
  console.log(`↓ ${url}`)
  const res = await fetch(url)
  if (!res.ok) throw new Error(`HTTP ${res.status} khi tải ${url}`)
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'esptool-'))
  const archive = path.join(tmp, asset)
  fs.writeFileSync(archive, Buffer.from(await res.arrayBuffer()))
  // Trên Windows dùng tar.exe của hệ thống (đọc được .zip)
  const tar = process.platform === 'win32' ? path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe') : 'tar'
  execFileSync(tar, ['-xf', archive, '-C', tmp], { stdio: 'inherit' })
  const folder = `esptool-${asset.replace(/\.(zip|tar\.gz)$/, '')}`
  fs.mkdirSync(outDir, { recursive: true })
  fs.copyFileSync(path.join(tmp, folder, exeName), out)
  fs.chmodSync(out, 0o755)
  fs.rmSync(tmp, { recursive: true, force: true })
  console.log(`✓ ${path.relative(ROOT, out)}`)
}
