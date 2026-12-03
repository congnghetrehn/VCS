// Lỗi S7 — @vcs/comms (M5 §7.2 + §15, P5.5).

/** Lỗi khung/giao thức ở codec thuần (không mạng). */
export class S7CodecError extends Error {
  readonly code: 'FRAME' | 'PROTOCOL' | 'TOO_LARGE';
  constructor(code: 'FRAME' | 'PROTOCOL' | 'TOO_LARGE', message: string) {
    super(`S7 ${code}: ${message}`);
    this.name = 'S7CodecError';
    this.code = code;
  }
}

/** Lỗi client TCP S7 (kết nối/timeout/giao thức/từ chối). */
export class S7ClientError extends Error {
  readonly kind: 'CONNECTION' | 'TIMEOUT' | 'PROTOCOL' | 'REFUSED';
  /** Mã lỗi header S7 (errClass/errCode) khi kind là REFUSED/PROTOCOL. */
  readonly errClass: number | undefined;
  readonly errCode: number | undefined;
  constructor(
    kind: 'CONNECTION' | 'TIMEOUT' | 'PROTOCOL' | 'REFUSED',
    message: string,
    errClass?: number,
    errCode?: number,
  ) {
    super(message);
    this.name = 'S7ClientError';
    this.kind = kind;
    this.errClass = errClass;
    this.errCode = errCode;
  }
}

/** Lỗi header S7 (errClass/errCode ≠ 0 trong Ack/AckData) — client map thành REFUSED/PROTOCOL. */
export class S7HeaderError extends S7CodecError {
  readonly errClass: number;
  readonly errCode: number;
  constructor(errClass: number, errCode: number, context: string) {
    super(
      'PROTOCOL',
      `${context} bị CPU từ chối (err 0x${errClass.toString(16).padStart(2, '0')} 0x${errCode.toString(16).padStart(2, '0')})`,
    );
    this.name = 'S7HeaderError';
    this.errClass = errClass;
    this.errCode = errCode;
  }
}

/** Lỗi server S7 (cấu hình/cổng) — mang mã Diagnostic COM-E001/COM-E002. */
export class S7ServerError extends Error {
  readonly code: string;
  readonly hint: string;
  constructor(code: string, message: string, hint: string) {
    super(message);
    this.name = 'S7ServerError';
    this.code = code;
    this.hint = hint;
  }
}
