// Version của server — @vcs/server (M0 §8.1–8.2).
// Giữ đồng bộ tay với `apps/server/package.json`; version.test.ts khóa
// VERSION === package.json.version (OQ-051 đã đóng 2026-12-17, T-OQ-004).
// File riêng để tránh import vòng tròn
// (routes.ts dùng VERSION, index.ts re-export).

export const VERSION = '0.1.0';
