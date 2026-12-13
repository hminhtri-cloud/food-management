# Đơn giản hóa Bếp Nhà — yêu cầu 12/12/2026

## Các quyết định

- Camera là thao tác Thêm mặc định ở tủ lạnh; nhập tay là lựa chọn phụ. Không bắt
  người dùng mở menu ba chấm để tìm nhận diện ảnh.
- Pet “Hỏi Bếp” nằm ở góc trong ứng dụng, mở chat hiện có. Không xin quyền vẽ đè
  ứng dụng khác, không chạy dịch vụ theo dõi nền, không tự gửi dữ liệu tới AI.
- Tủ lạnh dùng dòng ngắn `Tên · lượng · hạn nếu có`, không mỗi nguyên liệu một
  thẻ với ba nút. Chạm dòng để sửa, dùng bớt, bỏ khỏi tủ hoặc xem mẹo chọn.
- “Bỏ khỏi tủ” là một đường vào; chọn đã dùng hết/bỏ đi để giữ thống kê. Các lô
  đã hết lượng không xuất hiện trong tủ mặc định, nhưng lịch sử vẫn được giữ.
- Nhóm dễ hiểu: Tất cả / Trái cây / Rau củ / Thịt / Hải sản / Trứng, sữa /
  Đồ khô, gia vị / Khác. Đây là nhóm hiển thị, không nhân bản nguyên liệu.
- Scan hiện từng dòng ngắn như hóa đơn, các tên đã khớp được chọn sẵn. Người
  dùng xem lại rồi bấm xác nhận chung; sửa riêng từng dòng khi cần. Không tự
  ghi kho khi vừa nhận diện, không biến 3 quả thành 3 kg, không đoán hạn dùng.
- Đơn vị bỏ trống dùng `default_unit` của danh mục, cuối cùng g nếu danh mục
  chưa cấu hình. Chuối và trái cây thông dụng mặc định kg cho lần nhập mới;
  không đổi lượng/đơn vị của lô tồn kho cũ.
- Gạo, gia vị và nguyên liệu nêm cơ bản mặc định có sẵn cho việc tính bữa ăn,
  gợi ý, giữ chỗ, mua sắm và nấu. Không tạo “100 kg” tồn kho giả. Có thể tắt
  trong Tủ lạnh → Gạo, gia vị có sẵn để tính mọi lượng thật.
- Lập thực đơn tự động: 1–14 ngày, chọn sáng/trưa/tối/phụ, dựa vào tủ hoặc chọn
  tự do, tùy chọn tráng miệng. Gợi ý trước, xác nhận sau; không ghi đè ngày đã
  có thực đơn, không cấp cùng một lượng tồn kho cho nhiều bữa. Tôn trọng dị ứng.
- Xác nhận lịch và tạo danh sách mua trong cùng transaction. Dùng UUID khi
  gửi lại, không tạo lịch hoặc mục mua trùng. Có kiểm tra revision và tồn kho.
- “Đã mua đủ” lấy snapshot các mục chưa vào tủ (không chỉ trang đang thấy),
  hiện tên/lượng rồi xác nhận chung, đưa vào tủ trong một transaction. Không
  gắn hạn dùng giả; mục đã chuyển được bỏ qua nếu retry.
- “Hay nấu” dùng số phiên nấu thực tế của chính tài khoản, không dùng lượt xem
  hoặc lượt chọn giả. Có trong kho món và màn chọn món theo từng nhóm.
- Họ tên dùng bàn phím person-name và gợi ý tiếng Việt; không lọc ASCII. Đăng
  nhập/đăng ký dùng nút màu nhẹ hơn, giảm nội dung kỹ thuật.

## Dữ liệu

Giữ toàn bộ 193 công thức đã có; bổ sung 12 món trái cây tráng miệng đơn giản.
Khẩu phần 200 g là gợi ý biên tập của Bếp Nhà, không tuyên bố trích chính xác từ
MyPlate. Link MyPlate là tài liệu tham khảo về nhóm trái cây. Giữ nguyên nguồn
và định lượng chưa xác định của các công thức Cookbeo/TheMealDB trước đó.

`scripts/seed-simple-experience.cjs` bổ sung nhóm hiển thị, đơn vị và một mẹo
ngắn. Mẹo chỉ hiện khi người dùng chọn xem; không nhồi thêm thông tin lên danh
sách chính. Seed lặp không nhân bản món hoặc sửa tồn kho cá nhân.

## Mã backend

- Migration `database/simple_experience.sql`: metadata nguyên liệu, cờ pantry,
  bảng idempotency cho luồng lập lịch.
- `/api/pantry-settings` GET/PUT.
- `/api/meal-plans/generate` POST: chỉ preview.
- `/api/meal-plans/generate/confirm` POST: lưu nhiều ngày + shopping atomic.
- GET recipes/preview có `cookedCount`, `sort=frequent`.
- Import/fridge/shopping nhận unit bỏ trống; GET fridge mặc định ẩn lượng 0.
- Bulk move nhận tối đa 500 mục trong transaction, giữ tương thích client cũ.

Trạng thái build, test, deploy và những phần chưa xong phải đọc `REPORT.md`;
không suy ra đã có production chỉ từ việc file source đã được tạo.
