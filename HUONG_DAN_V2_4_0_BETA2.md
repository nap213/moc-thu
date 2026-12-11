# Mộc Thư v2.4.0 Beta 2

Bản này dựa trên ZIP Beta 1. Bốn file gốc package.json, public/index.html, lib/chapters.js, api/audio.js đã đối chiếu SHA blob với GitHub main. Bản cập nhật chưa được deploy. Không thay đổi Environment Variables, không tự bật chế độ chương, không cắt hoặc xóa MP3 cũ. Tài liệu Beta 1 lưu làm lịch sử; áp dụng hướng dẫn này cho Beta 2.

## Admin: hai cách quản lý audio
Mở sách sau khi đăng nhập Admin > khu vực Sách nói > Quản lý audio (chỉ Admin).
- Audio toàn sách: giữ cách upload một MP3/WAV dài như trước; chế độ này không tự thêm khoảng nghỉ vào nội dung file có sẵn.
- Audio theo từng chương: bảng trạng thái luôn hiển thị trong mục quản lý, mặc định lời mở đầu + chương 1 cùng file. Có tùy chọn lời mở đầu riêng. Sách đã có audio đầu sách/chương 1 riêng từ Beta 1 tiếp tục mặc định bố cục riêng để không mất liên kết. Thay đổi bố cục khi chế độ chương chưa bật; dữ liệu upload cũ được giữ.
- Tùy chọn nối audio dài hiện có + chương mới: chỉ hiện khả dụng nếu hash của văn bản gốc gắn với audio dài và job Read Along cũ khớp chính xác phần đầu văn bản hiện tại đến một ranh giới chương. Nếu không khớp, giữ chế độ toàn sách; không suy đoán hoặc cắt file. Chuẩn bị audio chương mới trong phần còn lại. Không tạo thêm bản MP3 tổng, giữ URL Blob cũ và job cũ. Nếu phần đầu sách được sửa, chế độ nối sẽ từ chối dữ liệu không khớp và cần Admin xử lý hoặc quay về bản toàn sách.
- Upload MP3/WAV từng file, dùng Studio để đồng bộ, mở lại sách để cập nhật. Bấm Bật audio từng chương chỉ sau khi có đủ audio đúng phiên bản cho các chương hiện có. Khi đã bật và bổ sung chương mới chưa có audio, phát đến chương liền trước rồi dừng. Về audio toàn sách để quay lại cách cũ.
- Không dọn audio cũ trong Blob khi chưa xác nhận toàn bộ luồng trên sách mẫu.

## Phát và Read Along
Các file phát liên tiếp theo thứ tự, giữa hai file có WAV im lặng 5 giây ở tốc độ 1x (tốc độ khác thay đổi thời gian thực). Không thêm im lặng vào giữa mở đầu và chương 1 khi cùng file, không thêm sau file cuối. Khoảng nghỉ là tài nguyên tĩnh nhỏ ~80 KB, không phải Blob mới. Tua chủ động vào khoảng nghỉ nhảy đến đầu file kế tiếp. Tạm ngừng highlight khi đang nghỉ. Nếu iOS chặn tự phát, có thể phải bấm Phát; độ trễ tải mạng có thể khiến khoảng nghỉ thực tế dài hơn.
Thanh tua tổng hiển thị khi biết thời lượng của toàn bộ chuỗi file liên tục bắt đầu từ đầu sách (ưu tiên thời lượng Read Along, cập nhật theo metadata thật khi phát; thử tải metadata file tiếp theo nếu cần). Nếu thiếu thời lượng, thanh tua dùng file hiện tại. Không tải trước toàn bộ MP3. Resume trong khoảng nghỉ có thể nghe lại phần cuối rất ngắn của file trước, không lưu riêng vị trí trong file im lặng.
Studio chọn mục chương được website trả về; file chương 1 gộp có nội dung mở đầu + chương 1. Mục audio dài gốc vẫn tồn tại; không chọn mục toàn sách để đồng bộ riêng chương. Nếu nối audio dài cũ, dùng bộ timestamp đã công bố và chỉ đồng bộ các chương mới; không chạy lại sync toàn sách trên audio cũ khi sách đã dài thêm. Menu chương trên reader vẫn riêng, khi bấm Nghe chương nằm trong file gộp hoặc file dài sẽ dùng cue phù hợp, không tự đoán nếu thiếu cue.

## Đường phân cách
CSS trên chính đoạn tiêu đề chương 2 trở đi (cả dạng số La Mã hoặc số viết chữ nhận diện được), đo cùng phần phân trang; không thêm ký tự vào sách, không đổi content hash hoặc thứ tự từ. Không áp dụng cho lời mở đầu/chương 1/tiêu đề phần nhỏ. Số trang có thể thay đổi.

## Kiểm thử và triển khai
63 bài test Node, 42 bài test Python, kiểm tra syntax JavaScript. Chưa kiểm thử E2E trên Vercel, Neon/Blob thật, trình duyệt PC/iPhone, hoặc Whisper CUDA. Nên thử bằng sách mẫu ngắn 2–3 chương và môi trường có dữ liệu test riêng, kiểm tra 5 giây, tua qua ranh giới, pause/resume, 1x/1.5x, Read Along, chuyển về audio toàn sách và khóa màn hình. Backup source/database trước deploy; đừng dùng Preview ghi vào production. Chưa có Sleep Timer, Bookmark, tìm kiếm (bản tiếp theo).
