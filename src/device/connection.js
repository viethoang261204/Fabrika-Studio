// Kết nối tới mạch: USB serial (qua tiến trình chính) hoặc Bluetooth LE (Web Bluetooth, Nordic UART Service).
// Cả hai cùng giao diện: write(bytes|string), close(), onData(cb), onClose(cb).

const encoder = new TextEncoder()
const toBytes = (data) => (typeof data === 'string' ? encoder.encode(data) : data)

// Nordic UART Service – firmware Fabrika (MicroPython) quảng bá dịch vụ này qua BLE
export const NUS_SERVICE = '6e400001-b5a3-f393-e0a9-e50e24dcca9e'
const NUS_RX = '6e400002-b5a3-f393-e0a9-e50e24dcca9e' // máy tính → mạch
const NUS_TX = '6e400003-b5a3-f393-e0a9-e50e24dcca9e' // mạch → máy tính
const BLE_CHUNK = 20 // vừa MTU mặc định (23 byte − 3)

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

  /** Phải gọi trong sự kiện click (Web Bluetooth yêu cầu thao tác của người dùng). */
  async open() {
    this.device = await navigator.bluetooth.requestDevice({
      filters: [{ namePrefix: 'Fabrika' }, { services: [NUS_SERVICE] }],
      optionalServices: [NUS_SERVICE],
    })
    this.label = this.device.name || 'Bluetooth'
    this.onDisconnect = () => this.emitClose()
    this.device.addEventListener('gattserverdisconnected', this.onDisconnect)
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

  /** Ghi tuần tự theo từng gói 20 byte. */
  write(data) {
    const bytes = toBytes(data)
    this.queue = this.queue.then(async () => {
      for (let i = 0; i < bytes.length; i += BLE_CHUNK) {
        await this.rx.writeValueWithResponse(bytes.slice(i, i + BLE_CHUNK))
      }
    })
    return this.queue
  }

  async close() {
    if (this.device?.gatt.connected) this.device.gatt.disconnect()
    else this.emitClose()
  }
}
