# Kho món biên tập từ TheMealDB

## Hai mục ẩm thực

Ứng dụng phân biệt **Món Việt (`VIETNAMESE`) / Món nước ngoài (`INTERNATIONAL`)**,
không thay thế bộ lọc loại món (mặn/canh/rau…) hoặc vùng miền. Frontend mặc định Món Việt.
Các món quốc tế vẫn được giữ nguyên; đổi mục không xóa món đã chọn và giữ chỗ vẫn tính
cả hai mục trong cùng thực đơn.

`vietnamese-catalog.json` bổ sung **81 công thức Việt**, tham chiếu **197 tên nguyên liệu**,
lấy dữ liệu Recipe từ Cookbeo. Có canh chua cá lóc, thịt kho tiêu, thịt kho tàu, cá kho,
canh rau ngót/cua/bí, rau xào, nem, cơm rang và chè. Lưu tên, ảnh, URL, danh sách nguyên
liệu gốc và định lượng; không sao chép toàn bộ phương pháp nấu.

Nguồn Việt thường ghi lượng dạng khoảng, “nêm vừa ăn” hoặc gia vị không có lượng.
Những mục đó giữ **quantity=null và measureText nguyên văn**, không lấy số 0/1 thay thế.
Ghi chú tổng quát nằm ở quantityNotes. Vẫn đối chiếu loại nguyên liệu và giữ chỗ phần
có lượng; nấu tự động từ chối khi chưa đủ dữ liệu, app mặc định ghi nhận lượng thực tế.
Gom mua trả warnings cho phần chưa có lượng, không tạo mục mua với lượng bịa.
Admin có thể bổ sung lượng đã kiểm chứng để bật nấu tự động cho công thức đó.

`npm run db:seed` nhập cả hai bộ bằng transaction, slug ổn định, không nhân đôi/ghi đè
bản đang có. Các nguyên liệu dùng chung: không tạo bản sao “tỏi Việt/tỏi nước ngoài”.
Nguồn: https://cookbeo.com — mỗi món có sourceUrl riêng trong JSON.

Thu thập lại riêng bộ Việt khi cần:

```bash
node scripts/collect-vietnamese.cjs
node scripts/prepare-vietnamese.cjs --audit
```

Các nguồn chung chưa nêu vùng cụ thể dùng nhãn **Việt Nam**, không gán tùy ý miền Bắc/Nam.
Frontend mặc định mọi vùng trong mục Việt, vẫn cho chọn vùng hoặc dùng vùng khẩu vị đã lưu.

## Bộ dữ liệu deploy

`mealdb-catalog.json` là snapshot **105 công thức**, **284 tên nguyên liệu chuẩn**,
biên tập từ 790 kết quả của public API TheMealDB, ngày 2026-12-05.
Tên món/nguyên liệu tiếng Việt, tên gốc, ID nguồn, ảnh, URL gốc, nguyên liệu và đơn vị
nguồn đều nằm trong file. Không lưu bản sao toàn bộ hướng dẫn nấu.

Phân loại: 24 mặn, 10 canh/súp, 10 rau, 6 gỏi/salad, 15 cơm/bún/mì,
9 ăn nhẹ/khai vị, 30 tráng miệng, 1 chế phẩm khác (dầu điều màu).
Các món nhập thuộc vùng **Quốc tế**, không gán nhầm thành đặc sản vùng miền Việt Nam.

Nguồn: https://www.themealdb.com/api.php và trang món
`https://www.themealdb.com/meal.php?c=<ID>`; file giữ thêm link bài gốc nếu nguồn cung cấp.
Các URL ảnh/bài gốc là URL tham chiếu; không tải ảnh vào upload của tài khoản người dùng.

## Nhập trên local hoặc server

```bash
npm run db:migrate
npm run db:seed
```

Seed chạy hoàn toàn từ file đã đóng gói, **không cần truy cập TheMealDB khi deploy**.
`scripts/seed-catalog.cjs` dùng slug ổn định `mealdb-<ID>`, tên nguyên liệu chuẩn và
transaction. Chạy lại không nhân đôi, không cập nhật đè công thức/nguyên liệu đã tồn tại
(giữ thay đổi của Admin). 284 là số tên được bộ này tham chiếu, không phải 284 bản ghi
mới nếu database đã có một phần nguyên liệu. Công thức cũ của ứng dụng được giữ riêng.

## Chính sách định lượng

- Chỉ chọn các công thức có định lượng tường minh cho mọi nguyên liệu.
- Giữ phân số, gram/kg/ml/l, muỗng chuẩn, đơn vị đếm và kích thước hộp được ghi rõ.
- lb/oz đổi sang g, làm tròn 0.01g. Không lấy khoảng `2–3` thành một số tùy ý.
- `cup`, `lon`, `nhúm`, `nắm` giữ đơn vị nguồn; không tự đoán ml/g/kích thước hộp.
- Loại các công thức thiếu lượng, chỉ ghi “gia giảm”, “trang trí”, số trần cho muối/
  nước sốt/nước dùng/thịt xay… Không gán mặc định `1 g` hoặc `1 cái` cho các mục đó.
- Bản ghi trùng tên nguyên liệu sau chuẩn hóa cần biên tập riêng, không cộng tùy tiện
  khi đơn vị không tương thích.
- Mỗi công thức là **một mẻ cơ sở theo nguồn**; số phần trong ứng dụng là hệ số nhân mẻ,
  không đồng nghĩa một người ăn. Link nguồn có hướng dẫn và số người/phần gốc.

## Thu thập lại / mở rộng có chủ đích

```bash
node scripts/collect-catalog.cjs
node scripts/prepare-catalog.cjs --audit-counts
node scripts/prepare-catalog.cjs --candidates
```

Các file snapshot thô và báo cáo trung gian được gitignore. `editorial.json` quyết định
món được đưa vào bộ deploy và nhãn biên tập; `ingredient-names.json` ánh xạ tên nguồn.
Kiểm tra định lượng trước khi mở rộng, chạy test và commit cả JSON cuối cùng cùng code
khi phát hành. Lần seed không tự gọi lệnh thu thập để tránh thay đổi dữ liệu ngoài ý muốn.
