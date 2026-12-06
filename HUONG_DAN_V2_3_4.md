# Mộc Thư v2.3.4 — Đọc mở rộng và cache trình duyệt

## Cập nhật
- Sao lưu thư viện từ trang admin và giữ bản source cũ để rollback.
- Giải nén ZIP, upload **nội dung bên trong `moc-thu-main`** đè lên đúng thư mục trong repo GitHub, commit và đợi Vercel báo Ready.
- Không cần thêm biến môi trường, tạo database mới, chuyển Blob, chạy Whisper hay upload lại timestamp. API Studio và AI Editor không đổi.
- Cập nhật cùng lúc cả hai bản `index.html`, hai API `books.js`/`audio.js` và `lib/reader-fast.js` để tương thích kiểm tra phiên bản.

## Đọc mở rộng trên desktop
- Bấm **Mở rộng** cạnh độ sáng hoặc phím F. Trang sách dùng gần toàn bộ vùng trình duyệt. Không phải chế độ fullscreen của hệ điều hành.
- Thanh nổi chứa Thư viện, chế độ màu, độ sáng, cỡ chữ, nút thu nhỏ, trình phát và Read Along, chọn trang. Bấm Ẩn/H để trượt xuống; nút Điều khiển mở lại; Esc quay về bình thường. Phím mũi tên vẫn lật trang, Space phát/tạm dừng nếu không đang dùng một input/nút.
- Audio element không bị di chuyển khi thay đổi chế độ. Trang phân lại theo vị trí từ; số trang có thể thay đổi. Ẩn/hiện dock không phân trang lại.
- Texture SVG đúng bản demo Paper V3, không cần tải ảnh. Dark mode dùng bóng gáy tối; điện thoại vẫn dùng một trang với kích thước ổn định, không có toggle mở rộng.
- Quản lý sách bằng cách thoát chế độ mở rộng. Các tính năng admin và AI Editor vẫn ở vị trí cũ.

## Cache và băng thông
- Người lần đầu mở trang: dùng CDN 30 giây và tải trước gói audio/Read Along của sách nổi bật như v2.3.3. IndexedDB lookup có giới hạn 100 ms, không chặn vô hạn.
- Khi nhận dữ liệu công khai, lưu chính dữ liệu vừa tải trong IndexedDB (`mocthu-public-reader-v1`), ưu tiên lúc trình duyệt rảnh. Không có lượt tải thứ hai chỉ để cache.
- Lần sau: thư viện đã lưu hiển thị trước; server kiểm tra revision thư viện. Audio/Read Along kiểm tra fingerprint metadata (hash sách, asset, job đồng bộ, các trường phiên bản) trước khi dùng lại gói cũ. Không tải toàn bộ khi không đổi. Khi phát hiện bản mới, tải và thay cache; nếu CDN trả hai phiên bản khác nhau, thử fresh API. TTL CDN vẫn 30 giây, không đảm bảo thấy thay đổi tức thời trong khoảng này.
- Cache tối đa 8 MB mỗi gói, giữ một thư viện và tối đa ba gói audiobook; trình duyệt có thể giới hạn hoặc tự xóa dữ liệu. Không lưu file MP3/WAV vào IndexedDB; không lưu session, mật khẩu, bản nháp hay tiến độ trong cache công khai. Tiến độ cá nhân vẫn dùng hệ thống cũ, thêm anchor theo cụm chữ để giữ vị trí khi đổi kích thước.
- Sách quá dài dùng đường tải từng nhóm timestamp song song; nếu tổng gói nằm trong giới hạn, lưu cache sau khi kiểm tra đầy đủ. Admin luôn lấy bản dữ liệu chỉnh sửa mới trực tiếp. Nếu cache không hoạt động, dùng CDN như trước. Không có chức năng nghe audiobook offline.

## Kiểm tra sau deploy
1. Tab riêng tư desktop và iPhone: mở thư viện, mở sách, bật Read Along, tự lật trang.
2. Desktop: bật MP3, chuyển chế độ đọc, bật dark/sepia, ẩn/hiện thanh nổi; audio không được dừng hoặc đổi vị trí. Thử phím Esc, F, H, mũi tên; thu nhỏ cửa sổ về mobile.
3. Truy cập lại trên cùng profile: DevTools Network nên thấy `/api/books?reader=1&version=1` và `/api/audio?...&version=1` thay vì payload đầy đủ khi cache còn nguyên. Tùy thời điểm, lần đầu cache chưa hoàn thành hoặc Safari đã dọn cache thì vẫn tải đầy đủ.
4. Khi cập nhật sách hoặc audio, kiểm tra bản mới sau TTL CDN; nếu sync cũ không còn khớp thì không được highlight sai.
5. Kiểm tra đăng nhập admin, trang /ai, Studio sync và audio hiện có trước khi xóa bất kỳ file Blob cũ nào.

## Kiểm thử
`npm test`: kiểm thử backend fingerprint, bundle, dữ liệu sync, phân trang và chính sách upload. Kiểm thử Chromium bằng HTML trực tiếp với API và IndexedDB mô phỏng; chưa chạy được điều hướng website thật trong môi trường kiểm thử, chưa đo Vercel/Neon thực tế hoặc Safari/iOS.
