# Vận hành & Nhật ký Deploy (`coup-online`)

## 1. Cấu hình Deploy (Render Free)
- **Repo GitHub:** `https://github.com/tranthanh070605/coup-online` (nhánh `main`).
- **URL Live (Render):** `https://coup-online-ey26.onrender.com`
- **File cấu hình:** `render.yaml` (`runtime: node`, `region: singapore`, `plan: free`, `healthCheckPath: /health`, `autoDeploy: true`).
- **Endpoint kiểm tra:** `GET /health` trả về `{"ok":true}`.
- **Lưu ý RAM State:** Toàn bộ state phòng và ván chơi nằm trên RAM (không có database). Khi server restart/redeploy — hoặc khi **Render Free sleep sau 15 phút** không có người truy cập — các phòng đang mở sẽ bị xóa.

## 2. Nhật ký phiên 2026-12-10
- **Thử tunnel tạm từ máy cá nhân:**
  - Cloudflare Quick Tunnel bị rate-limit HTTP 429.
  - `localhost.run` bản free bị bóp băng thông 60s/phút và xoay domain sau ~3 phút (`502 Bad Gateway`).
  - Chuyển tạm sang Pinggy (giới hạn 60 phút/phiên).
- **Chốt phương án ổn định lâu dài (GitHub + Render Free):**
  - Đã thêm `.gitignore`, `render.yaml`, `engines.node` (`>=18.0.0`) vào `package.json`, khởi tạo Git và push lên `tranthanh070605/coup-online`.
  - Render Blueprint đã deploy live thành công tại `https://coup-online-ey26.onrender.com` (đã xác nhận `/health` và Socket.IO hoạt động).
