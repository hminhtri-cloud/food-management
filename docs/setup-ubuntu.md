# Dựng backend bằng một lệnh trên VM mới

## 1. SSH vào VM Ubuntu 24.04 x64

Chạy bằng user thường có sudo, ví dụ `azureuser`. **Không chạy script trên Mac,
không `sudo python3` cả script và không chạy trên VM đang chứa backend cũ.**

VM cần có Internet, khoảng 2 vCPU/4 GiB RAM và ít nhất 6 GiB disk trống là mức
đề xuất cho lần build này, không phải cam kết công suất. Không tự tạo thêm VM
hoặc gói cloud trả phí nào. Mở SSH22 theo cấu hình Azure của anh trước.

Script thử `sudo -n true` trước. Nếu tài khoản Azure có sudo không cần mật khẩu
thì không gọi `sudo -v`, vì một số chính sách có thể khiến riêng lệnh này hỏi
mật khẩu dù các lệnh sudo thực tế đã được cho phép. Chỉ khi cần xác thực script
mới hỏi mật khẩu Ubuntu; đây không phải mật khẩu app/Azure hoặc file PEM.

## 2. Chạy

Ngay trong SSH Ubuntu:

```bash
curl --proto '=https' --tlsv1.2 -fL \
  "https://raw.githubusercontent.com/hminhtri-cloud/food-management/completion/20261214-ubuntu-setup/scripts/setup-ubuntu.py" \
  -o "$HOME/bepnha-setup.py" \
  && python3 "$HOME/bepnha-setup.py"
```

Đây là script do repo này cung cấp, được thực thi trên VM. Có thể mở/xem file
trước khi chạy. URL trên là nhánh phát hành script; mã ứng dụng mà script lấy
được cố định ở commit **3943d8a25bccbb19515c928638694acc6e565d11** (có User Web
và chức năng đổi quyền web-admin), không tự theo thay đổi mới của main.

Script tự:

1. Cài Docker, Compose và PostgreSQL16.
2. Lấy đúng source, tạo env/secret riêng ngoài build context.
3. Tạo role/database mới có marker sở hữu.
4. Backup trước migration, build image, migrate và seed.
5. Chạy hai API, chờ healthy và đối chiếu HTTP health/release/capability.
6. Hỏi email/mật khẩu ADMIN, nhập mật khẩu ẩn và không ghi vào source/log.
7. In lệnh mở Swagger từ Mac và lưu `~/bepnha-auto/setup-result.json`.

Các dòng `deprecated`, `npm warn` có thể xuất hiện trong log build. Chỉ kết
luận thành công khi script in **PASS** cuối cùng; lỗi sẽ in **ERROR** và exit
khác0. Health pass là kiểm tra khởi động/DB, không thay thế bộ test nghiệp vụ.

## 3. Tài khoản ADMIN

Cuối quá trình, điền email và mật khẩu anh muốn dùng trên **VM mới này**.
Enter ở email để bỏ qua. Không có credential mặc định trong GitHub.

- Tạo mới: password được bcrypt hash trước khi lưu.
- Email đã có nhưng password không khớp hoặc tài khoản không ACTIVE: dừng bước
  tạo admin, không reset mật khẩu/khôi phục tài khoản tùy tiện.
- Email đã có, ACTIVE và password khớp: có thể cấp ADMIN, thu hồi phiên cũ.
- Nếu đã đúng ADMIN: không đổi hash/password hoặc thu hồi phiên thêm.

Không dùng thông tin thật/quan trọng với mật khẩu demo yếu. Tài khoản trên
database sản phẩm hiện tại không tự xuất hiện trên VM mới.

## 4. Mở Swagger

Sau **PASS**, script in khối lệnh ghi rõ **CHỈ CHẠY TRÊN MAC**:

- Mở Terminal Mac mới, không dán trong cửa sổ SSH Ubuntu.
- Kiểm tra tên file `.pem` trong `SSH_KEY` đúng file của VM.
- Public IP được lấy từ Azure metadata nếu có. Nếu không lấy được, lệnh sẽ hỏi
  anh dán Public IP từ **VM Overview**, không in IP mẫu để chạy nhầm.
- Giữ lệnh SSH tunnel mở; nó đứng yên không có prompt là bình thường.

Truy cập trên Mac:

| Giao diện | URL |
| --- | --- |
| Swagger USER | http://127.0.0.1:13000/ |
| Swagger ADMIN | http://127.0.0.1:13010/ |
| Web-admin | http://127.0.0.1:13010/admin/ |
| User Web | http://127.0.0.1:13000/app/ |

Backend vẫn chạy trên Azure; `localhost` trên Mac chỉ là đầu SSH tunnel.
Script không sửa NSG, DNS, Cloudflare hoặc domain của hệ thống đang chạy.

## 5. Chạy lại và kiểm tra

```bash
# Nếu lần trước bị gián đoạn, chạy lại cùng script/thư mục.
python3 "$HOME/bepnha-setup.py"

# Chỉ kiểm tra cài đặt đã hoàn tất; không hỏi/tạo admin.
python3 "$HOME/bepnha-setup.py" --check

# Dựng tự động không hỏi tài khoản admin.
python3 "$HOME/bepnha-setup.py" --skip-admin
```

Lần cài đã hoàn tất: chỉ check health và tùy chọn tạo admin, **không seed lại,
không checkout, không deploy lại và không thay secret**. Không dùng script này
để tự nâng cấp một hệ thống đang có. Đổi `--source-ref` trên thư mục đã cài sẽ
bị từ chối.

Nếu lỗi giữa chừng, script giữ `.env`, marker, source và DB đã tạo để có thể
tiếp tục. Trường hợp dừng đúng giữa CREATE và COMMENT có thể cần kiểm tra thủ
công; script từ chối nhận một role/DB chưa có marker, không tự xóa để sửa.

## 6. Những trường hợp script dừng có chủ đích

| Thông báo | Anh cần làm |
| --- | --- |
| Role/database đã có từ trước | Dùng VM sạch; không DROP DB hoặc reset mật khẩu thử |
| Cổng3000/3010 đang dùng | Không tắt backend cũ; dùng VM khác hoặc kiểm tra dịch vụ |
| Thư mục có dữ liệu nhưng không có marker | Không xóa `.env`; dùng thư mục/VM mới phù hợp |
| Source/Compose có thay đổi riêng | Giữ thay đổi, kiểm tra thủ công thay vì ghi đè |
| Không đọc được health | Xem log bằng lệnh bên dưới, gửi phần lỗi đã che secret |
| Chạy trên Mac/root | Chạy trong SSH Ubuntu với user thường có sudo |

```bash
sudo docker compose -p bepnha-auto \
  --project-directory "$HOME/bepnha-auto" \
  --env-file "$HOME/bepnha-auto/.env.compose" \
  -f "$HOME/bepnha-auto/compose.yaml" \
  logs --tail 60 user admin
```

File backup ở `~/bepnha-auto/backups/` chứa cả env bí mật. Không đưa lên Git/video.
Tải bản sao ra khỏi VM để đề phòng tài khoản cloud bị khóa. Script kiểm tra dump
đọc được, **không tự restore thử hoặc rollback migration**.

## 7. Giới hạn

- Ubuntu24.04 x64; không chạy native Windows/macOS, không chạy nguyên script
  bằng root/cloud-init.
- AI/SMTP/SMS/FCM chưa được cấu hình tự động, không giả kết quả provider.
- API và DB chỉ nghe loopback; public HTTPS là quy trình riêng.
- Script không thay thế các bài kiểm thử API/Swagger và video tự thu giọng.
- Có unit tests và kiểm tra bootstrap bằng database test; không coi đó là đã
  chạy toàn bộ installer từ đầu trên mọi VM/Azure subscription.

## Kiểm thử mã script (cho người phát triển)

Không cần thêm thư viện Python:

```bash
python3 -m unittest discover -s test -p setup_ubuntu_test.py -v
python3 -m py_compile scripts/setup-ubuntu.py
```

Các test này dùng thư mục tạm và command giả, không chạy sudo/Docker hoặc thay
database/cloud thật. Kết quả kiểm thử cụ thể và giới hạn xem mục mới nhất trong
`REPORT.md`.
