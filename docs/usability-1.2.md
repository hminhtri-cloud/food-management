# Đợt chỉnh trải nghiệm 1.2.0 — 13/12/2026

## Thay đổi theo phản hồi dùng thật

- Trang chủ không có mũi tên quay lại. Vẫn giữ điều hướng quay lại ở màn con.
- Chat có bong bóng tin: Anh bên phải, Bếp bên trái; vùng soạn tin nằm dưới,
  lịch sử cuộn riêng. Nút xóa chuyển vào menu và cần xác nhận.
- Lịch sử chat lưu mã hóa AES-GCM trong thiết bị với Android Keystore; phân
  theo URL backend + ID tài khoản và ràng buộc AAD. Giữ tối đa 500 tin, không
  chỉ 12 tin như trước. Đóng/mở màn vẫn đọc lại; logout không xóa lịch sử của
  tài khoản đó và không hiện cho tài khoản khác. Không đồng bộ nhiều thiết bị.
  Xóa dữ liệu ứng dụng/gỡ app làm mất lịch sử; backup ứng dụng đã bị tắt.
- Chỉ gửi 12 tin gần nhất, mỗi tin tối đa 2000 ký tự làm ngữ cảnh cho Gemini.
  Lịch sử chưa đọc được thì chặn gửi để không ghi đè dữ liệu lỗi. Không lưu
  Gemini key hoặc ảnh chat vào kho lịch sử. Khi lưu lỗi, báo rõ thay vì giả đã lưu.
- Soạn bữa: toàn bộ ngày, bữa, tìm kiếm và bộ lọc nằm trong header cuộn cùng
  danh sách món, không đóng băng hơn nửa màn hình. Chỉ toolbar + nút lưu cố định.
  Lọc loại món/vùng và Hay nấu chỉ mở khi bấm Lọc món; chip món đã chọn chỉ hiện
  khi có món. Xem cả ngày chuyển vào menu; bỏ giải thích dài trên màn chính.
- Hạn dùng tùy chọn: không phải gõ YYYY-MM-DD. Nút +/− thay đổi từng ngày,
  giữa hiển thị Còn N ngày. Chạm giữa chọn nhanh hôm nay/1/2/3/7 ngày hoặc bỏ
  hạn. Không tự đoán hạn khi nhận diện; mặc định vẫn chưa đặt hạn.
  Backend tiếp tục nhận ngày ISO để không phá hợp đồng API.
- Form thêm nguyên liệu bỏ nút tăng/giảm lượng, chọn đơn vị chuẩn bị trùng và
  nút Hủy trùng với quay lại. Giữ nhập lượng/đơn vị để tránh đoán dữ liệu.
- Mỗi mục mua có checkbox Đã lấy, ghi `purchased` qua PATCH. Mở lại vẫn giữ;
  đánh dấu không tự thêm vào tủ. Bỏ thao tác đánh dấu trùng trong menu chi tiết.
  Chuyển vào tủ vẫn cần xác nhận lượng thực mua.

## API soạn bữa: phân biệt source và server

Source có đầy đủ:

| Method | Route | Dùng cho |
|---|---|---|
| GET / PUT | `/api/meal-plans/day` | Đọc/lưu ngày nhiều món |
| POST | `/api/meal-plans/preview` | Xếp món theo lượng còn lại |
| POST | `/api/meal-plans/generate` | Xếp tự động nhiều ngày |
| POST | `/api/meal-plans/generate/confirm` | Lưu + shopping atomic |

Kiểm tra public ngày 13/12: health 200, release `admin-web-20261212-1`;
day/preview không token trả 401 (route tồn tại); generate/confirm trả 404
`API không tồn tại trên cổng user`. Đó là bản backend public chưa cập nhật,
không thể sửa bằng cách ẩn lỗi, giả dữ liệu hoặc tự ghi nhiều API từ client.

Đã thêm regression test bảo đảm cả 5 route tồn tại và yêu cầu auth; deployment
gate kiểm tra `random-plans-v1`/`ingredient-defaults-v1` và các route trước cutover.
Lúc điều tra, AWS MCP báo session token expired; SSH IP backend cũ timeout.
Cần quyền truy cập/IP hiện tại để backup và deploy; không tuyên bố public đã sửa.

## Kiểm chứng

Kết quả chi tiết ghi trong REPORT.md. Bộ mới có 30 Android instrumentation tests,
gồm 4 bài thêm về lưu chat/cách ly/mã hóa, checkbox không nhập kho, Home không
back + header cuộn, chọn hạn theo ngày và ngày ISO lưu thật qua HTTP/PostgreSQL.
AI transport trong instrumentation là giả lập, không phải Gemini production.
