# Fabrika BLE: đưa REPL của MicroPython ra Bluetooth LE (Nordic UART Service)
# để Fabrika IDE chạy/nạp chương trình không dây. ESP32-S3 chỉ có BLE (không có Bluetooth Classic).
import bluetooth
import io
import machine
import os
from micropython import const

_IRQ_CENTRAL_CONNECT = const(1)
_IRQ_CENTRAL_DISCONNECT = const(2)
_IRQ_GATTS_WRITE = const(3)
_IRQ_MTU_EXCHANGED = const(21)

_FLAG_WRITE_NO_RESPONSE = const(0x0004)
_FLAG_WRITE = const(0x0008)
_FLAG_NOTIFY = const(0x0010)

_UART_UUID = bluetooth.UUID("6E400001-B5A3-F393-E0A9-E50E24DCCA9E")
_UART_TX = (bluetooth.UUID("6E400003-B5A3-F393-E0A9-E50E24DCCA9E"), _FLAG_NOTIFY)
_UART_RX = (bluetooth.UUID("6E400002-B5A3-F393-E0A9-E50E24DCCA9E"), _FLAG_WRITE | _FLAG_WRITE_NO_RESPONSE)

_MP_STREAM_POLL = const(3)
_MP_STREAM_POLL_RD = const(0x0001)


def _name():
    mac = machine.unique_id()
    return "Fabrika-%02X%02X" % (mac[-2], mac[-1])


class _BLEUART:
    def __init__(self, ble, name, rxbuf=512):
        self._ble = ble
        self._name = name
        ble.active(True)
        ble.config(gap_name=name, mtu=247)
        ble.irq(self._irq)
        ((self._tx, self._rx),) = ble.gatts_register_services(((_UART_UUID, (_UART_TX, _UART_RX)),))
        ble.gatts_set_buffer(self._rx, rxbuf, True)
        self._conns = set()
        self._rx_buf = bytearray()
        self._handler = None
        self.mtu = 20
        self._advertise()

    def _irq(self, event, data):
        if event == _IRQ_CENTRAL_CONNECT:
            self._conns.add(data[0])
        elif event == _IRQ_CENTRAL_DISCONNECT:
            self._conns.discard(data[0])
            self.mtu = 20
            self._advertise()
        elif event == _IRQ_GATTS_WRITE:
            if data[1] == self._rx:
                self._rx_buf += self._ble.gatts_read(self._rx)
                if self._handler:
                    self._handler()
        elif event == _IRQ_MTU_EXCHANGED:
            self.mtu = max(20, data[1] - 3)

    def any(self):
        return len(self._rx_buf)

    def read(self, sz=None):
        if not sz:
            sz = len(self._rx_buf)
        result = self._rx_buf[0:sz]
        self._rx_buf = self._rx_buf[sz:]
        return result

    def write(self, data):
        for conn in self._conns:
            try:
                self._ble.gatts_notify(conn, self._tx, data)
            except OSError:
                pass

    def connected(self):
        return bool(self._conns)

    def _advertise(self):
        name = self._name.encode()
        adv = bytes((2, 0x01, 0x06, len(name) + 1, 0x09)) + name
        uuid = bytes(_UART_UUID)
        resp = bytes((len(uuid) + 1, 0x07)) + uuid
        self._ble.gap_advertise(100000, adv_data=adv, resp_data=resp)


class _Stream(io.IOBase):
    """Luồng vào/ra cho os.dupterm: gom dữ liệu gửi đi rồi đẩy theo từng gói."""

    def __init__(self, uart):
        self._uart = uart
        self._tx_buf = bytearray()
        self._timer = machine.Timer(3)
        uart._handler = self._on_rx

    def _on_rx(self):
        if hasattr(os, "dupterm_notify"):
            os.dupterm_notify(None)

    def read(self, sz=None):
        return self._uart.read(sz)

    def readinto(self, buf):
        avail = self._uart.read(len(buf))
        if not avail:
            return None
        for i in range(len(avail)):
            buf[i] = avail[i]
        return len(avail)

    def ioctl(self, op, arg):
        if op == _MP_STREAM_POLL and self._uart.any():
            return _MP_STREAM_POLL_RD
        return 0

    def _flush(self, _t=None):
        n = self._uart.mtu
        data = self._tx_buf[0:n]
        self._tx_buf = self._tx_buf[n:]
        self._uart.write(data)
        if self._tx_buf:
            self._schedule()

    def _schedule(self):
        self._timer.init(mode=machine.Timer.ONE_SHOT, period=8, callback=self._flush)

    def write(self, buf):
        if not self._uart.connected():
            return len(buf)
        empty = not self._tx_buf
        self._tx_buf += buf
        if empty:
            self._schedule()
        return len(buf)


_uart = None


def start():
    """Bật BLE và gắn REPL vào. Gọi từ boot.py."""
    global _uart
    if _uart:
        return _uart._name
    _uart = _BLEUART(bluetooth.BLE(), _name())
    os.dupterm(_Stream(_uart))
    return _uart._name
