# Báo cáo hoàn thiện — 11/12/2026

## Script public HTTPS cho VM demo — 14/12/2026

- Thêm `scripts/publish-ubuntu.py`, `docs/public-https.md` và
  `test/publish_ubuntu_test.py`. Chạy sau setup backend Ubuntu24.04 x64,
  không thay API/UI/schema hoặc dữ liệu.
- Dùng Cloudflare remotely-managed tunnel **demo riêng**. Cần chủ domain tạo
  tunnel, hai published routes và lấy token một lần trong Dashboard; script
  không tự đăng ký/mua domain hoặc chỉnh DNS/tunnel production.
- Connector/service/binary riêng; từ chối symlink, file/thư mục không thuộc
  root hoặc không có marker, cloudflared đang chạy ở deployment khác, hai
  hostname và Tunnel ID production đã biết. API/DB phải giữ loopback.
- Token nhập ẩn, lưu root-only, dùng systemd `LoadCredential`/`--token-file`,
  không nằm trong process arguments, source hoặc log do script in.
  SHA256 binary đối chiếu digest release chính thức trước khi cài.
- Kiểm tra HTTPS hai hostname đúng portal/release; có `--check` không cài,
  không start/restart service; public health không đạt thì không báo PASS.
- **24/24 public-installer unit tests pass** (offline/mock), tổng
  **62/62** khi chạy cùng bộ setup Ubuntu; Python compile,
  `git diff --check` pass. Metadata GitHub release chính thức đã kiểm tra:
  `cloudflared 2026.12.0`, digest SHA256 có sẵn và URL đúng repository.
- **Chưa chạy installer end-to-end hoặc dựng tunnel thật trên VM mới**.
  Không chỉnh hạ tầng Cloudflare/Azure, secret, domain hay database production.
  Việc public HTTPS không khắc phục hạn chế vùng địa lý của Gemini.

## Sửa bước kiểm tra sudo của installer — 14/12/2026

- VM mới có `sudo -n true` thành công nhưng `sudo -v` vẫn hỏi mật khẩu.
  Installer trước đây gọi `sudo -v` vô điều kiện, gây chặn cài đặt không cần thiết.
- Thử lệnh sudo không tương tác trước; nếu được phép thì không gọi `sudo -v`.
  Chỉ xác thực tương tác khi kiểm tra đầu thất bại, sau đó xác nhận lại quyền.
  Không sửa sudoers, đặt lại mật khẩu hay thay đổi quyền tài khoản Ubuntu.
- **38/38 installer tests pass**, gồm 3 test mới cho sudo không mật khẩu,
  sudo cần xác thực và xác thực thất bại dừng trước khi cài. Python compile và
  `git diff --check` pass. Không chạy installer trên VM Azure thật trong lượt sửa.
- Có thể tải script mới và chạy lại cùng `--source-ref`/thư mục cũ để tiếp tục;
  không xóa marker, `.env` hoặc database để xử lý lỗi sudo.

## Gộp các nhánh backend vào main — 14/12/2026

- Nền `origin/main` tại `775a41f` đã bao gồm admin-roles qua PR #4.
  Gộp tiếp `completion/20261211-backend` tại `f81f063` và
  `completion/20261214-ubuntu-setup` tại `b50b261`, giữ nguyên lịch sử.
- Giải quyết xung đột nội dung duy nhất ở `REPORT.md` bằng cách giữ cả báo cáo
  phân quyền lẫn các cập nhật User Web/Android mới. Không bỏ thay đổi nghiệp vụ.
- Kiểm tra bản đã gộp bằng PostgreSQL local database tạm, migrate và seed mới:
  **123/123 backend**, **35/35 setup**, **20/20 Admin Web browser journeys**,
  **32/32 User Web browser checks** pass, không skip/failure.
  Contract Android **110 khai báo Retrofit / 118 method-path** khớp OpenAPI.
- Database tạm đã xóa sau kiểm tra; AI browser tests dùng stub,
  không gọi provider live, không ghi vào dữ liệu tài khoản thật.
- Evidence riêng tại `.verification/{backend,setup,admin-web,user-web,android-contract}.txt`.
  Không chạy lại Android instrumentation trong tác vụ merge vì không có
  thay đổi mã Android; không chiếm dụng/reset máy giả lập đang dùng ở phiên khác.
- Đây là cập nhật Git, **không deploy lại Azure, không đổi database/secret
  production, không xóa các nhánh đã gộp**, không chỉnh worktree `main` cũ.

## Script cài VM Ubuntu mới — 14/12/2026

- Nhánh riêng `completion/20261214-ubuntu-setup`, kế thừa `3943d8a`;
  không ghi đè các thay đổi đang làm ở worktree khác.
- `scripts/setup-ubuntu.py`: Python standard library, Ubuntu24.04 x64,
  chạy bằng user có sudo. Cài Docker/Compose/PostgreSQL16, lấy app cố định
  tại `3943d8a25bccbb19515c928638694acc6e565d11`, sinh secret riêng,
  backup DB/uploads/env, build/migrate/seed và chờ HTTP health đúng release.
- Thư mục mặc định `~/bepnha-auto`; role/database có installation marker.
  Từ chối DB/role/thư mục/cổng/Compose project không thuộc lần cài này.
  Không DROP database, reset password, ghi đè source/Compose đã sửa hoặc
  thay NSG/DNS/domain. Cài đã hoàn tất chỉ check health và tùy chọn admin;
  `--check` không tạo/cấp quyền tài khoản.
- ADMIN nhập tương tác, password ẩn, không nằm trong command arguments hay
  source. Tài khoản đã có phải ACTIVE và password khớp; không tự reset.
- In hướng dẫn tunnel chỉ chạy trên Mac; thử lấy Public IP từ Azure metadata,
  nếu không có thì hỏi nhập IP thật thay vì đưa placeholder chạy nhầm.
- **35/35 unit tests pass**, mock commands và thư mục tạm.
  **5/5 bootstrap integration pass** trên PostgreSQL local database tạm:
  tạo ADMIN, chạy lại giữ hash/session, promote và revoke sessions,
  từ chối password sai, giữ nguyên tài khoản LOCKED. Database tạm đã dọn.
- **116/116 backend regression pass**; Python compile, bootstrap JavaScript
  syntax và `git diff --check` pass. Evidence riêng trong `.verification/`.
- **Chưa chạy installer end-to-end trên VM Azure trắng**. Không thay đổi
  production hoặc VM demo hiện có, không phát sinh cuộc gọi provider AI.
  Không coi unit/integration tests là bằng chứng cài VM mới đã được chạy thật.
- Lệnh chạy, an toàn, xử lý lỗi và giới hạn: [docs/setup-ubuntu.md](docs/setup-ubuntu.md).

## Quyền quản trị và tài khoản demo — 14/12/2026

- Làm trên nhánh/worktree riêng `completion/20261214-admin-roles`, kế thừa
  `211b318` để giữ nguyên User Web vừa triển khai ở phiên khác.
- Tài khoản demo do chủ dự án chỉ định đã tồn tại, ACTIVE và mật khẩu yêu cầu
  khớp. Chỉ nâng đúng tài khoản đó lên ADMIN, không reset password hoặc ghi
  credential vào source. Đã xác nhận đăng nhập public Admin 200, statistics 200.
  Không tự tạo lại/reset admin sau mỗi seed/deploy.
- Thêm **PATCH /api/admin/users/{id}/role** và Swagger. Chỉ ADMIN đổi quyền
  user ACTIVE. Tăng token_version, revoke refresh sessions khi đổi role thật;
  cùng role là no-op. Không lộ password/hash/token trong response.
- Web-admin → Người dùng → Chuyển thành ADMIN/USER → Xác nhận; có hủy.
  Tự hạ quyền khi còn admin khác thì về login; chặn admin hoạt động cuối cùng.
- Role/status mutations dùng transaction, advisory lock chung và kiểm tra
  quyền người thực hiện lần nữa sau khi chờ lock; test hai thay đổi đồng thời.
- **Backend 116/116 pass**, không skip/error/failure, gồm 9 bài role mới.
  **Admin Web 20/20 browser journeys pass**, **User Web 25/25 pass**;
  có ảnh `.verification/admin-web/08-role-promoted.png`,
  `09-last-admin-protection.png`. Chromium cached được truyền bằng CHROME_PATH.
  Contract Android **109 khai báo/117 method-path** pass; không đổi API Android.
- Đã deploy Azure image `food-management/backend:admin-roles-20261214-1`,
  image ID `sha256:ddf993c2887edcfb80950d8a318b0cfacb09000d5e6d7cdcf6f71c51d64817b6`.
  Hai container healthy; release public `admin-roles-20261214-1`;
  health admin có `admin-user-roles-v1`. Không cần migration/seed mới.
- Candidate xác minh DB/Swagger role route/User Web trước cutover; cấu hình
  deploy có kiểm tra thay đổi đồng thời và rollback image/config cũ khi lỗi.
  Backup trước deploy ở `backups/before-admin-roles-20261214`, đã tải riêng ra
  Mac ngoài repo (có env bí mật, tuyệt đối không đưa vào bộ bàn giao/Git).
- Public HTTPS đã thử bằng tài khoản tạm riêng: USER đổi quyền bị 403;
  promote/demote 200; access token cũ 401; đăng nhập mới đúng portal 200.
  Tài khoản tạm đã xóa, phiên xác minh admin đã logout.
- Đã mở web-admin public bằng browser thật: tài khoản demo đăng nhập được,
  trang Người dùng hiện đúng quyền/nút đổi role; logout xong. Ảnh riêng
  `.verification/admin-web/live-demo-admin.png`, không commit thông tin đăng nhập.
- User Web/Admin Web/hai Swagger/health/asset role đều 200. Trước/sau deploy
  và dọn test: **2 users, 205 recipes, 446 ingredients, 0 fridge** không đổi.
  Evidence `.verification/admin-roles-public.txt`, `admin-roles-public-health.json`,
  `admin-roles-retention.txt`, `admin-roles-deploy.txt`.
- Hướng dẫn: [docs/admin-user-roles.md](docs/admin-user-roles.md).
  Mật khẩu yếu/mail dùng một lần là lựa chọn demo của chủ dự án, không phải
  cấu hình an toàn cho dữ liệu thật. Không có cuộc gọi AI hoặc gửi mail/SMS mới.

## Web + Android: bỏ lọc vùng, back và dọn đúng nhóm — 14/12/2026

- Sửa cả User Web và Android **1.3.1 (versionCode 5)**; lưu quy ước sửa/kiểm thử
  song song vào `AGENTS.md` hai repo. [Chi tiết](docs/navigation-and-scope.md).
- Bỏ lọc Bắc/Trung/Nam và Việt/nước ngoài ở UI User; request tất cả, không áp vùng
  mặc định cũ. Bỏ ưu tiên ngầm món Việt khi random ALL; không xóa metadata/API cũ.
- Back các màn con, món về nơi mở và giữ bộ lọc; Android có toolbar/back stack
  và fallback Món ngon khi mở chi tiết độc lập.
- “Không còn trong tủ” cần chọn lý do, không tự hiểu đã ăn. Dọn nhóm chỉ gửi
  snapshot lô đang hiển thị, giữ nhóm khác và lô bị lọc ẩn. Xác nhận ghi rõ phạm vi.
- **114/114 backend, 32/32 User Web, 16/16 Admin Web, 42/42 Android unit,
  35/35 Android instrumentation** pass. Debug/release R8 build, lint pass;
  **110 Retrofit / 118 method-path** khớp. AI test là stub, không gọi provider live.
- Bằng chứng: `.verification/navigation-backend-junit.xml`,
  `navigation-test-user-web.txt`, `navigation-test-admin-web.txt`; Android
  `.emulator/navigation-full-instrumentation.txt` và các ảnh native mới.
- **Chưa deploy bản này lên Azure** do SSH/HTTP/DNS timeout. Không thay production,
  không reset DB; các mục deploy phía dưới là lịch sử phiên bản trước.

## User Web tinh gọn theo ảnh góp ý — 14/12/2026

- Gia vị gom một mục, mô tả tên gọn; giữ lượng/tình trạng trong mục mở rộng.
  Nguyên liệu chính vẫn hiển thị lượng riêng. Không đổi logic pantry/dị ứng.
- Nhãn “Phần ăn”, nút + cạnh Tủ lạnh mở 3 cách nhập; nhóm đồ sống/tươi/gia vị/khô.
  Quay lại ở Đi chợ và modal ảnh/hóa đơn; không có Back dư thừa ở Home.
- Xếp món theo cuisine/vùng/tất cả-yêu thích-đã nấu, số món từng loại cho mỗi bữa.
  Nút ↻ đổi riêng ngày **trong preview chưa lưu**, tránh lại món vừa bỏ, giữ ngày
  khác; không ghi đè ngày đã lưu. FRIDGE giữ cả kho của các ngày preview còn lại.
- Mua tất cả từ cuối list, chọn sẵn cả mục chưa tick và xem lại lượng/hạn một lần.
  Dọn tủ phải gõ XÓA, snapshot-checked/atomic, lô mới và lịch sử giữ nguyên;
  không tác động tủ người khác. Trái cây có “Đã ăn hết”, không cần ghi đã nấu.
- Không tự xóa trái cây sau 48 giờ. Gợi ý hạn cho lô mới có điều kiện/sửa được:
  thịt gia cầm/xay/hải sản 1 ngày, thịt nguyên miếng 3, rau nhắc kiểm tra 2,
  cam/bưởi nguyên quả ngăn mát 14; không gán mọi gia vị 6 tháng.
  Nguồn, điều kiện và khác biệt chất lượng/an toàn: [food-storage.md](docs/food-storage.md).
- Kiểm thử cuối: **114/114 backend**, **31/31 User Web**, **16/16 Admin Web**;
  Android **109 khai báo / 117 method-path** khớp. Browser có thêm menu +,
  bulk mua chưa tick, grouping, phần ăn, cấu hình 2 mặn/1 canh/1 tráng miệng,
  reroll không đổi ngày kề, back và default citrus/USED/dọn tủ.
  `.verification/user-web-refinement-junit.xml`, `refinement-test-user-web.txt`,
  `refinement-test-admin-web.txt`; viewport mobile 390px không tràn ngang.
- Image `food-management/backend:user-web-20261214-3`,
  ID `sha256:c9e462509becafaa28b0d9b46bfa92ff734437c7d4816f8324820a75d37068d1`.
  Candidate User/Admin đạt health rồi cutover, hai container healthy; không
  migrate/seed/reset. Snapshot ngay sau deploy giữ **2 users, 46 lô, 56 kế hoạch,
  72 mục đi chợ**, hash nội dung bốn bảng không đổi.
- Backup DB/uploads/env/compose trước deploy đã sao riêng off-host, không đưa vào
  Git. Chi tiết hành vi và giới hạn: [User Web](docs/user-web.md).
- Public HTTPS mobile browser pass: đăng ký/login tài khoản riêng, menu +,
  cam gợi ý 14 ngày, USED không cần nấu, mua tất cả 2 dòng chưa tick, dọn tủ chỉ
  tài khoản test, công thức thật gom gia vị và 3 ngày preview/đổi riêng ngày giữa
  không ghi DB. Không gọi AI. Tài khoản test đã xóa. Sau smoke, snapshot 4 bảng
  gốc vẫn không đổi; hai health đúng release, SHA-256 JS/CSS public khớp source,
  hai Swagger và Admin Web 200. `.verification/refinement-public/`,
  `refinement-public-health.json`, `refinement-retention.txt`.

## User Web — 14/12/2026 (bản đầu, trước tinh gọn)

- **Web người dùng đã deploy:** https://api.hminhtri.cloud/app/ .
  Admin giữ https://admin-api.hminhtri.cloud/admin/ ; Swagger ở `/` hai portal.
- Dùng cùng USER/API/database với Android, không nhân đôi business logic.
  `src/user-web/` chứa HTML/CSS/ES modules, Express route ở
  `src/modules/account/userWebRoutes.js`; không cần npm build frontend riêng.
- Home/tủ/món/lịch 7 ngày/soạn nhiều bữa/random/đi chợ/checkbox/nấu/lịch sử,
  scan có review/import chọn lọc, chat hai phía, gia đình/tủ chung, khẩu vị,
  hồ sơ, bảo mật, nhắc hạn và hao hụt. Chi tiết: [User Web](docs/user-web.md).
- Desktop sidebar, mobile bottom navigation; bộ lọc cuộn theo list, search icon,
  auto-pagination, expiry day steppers; không có Back ở Home.
- Chat AES-GCM trong IndexedDB, non-extractable key, tách origin/tài khoản.
  Không đồng bộ lịch sử local Android. Session token chỉ ở memory tab, không
  lưu localStorage/sessionStorage; reload toàn trang cần login lại.
- **107/107 backend tests**, không skipped/error/failure:
  `.verification/user-web-backend-junit.xml`, `user-web-backend-summary.json`.
- **25/25 User Web browser checks** HTTP/PostgreSQL thật, viewport desktop/mobile:
  gồm scan 5→2, chat mã hóa/tách tài khoản/XSS, nấu nhận response bị đứt rồi retry
  cùng UUID không trừ hai lần, revision 409 giữ draft/không ghi đè thiết bị khác.
  `.verification/test-user-web-final.txt`, `user-web/result.json`, ảnh cùng thư mục.
  AI transport là stub trong tiến trình test, không phải provider live.
- **16/16 Admin Web journeys** pass lại; contract Android vẫn **109/117** khớp.
- Production image local `food-management/backend:user-web-20261214-2`,
  ID `sha256:6074595cb29ea6dd61360d8c577eef1bfa9d198cc4ec4acc59b03c8aca0ff691`.
  Candidate được kiểm tra trước cutover; hai container healthy, release
  `user-web-20261214-2`, capability `user-web-v1`. Không migrate/seed lại production.
- Backup trước deploy `backups/before-userweb-20261214` trên Azure và bản dump
  riêng `~/food-azure-private-backups/before-userweb-20261214.dump` trên Mac.
  Sau deploy/public smoke: **1 user gốc, 0 lô giữ nguyên**, hash snapshot bằng nhau.
  Không in/export danh tính, mật khẩu hay token thật.
- Public HTTPS browser đã pass đăng ký/login, Home/kho/món/lịch/chat rỗng/account,
  mobile viewport và logout; tài khoản test đã xóa. Hai health/Web/Swagger 200,
  SHA-256 module public khớp source local. `.verification/user-web-public/`,
  `user-web-public-health.json`, `user-web-retention.txt`.
- Có phát hiện Cloudflare auto-inject analytics bị CSP chặn ở bản deploy đầu;
  bản cuối dùng `no-store, no-transform` cho HTML, không nới script-src sang bên
  thứ ba. Public browser test cuối không có lỗi runtime/CSP.
- Giới hạn: chưa Web Push nền (không giả browser là Android); timer cần tab còn
  hoạt động, camera tùy browser; AI/OTP/mail/SMS/FCM live chưa được xác nhận mới.
  Không tuyên bố tương đương tuyệt đối native/đã kiểm toán bảo mật.

## Azure dựng mới — 14/12/2026 (triển khai ban đầu)

- Theo quyết định của chủ dự án: **không cần dữ liệu cũ**, dựng database mới.
  Không tuyên bố đã chuyển/khôi phục dữ liệu AWS. Các mục AWS bên dưới là lịch sử.
- Đã triển khai source 1.3.0 trên Ubuntu 24.04 x64 Azure; Docker build tại VM,
  không còn phụ thuộc Harbor/AWS. Quy trình: [Azure runbook](docs/azure-fresh-deployment.md).
- Hai API và PostgreSQL chỉ bind loopback. Docker/PostgreSQL/cloudflared
  enabled + active; User/Admin containers healthy.
- Public health cả hai domain xác nhận **`azure-fresh-20261214-1`**.
  Hai Swagger và Admin Web đều 200; APK giữ nguyên hai URL public.
- Database sau dọn smoke test: **0 tài khoản, 446 nguyên liệu, 205 món, 0 lô kho**.
  Phải đăng ký tài khoản mới. Không có admin/mật khẩu mặc định.
- Smoke cả local và HTTPS public pass đăng ký/đăng nhập, soạn bữa GET/PUT,
  retry không trùng, nấu thiếu kho, generate/confirm/retry và phân quyền User/Admin.
  Evidence: `.verification/azure-local-smoke.txt`, `azure-public-smoke.txt`,
  `azure-public-health.json`, `azure-runtime.txt`.
- Backup đã tải riêng ra Mac ngoài repo; **restore thử thành công** vào DB tạm,
  có kết quả `.verification/azure-restore.txt`. Không đưa env/backup riêng lên Git.
- Chuyển riêng cấu hình Gemini/SMTP hiện có nhưng chưa gọi sinh AI/gửi mail;
  không xác nhận Gemini, SMTP, SMS hoặc FCM live trong lần này.
- APK public 1.3.0 cũng đã smoke đăng nhập User/Admin trên emulator với backend
  Azure: nhận đúng phản hồi HTTPS từ chối tài khoản không tồn tại. Contract
  checker pass 109 khai báo/117 method-path, structure checker pass.

## Bản 1.3.0 — nấu linh hoạt và lịch tuần, 13/12/2026

- Quyết định đầy đủ: [`docs/usability-1.3.md`](docs/usability-1.3.md).
- Nấu thiếu kho với `allowMissing:true`, chỉ trừ lượng thật; không âm kho,
  không dùng lô hết hạn hoặc đoán lượng nguồn. Retry không đếm nấu hai lần.
- Mở rộng alias pantry, gồm đường trắng tiếng Việt/Anh. Scan chọn dòng nào
  mới thêm dòng đó; mặc định không chọn hết. List món gọn, tìm bằng icon,
  một nút kiểu món, checkbox phân loại ngang, tự phân trang; lịch 7 ô ngày.
- Backend **98/98 tests pass**, Admin Web **16/16** browser journeys pass lại.
  Bằng chứng `.verification/ux13-backend-junit.xml`, `ux13-backend-summary.json`.
- **Đã deploy production** `usability-20261213-1`, digest
  `sha256:04f4893286f6068139f71f29421653bb90190bd9d9aa0dd120e67c39d3f98b9f`.
  Đây là cập nhật mới hơn các blocker AWS/SSH được ghi ở các mục lịch sử bên dưới.
- Backup `/home/ubuntu/food-backup-before-usability13-20261213`.
  Users 22→22, nguyên liệu 440→446, công thức 193→205.
  Toàn bộ **89 lô tủ lạnh** có snapshot hash trước/sau giống nhau
  `e71aea7a082c8a10052837375de8aa9b`; không ghi đè/xóa dữ liệu user.
- User/Admin healthy; public health/Web/Swagger 200. Xác minh qua HTTPS thật
  nấu thiếu kho 201, generate 200, confirm 201, retry 200; test account đã xóa.
  `.verification/ux13-public-verification.txt`, `ux13-public-health.json`.
  API xếp tự động không còn bị thiếu trên server.
- Android: **33/33** bài instrumentation pass trên emulator với HTTP/PostgreSQL
  thật và Gemini giả lập; sau sửa mũi tên/lưu thứ khi chuyển tuần, bài lịch tuần
  pass lại **1/1**. Unit Android **39/39**, build debug/release và lint pass.
  Contract checker: **109** khai báo Retrofit/**117** method-path khớp.
- Giới hạn giữ nguyên: chưa kiểm tra máy Android vật lý, chưa có khóa ký release
  của chủ sở hữu; Harbor public DNS chưa sửa (pull qua private route); SMTP,
  Twilio và FCM không được xác nhận mới trong đợt này.

## Chỉnh theo phản hồi dùng thật — 13/12/2026, bản 1.2.0

- Chi tiết phạm vi/lý do: [`docs/usability-1.2.md`](docs/usability-1.2.md).
- Android bỏ back ở Home; chat lưu mã hóa theo tài khoản/thiết bị, bong bóng
  Anh/Bếp hai phía; header soạn bữa cuộn cùng món, bộ lọc nâng cao thu gọn;
  hạn dùng chọn số ngày +/−; checkbox đi chợ; bỏ thao tác/form bị trùng.
- Backend source đã có API soạn ngày/preview/generate/confirm. Thêm test route
  và deployment gate để không đưa image thiếu API xếp tuần vào vận hành.
- Backend lượt mới **95/95 pass**, không failure/error/skip:
  `.verification/ux-backend-junit.xml`, `.verification/ux-backend-summary.json`.
  Admin Web **16/16** Chrome/HTTP/PostgreSQL thật pass lại.
- Kiểm tra live: health 200, release `admin-web-20261212-1`; day/preview 401
  khi không token, generate/confirm **404**. Không giả lỗi này đã sửa trên server.
- AWS MCP hiện token expired; SSH địa chỉ backend cũ timeout. Cần khôi phục
  quyền truy cập/IP hiện tại để backup + deploy API mới. Chưa tác động production.
- Android **30/30 instrumentation pass**, gồm 4 bài mới; đã xem ảnh chat hai
  phía, checkbox, hạn dùng số ngày và màn món sau khi header cuộn khỏi màn hình.
  Bằng chứng `../food-completion-android/.emulator/ux-full-instrumentation.txt`.
  Unit **39/39**, lint 0 errors (443 warnings), debug + release R8 build thành công.
  HTTP/PostgreSQL thật trong integration; AI transport giả lập, chưa test Gemini live mới.
- Chốt bảo vệ xóa chat lúc request đang chạy: **2/2 targeted chat tests pass** lại.
  APK public 1.2.0 (debug signed) ở `../food-delivery-1.2.0-20261213/`;
  SHA-256 `ff3e9048b970ac9bba3123391390db89639434cb855971d975e127f1fd055b8c`.

## Cập nhật Git — 13/12/2026

- Theo yêu cầu push của anh, đã kiểm tra lại: thư mục repo gốc và metadata Git
  hiện truy cập được. Không reinitialize Git hoặc viết lại lịch sử.
- Tiếp tục nhánh `completion/20261211-backend` của
  `https://github.com/hminhtri-cloud/food-management`, không ghi trực tiếp main.
- Fetch xác nhận nhánh local không lệch upstream trước commit. Kiểm tra thay đổi
  không chứa file bí mật, APK/build hay chữ ký credential phổ biến; môi trường
  và bằng chứng local vẫn được gitignore. Push Git không đồng nghĩa deploy server.
- Các ghi chú mất metadata bên dưới mô tả tình trạng ngày 12/12, không còn là
  blocker Git hiện tại; blocker hạ tầng production chưa được xác nhận đã hết.

## Đơn giản hóa ứng dụng — 12/12/2026

**Chưa triển khai production bản này.** AWS DescribeInstances bị explicit deny
qua policy `voc-cancel-cred`; SSH đến địa chỉ backend đã biết timeout, URL
`https://api.hminhtri.cloud/api/health` trả HTTP 530 khi kiểm tra lại.
Không thay quyền IAM, không khởi tạo hạ tầng mới, không ghi đè dữ liệu production.
Các kết quả triển khai ở mục lịch sử bên dưới không chứng minh server hiện còn hoạt động.

### Quyết định và phạm vi

- Chi tiết lý do chọn giao diện và quy tắc dữ liệu ở
  [`docs/simple-experience.md`](docs/simple-experience.md).
- Camera thành nút Thêm mặc định, pet Hỏi Bếp mở chat, scan dùng dòng ngắn và
  sửa riêng từng nguyên liệu trước một lần xác nhận chung. Không tự nhập kho.
- Tủ dùng dòng gọn, tab nhóm, ẩn lượng 0; chỉ một mục Bỏ khỏi tủ phân biệt
  đã dùng/bỏ đi. Mẹo chọn thực phẩm nằm trong chi tiết, không thêm khung thông tin.
- Đơn vị bỏ trống lấy mặc định danh mục. Không chuyển đổi tồn kho cũ hoặc đoán
  trọng lượng từ số quả. Tên người dùng giữ dấu tiếng Việt; nút auth màu nhẹ.
- Gạo/gia vị cơ bản mặc định có sẵn bằng preference có thể tắt, không tạo kho giả.
- Lập ngẫu nhiên 1–14 ngày, chọn bữa, theo tủ hoặc tự do; ưu tiên món Việt khi
  có lựa chọn phù hợp. Preview không ghi; confirm kiểm tra revision và lưu
  lịch + shopping atomic. Giữ ngày đã lên lịch, dị ứng và không dùng kho hai lần.
- Đã mua đủ thu thập snapshot phân trang, xác nhận chung rồi chuyển atomic,
  tối đa 500 mục; retry không tạo lô trùng. Hay nấu đếm phiên nấu của riêng user.
- Migration `simple_experience.sql` và seed được nối vào `scripts/database.js`.
  Bổ sung 12 món trái cây, giữ công thức cũ. 200 g là khẩu phần Bếp Nhà gợi ý,
  không phải số đo trích nguồn; không sửa tồn kho cá nhân.

### Kiểm chứng local

- Database mới cách ly `food_simple_test_20261212_03491a`: migration + seed
  thành công; 105 món quốc tế + 81 món Việt + 12 tráng miệng được nạp.
- Backend **94/94 pass**, không skip/error; Admin Web **16/16** Chrome/HTTP/
  PostgreSQL thật pass. Bằng chứng `.verification/simple-backend-junit.xml`,
  `.verification/simple-backend-summary.json`, `.verification/admin-web/`.
- Database test cũ chạm rate limit sau chạy lặp; không tắt bảo vệ production,
  chuyển database mới để chạy cuối.
- Android lượt cuối **26/26 instrumentation pass** với danh mục thật trên
  database mới cách ly. Đã sửa test chờ debounce/HTTP, tìm nguyên liệu dưới vùng
  hiển thị và chọn dòng trái cây đang hiển thị (không sửa app để giả kết quả).
  Bằng chứng `.emulator/instrumentation.txt` và 24 ảnh trong
  `../food-completion-android/.emulator/screenshots/`. Đã xem ảnh tủ 40 món,
  scan gọn và preview tuần: nhãn Sửa không vỡ dòng, pet không đè thanh điều hướng.
- Build cuối 1.1.0: **39/39 unit pass**, debug + release R8 thành công;
  lint 0 errors, còn 440 warnings (không tuyên bố lint sạch hoàn toàn).
  APK đã build lại với hai URL public, kiểm tra trong DEX không còn hai URL
  emulator `10.0.2.2:3000/3010`; chữ ký debug được apksigner xác minh.
  Bản cài thử:
  `/Users/huynhminhtri/project/food-delivery-1.1.0-20261212/BepNha-1.1.0-public-debug.apk`.
  SHA-256 `2256619b708fbcf0b72c97d45828eaf32fd0289f029b6042eaef5a8c5ac11289`.
  Release unsigned cùng thư mục chỉ dành để owner ký, không cài trực tiếp.
- AI trong instrumentation là transport giả lập; HTTP/PostgreSQL và Camera
  emulator thật. Không gọi đây là lượt kiểm thử Gemini production mới.

### Chưa hoàn thành do môi trường

- Chưa backup/deploy migration/seed/image mới lên production vì server không
  truy cập được. Chưa thể kiểm tra dữ liệu live được giữ hoặc APK nối server mới.
- Git metadata của repo gốc mất; không tự tạo Git mới, không commit/push.
- Vẫn cần owner signing key để phát hành release có chữ ký; chưa thử thiết bị thật.

## Bổ sung Admin Web — 12/12/2026

### Tài khoản Admin theo yêu cầu bổ sung của anh

- Đã tạo `admin.web@hminhtri.cloud`, role ADMIN/status ACTIVE trên production.
- Không ghi đè hoặc reset tài khoản có sẵn; mật khẩu ngẫu nhiên mạnh, bcrypt
  cost 12. Không ghi mật khẩu vào source, báo cáo, image hoặc file cấu hình.
- Đăng nhập cổng Admin thành công; phiên dùng để kiểm chứng đã logout/thu hồi.
- Không dùng credential công khai kiểu admin/admin; khuyến nghị anh đổi mật
  khẩu trong mục Tài khoản quản trị sau lần đăng nhập đầu.

### Quyết định và lý do

1. Phong cách công cụ quản trị: trắng ngà/xám và một xanh trầm, font hệ thống,
   bảng và khoảng trắng; không gradient, màu sặc sỡ, số liệu mẫu hoặc hiệu ứng
   trang trí. Bám yêu cầu giao diện đơn giản, chuyên nghiệp của anh.
2. Web ở `/admin/` trên cổng Admin hiện có, Swagger vẫn ở `/`. Dùng ES modules
   tự host, không thêm server/CDN/framework runtime, tránh thêm tài nguyên AWS,
   CORS hoặc quy trình build frontend không cần thiết. Dockerfile đã copy src.
3. Không tạo backend thứ hai hoặc sửa hợp đồng Android. Web dùng đúng endpoints
   Admin hiện có: tổng quan, CRUD catalog, người dùng, reviews, thống kê AI.
4. Không tự tạo Admin mặc định. JWT/refresh chỉ trong bộ nhớ tab, không browser
   storage; reload cần login lại. Có refresh đồng bộ, logout thu hồi token, chặn
   kết quả trả chậm của phiên cũ. Đánh đổi tiện lợi reload để không lưu token lâu.
5. CSP strict không inline/eval; escape dữ liệu, chặn URL ảnh không an toàn,
   không truyền JWT cho ảnh bên ngoài. Mọi quyền vẫn kiểm tra ở server.
6. Công thức giữ lượng null + nguyên văn nguồn nếu chưa biết; không bịa lượng,
   không lặp nguyên liệu. Upload ảnh theo cơ chế 5 MB/WebP đã có; ảnh bỏ dở
   dùng maintenance hiện hành, không tự xóa ảnh được tham chiếu.
7. Xóa/khóa/duyệt phải xác nhận; lỗi tham chiếu hiển thị và giữ modal. Không tự
   retry mutation khi lỗi mạng và không giả đã lưu. Hỗ trợ tải/rỗng/lỗi/retry,
   debounce tìm kiếm, phân trang, bàn phím, menu mobile và bảng cuộn ngang.

### Kiểm chứng

- Backend **87/87 pass**, không skip/error: 81 cũ + 6 bài mới về escape, URL,
  CSP/static assets, logout, refresh đồng thời, lỗi mạng và cách ly phiên.
  Đã cập nhật `.verification/backend-junit.xml` và `backend-summary.json`.
- Playwright chạy Chrome thật, HTTP/Express và PostgreSQL local test thật:
  **16/16 browser journeys pass**. Không dùng mock API hoặc Gemini.
- Bao gồm chặn USER login Admin, CRUD nhóm/nguyên liệu/vùng miền/công thức,
  upload ảnh thật và lượng null/0.75, XSS text, tìm/lọc/phân trang/rỗng,
  lỗi mạng/retry, xóa đang tham chiếu, khóa/mở khóa fixture user (không tự khóa),
  review moderation, thống kê AI/ngày sai, responsive 390px và logout revoke.
- Bằng chứng: `.verification/admin-web/result.json` và 7 screenshot.
  Ảnh dùng database test và tài khoản kiểm thử riêng, không phải số liệu production.
- Đã trực tiếp đọc ảnh desktop và mobile sau khi tải dữ liệu, không chỉ chụp
  màn loading. Có 58 Activities Android cũ không liên quan, không sửa Android.

### Hạ tầng và image

- AWS xác nhận hai EC2 vẫn running nhưng IP đổi: backend `54.237.232.162`,
  Harbor `54.81.47.148`; private IP Harbor giữ `172.31.33.97`.
- DNS công khai Harbor vẫn trỏ `3.93.62.207` nên không thể pull/push qua IP cũ.
  Không mua EIP/EC2 và không dùng khóa Cloudflare chưa được cấp.
- Trên đúng hai máy Food đã thêm `/etc/hosts` entry có marker
  `food-managed-private-registry`, trỏ hostname Harbor về private IP VPC.
  File gốc backup `/etc/hosts.food-admin-web-20261212.bak`; không ghi đè mapping
  không thuộc lượt làm này. TLS vẫn xác minh hostname/cert, không insecure registry.
  Chỉ sửa đường truy cập registry nội bộ, không tuyên bố DNS public đã được sửa.
- Harbor 9 container runtime đều healthy. Build/push `admin-web-20261212-1`
  thành công, reuse robot pull-only hiện có, không tạo thêm quyền/credential.
- Image digest:
  `sha256:07c4df13dcc9463f4d58a15efe1b4e472bf33ea37b6e4dada98f9b9cdff1caf4`.
- Context curated không chứa .env/key/Git/uploads; `npm ci --omit=dev` trên
  image báo 0 vulnerabilities. Playwright chỉ devDependency, không vào runtime.
- Deploy helper bổ sung candidate Admin port 13010: web/CSP/assets/API 401
  phải đúng trước cutover; post-cutover kiểm tra web, giữ rollback revision 2.
- Đã backup PostgreSQL consistent và config image cũ tại
  `/home/ubuntu/food-backup-before-adminweb-20261212` trước cutover.
- **Triển khai thành công:** user/admin healthy, pin digest trên, release
  `admin-web-20261212-1`. Candidate web/CSP/module/API-auth đều pass trước cutover.
  Migration/seed chạy lặp báo 0 món mới, không thay schema mới cho web.
- Chrome qua **domain public thật**: `/admin/` HTTP 200, CSS/modules hoạt động,
  login tài khoản không tồn tại trả đúng 401 và hiển thị lỗi; không tạo fixture
  account production. API `/api/admin/users` chưa xác thực vẫn 401, Swagger `/`
  HTTP 200. Health hai cổng đúng release, Admin có `admin-web-v1`.
- `.verification/admin-web/production.json` và `08-production-login.png` là bằng
  chứng public. Phép thử này không giả thành đăng nhập thành công production;
  16 bài có đăng nhập/CRUD chạy trên database test, được ghi riêng.
- Cloudflare tự chèn beacon analytics; CSP self-only **chặn đúng** script bên
  thứ ba đó. Không nới CSP để chạy tracking. 0 lỗi JavaScript/CSP của ứng dụng;
  production evidence ghi rõ cảnh báo beacon bị chặn, không che giấu console.
- Production sau triển khai: **21 users, 440 ingredients, 193 recipes,
  10 user_ingredients**, UID 1000, không có `/app/.env`. Không tuyên bố users
  vẫn 20 vì có thể anh đã thêm tài khoản sau lượt cũ; không đọc/xóa tài khoản đó.
- PM2 vẫn saved stopped cho rollback, PostgreSQL/tunnel vẫn trên host. Public
  Harbor DNS vẫn cần sửa A record về IP hiện tại; private pull/push đã hoạt động.
  Web Admin public qua tunnel không bị phụ thuộc lỗi DNS registry.
- Source vẫn không commit/push được vì metadata repo gốc bị mất; không tự tạo
  lại Git. Tài liệu sử dụng/phạm vi: `docs/admin-web.md`.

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
