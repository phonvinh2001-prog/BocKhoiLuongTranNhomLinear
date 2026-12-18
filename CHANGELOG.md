# Changelog

All notable changes to this project will be documented in this file.

## [Unreleased]

## [21.3.0] - 2026-12-18

### Added

- Thao tác kiểu AutoCAD, không đổi cách tính khối lượng:
  - Dòng lệnh: Space = Enter; Enter, Space hoặc chuột phải khi rảnh lặp lệnh vừa dùng; ↑ ↓ duyệt 50 lệnh gần nhất; gõ chữ đầu hiện gợi ý lệnh; F2 mở lịch sử lệnh.
  - Nhập phép tính ở dòng lệnh và ô thông số: `3000+150`, `(6000-200)/2`, `@3000+150<90`.
  - Nhập động (F12): ô chiều dài và góc cạnh con trỏ; gõ số rồi Tab để khóa chiều dài, gõ góc rồi Enter.
  - Polar (F10, gia số 15/30/45/90°) và dóng điểm (F11, dừng chuột trên điểm bắt để lấy mốc).
  - Ký hiệu bắt điểm riêng từng loại kèm nhãn; Tab đổi giữa các điểm bắt chồng nhau.
  - Khung chọn: kéo trái sang phải chọn vùng nằm trọn, phải sang trái chọn cả vùng chạm; tô sáng vùng dưới con trỏ; Ctrl+A chọn tất cả; Esc bỏ chọn.
  - Grip: chọn một vùng hiện ô vuông ở đỉnh và giữa cạnh; kéo để sửa biên (cạnh dời song song), gõ khoảng dời rồi Enter. Cạnh giữ loại viền.
  - Lệnh E/Delete xóa vùng hoặc lỗ đang chọn, CO chép vùng, P kéo màn hình, ZW zoom khung, nhấp đúp chuột giữa = vừa khung. M, CO, E khi chưa chọn sẽ hỏi chọn vùng.
  - Ctrl+1 (PR): bảng thuộc tính vùng đang chọn, đổi tên và loại viền từng cạnh.
  - Ô thông số: ↑ ↓ tăng giảm theo bước (Shift ×10), đơn vị hiện trong ô.

### Changed

- Rê chuột chỉ vẽ lại một lần mỗi khung hình; bắt điểm chỉ xét nét DXF gần con trỏ (chỉ mục lưới), bản vẽ lớn hết giật.
- Lệnh Viền: chọn đúng một cạnh gần nhất trong 8 px màn hình (trước là 0,2 m cố định và đổi mọi cạnh trong phạm vi, nên click gần góc đổi cả hai cạnh); chuột phải lên cạnh chọn thẳng loại viền; click trượt không còn kéo màn hình.
- Cuộn chuột zoom mượt hơn trên touchpad.
## [21.2.0] - 2026-12-18

### Fixed

- Nhập DXF: đọc tường, cột, cửa nằm trong block (kể cả block lồng nhau, xoay, co giãn, lật, MINSERT); layer 0 trong block theo layer của INSERT.
- Polyline có đoạn cong (bulge), ARC, ELLIPSE, SPLINE được chia thành đoạn thẳng thay vì bỏ cả đường.
- Đọc biên HATCH, SOLID, POLYLINE kiểu cũ trong block; bỏ khung paper space, layer đóng băng; layer tắt được ẩn sẵn.
- Bỏ giới hạn 30.000 đỉnh khi nhập (nay 400.000); bản vẽ lớn chỉ không lưu vào trình duyệt.
- Nhận biên DXF: xoay theo hướng tường khi bản vẽ đặt xiên; polyline hoặc hatch kín trùng phòng thay cho biên dò để lấy góc chính xác; cung cửa tách riêng để không lẹm biên.

## [21.1.0] - 2026-12-18

### Changed

- Mặc định đặt thanh nhôm đúng chiều dài lắp, tối đa 7 m; nhắc xác nhận xe chở khi dài hơn.

## [21.0.0] - 2026-12-18

### Added

- Nhận biên phòng, hướng tấm và tỷ lệ từ ảnh, PDF, DXF; sửa cạnh bằng kéo hoặc gõ chiều dài. Xem docs/QS21.md.
- Kéo thả, dán ảnh, dán tọa độ; bắt điểm vào nét ảnh/PDF; thao tác chạm trên điện thoại.
- Phiếu đặt hàng gộp cắt cả dự án, có màu và cách đặt thanh nhôm.

### Changed

- Quy tắc dự phòng, mạch cắt ty ren, khấc cột hẹp, thanh biên có khe và chia thanh dài.

## [20.0.0] - 2026-12-18

### Fixed

- Chiều dài thanh lấy theo cả bề rộng thanh thay vì đường tim: cạnh xiên và góc lõm không còn bị hụt.

### Added

- Bảng kê theo từng chiều dài cho xương, V-góc và Shadow; dòng m² thanh (dài × bản rộng).
- Trạng thái dài ty "Sơ bộ / Khách đã xác nhận", hiện trong bảng, CSV, Excel và cảnh báo.
- Mẫu P118 (118 mm, khe 0); cảnh báo khi thanh biên phải xẻ dọc.
- Chặn vẽ trên ảnh/PDF chưa chỉnh tỷ lệ.

## [2026-01-26]

### Added

- **Data Persistence**: Auto-save architecture using `localStorage`.
- `js/utils.js`: Storage helpers (`saveToStorage`, `loadFromStorage`).
- `js/Engine.js`: `saveState`, `loadState`, and `autoSave` methods.
- `js/main.js`: Auto-load state on initialization.
- **Project File Management**: Export/Load project as JSON file.
- `exportProject()`: Download all project data as `.json` file.
- `newProject()`: Create new project with confirmation dialog.
- `loadProject()`: Import project from `.json` file.
