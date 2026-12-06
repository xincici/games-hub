// 只含色板，不依赖 draw，供 draw.js / sticker.js 共用，避免循环 require。
const theme = require('./theme');
const LIGHT = {
  ink: '#3F3548', muted: '#7C6D86', card: '#FFFDF7', cream: '#FFF6DF',
  border: '#4E4259', shadow: '#D8C5B2', tape: 'rgba(255,255,255,0.62)',
  sky: '#DFF4FF', pink: '#FFE2EC', lemon: '#FFF1B6', mint: '#DDF7E8', lilac: '#EDE3FF',
  green: '#43B58B', coral: '#FF7E6B', gold: '#F5B94D', white: '#FFFFFF',
};
const DARK = {
  ink: '#FFF7EA', muted: '#C8BADB', card: '#332D47', cream: '#29243A',
  border: '#8C7DA6', shadow: '#171324', tape: 'rgba(255,255,255,0.10)',
  sky: '#30475A', pink: '#594251', lemon: '#5B5336', mint: '#2F5043', lilac: '#453D5D',
  green: '#72E0B0', coral: '#FF9B8C', gold: '#FFD36B', white: '#FFFFFF',
};
function colors() { return theme.dark ? DARK : LIGHT; }
module.exports = { LIGHT, DARK, colors };
