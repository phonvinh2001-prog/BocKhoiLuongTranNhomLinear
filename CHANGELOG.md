# Changelog

All notable changes to this project will be documented in this file.

## [Unreleased]

## [22.0.0] - 2026-12-28

### Changed

- Gộp nhánh QS19–QS21 với nhánh v18.6–v18.8 thành một bản.
- Xương/ty cách đầu 100 mm cho mọi sản phẩm; rải thanh theo n = floor((W + khe) / bước), phần hở hai bên do V góc che.
- Thanh nhôm làm tròn lên 10 mm và +1 thanh dự phòng cho mỗi nhóm chiều dài trong phiếu đặt hàng.
- V góc chồng mí 5 mm tại mối nối; mạch cưa xương và V góc 3 mm.
- Thiếu dài ty thì dùng số tạm 1000 mm, ghi SƠ BỘ.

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

## [18.8.0] - 2026-12-26

### Fixed

- Điện thoại: chạm ô số chọn sẵn giá trị cũ; bảng khối lượng không cần vuốt ngang để thấy cột Số lượng.

## [18.7.0] - 2026-12-26

### Added

- Nhập mặt bằng theo cạnh (`js/QuickPlan.js`, `js/QuickPlanUI.js`) cho điện thoại, không cần lệnh CAD.
- Bố cục điện thoại và kéo/chụm bản vẽ (`js/MobileLayout.js`, `css/mobile.css`).
- `tests/quick-plan.test.mjs`.

### Fixed

- Tab Đặt mua hiện dòng đặt sản xuất thanh.

## [18.6.0] - 2026-12-26

### Changed

- Quy tắc bóc khối lượng theo tham số chốt 26/12/2026: biên 100 mm, mạch cưa 3 mm, Lmax 7 m, chia đều mặc định, rải thanh chia đều phần hở hai bên, không trừ khe tường, ty dời về mối nối xương, làm tròn thanh 10 mm + 1 dự phòng mỗi nhóm, V góc chồng mí 5 mm, ty số tạm 1000 mm khi thiếu cao độ.

### Added

- `tests/spec-26-12.test.mjs`: hai ví dụ số của bản đặc tả làm test hồi quy.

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
