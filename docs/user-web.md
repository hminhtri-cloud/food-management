# Bếp Nhà User Web

Web người dùng ở **`/app/` trên cổng User**, không phải `/admin/`.
Swagger vẫn giữ nguyên ở `/`. Không có dự án frontend thứ ba cần build:
Express phục vụ HTML/CSS/ES modules từ `src/user-web/`, cùng origin với API.
Dockerfile hiện có COPY toàn bộ `src`, nên một image chứa đủ User Web/Admin Web/API.

## Tài khoản và dữ liệu

- Dùng tài khoản **USER** như Android; đăng ký trên web tạo USER, không tự cấp ADMIN.
- Kho, mua sắm, kế hoạch, đánh giá, gia đình, khẩu vị và hồ sơ dùng chung DB/API
  với Android. Thay đổi từ thiết bị khác hiện khi tải lại, chưa có cập nhật realtime.
- Không sao chép thuật toán trừ kho/giữ chỗ/random sang browser: các thao tác này
  vẫn được backend kiểm tra quyền, transaction, revision và idempotency.
- Không có danh sách giả khi mạng lỗi, không tự chuyển request ghi sang chế độ
  “thành công offline”. Khóa form trong khi gửi, không tự retry lỗi mạng.
- Access/refresh token **chỉ ở bộ nhớ tab**, không lưu localStorage/sessionStorage.
  Reload toàn trang cần login lại; nút tải lại trong ứng dụng không kết thúc phiên.
  Đây là khác biệt có chủ ý với SessionStore/Keystore của Android, không tuyên bố
  là cơ chế lưu session native.

## Các khu vực

| Khu vực | Đã hiện thực trong web |
| --- | --- |
| Auth | Đăng ký/login email hoặc SĐT, quên/reset OTP qua API, logout |
| Home | Tổng hợp kho, sắp hết hạn, gợi ý thật, xếp bữa tự động, pet vào chat |
| Tủ lạnh | Camera/chọn ảnh là đường chính, nhập tay, số thập phân, đơn vị mặc định, nhóm, tìm kiếm, sắp xếp, sửa/xóa/điều chỉnh, hạn tăng/giảm theo ngày |
| Món | Việt/quốc tế, vùng, loại món checkbox ngang, search icon, đủ lượng, tự phân trang, yêu thích, nguồn/ảnh, cảnh báo kiêng, reviews, hệ số phần |
| Nấu | Cho phép thiếu kho, chỉ trừ lượng thật; manual lô/lượng; nguồn thiếu lượng mặc định dùng manual; lịch sử chi tiết; khóa UUID giữ qua retry |
| Mua sắm | Thêm/sửa/xóa, checkbox đã lấy, chia sẻ, chuyển một/nhiều mục đã chọn với lượng/hạn thực tế; tick không tự nhập kho |
| Lịch | 7 ngày/chuyển tuần, mở món từ kế hoạch, xóa; soạn nhiều món/nhiều bữa; giữ draft trong tab; preview giữ chỗ từ API; save revision không ghi đè |
| Tự xếp | 1–14 ngày, chọn bữa/mode/tráng miệng, preview rồi confirm bằng UUID; không tự sửa ngày có lịch |
| AI | Upload ảnh/hóa đơn có thông báo gửi Gemini; review không chọn sẵn; chỉ import dòng tick; chat hai phía, escaped text, history 12 tin gửi provider |
| Gia đình | Tạo/tham gia, tủ chung CRUD, đổi tên, mời/thu hồi, xóa/rời/chuyển chủ và quản lý thành viên theo quyền backend |
| Cá nhân | Hồ sơ/ảnh, khẩu vị/kiêng/dị ứng/pantry, email/SĐT, password, OTP verification, sessions/logout-all, xóa tài khoản |
| Hao hụt/nhắc hạn | Ghi nhận USED/EXPIRED/SPOILED/OTHER, xem điều chỉnh/thống kê theo nhóm đơn vị, danh sách sắp hết hạn |
| Giao diện | Desktop sidebar, mobile bottom navigation 5 mục, sáng/tối/hệ thống, keyboard/focus/dialog, không có nút Back ở Home |

## Khác biệt nền tảng phải biết

1. Chat lưu AES-GCM trong **IndexedDB của browser**, khóa CryptoKey không
   extractable, tách origin + user ID + định danh. Tối đa 500 tin; có nút xóa.
   Đây là mã hóa local at-rest, không bảo đảm chống JS độc hại đã chiếm origin.
   CSP/escape giảm nguy cơ XSS nhưng không thay cho kiểm toán bảo mật.
2. Không đồng bộ lịch sử local Android sang browser; backend chưa có lịch sử chat
   cloud. Khẩu vị/tồn kho đính kèm chat vẫn lấy từ tài khoản qua backend.
3. Cần HTTPS/localhost và browser hỗ trợ WebCrypto/IndexedDB. Nếu browser chặn
   lưu trữ/chế độ riêng tư không hỗ trợ, hiển thị lỗi, không nói đã lưu thành công.
4. File input `capture=environment` cho phép camera trên mobile; desktop thường
   mở chọn file, không giả là giao diện camera native. Ảnh ≤5MB, kiểm tra phía server.
5. **Chưa có Web Push nền**. Trang thông báo sửa lịch nhắc dùng chung với Android,
   nói rõ backend hiện chỉ đăng ký FCM ANDROID/IOS. Không đăng ký browser giả làm
   Android; danh sách nhắc hạn trong web vẫn hoạt động.
6. Hẹn giờ chỉ là timer tab; khi browser chạy nền/đóng tab không cam kết alarm
   native. Share dùng Web Share nếu có, không có thì mở nội dung để sao chép.
7. Không có offline writes/PWA service worker; không cache API/private data.
8. AI/OTP/SMS/push vẫn phụ thuộc cấu hình provider. UI test dùng AI stub không
   phải chứng minh Gemini live/OCR accuracy.

## Chạy

Backend đã migrate/seed như runbook Azure; chỉ cần chạy `server.js` hoặc Compose
User service rồi mở `http://127.0.0.1:3000/app/`. Nếu VM bind loopback, dùng
SSH `-L 13000:127.0.0.1:3000` và mở `http://127.0.0.1:13000/app/`.
Không mở trực tiếp 3000/5432 ra Internet. Public: `https://api.hminhtri.cloud/app/`.
Admin Web giữ riêng `https://admin-api.hminhtri.cloud/admin/`.

## Kiểm thử

```bash
# Dùng DB test riêng, migrate và seed trước. Không dùng DB người dùng!
DB_HOST=127.0.0.1 DB_USER=YOUR_LOCAL_PG_USER \
DB_NAME=food_user_web_test JWT_ACCESS_SECRET=isolated-test-only \
npm run test:user-web
```

`scripts/test-user-web.cjs` có guard DB_HOST/DB_NAME. Cài Playwright browser bằng
`npx playwright install chromium` khi cần; hoặc `CHROME_PATH` tới binary kiểm thử
đã có sẵn. Script chạy real HTTP/PostgreSQL, desktop + mobile viewport và stub
Gemini chỉ trong tiến trình test, không thêm endpoint bypass vào production.

Test bao phủ home, kho/expiry, mua sắm, món/review, nấu, lịch/soạn ngày/random,
scan 5→2, chat XSS/tọa độ/mã hóa/tách tài khoản, khẩu vị, tủ chung, notifications,
sessions, hao hụt và CSP. Các form OTP/SMS/push không được gọi provider live bởi suite.

`test/user-web.test.js` kiểm tra API client/token refresh, escape/safe URL,
idempotent payload replay, validation correction, date arithmetic và pagination.

HTML `/app/` gửi `Cache-Control: no-store, no-transform` để Cloudflare không
tự chèn analytics beacon trái với CSP `script-src 'self'`. Không thêm domain
analytics vào CSP chỉ để che lỗi. `no-transform` cũng có thể ngăn edge nén/sửa
HTML; chỉ HTML shell nhỏ có directive này, assets vẫn giữ header no-store gốc.

## Ảnh và kết quả 14/12/2026

- Backend suite 107/107, Admin Web 16/16, User Web 25/25.
- Public HTTPS browser smoke: register/login, 5 trang chính + chat, mobile, logout;
  không gọi AI, tài khoản kiểm thử riêng đã xóa. Original user/kho không đổi.
- Release `user-web-20261214-2`, local image ID
  `sha256:6074595cb29ea6dd61360d8c577eef1bfa9d198cc4ec4acc59b03c8aca0ff691`.

![Home desktop — ảnh chụp qua domain public bằng tài khoản kiểm thử](user-web-evidence/home-desktop-public.png)

![Home mobile — viewport browser, không phải ảnh chụp điện thoại vật lý](user-web-evidence/home-mobile-public.png)

![Chat mobile — dữ liệu fixture test, chuỗi HTML được hiển thị như chữ, không chạy script; không phải Gemini live](user-web-evidence/chat-mobile-fixture.png)

![Hóa đơn — fixture 5 dòng chọn 2, chưa gọi OCR live](user-web-evidence/receipt-fixture-two-of-five.png)
