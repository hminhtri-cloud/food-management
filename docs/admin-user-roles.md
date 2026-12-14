# Quản lý quyền USER / ADMIN

## Đăng nhập demo

Tài khoản demo do chủ dự án chỉ định đã được cấp ADMIN một lần trong database
Azure. Không có password mặc định trong mã nguồn, image hoặc API đăng ký.
Không reset mật khẩu tài khoản khi migrate/seed/deploy lại.

Mật khẩu yếu và email dùng hộp thư công khai chỉ phù hợp dữ liệu demo, không dùng
cho production hoặc dữ liệu cá nhân. Mật khẩu/tokens không được lưu trong report,
ảnh, Git hoặc log kiểm thử.

## Web-admin

1. Đăng nhập tại `/admin/`.
2. Mở **Người dùng**, tìm đúng email/tài khoản.
3. Với tài khoản ACTIVE, chọn **Chuyển thành ADMIN** hoặc **Chuyển thành USER**.
4. Đọc tên tài khoản/quyền mới trong dialog, chọn **Xác nhận**.
5. Tài khoản đổi quyền phải đăng nhập lại tại đúng cổng.

Không hiện nút đổi quyền cho tài khoản LOCKED/DELETED. Backend vẫn kiểm tra lại,
không tin trạng thái hoặc nút hiển thị trên trình duyệt. Nếu tự hạ quyền khi còn
một admin khác, web xóa phiên khỏi bộ nhớ và về màn đăng nhập.

## API

```http
PATCH /api/admin/users/{id}/role
Authorization: Bearer <admin-access-token>
Content-Type: application/json

{"role":"ADMIN"}
```

- 200: `user` với role mới, không có hash/password/token.
- 400: role/body/id sai; role chỉ nhận USER hoặc ADMIN.
- 401/403: chưa đăng nhập, phiên bị thu hồi hoặc không còn quyền ADMIN.
- 404: không có user; route không được mở trên portal USER.
- 409: user không ACTIVE hoặc hạ quyền admin hoạt động cuối cùng.
- Cùng role hiện có: no-op, không thu hồi phiên thêm lần nữa.
- Đổi role thật: tăng `token_version`, revoke mọi refresh token của người đích;
  access token cũ cũng bị từ chối. Không thay mật khẩu hoặc dữ liệu nghiệp vụ.

Role/status changes dùng transaction và advisory lock chung, kiểm tra lại người
thực hiện sau khi chờ lock. Hai lần hạ quyền đồng thời không được làm mất toàn bộ
admin đang hoạt động. Các thay đổi quyền trực tiếp bằng SQL của người vận hành
không thuộc cơ chế đồng bộ endpoint này.

Health admin có capability `admin-user-roles-v1`. Không cần migration mới; dùng
role/status/token_version đã có. API Android/kho/món/mua sắm/thực đơn không đổi.

## Kiểm chứng

`test/admin-roles.integration.test.js` chạy trong schema riêng của database test,
kiểm tra phân quyền, promote/demote, thu hồi access/refresh, no-op, admin cuối và
race condition. `scripts/test-admin-web.cjs` kiểm tra xác nhận/hủy, self-demotion
và lỗi admin cuối trên browser thật.
