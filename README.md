# ALU-MASTER STUDIO

## v22.0 — gộp hai nhánh (giai đoạn 0)

Gộp nhánh QS19–QS21 (thư viện sản phẩm, nhận biên ảnh/PDF/DXF, phiếu đặt hàng gộp) với nhánh v18.6–v18.8 (quy tắc chốt 26/12, giao diện điện thoại, nhập cạnh). Quy tắc chốt thêm ngày 28/12/2026:

- Xương và ty cách đầu 100 mm cho mọi sản phẩm (trước đây nhánh QS dùng 150 mm).
- Thanh nhôm: làm tròn lên 10 mm, +1 thanh dự phòng cho mỗi nhóm chiều dài (thay cho dự phòng một lần trên tổng dài). Xương, ty, V góc vẫn cộng hao hụt % một lần.
- Phụ kiện nhỏ (nở, móc, ecu) đếm theo số điểm ty. Ty ren bán cây 3 m.
- Rải thanh theo n = floor((W + khe) / bước); phần hở chia đều hai bên cho V góc che, không thêm thanh xẻ.


## QS21 — nhận biên tự động, phiếu đặt hàng gộp

Thả ảnh/PDF/DXF vào khung vẽ, bấm giữa phòng, Enter. Xem [cách dùng, quy tắc đặt hàng và giới hạn](docs/QS21.md).

## QS20 — bảng kê theo từng chiều dài

Xem [quy tắc và mặt bằng kiểm tra P118](docs/QS20.md).

## QS19.1 — bản nghiệm thu

v19.1 sửa thông tin mẫu trực tiếp trong form, cập nhật đúng mẫu, giữ mẫu khác và gộp JSON; xem [hướng dẫn sửa mẫu](docs/EDIT-PRESET-v19.1.md).

QS19 bổ sung gộp phôi tấm từ GopKichThuoc, bộ mã/quy tắc JSON và sửa các lỗi audit đã có ca kiểm tra. Xem [phạm vi nghiệm thu và giới hạn QS19](docs/QS19.md). Chưa xác nhận quy cách sản phẩm thực hay gia công tại xưởng.

v18.5.1 bỏ lựa chọn Hình mẫu/Vẽ tự do và lệnh trùng khỏi cột phải; cột phải tập trung thông số trần. Nhập bản vẽ, tạo lỗ và chỉnh nối đặt trong khung vẽ. Xem [ghi chú cột thông số](docs/INSPECTOR-v18.5.1.md). Thay đổi này chỉ sắp xếp giao diện, chưa sửa các lỗi thuật toán phát hiện trong audit v18.5.

## v18.8 — sửa hai chỗ khó dùng trên điện thoại

- Chạm vào ô số thì số cũ được chọn sẵn, gõ số mới sẽ thay thế (trước đây bị dính thành 90006000).
- Bảng khối lượng vừa màn hình điện thoại: ẩn cột Khu vực, Tổng dài, Chế độ; cột Số lượng luôn thấy, không phải vuốt ngang.

## v18.7 — dùng trên điện thoại

- Nhập mặt bằng theo cạnh, không cần lệnh CAD: tab **Nhập cạnh**, mỗi cạnh chọn hướng (→ ↓ ← ↑) và gõ chiều dài (mm, hoặc 6m, 450cm). Có mẫu chữ nhật và chữ L, xem trước hình ngay, cạnh cuối còn hở thì tự khép, cạnh cắt nhau bị báo lỗi. Tùy chọn gán V góc cho mọi cạnh.
- Màn hình hẹp (≤ 650 px): mỗi lúc một màn hình, chuyển bằng thanh dưới (Nhập liệu, Bản vẽ, Khối lượng, Khu vực); ô nhập lớn, chữ 16 px; một ngón kéo, hai ngón chụm để xem bản vẽ.
- Tab Đặt mua hiện dòng đặt sản xuất thanh (+1 dự phòng).

## v18.6 — logic tính đã chốt (26/12/2026)

Bộ máy tính theo đúng các tham số đã chốt trong bản đặc tả logic trần linear:

- Rải thanh: n = floor((W + khe) / bước rải), phần hở chia đều hai bên cho V góc che, không thêm dãy vượt tường; không trừ khe tường khỏi chiều dài thanh.
- Chia thanh dài hơn Lmax (mặc định 7 m): chia đều là mặc định, vẫn có so le và nối thủ công; đoạn dưới 200 mm bị cảnh báo.
- Đặt thanh: làm tròn lên 10 mm, gom theo chiều dài, +1 thanh dự phòng mỗi nhóm.
- Xương/ty: biên 100 mm, hở cuối trên 300 mm thì thêm 1 cây; ty gần nhất dời về mối nối xương (không thêm ty), nhịp ty quá 1200 mm thì thêm ty giữa và cảnh báo.
- Ty: mỗi cây 3 m cắt 3 ty 1000 mm (ty cuối ngắn hơn đúng mạch cưa); thiếu cao độ thì dùng số tạm 1000 mm và gắn cảnh báo.
- V góc: cây 3 m, chồng mí 5 mm tại mối nối; mạch cưa 3 mm; hao hụt 3% cho xương, ty, V góc.

Hai ví dụ số trong đặc tả là test hồi quy: `tests/spec-26-12.test.mjs`.

## Bản nâng cấp v18.5 — ứng viên kiểm tra

Giao diện: khu vực bên trái, bản vẽ trung tâm, thuộc tính bên phải và QS bên dưới; lớp vật tư bật/tắt độc lập, bảng Lắp đặt/Cắt cây/Đặt mua/Cảnh báo, tìm vật tư và menu xuất tập trung. Xem [ghi chú giao diện](docs/UI-v18.1.md).

Chạy `node server.mjs`, mở `http://127.0.0.1:8765`. Kiểm thử: `npm test`. Node >=20, không cần cài dependency.

Đã sửa kết quả CSV/lưu–mở, quy tắc xương/ty 150 mm và ngưỡng bù >300 mm; thêm cao độ ty, bảng cắt cây, Excel và DXF xuất. Xem [phạm vi và giới hạn v18](docs/RELEASE-v18.md). v18.2 bổ sung nhập thông số có đơn vị, PL/REC/C, F8, OSNAP, DIM/DIST, nhập DXF ASCII và nền PDF/ảnh có hiệu chuẩn. Xem [hướng dẫn CAD và giới hạn](docs/CAD-v18.2.md). v18.3 thêm nhiều vùng trên cùng mặt bằng, lỗ đa giác/chữ nhật/tròn và trừ tấm/xương/ty theo từng lỗ. Xem [hướng dẫn nhiều vùng và lỗ](docs/PLAN-v18.3.md). v18.4 sửa đổi vùng sinh bản sao, bổ sung SELECT/MOVE một hoặc nhiều vùng, kiểm tra chồng và ô bán kính lỗ tròn. Xem [hướng dẫn SELECT/MOVE](docs/SELECT-MOVE-v18.4.md). v18.5 ổn định trạng thái nút, Hoàn tất/Hủy, đổi công cụ/đổi vùng, Ctrl+Z/Y và giảm tính/lưu lặp. Xem [hướng dẫn thao tác v18.5](docs/INTERACTION-v18.5.md). Hướng rải tùy ý, gia cường tự động và backend mới vẫn nằm trong lộ trình.

**Công cụ bóc khối lượng trần nhôm chuyên nghiệp.**

Ứng dụng web giúp kỹ sư bóc tách khối lượng, lập bảng kê vật tư (BOQ) và sơ đồ cắt tấm cho các hệ trần nhôm linear một cách nhanh chóng và chính xác.

## Tính năng chính

- 📐 **Vẽ mặt bằng**: Nhập tọa độ hoặc vẽ trực tiếp trên canvas.
- 🧮 **Tính toán tự động**: Tối ưu hóa sơ đồ cắt tấm, tính toán số lượng xương, điểm treo và phụ kiện.
- 💾 **Lưu trữ thông minh**:
  - Tự động lưu trạng thái làm việc vào LocalStorage.
  - Xuất/Nhập dự án dưới định dạng file `.json`.
- 📊 **Xuất báo cáo**:
  - Xuất bảng kê (BOQ) chi tiết cho từng phòng.
  - Tổng hợp khối lượng cho toàn bộ dự án ra file Excel (CSV).

## Công nghệ sử dụng

- **Frontend**: HTML5, CSS3 (Vanilla), JavaScript (ES6 Modules).
- **Icons**: Lucide Icons.
- **Persistence**: Browser LocalStorage.

## Hướng dẫn cài đặt & Sử dụng

1. **Clone repo**: `git clone https://github.com/phonvinh2001-prog/BocKhoiLuongTranNhomLinear.git`
2. **Mở ứng dụng**: Chạy `node server.mjs` rồi mở `http://127.0.0.1:8765`; hoặc sử dụng Live Server. Bản mã nguồn ES Modules cần HTTP server.
3. **Sử dụng**:
   - Nhập tham số kỹ thuật (bản rộng tấm, bước xương, hệ số hao hụt...).
   - Vẽ mặt bằng phòng.
   - Nhấn **TÍNH TOÁN** để xem kết quả.
   - Nhấn **XUẤT QS** để xem bảng khối lượng và xuất file Excel.

## Cấu trúc thư mục

- `/js`: Chứa logic xử lý (Engine, Rendering, Utils).
- `/css`: Chứa mã nguồn giao diện.
- `/.brain`: Chứa bộ nhớ ngữ cảnh của AI (AWF).
- `/docs`: Tài liệu hướng dẫn và kế hoạch phát triển.

---

_Phát triển bởi ALU-MASTER Team._

