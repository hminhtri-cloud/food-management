# Azure — dựng mới, không phục hồi dữ liệu AWS

> **Lưu ý cập nhật User Web:** phần migrate/seed bên dưới dành cho lần dựng mới
> ban đầu. Các lần cập nhật giao diện sau đó **không reset/migrate/seed lại dữ
> liệu người dùng**. Release User Web ban đầu `user-web-20261214-2` được nâng lên
> `user-web-20261214-3` cho giao diện gọn, meal-course filters/reroll và dọn tủ.
> Backup riêng trước nâng cấp: `backups/before-userweb-refinement-20261214/`
> (DB, uploads, env/compose), đã sao ra Mac tại thư mục private ngoài repo.
> Rollback cấu hình từ `.env.compose.before-refinement`, chạy Compose up hai
> portal; không restore DB đè lên dữ liệu mới chỉ để rollback giao diện.

Ngày 14/12/2026, chủ dự án xác nhận bỏ dữ liệu cũ và dựng mới trên Azure.
Không restore bản dump tháng 11/12 tìm thấy trên Mac. Những số liệu bảo toàn
dữ liệu AWS ở báo cáo cũ chỉ là bằng chứng của lần deploy AWS trước đó.

## Kiến trúc

- Ubuntu 24.04 x64, PostgreSQL 16 trên host, Docker cho hai portal User/Admin.
- Build image ngay tại VM từ source được Git theo dõi; không phụ thuộc EC2,
  Harbor, registry private hay khóa AWS.
- `compose.yaml` dùng được trên Linux Azure: `network_mode: host`, API bind
  `127.0.0.1:3000/3010`, PostgreSQL giữ loopback; không mở các cổng này ra Internet.
- Cloudflare Tunnel giữ hai domain API nên APK public hiện tại không phải đổi URL.
  Chỉ chuyển quyền chạy tunnel sau khi backend mới vượt qua kiểm tra nội bộ.
- `.env` riêng ngoài source/build context, quyền 0600; mật khẩu DB và JWT
  sinh ngẫu nhiên mới. Cấu hình AI/SMTP hiện có được chuyển riêng, không in giá trị
  hoặc đưa vào Git/image. Không coi việc có cấu hình là kiểm thử nhà cung cấp.
- Không sao chép chứng chỉ quản trị toàn tài khoản Cloudflare lên VM; VM chỉ
  cần credential của named tunnel.

## Thư mục trên VM

`/home/azureuser/food-management/`:

- `source/`: Dockerfile, package lock, entry points, `src/`, `database/`, `scripts/`.
- `.env`: cấu hình bí mật ứng dụng.
- `.env.compose`: image local, đường dẫn env/uploads và release.
- `compose.yaml`: cấu hình chạy chung của repo.
- `uploads/`: bind mount ghi ảnh của cả hai portal, chủ sở hữu UID 1000.
- `backups/`: bản dump và uploads; phải tải bản sao ra khỏi VM.

## Chạy và kiểm tra

Sau khi cài Docker, Compose v2 và PostgreSQL, tạo role `food_app`
không có quyền superuser/createdb/createrole và database mới do role đó sở hữu.
Không đưa mật khẩu vào dòng lệnh hoặc lịch sử shell.

```bash
cd /home/azureuser/food-management
sudo docker build -t food-management/backend:azure-20261214-1 source
sudo docker compose --env-file .env.compose --profile tools run -T --rm migrate </dev/null
sudo docker compose --env-file .env.compose --profile tools run -T --rm seed </dev/null
sudo docker compose --env-file .env.compose up -d --wait user admin
sudo docker compose --env-file .env.compose ps
curl -fsS http://127.0.0.1:3000/api/health
curl -fsS http://127.0.0.1:3010/api/health
```

`.env.compose` dùng `BACKEND_IMAGE=food-management/backend:azure-20261214-1`,
`APP_ENV_FILE=/home/azureuser/food-management/.env`,
`UPLOADS_PATH=/home/azureuser/food-management/uploads`,
`APP_RELEASE=azure-fresh-20261214-1`.

Chỉ khởi động Cloudflare Tunnel sau khi hai portal healthy và kiểm tra routes,
đăng ký/đăng nhập, soạn bữa, pantry, nấu thiếu kho thành công. Đối chiếu public
health có release Azure mới để tránh nhầm response từ máy cũ.

## Tài khoản và giới hạn

- Đây là database mới: tài khoản AWS cũ không tự xuất hiện; phải đăng ký lại.
- Seed chỉ tạo danh mục, không tạo mật khẩu admin mặc định. Chỉ cấp quyền ADMIN
  cho tài khoản đã được chủ dự án xác nhận, không tự nâng quyền người đăng ký.
- Chưa kiểm thử Gemini/SMTP/SMS/FCM live thì không tuyên bố các tích hợp đó pass.
- Việc dựng mới không xóa máy, disk hay backup AWS; không có khôi phục dữ liệu
  người dùng từ AWS trong lần triển khai này.

## Kết quả triển khai thực tế

- Image local: `sha256:188ec4ddaaf8b3d578f3a343a1c12278e8eae307945b7d5dc5edf0321f0a6312`.
- User/Admin containers healthy; Docker, PostgreSQL và cloudflared đều enabled/active.
- Sau seed và dọn tài khoản test: **0 users, 446 ingredients, 205 recipes, 0 fridge**.
- `api.hminhtri.cloud` và `admin-api.hminhtri.cloud` đã trỏ sẵn vào cùng named
  tunnel; không cần thay DNS record. Connector mới chạy trên Azure, public
  health xác nhận release `azure-fresh-20261214-1`.
- HTTPS thật: hai health, hai Swagger và Admin Web HTTP 200.
- Local và public đều pass: đăng ký 201, đăng nhập 200, soạn ngày GET/PUT 200,
  lưu lại không trùng; nấu thiếu kho 201/retry 200 cùng session; generate 200,
  confirm 201/retry 200; user gọi quản trị bị từ chối 403, admin đăng nhập và đọc
  thống kê 200. Tài khoản kiểm thử riêng đã xóa trong `finally`.
- Không gửi request sinh AI hoặc email/SMS trong smoke test này.
- Backup mới tại `backups/fresh-20261214/`; đã restore thử sang database tạm,
  đối chiếu 0/446/205 thành công rồi xóa database tạm do kiểm thử tạo.
- Có bản backup riêng ngoài VM trên Mac:
  `~/food-azure-private-backups/fresh-20261214-private.tar.gz` (0600 trong thư mục
  0700, chứa cả env bí mật, tuyệt đối không đưa lên Git/bộ bàn giao công khai).
