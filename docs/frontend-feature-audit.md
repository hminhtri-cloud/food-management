# Rà soát frontend Bếp Nhà — 2026-12-05

> Tài liệu lịch sử. Bản completion 11/12 đã triển khai code AI ảnh/hóa đơn/chat;
> xem `../REPORT.md` và `ai-features.md`. Kiểm chứng provider thật còn cần credentials.

## Khoảng trống được bổ sung

| Khu vực | Thay đổi và đường vào |
| --- | --- |
| Điều hướng | Trang chủ/Tài khoản → Tất cả; 16 khu vực người dùng và 8 khu vực Admin; các nút trên thẻ đều hiển thị |
| Gia đình | Tất cả → Gia đình & tủ chung; tạo, tham gia, danh sách thành viên, mã mời, chuyển quyền, xóa/rời |
| Tủ chung | Gia đình → Tủ lạnh chung; thêm/sửa/xóa lô với lượng thập phân và hạn tùy chọn |
| Nhắc hạn | Tất cả → Nhắc hạn nguyên liệu; danh sách theo tồn kho thật, ghi nhận sử dụng/bỏ đi |
| Mua sắm | Chọn nhiều mục → Đưa vào tủ; lượng/hạn từng mục, lưu atomic, không chuyển lặp; chia sẻ danh sách đã tải đủ |
| Thực đơn | Lịch 7 ngày; soạn nhiều món trong nhiều bữa của một ngày, checkbox theo nhóm, xem trước, số phần/ghi chú riêng, lưu toàn bộ ngày một lần; mở món đúng số phần để nấu |
| Phân loại món | 9 nhóm món; backfill một lần dữ liệu cũ, Admin chỉnh sửa, lọc kho/gợi ý/yêu thích và picker thực đơn |
| Giữ chỗ | Xếp % khớp giảm dần trên lượng còn tự do, draft + thực đơn sắp tới chưa nấu, FEFO theo ngày nấu, nhãn đã dành/còn thiếu/hết hạn, nấu từ kế hoạch giải phóng giữ chỗ |
| Kho dữ liệu | 105 công thức có nguồn từ TheMealDB, 284 nguyên liệu chuẩn được tham chiếu, tên Việt, seed JSON offline không nhân đôi/ghi đè Admin |
| Món Việt / quốc tế | 81 món Việt có nguồn, 197 nguyên liệu được tham chiếu; tab ở kho món/yêu thích/Admin/soạn ngày, mặc định Việt, vẫn giữ kho quốc tế và tính giữ chỗ xuyên mục |
| Yêu thích | Có đường vào trực tiếp và bộ lọc vùng, số phần, đủ định lượng |
| Tủ cá nhân | Sắp xếp theo hạn, tên hoặc mới thêm |
| Đánh giá | GET my-review đọc đúng nội dung cả khi Admin ẩn; sao trực quan; sửa/xóa từ chi tiết món |
| Danh mục | Picker Admin và chọn công thức có tải thêm để truy cập ngoài 100 mục đầu |
| Insets | Gửi lại window insets khi thay layout sau tải API, tránh nút phía dưới bị thanh điều hướng Android che |

## API và database

`npm run db:migrate` áp dụng `database/households.sql`. Không dùng dữ liệu giả để hiện gia đình.
Các API mới được mô tả trong Swagger cổng user:

- `GET/POST /api/households`
- `POST /api/households/join`
- `GET/PATCH/DELETE /api/households/:id`
- `POST/DELETE /api/households/:id/invite`
- `POST /api/households/:id/transfer`
- `DELETE /api/households/:id/members/:userId`
- `GET/POST /api/households/:id/fridge`
- `PUT/DELETE /api/households/:id/fridge/:itemId`
- `POST /api/shopping-list/move-to-fridge`
- `GET /api/recipes/:id/my-review`
- `GET /api/dish-types`; query `dishType` trên kho/gợi ý/yêu thích và Admin
- `GET /api/meal-plans/day?date=YYYY-MM-DD`
- `PUT /api/meal-plans/day`: `{date, revision, plans:[{id?, recipeId, meal, servings, note}]}`
- `POST /api/meal-plans/preview`: `{date,meal,plans,search?,dishType?,page?,limit?}` → recipes đã xếp, reservationNeeds
- `POST /api/cooking-sessions` hỗ trợ `planId`; GET fridge trả reservedQuantity/freeQuantity/reservationStatus

Soạn ngày dùng optimistic revision, khóa tài khoản và một transaction cho toàn bộ ngày.
Giữ ID của món hiện có, không ảnh hưởng ngày khác. Cùng món có thể ở nhiều bữa nhưng
không lặp trong một bữa. Retry cùng nội dung là no-op; revision cũ mà nội dung khác trả 409.
Migration thêm `meal_composer.sql`; seed thêm 2 công thức có nguồn cho nhóm canh và tráng miệng.

Mã mời là 12 byte ngẫu nhiên, hiển thị 24 ký tự hex, lưu hash SHA-256 và hết hạn sau
7 ngày. Tạo mã mới, thu hồi hoặc chuyển quyền làm mã cũ mất hiệu lực. Join idempotent,
rate limit 30 lần/giờ/tài khoản; tối đa 100 thành viên/gia đình, 10 gia đình sở hữu/tài khoản.
Mọi đọc/ghi tủ chung kiểm tra membership trong cùng transaction khóa gia đình; ID lô được
ràng buộc với đúng gia đình. Không trả email/SĐT của thành viên qua API gia đình.

## Phạm vi chưa triển khai

- Chat AI, phân tích ảnh và OCR hóa đơn: vẫn để giai đoạn AI như phạm vi trước.
- Tủ chung hiện là kho riêng; gợi ý/nấu/thực đơn/mua sắm còn theo tủ cá nhân.
- Mời gia đình bằng mã/chia sẻ hệ thống, chưa gửi email mời tự động.
- Nhắc hạn là danh sách tồn kho hiện tại, chưa có hộp thư/lịch sử push đã nhận.
- Gửi SMS/email/push thật phụ thuộc credentials nhà cung cấp; không xác nhận gửi thật từ các test.

## Bằng chứng kiểm thử

- Backend: `npm test`; thêm 6 bài integration cho membership/ownership, invite/expiry,
  IDOR tủ chung, số thập phân, transaction mua hàng và review riêng.
- Android: `tools/integration.py`; 14 bài trên emulator với tài khoản thử riêng. Kiểm tra
  số bài và mã thành công thực tế; không chấp nhận chạy 0 bài.
- Gradle: unit tests, lint, debug và release R8. Báo cáo trong `../frontend/app/build/reports/` (tính từ thư mục backend).
- Ảnh giao diện: `../frontend/docs/screenshots/` (tính từ thư mục backend).
