// Cấu hình mạch Fabrika: ánh xạ cổng (M1.., S1..) sang chân GPIO của ESP32-S3.
// Người dùng sửa được trong hộp thoại "Cấu hình mạch"; lưu ở localStorage.
//
// Mạch đã nhận diện: ESP32-S3 (QFN56) rev 0.2, flash 16MB, PSRAM 8MB (octal) → N16R8, nạp qua USB-Serial/JTAG.
// Các chân KHÔNG dùng làm cổng: 0/3/45/46 (strapping), 19/20 (USB), 26–32 (flash), 33–37 (PSRAM octal), 43/44 (UART0).

const STORAGE_KEY = 'fabrika.board'

export const DEFAULT_BOARD = {
  name: 'ESP32-S3 N16R8',
  // Kiểu mạch công suất motor:
  //  'in1in2' – mỗi motor 2 chân PWM (L298N, TB6612 dạng IN/IN, DRV8833, MX1508…)
  //  'dirpwm' – mỗi motor 1 chân chiều (DIR) + 1 chân tốc độ (PWM)
  motorDriver: 'in1in2',
  motors: {
    M1: [4, 5],
    M2: [6, 7],
    M3: [15, 16],
    M4: [17, 18],
  },
  // Cổng cảm biến/IO. S1–S5 nằm trên ADC1 (đọc analog được cả khi bật Wi-Fi).
  sensors: {
    S1: 1,
    S2: 2,
    S3: 8,
    S4: 9,
    S5: 10,
    S6: 14,
  },
  // Servo quay liên tục (360°): quay theo góc là ƯỚC LƯỢNG theo thời gian.
  // degPerSec = số độ servo quay được trong 1 giây ở tốc độ `speed` % (đo thử rồi chỉnh cho khớp).
  // center/span: xung (µs) lúc đứng yên và độ lệch ứng với tốc độ 100%. Servo 360° rẻ (MG90S, SG90)
  // chỉ đổi tốc độ trong khoảng hẹp quanh 1500µs – lệch quá ~200µs là đã chạy hết tốc độ.
  servo360: { degPerSec: 300, center: 1500, span: 200 },
  rgbPin: 48, // LED RGB (WS2812) có sẵn trên mạch ESP32-S3 DevKit
  fqbn: 'esp32:esp32:esp32s3:CDCOnBoot=cdc,PSRAM=opi,FlashSize=16M',
  python: 'python',
}

export function loadBoard() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null')
    if (saved) {
      return {
        ...DEFAULT_BOARD,
        ...saved,
        motors: { ...DEFAULT_BOARD.motors, ...saved.motors },
        sensors: { ...DEFAULT_BOARD.sensors, ...saved.sensors },
        servo360: { ...DEFAULT_BOARD.servo360, ...saved.servo360 },
      }
    }
  } catch {
    /* cấu hình hỏng → dùng mặc định */
  }
  return structuredClone(DEFAULT_BOARD)
}

export function saveBoard(board) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(board))
}

/** Đổi giá trị cổng ('S1' hoặc '12') sang số GPIO. */
export function resolvePin(board, port) {
  const key = String(port)
  if (key in board.sensors) return board.sensors[key]
  const n = parseInt(key, 10)
  return Number.isFinite(n) ? n : 0
}
