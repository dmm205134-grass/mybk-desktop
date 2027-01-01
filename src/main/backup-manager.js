const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const BACKUP_FORMAT = 'mybk-backup';
const BACKUP_SCHEMA_VERSION = 1;

// Whitelisted userData JSON files (DPAPI secret vaults are intentionally excluded)
const ALLOWED_BACKUP_FILES = Object.freeze([
  'settings.json',
  'academic-db.json',
  'exams-db.json',
  'exams.json',
  'notes-db.json',
  'notes.json',
  'copilot-history.json',
  'course-materials.json',
  'flashcards-db.json',
  'flashcards.json',
  'pomodoro-stats.json',
]);

const SCRYPT_PARAMS = Object.freeze({ N: 16384, r: 8, p: 1, keyLen: 32 });

function sha256Hex(str) {
  return crypto.createHash('sha256').update(str, 'utf8').digest('hex');
}

function collectUserDataFiles(userDataDir) {
  const files = {};
  for (const name of ALLOWED_BACKUP_FILES) {
    const full = path.join(userDataDir, name);
    if (!fs.existsSync(full)) continue;
    try {
      const raw = fs.readFileSync(full, 'utf8');
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        files[name] = parsed;
      }
    } catch {
      // Skip corrupt/unreadable file rather than aborting backup
    }
  }
  return files;
}

function createBackupArchive(userDataDir, { password = '', appVersion = '6.0.0' } = {}) {
  const files = collectUserDataFiles(userDataDir);
  const fileNames = Object.keys(files);
  const payloadObj = { files };
  const payloadJson = JSON.stringify(payloadObj);
  const checksum = sha256Hex(payloadJson);
  const pass = String(password || '');

  const envelope = {
    format: BACKUP_FORMAT,
    schemaVersion: BACKUP_SCHEMA_VERSION,
    appVersion: String(appVersion || '6.0.0'),
    createdAt: new Date().toISOString(),
    encrypted: pass.length > 0,
    fileCount: fileNames.length,
    checksum,
  };

  if (pass.length > 0) {
    const salt = crypto.randomBytes(16);
    const iv = crypto.randomBytes(12);
    const key = crypto.scryptSync(pass, salt, SCRYPT_PARAMS.keyLen, {
      N: SCRYPT_PARAMS.N,
      r: SCRYPT_PARAMS.r,
      p: SCRYPT_PARAMS.p,
    });
    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
    const encryptedBuf = Buffer.concat([cipher.update(payloadJson, 'utf8'), cipher.final()]);
    const authTag = cipher.getAuthTag();

    envelope.kdf = {
      algorithm: 'scrypt',
      salt: salt.toString('base64'),
      N: SCRYPT_PARAMS.N,
      r: SCRYPT_PARAMS.r,
      p: SCRYPT_PARAMS.p,
      keyLen: SCRYPT_PARAMS.keyLen,
    };
    envelope.cipher = {
      algorithm: 'aes-256-gcm',
      iv: iv.toString('base64'),
      authTag: authTag.toString('base64'),
    };
    envelope.payload = encryptedBuf.toString('base64');
  } else {
    envelope.payload = payloadObj;
  }

  return {
    envelope,
    fileNames,
  };
}

function inspectBackupEnvelope(rawText) {
  let env;
  try {
    env = typeof rawText === 'string' ? JSON.parse(rawText) : rawText;
  } catch {
    throw new Error('File backup không phải định dạng JSON hợp lệ.');
  }
  if (!env || typeof env !== 'object' || env.format !== BACKUP_FORMAT) {
    throw new Error('File này không phải bản sao lưu của MyBK Desktop.');
  }
  if (typeof env.schemaVersion !== 'number' || env.schemaVersion > BACKUP_SCHEMA_VERSION || env.schemaVersion < 1) {
    throw new Error(`Phiên bản schema backup không được hỗ trợ (${env.schemaVersion}).`);
  }
  if (typeof env.checksum !== 'string' || !/^[a-f0-9]{64}$/i.test(env.checksum)) {
    throw new Error('File backup thiếu hoặc sai định dạng checksum.');
  }
  let fileCount = null;
  if (typeof env.fileCount === 'number' && Number.isFinite(env.fileCount) && env.fileCount >= 0) {
    fileCount = Math.floor(env.fileCount);
  } else if (!env.encrypted && env.payload && env.payload.files && typeof env.payload.files === 'object') {
    fileCount = Object.keys(env.payload.files).length;
  }
  return {
    format: env.format,
    schemaVersion: env.schemaVersion,
    appVersion: String(env.appVersion || ''),
    createdAt: String(env.createdAt || ''),
    encrypted: Boolean(env.encrypted),
    fileCount,
  };
}

function parseAndVerifyBackup(rawText, { password = '' } = {}) {
  inspectBackupEnvelope(rawText);
  const env = typeof rawText === 'string' ? JSON.parse(rawText) : rawText;

  let payloadJson;
  if (env.encrypted) {
    const pass = String(password || '');
    if (!pass) {
      throw new Error('File backup được mã hóa. Vui lòng nhập mật khẩu giải mã.');
    }
    if (!env.kdf || env.kdf.algorithm !== 'scrypt' || !env.cipher || env.cipher.algorithm !== 'aes-256-gcm') {
      throw new Error('Thuật toán mã hóa trong file backup không hợp lệ.');
    }
    try {
      const salt = Buffer.from(env.kdf.salt, 'base64');
      const iv = Buffer.from(env.cipher.iv, 'base64');
      const authTag = Buffer.from(env.cipher.authTag, 'base64');
      const key = crypto.scryptSync(pass, salt, Number(env.kdf.keyLen) || 32, {
        N: Number(env.kdf.N) || SCRYPT_PARAMS.N,
        r: Number(env.kdf.r) || SCRYPT_PARAMS.r,
        p: Number(env.kdf.p) || SCRYPT_PARAMS.p,
      });
      const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
      decipher.setAuthTag(authTag);
      const decryptedBuf = Buffer.concat([
        decipher.update(Buffer.from(env.payload, 'base64')),
        decipher.final(),
      ]);
      payloadJson = decryptedBuf.toString('utf8');
    } catch {
      throw new Error('Mật khẩu không đúng hoặc file backup đã bị chỉnh sửa.');
    }
  } else {
    payloadJson = JSON.stringify(env.payload);
  }

  const actualChecksum = sha256Hex(payloadJson);
  if (actualChecksum !== env.checksum.toLowerCase()) {
    throw new Error('Kiểm tra tính toàn vẹn (checksum) thất bại. File backup có thể bị hỏng.');
  }

  let payloadObj;
  try {
    payloadObj = JSON.parse(payloadJson);
  } catch {
    throw new Error('Nội dung backup giải mã không phải JSON hợp lệ.');
  }

  if (!payloadObj || typeof payloadObj !== 'object' || !payloadObj.files || typeof payloadObj.files !== 'object') {
    throw new Error('Cấu trúc dữ liệu bên trong file backup không hợp lệ.');
  }

  const safeFiles = {};
  for (const [name, content] of Object.entries(payloadObj.files)) {
    if (!ALLOWED_BACKUP_FILES.includes(name)) continue;
    if (!content || typeof content !== 'object') continue;
    safeFiles[name] = content;
  }

  return {
    meta: {
      schemaVersion: env.schemaVersion,
      appVersion: env.appVersion,
      createdAt: env.createdAt,
      encrypted: Boolean(env.encrypted),
    },
    files: safeFiles,
  };
}

function restoreBackupToDir(userDataDir, rawText, { password = '' } = {}) {
  const { meta, files } = parseAndVerifyBackup(rawText, { password });
  const fileNames = Object.keys(files);
  if (fileNames.length === 0) {
    throw new Error('File backup không chứa dữ liệu hợp lệ nào để khôi phục.');
  }

  fs.mkdirSync(userDataDir, { recursive: true });
  const restoredFiles = [];
  const backedUpFiles = [];
  const stamp = `${process.pid}-${Date.now()}`;
  const staged = [];
  const applied = [];

  try {
    // Phase 1: stage all new files to temp paths before touching live files
    for (const name of fileNames) {
      const targetPath = path.join(userDataDir, name);
      const tmpPath = `${targetPath}.tmp-${stamp}`;
      fs.writeFileSync(tmpPath, JSON.stringify(files[name], null, 2), 'utf8');
      staged.push({ name, targetPath, tmpPath, bakPath: `${targetPath}.bak`, existed: fs.existsSync(targetPath) });
    }

    // Phase 2: create .bak copies for existing files and atomically swap in staged files
    for (const item of staged) {
      if (item.existed) {
        fs.copyFileSync(item.targetPath, item.bakPath);
        backedUpFiles.push(`${item.name}.bak`);
      }
      fs.renameSync(item.tmpPath, item.targetPath);
      applied.push(item);
      restoredFiles.push(item.name);
    }
  } catch (err) {
    // Clean up remaining temp files
    for (const item of staged) {
      try {
        if (fs.existsSync(item.tmpPath)) fs.unlinkSync(item.tmpPath);
      } catch {
        // ignore cleanup error
      }
    }
    // Roll back already-swapped files from .bak (or delete newly created files)
    for (const item of applied.reverse()) {
      try {
        if (item.existed && fs.existsSync(item.bakPath)) {
          fs.copyFileSync(item.bakPath, item.targetPath);
        } else if (!item.existed && fs.existsSync(item.targetPath)) {
          fs.unlinkSync(item.targetPath);
        }
      } catch {
        // ignore rollback error
      }
    }
    throw err;
  }

  return {
    meta,
    restoredFiles,
    backedUpFiles,
  };
}

module.exports = {
  BACKUP_FORMAT,
  BACKUP_SCHEMA_VERSION,
  ALLOWED_BACKUP_FILES,
  createBackupArchive,
  inspectBackupEnvelope,
  parseAndVerifyBackup,
  restoreBackupToDir,
};
