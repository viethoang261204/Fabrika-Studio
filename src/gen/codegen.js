// Sinh mã từ Khối lệnh → Python (MicroPython) hoặc C/C++ (Arduino-ESP32).
// Chỉ dùng giao diện tối thiểu của Block (type, getFieldValue, getField, getInputTargetBlock,
// getNextBlock, isEnabled) nên chạy được cả với khối giả trong unit test.
import { resolvePin } from '../board.js'
import { C_HELPERS, PY_HELPERS, resolveHelpers } from './helpers.js'

const NUMBER_RE = /^\s*[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?\s*$/i

const PY_RESERVED = new Set(
  'False None True and as assert async await break class continue def del elif else except finally for from global if import in is lambda nonlocal not or pass raise return try while with yield print time math random machine Pin PWM ADC'.split(
    ' ',
  ),
)
const C_RESERVED = new Set(
  'auto bool break case char const continue default delete do double else enum extern float for goto if int long new register return short signed sizeof static struct switch template this typedef union unsigned void volatile while setup loop delay millis micros random min max abs round map constrain String Serial HIGH LOW INPUT OUTPUT'.split(
    ' ',
  ),
)

/** Bỏ dấu tiếng Việt và ký tự lạ để làm tên biến hợp lệ. */
export function toIdentifier(name) {
  let id = String(name)
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .replace(/[^A-Za-z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '')
  if (!id) id = 'bien'
  if (/^\d/.test(id)) id = 'v_' + id
  return id
}

class Generator {
  /** @param {object} board cấu hình mạch (board.js) */
  constructor(board) {
    this.board = board
    this.indentUnit = '    '
  }

  /**
   * @param {object[]} topBlocks các khối trên cùng của workspace
   * @param {string[]} variableNames tên các biến của workspace
   */
  generate(topBlocks, variableNames = []) {
    this.used = new Set()
    this.vars = new Map()
    const taken = new Set()
    for (const name of variableNames) {
      let id = toIdentifier(name)
      while (taken.has(id) || this.reserved.has(id) || id.startsWith('fab_') || id.startsWith('_fab')) id += '_'
      taken.add(id)
      this.vars.set(name, id)
    }

    const starts = topBlocks.filter((b) => b.type === 'fabrika_start' && b.isEnabled())
    const bodies = starts.map((b) => this.statements(b.getNextBlock(), 1))
    return this.assemble(bodies, starts.length)
  }

  indent(level) {
    return this.indentUnit.repeat(level)
  }

  use(helper) {
    this.used.add(helper)
  }

  /** Chuỗi lệnh bắt đầu từ `block`, thụt lề `level`. */
  statements(block, level) {
    const lines = []
    for (let b = block; b; b = b.getNextBlock()) {
      if (!b.isEnabled()) continue
      const handler = this[`s_${b.type}`]
      const code = handler
        ? handler.call(this, b, level)
        : `${this.indent(level)}${this.comment(`chưa hỗ trợ khối "${b.type}"`)}`
      if (code) lines.push(code)
    }
    return lines.join('\n')
  }

  /** Biểu thức của input `name`; `fallback` nếu ô trống. */
  value(block, name, fallback = '0') {
    const target = block.getInputTargetBlock(name)
    if (!target) return fallback
    const handler = this[`v_${target.type}`]
    return handler ? handler.call(this, target) : fallback
  }

  substack(block, name, level) {
    return this.statements(block.getInputTargetBlock(name), level)
  }

  pin(block, field) {
    return resolvePin(this.board, block.getFieldValue(field))
  }

  varName(block) {
    const field = block.getField('VARIABLE')
    const variable = field?.getVariable?.()
    const name = variable ? (variable.getName?.() ?? variable.name) : field?.getText?.()
    if (!this.vars.has(name)) this.vars.set(name, toIdentifier(name))
    return this.vars.get(name)
  }

  motorPins(block) {
    return this.board.motors[block.getFieldValue('PORT')] || [0, 0]
  }

  // -------- giá trị chung
  literal(raw) {
    const s = String(raw ?? '')
    if (NUMBER_RE.test(s)) return String(Number(s))
    return this.stringLiteral(s)
  }

  v_math_number(b) {
    const s = String(b.getFieldValue('NUM') ?? '')
    return NUMBER_RE.test(s) ? String(Number(s)) : '0'
  }
  v_math_integer = this.v_math_number
  v_math_whole_number = this.v_math_number
  v_math_positive_number = this.v_math_number
  v_math_angle = this.v_math_number
  v_text(b) {
    return this.literal(b.getFieldValue('TEXT'))
  }
  v_data_variable(b) {
    return this.varName(b)
  }
}

// =====================================================================================
export class PythonGenerator extends Generator {
  reserved = PY_RESERVED

  comment(text) {
    return `# ${text}`
  }
  stringLiteral(s) {
    return JSON.stringify(s)
  }

  assemble(bodies, startCount) {
    const out = ['# Chương trình tạo bởi Fabrika (MicroPython cho ESP32)', 'import time']
    const { code, imports } = resolveHelpers(PY_HELPERS, this.used, this.board)
    const modules = [...new Set(imports.filter((i) => !i.startsWith('machine.')))]
    const machine = [...new Set(imports.filter((i) => i.startsWith('machine.')).map((i) => i.slice(8)))]
    for (const m of modules) out.push(`import ${m}`)
    if (machine.length) out.push(`from machine import ${machine.join(', ')}`)
    for (const c of code) out.push('', c)
    if (this.vars.size) {
      out.push('')
      for (const id of this.vars.values()) out.push(`${id} = 0`)
    }
    out.push('')
    if (!startCount) out.push('# Kéo khối "khi mạch khởi động" vào vùng lập trình để bắt đầu.')
    const main = bodies.map((body) => dedent(body, this.indentUnit)).join('\n')
    if (code.some((c) => c.includes('def _fab_release_all')) && main.trim()) {
      // Bấm Dừng (Ctrl-C) giữa chừng thì xung servo/motor vẫn còn → servo quay mãi, motor chạy mãi.
      // Bọc chương trình trong try/finally để luôn tắt hết; lặp lại nếu Ctrl-C thứ hai rơi vào lúc đang dọn.
      const u = this.indentUnit
      const body = main.split('\n').map((line) => (line ? u + line : line)).join('\n')
      out.push('try:', body, 'finally:', `${u}while True:`, `${u}${u}try:`, `${u}${u}${u}_fab_release_all()`, `${u}${u}${u}break`, `${u}${u}except KeyboardInterrupt:`, `${u}${u}${u}pass`)
    } else {
      out.push(main)
    }
    return out.join('\n').trimEnd() + '\n'
  }

  block(code, level) {
    return code || `${this.indent(level)}pass`
  }

  // ---- điều khiển
  s_control_wait(b, l) {
    return `${this.indent(l)}time.sleep(${this.value(b, 'DURATION')})`
  }
  s_control_repeat(b, l) {
    return `${this.indent(l)}for _ in range(int(${this.value(b, 'TIMES')})):\n${this.block(this.substack(b, 'SUBSTACK', l + 1), l + 1)}`
  }
  s_control_forever(b, l) {
    return `${this.indent(l)}while True:\n${this.block(this.substack(b, 'SUBSTACK', l + 1), l + 1)}`
  }
  s_control_if(b, l) {
    return `${this.indent(l)}if ${this.value(b, 'CONDITION', 'False')}:\n${this.block(this.substack(b, 'SUBSTACK', l + 1), l + 1)}`
  }
  s_control_if_else(b, l) {
    return (
      `${this.indent(l)}if ${this.value(b, 'CONDITION', 'False')}:\n${this.block(this.substack(b, 'SUBSTACK', l + 1), l + 1)}\n` +
      `${this.indent(l)}else:\n${this.block(this.substack(b, 'SUBSTACK2', l + 1), l + 1)}`
    )
  }
  s_control_wait_until(b, l) {
    return `${this.indent(l)}while not (${this.value(b, 'CONDITION', 'False')}):\n${this.indent(l + 1)}time.sleep_ms(10)`
  }
  s_control_repeat_until(b, l) {
    return `${this.indent(l)}while not (${this.value(b, 'CONDITION', 'False')}):\n${this.block(this.substack(b, 'SUBSTACK', l + 1), l + 1)}`
  }
  s_control_while(b, l) {
    return `${this.indent(l)}while ${this.value(b, 'CONDITION', 'False')}:\n${this.block(this.substack(b, 'SUBSTACK', l + 1), l + 1)}`
  }

  // ---- biến
  s_data_setvariableto(b, l) {
    return `${this.indent(l)}${this.varName(b)} = ${this.value(b, 'VALUE')}`
  }
  s_data_changevariableby(b, l) {
    return `${this.indent(l)}${this.varName(b)} += ${this.value(b, 'VALUE')}`
  }

  // ---- motor
  s_fabrika_motor_run(b, l) {
    this.use('motor')
    const [a, c] = this.motorPins(b)
    const dir = b.getFieldValue('DIR') === 'FWD' ? 1 : -1
    return `${this.indent(l)}_fab_motor(${a}, ${c}, ${dir}, ${this.value(b, 'SPEED', '100')})`
  }
  s_fabrika_motor_run_for(b, l) {
    const [a, c] = this.motorPins(b)
    return `${this.s_fabrika_motor_run(b, l)}\n${this.indent(l)}time.sleep(${this.value(b, 'SECS', '1')})\n${this.indent(l)}_fab_motor(${a}, ${c}, 0, 0)`
  }
  s_fabrika_motor_stop(b, l) {
    this.use('motor')
    const [a, c] = this.motorPins(b)
    return `${this.indent(l)}_fab_motor(${a}, ${c}, 0, 0)`
  }
  s_fabrika_motor_stop_all(_b, l) {
    this.use('motor')
    return Object.values(this.board.motors)
      .map(([a, c]) => `${this.indent(l)}_fab_motor(${a}, ${c}, 0, 0)`)
      .join('\n')
  }

  // ---- chân I/O
  s_fabrika_digital_write(b, l) {
    this.use('io')
    return `${this.indent(l)}_fab_dw(${this.pin(b, 'PORT')}, ${b.getFieldValue('LEVEL') === 'HIGH' ? 1 : 0})`
  }
  s_fabrika_pwm_write(b, l) {
    this.use('io')
    return `${this.indent(l)}_fab_pwm(${this.pin(b, 'PORT')}, ${this.value(b, 'VALUE')})`
  }
  s_fabrika_servo(b, l) {
    this.use('servo')
    return `${this.indent(l)}_fab_servo(${this.pin(b, 'PORT')}, ${this.value(b, 'ANGLE', '90')})`
  }
  s_fabrika_servo360(b, l) {
    this.use('servo')
    return `${this.indent(l)}_fab_servo360(${this.pin(b, 'PORT')}, ${this.value(b, 'SPEED', '50')})`
  }
  s_fabrika_servo_stop(b, l) {
    this.use('servo')
    return `${this.indent(l)}_fab_servo_stop(${this.pin(b, 'PORT')})`
  }
  s_fabrika_servo360_for(b, l) {
    this.use('servo')
    const pin = this.pin(b, 'PORT')
    return `${this.indent(l)}_fab_servo360(${pin}, ${this.value(b, 'SPEED', '50')})\n${this.indent(l)}time.sleep(${this.value(b, 'SECS', '1')})\n${this.indent(l)}_fab_servo_stop(${pin})`
  }
  s_fabrika_servo360_turn(b, l) {
    this.use('servo')
    return `${this.indent(l)}_fab_servo360_turn(${this.pin(b, 'PORT')}, ${this.value(b, 'DEGREES', '90')})`
  }
  s_fabrika_rgb_led(b, l) {
    this.use('rgb')
    return `${this.indent(l)}_fab_rgb(${this.board.rgbPin}, ${this.value(b, 'R')}, ${this.value(b, 'G')}, ${this.value(b, 'B')})`
  }
  s_fabrika_print(b, l) {
    this.use('print')
    return `${this.indent(l)}_fab_print(${this.value(b, 'TEXT', '""')})`
  }

  // ---- cảm biến
  v_fabrika_analog_read(b) {
    this.use('analog')
    return `_fab_analog(${this.pin(b, 'PORT')})`
  }
  v_fabrika_digital_read(b) {
    this.use('io')
    return `_fab_dr(${this.pin(b, 'PORT')})`
  }
  v_fabrika_button(b) {
    this.use('io')
    return `_fab_button(${this.pin(b, 'PORT')})`
  }
  v_fabrika_ultrasonic(b) {
    this.use('ultrasonic')
    return `_fab_ultrasonic(${this.pin(b, 'TRIG')}, ${this.pin(b, 'ECHO')})`
  }
  v_fabrika_touch(b) {
    this.use('touch')
    return `_fab_touch(${this.pin(b, 'PORT')})`
  }
  v_fabrika_millis() {
    return 'time.ticks_ms()'
  }

  // ---- toán tử
  v_operator_add(b) {
    return `(${this.value(b, 'NUM1')} + ${this.value(b, 'NUM2')})`
  }
  v_operator_subtract(b) {
    return `(${this.value(b, 'NUM1')} - ${this.value(b, 'NUM2')})`
  }
  v_operator_multiply(b) {
    return `(${this.value(b, 'NUM1')} * ${this.value(b, 'NUM2')})`
  }
  v_operator_divide(b) {
    return `(${this.value(b, 'NUM1')} / ${this.value(b, 'NUM2')})`
  }
  v_operator_mod(b) {
    return `(${this.value(b, 'NUM1')} % ${this.value(b, 'NUM2')})`
  }
  v_operator_random(b) {
    this.use('random')
    return `_fab_random(${this.value(b, 'FROM')}, ${this.value(b, 'TO')})`
  }
  v_operator_lt(b) {
    return `(${this.value(b, 'OPERAND1')} < ${this.value(b, 'OPERAND2')})`
  }
  v_operator_gt(b) {
    return `(${this.value(b, 'OPERAND1')} > ${this.value(b, 'OPERAND2')})`
  }
  v_operator_equals(b) {
    return `(${this.value(b, 'OPERAND1')} == ${this.value(b, 'OPERAND2')})`
  }
  v_operator_and(b) {
    return `(${this.value(b, 'OPERAND1', 'False')} and ${this.value(b, 'OPERAND2', 'False')})`
  }
  v_operator_or(b) {
    return `(${this.value(b, 'OPERAND1', 'False')} or ${this.value(b, 'OPERAND2', 'False')})`
  }
  v_operator_not(b) {
    return `(not ${this.value(b, 'OPERAND', 'False')})`
  }
  v_operator_join(b) {
    this.use('str')
    return `(_fab_str(${this.value(b, 'STRING1', '""')}) + _fab_str(${this.value(b, 'STRING2', '""')}))`
  }
  v_operator_length(b) {
    this.use('str')
    return `len(_fab_str(${this.value(b, 'STRING', '""')}))`
  }
  v_operator_round(b) {
    this.use('math')
    return `int(math.floor(${this.value(b, 'NUM')} + 0.5))`
  }
  v_operator_mathop(b) {
    this.use('math')
    const x = this.value(b, 'NUM')
    const ops = {
      abs: `abs(${x})`,
      floor: `math.floor(${x})`,
      ceiling: `math.ceil(${x})`,
      sqrt: `math.sqrt(${x})`,
      sin: `math.sin(math.radians(${x}))`,
      cos: `math.cos(math.radians(${x}))`,
      tan: `math.tan(math.radians(${x}))`,
      asin: `math.degrees(math.asin(${x}))`,
      acos: `math.degrees(math.acos(${x}))`,
      atan: `math.degrees(math.atan(${x}))`,
      ln: `math.log(${x})`,
      log: `math.log10(${x})`,
      'e ^': `math.exp(${x})`,
      '10 ^': `math.pow(10, ${x})`,
    }
    return ops[b.getFieldValue('OPERATOR')] ?? x
  }
}

// =====================================================================================
export class CGenerator extends Generator {
  reserved = C_RESERVED

  constructor(board) {
    super(board)
    this.indentUnit = '  '
  }

  comment(text) {
    return `// ${text}`
  }
  stringLiteral(s) {
    return `String(${JSON.stringify(s)})`
  }

  assemble(bodies, startCount) {
    const out = ['// Chương trình tạo bởi Fabrika (Arduino-ESP32)', '#include <Arduino.h>']
    const { code } = resolveHelpers(C_HELPERS, this.used, this.board)
    for (const c of code) out.push('', c)
    if (this.vars.size) {
      out.push('')
      for (const id of this.vars.values()) out.push(`double ${id} = 0;`)
    }
    out.push('', 'void setup() {', '  Serial.begin(115200);', '  delay(300);')
    if (!startCount) out.push('  // Kéo khối "khi mạch khởi động" vào vùng lập trình để bắt đầu.')
    for (const body of bodies) if (body) out.push(body)
    out.push('}', '', 'void loop() {', '  delay(10);', '}')
    return out.join('\n') + '\n'
  }

  wrap(code, level) {
    return code ? `${code}\n${this.indent(level)}}` : `${this.indent(level)}}`
  }

  // ---- điều khiển
  s_control_wait(b, l) {
    return `${this.indent(l)}delay((unsigned long)((${this.value(b, 'DURATION')}) * 1000));`
  }
  s_control_repeat(b, l) {
    const i = `i${l}`
    return `${this.indent(l)}for (long ${i} = 0; ${i} < (long)(${this.value(b, 'TIMES')}); ${i}++) {\n${this.wrap(this.substack(b, 'SUBSTACK', l + 1), l)}`
  }
  s_control_forever(b, l) {
    const body = this.substack(b, 'SUBSTACK', l + 1)
    return `${this.indent(l)}while (true) {\n${body ? body + '\n' : ''}${this.indent(l + 1)}delay(1);\n${this.indent(l)}}`
  }
  s_control_if(b, l) {
    return `${this.indent(l)}if (${this.value(b, 'CONDITION', 'false')}) {\n${this.wrap(this.substack(b, 'SUBSTACK', l + 1), l)}`
  }
  s_control_if_else(b, l) {
    return (
      `${this.indent(l)}if (${this.value(b, 'CONDITION', 'false')}) {\n${this.wrap(this.substack(b, 'SUBSTACK', l + 1), l)}` +
      ` else {\n${this.wrap(this.substack(b, 'SUBSTACK2', l + 1), l)}`
    )
  }
  s_control_wait_until(b, l) {
    return `${this.indent(l)}while (!(${this.value(b, 'CONDITION', 'false')})) {\n${this.indent(l + 1)}delay(10);\n${this.indent(l)}}`
  }
  s_control_repeat_until(b, l) {
    const body = this.substack(b, 'SUBSTACK', l + 1)
    return `${this.indent(l)}while (!(${this.value(b, 'CONDITION', 'false')})) {\n${body ? body + '\n' : ''}${this.indent(l + 1)}delay(1);\n${this.indent(l)}}`
  }
  s_control_while(b, l) {
    const body = this.substack(b, 'SUBSTACK', l + 1)
    return `${this.indent(l)}while (${this.value(b, 'CONDITION', 'false')}) {\n${body ? body + '\n' : ''}${this.indent(l + 1)}delay(1);\n${this.indent(l)}}`
  }

  // ---- biến (kiểu số double)
  s_data_setvariableto(b, l) {
    return `${this.indent(l)}${this.varName(b)} = ${this.value(b, 'VALUE')};`
  }
  s_data_changevariableby(b, l) {
    return `${this.indent(l)}${this.varName(b)} += ${this.value(b, 'VALUE')};`
  }
  v_text(b) {
    const s = String(b.getFieldValue('TEXT') ?? '')
    return NUMBER_RE.test(s) ? String(Number(s)) : this.stringLiteral(s)
  }

  // ---- motor
  s_fabrika_motor_run(b, l) {
    this.use('motor')
    const [a, c] = this.motorPins(b)
    const dir = b.getFieldValue('DIR') === 'FWD' ? 1 : -1
    return `${this.indent(l)}fab_motor(${a}, ${c}, ${dir}, ${this.value(b, 'SPEED', '100')});`
  }
  s_fabrika_motor_run_for(b, l) {
    const [a, c] = this.motorPins(b)
    return `${this.s_fabrika_motor_run(b, l)}\n${this.indent(l)}delay((unsigned long)((${this.value(b, 'SECS', '1')}) * 1000));\n${this.indent(l)}fab_motor(${a}, ${c}, 0, 0);`
  }
  s_fabrika_motor_stop(b, l) {
    this.use('motor')
    const [a, c] = this.motorPins(b)
    return `${this.indent(l)}fab_motor(${a}, ${c}, 0, 0);`
  }
  s_fabrika_motor_stop_all(_b, l) {
    this.use('motor')
    return Object.values(this.board.motors)
      .map(([a, c]) => `${this.indent(l)}fab_motor(${a}, ${c}, 0, 0);`)
      .join('\n')
  }

  // ---- chân I/O
  s_fabrika_digital_write(b, l) {
    this.use('io')
    return `${this.indent(l)}fab_dw(${this.pin(b, 'PORT')}, ${b.getFieldValue('LEVEL') === 'HIGH' ? 'HIGH' : 'LOW'});`
  }
  s_fabrika_pwm_write(b, l) {
    this.use('io')
    return `${this.indent(l)}fab_pwm(${this.pin(b, 'PORT')}, ${this.value(b, 'VALUE')});`
  }
  s_fabrika_servo(b, l) {
    this.use('servo')
    return `${this.indent(l)}fab_servo(${this.pin(b, 'PORT')}, ${this.value(b, 'ANGLE', '90')});`
  }
  s_fabrika_servo360(b, l) {
    this.use('servo')
    return `${this.indent(l)}fab_servo360(${this.pin(b, 'PORT')}, ${this.value(b, 'SPEED', '50')});`
  }
  s_fabrika_servo_stop(b, l) {
    this.use('servo')
    return `${this.indent(l)}fab_servo_stop(${this.pin(b, 'PORT')});`
  }
  s_fabrika_servo360_for(b, l) {
    this.use('servo')
    const pin = this.pin(b, 'PORT')
    return `${this.indent(l)}fab_servo360(${pin}, ${this.value(b, 'SPEED', '50')});\n${this.indent(l)}delay((unsigned long)((${this.value(b, 'SECS', '1')}) * 1000));\n${this.indent(l)}fab_servo_stop(${pin});`
  }
  s_fabrika_servo360_turn(b, l) {
    this.use('servo')
    return `${this.indent(l)}fab_servo360_turn(${this.pin(b, 'PORT')}, ${this.value(b, 'DEGREES', '90')});`
  }
  s_fabrika_rgb_led(b, l) {
    this.use('rgb')
    return `${this.indent(l)}fab_rgb(${this.board.rgbPin}, ${this.value(b, 'R')}, ${this.value(b, 'G')}, ${this.value(b, 'B')});`
  }
  s_fabrika_print(b, l) {
    this.use('print')
    return `${this.indent(l)}fab_println(${this.value(b, 'TEXT', 'String("")')});`
  }

  // ---- cảm biến
  v_fabrika_analog_read(b) {
    this.use('analog')
    return `fab_analog(${this.pin(b, 'PORT')})`
  }
  v_fabrika_digital_read(b) {
    this.use('io')
    return `fab_dr(${this.pin(b, 'PORT')})`
  }
  v_fabrika_button(b) {
    this.use('io')
    return `fab_button(${this.pin(b, 'PORT')})`
  }
  v_fabrika_ultrasonic(b) {
    this.use('ultrasonic')
    return `fab_ultrasonic(${this.pin(b, 'TRIG')}, ${this.pin(b, 'ECHO')})`
  }
  v_fabrika_touch(b) {
    this.use('touch')
    return `fab_touch(${this.pin(b, 'PORT')})`
  }
  v_fabrika_millis() {
    return '(double)millis()'
  }

  // ---- toán tử
  v_operator_add(b) {
    return `(${this.value(b, 'NUM1')} + ${this.value(b, 'NUM2')})`
  }
  v_operator_subtract(b) {
    return `(${this.value(b, 'NUM1')} - ${this.value(b, 'NUM2')})`
  }
  v_operator_multiply(b) {
    return `(${this.value(b, 'NUM1')} * ${this.value(b, 'NUM2')})`
  }
  v_operator_divide(b) {
    return `((double)(${this.value(b, 'NUM1')}) / (${this.value(b, 'NUM2')}))`
  }
  v_operator_mod(b) {
    this.use('mod')
    return `fab_mod(${this.value(b, 'NUM1')}, ${this.value(b, 'NUM2')})`
  }
  v_operator_random(b) {
    this.use('random')
    return `fab_random(${this.value(b, 'FROM')}, ${this.value(b, 'TO')})`
  }
  v_operator_lt(b) {
    return `(${this.value(b, 'OPERAND1')} < ${this.value(b, 'OPERAND2')})`
  }
  v_operator_gt(b) {
    return `(${this.value(b, 'OPERAND1')} > ${this.value(b, 'OPERAND2')})`
  }
  v_operator_equals(b) {
    return `(${this.value(b, 'OPERAND1')} == ${this.value(b, 'OPERAND2')})`
  }
  v_operator_and(b) {
    return `(${this.value(b, 'OPERAND1', 'false')} && ${this.value(b, 'OPERAND2', 'false')})`
  }
  v_operator_or(b) {
    return `(${this.value(b, 'OPERAND1', 'false')} || ${this.value(b, 'OPERAND2', 'false')})`
  }
  v_operator_not(b) {
    return `(!${this.value(b, 'OPERAND', 'false')})`
  }
  v_operator_join(b) {
    this.use('str')
    return `(fab_str(${this.value(b, 'STRING1', 'String("")')}) + fab_str(${this.value(b, 'STRING2', 'String("")')}))`
  }
  v_operator_length(b) {
    this.use('str')
    return `(double)fab_str(${this.value(b, 'STRING', 'String("")')}).length()`
  }
  v_operator_round(b) {
    return `round(${this.value(b, 'NUM')})`
  }
  v_operator_mathop(b) {
    const x = this.value(b, 'NUM')
    const ops = {
      abs: `fabs(${x})`,
      floor: `floor(${x})`,
      ceiling: `ceil(${x})`,
      sqrt: `sqrt(${x})`,
      sin: `sin((${x}) * DEG_TO_RAD)`,
      cos: `cos((${x}) * DEG_TO_RAD)`,
      tan: `tan((${x}) * DEG_TO_RAD)`,
      asin: `(asin(${x}) * RAD_TO_DEG)`,
      acos: `(acos(${x}) * RAD_TO_DEG)`,
      atan: `(atan(${x}) * RAD_TO_DEG)`,
      ln: `log(${x})`,
      log: `log10(${x})`,
      'e ^': `exp(${x})`,
      '10 ^': `pow(10, ${x})`,
    }
    return ops[b.getFieldValue('OPERATOR')] ?? x
  }
}

/** Bỏ thụt lề cấp 1 (thân của khối "khi mạch khởi động" nằm ở cấp cao nhất trong Python). */
function dedent(code, unit) {
  return code
    .split('\n')
    .map((line) => (line.startsWith(unit) ? line.slice(unit.length) : line))
    .join('\n')
}

export function generateCode(lang, workspace, board) {
  const gen = lang === 'c' ? new CGenerator(board) : new PythonGenerator(board)
  const names = workspace.getVariableMap().getVariablesOfType('').map((v) => v.getName?.() ?? v.name)
  return gen.generate(workspace.getTopBlocks(true), names)
}
