# Báo cáo hoàn thiện — 11/12/2026

> **Cập nhật Android sau cùng:** đã đủ ổ đĩa và chạy emulator thành công:
> **21/21 instrumentation tests**, gồm Camera hệ thống và 5 bài AI; **37/37 unit
> tests**, lint/debug/release R8 pass. UI dùng backend/DB local thật, riêng Gemini
> transport stub; provider thật được kiểm chứng production riêng bên dưới.
> Không còn bị chặn emulator, nhưng chưa thử điện thoại vật lý. Xem
> `../food-completion-android/REPORT.md` để biết APK public mới và bằng chứng.

> APK public cuối đã được cài lên emulator và thao tác đăng nhập User/Admin
> qua HTTPS: cả hai trả đúng lỗi tài khoản không tồn tại, không lỗi DNS/TLS.
> Không đăng ký hoặc thay dữ liệu cá nhân production; đây không phải phép thử
> đăng nhập thành công. Checklist bàn giao ở `../food-completion-android/HANDOFF.md`.

> **Trạng thái mới nhất:** backend đã chuyển sang Docker, image revision 2 đã lưu
> trên Harbor và pin bằng digest trên EC2. Scan ảnh, OCR hóa đơn, chat và thực đơn
> đã kiểm chứng thật qua domain public. Các đoạn “chưa deploy/thiếu key” phía dưới
> là nhật ký của lượt trước; xem phần cập nhật cuối để biết trạng thái hiện hành.

## Phạm vi và bằng chứng ban đầu

- Backend gốc: `../foof-management/food-management-backend`, HEAD `ab21c26`.
- Android gốc: `../foof-management/frontend`, HEAD `13fb6ee`.
- Có nhiều thay đổi chưa commit ở cả hai repo. Đã chụp trạng thái tracked/untracked
  vào worktree `../food-completion-backend` và `../food-completion-android`,
  nhánh `completion/20261211-backend` và `completion/20261211-android`.
  Không sao chép `.env`, credentials, backup hoặc sửa repo gốc.
- Health public trả 200 nhưng `swagger-ui-init.js?audit=<timestamp>` không chứa
  `/api/meal-plans/day`, `/api/meal-plans/preview`, `/api/households`,
  `/api/ai/recognize-ingredients`. Repo local đã có các route này.
  Đây là bằng chứng lệch phiên bản; chưa khẳng định deployment đã được sửa.

## Nhật ký quyết định

1. **Không viết lại nghiệp vụ đã có.** Kiểm thử snapshot hiện tại trước; bảo toàn
   thuật toán FEFO, revision thực đơn, phân quyền và dữ liệu của công việc trước.
2. **Database kiểm thử độc lập `food_completion_20261211`.** Tạo bằng PostgreSQL
   local, migrate/seed riêng; không chạy test lên database người dùng hoặc EC2.
3. **AI dùng Gemini ở backend.** Tái sử dụng tích hợp đang có thay vì thêm nhà cung
   cấp mới. Key chỉ từ môi trường; không hard-code trong APK hoặc image.
4. **Ba luồng AI là chỉ đọc/đề xuất.** Nhận diện ảnh, OCR hóa đơn và chat không tự
   ghi kho, thực đơn hay mua sắm. Kết quả cần xác nhận ID chuẩn, lượng và đơn vị.
   Không đoán cân nặng từ ảnh, không biến giá tiền thành lượng thực phẩm.
5. **Không gửi dữ liệu cá nhân không cần thiết cho AI.** Không gửi email, số điện
   thoại, mật khẩu/token; không lưu ảnh/chat vào DB mặc định. Giới hạn lịch sử,
   ảnh, thời gian và rate limit; thiếu key trả 503, không giả lập thành công.
6. **Frontend phân biệt lỗi nhập email và SĐT.** Ô email thiếu @ phải báo email
   không hợp lệ, không dùng validator identifier để báo nhầm SĐT như ảnh lỗi.
7. **Đóng gói chung một image, hai service user/admin.** Giữ PostgreSQL và tunnel
   trên host cho quá trình chuyển đổi ban đầu; bind API vào loopback, không mở
   database ra Internet. Không bake `.env` vào build context.
8. **Kiểm thử AI bằng transport giả.** Không tiêu phí API hay gửi ảnh của người
   dùng tới nhà cung cấp trong test. Test thật cần key và cấu hình dịch vụ.
9. **Khớp tên nguyên liệu chính xác sau chuẩn hóa dấu/hoa thường.** Không dùng
   substring rồi lấy bản ghi đầu tiên (dễ nhầm thịt gà/gan gà). Dòng chưa khớp được
   giữ trong UI để chọn lại từ danh mục, không âm thầm bỏ hoặc tạo nguyên liệu mới.
10. **Import AI atomic và chống lặp.** Một transaction cho 1–50 mục user xác nhận,
    UUID theo user/body; retry đồng thời chỉ tạo một lần, đổi body cùng UUID trả 409.
    Không phụ thuộc key AI để lưu kết quả đã được user xác nhận.
11. **Bổ sung health capabilities và lỗi phiên bản rõ ràng.** HTTP 200 của health
    không chứng minh backend có API mới; expose release/capabilities không chứa key.
12. **Fixture test sở hữu dữ liệu riêng.** Bộ recipe cũ chọn nguyên liệu đầu tiên
    trong DB, có thể trúng fixture suite khác không có category. Đã thay bằng
    category/regions/ingredients riêng, không sửa dữ liệu catalog để làm test pass.
13. **JDK portable và Docker Desktop có sẵn.** Không cài hoặc đổi Java toàn hệ thống;
    mở Docker Desktop đã cài để build image và smoke với PostgreSQL container riêng.
14. **Theo dõi AI thật, không log nội dung.** Ghi số lần, SUCCESS/ERROR và token do
    provider trả vào ai_usage_events cho dashboard Admin; không lưu prompt/ảnh/key.
    OCR dùng IMAGE_ANALYSIS để tương thích thống kê đã có.
15. **Tự phục hồi Harbor sau reboot.** AWS read-only xác nhận food-management đang
    ở `100.56.234.253`, food-harbor ở `52.23.216.205`. Đã SSH bằng host key cũ,
    không tắt kiểm tra host key. Chỉ sửa food-harbor; không sửa các máy microshop.
    Compose được phục hồi, tất cả component healthy. Thêm food-harbor.service
    oneshot với retry startup, enabled/active; không reboot máy để thử tùy tiện.
16. **Gia hạn chứng chỉ có hook và phục hồi proxy.** Inspect thực tế cho thấy cert
    nằm tại `/data/secret/cert/server.crt` và `server.key`, không phải thư mục dự đoán.
    Pre-hook dừng proxy khi đang chạy, post-hook bật lại kể cả validation thất bại,
    deploy-hook chép cert/key đúng owner 10000 rồi kiểm tra/reload nginx.
    Các file có sẵn được backup trước. Đã chạy deploy-hook với cert hiện tại và
    nginx -t/reload thành công; chưa xác nhận HTTP-01 dry-run vì DNS public còn IP cũ.
17. **Không deploy vòng qua Harbor hoặc ghi đè production tùy tiện.** Đã khôi phục
    registry trên host nhưng public DNS vẫn cũ; chưa push hoặc cutover backend.
    Cần sửa bản ghi Cloudflare trước để hoàn tất đúng pipeline đã yêu cầu.
18. **Không xóa dữ liệu của anh để chạy emulator.** Emulator 37 tăng userdata lên
    6 GiB và báo cần 7372.8 MB trong khi ổ chỉ còn khoảng 2–4 GiB. Đã thử partition
    nhỏ nhưng không khởi động được. Chỉ xóa archive JDK do lượt này tải sau khi
    checksum/extract thành công, không dọn/prune rộng cache hoặc file cá nhân.
19. **Model mặc định có đối chiếu nguồn hiện hành.** Tài liệu Google
    https://ai.google.dev/gemini-api/docs/models liệt kê `gemini-3.5-flash-lite`
    là stable, hỗ trợ tác vụ đa phương thức. Giữ model này của tích hợp cũ để
    không tự đổi sang model đắt hơn; quyền/quota thực tế vẫn cần API key để xác minh.

## Kiểm chứng đang thực hiện

- `npm ci`: 277 packages, audit 0 vulnerabilities.
- Fresh migration: tất cả 14 schema/migration chạy thành công.
- Seed: 105 món quốc tế + 81 món Việt; giữ nguyên định lượng nguồn chưa rõ.
- Lần test đầu trước seed: 71/74 pass; hai test phụ thuộc seed, một lỗi cleanup
  gia đình còn lô tủ lạnh tham chiếu. Sẽ sửa cleanup và chạy lại.
- Docker CLI có sẵn nhưng daemon local chưa chạy.
- Chưa có thiết bị ADB. JDK trong README không có trên máy; đang chuẩn bị JDK
  portable có kiểm tra SHA-256, không thay đổi Java hệ thống.

## Trạng thái bên ngoài

Chưa push image hoặc deploy backend mới lên EC2, chưa kiểm chứng gửi email/SMS/FCM
hoặc AI thật. Riêng Harbor đã được khôi phục và cài maintenance như nhật ký ở trên.
Không có kết quả kiểm thử thật nào được thay bằng dữ liệu giả để tuyên bố hoàn tất.

## Kết quả cuối của lượt làm việc

| Kiểm tra | Bằng chứng / kết quả |
|---|---|
| Backend cuối cùng | `.verification/backend-junit.xml` + `backend-summary.json`: **81 tests, 0 failures, 0 errors, 0 skipped** |
| Android unit | `../food-completion-android/app/build/test-results/testDebugUnitTest/`: **37 tests, 0 failures/errors/skipped** |
| Android compile/lint | Gradle `testDebugUnitTest lintDebug assembleDebug assembleRelease`: **BUILD SUCCESSFUL**, R8 release thành công |
| Hợp đồng API | **104 khai báo Retrofit, 112 method/path cụ thể** khớp OpenAPI, gồm các resource Admin |
| Cấu trúc Android | `tools/check_structure.py`: **58 Activities**, XML và Java layout refs hợp lệ |
| Image | `food-management-backend:completion-20261211`, **linux/amd64**, non-root UID 1000, không chứa `/app/.env` |
| Container smoke cuối | **PASS**: hai cổng + PostgreSQL container riêng, migrate/seed, register/login, Soạn ngày/preview, AI thiếu key, Swagger, bcrypt/sharp native |
| Production Compose | `docker compose config --quiet`: thành công với biến kiểm thử không chứa secret |
| Harbor live trên host | HTTPS có kiểm tra cert qua `curl --resolve ...:127.0.0.1`: **7 component healthy** |
| Khởi động Harbor | `food-harbor.service`: **active/enabled**; chưa reboot-test |
| TLS deploy hook | Certificate valid; `nginx -t` thành công, reload thành công |

### Artifact

- Debug APK: `../food-completion-android/app/build/outputs/apk/debug/app-debug.apk`
  (10,161,085 bytes), SHA-256
  `653e1eec72184cbe75868b8471b3afc1198417190341939f92237963c4f461ab`.
- Release APK unsigned: `../food-completion-android/app/build/outputs/apk/release/app-release-unsigned.apk`
  (2,764,564 bytes), SHA-256
  `0c4697472532019c79c9cb2d6e02abe77d62d05ff1f0a419ac992c61f92f91a0`.
  Không tự tạo keystore hoặc ký giả release.
- Local image build cuối: manifest list digest
  `sha256:c7e83b262cce372cd6b01a86a006b43835dd2ad2077ee7c50dfbffc60ac1d247`.
  Đây là digest build local, **không phải bằng chứng đã push lên Harbor**.

### Blocker tại thời điểm kết thúc lượt trước (xem cập nhật tiếp bên dưới)

1. **Gemini key chưa có cả local lẫn `.env` EC2 backend** (đã kiểm tra chỉ trạng thái,
   không in giá trị). Cần đặt `GEMINI_API_KEY` an toàn trong môi trường backend để
   thử AI thật. Không yêu cầu dán key vào chat. Twilio/FCM cũng chưa có credentials;
   test SMS/push hiện dùng transport giả, không phải bằng chứng gửi thật.
2. **Cloudflare A `harbor.hminhtri.cloud` còn trỏ IP cũ `54.210.118.252`.**
   AWS xác nhận IP hiện tại của food-harbor là **`52.23.216.205`**. Chưa có kết nối
   Cloudflare được cấp quyền để đổi DNS. Cần đổi record về IP hiện tại, DNS only.
   Vì vậy chưa push/pull registry public, chưa cutover backend sang Docker và chưa
   thể xác nhận HTTP-01 renewal dry-run end-to-end. EC2 không có IP cố định nên
   record phải được cập nhật khi stop/start; không tự tạo thêm tài nguyên tính phí.
3. **Thiếu dung lượng chạy Android emulator:** công cụ fail-fast ghi rõ chỉ còn
   **3.84 GiB**, cần tối thiểu **8 GiB**. Chưa có thiết bị ADB. Cần giải phóng dung
   lượng hoặc kết nối thiết bị để chạy các journey/UI tests và camera thật.
   Không tuyên bố full Android E2E pass dựa trên unit test/build.

Mã nguồn, image và APK đã có để tiếp tục. Repo gốc, database production và hai app
PM2 backend không bị ghi đè/chuyển đổi trong lượt này. Lỗi route ở bản public vẫn
cần triển khai backend tương thích; không thể sửa deployment chỉ bằng rebuild APK.

## Tiếp tục sau khi chủ hệ thống bổ sung key

- Key được thêm ở `.env` của repo gốc trên Mac, không phải worktree hoặc EC2.
  Đã gọi GET metadata model Gemini bằng header khóa, nhận **HTTP 200** và xác nhận
  `generateContent` được hỗ trợ; không in key hoặc gọi tác vụ AI tính token trong
  bước xác minh này.
- Đã chuyển **chỉ GEMINI_API_KEY và GEMINI_MODEL** sang `.env` EC2 backend qua SSH,
  backup `.env.before-completion-ai` quyền 600. Không chép secret vào image.
- AWS xác nhận IP lại đổi: backend `35.175.175.106`, Harbor `3.93.62.207`. DNS
  Cloudflare hiện trả đúng `3.93.62.207`; public Harbor health trả 7 component healthy.
- Quyết định: build/push trực tiếp trên máy Harbor từ source whitelist thay vì
  chờ Docker Desktop local đang phản hồi chậm. Môi trường build cùng x86_64 với EC2.
  Archive chỉ có code/SQL/lockfile, không có `.env`, media, database dump hoặc key.
- Quyết định: credentials admin dùng trong Docker config tạm trên Harbor, xóa khi
  kết thúc push; tạo robot **pull-only** riêng cho máy backend. Không dùng admin
  Harbor làm runtime credential trên backend.
- Trước cutover: tạo custom dump bằng đúng PostgreSQL client trên EC2, dùng snapshot
  nhất quán cho dump/counts, backup uploads/.env/PM2, rồi mới migrate/containerize.
- Đang thực hiện build/push và chuẩn bị Docker. Chưa ghi nhận cutover thành công
  trước khi có health và smoke thực tế.

### Kết quả triển khai và lỗi thực tế đã xử lý

- Backup production trước migration: `/home/ubuntu/food-backup-before-docker-NetAXuNP`.
  Manifest snapshot: users=20, ingredients=7, recipes=3, user_ingredients=10,
  refresh_tokens=96; kèm custom dump, env và PM2 dump riêng tư.
- Đã build và push image đầu lên Harbor; EC2 pull bằng robot chỉ có quyền pull.
  Sau migration, seed thêm 105 món quốc tế và 81 món Việt, không ghi đè kho cũ.
- Candidate port 13000 xác nhận DB, route thực đơn và AI key trước khi dừng PM2.
  Cutover đầu thành công: Docker user/admin healthy, public health trả capabilities
  và aiConfigured=true; Swagger public có day plans/chat/OCR đúng cổng User.
- Lần chạy đầu dừng an toàn trước cutover do Compose tạo uploads bind mount với
  owner root. Chỉ đổi owner thư mục mới này sang UID 1000; không chown đệ quy ảnh.
- Kiểm thử Gemini thật: nhận diện cà chua thành công. OCR trả provider HTTP 400
  vì schema 50 phần tử có quá nhiều trạng thái (lỗi không xuất hiện với mock).
  Đã giảm còn 20 mục/ảnh, thêm assertion chống regression. Một lần gọi kiểm tra
  schema nhỏ sau đó trả provider 503 high-demand; không giả thành thành công.
- Image sửa OCR được push dưới tag mới `completion-20261211-2`, digest
  `sha256:b2e81cc3f369978789adf4222a4fe12dea4da513c80b1636924847d1bf83756d`.
  Không ghi đè tag đã triển khai. Giữ `.env.compose.previous` để rollback về
  image trước; nếu rollback Docker cũng lỗi mới dùng PM2 gốc.

### Bằng chứng production revision 2

- Hai container `food-management-user-1` và `food-management-admin-1` đều healthy,
  dùng digest revision 2 ở trên. Public health trả release `completion-20261211-2`,
  capabilities đúng cổng và `aiConfigured:true`.
- Key chỉ ở runtime: `uid=1000`, `bakedEnvFile=false`, `aiKeyInRuntime=true`.
  `ss` xác nhận chỉ listen `127.0.0.1:3000` và `127.0.0.1:3010`; tunnel và PostgreSQL
  giữ nguyên trên host, không public port database.
- `.verification/live-ai-output.txt` ghi kiểm thử **Google Gemini thật** qua
  `https://api.hminhtri.cloud`, không dùng transport giả:
  - Soạn ngày GET / preview / PUT: thành công.
  - Ảnh công khai từ TheMealDB: nhận diện **Cà chua**, confidence **0.98**.
  - Hóa đơn tự tạo, không PII: **Cà chua 0.5 kg**, **Rau muống 1 bó**; giá tiền
    không bị dùng thành lượng. Hai API chỉ phân tích, tủ vẫn rỗng trước xác nhận.
  - Import rõ ràng tạo một lô; retry cùng UUID trả cùng ID, tủ vẫn chỉ một lô.
  - Chat trả lời dựa trên **0.5 kg cà chua** của chính tài khoản thử, advisoryOnly
    true và không ghi thêm/xóa kho.
  - Ba usage events thật đều SUCCESS: ảnh **5035/72**, hóa đơn **1235/83**,
    chat **286/117** input/output tokens theo response provider.
- Tài khoản thử, lô tủ và kế hoạch được dọn sau kiểm thử; chỉ giữ metric không
  định danh. Không dùng ảnh, hóa đơn, mật khẩu hoặc tài khoản cá nhân của anh.
- Mã nguồn vẫn ở các worktree completion; repo Git gốc không bị ghi đè hoặc tự
  push. Production chạy image, vì vậy `git pull` repo cũ không cập nhật container.
- Phần Android còn bị chặn: máy vẫn chỉ còn khoảng 3.6 GiB và không có thiết bị
  ADB. Unit/lint/build đã pass, nhưng chưa thể tuyên bố đã thử camera/UI trên máy
  thật. APK debug có sẵn, cần cài bản mới để có ba màn AI.
- Kiểm tra sau khi dọn fixture production: **20 users, 440 ingredients,
  193 recipes, 10 user_ingredients**. Số tài khoản/lô cá nhân bằng snapshot trước
  triển khai; catalog tăng do seed đã chủ động bổ sung, không phải dữ liệu giả UI.
- Certbot production host chạy `renew --cert-name harbor.hminhtri.cloud --dry-run`:
  **“all simulated renewals succeeded”**, exit 0. Pre/post hook dừng rồi bật proxy
  thành công; public Harbor sau đó vẫn có 7 component healthy. Docker Compose ghi
  tiến độ lên stderr nên Certbot gọi là “error output”, không phải hook exit lỗi.
- Bộ test local sau patch schema OCR được chạy lại: **81/81 pass**, 0 error/skip.
  Artifact release/image production hiện hành là revision 2, không phải digest
  local ban đầu ở phần lịch sử.
