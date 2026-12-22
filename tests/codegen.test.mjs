import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { test } from 'node:test'
import { DEFAULT_BOARD } from '../src/board.js'
import { CGenerator, PythonGenerator, toIdentifier } from '../src/gen/codegen.js'

// Khối giả có cùng giao diện tối thiểu với Blockly.Block
function B(type, { fields = {}, inputs = {} } = {}) {
  const block = {
    type,
    next: null,
    isEnabled: () => true,
    getFieldValue: (n) => fields[n],
    getField: (n) => (n in fields ? { getVariable: () => ({ name: fields[n] }), getText: () => fields[n] } : null),
    getInputTargetBlock: (n) => inputs[n] ?? null,
    getNextBlock: () => block.next,
  }
  return block
}
const chain = (...blocks) => {
  blocks.reduce((a, b) => ((a.next = b), b))
  return blocks[0]
}
const num = (v) => B('math_number', { fields: { NUM: String(v) } })
const text = (v) => B('text', { fields: { TEXT: v } })

function sampleProgram() {
  const start = B('fabrika_start')
  const loop = B('control_forever', {
    inputs: {
      SUBSTACK: chain(
        B('data_setvariableto', {
          fields: { VARIABLE: 'khoảng cách' },
          inputs: {
            VALUE: B('fabrika_ultrasonic', { fields: { TRIG: 'S3', ECHO: '12' } }),
          },
        }),
        B('control_if_else', {
          inputs: {
            CONDITION: B('operator_lt', {
              inputs: {
                OPERAND1: B('data_variable', { fields: { VARIABLE: 'khoảng cách' } }),
                OPERAND2: text('20'),
              },
            }),
            SUBSTACK: chain(
              B('fabrika_motor_run_for', {
                fields: { PORT: 'M1', DIR: 'REV' },
                inputs: { SPEED: num(60), SECS: num(0.5) },
              }),
              B('fabrika_print', {
                inputs: {
                  TEXT: B('operator_join', { inputs: { STRING1: text('Vật cản: '), STRING2: B('data_variable', { fields: { VARIABLE: 'khoảng cách' } }) } }),
                },
              }),
            ),
            SUBSTACK2: chain(
              B('fabrika_motor_run', { fields: { PORT: 'M2', DIR: 'FWD' }, inputs: { SPEED: num(100) } }),
              B('fabrika_servo', { fields: { PORT: '13' }, inputs: { ANGLE: num(90) } }),
            ),
          },
        }),
        B('fabrika_digital_write', { fields: { PORT: 'S1', LEVEL: 'HIGH' } }),
        B('fabrika_rgb_led', { inputs: { R: num(255), G: num(0), B: B('fabrika_analog_read', { fields: { PORT: 'S2' } }) } }),
        B('control_wait', { inputs: { DURATION: num(0.1) } }),
      ),
    },
  })
  start.next = chain(B('fabrika_print', { inputs: { TEXT: text('Xin chào') } }), loop)
  return start
}

test('toIdentifier bỏ dấu tiếng Việt', () => {
  assert.equal(toIdentifier('khoảng cách'), 'khoang_cach')
  assert.equal(toIdentifier('Đèn 1'), 'Den_1')
  assert.equal(toIdentifier('1 tốc độ'), 'v_1_toc_do')
})

test('Python: sinh mã đúng cổng và biên dịch được', () => {
  const code = new PythonGenerator(DEFAULT_BOARD).generate([sampleProgram()], ['khoảng cách'])
  assert.match(code, /khoang_cach = _fab_ultrasonic\(8, 12\)/) // S3 → GPIO 8, cổng tự nhập 12
  assert.match(code, /_fab_motor\(4, 5, -1, 60\)/) // M1 = GPIO 4/5, chiều ngược
  assert.match(code, /_fab_motor\(6, 7, 1, 100\)/) // M2
  assert.match(code, /_fab_servo\(13, 90\)/)
  assert.match(code, /_fab_dw\(1, 1\)/)
  assert.match(code, /_fab_rgb\(48, 255, 0, _fab_analog\(2\)\)/)
  assert.match(code, /from machine import .*time_pulse_us/)
  // CPython kiểm tra cú pháp (không chạy)
  execFileSync('python', ['-I', '-c', 'import sys; compile(sys.stdin.buffer.read().decode(\"utf-8\"), \"main.py\", \"exec\")'], { input: code })
})

test('C: sinh mã có setup/loop và hàm hỗ trợ', () => {
  const code = new CGenerator(DEFAULT_BOARD).generate([sampleProgram()], ['khoảng cách'])
  assert.match(code, /double khoang_cach = 0;/)
  assert.match(code, /void setup\(\) \{/)
  assert.match(code, /fab_motor\(4, 5, -1, 60\);/)
  assert.match(code, /if \(\(khoang_cach < 20\)\) \{/)
  assert.match(code, /void fab_servo\(int pin, double angle\)/)
  assert.match(code, /template <typename T> void fab_println/)
  // ngoặc nhọn cân bằng
  assert.equal((code.match(/\{/g) || []).length, (code.match(/\}/g) || []).length)
})

test('mạch kiểu DIR+PWM dùng hàm motor khác', () => {
  const board = { ...DEFAULT_BOARD, motorDriver: 'dirpwm' }
  const prog = chain(B('fabrika_start'), B('fabrika_motor_stop_all'))
  const py = new PythonGenerator(board).generate([prog])
  assert.match(py, /def _fab_motor\(pin_dir, pin_pwm/)
  assert.equal((py.match(/_fab_motor\(\d+, \d+, 0, 0\)/g) || []).length, 4)
})

test('không có khối bắt đầu → chương trình rỗng có hướng dẫn', () => {
  const py = new PythonGenerator(DEFAULT_BOARD).generate([B('fabrika_motor_stop_all')])
  assert.match(py, /Kéo khối "khi mạch khởi động"/)
  assert.doesNotMatch(py, /_fab_motor/)
})

test('servo 360°: quay theo giây và theo góc (ước lượng) rồi tự dừng', () => {
  const prog = () =>
    chain(
      B('fabrika_start'),
      B('fabrika_servo360_for', { fields: { PORT: 'S2' }, inputs: { SPEED: num(60), SECS: num(2) } }),
      B('fabrika_servo360_turn', { fields: { PORT: 'S2' }, inputs: { DEGREES: num(-90) } }),
    )
  const board = { ...DEFAULT_BOARD, servo360: { degPerSec: 200, center: 1500, span: 200 } }
  const py = new PythonGenerator(board).generate([prog()])
  assert.match(py, /_fab_servo360\(2, 60\)\n\s*time\.sleep\(2\)\n\s*_fab_servo_stop\(2\)/)
  assert.match(py, /_fab_servo360_turn\(2, -90\)/)
  assert.match(py, /time\.sleep\(abs\(deg\) \/ 200\)/)
  execFileSync('python', ['-I', '-c', 'import sys; compile(sys.stdin.buffer.read().decode(\"utf-8\"), \"main.py\", \"exec\")'], { input: py })
  const c = new CGenerator(board).generate([prog()])
  assert.match(c, /fab_servo360\(2, 60\);\n\s*delay\(\(unsigned long\)\(\(2\) \* 1000\)\);\n\s*fab_servo_stop\(2\);/)
  assert.match(c, /fab_servo360_turn\(2, -90\);/)
  assert.match(c, /fab_servo_us\(pin, deg > 0 \? 2400 : 544\)/)
  assert.match(py, /_fab_servo_us\(pin, 2400 if deg > 0 else 544\)/)
})

test('bấm Dừng giữa chừng: chương trình dùng PWM luôn tắt hết xung khi kết thúc', () => {
  const prog = chain(
    B('fabrika_start'),
    B('fabrika_servo360_turn', { fields: { PORT: 'S2' }, inputs: { DEGREES: num(90) } }),
  )
  const py = new PythonGenerator(DEFAULT_BOARD).generate([prog])
  assert.match(py, /\ntry:\n {4}_fab_servo360_turn\(2, 90\)\nfinally:\n {4}while True:\n {8}try:\n {12}_fab_release_all\(\)/)
  execFileSync('python', ['-I', '-c', 'import sys; compile(sys.stdin.buffer.read().decode("utf-8"), "main.py", "exec")'], { input: py })
  // Không dùng PWM → không bọc
  const plain = new PythonGenerator(DEFAULT_BOARD).generate([chain(B('fabrika_start'), B('fabrika_print', { inputs: { TEXT: text('hi') } }))])
  assert.doesNotMatch(plain, /finally:/)
})
