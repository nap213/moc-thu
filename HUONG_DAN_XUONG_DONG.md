# Mộc Thư — cập nhật bố cục đọc v2.3.2

Nền: bản Mộc Thư v2.3.1 Studio Sync Full. Chỉ sửa giao diện đọc trong `index.html` và `public/index.html`, thêm kiểm thử và tài liệu; không thay API, AI Editor, schema Neon hay audio.

## Cập nhật GitHub

Nếu website hiện tại đúng bản v2.3.1, có thể tải toàn bộ source lên như thông thường. Nếu đã sửa thêm chức năng khác sau bản này, ưu tiên đối chiếu hai file HTML hoặc gửi source mới nhất trước khi thay. Gói cập nhật riêng chỉ chứa hai file HTML đúng đường dẫn. Commit rồi chờ Vercel deploy; mở lại sách.

## Nội dung sách

Dán văn bản thuần có xuống dòng thật (Enter), dùng dòng trống để cách đoạn. Không nhập thẻ HTML, Markdown hoặc ký tự backslash-n để tạo định dạng. Tiêu đề tên sách, chương, phần, lời mở đầu và dòng Quyển được nhận dạng tự động theo mẫu đơn giản; không thêm hoặc xóa chữ. Dòng trống sát ranh giới trang không tạo trang trắng. Dòng quá dài có thể được chia qua trang tiếp theo.

Không cần lưu lại truyện nếu dữ liệu đã có xuống dòng. Nếu sửa và lưu văn bản (kể cả chỉ khoảng trắng), hash nội dung có thể đổi và Read Along cũ sẽ bị đánh dấu không còn khớp. Giữ nguyên nội dung để dùng timestamp cũ. Vị trí đọc đã lưu theo số trang có thể đổi do số trang mới; dùng audio để quay lại vị trí cũ.

## Kiểm tra

`npm test`: 36 bài kiểm thử đạt. Kiểm tra JS syntax đạt. Thử DOM Chromium ở viewport 1280×900 và 390×844 với bản nội dung truyện từ cache cũ: 46.339 token whitespace (kể cả dấu/emoji), giữ nguyên thứ tự; không phát hiện tràn trang trong bố cục thử, kể cả khi bọc chữ bằng span highlight. Không kiểm chứng deploy Vercel, API Neon thực tế hoặc Safari/iPhone thực tế.
