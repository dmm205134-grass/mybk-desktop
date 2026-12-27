# MyBK Desktop

Ứng dụng desktop dành riêng cho sinh viên Đại học Bách Khoa TP.HCM (HCMUT) trên Windows 10/11: gom **MyBK**, **BK-LMS (BKeL)**, **Thông tin sinh viên (TKB / Điểm)** và **BKPay** vào một cửa sổ hiện đại, có icon ngoài màn hình, tự làm đẹp giao diện và tự động giữ đăng nhập an toàn.

## Tính năng chính

- **Gom toàn bộ cổng Bách Khoa trong 1 app**:
  - `Ctrl+1` — **MyBK** (`mybk.hcmut.edu.vn/my/index.action`)
  - `Ctrl+2` — **BK-LMS / BKeL** (`lms.hcmut.edu.vn/my/`)
  - `Ctrl+3` — **Thông tin SV** (`mybk.hcmut.edu.vn/stinfo/`)
  - `Ctrl+4` — **BKPay** (`bkpay.hcmut.edu.vn`)
- **Làm đẹp giao diện trực tiếp (`Ctrl+Shift+T`)**:
  - **Tối hiện đại (Dark)** — dịu mắt, bo góc, giữ nguyên màu logo & hình ảnh
  - **Sáng tối giản (Light)** — tinh gọn, sạch sẽ
  - **Bản gốc (Original)** — hiển thị nguyên bản web trường khi cần
- **Luôn giữ đăng nhập an toàn**:
  - Tự động lưu cookies/session cục bộ trên máy (`persist:mybk-session`), mở app là vào thẳng.
  - Hỗ trợ **Tự động đăng nhập HCMUT SSO** khi phiên bị trường hết hạn: tài khoản được mã hóa bằng **Windows DPAPI** (`safeStorage`) và **chỉ lưu cục bộ trên máy bạn**.
  - An toàn: tự dừng nếu trang SSO báo sai mật khẩu hoặc yêu cầu CAPTCHA/2FA.
- **Tiện ích nhỏ**: thanh tiêu đề mượt kiểu Windows 11, thu gọn sidebar, chỉnh độ phóng đại (`Ctrl + / - / 0`), thông báo khi tải slide/bài tập.

## Cách cài đặt ra màn hình Desktop trên Windows 10/11

1. Cài **Node.js (bản LTS)** tại https://nodejs.org/ (nếu máy chưa có).
2. Tải thư mục `mybk-desktop` này về máy Windows của bạn.
3. **Cách 1 (Khuyên dùng — tạo file cài `.exe` có icon ngoài Desktop)**:
   - Nhấn đúp vào file `build-windows.bat`.
   - Đợi ~1–2 phút, thư mục `dist/` sẽ tự mở ra với 2 file:
     - `MyBK Desktop Setup 1.0.0.exe` — cài đặt xong tự tạo **icon MyBK Desktop ngoài màn hình Desktop** & Start Menu.
     - `MyBK-Desktop-Portable-1.0.0.exe` — chạy trực tiếp không cần cài.
4. **Cách 2 (Chạy nhanh không cần đóng gói)**:
   - Nhấn đúp vào `start-app.bat` (hoặc chạy `npm install && npm start` trong Terminal).

## Thiết lập tự động đăng nhập SSO

1. Mở **MyBK Desktop**, bấm biểu tượng **⚙️ Cài đặt** ở góc trên bên phải (hoặc nút **Chưa lưu SSO** dưới cùng thanh bên trái).
2. Bật công tắc **Tự động đăng nhập HCMUT SSO**.
3. Nhập **Tên đăng nhập BKNetID** và **Mật khẩu**, sau đó bấm **Lưu tài khoản mã hóa**.
4. Từ giờ mỗi khi phiên SSO hết hạn, app sẽ tự điền và đăng nhập lại giúp bạn.


## Có gì mới ở bản v4.0.0
- **🎓 Lộ trình & ĐKMH (`Ctrl+7`)**: 5 tab chuyên sâu (Tổng quan & Đồng bộ, Tóm tắt môn, Lộ trình 8 kỳ TKVM K2024 132 TC, Xếp lịch ĐKMH, Nhắc nhở & Điện thoại).
- **Tự đọc dữ liệu MyBK 3 tầng**: tự động quét DOM khi duyệt `Thông tin SV` / `BK-LMS` / `ĐKMH`, kết hợp nút `✨ AI đọc trang hiện tại` và nhập thủ công dự phòng.
- **Bộ xếp lịch ĐKMH không trùng**: sinh 2–3 phương án TKB trên lưới tuần Thứ 2–Thứ 7 (Tiết 1–16), cảnh báo môn nút cổ chai (`TQ`/`SHT`/`KN`), tô sáng trực tiếp lên bảng ĐKMH và xuất lịch `.ics`.
- **Nhắc nhở Windows & Điện thoại**: hỗ trợ cả `ntfy.sh` và `Telegram Bot` (mã hóa Windows DPAPI), nhắc trước 3 ngày / 24h / 3h cho deadline BK-LMS, giờ yên tĩnh `23:00–06:30`.

## Tính năng mới trong v4.1.0
- **⚡ Đồng bộ 1 chạm chạy ngầm (`Quick` & `Deep + AI`)**: Chỉ cần bấm 1 nút để tự động mở ngầm `Thông tin SV` (Bảng điểm, TKB, Lịch thi), `BK-LMS` (Dashboard + tối đa 8 trang môn học ở chế độ Sâu), và `ĐKMH` dùng chung phiên đăng nhập SSO, có thanh tiến trình trực tiếp, tự khôi phục SSO và tùy chọn tự đồng bộ nhanh khi mở app (`>6h`).
- **🧬 Tối ưu theo Phong cách học cá nhân**: Tự phân tích nhịp học thực tế (TC/kỳ, Học kỳ Hè, môn học vượt/dời, nhóm môn mạnh/yếu, môn ngoài khung, gợi ý học cải thiện), hỗ trợ tùy chỉnh chiến lược Đại cương/Chính trị, bật/tắt Học kỳ Hè (`HKx3`), ghim/dời môn tự do (kiểm tra cứng `TQ`/`SHT`) và thêm môn ngoài khung / tự chọn tự do.

## Tính năng mới & Rework toàn diện trong v4.2.0
- **⏰ Sửa chuẩn Deadline BK-LMS**: Đọc chuẩn timestamp & tiêu đề ngày nhóm của Moodle 4 Timeline, bỏ tự tăng năm sai khi AI đọc trang, lọc sạch mã nhóm giả (`CC03`/`L01`), tách rõ tab **Sắp tới / Đã qua** và thêm nút **🧹 Dọn cũ**.
- **👁️ Cửa sổ đồng bộ trực tiếp & Đọc TKB chuẩn hơn**: Bổ sung tự duyệt các route trực tiếp của MyBK `/app/` (TKB, Bảng điểm, Lịch thi) + hỗ trợ bảng `rowspan`/PrimeNG/ARIA, kèm nút **👁️ Xem cửa sổ đồng bộ**, **⏸ Tạm dừng / ▶ Tiếp tục** và **📥 Đọc trang đang mở** để tự bấm tới đúng trang TKB nếu cần.
- **📚 Tóm tắt môn 2 cột (Master-Detail) bám tình trạng học thật**: Mặc định hiển thị các môn **Đang học** (từ BK-LMS & TKB) và **Đã học** (từ bảng điểm, kể cả môn ngoài khung), bố cục 2 cột thoáng mắt dễ đọc, khung CTĐT tách sang bộ lọc phụ.
- **🗺️ Rework hoàn toàn Lộ trình cá nhân**: Sửa triệt để lỗi xếp lẻ 2–3 TC/kỳ; tự động gom đủ **132 TC** (gồm đủ 24 TC tự chọn theo 4 định hướng TKVM), xếp cùng kỳ môn **Song hành (`SHT`)**, lấp đầy hợp lý **14–18 TC/kỳ chính**, và hỗ trợ **kéo-thả thẻ môn trực tiếp** giữa các kỳ kèm thanh chuyển kỳ nhanh.

## Tính năng mới trong v4.3.0
- **📈 Biểu đồ GPA tích lũy tương tác & Mô phỏng điểm**: Biểu đồ cột + đường SVG trực quan theo từng học kỳ (chuyển đổi hệ 4.0 / hệ 10.0), rê chuột xem chi tiết, bấm vào từng cột học kỳ để xem danh sách môn đã học, kèm thanh kéo mô phỏng GPA tích lũy kỳ tới.
- **📅 Thời khóa biểu tuần kiểu Google Calendar**: Lưới Thứ 2–Thứ 7 theo khung giờ chuẩn Bách Khoa (06:00–21:00 / Tiết 1–16), khối môn bo tròn tự tô màu theo mã môn, đường chỉ giờ hiện tại, bấm vào tiết xem Phòng/Nhóm/Tuần học và nút chuyển nhanh sang dạng danh sách.
- **🗺️ Lộ trình 3 chế độ + Kỳ Hè tùy chỉnh + Kho môn & Tự chọn CTĐT kéo-thả 2 chiều**: Sửa sạch lỗi tên học kỳ (`HK801` → `HK252/HK253/HK261...`), chọn học kỳ bắt đầu, thêm `+ ☀️ Thêm kỳ Hè` & xóa kỳ trống, chuyển đổi giữa **AI tối ưu / Theo CTĐT mẫu / Tự kéo-thả từ đầu**, cùng khu vực Dock 2 tab (`📦 Môn bắt buộc còn lại` và `🎯 Môn tự chọn CTĐT Nhóm A/B/C/Tự do`) kéo-thả 2 chiều.

## Tính năng mới trong v4.4.0
- **✨ Tinh gọn giao diện toàn diện (Progressive Disclosure · Phong cách Apple / Linear)**:
  - **1 nút `🔄 Đồng bộ ▾` duy nhất trên thanh trên cùng**: Gom gọn toàn bộ 6 thao tác đồng bộ (`Đồng bộ nhanh`, `Đồng bộ sâu + AI`, `Xem/Ẩn cửa sổ đồng bộ`, `AI đọc trang hiện tại`, `Nhập/Dán thủ công`, `Xuất lịch .ics` và công tắc `Tự đồng bộ khi mở app`) vào 1 menu xổ xuống mượt mà.
  - **Tổng quan thoáng mắt — bấm tới đâu mở tới đó**: Mặc định chỉ hiển thị 4 thẻ KPI tinh gọn (`Tiến độ`, `GPA tích lũy`, `Lịch học`, `Deadline`) và danh sách Deadline sạch sẽ; bấm vào **GPA**, **Lịch học** hoặc **Tiến độ** để trượt mở mượt mà biểu đồ GPA, TKB Google Calendar hoặc phân tích học tập.
  - **📈 Biểu đồ đường cong GPA có hiệu ứng mượt**: Nâng cấp biểu đồ GPA tích lũy thành **đường cong Cubic Bézier + vùng gradient** có hiệu ứng tự vẽ khi mở và chuyển động mượt tại chỗ (không giật nháy) khi kéo thanh mô phỏng điểm hoặc đổi hệ 4.0 / 10.0.
  - **🗺️ Lộ trình tập trung hoàn toàn vào các học kỳ**: Thu gọn bảng **⚙️ Tùy chỉnh** (phong cách học + thêm môn ngoài khung) và **📦 Kho môn & Tự chọn CTĐT** vào ngăn kéo ẩn/hiện trên thanh công cụ gọn gàng (tự động mở Kho môn khi chuyển sang chế độ `Tự kéo-thả`).

## Tính năng mới trong v4.5.0
- **📅 Thời khóa biểu chuẩn theo từng tuần học của Bách Khoa (Tuần 35..50)**: Tự đọc chuẩn cột `HỌC KỲ` (`20261`) và `TUẦN HỌC` dạng phân tách `|` (kể cả môn thí nghiệm tuần chẵn/lẻ hay học bù 1 tuần duy nhất), mặc định mở đúng tuần hiện tại kèm thanh chuyển `< Tuần trước | Tuần XX (dd/MM–dd/MM) | Tuần sau >` và nút `Xem tất cả tuần`.
- **☀️ Thanh "Hôm nay học gì" cực gọn trên Tổng quan**: Tự đối chiếu đúng tuần học hiện tại để báo môn đang học / đếm ngược tới tiết tiếp theo cùng phòng học (hoặc báo hôm nay được nghỉ).
- **📈 Biểu đồ GPA theo từng học kỳ chuẩn xác & bỏ hoàn toàn môn Thể dục (`PE*`) / Quốc phòng (`MI*`) / `SA*` / `SK*`**: Sửa triệt để lỗi gộp điểm 1 điểm do `semesterTaken` & mã kỳ 5 chữ số (`20241`/`20252`) / tiêu đề thẻ học kỳ MyBK; đường cong chính hiển thị **GPA từng học kỳ**, kèm công tắc bật/tắt đường tích lũy, **Mục tiêu xếp loại bằng (Khá / Giỏi 3.2 / Xuất sắc 3.6)** và công cụ **Gán học kỳ nhanh** nếu dữ liệu cũ thiếu mã kỳ.
- **➕ Thêm được cả Học kỳ chính & Học kỳ Hè trong Lộ trình**: Nút **`+ Thêm học kỳ ▾`** ngay trên thanh Lộ trình cho phép thêm bất kỳ kỳ chính (`HK261`, `HK262`, `HK281`, `HK291`...) hay kỳ Hè (`HK263 (Hè)`...) trong chế độ Tự kéo-thả cũng như AI/CTĐT mẫu, tự sắp xếp đúng thứ tự thời gian.

## Tính năng mới & Tối ưu toàn diện trong v5.0.0
- **⌘ Bảng lệnh nhanh Command Palette (`Ctrl+K`)**: Bấm `Ctrl+K` (hoặc bấm thanh địa chỉ) để mở nhanh mọi cổng MyBK, tab Study Planner (GPA, TKB tuần, Lộ trình, ĐKMH, Nhắc nhở), Thi thử AI, Đồng bộ nhanh/sâu, Chia đôi màn hình (`Ctrl+\`), Pomodoro, Nhạc nền và Cài đặt.
- **🧮 Máy tính khoa học tương thích CSP & Tự lưu bài thi thử**: Viết lại toàn bộ bộ tính toán học thuần JS (không dùng `Function`/`eval`), hỗ trợ `sin/cos/tan/sqrt/log/ln/pi/e/^`, tự động lưu bài làm dở (`localStorage`) + khôi phục tức thì, sửa kéo-thả file trên Electron 35 (`webUtils.getPathForFile`), sửa nút **Ôn câu sai** và thêm phím tắt `Alt+N`/`Alt+P`/`Alt+F`.
- **🍅 Pomodoro chuẩn thời gian thực & Tùy chỉnh nhanh**: Chống trôi giờ khi app chạy nền, đếm số phiên tập trung trong ngày, chuột phải để tùy chỉnh thời lượng Học/Nghỉ (preset `25/5`, `45/10`, `50/10` hoặc tự nhập) và lưu vĩnh viễn.
- **🛡️ Sửa triệt để hàng loạt lỗi ngầm Main Process & Study Planner**:
  - Sửa lỗi crash gửi thông báo `ntfy.sh` có tiếng Việt/emoji (chuyển sang JSON UTF-8 + timeout 10s).
  - Nâng cấp xuất lịch `.ics` chuẩn `Asia/Ho_Chi_Minh` (`VTIMEZONE`) và đúng từng tuần học `RDATE` của Bách Khoa.
  - Sửa nút `Dọn cũ` không bao giờ xóa nhầm deadline sắp tới; sửa lỗi mất focus khi gõ tìm môn; giữ nguyên môn 0 tín chỉ (`PE`/`MI`).
  - Lịch Google Calendar tự chia cột khi có 2 lớp trùng khung giờ; Biểu đồ GPA hỗ trợ trọn vẹn giao diện Sáng & Tối, cập nhật trục Y mượt tại chỗ.
  - Gắn cảnh báo `⚠️ TQ/SHT` trực tiếp lên thẻ môn trong Lộ trình; bổ sung chọn môn bằng chip và **Lưu / Xem / Xóa Phương án ĐKMH**; cho phép chỉnh giờ yên tĩnh & ngắt kết nối Telegram Bot.
- **✨ Hiệu năng 60fps & Liquid Glass mượt mà**: Tối ưu tracking ánh sáng bằng `requestAnimationFrame`, chuyển thanh tải sang GPU `transform`, tự tắt AudioContext khi dừng nhạc, dọn sạch bộ đếm & listener khi thoát app, và hoàn thiện độ tương phản chế độ Sáng dịu.



