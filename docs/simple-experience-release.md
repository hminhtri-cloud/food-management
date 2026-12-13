# Phát hành bản đơn giản hóa 1.1.0

## Điều kiện hiện chưa đạt

Ngày 12/12/2026: AWS lab explicit deny (`voc-cancel-cred`), SSH tới IP backend
đã biết timeout, API public HTTP 530. Không coi build local là deploy thành công.
Chủ tài khoản cần khôi phục phiên lab/quyền truy cập trước khi tiếp tục.
Không tạo EC2 thay thế và không thay IAM để vượt policy deny.

## Khi quyền truy cập và server được khôi phục

1. Xác định lại hai EC2 backend/Harbor; xác minh SSH host key đã tin cậy.
   Đừng giả định IP public cũ còn đúng. Kiểm tra PostgreSQL, tunnel và Docker.
2. Backup PostgreSQL, uploads và cấu hình hiện hành vào thư mục backup mới.
   Lưu số bản ghi user/recipe/ingredient/user_ingredients và đối chiếu ID tồn kho.
   Không dùng `migrate:fresh`, truncate hoặc thay database bằng database test.
3. Upload context chỉ gồm source cần build; loại `.env`, `.verification`,
   `node_modules`, `.git`, keys và APK. Dockerfile hiện dùng npm lockfile.
4. Dùng `scripts/harbor-build-push.py` trên Harbor, tag mới bất biến
   `simple-experience-20261212-1` (chọn tag khác nếu đã tồn tại).
   Giữ TLS verify; dùng robot pull-only hiện có, không in token hoặc mật khẩu.
5. Trên backend, giữ `.env.compose.previous` của image đang chạy; pin
   `BACKEND_IMAGE` bằng digest mới. Kiểm tra cấu hình compose trước cutover.
6. Chạy script `scripts/deploy-ec2-containers.sh` sau backup.
   Script chạy migration + seed, kiểm tra candidate User/Admin rồi mới cutover;
   rollback image khi thất bại. Migration mới là bổ sung, không xóa dữ liệu cũ.
7. Kiểm tra health User có `random-plans-v1`, `ingredient-defaults-v1`;
   route random/pantry không token phải 401, không phải 404. Admin Web/Swagger
   vẫn truy cập độc lập. Kiểm tra đăng nhập đúng cổng, không ghi thông tin nhạy cảm.
8. Đối chiếu dữ liệu trước/sau, kiểm tra 12 món tráng miệng, nhóm/đơn vị/mẹo chọn.
   Seed phải giữ tồn kho cá nhân nguyên lượng và đơn vị; không xóa user lạ.
9. Cài APK public 1.1.0, chạy smoke test kết nối hai cổng. Kiểm chứng riêng
   Gemini thật bằng tài khoản test/ảnh test được phép gửi; không gọi
   instrumentation transport giả lập là bằng chứng AI production.
10. Ghi digest, backup, kết quả health/dữ liệu/AI và APK SHA-256 vào REPORT.md.

Nếu cutover lỗi, dùng image đã pin trước đó; không khởi động PM2 song song
Docker đang giữ cổng 3000/3010. Không rollback database bằng cách ghi đè khi
chưa đánh giá dữ liệu mới phát sinh.
