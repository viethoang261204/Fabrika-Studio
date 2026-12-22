// Kết nối tới mạch: USB serial (qua tiến trình chính) hoặc Bluetooth LE (Web Bluetooth, Nordic UART Service).
// Cả hai cùng giao diện: write(bytes|string), close(), onData(cb), onClose(cb).

const encoder = new TextEncoder()
const toBytes = (data) => (typeof data === 'string' ? encoder.encode(data) : data)

// Nordic UART Service – firmware Fabrika (MicroPython) quảng bá dịch vụ này qua BLE
export const NUS_SERVICE = '6e400001-b5a3-f393-e0a9-e50e24dcca9e'
const NUS_RX = '6e400002-b5a3-f393-e0a9-e50e24dcca9e' // máy tính → mạch
const NUS_TX = '6e400003-b5a3-f393-e0a9-e50e24dcca9e' // mạch → máy tính
const BLE_CHUNK = 20 // vừa MTU mặc định (23 byte − 3)
const BLE_CHUNK_BIG = 180 // khi đã thương lượng MTU lớn (firmware Fabrika xin MTU 247)

class BaseConnection {
  constructor() {
    this.dataListeners = new Set()
    this.closeListeners = new Set()
  }
  onData(cb) {
    this.dataListeners.add(cb)
    return () => this.dataListeners.delete(cb)
  }
  onClose(cb) {
    this.closeListeners.add(cb)
    return () => this.closeListeners.delete(cb)
  }
  emitData(bytes) {
    for (const cb of this.dataListeners) cb(bytes)
  }
  emitClose() {
    for (const cb of this.closeListeners) cb()
    this.dataListeners.clear()
    this.closeListeners.clear()
  }
}

export class UsbConnection extends BaseConnection {
  kind = 'usb'

  constructor(path) {
    super()
    this.path = path
    this.label = path
  }

  async open() {
    const api = window.fabrika.serial
    await api.open(this.path, 115200)
    this.unsubs = [
      api.onData((bytes) => this.emitData(bytes)),
      api.onClosed(() => this.handleClosed()),
    ]
  }

  handleClosed() {
    this.unsubs?.forEach((u) => u())
    this.unsubs = null
    this.emitClose()
  }

  write(data) {
    return window.fabrika.serial.write(toBytes(data))
  }

  async close() {
    await window.fabrika.serial.close()
    this.handleClosed()
  }
}

export class BleConnection extends BaseConnection {
  kind = 'ble'
  queue = Promise.resolve()
  chunk = BLE_CHUNK_BIG
  closing = false

  /** Phải gọi trong sự kiện click (Web Bluetooth yêu cầu thao tác của người dùng). */
  async open() {
    this.device = await navigator.bluetooth.requestDevice({
      filters: [{ namePrefix: 'Fabrika' }, { services: [NUS_SERVICE] }],
      optionalServices: [NUS_SERVICE],
    })
    this.label = this.device.name || 'Bluetooth'
    this.device.addEventListener('gattserverdisconnected', () => this.handleDisconnect())
    await this.attach()
  }

  async attach() {
    const server = await this.device.gatt.connect()
    const service = await server.getPrimaryService(NUS_SERVICE)
    this.rx = await service.getCharacteristic(NUS_RX)
    this.tx = await service.getCharacteristic(NUS_TX)
    this.tx.addEventListener('characteristicvaluechanged', (e) => {
      const v = e.target.value
      this.emitData(new Uint8Array(v.buffer, v.byteOffset, v.byteLength).slice())
    })
    await this.tx.startNotifications()
  }

  /**
   * Mạch khởi động lại (soft reset tắt Bluetooth) hoặc sóng chập chờn → tự nối lại trong ~15 giây
   * thay vì báo mất kết nối ngay. Người dùng bấm Ngắt thì đóng luôn.
   */
  async handleDisconnect() {
    if (this.closing || this.reconnecting) {
      if (this.closing) this.emitClose()
      return
    }
    this.reconnecting = true
    // Lệnh ghi trong lúc nối lại sẽ chờ promise này (không dùng characteristic cũ đã hết hiệu lực)
    this.ready = new Promise((resolve, reject) => {
      this.readyResolve = resolve
      this.readyReject = reject
    })
    this.ready.catch(() => {})
    this.emitStatus?.('reconnecting')
    const until = Date.now() + 15000
    while (!this.closing && Date.now() < until) {
      await new Promise((r) => setTimeout(r, 1000))
      try {
        await this.attach()
        this.reconnecting = false
        this.readyResolve()
        this.emitStatus?.('reconnected')
        return
      } catch {
        /* mạch chưa phát Bluetooth lại – thử tiếp */
      }
    }
    this.reconnecting = false
    this.readyReject(new Error('Mất kết nối Bluetooth với mạch. Hãy bấm ᛒ để kết nối lại.'))
    this.emitClose()
  }

  /** Chờ tới khi Bluetooth dùng được (đang nối lại thì đợi nối xong). */
  async waitReady() {
    if (this.reconnecting) await this.ready
    if (!this.device?.gatt.connected || this.closing) throw new Error('Mất kết nối Bluetooth với mạch. Hãy bấm ᛒ để kết nối lại.')
  }

  /** Báo trạng thái nối lại cho giao diện: 'reconnecting' | 'reconnected'. */
  onStatus(cb) {
    this.emitStatus = cb
  }

  /**
   * Ghi tuần tự. Gói lớn (MTU mạch đặt 247) cho nhanh; nếu bộ BLE của máy không nhận gói lớn
   * thì tự chuyển về gói 20 byte.
   */
  write(data) {
    const bytes = toBytes(data)
    this.queue = this.queue
      .catch(() => {}) // một lần ghi lỗi không được làm hỏng cả hàng đợi
      .then(async () => {
        for (let i = 0; i < bytes.length; ) {
          await this.waitReady()
          const part = bytes.slice(i, i + this.chunk)
          try {
            await this.rx.writeValueWithResponse(part)
          } catch (err) {
            // Rớt kết nối giữa chừng: mạch thường đã khởi động lại nên gửi tiếp phần còn lại là vô ích.
            // Báo lỗi dễ hiểu; lệnh sau sẽ tự chờ Bluetooth nối lại (waitReady).
            if (!this.device?.gatt.connected || this.reconnecting || /no longer valid|disconnected/i.test(err?.message)) {
              throw new Error('Bluetooth bị rớt giữa chừng (mạch khởi động lại hoặc mất sóng). Đợi nối lại rồi thử lại nhé.')
            }
            // Bộ BLE của máy không nhận gói lớn → dùng gói 20 byte
            if (this.chunk > BLE_CHUNK) {
              this.chunk = BLE_CHUNK
              continue
            }
            throw err
          }
          i += part.length
        }
      })
    return this.queue
  }

  async close() {
    this.closing = true
    if (this.device?.gatt.connected) this.device.gatt.disconnect()
    else this.emitClose()
  }
}
