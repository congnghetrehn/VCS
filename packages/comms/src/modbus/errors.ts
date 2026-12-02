// Lỗi của Modbus — @vcs/comms (M4 §6, §15).
// Codec thuần không ném chuỗi trần: mọi lỗi có mã exception Modbus hoặc mã
// diagnostic COM-* để server/CLI phân loại.

/** Mã exception Modbus (§6.1). */
export type ModbusExceptionCode = 1 | 2 | 3 | 4;

export const MODBUS_EXCEPTION_NAMES: Record<ModbusExceptionCode, string> = {
  1: 'illegal function',
  2: 'illegal data address',
  3: 'illegal data value',
  4: 'server device failure',
};

/** Lỗi khung MBAP nghiêm trọng — không có FC để trả exception, server phải
 * đóng kết nối (§6.1: "khung sai → đóng kết nối + log"). */
export class ModbusFrameError extends Error {
  readonly code = 'FRAME' as const;
  constructor(message: string) {
    super(message);
    this.name = 'ModbusFrameError';
  }
}

/** Lỗi mã hóa kiểu dữ liệu (§6.2: String → COM-E012; giá trị ngoài khoảng
 * kiểu → lỗi RANGE kèm thông báo). Dùng cho encode/decode ở biên codec. */
export class ModbusEncodingError extends Error {
  readonly code: 'COM-E012' | 'RANGE';
  constructor(code: 'COM-E012' | 'RANGE', message: string) {
    super(message);
    this.name = 'ModbusEncodingError';
    this.code = code;
  }
}

/**
 * Lỗi client Modbus TCP (P4.3, §6.5): kết nối thất bại, timeout sau hết số
 * lần thử lại, exception từ server, hoặc khung phản hồi sai giao thức.
 * Adapter phân biệt CONNECTION/TIMEOUT (→ nối lại) với EXCEPTION/PROTOCOL
 * (→ diagnostic, không nối lại ngay).
 */
export class ModbusClientError extends Error {
  readonly code: 'CONNECTION' | 'TIMEOUT' | 'EXCEPTION' | 'PROTOCOL';
  readonly exception?: ModbusExceptionCode;
  constructor(code: 'CONNECTION' | 'TIMEOUT' | 'EXCEPTION' | 'PROTOCOL', message: string, exception?: ModbusExceptionCode) {
    super(message);
    this.name = 'ModbusClientError';
    this.code = code;
    if (exception !== undefined) this.exception = exception;
  }
}
