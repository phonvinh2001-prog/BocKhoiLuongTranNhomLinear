# Alu Master: bóc khối lượng trần nhôm linear

Web app chạy hoàn toàn trên trình duyệt (JavaScript module, không cần build). Mục tiêu số 1: **số lượng đặt hàng chính xác**. Trả lời và viết giao diện bằng tiếng Việt.

## Lệnh

- `npm test`: toàn bộ kiểm tra (Node 20 trở lên). Phải đạt hết trước khi commit.
- `npm start`: chạy app bằng `server.mjs`, mở http://127.0.0.1:8765
- `node scripts/build-portable.mjs <đường dẫn.html>`: đóng gói thành một file HTML

Thêm file kiểm tra mới thì khai báo ở cả `package.json` và `.github/workflows/test.yml`.

## Quy tắc nghiệp vụ đã chốt với chủ dự án (không tự ý đổi)

- Bản vẽ khách chỉ lấy **biên dạng mặt bằng và hướng tấm**. Nhịp thanh, xương, ty vẽ trên đó chỉ là sơ bộ.
- Chia tấm theo bản rộng và khe của sản phẩm. P118: 118 mm, khe 0.
- Chiều dài nhôm không trừ khe hở hai đầu.
- Nhà máy cắt nhôm theo chiều dài yêu cầu, thường tối đa 7 m; dài hơn được nếu có xe chở.
- Xương 3 m/cây, bước thông thường 1 m. Ty bán theo cây 3 m.
- Thiếu dài ty thì lấy số sơ bộ, ghi rõ "SƠ BỘ", hỏi khách rồi sửa sau cùng.
- Bảng kê phải có chiều dài thanh nhôm, xương, ty treo và V góc.
- Rải thanh: n = floor((W + khe) / (bản rộng + khe)); phần hở chia đều hai bên, V góc che (26/12/2026).
- Thanh nhôm làm tròn lên 10 mm, +1 thanh dự phòng cho mỗi nhóm chiều dài; dài hơn Lmax thì chia đều (mặc định), so le hoặc theo đường chỉ định; đoạn ngắn nhất 200 mm (26/12 và 28/12/2026).
- Xương và ty cách đầu 100 mm cho mọi sản phẩm; hở cuối trên 300 mm thì bù; ty gần nhất dời về mối nối xương, nhịp ty quá 1200 mm thì thêm ty (26/12 và 28/12/2026).
- V góc cây 3 m, chồng mí 5 mm; mạch cưa 3 mm; hao hụt 3% cho xương, ty, V góc (26/12/2026).
- Phụ kiện nhỏ (nở, móc, ecu) đếm theo số điểm ty (28/12/2026).
- Quy tắc chi tiết cho M175 và trần dạng ô: Claude Doc "Quy tắc bóc khối lượng trần nhôm và kế hoạch công cụ bóc nhanh" (28/12/2026), chưa có trong code.

## Quy tắc đang dùng trong code, chủ dự án chưa xác nhận riêng

- Khấc/cột hẹp dưới 300 mm không sinh xương, chỉ cảnh báo.
- Cạnh lõm không có xương trong 300 mm thì thêm xương cục bộ cách cạnh 100 mm.
- Xương, ty, V góc: dự phòng % tính một lần trên tổng dài, mua bằng cây dài nhất. Ty ren không trừ mạch cắt.
- Nhiều phòng: gộp cắt chung theo sản phẩm, màu, quy cách.
- Hệ số phụ kiện theo bộ sản phẩm là số mẫu, chưa đối chiếu catalogue.

## Bản đồ code

| File | Việc |
|---|---|
| `js/Engine.js` | Trạng thái, rải thanh/xương/ty, `calculateBOQData`, lưu và xuất |
| `js/OrderPlan.js` | Phiếu đặt hàng, gộp cắt cả dự án |
| `js/QuantityRules.js`, `QuantityGeometry.js`, `PlanGeometry.js` | Quy tắc chia, cắt cây, hình học |
| `js/PanelPurchase.js`, `GopCuttingOptimizer.js` | Phôi nhôm, tối ưu ghép |
| `js/OutlineDetect.js`, `OutlineScale.js`, `OutlineReader.js`, `PdfLines.js` | Nhận biên, tỷ lệ, đọc số, nét PDF |
| `js/OutlineController.js` | Thao tác nhận biên và sửa biên |
| `js/DrawingInput.js`, `DxfInput.js`, `DxfDetect.js` | Nhập ảnh, PDF, DXF; nhận biên DXF |
| `js/CadController.js`, `PlanController.js` | Lệnh vẽ, vùng, hoàn tác |
| `js/WorkspaceUI.js` | Bảng kết quả, bố cục |
| `js/QuickPlan.js`, `QuickPlanUI.js`, `MobileLayout.js` | Nhập mặt bằng theo cạnh, bố cục điện thoại |

Chi tiết: `docs/QS20.md`, `docs/QS21.md`.

## Khi sửa

- Đổi cách tính: tăng `js/CalculationVersion.js` để phòng đã lưu phải tính lại, thêm kiểm tra, ghi `CHANGELOG.md`.
- `tests/sample-p118.test.mjs` là mặt bằng chuẩn, `tests/order-plan.test.mjs` có đối chứng độc lập. Không sửa số mong đợi chỉ để kiểm tra đạt.
- Thiếu dữ liệu thì cảnh báo, không im lặng ra số.
- Repo công khai: không đưa bản vẽ, báo giá hay thông tin khách vào.
- Làm trên nhánh riêng, không đẩy thẳng `main`. Làm từng bước, chờ xác nhận rồi mới sang bước sau.

## Việc tiếp theo

1. Đối chiếu với 2–3 công trình đã đặt hàng thật.
2. Bản vẽ A3 (PDF và DXF) có mã thanh khớp phiếu đặt hàng.
3. Báo giá theo đơn giá m²/cây, VAT, phụ thu.
4. Nhập: nắn ảnh nghiêng, góc rải bất kỳ (phòng xiên trong DXF đã nhận được biên).
