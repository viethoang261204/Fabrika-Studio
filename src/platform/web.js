// Khi chạy trong trình duyệt (điện thoại, iPad) không có tiến trình Electron.
// Tệp này dựng một window.fabrika cùng giao diện với electron/preload.cjs bằng API của trình duyệt:
// Web Serial (cáp USB), Web Bluetooth (chọn mạch bằng hộp thoại của trình duyệt), tải/mở tệp dự án.
// Biên dịch C và cài firmware cần công cụ trên máy tính nên báo rõ cho học sinh.

if (!window.fabrika) {
  const WEB_PORT = 'web-usb'
  const listeners = () => new Set()
  const serialData = listeners()
  const serialClosed = listeners()
  const sub = (set) => (cb) => {
    set.add(cb)
    return () => set.delete(cb)
  }
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
  const desktopOnly = (what) => () =>
    Promise.reject(new Error(`${what} cần FabrikaStudio trên máy tính. Trên điện thoại/máy tính bảng hãy dùng khối lệnh hoặc Python qua Bluetooth.`))

  let port = null
  let reader = null

  async function readLoop(p) {
    while (p.readable) {
      reader = p.readable.getReader()
      try {
        for (;;) {
          const { value, done } = await reader.read()
          if (done) break
          if (value) serialData.forEach((cb) => cb(value))
        }
      } catch {
        break // rút cáp giữa chừng
      } finally {
        reader.releaseLock()
        reader = null
      }
      if (port !== p) break
    }
    if (port === p) {
      port = null
      await p.close().catch(() => {})
      serialClosed.forEach((cb) => cb())
    }
  }

  window.fabrika = {
    isWeb: true,
    serial: {
      list: async () => ('serial' in navigator ? [{ path: WEB_PORT, label: 'Cáp USB', isEsp: true, chip: 'Cáp USB' }] : []),
      async open(_path, baudRate) {
        const p = await navigator.serial.requestPort()
        await p.open({ baudRate })
        port = p
        readLoop(p)
      },
      async write(data) {
        if (!port?.writable) throw new Error('Cổng USB chưa mở.')
        const writer = port.writable.getWriter()
        try {
          await writer.write(data)
        } finally {
          writer.releaseLock()
        }
      },
      async close() {
        const p = port
        port = null
        await reader?.cancel().catch(() => {})
        await sleep(50)
        await p?.close().catch(() => {})
        serialClosed.forEach((cb) => cb())
      },
      async reset() {
        if (!port) return
        await port.setSignals({ dataTerminalReady: false, requestToSend: true })
        await sleep(120)
        await port.setSignals({ requestToSend: false })
      },
      onData: sub(serialData),
      onClosed: sub(serialClosed),
      onError: () => () => {},
    },
    // Trình duyệt tự hiện hộp chọn thiết bị Bluetooth của nó
    ble: { onDevices: () => () => {}, choose: () => {} },
    tools: {
      status: async () => ({ web: true }),
      buildC: desktopOnly('Biên dịch và nạp chương trình C'),
      flashMicroPython: desktopOnly('Cài firmware'),
      identifyBoard: async () => null,
      cancel: async () => {},
      onLog: () => () => {},
    },
    file: {
      async save({ content, suggestedName }) {
        const name = suggestedName || 'du-an.fabrika'
        const blob = new Blob([content], { type: 'application/json' })
        const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: name })
        document.body.append(a)
        a.click()
        a.remove()
        setTimeout(() => URL.revokeObjectURL(a.href), 10_000)
        return name
      },
      open() {
        return new Promise((resolve) => {
          const input = Object.assign(document.createElement('input'), { type: 'file', accept: '.fabrika,application/json' })
          input.addEventListener('change', async () => {
            const f = input.files?.[0]
            resolve(f ? { path: f.name, content: await f.text() } : null)
          })
          input.addEventListener('cancel', () => resolve(null))
          input.click()
        })
      },
      pending: async () => null,
      onOpened: () => () => {},
    },
  }
}
