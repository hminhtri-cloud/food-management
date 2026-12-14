# Bếp Nhà 1.3.0 — bớt nút, nấu linh hoạt, lịch tuần

## Theo phản hồi

- Nấu không bắt buộc đủ kho. Android gửi `allowMissing:true`; backend ghi
  lịch sử nấu và chỉ trừ phần thực có, còn hạn, đơn vị quy đổi được và có lượng
  nguồn rõ ràng. Không đoán lượng chưa biết, không tự mua, không tạo kho âm.
  Món trong lịch thiếu kho vẫn được đánh dấu đã nấu/giải phóng giữ chỗ.
  Chế độ xác nhận lượng thực tế nhận danh sách rỗng khi không dùng lô nào trong
  tủ. Kiểm tra quyền sở hữu, hết hạn, lượng thực dùng và idempotency vẫn giữ.
  Client cũ không gửi cờ vẫn giữ chế độ kiểm tra đầy đủ để không đổi nghĩa request.
- Gia vị mặc định có sẵn vẫn là preference, không tồn kho giả. Seed bổ sung
  alias đường cát trắng, đường kính, White/Granulated/Caster/Brown Sugar,
  muối/tiêu/tỏi/hành/nước mắm/nước tương/dầu và gạo. Dị ứng vẫn được xét.
  Người dùng có thể tắt pantry; không tự bật lại preference đã tắt.
- Scan không chọn sẵn tất cả nữa. Mỗi dòng có checkbox và nút bút sửa nhỏ;
  bộ đếm `2/5` nói rõ sẽ thêm hai dòng. Chỉ validate/import dòng được chọn;
  dòng chưa chọn không bắt nhập lượng/tên/hạn. Giữ nguyên lựa chọn khi xoay màn.
  Không bỏ lớp xác nhận, không đoán cân nặng hoặc hạn sử dụng từ ảnh.
- Danh sách món/Home chuyển thành dòng gọn, bỏ ảnh lớn và nút yêu thích ở
  từng thẻ; ảnh/hướng dẫn vẫn có trong chi tiết món. Chạm món để xem/nấu.
- Chi tiết chỉ giữ nút Ghi nhận đã nấu chính; các thao tác phụ vào menu.
- Món Việt/quốc tế là một nút xổ ra chọn, không chiếm hai cột.
  Phân loại món dùng checkbox ngang dạng single-choice; có thể bỏ chọn về Tất cả.
- Tìm kiếm là icon kính lúp trên toolbar. Bộ lọc cuộn theo món. Không có nút
  Tải thêm: cuộn cuối tự lấy trang tiếp, có trạng thái lỗi/retry sẵn có.
- Lịch tuần có 7 ô ngày, dấu chấm cho ngày có món, chạm ngày chỉ hiện các
  bữa/món của ngày đó. Không render cả tuần thành hàng chục thẻ và nút.
  Chạm món mở menu nấu/sửa/xóa; Soạn ngày dùng ngày đang chọn.
  Lịch tự lấy đủ các trang của tuần; không âm thầm bỏ món ngoài trang đầu.

## Production ngày 13/12/2026

- SSH mới đã xác minh host key của backend hiện có; truy cập Harbor qua IP
  private từ backend, không tắt TLS verification.
- Backup: `/home/ubuntu/food-backup-before-usability13-20261213`, gồm pg_dump
  custom, danh mục pg_restore, uploads, env và snapshot trước/sau. Không lưu
  bí mật vào Git/image/bộ APK.
- Image `usability-20261213-1`, pin digest
  `sha256:04f4893286f6068139f71f29421653bb90190bd9d9aa0dd120e67c39d3f98b9f`.
- Migration + seed đã chạy, candidate User/Admin pass rồi mới cutover.
  Hai container healthy; PM2 giữ stopped, rollback image cũ vẫn có.
- Trước/sau: users 22→22, ingredients 440→446, recipes 193→205;
  **89 lô tủ lạnh giữ nguyên toàn bộ snapshot**:
  `e71aea7a082c8a10052837375de8aa9b`.
- SQL xác minh Đường trắng, Đường, Muối, Tỏi, Gạo đều `is_pantry_staple=true`.
- Public HTTPS: User/Admin health, hai Swagger và Admin Web đều 200.
  Tài khoản test dùng riêng đã bị xóa sau kiểm tra: pantry/đường trắng,
  nấu không kho 201, random preview 200, confirm 201, retry 200 và kho vẫn rỗng.
  Đây là request thật qua domain public, không phải mock hoặc chỉ kiểm tra local.
- Không chạy Gemini production mới trong đợt này; AI transport của emulator
  là giả lập để kiểm tra lựa chọn/import, không tuyên bố độ chính xác OCR live.

Kết quả Android/APK/Git cuối cùng xem `REPORT.md`.
