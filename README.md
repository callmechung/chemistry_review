# ChemLab Studio · Web ôn thi Hoá học

Ứng dụng web tĩnh (không cần backend, chạy trực tiếp bằng trình duyệt hoặc GitHub Pages) giúp ôn tập trắc nghiệm linh hoạt cho nhiều môn Hoá học, sử dụng nguồn đề tạo trực tiếp từ **Gemini**.

## Tính năng chính

- **Tách biệt tuyệt đối theo Tag môn học (không trộn môn A với B, C)**:
  - Khi nhập đề, người dùng tự gõ Tag môn học tuỳ ý (ví dụ: `Organic Chemistry`, `Inorganic Chemistry`, `Physical Chemistry`, `Analytical Chemistry`...) hoặc chọn nhanh từ danh sách tag đã có.
  - Thanh chuyển môn trên cùng giúp chọn **đúng 1 môn đang học**. Toàn bộ chế độ **Học**, **Thi thử**, **Lỗi sai** và **Thư viện** chỉ lấy câu hỏi trong môn đang chọn, không bao giờ trộn lẫn sang môn khác.
- **Trình tạo câu lệnh (Prompt Builder) cho Gemini**:
  - Tự động sinh câu lệnh theo Môn học, Chủ đề/Chương, Số câu, Ngôn ngữ (`Tiếng Việt`, `English`, `Song ngữ`), Mức độ, chế độ bám sát tài liệu/NotebookLM và tuỳ chọn kèm giải thích ngắn.
  - Chỉ cần bấm **Copy câu lệnh** → dán vào Gemini → dán kết quả lại vào web.
- **Nhập mới & Cập nhật đề trực tiếp**:
  - **Tạo bộ đề mới**: tự nhận diện `Môn:` / `Đề:` từ kết quả Gemini, hỗ trợ cả định dạng Tiếng Việt (`Câu 1:` / `Đáp án:`), Tiếng Anh (`Question 1:` / `Answer:`) và JSON.
  - **Cập nhật bộ đề có sẵn**: hỗ trợ **Ghép thêm câu mới** (tự động lọc câu trùng và đánh số tiếp nối) hoặc **Thay thế toàn bộ** bộ đề, cập nhật ngay phiên học mà không cần tải lại trang.
  - Hỗ trợ đổi Tag môn, đổi tên bộ đề, gắn tag phụ (`#Midterm`, `#Final`...) và quản lý kho đề theo từng môn.
- **Hiển thị công thức hoá học rõ ràng**:
  - Hỗ trợ ký hiệu Unicode (`H₂O`, `SO₄²⁻`, `Fe³⁺`, `sp³`, `→`, `⇌`, `ΔH°`) và tự định dạng các công thức phổ biến (`H2SO4`, `Cr2O7^2-`, `sp2`, `->`, `<=>`).
- **Ôn tập thông minh & Phản hồi Gemini**:
  - Chế độ học không lặp câu theo **Toàn môn**, **Từng bộ đề/chương**, hoặc **Từng mục nhỏ**.
  - Thi thử tính giờ riêng theo môn, có bảng nhảy nhanh giữa các câu.
  - Tự gom câu làm sai theo từng môn, hỗ trợ ôn lại chỉ câu sai hoặc 1-click copy prompt gửi Gemini giải thích cơ chế/công thức.
  - Bỏ qua / báo câu lỗi để ẩn khỏi phiên học và gửi feedback cho Gemini tạo câu thay thế.
- **Đồng bộ kho đề lên GitHub Pages (`data/bank.js`) & giữa các thiết bị (JSON)**:
  - Khi thêm/cập nhật đề trên web, bấm **Tải `bank.js` cập nhật Git** → ghi đè vào `data/bank.js` → `git push` để mọi thiết bị (điện thoại, iPad, laptop) mở link GitHub Pages đều tự động nhận đề mới.

## Cấu trúc thư mục

```text
chem-study/
├── index.html      # Giao diện chính
├── styles.css      # Giao diện sáng/tối & màu nhận diện từng môn
├── app.js          # Toàn bộ logic học, thi thử, prompt builder, parser & đồng bộ
├── data/
│   └── bank.js     # Kho đề đồng bộ qua Git (mặc định trống, tự động merge khi push)
└── README.md
```

## Cách chạy & Đưa lên GitHub Pages

1. **Chạy thử ngay trên máy**: mở trực tiếp file `index.html` bằng trình duyệt.
2. **Đưa lên GitHub làm web (GitHub Pages)**:
   ```powershell
   cd "d:\Ebe Tiên\chem-study"
   git init
   git add .
   git commit -m "Initial commit: ChemLab Studio"
   git branch -M main
   git remote add origin https://github.com/<USERNAME>/<REPO_NAME>.git
   git push -u origin main
   ```
   Sau đó vào **Settings → Pages → Build and deployment → Source: Deploy from a branch (`main` / `/ (root)`)** trên GitHub để nhận link web.
3. **Cập nhật đề lên web cho mọi thiết bị**:
   - Nhập hoặc cập nhật bộ đề mới trên web (tab **Nhập & Cập nhật đề**).
   - Bấm **⬇ Tải bank.js cập nhật Git** và lưu đè vào `data/bank.js`.
   - Chạy:
     ```powershell
     git add data/bank.js
     git commit -m "Update chemistry question sets"
     git push
     ```
