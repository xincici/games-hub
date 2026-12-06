// 贴纸风共享色板与小工具：奶油卡、粗描边、糖果色、胶带、星星。
// 井字棋 / 关灯 / 首页目前各有一份同源色板；成就页和每日挑战页用这份，避免再复制。
const theme = require('./theme');
const D = require('./draw');

const palette = require('./sticker-palette');
const { LIGHT, DARK } = palette;

function colors() { return palette.colors(); }

function card(c, x, y, w, h, r, fill, C, opts) {
  const o = opts || {};
  const off = o.shadow == null ? 4 : o.shadow;
  if (off > 0) D.fillRoundRect(c, x + 1, y + off, w, h, r, C.shadow);
  D.fillRoundRect(c, x, y, w, h, r, fill);
  D.strokeRoundRect(c, x + 1, y + 1, w - 2, h - 2, r, C.border, o.border || 2.2);
}

function tape(c, x, y, w, h, C, angle) {
  c.save();
  c.translate(x, y);
  c.rotate(angle == null ? -0.12 : angle);
  D.fillRoundRect(c, -w / 2, -h / 2, w, h, 3, C.tape);
  c.restore();
}

function sparkle(c, x, y, s, color) {
  c.save();
  c.strokeStyle = color;
  c.lineWidth = Math.max(1.2, s * 0.24);
  c.lineCap = 'round';
  c.beginPath();
  c.moveTo(x - s, y); c.lineTo(x + s, y);
  c.moveTo(x, y - s); c.lineTo(x, y + s);
  c.stroke();
  c.restore();
}

module.exports = { LIGHT, DARK, colors, card, tape, sparkle };
