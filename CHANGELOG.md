# Changelog

All notable changes to this project will be documented in this file.

## [Unreleased]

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
