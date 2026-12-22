// Hàm hỗ trợ được chèn vào chương trình sinh ra (chỉ chèn những gì chương trình dùng).
// Mỗi mục: { deps?: string[], imports?: string[], code: string | (board) => string }
// imports dạng 'module' hoặc 'machine.Pin' (gộp thành `from machine import ...`).

// Servo theo chuẩn thư viện Servo của Arduino để chạy giống hệt code Arduino/Thonny quen thuộc:
//  - góc 0..180° ↔ xung 544..2400µs (Servo.write), 50Hz
//  - servo 360°: quay hết tốc độ = 544µs / 2400µs (write(0) / write(180)), lệch rất xa điểm đứng yên nên
//    cả hai chiều đều bão hoà → tốc độ xuôi/ngược như nhau dù điểm đứng yên của từng con hơi lệch
//  - dừng = gửi xung đứng yên một lúc cho servo tự hãm, rồi mới ngắt xung (không để trôi theo quán tính,
//    cũng không bò chậm nếu điểm đứng yên chưa chỉnh chuẩn)
const SERVO_MIN_US = 544
const SERVO_MAX_US = 2400
const SERVO_BRAKE_MS = 200
// Thông số servo 360° (cấu hình cũ có thể thiếu trường → lấy mặc định)
const s360 = (board) => ({ degPerSec: 360, center: 1500, span: 200, ...board.servo360 })

export const PY_HELPERS = {
  str: {
    code: `def _fab_str(v):
    if isinstance(v, float) and v == int(v):
        return str(int(v))
    return str(v)`,
  },
  print: {
    deps: ['str'],
    code: `def _fab_print(v):
    print(_fab_str(v))`,
  },
  io: {
    imports: ['machine.Pin', 'machine.PWM'],
    code: `_fab_pwms = {}

def _fab_pwm_raw(pin, duty, freq=1000):
    cur = _fab_pwms.get(pin)
    if cur is None or cur[1] != freq:
        if cur:
            cur[0].deinit()
        _fab_pwms[pin] = (PWM(Pin(pin), freq=freq, duty_u16=duty), freq)
    else:
        cur[0].duty_u16(duty)

def _fab_release(pin):
    cur = _fab_pwms.pop(pin, None)
    if cur:
        cur[0].deinit()

def _fab_release_all():
    # Tắt mọi xung PWM (servo, motor…) – chạy khi chương trình kết thúc hoặc bị bấm Dừng
    for pin in list(_fab_pwms):
        _fab_release(pin)

def _fab_pwm(pin, percent):
    _fab_pwm_raw(pin, int(max(0, min(100, percent)) * 65535 / 100))

def _fab_dw(pin, level):
    _fab_release(pin)
    Pin(pin, Pin.OUT).value(level)

def _fab_dr(pin):
    _fab_release(pin)
    return Pin(pin, Pin.IN).value()

def _fab_button(pin):
    _fab_release(pin)
    return Pin(pin, Pin.IN, Pin.PULL_UP).value() == 0`,
  },
  analog: {
    imports: ['machine.Pin', 'machine.ADC'],
    code: `_fab_adcs = {}

def _fab_analog(pin):
    adc = _fab_adcs.get(pin)
    if adc is None:
        adc = ADC(Pin(pin), atten=ADC.ATTN_11DB)
        _fab_adcs[pin] = adc
    return adc.read_u16() >> 4  # 0 – 4095`,
  },
  motor: {
    deps: ['io'],
    code: (board) =>
      board.motorDriver === 'dirpwm'
        ? `def _fab_motor(pin_dir, pin_pwm, direction, speed):
    if speed < 0:
        speed, direction = -speed, -direction
    duty = int(min(100, speed) * 65535 / 100)
    _fab_dw(pin_dir, 1 if direction > 0 else 0)
    _fab_pwm_raw(pin_pwm, duty if direction else 0)`
        : `def _fab_motor(in1, in2, direction, speed):
    if speed < 0:
        speed, direction = -speed, -direction
    duty = int(min(100, speed) * 65535 / 100)
    if direction == 0 or duty == 0:
        _fab_pwm_raw(in1, 0)
        _fab_pwm_raw(in2, 0)
    elif direction > 0:
        _fab_pwm_raw(in1, duty)
        _fab_pwm_raw(in2, 0)
    else:
        _fab_pwm_raw(in1, 0)
        _fab_pwm_raw(in2, duty)`,
  },
  servo: {
    deps: ['io'],
    code: (board) => `def _fab_servo_us(pin, us):
    _fab_pwm_raw(pin, int(us * 65535 / 20000), 50)

def _fab_servo(pin, angle):
    # Giống Servo.write(angle) của Arduino: 0..180° ↔ ${SERVO_MIN_US}..${SERVO_MAX_US}µs
    _fab_servo_us(pin, ${SERVO_MIN_US} + max(0, min(180, angle)) * ${SERVO_MAX_US - SERVO_MIN_US} / 180)

def _fab_servo_stop(pin):
    # Hãm bằng xung đứng yên (${s360(board).center}µs) rồi ngắt xung
    _fab_servo_us(pin, ${s360(board).center})
    time.sleep_ms(${SERVO_BRAKE_MS})
    _fab_release(pin)

def _fab_servo360(pin, speed):
    # Servo quay liên tục (360°): -100..100 %; 0 = dừng
    speed = max(-100, min(100, speed))
    if speed == 0:
        _fab_servo_stop(pin)
    else:
        _fab_servo_us(pin, ${s360(board).center} + speed * ${s360(board).span / 100})

def _fab_servo360_turn(pin, deg):
    # Ước lượng theo thời gian: quay hết tốc độ được khoảng ${s360(board).degPerSec}°/giây
    if deg == 0:
        return
    _fab_servo_us(pin, ${SERVO_MAX_US} if deg > 0 else ${SERVO_MIN_US})
    time.sleep(abs(deg) / ${s360(board).degPerSec})
    _fab_servo_stop(pin)`,
  },
  rgb: {
    imports: ['machine.Pin', 'neopixel'],
    code: `_fab_np = None

def _fab_rgb(pin, r, g, b):
    global _fab_np
    if _fab_np is None:
        _fab_np = neopixel.NeoPixel(Pin(pin), 1)
    _fab_np[0] = tuple(int(max(0, min(255, v))) for v in (r, g, b))
    _fab_np.write()`,
  },
  ultrasonic: {
    imports: ['machine.Pin', 'machine.time_pulse_us'],
    code: `def _fab_ultrasonic(trig, echo):
    t = Pin(trig, Pin.OUT)
    e = Pin(echo, Pin.IN)
    t.value(0)
    time.sleep_us(2)
    t.value(1)
    time.sleep_us(10)
    t.value(0)
    d = time_pulse_us(e, 1, 30000)
    return 999 if d < 0 else round(d / 58.0, 1)  # 999 = không có vật cản`,
  },
  touch: {
    imports: ['machine.Pin', 'machine.TouchPad'],
    code: `def _fab_touch(pin):
    return TouchPad(Pin(pin)).read()`,
  },
  random: {
    imports: ['random'],
    code: `def _fab_random(a, b):
    lo, hi = min(a, b), max(a, b)
    if lo == int(lo) and hi == int(hi):
        return random.randint(int(lo), int(hi))
    return random.uniform(lo, hi)`,
  },
  math: { imports: ['math'], code: '' },
}

export const C_HELPERS = {
  str: {
    code: `String fab_str(const String &s) { return s; }
String fab_str(const char *s) { return String(s); }
String fab_str(bool v) { return v ? "true" : "false"; }
String fab_str(int v) { return String(v); }
String fab_str(unsigned int v) { return String(v); }
String fab_str(long v) { return String(v); }
String fab_str(unsigned long v) { return String(v); }
String fab_str(double v) {
  if (v == (long)v) return String((long)v);
  String s = String(v, 4);
  while (s.endsWith("0")) s.remove(s.length() - 1);
  return s;
}`,
  },
  print: {
    deps: ['str'],
    code: `template <typename T> void fab_println(T v) { Serial.println(fab_str(v)); }`,
  },
  io: {
    code: `void fab_dw(int pin, int level) { pinMode(pin, OUTPUT); digitalWrite(pin, level); }
double fab_dr(int pin) { pinMode(pin, INPUT); return digitalRead(pin); }
bool fab_button(int pin) { pinMode(pin, INPUT_PULLUP); return digitalRead(pin) == LOW; }
void fab_pwm(int pin, double percent) { analogWrite(pin, (int)(constrain(percent, 0.0, 100.0) * 255 / 100)); }`,
  },
  analog: {
    code: `double fab_analog(int pin) { return analogRead(pin); }  // 0 – 4095`,
  },
  motor: {
    code: (board) =>
      board.motorDriver === 'dirpwm'
        ? `void fab_motor(int pinDir, int pinPwm, int dir, double speed) {
  if (speed < 0) { speed = -speed; dir = -dir; }
  int duty = (int)(constrain(speed, 0.0, 100.0) * 255 / 100);
  pinMode(pinDir, OUTPUT);
  digitalWrite(pinDir, dir > 0 ? HIGH : LOW);
  analogWrite(pinPwm, dir == 0 ? 0 : duty);
}`
        : `void fab_motor(int in1, int in2, int dir, double speed) {
  if (speed < 0) { speed = -speed; dir = -dir; }
  int duty = (int)(constrain(speed, 0.0, 100.0) * 255 / 100);
  if (dir == 0 || duty == 0) { analogWrite(in1, 0); analogWrite(in2, 0); }
  else if (dir > 0) { analogWrite(in1, duty); analogWrite(in2, 0); }
  else { analogWrite(in1, 0); analogWrite(in2, duty); }
}`,
  },
  servo: {
    code: (board) => `uint64_t fab_servo_on = 0;
void fab_servo_us(int pin, uint32_t us) {
  if (!(fab_servo_on & (1ULL << pin))) { ledcAttach(pin, 50, 14); fab_servo_on |= (1ULL << pin); }
  ledcWrite(pin, us * 16383UL / 20000UL);
}
// Giống Servo.write(angle) của Arduino: 0..180° ↔ ${SERVO_MIN_US}..${SERVO_MAX_US}µs
void fab_servo(int pin, double angle) { fab_servo_us(pin, ${SERVO_MIN_US} + (uint32_t)(constrain(angle, 0.0, 180.0) * ${SERVO_MAX_US - SERVO_MIN_US} / 180)); }
// Hãm bằng xung đứng yên (${s360(board).center}µs) rồi ngắt xung
void fab_servo_stop(int pin) {
  if (!(fab_servo_on & (1ULL << pin))) return;
  fab_servo_us(pin, ${s360(board).center});
  delay(${SERVO_BRAKE_MS});
  ledcDetach(pin);
  fab_servo_on &= ~(1ULL << pin);
  pinMode(pin, OUTPUT);
  digitalWrite(pin, LOW);
}
// Servo quay liên tục (360°): -100..100 %; 0 = dừng
void fab_servo360(int pin, double speed) {
  speed = constrain(speed, -100.0, 100.0);
  if (speed == 0) fab_servo_stop(pin);
  else fab_servo_us(pin, (uint32_t)(${s360(board).center} + speed * ${s360(board).span / 100}));
}
// Ước lượng theo thời gian: quay hết tốc độ được khoảng ${s360(board).degPerSec}°/giây
void fab_servo360_turn(int pin, double deg) {
  if (deg == 0) return;
  fab_servo_us(pin, deg > 0 ? ${SERVO_MAX_US} : ${SERVO_MIN_US});
  delay((unsigned long)(fabs(deg) * 1000.0 / ${s360(board).degPerSec}));
  fab_servo_stop(pin);
}`,
  },
  rgb: {
    code: `void fab_rgb(int pin, double r, double g, double b) {
  rgbLedWrite(pin, (uint8_t)constrain(r, 0.0, 255.0), (uint8_t)constrain(g, 0.0, 255.0), (uint8_t)constrain(b, 0.0, 255.0));
}`,
  },
  ultrasonic: {
    code: `double fab_ultrasonic(int trig, int echo) {
  pinMode(trig, OUTPUT);
  pinMode(echo, INPUT);
  digitalWrite(trig, LOW); delayMicroseconds(2);
  digitalWrite(trig, HIGH); delayMicroseconds(10);
  digitalWrite(trig, LOW);
  unsigned long d = pulseIn(echo, HIGH, 30000);
  return d == 0 ? 999 : d / 58.0;  // 999 = không có vật cản
}`,
  },
  touch: {
    code: `double fab_touch(int pin) { return touchRead(pin); }`,
  },
  random: {
    code: `double fab_random(double a, double b) {
  double lo = a < b ? a : b, hi = a < b ? b : a;
  if (lo == (long)lo && hi == (long)hi) return (double)random((long)lo, (long)hi + 1);
  return lo + (hi - lo) * (random(0, 1000001) / 1000000.0);
}`,
  },
  mod: {
    code: `double fab_mod(double a, double b) {
  double r = fmod(a, b);
  if (r != 0 && ((r < 0) != (b < 0))) r += b;
  return r;
}`,
  },
}

/** Mở rộng danh sách helper theo phụ thuộc, giữ thứ tự khai báo trong bảng. */
export function resolveHelpers(table, used, board) {
  const all = new Set()
  const visit = (name) => {
    if (all.has(name) || !table[name]) return
    for (const d of table[name].deps || []) visit(d)
    all.add(name)
  }
  for (const name of used) visit(name)
  const ordered = Object.keys(table).filter((n) => all.has(n))
  const code = ordered
    .map((n) => (typeof table[n].code === 'function' ? table[n].code(board) : table[n].code))
    .filter(Boolean)
  const imports = ordered.flatMap((n) => table[n].imports || [])
  return { code, imports }
}
