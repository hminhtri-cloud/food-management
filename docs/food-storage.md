# Gợi ý bảo quản trong User Web

Đây là mốc **nhắc kiểm tra có thể chỉnh**, không phải đo độ tươi, kết luận đã
hỏng hay bảo đảm ăn an toàn. Được điền khi nhập lô mới qua web (nhập tay, review
ảnh, chuyển hàng đi chợ); không thay hạn lô cũ, không tự thay dữ liệu Android.
Web gửi ngày đã xem lại vào `expiresAt` để dùng chung nhắc hạn hiện có.

## Điều kiện

- Thực phẩm mới mua, chưa để quá lâu; ngăn mát ≤4°C, giữ lạnh liên tục.
- Ưu tiên hạn trên nhãn và hướng dẫn sau mở nắp. Nếu đã mua từ trước, chỉnh
  số ngày còn lại; nhập kho hôm nay không làm thực phẩm “mới lại”.
- Không áp dụng số ngày ngăn mát cho đồ đông lạnh, đồ khô hay đồ đóng hộp.
- Có thể sửa số ngày hoặc chọn không ghi hạn. Không suy đoán ngày từ OCR.
- Mốc quá hạn chỉ hiện nhắc theo ngày đã lưu. **Không tự xóa, không tự ghi
  nhận ăn/nấu/hao hụt**. Người dùng bấm “Đã ăn hết”, điều chỉnh hoặc dọn tủ.
- Không dựa riêng mùi/vẻ ngoài để kết luận an toàn; vi khuẩn gây bệnh có thể
  không đổi mùi/màu. Nhiệt độ, lịch sử bảo quản và nhãn quan trọng hơn.

## Mặc định đã triển khai

| Nhóm nhận diện | Ngày gợi ý | Ý nghĩa |
| --- | ---: | --- |
| Gia cầm sống, thịt xay/băm/nội tạng, hải sản | 1 | Chọn đầu ngắn khoảng 1–2 ngày |
| Thịt nguyên miếng | 3 | Đầu ngắn khoảng 3–5 ngày; nhãn có hạn ngắn hơn thì theo nhãn |
| Đồ đã nấu nhận diện được | 3 | Khoảng 3–4 ngày, chỉ khi đã làm nguội/bảo quản đúng |
| Rau và gia vị tươi | 2 | Nhắc kiểm tra sớm, không tuyên bố mọi loại hỏng sau 2 ngày |
| Cam/bưởi/quýt/chanh nguyên quả | 14 | Khoảng 2 tuần ở ngăn mát, không áp dụng đã bóc/cắt |
| Trái cây khác / đã bóc cắt | 2 | Nhắc kiểm tra sớm, không tự mất sau 48 giờ |
| Một số gia vị bột khô nhận diện chính xác | 180 | Mốc kiểm tra chất lượng 6 tháng, đậy kín nơi khô mát |
| Nước chấm/dầu, sữa/trứng, đồ bao gói, loại chưa biết | Không tự điền | Cần nhãn/điều kiện cụ thể, không gán đồng loạt 6 tháng |

Nhận diện bằng metadata và tên là tiện ích giao diện, không phải bộ phân loại
an toàn thực phẩm. Luôn xem và chỉnh trước khi lưu; không áp dụng hồi tố.

## Nguồn tra cứu ngày 14/12/2026

1. [FoodSafety.gov — Cold Food Storage Chart](https://www.foodsafety.gov/food-safety-charts/cold-food-storage-charts):
   gia cầm/thịt xay 1–2 ngày, thịt nguyên miếng 3–5 ngày, thức ăn thừa 3–4 ngày.
2. [Illinois Extension — Charts for Storing Meat](https://extension.illinois.edu/meat-safety/charts-storing-meat-refrigerator):
   cá/tôm/mực tươi 1–2 ngày, điều kiện ngăn mát.
3. [University of Maine — Storing and Washing Fresh Fruits and Vegetables](https://extension.umaine.edu/food-health/2025/05/29/storing-and-washing-fresh-fruits-and-vegetables/):
   rau lá/gia vị tươi có khoảng khác nhau, cần bảo quản phù hợp từng loại.
4. [Purdue Extension / NDSU — Food Storage Guide](https://www.extension.purdue.edu/extmedia/HHS/HHS-785-W.pdf):
   citrus ngăn mát khoảng 2 tuần; gia vị bột 6 tháng là kiểm tra hương/chất lượng,
   không phải mọi gia vị đều hỏng hoặc an toàn đến đúng mốc đó.
5. [NDSU — Food Storage Guide](https://ndsu.edu/agriculture/extension/publications/food-storage-guide-answers-question):
   citrus 10–21 ngày, gia vị khô và nước chấm có mốc khác nhau.
