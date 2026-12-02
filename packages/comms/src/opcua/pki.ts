// PKI OPC UA — @vcs/comms (M4 §7.3).
// Thư mục PKI: <pkiRoot>/ với own/ (chứng chỉ + khóa server), trusted/,
// rejected/, issuers/ — rootFolder của OPCUACertificateManager.
// Chứng chỉ server tự sinh: RSA ≥ 2048, SHA-256, hiệu lực 5 năm,
// applicationUri = urn:<hostname>:vcs:<serverId>, SAN = hostname + FQDN +
// localhost + IP cục bộ. Chứng chỉ có sẵn được tái sử dụng; chỉ tạo lại khi
// hostname/FQDN/localhost thiếu trong SAN (IP không kích hoạt tạo lại: IP
// phù du theo WiFi/VPN, tạo lại sẽ làm SCADA mất tin tưởng — xem OQ-414).

import { promises as fs } from 'node:fs';
import { join } from 'node:path/posix';
import {
  OPCUACertificateManager,
  getFullyQualifiedDomainName,
  getHostname,
  getIpAddresses,
  makeSubject,
} from 'node-opcua';
import { convertPEMtoDER, exploreCertificate, makeSHA1Thumbprint } from 'node-opcua-crypto';
import { toPosixPath } from '../posix-path.js';

/** Hiệu lực chứng chỉ tự sinh: 5 năm (§7.3). */
export const CERT_VALIDITY_DAYS = 365 * 5;

/** applicationUri của server: urn:<hostname>:vcs:<serverId> (§7.3). */
export function serverApplicationUri(serverId: string, hostname?: string): string {
  return `urn:${hostname ?? getHostname()}:vcs:${serverId}`;
}

/** Đường dẫn PKI (dạng posix, `/`) để hiển thị/log. */
export interface PkiPaths {
  root: string;
  certificateFile: string;
  privateKeyFile: string;
  trustedFolder: string;
  rejectedFolder: string;
}

export function pkiPaths(pkiRoot: string): PkiPaths {
  const root = toPosixPath(pkiRoot);
  return {
    root,
    certificateFile: join(root, 'own/certs/certificate.pem'),
    privateKeyFile: join(root, 'own/private/private_key.pem'),
    trustedFolder: join(root, 'trusted/certs'),
    rejectedFolder: join(root, 'rejected'),
  };
}

/** Tạo manager cho một PKI store. Caller tự dispose() khi xong. */
export function createCertificateManager(
  pkiRoot: string,
  opts: { autoTrustClients: boolean; disableFileWatchers?: boolean },
): OPCUACertificateManager {
  return new OPCUACertificateManager({
    rootFolder: toPosixPath(pkiRoot),
    automaticallyAcceptUnknownCertificate: opts.autoTrustClients,
    keySize: 2048,
    disableFileWatchers: opts.disableFileWatchers ?? false,
  });
}

export interface ServerCertificateResult {
  certificateFile: string;
  privateKeyFile: string;
  /** true khi chứng chỉ vừa được tạo mới hoặc tạo lại. */
  regenerated: boolean;
  /** Lý do tạo/tạo lại (hiển thị + log). */
  reason?: string;
}

function currentHostnames(hostname?: string): { hostname: string; fqdn: string; ips: string[] } {
  const h = hostname ?? getHostname();
  return { hostname: h, fqdn: getFullyQualifiedDomainName(), ips: getIpAddresses() };
}

/** Các tên DNS mà chứng chỉ phải chứa (hostname + FQDN + localhost). */
export function requiredCertDns(hostname?: string): string[] {
  const { hostname: h, fqdn } = currentHostnames(hostname);
  return [...new Set([h, fqdn, 'localhost'])].sort();
}

/** Đọc SAN DNS của một chứng chỉ PEM; trả về [] khi đọc lỗi. */
export function certSanDns(pem: string): string[] {
  try {
    const der = convertPEMtoDER(pem);
    const info = exploreCertificate(der);
    const san = info.tbsCertificate.extensions?.subjectAltName;
    const dns = san?.['dNSName'];
    return Array.isArray(dns) ? [...dns].sort() : [];
  } catch {
    return [];
  }
}

/**
 * Đảm bảo chứng chỉ server tồn tại và đúng SAN (§7.3). Tạo mới khi chưa có;
 * tạo lại (giữ nguyên private key) khi hostname/FQDN/localhost thiếu trong
 * SAN; tái sử dụng khi đã đủ. Trả về đường dẫn cert/key + cờ regenerated.
 */
export async function ensureServerCertificate(
  cm: OPCUACertificateManager,
  opts: { serverId: string; applicationName: string; hostname?: string },
): Promise<ServerCertificateResult> {
  const paths = pkiPaths(cm.rootDir);
  await cm.initialize();
  const { hostname: h, ips } = currentHostnames(opts.hostname);
  const dns = requiredCertDns(opts.hostname);
  const applicationUri = serverApplicationUri(opts.serverId, h);
  const makeParams = {
    applicationUri,
    dns: [...new Set([...dns, ...ips])].sort(),
    ip: [...ips].sort(),
    outputFile: paths.certificateFile,
    subject: makeSubject(opts.applicationName, h),
    startDate: new Date(),
    validity: CERT_VALIDITY_DAYS,
  };
  let existingPem: string | undefined;
  try {
    existingPem = await fs.readFile(paths.certificateFile, 'utf8');
  } catch {
    existingPem = undefined;
  }
  if (existingPem === undefined) {
    await cm.createSelfSignedCertificate(makeParams);
    return {
      certificateFile: paths.certificateFile,
      privateKeyFile: paths.privateKeyFile,
      regenerated: true,
      reason: 'chưa có chứng chỉ — tự sinh mới (5 năm)',
    };
  }
  const missing = dns.filter((d) => !certSanDns(existingPem as string).includes(d));
  if (missing.length > 0) {
    // Giữ nguyên private key (chỉ xóa file cert) như
    // OPCUAServer.regenerateSelfSignedCertificate() của node-opcua.
    await fs.unlink(paths.certificateFile);
    await cm.createSelfSignedCertificate(makeParams);
    return {
      certificateFile: paths.certificateFile,
      privateKeyFile: paths.privateKeyFile,
      regenerated: true,
      reason: `hostname đổi — SAN thiếu: ${missing.join(', ')}`,
    };
  }
  return {
    certificateFile: paths.certificateFile,
    privateKeyFile: paths.privateKeyFile,
    regenerated: false,
  };
}

/** Một chứng chỉ trong danh sách Trust (M4 §7.3: thumbprint, subject, applicationUri, thời gian). */
export interface ListedCertificate {
  file: string;
  thumbprint: string;
  subject: string;
  applicationUri?: string;
  notAfter?: string;
  /** Thời điểm file xuất hiện (mtime) — lúc client kết nối lần đầu. */
  receivedAtMs: number;
}

function formatSubject(subject: Record<string, unknown>): string {
  // DirectoryName của node-opcua-crypto: { commonName, organization, ... }.
  const labels: Array<[string, string]> = [
    ['commonName', 'CN'],
    ['organization', 'O'],
    ['organizationalUnit', 'OU'],
    ['locality', 'L'],
    ['stateOrProvinceName', 'ST'],
    ['countryName', 'C'],
  ];
  const parts: string[] = [];
  for (const [key, label] of labels) {
    const v = subject[key];
    if (typeof v === 'string' && v.length > 0) parts.push(`${label}=${v}`);
  }
  return parts.length > 0 ? parts.join(', ') : '(không rõ subject)';
}

/** Đọc thông tin hiển thị của một file chứng chỉ (.pem/.der). Trả null khi đọc lỗi. */
export async function readListedCertificate(filePath: string, fileName: string): Promise<ListedCertificate | null> {
  try {
    const stat = await fs.stat(filePath);
    let der: Buffer;
    if (fileName.endsWith('.pem')) {
      der = convertPEMtoDER(await fs.readFile(filePath, 'utf8'));
    } else {
      der = await fs.readFile(filePath);
    }
    const info = exploreCertificate(der);
    const san = info.tbsCertificate.extensions?.subjectAltName;
    const uri = san?.['uniformResourceIdentifier'];
    const entry: ListedCertificate = {
      file: fileName,
      // makeSHA1Thumbprint trả Buffer 20 byte → hex hoa (40 ký tự).
      thumbprint: makeSHA1Thumbprint(der).toString('hex').toUpperCase(),
      subject: formatSubject(info.tbsCertificate.subject as unknown as Record<string, unknown>),
      notAfter: info.tbsCertificate.validity.notAfter.toISOString(),
      receivedAtMs: stat.mtimeMs,
    };
    if (Array.isArray(uri) && uri[0] !== undefined) entry.applicationUri = uri[0];
    return entry;
  } catch {
    return null;
  }
}

/** Liệt kê chứng chỉ ở thư mục trusted/certs hoặc rejected (M4 §7.3). */
export async function listCertificates(
  cm: OPCUACertificateManager,
  folder: 'trusted' | 'rejected',
): Promise<ListedCertificate[]> {
  const dir = folder === 'trusted' ? cm.trustedFolder : cm.rejectedFolder;
  let names: string[];
  try {
    names = await fs.readdir(dir);
  } catch {
    return [];
  }
  const out: ListedCertificate[] = [];
  for (const name of names.sort()) {
    if (!name.endsWith('.pem') && !name.endsWith('.der')) continue;
    const entry = await readListedCertificate(join(toPosixPath(dir), name), name);
    if (entry !== null) out.push(entry);
  }
  return out;
}

async function readDer(filePath: string, fileName: string): Promise<Buffer> {
  if (fileName.endsWith('.pem')) {
    return convertPEMtoDER(await fs.readFile(filePath, 'utf8'));
  }
  return fs.readFile(filePath);
}

/** Trust: chuyển chứng chỉ từ rejected/ sang trusted/certs/ (M4 §7.3). */
export async function trustCertificateFile(cm: OPCUACertificateManager, fileName: string): Promise<void> {
  const filePath = join(toPosixPath(cm.rejectedFolder), fileName);
  const der = await readDer(filePath, fileName);
  await cm.trustCertificate(der);
  // File đặt tay vào rejected/ (manager chưa index): manager ghi bản sao tên
  // chuẩn rồi chuyển bản sao — bản gốc còn lại thì xóa để khỏi trùng.
  await fs.unlink(filePath).catch(() => undefined);
  await cm.reloadCertificates();
}

/** Reject: chuyển chứng chỉ từ trusted/certs/ sang rejected/ (M4 §7.3). */
export async function rejectCertificateFile(cm: OPCUACertificateManager, fileName: string): Promise<void> {
  const filePath = join(toPosixPath(cm.trustedFolder), fileName);
  const der = await readDer(filePath, fileName);
  await cm.rejectCertificate(der);
  await fs.unlink(filePath).catch(() => undefined);
  await cm.reloadCertificates();
}

/** Delete: xóa hẳn file chứng chỉ khỏi trusted/certs hoặc rejected (M4 §7.3). */
export async function deleteCertificateFile(
  cm: OPCUACertificateManager,
  folder: 'trusted' | 'rejected',
  fileName: string,
): Promise<void> {
  const dir = folder === 'trusted' ? cm.trustedFolder : cm.rejectedFolder;
  await fs.unlink(join(toPosixPath(dir), fileName));
  await cm.reloadCertificates();
}
