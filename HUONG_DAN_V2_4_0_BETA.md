# Mộc Thư v2.4.0 beta 1 — Audio từng chương

Bản thử nghiệm dựa trên ZIP v2.3.7. Chưa deploy hoặc kiểm thử trên Neon/Blob/Safari thật. Sao lưu database trước khi thử. Nên deploy Preview và dùng một cuốn sách mẫu; không bật cho sách đang phục vụ người đọc trước khi kiểm tra. Không cần biến môi trường mới. API hiện có được mở rộng; không tăng số Vercel Functions. Mã tạo bảng tiến độ chương mới `mocthu_chapter_progress` theo nhu cầu; audio/sync từng chương dùng bản ghi riêng trong bảng hiện có. Không chuyển hoặc xóa audio toàn sách.

## Thử trên sách mẫu
1. Upload source bên trong `moc-thu-main` (hoặc file patch đúng đường dẫn nếu đang ở v2.3.7) và deploy. Cập nhật Studio v0.8 vào thư mục Studio cũ, giữ `.venv` và cache.
2. Tạo một sách mẫu có tiêu đề trên dòng riêng: `LỜI MỞ ĐẦU: ...`, `CHƯƠNG 1: ...`, `CHƯƠNG 2: ...`. Không trùng số chương. Nếu mở đầu có tiêu đề sách đứng trước, phần đó được tính vào nội dung mở đầu; nếu không có lời mở đầu, phần đứng trước chương 1 có mục Đầu sách riêng.
3. Đăng nhập Admin, mở sách. Trong Quản lý audio > Audio theo từng chương (thử nghiệm), chọn chương, chọn MP3/WAV đã biên tập đúng chương, tải lên. Khi sách được sửa trong lúc upload, xác nhận có thể từ chối; kiểm tra lại trước khi upload. Chưa bật chế độ mới ở bước này. Mục audio toàn sách vẫn là đường phát cũ.
4. Mở Studio v0.8, đăng nhập, chọn mục `Tên sách / CHƯƠNG ...` (chỉ chương có file hợp lệ được liệt kê). Chạy nhận diện, xem trước, tick xác nhận và đồng bộ. Tựa sách gốc trong danh sách vẫn dùng để đồng bộ audio toàn sách. Không dùng chế độ toàn sách cho file chương. Cache Whisper độc lập theo hash/URL; không tái dùng kết quả của file lớn nếu đã cắt thành file khác.
5. Quay lại web, bấm Làm mới danh sách. Kiểm tra trạng thái “đã đồng bộ”. Khi đã chuẩn bị các chương cần phát, bấm Bật audio từng chương. Nút bật đổi chế độ của cuốn sách cho độc giả, không chỉ trên máy admin. CDN có thể còn bản cũ khoảng 30 giây. Nếu đã bật, thêm audio và sync chương mới rồi mở lại sách.
6. Kiểm tra Nghe chương, tiến độ theo chương, highlight, đổi cỡ chữ, tự lật trang, đổi chế độ mở rộng, tắt mở trình duyệt, chuyển chương cuối file, Safari màn hình khóa. Chương thiếu hoặc có nội dung đã sửa không phát tự động; có thể chọn chương khác có audio. Thanh thời gian trong beta hiển thị riêng chương hiện tại.
7. Nếu có lỗi, bấm Về audio toàn sách. Audio và sync cũ vẫn nằm trong bảng cũ; nếu văn bản cả sách đã sửa thì sync cũ có thể đã stale theo cơ chế trước đây. Không xóa Blob cũ khi chưa xác nhận phương án thay thế.

## Phạm vi
- ID ổn định theo ID sách + khóa tiêu đề chương, độc lập số trang. Nếu đổi số chương/kiểu đánh số, coi như chương mới; đổi tiêu đề/nội dung khiến hash chương đổi. Các chương không đổi giữ ID/hash. Tiêu đề trùng khiến catalog không cấp dữ liệu, cần sửa tiêu đề.
- Audio và timestamp mỗi chương tách riêng. Web kiểm tra hash, URL, thời lượng, token count trước khi tô; timestamp chương được dịch sang vị trí chữ toàn sách. Tải cue của chương đang nghe, dùng cache hiện có; không lưu MP3 trên browser. Tự chuyển chương liền sau nếu có audio; iOS có thể cần bấm Phát khi đổi file.
- Tiến độ theo ID chương + URL file, riêng với bản audio toàn sách. Ưu tiên vị trí local hợp lệ và dự phòng tiến độ máy chủ theo device ID; không phải đồng bộ tài khoản đa thiết bị.
- Chưa có thanh thời gian toàn sách, prefetch audio chương sau, công cụ cắt/migrate MP3 và cue cũ, xóa file chapter cũ từ giao diện, Sleep Timer, Bookmark, tìm kiếm. Các file đã upload nhưng không xác nhận/không dùng có thể vẫn chiếm Blob. Không bật chế độ chương thật trước khi kiểm thử và chuẩn bị các file.
- Kiểm thử tự động 56 bài Node; Studio 41 bài Python. Chromium điều hướng bị chặn; chưa xác nhận E2E trên máy chủ, trình duyệt hoặc GPU thật.
