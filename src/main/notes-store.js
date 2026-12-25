/**
 * Local persistent Study Notes store organized by subjectId (57 TKVM K2024 subjects + General).
 * Supports Markdown, KaTeX math formulas, and VS Code code blocks.
 */
const fs = require('fs');
const path = require('path');

function createNotesStore(baseDir) {
  const filePath = path.join(baseDir, 'notes-db.json');

  function loadAll() {
    try {
      if (!fs.existsSync(filePath)) return {};
      const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
    } catch {
      return {};
    }
  }

  function persist(map) {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, JSON.stringify(map, null, 2), 'utf8');
  }

  function getAll() {
    return loadAll();
  }

  function saveNote(subjectId, content) {
    const key = String(subjectId || 'GENERAL').trim() || 'GENERAL';
    const text = String(content || '');
    const map = loadAll();
    if (!text.trim()) {
      delete map[key];
    } else {
      map[key] = {
        subjectId: key,
        content: text,
        updatedAt: new Date().toISOString(),
      };
    }
    persist(map);
    return map;
  }

  function deleteNote(subjectId) {
    const key = String(subjectId || '').trim();
    const map = loadAll();
    delete map[key];
    persist(map);
    return map;
  }

  return {
    filePath,
    getAll,
    saveNote,
    deleteNote,
  };
}

module.exports = {
  createNotesStore,
};
