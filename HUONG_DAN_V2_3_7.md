# Mộc Thư v2.3.7 — Điều hướng theo chương

- Menu **Đến chương** cạnh **Đến trang** trên PC, mobile và thanh nổi khi đọc mở rộng.
- Tự nhận diện các dòng tiêu đề riêng, như `CHƯƠNG 1: ...`, `Chương II — ...`, `LỜI MỞ ĐẦU`, `NGOẠI TRUYỆN`, `LỜI KẾT`. Không nhận dòng `Chương tiếp theo` hay nhãn `PHẦN 1` là chương.
- Vị trí chương tính theo thứ tự từ gốc; số trang được tính lại khi đổi font, màn hình hoặc chế độ đọc. Không chỉnh sửa văn bản sách hay timestamp.
- Chọn chương chỉ chuyển trang. Nếu đang phát audio và bật tự lật theo audio, tạm dừng audio để tránh tự nhảy lại trang cũ.
- **Nghe chương** dùng mốc đã đồng bộ đầu chương, chỉ khi audio và nội dung khớp, metadata đã tải, và có mốc trong 60 cụm chữ đầu chương. Không nội suy mốc giả. Nếu thiếu mốc đầu chương, nút bị vô hiệu hóa. Không cần bật highlight mới được dùng nút này.
- Sách không có tiêu đề chương nhận diện được vẫn sử dụng menu trang như cũ.

## Cập nhật từ v2.3.6
Upload đè `index.html`, `public/index.html`, `package.json`; file test mới và hướng dẫn có thể upload cùng. Không thay đổi API, Neon, Vercel Blob, AI Editor, cache hay Mộc Thư Studio. Không cần chạy lại Whisper.

## Kiểm thử
`npm test`: 49 bài test. Kiểm tra thêm bằng Chromium với HTML trực tiếp, mock thư viện/API/storage và WAV thử nghiệm: chọn chương, tăng cỡ chữ, mở rộng, ẩn/hiện dock, tua audio, đổi sang mobile. Điều hướng HTTP bị chặn trong môi trường test; chưa kiểm tra Vercel/Neon thật hoặc Safari iPhone.
