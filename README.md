<p align="center"><img src="brand-assets/3-logo-day-du/fabrika-logo-primary-h160.png" alt="Fabrika" height="120"></p>

# FabrikaStudio

**Made by VietHoang**

## Tải về

Vào [Releases](https://github.com/viethoang261204/Fabrika-Studio/releases) để tải bản mới nhất:

- **Windows**: `FabrikaStudio-Setup-x.y.z.exe`
- **macOS**: `FabrikaStudio-x.y.z-arm64.dmg` (Mac chip M) hoặc `FabrikaStudio-x.y.z-x64.dmg` (Mac Intel). Ứng dụng chưa ký số, lần đầu mở hãy chuột phải vào app → **Open**.

Không cần cài Python: bộ cài đã kèm sẵn **esptool** (công cụ nạp firmware). Nếu thiếu, app tự tải về ở lần mở đầu tiên. Để nạp C cần `arduino-cli` có core `esp32:esp32`.


Nền tảng lập trình của Fabrika cho mạch **ESP32-S3**: **Khối lệnh** (dựa trên `scratch-blocks` của Scratch), **Python** (MicroPython) và **C** (Arduino), kết nối qua **USB** hoặc **Bluetooth LE**.

## Chạy ứng dụng

```bash
npm install
npm run setup   # tải arduino-cli + core ESP32 (để nạp C) và firmware MicroPython – chỉ cần 1 lần
npm start       # build giao diện rồi mở ứng dụng
npm test        # kiểm thử bộ sinh mã
npm run dist:win  # tạo bộ cài Windows trong release/
npm run dist:mac  # tạo file .dmg (phải chạy trên máy Mac)
```

## Cách dùng

| Việc | Cách làm |
|---|---|
| Kết nối | Chọn cổng (vd. `COM20 – ESP32 USB`) hoặc **Bluetooth LE…** rồi bấm **Kết nối** |
| Cài firmware lần đầu | Bấm **Firmware** (cần cáp USB): xoá mạch, cài MicroPython + BLE Fabrika |
| Chạy thử | **Chạy** (F5): Python chạy ngay trên RAM; C được biên dịch rồi nạp qua USB |
| Nạp cố định | **Nạp**: Python ghi thành `main.py`, C nạp vào flash; mạch tự chạy khi bật nguồn |
| Đổi chân cắm | Nút **⚙ Cấu hình mạch**: chân của M1–M4 và S1–S6, kiểu mạch motor, LED RGB |

### Khối lệnh riêng của Fabrika
- **Motor**: `motor [M1▾] quay [tiến/lùi▾] tốc độ (100) %`, kèm "trong … giây", dừng motor, dừng tất cả.
- **Cảm biến**: analog, digital, nút nhấn, siêu âm (trig/echo), cảm ứng chạm, thời gian. Ô cổng chọn được **S1–S6** hoặc **✎ Nhập số chân…** để gõ số GPIO bất kỳ.
- **Chân I/O**: đặt mức cao/thấp, PWM %, servo, đèn RGB trên mạch.
- **Serial**: in ra màn hình.

Khối lệnh dịch được sang **Python** hoặc **C**: chọn ở ô "Mã tạo ra", hoặc bấm **Sửa mã** để mở mã đó trong trình soạn thảo.

## Lưu ý phần cứng

- Mạch đã nhận diện: ESP32-S3 (QFN56) rev 0.2, flash 16 MB, PSRAM 8 MB (octal), nạp qua USB-Serial/JTAG (`VID 303A`).
- ESP32-S3 **chỉ có Bluetooth LE**. Ứng dụng dùng dịch vụ Nordic UART; mạch phát tên `Fabrika-XXXX` sau khi cài firmware.
- Qua Bluetooth chạy và nạp được **Python/Khối lệnh dạng Python**. Chương trình **C** phải nạp qua **cáp USB**. Nạp C sẽ ghi đè MicroPython; muốn quay lại Python thì bấm **Firmware**.
- Chân mặc định (sửa được): M1 = 4/5, M2 = 6/7, M3 = 15/16, M4 = 17/18; S1–S6 = 1, 2, 8, 9, 10, 14; LED RGB = 48.

## Cấu trúc

```
electron/        tiến trình chính: cổng serial, chọn thiết bị BLE, arduino-cli, esptool
src/blocks/      khối lệnh Fabrika, toolbox, icon danh mục
src/gen/         sinh mã Python / C từ khối lệnh
src/device/      kết nối USB/BLE, giao thức raw REPL của MicroPython
firmware/        boot.py + fabrika_ble.py (REPL qua Bluetooth LE) cài lên mạch
scripts/         setup-toolchain.mjs
```

Giao diện: Tailwind CSS + daisyUI (theme `fabrika`), icon Lucide, font Nunito, canvas-confetti.

## Phát hành phiên bản mới

1. Sửa `version` trong `package.json` (vd. `1.0.1`).
2. `git commit -am "v1.0.1" && git tag v1.0.1 && git push origin main v1.0.1`
3. GitHub Actions tự build bản Windows + macOS và đăng lên Releases.

---

Made by VietHoang
