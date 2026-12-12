# Backend hoàn thiện ngoài AI

## Khởi động / nâng cấp

Node.js >=22 (CI dùng 24), PostgreSQL 16; công cụ backup cần `pg_dump`, `pg_restore`,
`createdb` cùng phiên bản hoặc tương thích với server. Giữ `.env` hiện có; dùng
`.env.example` để tham khảo biến mới, không chép đè credentials.

```bash
npm ci
npm run db:migrate
npm test
```

`db:migrate` tạo schema nền nếu chưa có rồi chạy các migration bổ sung idempotent,
bao gồm `backend_completion.sql`. Database phải tồn tại, role phải có quyền tạo bảng.
Không xóa dữ liệu tài khoản/tủ/công thức cũ. Trên EC2 chạy sau khi đưa **code mới** lên
server, rồi restart `food-user`, `food-admin`. Tạo worker `food-reminders` theo README
nếu đã cấu hình Firebase. Phiên bản local không tự cập nhật code trên EC2.

`npm run db:seed` là tùy chọn nhập dữ liệu ban đầu: 3 món demo cũ và 2 món tham khảo
có ảnh/link bài cụ thể (Gỏi gà rau củ, Thịt heo sốt caramel). Nguồn ghi trong
`database/seed_catalog.sql`, liên kết BBC Good Food/TheMealDB, không sao chép hướng dẫn.
Định lượng là một **mẻ cơ sở**, `servings` là hệ số nhân mẻ, không tự suy ra số người ăn.
Cơm/rau ăn kèm tùy chọn của món thịt không thuộc nguyên liệu bắt buộc. Nhãn vùng là
phân loại biên tập, có thể sửa qua Admin. Không chạy seed như migration thường xuyên
sau khi Admin đã biên tập kho món.

## Các nhóm đã bổ sung

| Nhóm | Endpoint |
| --- | --- |
| Hao hụt/sử dụng ngoài món | POST `/api/fridge/:id/adjustments` |
| Lịch sử điều chỉnh | GET `/api/fridge/adjustments` |
| Thống kê lãng phí cá nhân | GET `/api/statistics/food-waste` |
| Thực đơn | GET/POST `/api/meal-plans`, PATCH/DELETE `/api/meal-plans/:id` |
| Gom nhu cầu mua cho nhiều bữa | POST `/api/meal-plans/shopping-list` |
| Đánh giá của tôi | PUT/DELETE `/api/recipes/:id/my-review` |
| Đánh giá công khai | GET `/api/recipes/:id/reviews` |
| Nhóm nguyên liệu Admin | GET/POST `/api/admin/ingredient-categories`, GET/PUT/DELETE `/api/admin/ingredient-categories/:id` |
| Kiểm duyệt đánh giá | GET `/api/admin/reviews`, PATCH `/api/admin/reviews/:id/visibility` |
| Upload/xóa ảnh | POST `/api/uploads/images`, DELETE `/api/uploads/images/:id` |
| Đọc ảnh công khai | GET `/uploads/:id` |
| Quản lý phiên | GET `/api/auth/sessions`, DELETE `/api/auth/sessions/:id`, POST `/api/auth/logout-all` |
| Xác minh liên hệ | POST `/api/auth/verification/request`, POST `/api/auth/verification/confirm` |
| Nhận diện nguyên liệu | POST `/api/ai/recognize-ingredients` |

Upload/quản lý phiên/xác minh hiện có trên cả hai cổng, vẫn kiểm tra role tương ứng.
Các API còn lại nằm trên cổng User hoặc Admin như path. Xem request/parameters trong
Swagger ở `/` của từng cổng.

### Nhận diện nguyên liệu bằng Gemini

Đặt `GEMINI_API_KEY` và tùy chọn `GEMINI_MODEL` trong `.env` của backend. API nhận ảnh
JPEG/PNG/WebP tối đa 5 MB và trả các nguyên liệu khớp danh mục chuẩn cùng độ tin cậy.
AI không tự ghi vào tủ lạnh; Android hiển thị kết quả để người dùng chọn và nhập lượng,
sau đó mới gọi `POST /api/fridge`. Không đặt Gemini key trong Android hoặc repository.
Nếu chưa cấu hình key, API trả `503` thay vì giả lập kết quả.

## Định lượng đồng nhất

Danh sách, gợi ý, chi tiết và yêu thích hỗ trợ `servings=1..100`; các danh sách thêm
`canCook=true|false`. Response bổ sung:

```json
{
  "matchPercentage": 100,
  "servings": 2,
  "canCook": false,
  "quantityCheckStatus": "INSUFFICIENT",
  "missingQuantities": [
    {"ingredientId":3,"name":"Thịt gà","requiredQuantity":1000,"availableQuantity":600,"missingQuantity":400,"unit":"g","reason":"INSUFFICIENT"}
  ]
}
```

`matchPercentage` vẫn theo loại nguyên liệu. `quantitySufficient` của nguyên liệu
quy đổi cùng nhóm đơn vị. `canCook` dùng **cùng hàm planConsumption với API nấu**:
loại lô hết hạn, FEFO, quy đổi g/kg và ml/l, không tự làm tròn dư khi trừ lô.
Danh mục bổ sung tbsp/tsp **chuẩn** 15/5 ml và đơn vị đếm củ/cây riêng; không suy ra
thể tích của muỗng gia dụng không chuẩn. Các nhóm đếm không đổi chéo với khối lượng.
Status PRECISION nghĩa là có lượng quy đổi nhưng không thể trừ chính xác với độ chia
0.01 đơn vị lô; người dùng xác nhận lượng thực tế hoặc sửa đơn vị/số lượng lô.
Món không có nguyên liệu không được coi là nấu được. Bộ lọc khẩu vị/dị ứng vẫn riêng;
nhận diện tên/nhóm theo chuỗi chuẩn hóa, không suy luận mọi thành phần gây dị ứng.

## Hao hụt thực phẩm

```http
POST /api/fridge/12/adjustments
Idempotency-Key: 88362cba-c6ab-4462-b9aa-77121986ac70
Content-Type: application/json

{"quantity":0.2,"reason":"SPOILED","note":"Rau bị hỏng"}
```

Quantity theo đơn vị của lô; chỉ giảm, không âm. Reason: USED (đã dùng ngoài công thức),
EXPIRED, SPOILED, OTHER (bỏ đi vì lý do khác). Có snapshot tên/nhóm/đơn vị nên xóa lô
không mất lịch sử. Giữ nguyên UUID khi retry; khác body cùng UUID trả 409.

Lịch sử hỗ trợ phân trang/search. Lịch sử/thống kê hỗ trợ `from`/`to`, mặc định 30 ngày,
tối đa 366 ngày, UTC. Thống kê chỉ tính 3 lý do bỏ đi, không tính USED. Lượng được nhóm
theo ngày/nhóm/lý do/nhóm đơn vị, g/kg về g, ml/l về ml; không cộng g+ml+cái thành tổng.
Sửa/xóa nguyên liệu trực tiếp không tự suy đoán là đồ bỏ đi; để ghi số liệu phải dùng
API adjustments.

## Thực đơn tuần

POST `/api/meal-plans`:

```json
{"recipeId":1,"plannedDate":"2026-12-10","meal":"DINNER","servings":2,"note":"Bữa tối"}
```

Meal nhận BREAKFAST/LUNCH/DINNER/SNACK. GET truyền `from`/`to` của tuần cần xem;
mặc định 30 ngày gần nhất. PATCH cập nhật một phần. Món bị xóa vẫn giữ tên snapshot,
nhưng gom danh sách mua trả 409 cho kế hoạch chứa công thức không còn tồn tại.

POST `/api/meal-plans/shopping-list` với `{"from":"2026-12-07","to":"2026-12-13"}`:
- Tối đa 31 ngày/lần.
- Phân bổ tồn kho theo ngày nấu và hạn dùng. Một phần tồn kho chỉ dùng một lần cho
  toàn kế hoạch, không trừ độc lập cho từng món.
- Tính cả danh sách mua chưa chuyển, có quy đổi đơn vị; thêm phần thiếu tổng hợp.
- Gọi lại không cộng lặp cùng nhu cầu. Chỉnh/xóa thực đơn không tự xóa các mục mua
  đã thêm trước đó; người dùng có thể sửa danh sách mua.
- Định lượng lấy từ công thức hiện tại, không phải snapshot nguyên liệu của ngày lập kế hoạch.

## Review và kiểm duyệt

PUT my-review: `{"rating":5,"comment":"Món ngon"}`. Mỗi user một review/món.
Comment tối đa 2000 ký tự, null để bỏ nội dung. Sửa review bị ẩn không tự hiện lại.
Admin PATCH visibility: `{"visible":false}` hoặc true.
GET reviews và `averageRating`/`reviewCount` chỉ tính review hiện; không trả email/SĐT.
Android hiển thị nội dung nhận xét bằng text, không render như HTML.

## Upload ảnh và lưu trữ

POST multipart, field **image**, JPEG/PNG/WebP tĩnh, tối đa 5 MB và 16 triệu pixel.
Backend decode/re-encode WebP, resize tối đa 1600px, bỏ metadata; không tin đuôi file
hay MIME do client khai báo. Trả `image:{id,url,contentType,size}`.

1. Upload.
2. PUT profile với `avatarUrl`, hoặc PUT công thức Admin với `imageUrl` nhận được.
3. Xóa ảnh cũ qua DELETE upload, hoặc để maintenance thu gom ảnh không dùng sau 24h.

Ảnh đang được dùng không xóa được. Avatar chỉ được gắn asset của chính mình; Admin
có thể dùng asset có thật trong công thức. Public GET ảnh không cần JWT.
Hai process dùng chung thư mục **UPLOAD_DIR** (mặc định `var/uploads`). Trên EC2 đặt
thư mục bền vững, cùng đường dẫn cho cả hai process. `PUBLIC_BASE_URL` tùy chọn để trả
URL tuyệt đối (ví dụ `https://api.hminhtri.cloud`); không đặt thì trả `/uploads/:id`,
Android resolve với base URL. File/backup không nằm trong Git. Đây là lưu trữ local
cho mô hình một máy; nếu chạy nhiều máy cần volume chung hoặc thay storage adapter.

## Phiên đăng nhập và bảo vệ tài khoản

Login có thể gửi `deviceName`. JWT mới có `sid` và `ver`; middleware kiểm tra trạng thái
user, phiên và token version từ DB. Thu hồi một phiên chặn cả access/refresh của phiên đó.
Logout-all body `{"currentPassword":"..."}` thu hồi tất cả, kể cả phiên hiện tại.
Đổi/reset mật khẩu cũng thu hồi phiên và yêu cầu đăng nhập lại.

JWT cũ trước migration không có sid vẫn có thể dùng đến khi hết hạn; logout-all hoặc
đổi/reset mật khẩu tăng version để vô hiệu cả các JWT cũ. Thu hồi riêng một phiên không
thể nhận diện JWT cũ không có sid; tính năng có hiệu lực đầy đủ với phiên phát hành mới.

## OTP email/SMS và xác minh liên hệ

Authenticated POST verification/request: `{"channel":"EMAIL"}` hoặc SMS; confirm:
`{"channel":"EMAIL","otp":"123456"}`. Chỉ xác minh email/SĐT hiện tại của chính user.
GET profile trả `email_verified_at`, `phone_verified_at`. Đổi liên hệ làm mất xác minh
của liên hệ đó; mã gửi tới liên hệ cũ không dùng được. Hiện xác minh không khóa các
luồng đăng nhập đang có.

Forgot/reset password phía User hỗ trợ email hoặc phone, không gửi cả hai:

```json
{"phone":"0901234567"}
```

```json
{"phone":"0901234567","otp":"123456","newPassword":"mat-khau-moi"}
```

OTP 6 số, hash bcrypt, 5 phút, cooldown 60 giây, tối đa 5 lần sai và chỉ dùng một lần.
Mục đích VERIFY/RESET tách riêng. Gửi lỗi rollback bản ghi; không trả/log mã OTP.
Forgot trả thông báo chung để không công khai tài khoản có tồn tại hay không.

Email dùng SMTP hiện tại. SMS dùng Twilio REST, cần trong `.env`:
`TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_PHONE_NUMBER` (sender E.164).
SĐT đăng nhập/lookup phải đúng định dạng đang lưu. Khi gửi SMS, số Việt Nam 10 chữ số
bắt đầu 0 chuyển thành +84; quốc gia khác dùng +mã-quốc-gia. Tài khoản Twilio trial có
thể chỉ gửi tới số đã xác minh theo quy định của provider. Không có credentials trả 503,
không giả lập gửi thành công. Chưa kiểm chứng SMS thật khi chưa cung cấp tài khoản dịch vụ.

## Rate limit và lỗi API

Bucket lưu PostgreSQL, dùng chung giữa các process: login 60/15 phút/IP, register
10/giờ/IP, các route OTP 20/15 phút/IP, upload 30/giờ/user, cộng cooldown OTP theo user.
429 có `Retry-After`. Chỉ tin proxy loopback cho cấu hình cloudflared local; khi đổi
kiến trúc reverse proxy phải cấu hình trust proxy phù hợp, không bật trust toàn bộ.

Giữ `message` cũ để tương thích, bổ sung:

```json
{"message":"Không đủ số lượng","error":{"code":"CONFLICT","message":"Không đủ số lượng","requestId":"..."}}
```

Response có `X-Request-ID`; mã gồm INVALID_INPUT, UNAUTHENTICATED, FORBIDDEN, NOT_FOUND,
CONFLICT, PAYLOAD_TOO_LARGE, RATE_LIMITED, SERVICE_UNAVAILABLE, INTERNAL_ERROR.

## Backup, restore và maintenance

```bash
npm run db:backup
npm run db:verify-backup
npm run maintenance
```

Backup tạo thư mục mới trong BACKUP_DIR hoặc `backups/`, gồm custom dump, ảnh được DB
tham chiếu trong snapshot và manifest/checksum. Dùng cùng exported PostgreSQL snapshot
cho dump và số bản ghi, không lưu `.env` vào backup. Nếu ảnh bị xóa đúng lúc copy,
backup thất bại thay vì báo thành công thiếu file. Không chạy maintenance đồng thời.

Verify-backup tạo fixture user/ảnh tạm, backup, restore vào database/thư mục sandbox,
kiểm tra số bản ghi và ảnh, rồi xóa fixture/sandbox; cần role có CREATEDB/DROP database.
Backup kiểm thử vẫn được giữ để kiểm tra. Dùng db:backup riêng để tạo snapshot dữ liệu
ứng dụng sạch sau kiểm thử. Không công khai/commit backup vì có dữ liệu tài khoản.

Restore chỉ vào **database mới khác DB_NAME** và thư mục upload chưa tồn tại:

```bash
npm run db:restore -- backups/TEN-THU-MUC food_restore_check /duong-dan/uploads-restored-moi
```

Kiểm tra restore trước khi đổi cấu hình ứng dụng sang database khôi phục. Cần tự đặt
lịch backup/maintenance, giữ bản sao ngoài máy và chính sách lưu giữ. Maintenance xóa
bucket rate limit hết hạn, OTP cũ hơn 30 ngày, ảnh không được dùng/file mồ côi sau 24h.

## Kiểm tra triển khai

```bash
npm run smoke -- --health-only
npm run smoke
npm run smoke -- --write
```

Đặt SMOKE_USER_URL/SMOKE_ADMIN_URL tương ứng localhost hoặc hai domain public.
Không có credentials chỉ kiểm tra health. Đặt SMOKE_IDENTIFIER/SMOKE_PASSWORD của
**tài khoản test** để kiểm tra User; SMOKE_ADMIN_IDENTIFIER/SMOKE_ADMIN_PASSWORD để
kiểm tra Admin. Không in mật khẩu/token. `--write` thử mua → tủ → nấu → lịch sử,
dọn lô/mục mua tạo ra, nhưng giữ lịch sử nấu trên tài khoản test.
Đặt SMOKE_RECIPE_ID nếu muốn chỉ định công thức ổn định cho luồng write.

GitHub Actions `.github/workflows/backend.yml` dựng PostgreSQL 16, migrate và chạy
integration tests. Test OTP/FCM dùng transport giả lập, upload dùng file ảnh thật,
không gửi email/SMS/push tới người thật. Dịch vụ Firebase/Twilio và kiểm thử Android
trên điện thoại cần credentials/thiết bị để xác nhận end-to-end.
