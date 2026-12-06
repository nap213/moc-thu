# Mộc Thư v2.3.3 — tải nhanh lần đầu

## Deploy
Upload toàn bộ nội dung thư mục moc-thu-main vào repo hiện tại, ghi đè file trùng tên rồi commit. Không xóa các file khác. Không cần biến môi trường mới, không cần migration thủ công, không chạy lại Whisper. Đây là bản dựa trên v2.3.2 (giữ xuống dòng); nếu repo đã có sửa đổi khác, đối chiếu trước khi ghi đè.

## Thay đổi
- Bắt đầu tải thư viện từ phần head, không đợi session admin hay font. Phân biệt đang tải, lỗi kết nối và thư viện trống thật.
- GET `/api/books?reader=1` chỉ trả dữ liệu sách đã công khai như API cũ; cache Vercel CDN 30 giây. GET `/api/books` không cache, dùng cho admin/Studio. Admin kiểm tra revision mới trước khi sửa.
- GET `/api/audio?bookId=...&reader=1&hash=...` gộp metadata audio và toàn bộ nhóm cue trong một kết quả nhất quán nếu <=100.000 cue, <=3,8 MB JSON. Cache CDN 30 giây; admin dùng `fresh=1`, không cache. Truy vấn kiểm tra đúng hash sách và URL audio, chỉ đọc job ready. Không thực hiện DDL trên đường đọc thông thường; nếu bảng chưa có mới khởi tạo như bản cũ.
- Prefetch sách đầu tiên từ thư viện (RAM trong phiên trang web, không tạo kho lưu sách trên điện thoại); người dùng bật Save Data sẽ không prefetch. Nếu dữ liệu lớn, fallback tải tối đa 4 nhóm song song, kiểm tra thứ tự và tổng số cue. Các API cũ vẫn giữ nguyên.
- Thiết bị mới không cần gọi API tiến độ nghe khi chưa có vị trí. Tiến độ, phiên đăng nhập và AI Editor không dùng cache công khai.
- Neon vẫn giữ nguyên cue, không chuyển Blob, không thêm bản sao dữ liệu hoặc thao tác sửa/xóa nội dung. Sau khi sửa sách/audio, khách thường có thể thấy bản công khai cũ trong TTL 30 giây; admin tải bản mới. Khi sách/audio không khớp, reader không sử dụng cue sai phiên bản. Không lưu thêm nội dung/cue vào IndexedDB/localStorage; chỉ dùng bộ nhớ tạm và CDN.

## Kiểm thử
`npm test` — 42 kiểm thử (36 cũ + 6 mới), kiểm tra cú pháp JS. Kiểm thử bundle với 45.330 cue mô phỏng, hash sai, URL sai, draft, chunk thiếu và thứ tự sai. Chưa kiểm tra truy vấn trên Neon thật, Vercel CDN thật hay Safari/iPhone: môi trường không kết nối registry npm, Chromium chặn điều hướng. Không có benchmark thời gian thực.

## Kiểm tra sau deploy
1. Mở cửa sổ riêng tư trên điện thoại, xem thư viện hiển thị đúng và không báo trống khi đang tải.
2. Mở sách, bật Read Along, kiểm tra tua, lật trang, và đoạn giữa/cuối audio.
3. DevTools Network: GET books?reader=1, GET audio?...reader=1&hash=...; đối với sách hiện tại kỳ vọng không gọi 12 lượt readalong?part. Kiểm tra x-vercel-cache HIT trên lượt sau cùng khu vực; MISS vẫn có thể xảy ra.
4. Thử admin đăng nhập, mở AI Editor. Không sửa sách chỉ để kiểm tra. Nếu có lỗi, rollback commit về v2.3.2 trên Vercel/GitHub; dữ liệu server không cần khôi phục.
