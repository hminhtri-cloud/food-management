# Điều hướng và dọn kho theo phạm vi — Web + Android

## Hành vi mới

- User không còn chọn Bắc/Trung/Nam, Việt/nước ngoài trong danh sách món, yêu
  thích, soạn ngày hay cài đặt khẩu vị. Request dùng `regionIds=all`, `cuisine=ALL`
  để vùng mặc định cũ không âm thầm làm danh sách rỗng.
- Random vẫn có lọc yêu thích/đã nấu và số món từng bữa trên web; backend bỏ ưu
  tiên ngầm món Việt khi ALL. Không xóa món, nhãn metadata hoặc API cũ/Admin.
- Web có ← ở màn hình con: món, yêu thích, đi chợ, soạn ngày, nhắc hạn, lịch sử,
  gia đình, hao hụt, phiên đăng nhập, thông báo, chat. Món quay lại nơi mở; link
  trực tiếp mặc định về Món ngon. Giữ search/loại món/đủ lượng trong tab khi quay lại.
  Chi tiết gia đình về danh sách gia đình trước khi về tài khoản.
- Android giữ back stack và toolbar ở màn con. Chi tiết món có “Quay lại” và
  fallback về Món ngon khi được mở độc lập không có màn cha.
- **Không còn trong tủ** không có nghĩa đã ăn: phải chọn Đã dùng / Hết hạn /
  Bị hỏng / Bỏ khỏi tủ-lý do khác trước khi ghi nhận lượng.

## Dọn kho

Danh sách hiển thị và danh sách gửi xóa dùng cùng điều kiện lọc:

1. Chọn nhóm rau/trái cây chỉ dọn các lô nhóm đó. Nhóm khác giữ nguyên.
2. Nếu có tìm kiếm/lọc hạn, lô bị ẩn cũng giữ nguyên. “Tất cả” + không lọc phụ
   mới có nghĩa toàn bộ các lô đang có trong tủ.
3. Xác nhận ghi tên nhóm, số lô, từ tìm kiếm; phải gõ **XÓA**.
4. Chốt snapshot ID/lượng/đơn vị/hạn khi mở xác nhận, không lấy lại toàn kho
   lúc gửi. Lô mới thêm giữ nguyên; lô snapshot thay đổi trả 409, rollback.
5. Dùng `/api/fridge/clear` đã có, chỉ tủ của JWT; không xóa lịch nấu, thực đơn,
   tủ chung hoặc tài khoản khác.

Web gom Rau/trái cây tươi; Android giữ chip Trái cây và Rau củ riêng đã có.
Ở cả hai nơi, dọn dùng đúng tập lô hiện đang hiển thị.

## Kiểm thử và triển khai

- Backend 114/114; User Web 32/32; Admin Web 16/16.
- Android 42/42 unit, **35/35 instrumentation trên emulator**; debug/release
  R8 build và lint pass. Contract 110 Retrofit / 118 method-path khớp.
- Test dùng HTTP/PostgreSQL local thật, AI transport stub; không chứng minh AI live.
- Hai lần test native đầu gặp selector trùng/debounce và rate limit do chạy lặp
  trên cùng DB. Đã sửa bộ chọn test, chờ debounce và chạy toàn suite trên DB test
  mới riêng; không nới rate limit production để làm test pass.
- Đã deploy sau khi kết nối lại: release **user-web-20261214-4**, candidate hai
  portal đạt health trước cutover, có backup off-host. Không migrate/seed/reset.
  Public browser kiểm bằng tài khoản riêng rồi xóa, pass scope/back/nhãn/lọc.
  Tài khoản người dùng đưa chỉ được xem, không dùng cho các test ghi dữ liệu.
- Khi có mạng: backup DB/uploads/env off-host, kiểm tra candidate rồi cutover,
  smoke public với tài khoản riêng, đối chiếu dữ liệu gốc. Không suy ra server
  hỏng chỉ từ lỗi kết nối của môi trường tác nhân.

## Ảnh kiểm thử local

![Web: Back trên chi tiết món, viewport browser 390px](user-web-evidence/navigation-recipe-local.png)
