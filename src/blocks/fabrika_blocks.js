// Khối lệnh riêng của Fabrika cho ESP32: motor, cảm biến, chân I/O, Serial.
import * as ScratchBlocks from 'scratch-blocks'

const Blockly = ScratchBlocks

export const CUSTOM_PORT = '__custom__'

// Màu các nhóm khối riêng (primary, secondary, tertiary) – cùng tông với bảng màu Scratch.
export const FABRIKA_STYLES = {
  fabrika_motor: ['#FF6B3D', '#F0552A', '#D9441C'],
  fabrika_sensor: ['#5CB1D6', '#47A8D1', '#2E8EB8'],
  fabrika_io: ['#0FBD8C', '#0DA57A', '#0B8E69'],
  fabrika_serial: ['#9966FF', '#855CD6', '#774DCB'],
}

let getBoard = () => ({ motors: {}, sensors: {} })
let askNumber = async () => null

/**
 * Đăng ký trường, extension và khối. Gọi TRƯỚC ScratchBlocks.inject() (toolbox dựng khối ngay khi inject).
 * @param {{ board: () => object, prompt: (msg: string, def: string) => Promise<string|null> }} deps
 */
export function registerFabrikaBlocks(deps) {
  getBoard = deps.board
  askNumber = deps.prompt
  registerPortField()
  registerExtensions()
  defineBlocks()
}

let registered = false

function registerExtensions() {
  if (registered) return
  registered = true
  for (const style of Object.keys(FABRIKA_STYLES)) {
    Blockly.Extensions.register(`colours_${style}`, function () {
      this.setStyle(style)
    })
  }
}

// ------------------------------------------------------------------ Trường chọn cổng
// Dropdown liệt kê các cổng S1..S6 của mạch, cộng mục "Nhập số chân…" để gõ GPIO bất kỳ.
// Giá trị lưu: 'S1'..'S6' hoặc số GPIO dạng chuỗi ('12').
let FieldPortClass = null

// Trường chọn cổng kế thừa dropdown kiểu Scratch, nhưng dropdown đó chỉ được đăng ký bên trong
// ScratchBlocks.inject(). Vì vậy đăng ký một lớp trung gian, lớp thật được tạo ở lần dùng đầu tiên.
function portFieldClass() {
  if (FieldPortClass) return FieldPortClass
  const Dropdown = Blockly.registry.getClass(Blockly.registry.Type.FIELD, 'field_dropdown')

  class FieldPort extends Dropdown {
    constructor(value, config) {
      super(function () {
        return this.buildOptions()
      }, undefined, config)
      if (value !== undefined) this.setValue(String(value))
    }

    static fromJson(options) {
      return new this(options.value ?? 'S1', options)
    }

    buildOptions() {
      const sensors = getBoard().sensors
      const options = Object.entries(sensors).map(([name, pin]) => [`${name} (${pin})`, name])
      const current = this.getValue?.()
      if (current && /^\d+$/.test(current)) options.push([`GPIO ${current}`, current])
      options.push(['✎ Nhập số chân…', CUSTOM_PORT])
      return options
    }

    // Luôn dựng lại danh sách (cổng tự nhập hoặc cấu hình mạch có thể vừa đổi)
    getOptions() {
      return super.getOptions(false)
    }

    doClassValidation_(value) {
      if (value === CUSTOM_PORT) return value
      const v = String(value ?? '')
      if (/^\d+$/.test(v) && Number(v) <= 48) return v
      if (v in getBoard().sensors) return v
      return null
    }
  }

  FieldPortClass = FieldPort
  return FieldPort
}

function registerPortField() {
  if (Blockly.registry.hasItem(Blockly.registry.Type.FIELD, 'field_fabrika_port')) return
  Blockly.fieldRegistry.register('field_fabrika_port', {
    fromJson: (options) => portFieldClass().fromJson(options),
  })
}

/** Validator: chọn "Nhập số chân…" thì mở hộp thoại nhập số. */
function portValidator(newValue) {
  if (newValue !== CUSTOM_PORT) return newValue
  const field = this
  const current = field.getValue()
  askNumber('Nhập số chân GPIO của ESP32 (0 – 48):', /^\d+$/.test(current) ? current : '').then((text) => {
    if (text == null) return
    const n = parseInt(String(text).trim(), 10)
    if (Number.isInteger(n) && n >= 0 && n <= 48) field.setValue(String(n))
  })
  return null // giữ giá trị cũ cho tới khi người dùng nhập xong
}

const port = (name, value = 'S1') => ({ type: 'field_fabrika_port', name, value })
const motorPort = (name = 'PORT') => ({
  type: 'field_dropdown',
  name,
  options: () => Object.keys(getBoard().motors).map((m) => [m, m]),
})
const value = (name) => ({ type: 'input_value', name })

function block(type, json, after) {
  Blockly.Blocks[type] = {
    init() {
      this.jsonInit(json)
      for (const field of this.inputList.flatMap((i) => i.fieldRow)) {
        if (FieldPortClass && field instanceof FieldPortClass) field.setValidator(portValidator)
      }
      after?.call(this)
    },
  }
}

// ------------------------------------------------------------------ Định nghĩa khối
function defineBlocks() {
  // Sự kiện
  block('fabrika_start', {
    message0: 'khi mạch khởi động',
    extensions: ['colours_event', 'shape_hat'],
  })

  // Motor
  const DIR = {
    type: 'field_dropdown',
    name: 'DIR',
    options: [
      ['tiến ↻', 'FWD'],
      ['lùi ↺', 'REV'],
    ],
  }
  block('fabrika_motor_run', {
    message0: 'motor %1 quay %2 tốc độ %3 %%',
    args0: [motorPort(), DIR, value('SPEED')],
    extensions: ['colours_fabrika_motor', 'shape_statement'],
  })
  block('fabrika_motor_run_for', {
    message0: 'motor %1 quay %2 tốc độ %3 %% trong %4 giây',
    args0: [motorPort(), DIR, value('SPEED'), value('SECS')],
    extensions: ['colours_fabrika_motor', 'shape_statement'],
  })
  block('fabrika_motor_stop', {
    message0: 'dừng motor %1',
    args0: [motorPort()],
    extensions: ['colours_fabrika_motor', 'shape_statement'],
  })
  block('fabrika_motor_stop_all', {
    message0: 'dừng tất cả motor',
    extensions: ['colours_fabrika_motor', 'shape_statement'],
  })

  // Cảm biến (cổng chọn được hoặc gõ số chân)
  block('fabrika_analog_read', {
    message0: 'analog cổng %1',
    args0: [port('PORT', 'S1')],
    extensions: ['colours_fabrika_sensor', 'output_number'],
  })
  block('fabrika_digital_read', {
    message0: 'digital cổng %1',
    args0: [port('PORT', 'S1')],
    extensions: ['colours_fabrika_sensor', 'output_number'],
  })
  block('fabrika_button', {
    message0: 'nút nhấn cổng %1 được nhấn?',
    args0: [port('PORT', 'S1')],
    extensions: ['colours_fabrika_sensor', 'output_boolean'],
  })
  block('fabrika_ultrasonic', {
    message0: 'siêu âm (cm) trig %1 echo %2',
    args0: [port('TRIG', 'S3'), port('ECHO', 'S4')],
    extensions: ['colours_fabrika_sensor', 'output_number'],
  })
  block('fabrika_touch', {
    message0: 'cảm ứng chạm cổng %1',
    args0: [port('PORT', 'S1')],
    extensions: ['colours_fabrika_sensor', 'output_number'],
  })
  block('fabrika_millis', {
    message0: 'thời gian chạy (ms)',
    extensions: ['colours_fabrika_sensor', 'output_number'],
  })

  // Chân I/O
  block('fabrika_digital_write', {
    message0: 'đặt cổng %1 mức %2',
    args0: [
      port('PORT', 'S1'),
      {
        type: 'field_dropdown',
        name: 'LEVEL',
        options: [
          ['cao (bật)', 'HIGH'],
          ['thấp (tắt)', 'LOW'],
        ],
      },
    ],
    extensions: ['colours_fabrika_io', 'shape_statement'],
  })
  block('fabrika_pwm_write', {
    message0: 'đặt PWM cổng %1 = %2 %%',
    args0: [port('PORT', 'S1'), value('VALUE')],
    extensions: ['colours_fabrika_io', 'shape_statement'],
  })
  block('fabrika_servo', {
    message0: 'xoay servo cổng %1 tới góc %2 °',
    args0: [port('PORT', 'S2'), value('ANGLE')],
    extensions: ['colours_fabrika_io', 'shape_statement'],
  })
  block('fabrika_servo360', {
    message0: 'quay servo 360° cổng %1 tốc độ %2 %%',
    args0: [port('PORT', 'S2'), value('SPEED')],
    extensions: ['colours_fabrika_io', 'shape_statement'],
  })
  block('fabrika_servo360_for', {
    message0: 'quay servo 360° cổng %1 tốc độ %2 %% trong %3 giây',
    args0: [port('PORT', 'S2'), value('SPEED'), value('SECS')],
    tooltip: 'Quay rồi tự dừng. Tốc độ âm = quay ngược.',
    extensions: ['colours_fabrika_io', 'shape_statement'],
  })
  block('fabrika_servo360_turn', {
    message0: 'quay servo 360° cổng %1 một góc %2 °',
    args0: [port('PORT', 'S2'), value('DEGREES')],
    tooltip: 'Quay khoảng chừng ấy độ rồi dừng (ước lượng theo thời gian). Số âm = quay ngược. Chỉnh độ chính xác ở Cấu hình mạch → Nâng cao.',
    extensions: ['colours_fabrika_io', 'shape_statement'],
  })
  block('fabrika_servo_stop', {
    message0: 'dừng servo cổng %1',
    args0: [port('PORT', 'S2')],
    extensions: ['colours_fabrika_io', 'shape_statement'],
  })
  block('fabrika_rgb_led', {
    message0: 'đèn RGB 🔴 %1 🟢 %2 🔵 %3',
    args0: [value('R'), value('G'), value('B')],
    extensions: ['colours_fabrika_io', 'shape_statement'],
  })

  // Serial
  block('fabrika_print', {
    message0: 'in ra %1',
    args0: [value('TEXT')],
    extensions: ['colours_fabrika_serial', 'shape_statement'],
  })
}
