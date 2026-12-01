// Test PKI OPC UA — @vcs/comms (M4 §7.3, §13.1: bảo mật ≥ 10).
// Chứng chỉ thật được sinh bằng node-opcua rồi đọc lại bằng exploreCertificate:
// SAN phải chứa hostname + localhost, applicationUri đúng dạng,
// hiệu lực 5 năm (1825 ngày).
import { promises as fs } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { getHostname } from 'node-opcua';
import { convertPEMtoDER, exploreCertificate } from 'node-opcua-crypto';
import {
  CERT_VALIDITY_DAYS,
  certSanDns,
  createCertificateManager,
  deleteCertificateFile,
  ensureServerCertificate,
  listCertificates,
  pkiPaths,
  rejectCertificateFile,
  requiredCertDns,
  trustCertificateFile,
  type OPCUACertificateManager,
} from './pki.js';

const managers: OPCUACertificateManager[] = [];

async function freshPki(): Promise<string> {
  const dir = await fs.mkdtemp(join(tmpdir(), 'vcs-pki-'));
  return dir;
}

function manager(pkiRoot: string): OPCUACertificateManager {
  const cm = createCertificateManager(pkiRoot, { autoTrustClients: false, disableFileWatchers: true });
  managers.push(cm);
  return cm;
}

afterEach(async () => {
  while (managers.length > 0) {
    const cm = managers.pop() as OPCUACertificateManager;
    await cm.dispose().catch(() => undefined);
  }
});

describe('pkiPaths', () => {
  it('đường dẫn posix, đúng layout own/trusted/rejected', () => {
    const p = pkiPaths('/proj/.vcs/pki/opcua-plc1');
    expect(p.root).toBe('/proj/.vcs/pki/opcua-plc1');
    expect(p.certificateFile).toBe('/proj/.vcs/pki/opcua-plc1/own/certs/certificate.pem');
    expect(p.privateKeyFile).toBe('/proj/.vcs/pki/opcua-plc1/own/private/private_key.pem');
    expect(p.trustedFolder).toBe('/proj/.vcs/pki/opcua-plc1/trusted/certs');
    expect(p.rejectedFolder).toBe('/proj/.vcs/pki/opcua-plc1/rejected');
  });
});

describe('ensureServerCertificate', () => {
  it('tạo mới chứng chỉ + khóa, regenerated=true', async () => {
    const root = await freshPki();
    const cm = manager(root);
    const r = await ensureServerCertificate(cm, { serverId: 'opcua-plc1', applicationName: 'VCS PLC1' });
    expect(r.regenerated).toBe(true);
    expect(r.reason).toContain('tự sinh mới');
    expect(r.certificateFile).toBe(join(root, 'own/certs/certificate.pem').replace(/\\/g, '/'));
    await expect(fs.stat(r.certificateFile)).resolves.toBeDefined();
    await expect(fs.stat(r.privateKeyFile)).resolves.toBeDefined();
  });

  it('SAN chứa hostname + localhost; applicationUri đúng dạng; hiệu lực 5 năm', async () => {
    const root = await freshPki();
    const cm = manager(root);
    const r = await ensureServerCertificate(cm, { serverId: 'opcua-plc1', applicationName: 'VCS PLC1' });
    const pem = await fs.readFile(r.certificateFile, 'utf8');
    const info = exploreCertificate(convertPEMtoDER(pem));
    const dns = info.tbsCertificate.extensions?.subjectAltName?.['dNSName'] ?? [];
    expect(dns).toContain(getHostname());
    expect(dns).toContain('localhost');
    const uri = info.tbsCertificate.extensions?.subjectAltName?.['uniformResourceIdentifier'] ?? [];
    expect(uri).toContain(`urn:${getHostname()}:vcs:opcua-plc1`);
    const days = (info.tbsCertificate.validity.notAfter.getTime() - info.tbsCertificate.validity.notBefore.getTime()) / 86400000;
    expect(days).toBeGreaterThanOrEqual(CERT_VALIDITY_DAYS - 1);
    expect(days).toBeLessThanOrEqual(CERT_VALIDITY_DAYS + 1);
  });

  it('lần 2 tái sử dụng, regenerated=false', async () => {
    const root = await freshPki();
    const cm = manager(root);
    await ensureServerCertificate(cm, { serverId: 'opcua-plc1', applicationName: 'VCS PLC1' });
    const r2 = await ensureServerCertificate(cm, { serverId: 'opcua-plc1', applicationName: 'VCS PLC1' });
    expect(r2.regenerated).toBe(false);
    expect(r2.reason).toBeUndefined();
  });

  it('hostname đổi → tạo lại, SAN mới chứa hostname mới', async () => {
    const root = await freshPki();
    const cm = manager(root);
    await ensureServerCertificate(cm, { serverId: 'opcua-plc1', applicationName: 'VCS PLC1' });
    const r2 = await ensureServerCertificate(cm, {
      serverId: 'opcua-plc1',
      applicationName: 'VCS PLC1',
      hostname: 'plc-host-moi',
    });
    expect(r2.regenerated).toBe(true);
    expect(r2.reason).toContain('SAN thiếu');
    const pem = await fs.readFile(r2.certificateFile, 'utf8');
    expect(certSanDns(pem)).toContain('plc-host-moi');
    expect(certSanDns(pem)).toContain('localhost');
  });
});

describe('requiredCertDns / certSanDns', () => {
  it('requiredCertDns chứa hostname + localhost', () => {
    const dns = requiredCertDns();
    expect(dns).toContain(getHostname());
    expect(dns).toContain('localhost');
  });

  it('certSanDns trả [] cho PEM hỏng', () => {
    expect(certSanDns('không phải pem')).toEqual([]);
  });
});

describe('Trust / Reject / Delete (§7.3)', () => {
  it('liệt kê rỗng lúc đầu; trust → trusted; reject → rejected; delete → mất', async () => {
    const root = await freshPki();
    const cm = manager(root);
    const r = await ensureServerCertificate(cm, { serverId: 'opcua-plc1', applicationName: 'VCS PLC1' });
    expect(await listCertificates(cm, 'trusted')).toEqual([]);
    expect(await listCertificates(cm, 'rejected')).toEqual([]);

    // Giả lập client lạ: manager đặt chứng chỉ vào rejected/ (đúng flow server
    // làm khi client chưa tin cậy kết nối tới).
    const pem = await fs.readFile(r.certificateFile, 'utf8');
    await cm.rejectCertificate(convertPEMtoDER(pem));
    const rejected = await listCertificates(cm, 'rejected');
    expect(rejected).toHaveLength(1);
    const fileName = rejected[0]?.file as string;
    expect(rejected[0]?.thumbprint).toMatch(/^[0-9A-F]{40}$/);
    expect(rejected[0]?.subject).toContain('VCS PLC1');
    expect(rejected[0]?.applicationUri).toBe(`urn:${getHostname()}:vcs:opcua-plc1`);
    expect(rejected[0]?.receivedAtMs).toBeGreaterThan(0);

    await trustCertificateFile(cm, fileName);
    expect(await listCertificates(cm, 'rejected')).toEqual([]);
    expect(await listCertificates(cm, 'trusted')).toHaveLength(1);

    await rejectCertificateFile(cm, fileName);
    expect(await listCertificates(cm, 'trusted')).toEqual([]);
    expect(await listCertificates(cm, 'rejected')).toHaveLength(1);

    await deleteCertificateFile(cm, 'rejected', fileName);
    expect(await listCertificates(cm, 'rejected')).toEqual([]);
  });
});
