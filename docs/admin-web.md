# Bếp Nhà Admin Web

## Truy cập

- Web: `https://admin-api.hminhtri.cloud/admin/`.
- Swagger vẫn ở `https://admin-api.hminhtri.cloud/`.
- Local: `http://127.0.0.1:3010/admin/` khi chạy `npm run start:admin`.
- Chỉ dùng tài khoản `ADMIN` đã cấp trên backend, không có mật khẩu mặc định.
- Tải lại hoặc đóng tab cần đăng nhập lại. Nút Đăng xuất thu hồi refresh token.

## Phạm vi

- Tổng quan: tổng người dùng/công thức/nguyên liệu, lượt AI, hoạt động công thức,
  công thức được xem nhiều, khoảng ngày UTC. Không tự bịa xu hướng tăng trưởng.
- Công thức: tìm kiếm, phân trang, lọc món Việt/quốc tế và loại món, thêm/sửa/xóa,
  nguồn hướng dẫn, ảnh URL hoặc upload, nhiều nguyên liệu và lượng thực.
- Định lượng nguồn chưa rõ: giữ `quantity=null` và yêu cầu ghi chú nguyên văn,
  không tự điền 1 g. Không cho trùng nguyên liệu trong công thức.
- Nguyên liệu, nhóm, vùng miền: CRUD với xác nhận xóa và lỗi tham chiếu rõ ràng.
- Người dùng: tìm/lọc, thông tin, khóa/mở khóa. Không tự cấp quyền hoặc tạo Admin.
  Không hiện thao tác khóa chính mình, server cũng kiểm tra lại.
- Đánh giá: tìm, lọc hiển thị và ẩn/hiện có xác nhận.
- AI: lượt thành công/lỗi, input/output token theo provider/model/tác vụ;
  không giả thành hóa đơn tiền.
- Tài khoản: thông tin, đổi mật khẩu và đăng xuất.

## Cách tổ chức

Web tĩnh dùng ES modules thuần, phục vụ bởi Express trên chính cổng Admin.
Không thêm runtime, container, framework build hoặc CDN bên thứ ba:

```text
src/admin-web/
  index.html         Shell, accessibility và entry point
  admin.css          Layout, màu, responsive và trạng thái
  app.mjs            Giao diện, biểu mẫu, navigation và API bindings
  core.mjs           API client, escape, URL và định dạng dùng chung
  mark.svg           Nhãn hiệu nhỏ, tự host
src/modules/admin/webRoutes.js
```

Dockerfile hiện đã copy `src/`, nên web đi cùng image backend. Không cần build
frontend riêng. Đường dẫn `/admin` chuyển đúng một lần về `/admin/`; không thay
Swagger, User API hoặc endpoint đang dùng bởi Android.

## Thiết kế và bảo mật

- Nền trắng ngà, chữ xám, một màu xanh trầm; font hệ thống, không tải font ngoài.
- Bảng, bộ lọc, khoảng trắng và typography ưu tiên thao tác; không gradient,
  glassmorphism, animation trang trí, emoji hoặc dashboard số liệu mẫu.
- Mobile dùng menu thu gọn và cuộn ngang bảng; có nhãn input, focus bàn phím,
  modal native, trạng thái tải/rỗng/lỗi và hỗ trợ reduced motion.
- JWT/refresh token chỉ ở bộ nhớ, không localStorage/sessionStorage/cookie.
  Đây là trade-off chủ động: giảm lưu token lâu dài, nhưng reload cần login lại.
- API cùng origin, không mở CORS, không gắn token cho ảnh nguồn bên ngoài.
- CSP không `unsafe-inline`/`unsafe-eval`, chống iframe, không sniff MIME, HTML
  không cache; mọi chuỗi từ API được escape trước khi render.
- Phân quyền do server xác nhận mỗi request; giao diện không phải lớp bảo vệ duy
  nhất. Form không chứa key Gemini hay credential hạ tầng.
- Lỗi mạng không tự gửi lại thao tác ghi. Access token hết hạn có một refresh
  đồng bộ rồi gửi lại yêu cầu bị từ chối 401; không chạy lại lỗi mạng tùy tiện.
- Ảnh tối đa 5 MB, backend decode/giới hạn pixel/đổi WebP. Ảnh upload bị bỏ dở
  được maintenance hiện có dọn; không tự xóa ảnh đang được tham chiếu.

## Kiểm thử

```bash
npm ci
npx playwright install chromium
# Hoặc chỉ định CHROME_PATH tới Chrome đã có trên máy.
DB_HOST=127.0.0.1 DB_NAME=food_completion_20261211 \
DB_USER=<local-role> JWT_ACCESS_SECRET=<test-only-secret> \
npm run test:admin-web
```

Database phải đã migrate/seed và là **database test trên localhost**. Công cụ từ
chối chạy với tên/host production, tự tạo tài khoản riêng rồi dọn fixture.
Không nhập mật khẩu production vào lệnh kiểm thử.

- `npm test`: 87 bài, gồm 6 bài mới về client/escape/CSP/refresh/session.
- Browser: 16 journeys với PostgreSQL + HTTP thật; không gọi Gemini hoặc SMS.
- Bằng chứng ở `.verification/admin-web/`, gồm `result.json` và 7 screenshot.
  Các ảnh dashboard ở đây là database test; không đại diện cho số liệu production.

Trạng thái triển khai thực tế và các giới hạn hạ tầng: xem `REPORT.md`.
