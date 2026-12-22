# Logo Fabrika cho phần mềm nạp code (16/12/2026)

Dùng giống hệt Fabrika OPS: biểu tượng Fabbit trên ô cam + chữ "fabrika" đúng nét logo.

## Thay ở đâu, dùng file nào

| Vị trí trong phần mềm | File |
|---|---|
| Góc trái header xanh (thay cụm "icon robot + chữ Fabrika") | `1-logo-header/fabrika-header-nen-xanh.svg` (chữ trắng) |
| Header / màn hình nền sáng | `1-logo-header/fabrika-header-nen-sang.svg` (chữ mực) |
| Chỉ cần chữ, tự đổi màu theo CSS (`currentColor`) | `1-logo-header/fabrika-wordmark.svg` |
| Icon ứng dụng Windows (exe, thanh tiêu đề, taskbar, shortcut) | `2-icon-ung-dung/fabrika.ico` (16, 24, 32, 48, 64, 128, 256 px) |
| Icon ứng dụng macOS | `2-icon-ung-dung/fabrika.icns` |
| Framework cần PNG (Electron/Tauri/Qt, Linux) | `2-icon-ung-dung/png/fabrika-icon-<cỡ>.png` |
| Màn hình giới thiệu / About, chỗ rộng ≥ 120 px (không bắt buộc) | `3-logo-day-du/` (logo biển nghiêng đầy đủ) |

Ưu tiên SVG. Nếu framework không đọc SVG, dùng PNG theo chiều cao hiển thị: `-h32` (màn hình thường), `-h64` (2x), `-h96` (3x).

## Kích thước trong header (theo Fabrika OPS)

- Header cao 46 px như hiện tại: cụm logo cao **32 px** (rộng khoảng 115 px), căn giữa dọc, cách mép trái 14 px. Giữ dải phân cách và chữ "ESP32-S3" bên phải.
- Nếu tự dựng: ô icon 32 × 32 px, khoảng cách 10 px, chữ "fabrika" cao 17 px.
- Xem `xem-truoc-header.png` (trên: hiện tại, dưới: mới).

## Quy tắc

- Không gõ chữ "Fabrika" bằng font, luôn dùng file. Không kéo giãn, đổ bóng, đổi màu icon.
- Chữ chỉ dùng trắng (nền xanh / tối) hoặc mực `#1E1B2E` (nền sáng).

## Mã màu

| Tên | Mã | Dùng cho |
|---|---|---|
| Cam Fabrika | `#FF4D1A` | nền ô icon |
| Mực (ink) | `#1E1B2E` | mắt thỏ, chữ trên nền sáng |
| Trắng | `#FFFFFF` | thỏ, chữ trên nền xanh |
| Kem (cream) | `#FFF6EC` | chữ trên biển logo đầy đủ |
