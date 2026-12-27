// Regression OQ-711: actor "Tiến" (witness) làm fetch ném lỗi header
// non ISO-8859-1, trang phiên FAT không tải.
import { describe, expect, it } from 'vitest';
import { decodeActorHeader, encodeActorHeader } from './actor-header.js';

describe('actor header encode/decode (P6.7.5)', () => {
  it('actor ASCII cũ gửi nguyên văn, decode nguyên văn', () => {
    expect(encodeActorHeader('witness1')).toBe('witness1');
    expect(encodeActorHeader('Anh A')).toBe('Anh A');
    expect(decodeActorHeader('witness1')).toBe('witness1');
    expect(encodeActorHeader('')).toBe('');
  });

  it('tên tiếng Việt có dấu mã hóa ASCII, Headers không ném, roundtrip đúng', () => {
    const encoded = encodeActorHeader('Tiến');
    expect(encoded.startsWith('utf8:')).toBe(true);
    expect(/^[\x20-\x7e]*$/.test(encoded)).toBe(true);
    // Đường thật của lỗi: Headers constructor ném với ByteString ngoài Latin-1.
    expect(() => new Headers({ 'x-vcs-actor': 'Tiến' })).toThrow();
    expect(new Headers({ 'x-vcs-actor': encoded }).get('x-vcs-actor')).toBe(encoded);
    expect(decodeActorHeader(encoded)).toBe('Tiến');
    expect(decodeActorHeader(encodeActorHeader('Nguyễn Văn Tiến — witness'))).toBe(
      'Nguyễn Văn Tiến — witness',
    );
  });

  it('actor ASCII bắt đầu bằng tiền tố utf8: không bị decode nhầm', () => {
    const actor = 'utf8:Ti%E1%BA%BFn';
    expect(decodeActorHeader(encodeActorHeader(actor))).toBe(actor);
  });

  it('chuỗi mã hóa hỏng giữ nguyên văn, không ném lỗi', () => {
    expect(decodeActorHeader('utf8:%E0%A4%A')).toBe('utf8:%E0%A4%A');
    expect(decodeActorHeader('utf8:%')).toBe('utf8:%');
  });
});
