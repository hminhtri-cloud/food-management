# Mở backend cho thầy truy cập Internet bằng HTTPS

Script: `scripts/publish-ubuntu.py`. Đây là **bước sau khi cài backend** bằng
`setup-ubuntu.py`, không thay thế bước tạo VM/cài backend.

Mục tiêu: thầy mở link HTTPS từ máy bất kỳ, không cần file PEM hay SSH tunnel.
Không mở public cổng3000/3010/5432. Database, tài khoản và uploads được giữ nguyên.

## 1. Chuẩn bị một lần trên Cloudflare

Cần có tài khoản quản lý domain đang dùng Cloudflare DNS.
Ví dụ dưới đây dùng **domain demo riêng**, không thay hai domain production.

1. Trong Cloudflare Dashboard → **Networking → Tunnels** → **Create a tunnel**.
2. Tạo **tunnel mới**, ví dụ `bepnha-demo-final`, loại remotely-managed cloudflared.
   Không lấy token hoặc sửa tunnel production đang chạy.
3. Ghi lại **Tunnel ID**.
4. Ở bước hướng dẫn cài connector, lấy **riêng token** từ lệnh mẫu. Không chạy
   lệnh `cloudflared service install ...` của Dashboard, vì script bên dưới
   sẽ cài service riêng; cũng không dán cả lệnh đó vào ô token.
5. Mở tunnel → **Routes → Add route → Published application** và thêm:

| Hostname ví dụ | Service type | Service URL |
|---|---|---|
| `demo-api.hminhtri.cloud` | HTTP | `127.0.0.1:3000` |
| `demo-admin-api.hminhtri.cloud` | HTTP | `127.0.0.1:3010` |

Đổi domain nếu anh dùng domain khác. **Path để trống**, không thêm `/api`.
Không đặt Service URL là public IP, IP Mac hoặc port13000.
Dashboard tạo bản ghi DNS khi thêm published route; không ghi đè record đang dùng.

Nếu wizard bắt kết nối connector trước mới cho thêm Routes: chạy script để
connector lên trước. Script có thể báo chưa đạt HTTPS vì chưa có route; thêm
hai route xong chạy lại với `--check`. Không cần xóa hoặc cài lại backend.

**Token là bí mật:** chỉ nhập ở lời nhắc ẩn trên VM. Không gửi vào chat, source,
video, command line hoặc chụp ảnh màn hình token. Đây là tunnel token, không phải
Cloudflare API token, API key Gemini hay mật khẩu ứng dụng.

## 2. Trong SSH Ubuntu của VM demo

Ubuntu24.04 x64, chạy bằng `azureuser` có sudo. Backend User/Admin phải healthy.

```bash
curl -fL \
  "https://raw.githubusercontent.com/hminhtri-cloud/food-management/feat/20261214-public-https/scripts/publish-ubuntu.py" \
  -o "$HOME/bepnha-public.py" \
  && python3 "$HOME/bepnha-public.py"
```

Script hỏi:

1. Domain Swagger USER, không có `https://`.
2. Domain Swagger ADMIN.
3. Tunnel ID của tunnel demo mới.
4. Tunnel token — nhập ẩn, không hiện ký tự là bình thường.

Script tự:

- Kiểm tra backend local, release và việc API/DB không nghe ngoài loopback.
- Tải binary cloudflared Linux x64 từ release chính thức trên GitHub, kiểm tra
  SHA256 do GitHub công bố. Nếu không có checksum thì dừng, không tải/chạy tùy tiện.
- Cài service riêng `bepnha-public.service`, tự chạy khi VM khởi động.
- Giữ token root-only, chuyển vào service bằng systemd credentials; không đưa
  token vào process arguments và không cần chứng chỉ quản lý cả tài khoản.
- Thử HTTPS hai hostname, chỉ báo PASS khi health đúng portal và release local.

Chờ HTTPS/DNS/chứng chỉ có thể mất vài phút. Script chờ có giới hạn; nếu chưa
PASS, kiểm tra Dashboard rồi chạy lệnh kiểm tra bên dưới. Nó không tự xóa tunnel
hoặc tắt backend khi bước kiểm tra public thất bại.

## 3. Link đưa cho thầy

Nếu dùng đúng các hostname ví dụ:

- Swagger USER: `https://demo-api.hminhtri.cloud/`
- User Web: `https://demo-api.hminhtri.cloud/app/`
- Swagger ADMIN: `https://demo-admin-api.hminhtri.cloud/`
- Admin Web: `https://demo-admin-api.hminhtri.cloud/admin/`

Đây là địa chỉ public, **không cần mở Terminal Mac hoặc giữ SSH tunnel**.
VM và service cloudflared vẫn phải chạy. API có bảo vệ vẫn cần đăng nhập đúng
USER/ADMIN; không tắt auth để “thầy vào được”.

Vì public Internet, nên dùng mật khẩu demo riêng đủ mạnh, không đặt secret/data
quan trọng vào tài khoản demo. Nếu dùng Cloudflare Access bổ sung, cần cho thầy
đăng nhập được; Access redirect sẽ làm bước health của script không PASS.

## 4. Kiểm tra và vận hành

```bash
# Chỉ kiểm tra lại; không hỏi token hay cài/restart service.
python3 "$HOME/bepnha-public.py" --check

# Kiểm tra trạng thái mà không in process arguments/journal có thể nhạy cảm.
sudo systemctl is-active bepnha-public.service

# Chỉ khi cần khởi động lại connector do script này tạo.
sudo systemctl restart bepnha-public.service
```

Khi kết thúc đợt demo và không còn cần thầy truy cập, có thể đóng riêng
connector này mà không xóa backend/database:

```bash
sudo systemctl disable --now bepnha-public.service
```

Không chạy lại bằng hostname/Tunnel ID khác để thay deployment đang có;
script sẽ từ chối. Không xóa marker hoặc token file để thử qua lỗi.

File quản lý:

- `/etc/bepnha-public/managed.json`: marker và hostname/Tunnel ID, không có token.
- `/etc/bepnha-public/tunnel.token`: bí mật, root-only.
- `/opt/bepnha-public/cloudflared`: binary riêng, không sửa binary cloudflared khác.
- `/opt/bepnha-public/release.json`: phiên bản và SHA256 đã cài.
- `/etc/systemd/system/bepnha-public.service`: service riêng.

Token cần tồn tại trên VM để connector chạy sau reboot. “Không lưu vào Git”
không có nghĩa là token không được lưu ở đâu cả.

## 5. Giới hạn và xử lý lỗi

- **Không có domain trong Cloudflare:** script này không tự mua domain, đăng ký
  tài khoản hay tạo domain ngẫu nhiên. Không dùng Quick Tunnel cho link nộp lâu dài.
- **Backend local chưa healthy:** hoàn tất `setup-ubuntu.py` trước.
- **Có cloudflared khác/production trên VM:** dừng có chủ đích; dùng VM demo mới,
  không dừng/xóa tunnel cũ để vượt kiểm tra.
- **403/404/502/1033 hoặc chưa có DNS:** kiểm tra published route, tunnel Healthy,
  chứng chỉ TLS, Cloudflare Access, hostname và outbound TCP/UDP7844 của VM.
  Script không tự mở NSG/firewall.
- **Mất mạng lúc cài:** có thể chạy lại cùng cấu hình. Nếu có binary nhưng chưa
  lưu checksum marker thì script dừng để kiểm tra thủ công, không tự ghi đè.
- **Đổi token:** chưa có lệnh rotate tự động. Rotate trong Dashboard rồi xử lý
  file secret có kiểm soát; không dán token vào command line hoặc gửi cho agent.
- **Health PASS:** xác nhận public HTTPS đúng portal/release, không kiểm tra mọi
  nghiệp vụ và không xác nhận độc quyền hostname đang trỏ về một VM. Trong Dashboard
  cần kiểm tra tunnel mới và các connector của nó, không dùng chung tunnel cũ.
- **Không sửa lỗi Gemini region:** Cloudflare Tunnel chỉ đưa request vào backend;
  gọi Gemini vẫn xuất phát từ VM. Nếu cần AI, đặt VM ở vùng được Gemini hỗ trợ,
  ví dụ Singapore, và cấu hình key hợp lệ riêng.
- Script không migrate, seed, reset password, chỉnh source hay tạo dữ liệu mới.

## Kiểm thử

```bash
python3 -m unittest discover -s test -p publish_ubuntu_test.py -v
python3 -m py_compile scripts/publish-ubuntu.py
```

Các test offline dùng mock, không chạy sudo, cài binary, thay DNS hoặc dùng token
thật. Có kiểm tra metadata release chính thức, nhưng **chưa cài end-to-end trên
VM demo mới**; không coi unit tests là bằng chứng tunnel thật đã hoạt động.

Tài liệu chính thức đã đối chiếu:

- https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/get-started/create-remote-tunnel/
- https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/configure-tunnels/run-parameters/#token-file
