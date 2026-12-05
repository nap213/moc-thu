# Mộc Thư 2.3.1 — kết nối Studio v0.6 với Read Along

Bản đầy đủ dựa trên ZIP `moc-thu-main.zip` (commit edd9ed3483135129c138d8a032e2f92a4c5292d2). Không cần chạy patch_web.py. Không thay API AI Editor, API sách, API audio, cấu hình Vercel, upload 1 GB hay các trang AI Editor.

## Cập nhật website
1. Sao lưu thư viện và giữ ZIP GitHub cũ. Nếu repository đã thay đổi sau commit trên, so sánh trước khi upload.
2. Giải nén ZIP mới. Upload nội dung bên trong thư mục `moc-thu-main` lên repository `moc-thu`, branch `main`, không upload cả thư mục cha.
3. Commit và đợi Vercel báo Ready. Không thêm biến môi trường, không tạo lại Neon/Blob. API mới cần các biến admin và DATABASE_URL hiện có.
4. App Python Mộc Thư Studio v0.6 không cần cập nhật. Mở Đồng bộ sách, đăng nhập admin chính, chọn sách đã upload MP3/WAV, nhận diện trên PC CUDA, xem báo cáo/xem trước, xác nhận rồi bấm Đồng bộ lên website.
5. Tải lại website và mở sách. Bật Read Along, Tự lật trang hoặc Chạm chữ để tua theo ý muốn. Tùy chọn độc lập. Có thể chọn highlight từng chữ/theo câu. Dùng sách ngắn để thử trước.

## Cách hoạt động
- `/api/book-sync` nhận đúng định dạng Studio v0.6 (manifest và gzip/base64 POST). Chỉ admin chính được đọc manifest/ghi timestamp. API chuyển chỉ số chữ của Python sang chỉ số cụm cách trắng của Read Along hiện có. Các cụm có dấu gạch nối mà thiếu một thành phần không được gán thời gian giả.
- Lưu vào hai bảng `mocthu_sync_jobs`, `mocthu_sync_chunks` hiện có (tạo nếu chưa có), chia lô 4.000 dòng, giao dịch nguyên tử. Không tải thêm MP3 hoặc JSON lên Blob; không sửa văn bản hoặc audio. Dữ liệu read-along trên trình duyệt và Studio dùng chung một hệ thống, bản hợp lệ công bố gần nhất được đọc. Không tạo thêm một bộ highlight song song.
- Kiểm tra hash NFC và URL của file đã upload. Khi sách/audio thay đổi, dữ liệu cũ không được phục vụ. Trình đọc kiểm tra thêm thời lượng (sai số tối đa 2,5 giây). Sau khi đồng bộ từ PC, cần tải lại trang. Đang mở một trang cũ trên thiết bị khác thì cần refresh để thấy phiên bản mới.
- Studio hỗ trợ tối đa 250.000 cụm cách trắng, 100 giờ theo định dạng API, payload nén 3,5 MB (thực tế app v0.6 giới hạn 3,4 MB base64). Giới hạn thử nghiệm nhận diện trực tiếp trên web vẫn là 300 MB/4 giờ. Giới hạn lưu trữ, bộ nhớ và thời gian thực tế có thể thấp hơn. Whisper có thể nhận sai, cần kiểm tra trước khi xác nhận. Tỷ lệ có timestamp không phải tỷ lệ chính xác tuyệt đối.
- API không xóa sách/audio. Các bản sync đã công bố cho cùng phiên bản được thay thế bằng bản mới; bản sync của phiên bản khác được giữ ở API Studio và không dùng khi không khớp. Chức năng nhận diện web cũ vẫn có chính sách dọn bản sync cũ riêng.

## Kiểm thử
Chạy `npm test`: 31 bài test (26 gốc, 5 mới). Kiểm tra cú pháp JavaScript. Chưa kết nối Neon/Blob production, chưa chạy CUDA thực tế. Không tự deploy; kiểm tra Vercel Logs khi gặp lỗi.
