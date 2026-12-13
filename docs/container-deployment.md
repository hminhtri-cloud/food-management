# Harbor → EC2 (giữ PostgreSQL/tunnel)

Một image chạy hai command. Host network chỉ dùng Linux EC2.
`BIND_HOST=127.0.0.1` không public API trực tiếp; tunnel cũ dùng port 3000/3010.

## Build/push

Docker daemon cần đang chạy. Dùng robot account có push/pull project; không nhúng
credentials vào image. Build AMD64 cho EC2 x86_64 dù Mac là ARM64:

```bash
docker login harbor.hminhtri.cloud
docker buildx build --platform linux/amd64 --load \
  -t harbor.hminhtri.cloud/food-management/backend:completion-20261211-2 .
docker push harbor.hminhtri.cloud/food-management/backend:completion-20261211-2
```

Lưu digest từ push, dùng `backend@sha256:...` khi deploy thay vì `latest`.

## Trước khi chuyển

1. Backup DB bằng pg_dump phù hợp phiên bản server và sao lưu uploads. Không dùng
   pg client cũ hơn server (image này không chứa công cụ backup PostgreSQL).
2. Tạo `.env.compose` theo `.env.compose.example`. APP_ENV_FILE trỏ `.env` hiện tại.
   UPLOADS_PATH phải là thư mục ảnh hiện tại, không thay bằng volume trống.
   UID node trong image là 1000: kiểm tra quyền đọc/ghi uploads trước.
3. `chmod 600 .env .env.compose`; thêm GEMINI_API_KEY/GEMINI_MODEL nếu dùng AI.
4. Login Harbor trên EC2 bằng robot account chỉ có pull.

```bash
docker compose --env-file .env.compose config --quiet
docker compose --env-file .env.compose pull user admin
docker compose --env-file .env.compose run --rm migrate
```

Migration additive, không xóa dữ liệu cũ. Seed tùy chọn:
`docker compose --env-file .env.compose run --rm seed`.
Không chạy integration tests lên production.

## Cutover sau khi backup/migrate/pull thành công

```bash
pm2 stop food-user food-admin
docker compose --env-file .env.compose up -d --wait user admin
curl --fail http://127.0.0.1:3000/api/health
curl --fail http://127.0.0.1:3010/api/health
curl --fail https://api.hminhtri.cloud/api/health
```

Health user phải có `day-plans-v1`, `ai-receipts-v1`, `ai-chat-v1`, không chỉ 200.
Kiểm tra Soạn ngày và scan/chat với tài khoản test trên APK mới.
Không xóa PM2 apps trước khi xác nhận; sau khi xác nhận `pm2 save` lưu trạng thái
đã dừng để PM2 không tranh port khi reboot.
Nếu có worker food-reminders, giữ worker cũ đến khi chuyển Firebase riêng; không
khởi động hai worker tùy tiện.

## Rollback

```bash
docker compose --env-file .env.compose stop user admin
pm2 restart food-user food-admin --update-env
pm2 save
```

Không chạy `down -v`, không tự xóa/rollback schema. Restore vào database mới khi cần.

## Harbor HTTPS

Đã inspect mount thực tế và cài pre/deploy/post hooks trên food-harbor. Pre-hook
dừng proxy để giải phóng port 80, post-hook bật lại kể cả khi cấp chứng chỉ lỗi.
Deploy-hook chép cert mới vào `/data/secret/cert` và reload nginx. Xem REPORT.md
để biết kết quả dry-run thực tế; không suy luận đã gia hạn từ việc web truy cập được.

## Vận hành sau khi đã chuyển sang Docker

Release hiện hành bổ sung Admin Web: `admin-web-20261212-1`, digest
`sha256:07c4df13dcc9463f4d58a15efe1b4e472bf33ea37b6e4dada98f9b9cdff1caf4`.
Web ở `https://admin-api.hminhtri.cloud/admin/`, Swagger giữ `/`.
Xem `admin-web.md` cho chức năng và bảo mật; các tag completion ở ví dụ trước
là lịch sử, không phải release mới nhất.

Hai EC2 đã dùng mapping registry nội bộ `harbor.hminhtri.cloud → 172.31.33.97`
trong `/etc/hosts` với marker `food-managed-private-registry`; file gốc có backup.
Không tắt kiểm tra TLS. DNS public Harbor vẫn cần cập nhật khi public IP EC2 đổi;
ở lượt 12/12/2026 IP mới là `54.81.47.148`. Xác nhận lại IP trước khi sửa DNS,
không giả định IP public sẽ luôn giữ nguyên.

Thư mục deploy EC2: `/home/ubuntu/food-container-deploy`. Database/SMTP/Gemini vẫn
ở `/home/ubuntu/food-management/.env`; image không chứa file này.

```bash
cd /home/ubuntu/food-container-deploy
sudo docker compose --env-file .env.compose ps
sudo docker compose --env-file .env.compose logs --tail 50 user
sudo docker compose --env-file .env.compose stop user admin
sudo docker compose --env-file .env.compose up -d --wait user admin
```

**Sau khi sửa `.env`**, phải tạo lại container để Docker đọc env_file mới; chỉ
`restart` không cập nhật environment:

```bash
sudo docker compose --env-file .env.compose up -d --force-recreate --wait user admin
```

Không `pm2 restart food-user/food-admin` khi container đang chạy vì sẽ tranh port.
PM2 cũ vẫn giữ nguyên source, saved stopped, chỉ dùng cho rollback có kiểm soát.
Không chạy `down -v`. Đổi code cần build/push image mới và cập nhật digest trong
`.env.compose`, không chỉ `git pull` repo cũ.
