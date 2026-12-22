// Giao tiếp MicroPython qua "raw REPL" (giống mpremote): chạy mã, ghi tệp, dừng chương trình.
// Dữ liệu không thuộc một thao tác đang chờ được chuyển thẳng ra màn hình Serial.

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const CTRL_A = '\x01' // vào raw REPL
const CTRL_B = '\x02' // về REPL thường
const CTRL_C = '\x03' // ngắt chương trình (KeyboardInterrupt)
const CTRL_D = '\x04' // kết thúc khối mã / soft reset
const RAW_PROMPT = 'raw REPL; CTRL-B to exit\r\n>'

export class MicroPython {
  /**
   * @param {import('./connection.js').UsbConnection | import('./connection.js').BleConnection} conn
   * @param {(text: string) => void} onOutput văn bản cho màn hình Serial
   */
  constructor(conn, onOutput) {
    this.conn = conn
    this.onOutput = onOutput
    this.decoder = new TextDecoder()
    this.rx = '' // bộ đệm khi đang có thao tác giao thức
    this.mode = 'terminal' // 'terminal' | 'protocol' | 'stream'
    this.waiter = null
    this.busy = false
    conn.onData((bytes) => this.feed(this.decoder.decode(bytes, { stream: true })))
  }

  feed(text) {
    if (this.mode === 'terminal') return this.onOutput(text)
    this.rx += text
    if (this.mode === 'stream') this.pumpStream()
    this.checkWaiter()
  }

  // Khi chạy chương trình: đẩy dần kết quả ra màn hình cho tới ký tự \x04 đầu tiên (hết stdout).
  pumpStream() {
    const end = this.rx.indexOf(CTRL_D)
    if (end < 0) {
      this.onOutput(this.rx)
      this.rx = ''
    } else {
      this.onOutput(this.rx.slice(0, end))
      this.rx = this.rx.slice(end) // giữ \x04 cho readUntil
      this.mode = 'protocol'
    }
  }

  checkWaiter() {
    const w = this.waiter
    if (!w) return
    const i = this.rx.indexOf(w.marker)
    if (i < 0) return
    const before = this.rx.slice(0, i)
    this.rx = this.rx.slice(i + w.marker.length)
    this.waiter = null
    clearTimeout(w.timer)
    w.resolve(before)
  }

  readUntil(marker, timeoutMs = 5000) {
    return new Promise((resolve, reject) => {
      const timer =
        timeoutMs > 0
          ? setTimeout(() => {
              this.waiter = null
              reject(new Error('Mạch không phản hồi (không thấy MicroPython). Hãy bấm "Cài firmware".'))
            }, timeoutMs)
          : null
      this.waiter = { marker, resolve, timer }
      this.checkWaiter()
    })
  }

  async enterRaw() {
    this.mode = 'protocol'
    this.rx = ''
    await this.conn.write(`\r${CTRL_C}${CTRL_C}`)
    await sleep(200)
    this.rx = ''
    await this.conn.write(`\r${CTRL_A}`)
    await this.readUntil(RAW_PROMPT, this.conn.kind === 'ble' ? 6000 : 2500)
  }

  async exitRaw() {
    await this.conn.write(CTRL_B)
    await sleep(50)
    this.mode = 'terminal'
    if (this.rx) this.onOutput(this.rx.replace(/\r\nMicroPython[\s\S]*?\r\n>>> $/, ''))
    this.rx = ''
  }

  async sendCode(code) {
    const chunk = 256
    for (let i = 0; i < code.length; i += chunk) {
      await this.conn.write(code.slice(i, i + chunk))
      if (this.conn.kind === 'usb') await sleep(5)
    }
    await this.conn.write(CTRL_D)
    const ok = await this.readUntil('OK', this.conn.kind === 'ble' ? 20000 : 5000).catch(() => null)
    if (ok === null) throw new Error('Mạch không nhận mã (raw REPL).')
  }

  /** Chạy một đoạn mã, trả về stdout; lỗi Python → ném lỗi. Phải ở raw REPL. */
  async exec(code, timeoutMs = 10000) {
    await this.sendCode(code)
    const out = await this.readUntil(CTRL_D, timeoutMs)
    const err = await this.readUntil(CTRL_D, timeoutMs)
    await this.readUntil('>', timeoutMs)
    if (err.trim()) throw new PythonError(err.trim())
    return out
  }

  async withRaw(fn) {
    if (this.busy) throw new Error('Mạch đang bận, hãy bấm Dừng trước.')
    this.busy = true
    try {
      await this.enterRaw()
      return await fn()
    } finally {
      await this.exitRaw().catch(() => {})
      this.busy = false
    }
  }

  /** Kiểm tra mạch có MicroPython: trả về chuỗi phiên bản. */
  /** Danh sách tệp trong thư mục gốc của mạch. */
  listFiles() {
    return this.withRaw(async () => {
      const out = await this.exec('import os, json\nprint(json.dumps(os.listdir()))')
      return JSON.parse(out.trim().split('\n').pop())
    })
  }

  /**
   * Hỏi thăm mạch: trả về "<tên mạch> | MicroPython <phiên bản>" và lưu thông số vào this.info
   * (flash, bộ nhớ heap – lớn nghĩa là có PSRAM – và mã định danh = MAC).
   */
  probe() {
    return this.withRaw(async () => {
      const out = await this.exec(
        [
          'import os, gc, json',
          'u = os.uname()',
          'try:\n import esp\n fl = esp.flash_size()\nexcept Exception:\n fl = 0',
          'try:\n import machine, binascii\n uid = binascii.hexlify(machine.unique_id()).decode()\nexcept Exception:\n uid = ""',
          'gc.collect()',
          'print(json.dumps({"m": u.machine, "r": u.release, "fl": fl, "heap": gc.mem_free() + gc.mem_alloc(), "uid": uid}))',
        ].join('\n'),
      )
      const line = out.trim().split('\n').pop()
      try {
        const j = JSON.parse(line)
        this.info = { machine: j.m, release: j.r, flash: j.fl, heap: j.heap, uid: j.uid }
        return `${j.m} | MicroPython ${j.r}`
      } catch {
        this.info = null
        return out.trim()
      }
    })
  }

  /**
   * Chạy chương trình trên RAM của mạch, kết quả hiện dần ra màn hình.
   * Kết thúc khi chương trình chạy xong hoặc bị Dừng (Ctrl-C).
   */
  run(code) {
    return this.withRaw(async () => {
      await this.sendCode(code)
      this.mode = 'stream'
      this.pumpStream()
      await this.readUntil(CTRL_D, 0) // hết stdout (chờ không giới hạn)
      const err = await this.readUntil(CTRL_D, 5000)
      await this.readUntil('>', 2000).catch(() => {})
      if (err.trim()) this.onOutput(`\n${err.trim()}\n`)
    })
  }

  /** Dừng chương trình đang chạy (KeyboardInterrupt). */
  stop() {
    return this.conn.write(CTRL_C + CTRL_C)
  }

  /** Ghi tệp lên bộ nhớ flash của mạch. */
  writeFile(path, content) {
    return this.withRaw(() => this.writeFileRaw(path, content))
  }

  async writeFileRaw(path, content) {
    const bytes = new TextEncoder().encode(content)
    let b64 = ''
    for (let i = 0; i < bytes.length; i += 0x8000) b64 += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
    b64 = btoa(b64)
    const lines = [`import binascii\nf = open(${JSON.stringify(path)}, 'wb')`]
    for (let i = 0; i < b64.length; i += 384) lines.push(`f.write(binascii.a2b_base64('${b64.slice(i, i + 384)}'))`)
    lines.push('f.close()\nprint(len(open(' + JSON.stringify(path) + ", 'rb').read()))")
    const out = await this.exec(lines.join('\n'), 30000)
    if (parseInt(out, 10) !== bytes.length) throw new Error(`Ghi ${path} không đủ dữ liệu`)
  }

  /** Ghi nhiều tệp trong một phiên raw REPL. */
  writeFiles(files) {
    return this.withRaw(async () => {
      for (const [path, content] of Object.entries(files)) await this.writeFileRaw(path, content)
    })
  }

  /** Khởi động lại phần mềm (chạy lại boot.py, main.py). */
  async softReset() {
    await this.conn.write(`\r${CTRL_C}${CTRL_C}`)
    await sleep(100)
    await this.conn.write(CTRL_D)
  }
}

export class PythonError extends Error {}
