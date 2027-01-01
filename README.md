<p align="center"><img src="brand-assets/3-logo-day-du/fabrika-logo-primary-h160.png" alt="Fabrika" height="120"></p>

<h1 align="center">FabrikaStudio</h1>

<p align="center">
  Lập trình mạch <b>ESP32-S3</b> của Fabrika bằng <b>khối lệnh kéo thả</b>, <b>Python</b> hoặc <b>C</b>.<br>
  Dùng trên máy tính Windows, macOS và cả điện thoại, máy tính bảng.
</p>

<p align="center">
  <a href="https://github.com/viethoang261204/Fabrika-Studio/releases"><b>⬇ Tải cho máy tính</b></a> ·
  <a href="https://viethoang261204.github.io/Fabrika-Studio/"><b>📱 Mở bản web cho điện thoại / iPad</b></a>
</p>

<p align="center"><img src="docs/images/desktop.png" alt="FabrikaStudio trên máy tính" width="900"></p>

## FabrikaStudio làm được gì

- **Ba cách lập trình trong một app**: ghép khối kiểu Scratch cho người mới, Python (MicroPython) khi đã quen, C (Arduino) khi cần chương trình chạy nhanh. Khối lệnh chuyển được sang Python hoặc C, bấm **Sửa mã** để xem và sửa tiếp.
- **Không cần dây**: kết nối mạch qua **Bluetooth** để chạy và nạp chương trình, hoặc cắm **cáp USB**.
- **Chạy thử và nạp vào mạch**: **Chạy** để thử ngay; **Nạp vào mạch** để chương trình tự chạy mỗi lần bật nguồn, kể cả khi đã rút cáp. Bấm **Dừng** là dừng hẳn, motor và servo đều tắt.
- **Khối lệnh riêng cho bộ kit Fabrika**: motor, servo 180° và servo 360°, cảm biến, nút nhấn, siêu âm, đèn RGB trên mạch.
- **Thấy ngay mạch đang làm gì**: hình mạch, tên chip và trạng thái kết nối, cùng ô **Serial** để đọc kết quả và gõ lệnh Python trực tiếp.
- **Cài firmware một lần bấm**: nút **Firmware** cài MicroPython và Bluetooth của Fabrika lên mạch mới.
- **Đổi chân cắm dễ dàng**: **⚙ Cấu hình mạch** liệt kê các cổng M1–M4, S1–S6 và đèn RGB để đổi sang chân GPIO khác.

## Trên điện thoại và iPad

<p align="center"><img src="docs/images/phone.png" alt="FabrikaStudio trên điện thoại" width="760"></p>

Bản web giữ nguyên giao diện của app máy tính. Trên điện thoại các phần được chia thành tab **Lập trình / Mạch / Serial / Dự án**; bấm một nhóm khối thì khay khối trượt lên từ dưới. Nút Chạy, Dừng và **Nạp vào mạch** luôn nằm sát ngón tay.

| Thiết bị | Cách mở |
|---|---|
| Android | Mở [bản web](https://viethoang261204.github.io/Fabrika-Studio/) bằng **Chrome**. Có thể chọn *Thêm vào màn hình chính* để dùng như một app. |
| iPad / iPhone | Safari chưa hỗ trợ Bluetooth trên web, hãy mở bằng trình duyệt **Bluefy** (miễn phí trên App Store). |

Trên điện thoại, máy tính bảng:
- Chạy được **khối lệnh và Python** qua Bluetooth.
- Chế độ **C** và nút **Firmware** cần dùng app trên máy tính. Mạch chỉ cần cài firmware một lần.

## Tải về cho máy tính

Vào [Releases](https://github.com/viethoang261204/Fabrika-Studio/releases) để tải bản mới nhất:

- **Windows**: `FabrikaStudio-Setup-x.y.z.exe`
- **macOS**: `FabrikaStudio-x.y.z-arm64.dmg` (Mac chip M) hoặc `FabrikaStudio-x.y.z-x64.dmg` (Mac Intel). App chưa ký số, lần đầu mở hãy chuột phải vào app → **Open**.

Không cần cài Python: bộ cài đã kèm sẵn **esptool** để cài firmware. Tệp dự án `.fabrika` có icon riêng, bấm đúp là mở trong FabrikaStudio. Muốn nạp chương trình C thì cần thêm `arduino-cli` với core `esp32:esp32`.

## Bắt đầu trong 3 bước

1. **Kết nối**: cắm cáp USB, chọn cổng rồi bấm **Kết nối**; hoặc bấm nút **Bluetooth** và chọn mạch `Fabrika-XXXX`.
2. **Cài firmware** (chỉ lần đầu, cần cáp USB): bấm **Firmware**, chờ cài xong.
3. **Lập trình**: kéo khối vào vùng lập trình, bấm **Chạy** để thử, rồi **Nạp vào mạch** để lưu hẳn vào mạch.

## Khối lệnh của Fabrika

- **Motor**: `motor [M1▾] quay [tiến/lùi▾] tốc độ (100) %`, quay trong … giây, dừng motor, dừng tất cả.
- **Servo**: xoay servo tới góc; servo 360° quay theo tốc độ, quay trong … giây, quay một góc, dừng servo.
- **Cảm biến**: analog, digital, nút nhấn, siêu âm, cảm ứng chạm, thời gian. Ô cổng chọn được **S1–S6** hoặc **✎ Nhập số chân…** để dùng GPIO bất kỳ.
- **Chân I/O**: đặt mức cao/thấp, PWM %, đèn RGB trên mạch.
- **Serial**: in ra màn hình.

## Lưu ý phần cứng

- Mạch ESP32-S3: flash 16 MB, PSRAM 8 MB. ESP32-S3 **chỉ có Bluetooth LE**; sau khi cài firmware mạch phát tên `Fabrika-XXXX`.
- Qua Bluetooth chạy và nạp được **khối lệnh và Python**. Chương trình **C** phải nạp qua **cáp USB**, và sẽ ghi đè MicroPython; muốn quay lại Python thì bấm **Firmware**.
- Chân mặc định (đổi được trong Cấu hình mạch): M1 = 4/5, M2 = 6/7, M3 = 15/16, M4 = 17/18; S1–S6 = 1, 2, 8, 9, 10, 14; LED RGB = 48.
- Servo cắm vào cổng S: dây nâu/đen vào GND, đỏ vào 5V, cam/vàng vào chân tín hiệu.

## Dành cho người phát triển

```bash
npm install
npm run setup     # tải arduino-cli + core ESP32 (để nạp C) và firmware MicroPython – chỉ cần 1 lần
npm start         # build giao diện rồi mở app
npm run watch     # tự build lại và mở lại app mỗi khi sửa code
npm run web       # chạy bản web trong mạng nội bộ (Bluetooth cần HTTPS nên chỉ xem được giao diện)
npm test          # kiểm thử bộ sinh mã
npm run dist:win  # tạo bộ cài Windows trong release/
npm run dist:mac  # tạo file .dmg (chạy trên máy Mac)
```

```
electron/        tiến trình chính: cổng serial, chọn thiết bị Bluetooth, arduino-cli, esptool
src/blocks/      khối lệnh Fabrika, toolbox, icon danh mục
src/gen/         sinh mã Python / C từ khối lệnh
src/device/      kết nối USB/Bluetooth, giao thức raw REPL của MicroPython
src/platform/    web.js: thay cho Electron khi chạy trong trình duyệt (Web Serial, Web Bluetooth)
src/phone.js     giao diện điện thoại: tab, dải nhóm khối, khay khối trượt lên
firmware/        boot.py + fabrika_ble.py (REPL qua Bluetooth LE) cài lên mạch
scripts/         tải công cụ, chế độ watch
```

Giao diện dùng `scratch-blocks`, Tailwind CSS + daisyUI, icon Lucide, font Nunito và CodeMirror.

### Phát hành

- **Bản máy tính**: sửa `version` trong `package.json`, rồi `git tag vX.Y.Z && git push origin main vX.Y.Z`. GitHub Actions tự build Windows + macOS và đăng lên Releases.
- **Bản web**: mỗi lần đẩy lên `main`, GitHub Actions tự build và đăng lên GitHub Pages.

---

<p align="center">Made by VietHoang</p>
