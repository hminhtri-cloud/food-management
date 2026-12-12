# AI ảnh nguyên liệu, hóa đơn và hội thoại

## API User

| Method | Path | Response |
|---|---|---|
| POST multipart `image` | `/api/ai/recognize-ingredients` | `recognition:{model,items,requiresConfirmation:true}` |
| POST multipart `image` | `/api/ai/scan-receipt` | cùng cấu trúc, thêm merchant nếu đọc được |
| POST JSON | `/api/ai/chat` | `chat:{model,reply,advisoryOnly:true}` |
| POST JSON + `Idempotency-Key` UUID | `/api/ai/import` | `ingredients`, message, replayed khi retry |

Các API cần JWT USER; không có trên cổng Admin. Swagger User có request schema.
AI ảnh/hóa đơn/chat chia sẻ hạn mức 20 lần/giờ/user.

```json
{"message":"Tủ có gì để nấu tối nay?","history":[{"role":"user","content":"Tôi thích món luộc"}]}
```

```json
{"items":[{"ingredientId":1,"quantity":0.5,"unit":"kg","expiresAt":null}]}
```

Import không gọi AI, không cần Gemini key; chỉ nhận dữ liệu đã xác nhận. Một mục
không hợp lệ rollback toàn bộ. Cùng user/key/body trả lại cùng IDs, kể cả lô đã xóa
sau đó; không tự tạo lại. Khác body cùng key trả 409. Key được lưu theo user để
không trừ/mua/nhập lặp do retry hoặc phản hồi mạng không rõ.

## Cấu hình

Đặt `GEMINI_API_KEY` và `GEMINI_MODEL` trong môi trường backend, không đưa vào APK,
Docker image hoặc Git. Mặc định model theo tích hợp cũ; phải xác nhận model có
quyền truy cập trong tài khoản khi thử thật. Thiếu key trả 503, không giả kết quả.
Các request thật có thể phát sinh phí nhà cung cấp; bộ test chỉ mock transport.

## Quy tắc dữ liệu

- Ảnh server tối đa 5 MB, 16 triệu pixel, decode/re-encode trước khi gửi Gemini.
- Android giới hạn ảnh nguồn 20 MB/64 MP, downsample, áp dụng EXIF orientation,
  chuyển JPEG nhỏ và bỏ metadata, không xin quyền đọc toàn bộ thư viện.
- Chụp qua Camera hệ thống hoặc chọn ảnh. Cần đồng ý thông báo upload trước.
- Không đoán hạn dùng, cân nặng từ ảnh hoặc đổi giá tiền thành số lượng.
- Mỗi ảnh trả tối đa 20 dòng để nằm trong giới hạn structured-output của Gemini.
  Hóa đơn dài nên chia thành nhiều ảnh; mỗi lần xác nhận import tối đa 50 mục.
- Dòng chưa khớp chính xác tên chuẩn giữ `ingredientId:null`; Android cho chọn
  danh mục thật. Không tạo tên mới hoặc khớp substring tùy tiện.
- Tất cả checkbox ban đầu bỏ chọn; người dùng xem/sửa tên, lượng, đơn vị và hạn.
- Chat gửi tối đa 60 lô còn hạn của đúng JWT user cùng khẩu vị/dị ứng và tối đa
  12 tin gần nhất. Không gửi email/phone/token. Hội thoại không ghi vào DB.
- Chat không có tool ghi dữ liệu; lời gợi ý không đồng nghĩa đã lưu vào tủ/thực đơn.
- Không log body provider hay khóa; thống kê chỉ lưu operation/status/tokens.
- Provider lỗi 429/503, dữ liệu sai 502, quá hạn 504, nội dung bị chặn 422.

## Android

**Tất cả → Scan nguyên liệu / Scan hóa đơn / Chat với AI**.
Chỉ nút Xác nhận mới gọi import. Lưu cả batch atomic; khóa nội dung khi kết quả mạng
chưa rõ để retry cùng key/body. Rotation/process recreation giữ draft/import key
trong instance state, không tự gửi lại thao tác ghi.

## Kiểm thử

`test/assistant.integration.test.js` dùng ảnh JPEG thật + PostgreSQL thật và mock
provider. Kiểm tra role, input, dữ liệu hỏng, tên không khớp, nullable amount,
quyền riêng tư chat, metrics, provider lỗi, rollback và concurrent retry.
Android `AiContractsTest` dùng MockWebServer để đối chiếu method/path, multipart,
header idempotency, DTO và thông báo mismatch backend.
Đây không phải bằng chứng độ chính xác OCR/nhận diện trên ảnh thực tế của Gemini.
