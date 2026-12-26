# Changelog

All notable changes to this project will be documented in this file.

## [Unreleased]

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
