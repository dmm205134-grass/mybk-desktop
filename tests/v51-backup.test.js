const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const {
  createBackupArchive,
  inspectBackupEnvelope,
  restoreBackupToDir,
} = require('../src/main/backup-manager');

test('v5.1 P0.1: encrypted AES-256-GCM backup round-trip, .bak safety, and DPAPI secret exclusion', () => {
  const srcDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mybk-bak-src-'));
  const dstDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mybk-bak-dst-'));
  try {
    fs.writeFileSync(path.join(srcDir, 'settings.json'), JSON.stringify({ theme: 'light', zoomFactor: 1.1 }));
    fs.writeFileSync(path.join(srcDir, 'academic-db.json'), JSON.stringify({ profile: { studentId: '2412345' } }));
    fs.writeFileSync(path.join(srcDir, 'exams-db.json'), JSON.stringify({ exams: [{ id: 'e1' }] }));
    fs.writeFileSync(path.join(srcDir, 'notes-db.json'), JSON.stringify({ notes: { default: 'hello' } }));
    // Secret DPAPI file must never be exported
    fs.writeFileSync(path.join(srcDir, 'credentials.json'), JSON.stringify({ secret: 'top-secret' }));

    const { envelope, fileNames } = createBackupArchive(srcDir, {
      password: 'my-strong-passphrase',
      appVersion: '5.1.0',
    });
    assert.equal(envelope.encrypted, true);
    assert.equal(envelope.cipher.algorithm, 'aes-256-gcm');
    assert.deepEqual(fileNames.sort(), ['academic-db.json', 'exams-db.json', 'notes-db.json', 'settings.json']);

    const raw = JSON.stringify(envelope);
    const meta = inspectBackupEnvelope(raw);
    assert.equal(meta.encrypted, true);
    assert.equal(meta.schemaVersion, 1);

    // Wrong password must fail
    assert.throws(() => restoreBackupToDir(dstDir, raw, { password: 'wrong' }), /Mật khẩu không đúng/i);
    // Missing password must fail
    assert.throws(() => restoreBackupToDir(dstDir, raw, { password: '' }), /Vui lòng nhập mật khẩu/i);

    // Pre-existing file in dstDir should be backed up to .bak
    fs.writeFileSync(path.join(dstDir, 'settings.json'), JSON.stringify({ theme: 'dark' }));

    const res = restoreBackupToDir(dstDir, raw, { password: 'my-strong-passphrase' });
    assert.equal(res.restoredFiles.length, 4);
    assert.deepEqual(res.backedUpFiles, ['settings.json.bak']);
    assert.equal(JSON.parse(fs.readFileSync(path.join(dstDir, 'settings.json'), 'utf8')).theme, 'light');
    assert.equal(JSON.parse(fs.readFileSync(path.join(dstDir, 'settings.json.bak'), 'utf8')).theme, 'dark');
    assert.equal(fs.existsSync(path.join(dstDir, 'credentials.json')), false);
  } finally {
    fs.rmSync(srcDir, { recursive: true, force: true });
    fs.rmSync(dstDir, { recursive: true, force: true });
  }
});

test('v5.1 P0.1: unencrypted backup detects checksum tampering', () => {
  const srcDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mybk-bak-plain-'));
  const dstDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mybk-bak-plain-dst-'));
  try {
    fs.writeFileSync(path.join(srcDir, 'settings.json'), JSON.stringify({ theme: 'original' }));
    const { envelope } = createBackupArchive(srcDir, { password: '' });
    assert.equal(envelope.encrypted, false);

    // Tamper payload without updating checksum
    const tampered = JSON.parse(JSON.stringify(envelope));
    tampered.payload.files['settings.json'].theme = 'dark';
    assert.throws(
      () => restoreBackupToDir(dstDir, JSON.stringify(tampered)),
      /checksum/i
    );

    // Valid restore succeeds
    const res = restoreBackupToDir(dstDir, JSON.stringify(envelope));
    assert.deepEqual(res.restoredFiles, ['settings.json']);
  } finally {
    fs.rmSync(srcDir, { recursive: true, force: true });
    fs.rmSync(dstDir, { recursive: true, force: true });
  }
});
