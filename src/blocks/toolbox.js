// Toolbox (danh mục khối) và theme màu cho workspace Fabrika.
import * as ScratchBlocks from 'scratch-blocks'
import { FABRIKA_STYLES } from './fabrika_blocks.js'
import { categoryIcon } from './icons.js'

const Blockly = ScratchBlocks

// Bảng màu chuẩn của Scratch 3: [primary, secondary, tertiary]
const SCRATCH_STYLES = {
  motion: ['#4C97FF', '#4280D7', '#3373CC'],
  looks: ['#9966FF', '#855CD6', '#774DCB'],
  sounds: ['#CF63CF', '#C94FC9', '#BD42BD'],
  control: ['#FFAB19', '#EC9C13', '#CF8B17'],
  event: ['#FFBF00', '#E6AC00', '#CC9900'],
  sensing: ['#5CB1D6', '#47A8D1', '#2E8EB8'],
  pen: ['#0FBD8C', '#0DA57A', '#0B8E69'],
  operators: ['#59C059', '#46B946', '#389438'],
  data: ['#FF8C1A', '#FF8000', '#DB6E00'],
  data_lists: ['#FF661A', '#FF5500', '#E64D00'],
  more: ['#FF6680', '#FF4D6A', '#FF3355'],
  textField: ['#FFFFFF', '#FFFFFF', '#D9D9D9'],
}

export function createTheme() {
  const blockStyles = {}
  for (const [name, [p, s, t]] of Object.entries({ ...SCRATCH_STYLES, ...FABRIKA_STYLES })) {
    blockStyles[name] = { colourPrimary: p, colourSecondary: s, colourTertiary: t, colourQuaternary: t }
  }
  return Blockly.Theme.defineTheme('fabrika', {
    name: 'fabrika',
    // Không kế thừa theme Classic: style của nó thiếu colourTertiary mà renderer Scratch cần.
    blockStyles,
    componentStyles: {
      workspaceBackgroundColour: '#F9F9F9',
      toolboxBackgroundColour: '#FFFFFF',
      flyoutBackgroundColour: '#F9F9F9',
      flyoutOpacity: 1,
      scrollbarColour: '#CECDCE',
    },
    fontStyle: { family: 'Nunito, "Segoe UI", sans-serif', size: 12, weight: '800' },
  })
}

const num = (name, v, type = 'math_number') =>
  `<value name="${name}"><shadow type="${type}"><field name="NUM">${v}</field></shadow></value>`
const text = (name, v) => `<value name="${name}"><shadow type="text"><field name="TEXT">${v}</field></shadow></value>`
const cat = (name, id, style, body, extra = '') => {
  const [colour, , secondary] = { ...SCRATCH_STYLES, ...FABRIKA_STYLES }[style]
  return `<category name="${name}" id="${id}" toolboxitemid="${id}" colour="${colour}" secondaryColour="${secondary}" iconURI="${categoryIcon(id, colour)}" ${extra}>${body}</category>`
}

export function buildToolbox() {
  return `<xml>
${cat('Sự kiện', 'events', 'event', `<block type="fabrika_start"/>`)}
${cat(
  'Điều khiển',
  'control',
  'control',
  `
  <block type="control_wait">${num('DURATION', 1, 'math_positive_number')}</block>
  <block type="control_repeat">${num('TIMES', 10, 'math_whole_number')}</block>
  <block type="control_forever"/>
  <block type="control_if"/>
  <block type="control_if_else"/>
  <block type="control_wait_until"/>
  <block type="control_repeat_until"/>
  <block type="control_while"/>`,
)}
${cat(
  'Motor',
  'motor',
  'fabrika_motor',
  `
  <block type="fabrika_motor_run">${num('SPEED', 100)}</block>
  <block type="fabrika_motor_run_for">${num('SPEED', 100)}${num('SECS', 1, 'math_positive_number')}</block>
  <block type="fabrika_motor_stop"/>
  <block type="fabrika_motor_stop_all"/>`,
)}
${cat(
  'Cảm biến',
  'sensor',
  'fabrika_sensor',
  `
  <block type="fabrika_analog_read"/>
  <block type="fabrika_digital_read"/>
  <block type="fabrika_button"/>
  <block type="fabrika_ultrasonic"/>
  <block type="fabrika_touch"/>
  <block type="fabrika_millis"/>`,
)}
${cat(
  'Chân I/O',
  'io',
  'fabrika_io',
  `
  <block type="fabrika_digital_write"/>
  <block type="fabrika_pwm_write">${num('VALUE', 50)}</block>
  <block type="fabrika_servo">${num('ANGLE', 90, 'math_angle')}</block>
  <block type="fabrika_servo360">${num('SPEED', 50)}</block>
  <block type="fabrika_servo360_for">${num('SPEED', 50)}${num('SECS', 1, 'math_positive_number')}</block>
  <block type="fabrika_servo360_turn">${num('DEGREES', 90)}</block>
  <block type="fabrika_servo_stop"/>
  <block type="fabrika_rgb_led">${num('R', 0)}${num('G', 80)}${num('B', 255)}</block>`,
)}
${cat('Serial', 'serial', 'fabrika_serial', `<block type="fabrika_print">${text('TEXT', 'Xin chào Fabrika!')}</block>`)}
${cat(
  'Toán tử',
  'operators',
  'operators',
  `
  <block type="operator_add">${num('NUM1', '')}${num('NUM2', '')}</block>
  <block type="operator_subtract">${num('NUM1', '')}${num('NUM2', '')}</block>
  <block type="operator_multiply">${num('NUM1', '')}${num('NUM2', '')}</block>
  <block type="operator_divide">${num('NUM1', '')}${num('NUM2', '')}</block>
  <block type="operator_random">${num('FROM', 1)}${num('TO', 10)}</block>
  <block type="operator_gt">${text('OPERAND1', '')}${text('OPERAND2', 50)}</block>
  <block type="operator_lt">${text('OPERAND1', '')}${text('OPERAND2', 50)}</block>
  <block type="operator_equals">${text('OPERAND1', '')}${text('OPERAND2', 50)}</block>
  <block type="operator_and"/>
  <block type="operator_or"/>
  <block type="operator_not"/>
  <block type="operator_join">${text('STRING1', 'xin ')}${text('STRING2', 'chào')}</block>
  <block type="operator_length">${text('STRING', 'Fabrika')}</block>
  <block type="operator_mod">${num('NUM1', '')}${num('NUM2', '')}</block>
  <block type="operator_round">${num('NUM', '')}</block>
  <block type="operator_mathop">${num('NUM', '')}</block>`,
)}
${cat('Biến', 'variables', 'data', '', 'custom="VARIABLE"')}
</xml>`
}

/** Danh mục Biến: dùng danh mục của Scratch nhưng bỏ phần Danh sách (list) và ẩn/hiện biến. */
export function variablesCategory(workspace) {
  const HIDDEN = /^data_(show|hide)variable$|list/
  return ScratchBlocks.ScratchVariables.getVariablesCategory(workspace).filter((el) => {
    const type = el.getAttribute?.('type') || ''
    const callback = el.getAttribute?.('callbackKey') || el.getAttribute?.('callbackkey') || ''
    return !HIDDEN.test(type) && !/LIST/.test(callback)
  })
}
