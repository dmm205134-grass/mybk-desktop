const fs = require('fs');
const path = require('path');

/**
 * OS-level encrypted credential vault using Electron's safeStorage
 * (Windows DPAPI on Windows 10/11, Keychain on macOS, Secret Service on Linux).
 * Plaintext passwords are never written to disk.
 */
function createCredentialVault(baseDir, safeStorageImpl) {
  const filePath = path.join(baseDir, 'credentials.enc');

  function isEncryptionAvailable() {
    try {
      return Boolean(safeStorageImpl && safeStorageImpl.isEncryptionAvailable());
    } catch {
      return false;
    }
  }

  function saveCredentials(username, password) {
    const cleanUser = String(username || '').trim();
    const cleanPass = String(password || '');
    if (!cleanUser || !cleanPass) {
      throw new Error('Vui lòng nhập đầy đủ tên đăng nhập BKNetID và mật khẩu.');
    }
    if (!isEncryptionAvailable()) {
      throw new Error('Hệ thống không hỗ trợ mã hóa bảo mật (safeStorage) để lưu mật khẩu an toàn.');
    }

    const payload = JSON.stringify({
      username: cleanUser,
      password: cleanPass,
      updatedAt: new Date().toISOString(),
    });

    const encrypted = safeStorageImpl.encryptString(payload);
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, encrypted.toString('base64'), { encoding: 'utf8', mode: 0o600 });

    return {
      saved: true,
      username: cleanUser,
    };
  }

  function loadCredentials() {
    try {
      if (!fs.existsSync(filePath) || !isEncryptionAvailable()) {
        return null;
      }
      const raw = fs.readFileSync(filePath, 'utf8').trim();
      if (!raw) return null;
      const decrypted = safeStorageImpl.decryptString(Buffer.from(raw, 'base64'));
      const parsed = JSON.parse(decrypted);
      if (!parsed || typeof parsed.username !== 'string' || typeof parsed.password !== 'string') {
        return null;
      }
      return {
        username: parsed.username,
        password: parsed.password,
        updatedAt: parsed.updatedAt || null,
      };
    } catch {
      return null;
    }
  }

  function getStatus() {
    const creds = loadCredentials();
    return {
      encryptionAvailable: isEncryptionAvailable(),
      hasCredentials: Boolean(creds),
      username: creds ? creds.username : '',
      updatedAt: creds ? creds.updatedAt : null,
    };
  }

  function clearCredentials() {
    try {
      if (fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
      }
      return true;
    } catch {
      return false;
    }
  }

  return {
    filePath,
    isEncryptionAvailable,
    saveCredentials,
    loadCredentials,
    getStatus,
    clearCredentials,
  };
}

module.exports = {
  createCredentialVault,
};
