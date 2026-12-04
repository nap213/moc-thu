# Mộc Thư 2.3 — Read Along (BẢN THỬ NGHIỆM)

## Cập nhật

- Nền là ZIP v2.2 Large Audio + AI Editor. Không thay đổi API upload 1 GB, tài khoản AI Editor, dữ liệu sách hoặc audio hiện có.
- Sao lưu thư viện JSON trước. Upload toàn bộ nội dung thư mục ZIP lên GitHub, commit vào main, đợi Vercel Ready. Không thêm API key hoặc env var. Không cần tạo bảng Neon thủ công; `/api/readalong` tạo hai bảng riêng khi dùng. Cần quyền CREATE TABLE của DATABASE_URL như các bảng cũ.
- Nếu repository hiện tại có thay đổi khác ngoài v2.2, so sánh trước khi ghi đè. Có thể khôi phục deployment v2.2 trên Vercel nếu cần.

## Dùng thử

1. Đăng nhập **admin chính** (không phải tài khoản AI Editor).
2. Mở một sách thử nghiệm với nội dung tiếng Việt ngắn (khuyến nghị 1–5 phút audio đọc đúng nội dung từ đầu). Upload MP3/WAV như cũ hoặc dùng file đã upload.
3. Mở Quản lý audio > Đọc đồng bộ audio — thử nghiệm. Bấm Nhận diện audio hiện tại; chọn CPU trước (GPU là thử nghiệm). Nếu muốn tự chạy sau upload, bật Nhận diện sau khi upload. Mặc định tắt để tránh tự chạy tác vụ nặng.
4. Lần đầu tải Whisper Small đa ngôn ngữ từ Hugging Face, khoảng 250 MB cho trọng số q8; runtime được tải từ jsDelivr. Không gửi audio sang API nhận diện. Khi dùng audio đã upload, trình duyệt tải audio từ Blob về để phân tích; lần upload mới có thể dùng file local trực tiếp. Giữ máy và tab mở, tránh Sleep. Tiến trình tải model có thể nhảy giữa các file; đó là phần trăm từng file.
5. Khi xong, kiểm tra tỷ lệ cụm chữ khớp. Xác nhận để lưu timestamp vào Neon. Đây là tỷ lệ có kết quả ghép, không phải tỷ lệ chính xác đã kiểm chứng. Những từ không khớp sẽ không được gán thời gian giả.
6. Trong trình phát, bật Đọc đồng bộ (Read Along). Chọn Từng chữ/Theo câu, bật/tắt Tự lật trang. Chạm chữ có timestamp để tua tới vị trí tương ứng; dùng nút phát như cũ. Khi tắt Read Along, chữ trở lại bình thường. Người đọc không tải Whisper.

## Giới hạn và tính an toàn

- Bản này chỉ nhận diện audiobook MP3/WAV đã upload, không nhận diện chuỗi đoạn Gemini cũ trên web.
- Giới hạn thử nghiệm: 300 MB file, 4 giờ audio, 250.000 cụm chữ. Upload và nghe 1 GB vẫn như v2.2. Web Audio giải mã toàn bộ audio vào RAM trước khi chia cửa sổ 24 giây có ngữ cảnh chồng lấn; nhiều giờ audio có thể vượt RAM ngay cả khi dưới ngưỡng. Không khuyến nghị chạy lần đầu với audiobook dài. Chrome/Edge desktop là mục tiêu, chưa kiểm thử Windows/macOS/iOS thật.
- Whisper Small timestamped + Transformers.js 3.8.1. Đây là nhận diện giọng nói có timestamp, ghép bằng các chuỗi từ trùng khớp tiến về phía trước với văn bản, không phải forced alignment âm vị hoàn chỉnh. Tên riêng, số, khác biệt lời đọc, lặp câu và tiếng Việt có thể làm bỏ qua hoặc lệch chữ; cần nghe đối chiếu. Các âm tiết trong cùng một từ do model trả có thể chia sẻ khoảng thời gian. Theo câu highlight phần câu trên trang hiện tại.
- Checkpoint lưu trong IndexedDB theo đúng URL audio, hash sách, thời lượng PCM và phiên bản thuật toán. Dừng rồi nhận diện lại đúng phiên bản có thể dùng cache nếu còn. Không tự tái sử dụng timestamp khi upload MP3 mới (kể cả nối chương): bản thử nghiệm chưa có kiểm chứng fingerprint/time offset. Cần nhận diện lại file mới để tránh highlight lệch. Sửa sách cũng làm dữ liệu cũ không còn hiệu lực. Không thay đổi nội dung sách/audio khi đồng bộ.
- Lưu theo lô nhỏ, sau khi xác nhận mới công bố một bản đồng bộ sẵn sàng. Dữ liệu nhận diện chỉ do admin chính được ghi. Người đọc nhận dữ liệu timestamp và chỉ highlight khi hash văn bản cùng URL audio khớp. Nếu DB, Blob hoặc model gặp lỗi thì vẫn nghe sách được như bình thường.
- Tải model và tải lại audio từ Blob dùng mạng; dùng Blob có thể tính data transfer. Model nằm trong cache máy admin, không nằm trong Vercel Blob. Dữ liệu timestamp nằm trong Neon và có tính vào dung lượng DB.
- Bản này chưa chạy model thật trong môi trường phát triển, chưa kiểm tra DB/Blob production hoặc trình duyệt thật; hãy thử sách ngắn trước. 26 bài test Node (17 cũ + 9 mới) và kiểm tra cú pháp đã qua. Trình duyệt kiểm thử trong môi trường hiện tại chặn điều hướng, vì vậy chưa xác minh giao diện end-to-end.

## Tài liệu kỹ thuật
- https://huggingface.co/docs/transformers.js/v3.8.1/en/api/pipelines
- https://huggingface.co/onnx-community/whisper-small_timestamped
