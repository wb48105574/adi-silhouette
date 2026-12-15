const fs = require('fs');
const path = require('path');
const { app } = require('electron');

function presetsPath() {
  return path.join(app.getPath('userData'), 'presets.json');
}

function loadPresets() {
  try {
    const raw = fs.readFileSync(presetsPath(), 'utf8');
    const parsed = JSON.parse(raw);
    return {
      userPresets: Array.isArray(parsed.userPresets) ? parsed.userPresets : [],
      lastState: parsed.lastState && typeof parsed.lastState === 'object' ? parsed.lastState : null
    };
  } catch (error) {
    return { userPresets: [], lastState: null };
  }
}

function savePresets(data) {
  const target = presetsPath();
  fs.mkdirSync(path.dirname(target), { recursive: true });
  const temporary = `${target}.tmp`;
  fs.writeFileSync(temporary, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(temporary, target);
  return true;
}

module.exports = {
  loadPresets,
  savePresets
};
