// Kiosk trainee (P6.4.7 Q2): trainee đang có phiên training running
// thì shell khóa trong dự án đó — chỉ Huấn luyện, màn HMI runtime/
// danh sách màn, Alarm list và Help. Phiên finished/aborted (server
// báo locked=false) là mở khóa ngay; không khóa token/đăng xuất.
// Hàm thuần để test không cần DOM.
export interface TrainingKioskState {
  locked: boolean;
  projectId: string;
  sessionId: string | null;
}

const ALLOWED_SUFFIXES = [
  '/training',
  '/hmi/screens',
  '/hmi/alarms',
] as const;

/** Đường dẫn trainee được ở lại khi kiosk khóa. */
export function trainingKioskAllowed(pathname: string, projectId: string): boolean {
  if (pathname === '/help') return true;
  const base = `/p/${projectId}`;
  if (ALLOWED_SUFFIXES.some((suffix) => pathname === `${base}${suffix}`)) return true;
  // HMI runtime từng màn: /p/<p>/hmi/runtime/<id>
  return pathname.startsWith(`${base}/hmi/runtime/`);
}

/**
 * Route cần chuyển tới khi kiosk khóa mà trainee ở ngoài vùng cho
 * phép; null = ở yên. Không khóa (locked=false) luôn null — phiên
 * kết thúc/abort là thoát được, không khóa cứng người dùng.
 */
export function trainingKioskRedirect(
  pathname: string,
  kiosk: TrainingKioskState | null,
): string | null {
  if (kiosk === null || !kiosk.locked) return null;
  if (trainingKioskAllowed(pathname, kiosk.projectId)) return null;
  return `/p/${kiosk.projectId}/training`;
}
