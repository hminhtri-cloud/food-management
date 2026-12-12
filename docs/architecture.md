# Bản đồ module backend

## Cách tìm nhanh

```text
src/
├── app/userRoutes.js         Ghép các router user vào /api
├── modules/
│   ├── auth/                Đăng nhập, token, phiên, mật khẩu, OTP
│   ├── account/             Hồ sơ, liên hệ, khẩu vị
│   ├── catalog/             Nguyên liệu/nhóm/đơn vị/vùng/loại món
│   ├── fridge/              Tủ cá nhân, tổng quan, điều chỉnh, hao hụt
│   ├── recipes/             Công thức/gợi ý, favorites, reviews
│   ├── planning/            Thực đơn, soạn ngày, preview, giữ chỗ
│   ├── shopping/            Danh sách mua và chuyển vào tủ
│   ├── cooking/             Nấu, trừ kho và lịch sử
│   ├── households/          Gia đình và tủ chung
│   ├── notifications/       Thiết bị, cài đặt, FCM và worker
│   ├── media/               Upload, đọc, xóa và xác minh ảnh
│   ├── admin/               Quản trị, CRUD, user, kiểm duyệt, thống kê
│   └── health/              Health check
├── shared/
│   ├── http/                Middleware và request helpers
│   └── domain/              Định lượng, ngày, ID, thao tác nghiệp vụ chung
├── config/                  PostgreSQL và SMTP
└── docs/openapi/             Swagger user/admin
```

Luồng thông thường: `server.js` → `app/userRoutes.js` → router module → middleware →
controller → service/SQL → `config/database.js`.
`admin-server.js` ghép các route identity/media/health và router quản trị có kiểm tra ADMIN.

Trong module, `*Routes.js` khai báo HTTP; `*Controller.js` xử lý request/response;
`*Service.js` cung cấp logic dùng lại. Controller hiện có thể truy vấn PostgreSQL trực tiếp.

## Những vị trí đã đổi

| Trước | Hiện tại |
| --- | --- |
| `src/controllers/<chức-năng>Controller.js` | `src/modules/<nghiệp-vụ>/<chức-năng>Controller.js` |
| `src/routes/<chức-năng>Routes.js` | `src/modules/<nghiệp-vụ>/<chức-năng>Routes.js` |
| `src/services/recipeService.js` | `src/modules/recipes/recipeService.js` |
| `src/services/reservationService.js` | `src/modules/planning/reservationService.js` |
| `src/services/adminService.js` | `src/shared/http/requestHelpers.js` |
| `src/services/workflowService.js` | `src/shared/domain/foodWorkflow.js` |
| `src/services/quantityService.js` | `src/shared/domain/quantityService.js` |
| `src/middlewares/` | `src/shared/http/` |
| `src/config/*Swagger.js`, `swagger.js`, `*Spec.js` | `src/docs/openapi/` |
| `src/workers/expiryReminderWorker.js` | `src/modules/notifications/expiryReminderWorker.js` |
| `workflowRoutes.js`, `completionRoutes.js` | Tách thành các router theo nghiệp vụ, ghép ở `src/app/userRoutes.js` |
| Điều chỉnh/hao hụt trong `planningController.js` | `src/modules/fridge/adjustmentController.js` |
| Tổng quan tủ trong `catalogController.js` | `src/modules/fridge/summaryController.js` |

## Phát triển và vận hành

- Các lệnh `npm run start:user`, `start:admin`, `notifications:worker`, `db:migrate`,
  `db:seed`, `db:backup`, `db:restore`, `maintenance`, `smoke` trỏ tới code hiện tại.
- Nếu dùng PM2 bằng đường dẫn file worker trực tiếp, dùng đường dẫn mới trong bảng trên.
- Script migration quyết định thứ tự SQL trong `database/`; thêm SQL thì cập nhật `scripts/database.js`.
- Test nằm trong `test/`, chạy `npm test`. Các test tích hợp sử dụng database đã cấu hình.
- Ảnh vẫn lưu mặc định ở `var/uploads/`; đường dẫn theo `__dirname` đã được điều chỉnh theo vị trí service mới.

Xem [kiến trúc toàn dự án](../../docs/architecture.md) để đọc ví dụ luồng Android → API → DB,
phụ thuộc giữa tủ/thực đơn/nấu/mua sắm, và quy ước thêm code.
