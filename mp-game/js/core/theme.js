// 与 web App.vue 的 --lamp-* / --card-* / --god-bg 等 token 对齐。
// 颜色在 canvas 里要参与插值，所以灯色统一用 [r,g,b,a]；其余颜色保持字符串。
const { getRaw } = require('./storage');

const LIGHT = {
  bg: '#F7EFE2',
  card: '#FFFDF7',
  text: '#3F3548',
  muted: '#7C6D86',
  border: '#4E4259',
  primary: '#2E9D74',
  god: '#D96252',
  disabled: '#AFA5BC',
  win: '#2E9D74',
  lose: '#D96252',
  cellMask: '#E6DDD1',
  enter: '#FFF1B6',
  enterColor: '#3F3548',
  keyBg: '#FFF6DF',
  keyActive: '#FFE4C9',
  delBg: '#FFE2EC',
  delColor: '#B8433D',
  boardBg: '#C9A98C',
  boardDot: 'rgba(255,255,255,0.28)',
  tileBorder: '#4E4259',
  del: '#B8433D',
  overlay: 'rgba(255,253,247,0.92)',
  cardShadow: '#D8C5B2',
  lamp: {
    housingOff: [28, 35, 45, 1],
    housingHalf: [35, 32, 25, 1],
    housingOn: [58, 49, 25, 1],
    bulbOff: [57, 65, 79, 1],
    bulbHalf: [217, 148, 51, 1],
    bulbFull: [255, 246, 207, 1],
    glowHalf: [217, 148, 51, 0.34],
    glowFull: [255, 205, 90, 0.85],
    rimHalf: [255, 214, 102, 0.4],
    rimOn: [255, 214, 102, 0.95],
  },
};

const DARK = {
  bg: '#211D2E',
  card: '#332D47',
  text: '#FFF7EA',
  muted: '#C8BADB',
  border: '#8C7DA6',
  primary: '#2E9D74',
  god: '#D96252',
  disabled: '#6B607D',
  win: '#72E0B0',
  lose: '#FF9B8C',
  cellMask: '#3D364E',
  enter: '#5B5336',
  enterColor: '#FFF7EA',
  keyBg: '#332D47',
  keyActive: '#453D5D',
  delBg: '#594251',
  delColor: '#FF9B8C',
  boardBg: '#4A4058',
  boardDot: 'rgba(255,255,255,0.12)',
  tileBorder: '#8C7DA6',
  del: '#FF9B8C',
  overlay: 'rgba(41,36,58,0.92)',
  cardShadow: '#171324',
  lamp: {
    housingOff: [21, 27, 35, 1],
    housingHalf: [31, 29, 24, 1],
    housingOn: [51, 43, 22, 1],
    bulbOff: [51, 59, 71, 1],
    bulbHalf: [227, 166, 72, 1],
    bulbFull: [255, 249, 220, 1],
    glowHalf: [227, 166, 72, 0.38],
    glowFull: [255, 210, 96, 0.9],
    rimHalf: [255, 214, 102, 0.42],
    rimOn: [255, 214, 102, 0.98],
  },
};

function systemDark() {
  try {
    const info = wx.getSystemInfoSync();
    return info.theme === 'dark';
  } catch (e) {
    return false;
  }
}

const modeKey = '__games_hub__theme_mode';
let mode = getRaw(modeKey, 'system');
let dark = mode === 'dark' || (mode !== 'light' && systemDark());
let tokens = dark ? DARK : LIGHT;
const listeners = [];

function refresh() {
  const nextDark = mode === 'dark' || (mode !== 'light' && systemDark());
  if (nextDark === dark) return;
  dark = nextDark;
  tokens = dark ? DARK : LIGHT;
  listeners.forEach((fn) => fn(tokens));
}

function setMode(next) {
  mode = next === 'light' || next === 'dark' ? next : 'system';
  try { wx.setStorageSync(modeKey, next); } catch (e) { /* ignore */ }
  refresh();
}

function onChange(fn) {
  listeners.push(fn);
}

// 系统主题变化（基础库支持时）
if (wx.onThemeChange) {
  wx.onThemeChange(() => refresh());
}

module.exports = {
  get tokens() { return tokens; },
  get dark() { return dark; },
  get mode() { return mode; },
  setMode,
  onChange,
  refresh,
};
