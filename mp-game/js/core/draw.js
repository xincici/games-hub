// Canvas 2D 绘制小工具：圆角卡片、居中文本、按钮、颜色混合、文字换行。
const { ctx } = require('./canvas');
const textsize = require('./textsize');
const stickerPalette = require('./sticker-palette');
const theme = require('./theme');

function roundRect(c, x, y, w, h, r) {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2));
  c.beginPath();
  c.moveTo(x + radius, y);
  c.arcTo(x + w, y, x + w, y + h, radius);
  c.arcTo(x + w, y + h, x, y + h, radius);
  c.arcTo(x, y + h, x, y, radius);
  c.arcTo(x, y, x + w, y, radius);
  c.closePath();
}

function fillRoundRect(c, x, y, w, h, r, fill) {
  const T = theme.tokens;
  const C = stickerPalette.colors();
  // 全局按钮贴纸化：只命中「主色 / 橙色 / 浅色确认键」这类 30~40px 高的按钮，
  // 不碰进度条、格子、开关轨道等小元素。局部按钮不用逐个改。
  const candy = fill === T.primary || fill === T.god || fill === T.enter;
  const buttonish = (h >= 22 && h <= 44 && w >= 22 && r >= 5
    && (candy || fill === T.card))
    || (h > 44 && h <= 80 && w >= 40 && r >= 6 && candy);
  if (buttonish) {
    roundRect(c, x + 1, y + 3, w, h, r);
    c.fillStyle = C.shadow;
    c.fill();
  }
  roundRect(c, x, y, w, h, r);
  c.fillStyle = fill;
  c.fill();
  if (buttonish) {
    strokeRoundRect(c, x + 1, y + 1, w - 2, h - 2, r, C.border, 2);
    // 主色 / 橙色操作按钮再补一道白色高光，和井字棋 / 关灯的糖果按钮一致。
    // 不碰柠檬色 / 白色底：二者常用于数值贴纸和标题胶囊，重复高光会脏。
    if (fill === T.primary || fill === T.god) {
      c.save();
      c.globalAlpha = 0.42;
      const hh = Math.max(3, Math.min(7, h * 0.16));
      roundRect(c, x + 8, y + 4, Math.max(0, w - 16), hh, hh / 2);
      c.fillStyle = C.white;
      c.fill();
      c.restore();
    }
  }
}

function strokeRoundRect(c, x, y, w, h, r, stroke, width) {
  roundRect(c, x, y, w, h, r);
  c.strokeStyle = stroke;
  c.lineWidth = width || 1;
  c.stroke();
}

// fixed = true 时跳过「全局文字大小」的缩放：首页标题 / 统计这类版式固定的文字用它，
// 免得调大字号把标题栏和右侧统计挤在一起。
function font(size, weight, family, fixed) {
  const px = fixed ? Math.max(1, size || 0) : textsize.scale(size);
  return `${weight || 'normal'} ${px}px ${family || '"PingFang SC","Hiragino Sans GB","Microsoft YaHei","Noto Sans SC",sans-serif'}`;
}

function text(c, value, x, y, opts) {
  const o = opts || {};
  c.save();
  c.font = font(o.size || 14, o.weight || 'normal', o.family, o.fixed);
  c.fillStyle = o.color || '#2c3e50';
  c.textAlign = o.align || 'left';
  c.textBaseline = o.baseline || 'middle';
  c.fillText(String(value), x, y);
  c.restore();
}

// 生命（爱心）：统一用数独那套样式 —— 实心 / 空心 emoji、17px、间距 20、整组按中心对齐。
// 颜色交给 emoji 自己，不要再画矢量心（各游戏各一套只会越走越歪）。
// opts: { size, step, pop: { index, at, now, ms } } —— pop 是「刚失去的那颗放大淡出」。
const EMOJI_FONT = '"Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';

function hearts(c, cx, y, alive, max, opts) {
  const o = opts || {};
  const n = Math.max(1, Math.floor(max || 1));
  const size = o.size == null ? 17 : o.size;
  const step = o.step == null ? 20 : o.step;
  const on = Math.max(0, Math.min(n, Math.floor(alive || 0)));
  const start = cx - ((n - 1) * step) / 2;
  const pop = o.pop || null;
  for (let i = 0; i < n; i++) {
    const x = start + i * step;
    text(c, i < on ? '❤️' : '🤍', x, y, { size, align: 'center', family: EMOJI_FONT });
    if (i < on || !pop || i !== pop.index || !(pop.at >= 0)) continue;
    const age = (pop.now == null ? Date.now() : pop.now) - pop.at;
    if (!(age >= 0 && age < pop.ms)) continue;
    const p = age / pop.ms;
    const scale = p < 0.4 ? 1 + 0.55 * (p / 0.4) : 1.55 + 0.55 * ((p - 0.4) / 0.6);
    c.save();
    c.globalAlpha = p < 0.4 ? 1 : Math.max(0, 1 - (p - 0.4) / 0.6);
    c.translate(x, y);
    c.scale(scale, scale);
    text(c, '❤️', 0, 0, { size, align: 'center', family: EMOJI_FONT });
    c.restore();
  }
}

// 游戏区下方的一句玩法提示：10px、弱色、水平居中 —— 2048 / Threes / 消除大师 / 贪吃蛇 / Emoji 下坠共用。
function hintLine(c, value, y, color) {
  if (!value) return;
  text(c, value, require('./canvas').W / 2, y, { size: 10, color: color || '#5f6b7a', align: 'center' });
}

function measure(c, value, size, weight, family, fixed) {
  c.save();
  c.font = font(size, weight, family, fixed);
  const w = c.measureText(String(value)).width;
  c.restore();
  return w;
}

// 统计卡底部的进度条：必须裁到卡片圆角里，否则两端会戳出圆角。
function progressBar(c, x, y, w, h, progress, track, fill, radius) {
  c.save();
  roundRect(c, x, y, w, h, radius == null ? 14 : radius);
  c.clip();
  c.fillStyle = track;
  c.fillRect(x, y + h - 3, w, 3);
  c.fillStyle = fill;
  c.fillRect(x, y + h - 3, w * Math.max(0, Math.min(1, progress)), 3);
  c.restore();
}

function card(c, x, y, w, h, tokens, radius) {
  const C = stickerPalette.colors();
  const r = radius || 14;
  fillRoundRect(c, x + 1, y + 3, w, h, r, C.shadow);
  fillRoundRect(c, x, y, w, h, r, C.card);
  strokeRoundRect(c, x + 1, y + 1, w - 2, h - 2, r, C.border, 2);
}

// 分数区专用的贴纸卡：和井字棋一样，左上角有一小段手账胶带。
function scoreCard(c, x, y, w, h, tokens, radius) {
  card(c, x, y, w, h, tokens, radius);
  const C = stickerPalette.colors();
  c.save();
  c.translate(x + 30, y + 2);
  c.rotate(-0.12);
  fillRoundRect(c, -22, -5, 44, 10, 3, C.tape);
  c.restore();
  // 右上角一颗小星星，和井字棋分数区同一处装饰。
  const sx = x + w - 20;
  const sy = y + 15;
  const ss = 4;
  c.save();
  c.strokeStyle = C.gold;
  c.lineWidth = 1.2;
  c.lineCap = 'round';
  c.beginPath();
  c.moveTo(sx - ss, sy); c.lineTo(sx + ss, sy);
  c.moveTo(sx, sy - ss); c.lineTo(sx, sy + ss);
  c.stroke();
  c.restore();
}

// 分数区糖果贴纸：一张奶油卡 + 等宽马卡龙色数值贴纸（和井字棋 / 关灯同款）。
// 只画底色，不画文字；各游戏原来的 label / value / 爱心 / 计时器继续按原坐标画在上面。
function scoreChips(c, x, y, w, h, tokens, count) {
  scoreCard(c, x, y, w, h, tokens);
  const C = stickerPalette.colors();
  const n = Math.max(1, Math.floor(count) || 1);
  // 和井字棋 / 关灯完全同款：左右各留 8px、内部小卡之间 8px、上下各留 10px。
  const pad = 8;
  const gap = 8;
  const cw = (w - pad * 2 - gap * (n - 1)) / n;
  const chipY = y + 10;
  const chipH = Math.max(18, h - 20);
  const fills = [C.lemon, C.sky, C.pink, C.mint];
  for (let i = 0; i < n; i += 1) {
    const cx = x + pad + i * (cw + gap);
    roundRect(c, cx + 1, chipY + 3, cw, chipH, 12);
    c.fillStyle = C.shadow;
    c.fill();
    roundRect(c, cx, chipY, cw, chipH, 12);
    c.fillStyle = fills[i % fills.length];
    c.fill();
    strokeRoundRect(c, cx + 1, chipY + 1, cw - 2, chipH - 2, 12, C.border, 1.8);
    c.save();
    c.globalAlpha = 0.55;
    roundRect(c, cx + 7, chipY + 5, Math.max(0, cw - 14), 5, 3);
    c.fillStyle = C.white;
    c.fill();
    c.restore();
  }
}

function circle(c, x, y, r, fill) {
  c.beginPath();
  c.arc(x, y, r, 0, Math.PI * 2);
  c.fillStyle = fill;
  c.fill();
}

function divider(c, x, cy, h, color, width) {
  line(c, x, cy - h / 2, x, cy + h / 2, color, width == null ? 1 : width);
}

function line(c, x1, y1, x2, y2, color, width) {
  c.beginPath();
  c.moveTo(x1, y1);
  c.lineTo(x2, y2);
  c.strokeStyle = color;
  c.lineWidth = width || 1;
  c.stroke();
}

function rgba(arr) {
  return `rgba(${Math.round(arr[0])},${Math.round(arr[1])},${Math.round(arr[2])},${arr[3]})`;
}

function mix(a, b, t) {
  return [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t,
    a[3] + (b[3] - a[3]) * t,
  ];
}

function hit(rect, x, y) {
  return x >= rect.x && y >= rect.y && x <= rect.x + rect.w && y <= rect.y + rect.h;
}

function wrapText(c, value, maxWidth, size, weight) {
  c.save();
  c.font = font(size, weight);
  const paragraphs = String(value).split('\n');
  const lines = [];
  paragraphs.forEach((para) => {
    if (!para) { lines.push(''); return; }
    let line = '';
    for (let i = 0; i < para.length; i++) {
      const next = line + para[i];
      if (c.measureText(next).width > maxWidth && line) {
        lines.push(line);
        line = para[i];
      } else {
        line = next;
      }
    }
    if (line) lines.push(line);
  });
  c.restore();
  return lines;
}

// 结算数字滚动：从 0 滚到最终值（at = 结算出现时刻，dur 毫秒）
// 各游戏结算遮罩用 resultVisible() 的 _resultGateAt 当起点即可，一行接入。
function countUp(value, at, dur) {
  const v = Number(value) || 0;
  if (!at || !(dur > 0)) return v;
  const t = Math.min(1, Math.max(0, (Date.now() - at) / dur));
  const e = 1 - Math.pow(1 - t, 2.2);
  return Math.round(v * e);
}

module.exports = {
  countUp,
  hearts,
  hintLine,
  divider,
  progressBar,
  ctx,
  roundRect,
  fillRoundRect,
  strokeRoundRect,
  font,
  text,
  measure,
  card,
  scoreCard,
  scoreChips,
  circle,
  line,
  rgba,
  mix,
  hit,
  wrapText,
};
