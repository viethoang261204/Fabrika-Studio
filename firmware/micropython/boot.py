# boot.py – Fabrika: bật Bluetooth LE để Fabrika IDE kết nối không dây.
try:
    import fabrika_ble

    print("Fabrika BLE:", fabrika_ble.start())
except Exception as e:
    print("Fabrika BLE lỗi:", e)
