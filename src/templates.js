// Chương trình mẫu khi tạo dự án mới.

const num = (name, v, type = 'math_number') =>
  `<value name="${name}"><shadow type="${type}"><field name="NUM">${v}</field></shadow></value>`

export const DEFAULT_BLOCKS = `<xml xmlns="http://www.w3.org/1999/xhtml">
  <block type="fabrika_start" x="60" y="60">
    <next>
      <block type="fabrika_print">
        <value name="TEXT"><shadow type="text"><field name="TEXT">Xin chào Fabrika!</field></shadow></value>
        <next>
          <block type="control_forever">
            <statement name="SUBSTACK">
              <block type="fabrika_rgb_led">${num('R', 0)}${num('G', 40)}${num('B', 120)}
                <next>
                  <block type="control_wait">${num('DURATION', 0.5, 'math_positive_number')}
                    <next>
                      <block type="fabrika_rgb_led">${num('R', 0)}${num('G', 0)}${num('B', 0)}
                        <next>
                          <block type="control_wait">${num('DURATION', 0.5, 'math_positive_number')}</block>
                        </next>
                      </block>
                    </next>
                  </block>
                </next>
              </block>
            </statement>
          </block>
        </next>
      </block>
    </next>
  </block>
</xml>`

export const DEFAULT_PYTHON = `# Fabrika – Python (MicroPython) cho ESP32-S3
from machine import Pin
import neopixel
import time

led = neopixel.NeoPixel(Pin(48), 1)  # LED RGB trên mạch
print("Xin chào Fabrika!")

while True:
    led[0] = (0, 40, 120)
    led.write()
    time.sleep(0.5)
    led[0] = (0, 0, 0)
    led.write()
    time.sleep(0.5)
`

export const DEFAULT_C = `// Fabrika – C (Arduino) cho ESP32-S3
#include <Arduino.h>

const int RGB_PIN = 48;  // LED RGB trên mạch

void setup() {
  Serial.begin(115200);
  Serial.println("Xin chào Fabrika!");
}

void loop() {
  rgbLedWrite(RGB_PIN, 0, 40, 120);
  delay(500);
  rgbLedWrite(RGB_PIN, 0, 0, 0);
  delay(500);
}
`
