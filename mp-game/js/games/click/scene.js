const { W, H, SAFE_TOP, SAFE_BOTTOM } = require('../../core/canvas');
const share = require('../../core/share');
const HEADER = require('../../core/header');
const { Scene } = require('../../core/app');
const theme = require('../../core/theme');
const { t } = require('../../core/i18n');
const { getRaw, setRaw } = require('../../core/storage');
const { ClickLogic, GAMING, LOSE, WIN, NB } = require('./logic');
const D = require('../../core/draw');
const actionLabel = require('../../core/action-label');
const ParticleField = require('../../core/particles');
const icons = require('../../core/icons');
const fabKit = require('../../core/fab');
const i18nDict = require('./i18n');

// 注册本游戏文案，键前缀 click.*
const coreI18n = require('../../core/i18n');
const confetti = require('../../core/confetti');
const achv = require('../../core/achv');
if (!coreI18n.__clickRegistered) {
  coreI18n.register('click', i18nDict);
  coreI18n.__clickRegistered = true;
}

const MIN_DIFFICULTY = 3;
const MAX_DIFFICULTY = 10;
const DIFFICULTY_KEY = '__easy_click_game__difficulty';
const INIT_DIFFICULTY = 6;
// 上帝模式单步节奏：高亮 + 停顿。放慢到 320 / 420（每步 740ms）；
// 原来 220 / 300 太快，看不清这一步改了哪几个灯。
const VIRTUAL_CLICK_EFFECT_DURATION = 320;
const VIRTUAL_CLICK_WAIT_DURATION = 420;
const REVEAL_STEP_MS = 16;
const GAP = 4;
const PAD = 10;

function rgba(arr) { return D.rgba(arr); }
function mix(a, b, t) { return D.mix(a, b, t); }
function hexRgb(hex) {
  const h = String(hex).replace('#', '');
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16), 1];
}
function mixColor(a, b, t) {
  return D.rgba(D.mix(hexRgb(a), hexRgb(b), clamp(t, 0, 1)));
}
function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
function bestKey(n) { return `__easy_click_game__${n}`; }
function sleep(ms) { return new Promise((resolve) => setTimeout(resolve, ms)); }
function easeOut(t) { return 1 - Math.pow(1 - t, 3); }

const STICKER_LIGHT = {
  ink: '#3F3548', muted: '#7C6D86', card: '#FFFDF7', cream: '#FFF6DF',
  border: '#4E4259', shadow: '#D8C5B2', tape: 'rgba(255,255,255,0.62)',
  sky: '#DFF4FF', pink: '#FFE2EC', lemon: '#FFF1B6', mint: '#DDF7E8', lilac: '#EDE3FF',
  green: '#43B58B', coral: '#FF7E6B', gold: '#F5B94D', white: '#FFFFFF', bulbOff: '#E9E4F0',
};
const STICKER_DARK = {
  ink: '#FFF7EA', muted: '#C8BADB', card: '#332D47', cream: '#29243A',
  border: '#8C7DA6', shadow: '#171324', tape: 'rgba(255,255,255,0.10)',
  sky: '#30475A', pink: '#594251', lemon: '#5B5336', mint: '#2F5043', lilac: '#453D5D',
  green: '#72E0B0', coral: '#FF9B8C', gold: '#FFD36B', white: '#FFFFFF', bulbOff: '#3D364E',
};
function stickers() { return theme.dark ? STICKER_DARK : STICKER_LIGHT; }
function stickerCard(c, x, y, w, h, r, fill, C, opts) {
  const o = opts || {};
  const off = o.shadow == null ? 4 : o.shadow;
  if (off > 0) D.fillRoundRect(c, x + 1, y + off, w, h, r, C.shadow);
  D.fillRoundRect(c, x, y, w, h, r, fill);
  D.strokeRoundRect(c, x + 1, y + 1, w - 2, h - 2, r, C.border, o.border || 2.2);
}
function stickerSparkle(c, x, y, s, color) {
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


class ClickScene extends Scene {
  constructor(app) {
    super(app);
    this.stickerHelp = true;
    this.stickerChrome = true;
    this.usedUndo = false;
    this.usedGod = false;
    this.difficulty = clamp(+getRaw(DIFFICULTY_KEY, INIT_DIFFICULTY) || INIT_DIFFICULTY, MIN_DIFFICULTY, MAX_DIFFICULTY);
    this.logic = new ClickLogic(this.difficulty);
    this.best = +getRaw(bestKey(this.difficulty), 0) || 0;
    this.revealStart = 0;
    this.revealCount = 0;
    this.display = this.logic.cells.slice();
    this.anim = new Array(this.display.length).fill(null);
    this.pressedId = null;
    this.helpOpen = false;
    this.lastResult = GAMING;
    this.autoGen = 0;
    this.autoplaying = false;
    this.highlight = null;
    this.confetti = [];
    this.confettiUntil = 0;
    this.lastConfettiAt = 0;
    this.now = Date.now();
    this.bg = new ParticleField();
    this.layout();
    this.startReveal();
  }

  // ---------- 生命周期 / 状态 ----------
  startReveal() {
    this.revealStart = Date.now();
    this.revealCount = 1;
  }

  newGame() {
    achv.beginRound('click');
    this.usedUndo = false;   // 本局是否用过撤销 / 重做（完美操作的判定）
    this.usedGod = false;    // 本局是否开过上帝模式（开了不计入成就）

    this.stopAutoplay();
    this.logic = new ClickLogic(this.difficulty);
    this.display = this.logic.cells.slice();
    this.anim = new Array(this.display.length).fill(null);
    this.best = +getRaw(bestKey(this.difficulty), 0) || 0;
    this.lastResult = GAMING;
    this.confetti = [];
    this.startReveal();
  }

  changeDifficulty(delta) {
    const next = this.difficulty + delta;
    if (next < MIN_DIFFICULTY || next > MAX_DIFFICULTY) return;
    this.difficulty = next;
    setRaw(DIFFICULTY_KEY, String(next));
    this.newGame();
    this.layout();
  }

  stopAutoplay() {
    this.autoGen += 1;
    this.autoplaying = false;
    this.highlight = null;
  }

  async autoplay() {
    if (this.autoplaying) { this.stopAutoplay(); return; }
    if (this.logic.undoIndex !== -1) return;
    const gen = ++this.autoGen;
    this.autoplaying = true;
    this.usedGod = true;
    const opts = this.logic.solutionOps();
    for (let i = 0; i < opts.length; i++) {
      if (gen !== this.autoGen || !this.autoplaying || this.logic.result !== GAMING) break;
      const [row, col] = opts[i];
      this.highlight = [row, col];
      this.clickCell(row, col, true);
      await sleep(VIRTUAL_CLICK_EFFECT_DURATION);
      if (gen !== this.autoGen) break;
      this.highlight = null;
      await sleep(VIRTUAL_CLICK_WAIT_DURATION);
    }
    if (gen === this.autoGen) this.stopAutoplay();
  }

  onHide() {
    this.stopAutoplay();
    this.revealPausedAt = Date.now();
  }

  onShow() {
    if (this.revealCount < this.difficulty * this.difficulty) {
      const paused = this.revealPausedAt ? Date.now() - this.revealPausedAt : 0;
      this.revealStart += paused;
    }
  }

  onTheme() {
    this.layout();
  }

  // ---------- 布局 ----------
  layout() {
    const n = this.difficulty;
    this.cw = Math.min(W - 32, 480);
    this.cx = (W - this.cw) / 2;
    this.top = HEADER.TOP;
    this.headerH = HEADER.HEIGHT;
    this.homeRect = { ...HEADER.HOME_RECT };
    this.scoreY = this.top + this.headerH + 12;
    this.scoreH = 72;
    this.optY = this.scoreY + this.scoreH + 16;
    this.optH = 72;
    this.legendY = this.optY + this.optH + 8;
    // 两行提示：第一行是状态循环（上方还有一条回到「灭」的箭头），第二行是点击说明。
    // 高度里额外留 12px：第二行文字（baseline 下方还有 5px）与棋盘之间要有明显间距，
    // 否则胜利 / 失败遮罩（正好铺满棋盘）会压住文字下半截。
    this.legendH = 46;
    this.boardY = this.legendY + this.legendH;
    const undoH = 48;
    const fabBottom = SAFE_BOTTOM + 16;
    const reserve = 12 + undoH + 16 + 56 + fabBottom;
    const maxH = H - this.boardY - reserve;
    const maxW = W - 24;
    const base = n <= 4 ? 50 : n <= 6 ? 44 : n <= 8 ? 38 : n <= 9 ? 33 : 30;
    const byW = Math.floor((maxW - PAD * 2 - (n - 1) * GAP) / n);
    const byH = Math.floor((maxH - PAD * 2 - (n - 1) * GAP) / n);
    this.cell = clamp(Math.min(base, byW, byH), 20, 50);
    this.boardW = n * this.cell + (n - 1) * GAP + PAD * 2;
    this.boardH = this.boardW;
    this.boardX = (W - this.boardW) / 2;
    this.undoY = this.boardY + this.boardH + 12;
    this.undoW = Math.min(this.cw * 622 / 750, 398);
    this.undoX = (W - this.undoW) / 2;
    this.undoH = undoH;
    this.fabSize = fabKit.SIZE;
    this.fabX = W - 16 - this.fabSize;
    this.fabY = H - SAFE_BOTTOM - 16 - this.fabSize;
  }

  // 每格坐标（board 内 + PAD/GAP）
  cellRect(idx) {
    const n = this.difficulty;
    const r = Math.floor(idx / n);
    const c = idx % n;
    return {
      x: this.boardX + PAD + c * (this.cell + GAP),
      y: this.boardY + PAD + r * (this.cell + GAP),
      w: this.cell,
      h: this.cell,
    };
  }

  addButton(id, x, y, w, h, onTap) {
    this.buttons.push({ id, x, y, w, h, onTap });
  }

  // ---------- 更新时间 ----------
  update(dt) {
    this.now = Date.now();
    const step = Math.min(32, dt || 16) / 16.67;
    if (this.bg) this.bg.update(16);
    const total = this.difficulty * this.difficulty;
    if (this.revealCount < total) {
      const next = Math.min(total, 1 + Math.floor((this.now - this.revealStart) / REVEAL_STEP_MS));
      if (next > this.revealCount) this.revealCount = next;
    }
    const n = this.difficulty;
    if (this.lastResult !== this.logic.result) {
      this.lastResult = this.logic.result;
      if (this.logic.result === WIN) {
        // 上帝模式通关不算成就；没用过撤销 / 重做算「完美操作」
        if (!this.usedGod) achv.win('click', { mode: n, perfect: !this.usedUndo });
        this.updateBest();
        this.app.audio.playSuccess();
        this.startConfetti();
      } else if (this.logic.result === LOSE) {
        this.app.audio.playLose();
      }
    }
    for (let i = 0; i < this.anim.length; i++) {
      const a = this.anim[i];
      if (!a) continue;
      const p = clamp((this.now - a.start) / 320, 0, 1);
      this.display[i] = a.from + (a.to - a.from) * easeOut(p);
      if (p >= 1) this.anim[i] = null;
    }
    // 胜利撒花：左右两侧各一门礼炮，持续 1.2s（与 web 的 celebrate 一致）
    if (this.now < this.confettiUntil && this.now - this.lastConfettiAt >= 40) {
      this.lastConfettiAt = this.now;
      this.emitConfetti();
    }
    this.confetti = confetti.update(this.confetti, dt || 16, H);
  }

  startConfetti() {
    this.confetti = [];
    this.confettiUntil = Date.now() + 1200;
    this.lastConfettiAt = 0;
  }

  emitConfetti() {
    confetti.spawn(this.confetti, { W, H, startY: H * 0.58, scoreY: this.scoreY });
  }

  updateBest() {
    const score = this.logic.maxClick - this.logic.clickCount;
    if (!this.best || this.best < score) {
      setRaw(bestKey(this.difficulty), String(score));
      this.best = score;
      this.logic.result = NB;
    }
  }

  // ---------- 触摸 / 按钮 ----------
  clickCell(row, col, fromAuto) {
    if (!fromAuto && this.autoplaying) return;
    if (this.logic.result !== GAMING) return;
    const idx = row * this.difficulty + col;
    if (!fromAuto && idx >= this.revealCount) return;
    const before = this.logic.cells.slice();
    if (!this.logic.click(row, col)) return;
    this.syncTargets(before);
  }

  syncTargets(before) {
    for (let i = 0; i < this.logic.cells.length; i++) {
      if (before[i] !== this.logic.cells[i]) {
        this.anim[i] = { from: this.display[i], to: this.logic.cells[i], start: Date.now() };
      }
    }
  }

  undo() {
    if (this.autoplaying) return;
    this.usedUndo = true;
    const before = this.logic.cells.slice();
    this.logic.undo();
    this.syncTargets(before);
  }

  redo() {
    if (this.autoplaying) return;
    this.usedUndo = true;
    const before = this.logic.cells.slice();
    this.logic.redo();
    this.syncTargets(before);
  }

  // ---------- 绘制 ----------
  render(c) {
    const T = theme.tokens;
    c.fillStyle = T.bg;
    c.fillRect(0, 0, W, H);
    if (this.bg) this.bg.draw(c, theme.dark);

    this.drawHeader(c);
    this.drawScore(c);
    this.drawOptions(c);
    this.drawLegend(c);
    this.drawBoard(c);
    this.drawUndo(c);
    if (!this.helpOpen) {
      this.addButton('home', this.homeRect.x, this.homeRect.y, this.homeRect.w, this.homeRect.h, () => {
        this.app.goHome();
      });
      this.drawFab(c);
    } else {
      this.addButton('help', this.fabX, this.fabY, this.fabSize, this.fabSize, () => { this.helpOpen = true; });
    }
    this.drawConfetti(c);
    if (this.helpOpen) this.drawHelp(c);
  }

  drawHeader(c) {
    const T = theme.tokens;
    D.text(c, t('click.gameTitle'), W / 2, this.top + this.headerH / 2, {
      size: 15, weight: 'bold', color: T.text, align: 'center',
    });
    // 返回首页：小游戏没有原生导航栏，只能自绘一枚 home 图标
    const h = this.homeRect;
    const cx = h.x + h.w / 2;
    const cy = h.y + h.h / 2;
    if (!icons.draw(c, 'home', cx, cy, 24, T.text)) {
      c.save();
      c.strokeStyle = T.text;
      c.lineWidth = 1.8;
      c.lineJoin = 'round';
      c.beginPath();
      c.moveTo(cx - 11, cy - 1);
      c.lineTo(cx, cy - 11);
      c.lineTo(cx + 11, cy - 1);
      c.moveTo(cx - 8, cy - 1);
      c.lineTo(cx - 8, cy + 10);
      c.lineTo(cx + 8, cy + 10);
      c.lineTo(cx + 8, cy - 1);
      c.stroke();
      c.restore();
    }
  }

  drawScore(c) {
    const C = stickers();
    stickerCard(c, this.cx, this.scoreY, this.cw, this.scoreH, 18, C.card, C, { shadow: 5, border: 2.4 });
    c.save();
    c.translate(this.cx + 30, this.scoreY + 1);
    c.rotate(-0.14);
    D.fillRoundRect(c, -24, -6, 48, 12, 3, C.tape);
    c.restore();
    stickerSparkle(c, this.cx + this.cw - 22, this.scoreY + 15, 5, C.gold);
    const pad = 8;
    const gap = 8;
    const chipW = (this.cw - pad * 2 - gap) / 2;
    const chipH = this.scoreH - 20;
    const chips = [
      [t('click.bestScore'), this.best || '--', C.lemon, C.ink],
      [t('click.availableClicks'), String(this.logic.maxClick - this.logic.clickCount), C.sky, C.ink],
    ];
    chips.forEach(([label, value, fill, color], i) => {
      const x = this.cx + pad + i * (chipW + gap);
      const y = this.scoreY + 10;
      D.fillRoundRect(c, x + 1, y + 3, chipW, chipH, 12, C.shadow);
      D.fillRoundRect(c, x, y, chipW, chipH, 12, fill);
      D.strokeRoundRect(c, x + 1, y + 1, chipW - 2, chipH - 2, 12, C.border, 1.8);
      c.save();
      c.globalAlpha = 0.55;
      D.fillRoundRect(c, x + 7, y + 5, chipW - 14, 5, 3, C.white);
      c.restore();
      D.text(c, label, x + chipW / 2, y + 17, {
        size: 10.5, weight: 'bold', color: C.ink, align: 'center',
      });
      D.text(c, String(value), x + chipW / 2, y + 35, {
        size: 22, weight: 'bold', color, align: 'center',
      });
    });
  }

  drawOptions(c) {
    const C = stickers();
    stickerCard(c, this.cx, this.optY, this.cw, this.optH, 16, C.card, C, { shadow: 4, border: 2.2 });
    const y = this.optY;
    const x1 = this.cx + this.cw * 3 / 10;
    const x2 = this.cx + this.cw * (3 / 10 + 3.5 / 10);
    const mid = y + this.optH / 2;
    D.divider(c, x1, mid, 26, C.border, 1);
    D.divider(c, x2, mid, 26, C.border, 1);

    // 难度 - / 数字 / +，数字本身也是一枚小贴纸
    const minus = { x: this.cx + 16, y: mid - 14, w: 28, h: 28 };
    const plus = { x: x1 - 44, y: minus.y, w: 28, h: 28 };
    const numX = (minus.x + 28 + plus.x) / 2;
    D.text(c, String(this.difficulty), numX, mid, {
      size: 18, weight: 'bold', color: C.ink, align: 'center',
    });
    D.fillRoundRect(c, numX - 9, mid + 12, 18, 3, 1.5, C.gold);
    this.drawMiniButton(c, minus, '-', this.difficulty > MIN_DIFFICULTY, () => this.changeDifficulty(-1));
    this.drawMiniButton(c, plus, '+', this.difficulty < MAX_DIFFICULTY, () => this.changeDifficulty(1));

    // 新游戏
    const startText = t('click.start');
    const startW = Math.min(x2 - x1 - 12, actionLabel.width(c, startText, { size: 13 }) + 18);
    const startX = (x1 + x2) / 2 - startW / 2;
    const startY = y + (this.optH - 32) / 2;
    this.drawPrimaryButton(c, startX, startY, startW, 32, startText, C.lemon, true, () => this.newGame(), 'new', 'gamepad');

    // 上帝模式
    const godText = this.autoplaying ? t('click.godPause') : t('click.godMode');
    const godSegment = this.cx + this.cw - x2;
    const godW = Math.min(godSegment - 12, actionLabel.width(c, godText, { size: 13 }) + 18);
    const godX = (x2 + this.cx + this.cw) / 2 - godW / 2;
    const godY = y + (this.optH - 32) / 2;
    const godEnabled = this.autoplaying || this.logic.undoIndex === -1;
    this.drawPrimaryButton(c, godX, godY, godW, 32, godText, godEnabled ? C.pink : C.card, godEnabled,
      () => this.autoplay(), 'god', this.autoplaying ? 'pause' : 'bolt');
  }

  drawMiniButton(c, r, label, enabled, onTap) {
    const C = stickers();
    D.fillRoundRect(c, r.x + 1, r.y + 3, r.w, r.h, 8, C.shadow);
    D.fillRoundRect(c, r.x, r.y, r.w, r.h, 8, enabled ? C.lilac : C.card);
    D.strokeRoundRect(c, r.x + 1, r.y + 1, r.w - 2, r.h - 2, 8, C.border, 1.8);
    c.save();
    c.globalAlpha = enabled ? 1 : 0.35;
    D.text(c, label, r.x + r.w / 2, r.y + r.h / 2, {
      size: 15, weight: 'bold', color: C.ink, align: 'center',
    });
    c.restore();
    if (enabled) this.addButton('diff-' + label, r.x - 8, r.y - 8, r.w + 16, r.h + 16, onTap);
  }

  drawPrimaryButton(c, x, y, w, h, label, fill, enabled, onTap, id, iconKey) {
    const C = stickers();
    D.fillRoundRect(c, x + 1, y + 4, w, h, 10, C.shadow);
    D.fillRoundRect(c, x, y, w, h, 10, fill);
    D.strokeRoundRect(c, x + 1, y + 1, w - 2, h - 2, 10, C.border, 2);
    c.save();
    c.globalAlpha = enabled ? 0.55 : 0.2;
    D.fillRoundRect(c, x + 8, y + 5, w - 16, 6, 3, C.white);
    c.restore();
    c.save();
    c.globalAlpha = enabled ? 1 : 0.35;
    actionLabel.draw(c, iconKey || 'gamepad', label, x + w / 2, y + h / 2, { size: 13, color: C.ink });
    c.restore();
    if (enabled) this.addButton(id, x, y, w, h, onTap);
  }

  drawLegend(c) {
    const C = stickers();
    const line1Y = this.legendY + 17;
    const line2Y = this.legendY + 31;
    const items = [
      { level: 0, label: t('click.lampOff') },
      { level: 1, label: t('click.lampFull') },
      { level: 2, label: t('click.lampHalf') },
    ];
    // 第一行：灭 → 全亮 → 半亮（不再带末尾那句提示）
    const widths = items.map(item => 18 + D.measure(c, item.label, 11));
    const arrowW = D.measure(c, '→', 12);
    const total = widths[0] + widths[1] + widths[2] + arrowW * 2 + 10;
    let x = (W - total) / 2;
    const rowLeft = x;
    let lastLabelCx = x;                          // 「半亮」文字的中点 x（拱桥右端从它正上方起笔）
    items.forEach((item, i2) => {
      const off = item.level === 0;
      const half = item.level === 2;
      const color = off ? C.muted : half ? C.coral : C.gold;
      c.save();
      c.shadowColor = off ? 'transparent' : half ? C.coral : C.gold;
      c.shadowBlur = off ? 0 : half ? 6 : 8;
      D.circle(c, x + 7, line1Y, 7, color);
      c.save();
      c.globalAlpha = 0.55;
      D.circle(c, x + 5, line1Y - 2, 2.2, C.white);
      c.restore();
      c.restore();
      D.text(c, item.label, x + 18, line1Y, { size: 11, color: C.muted, align: 'left' });
      if (i2 === items.length - 1) lastLabelCx = x + 18 + D.measure(c, item.label, 11) / 2;
      x += widths[i2] + 4;
      if (i2 < items.length - 1) {
        D.text(c, '→', x, line1Y, { size: 12, color: C.muted, align: 'center' });
        x += arrowW + 2;
      }
    });

    // 循环箭头：从最右（半亮）上方绕一条**圆角拱桥**回到最左（灭），箭头尖朝下指进「灭」。
    // 之前用一条扁平二次曲线画，跨度 120px 高只有 6px，看起来像歪掉的横线；
    // 改成「竖 → 圆角 → 横 → 圆角 → 竖 → 箭头」的拱形，两端都垂直收口，干净利落。
    const lampX = rowLeft + 7;                    // 「灭」小圆的圆心 x
    const rightX = lastLabelCx;                   // 起点在「半亮」文字的中点上（两端对称收口）
    const topY = this.legendY - 1;                // 拱顶（离上方选项卡还有 7px）
    const cornerR = 5;
    const headH = 6.5;
    const headW = 6.5;
    // 竖线下端 = 箭头底边：不能高于左圆角终点，否则左竖线会「往上折」一小段；
    // 现在正好等于圆角终点，箭头从拐角处直接吊下来，尖端落在「灭」小圆上沿。
    const endY = Math.max(topY + cornerR, line1Y - 14);
    c.save();
    c.strokeStyle = C.muted;
    c.fillStyle = C.muted;
    c.lineWidth = 1.3;
    c.lineCap = 'round';
    c.lineJoin = 'round';
    c.beginPath();
    c.moveTo(rightX, line1Y - 10);
    c.lineTo(rightX, topY + cornerR);
    c.quadraticCurveTo(rightX, topY, rightX - cornerR, topY);       // 右上圆角
    c.lineTo(lampX + cornerR, topY);
    c.quadraticCurveTo(lampX, topY, lampX, topY + cornerR);         // 左上圆角
    c.lineTo(lampX, endY);
    c.stroke();
    // 箭头：底边贴着竖线下端，尖端朝下
    c.beginPath();
    c.moveTo(lampX, endY + headH);
    c.lineTo(lampX - headW / 2, endY);
    c.lineTo(lampX + headW / 2, endY);
    c.closePath();
    c.fill();
    c.restore();

    // 第二行：点一下会同时切换自己和四周
    D.text(c, t('click.lampHint2'), W / 2, line2Y, { size: 10, color: C.muted, align: 'center' });
  }

  drawBoard(c) {
    const C = stickers();
    const n = this.difficulty;
    const total = n * n;
    D.fillRoundRect(c, this.boardX + 2, this.boardY + 5, this.boardW, this.boardH, 20, C.shadow);
    D.fillRoundRect(c, this.boardX, this.boardY, this.boardW, this.boardH, 20, C.cream);
    D.strokeRoundRect(c, this.boardX + 1, this.boardY + 1, this.boardW - 2, this.boardH - 2, 20, C.border, 2.8);
    for (let i = 0; i < total; i++) {
      const r = this.cellRect(i);
      this.drawLamp(c, r, this.display[i]);
      if (i >= this.revealCount) {
        D.fillRoundRect(c, r.x, r.y, r.w, r.h, 12, theme.dark ? 'rgba(41,36,58,0.92)' : 'rgba(255,246,223,0.92)');
        D.strokeRoundRect(c, r.x + 1, r.y + 1, r.w - 2, r.h - 2, 12, C.border, 1.6);
      }
      if (this.highlight && this.highlight[0] * n + this.highlight[1] === i) {
        D.strokeRoundRect(c, r.x + 2, r.y + 2, r.w - 4, r.h - 4, 11, C.coral, 3);
      }
      if (this.revealCount >= total && !this.autoplaying && this.logic.result === GAMING) {
        this.addButton('cell-' + i, r.x, r.y, r.w, r.h, () => this.clickCell(Math.floor(i / n), i % n));
      }
    }
    if (!this.resultVisible(250, 'click:' + this.logic.result)) return;
    if (this.logic.result < WIN && this.logic.result !== LOSE) return;
    const lost = this.logic.result === LOSE;
    const rect = share.resultPanel(c, this, this.boardY, this.boardH, {
      radius: 20, color: C.cream, w: this.boardW,
    });
    const cx = rect.x + rect.w / 2;
    const cy = rect.y + rect.h / 2;
    D.strokeRoundRect(c, rect.x + 1.5, rect.y + 1.5, rect.w - 3, rect.h - 3, 20, C.border, 3);
    c.save();
    c.translate(rect.x + 34, rect.y + 2);
    c.rotate(-0.12);
    D.fillRoundRect(c, -23, -5, 46, 10, 3, C.tape);
    c.restore();
    stickerSparkle(c, rect.x + 22, rect.y + 55, 4, lost ? C.coral : C.gold);
    stickerSparkle(c, rect.x + rect.w - 20, cy + 28, 4, lost ? C.pink : C.sky);
    const titleText = `${lost ? '👻' : '🎉'} ${lost ? t('click.tipLost') : t('click.tipWin')}`;
    const tw = Math.min(rect.w - 28, D.measure(c, titleText, 18, 'bold') + 36);
    const th = 34;
    const tx = cx - tw / 2;
    const ty = cy - 42;
    D.fillRoundRect(c, tx + 1, ty + 3, tw, th, 12, C.shadow);
    D.fillRoundRect(c, tx, ty, tw, th, 12, lost ? C.pink : C.lemon);
    D.strokeRoundRect(c, tx + 1, ty + 1, tw - 2, th - 2, 12, C.border, 2);
    c.save();
    c.globalAlpha = 0.5;
    D.fillRoundRect(c, tx + 8, ty + 4, tw - 16, 5, 3, C.white);
    c.restore();
    D.text(c, titleText, cx, ty + th / 2, {
      size: 17, weight: 'bold', color: C.ink, align: 'center',
    });
    const chips = [
      [t('click.bestScore'), this.best || '--'],
      [t('click.availableClicks'), String(this.logic.maxClick - this.logic.clickCount)],
    ];
    const gap = 6;
    const chipW = (rect.w - 24 - gap) / 2;
    const chipY = cy - 1;
    chips.forEach(([label, value], i) => {
      const bx = rect.x + 12 + i * (chipW + gap);
      D.fillRoundRect(c, bx + 1, chipY + 2, chipW, 29, 9, C.shadow);
      D.fillRoundRect(c, bx, chipY, chipW, 29, 9, i === 0 ? C.lemon : C.sky);
      D.strokeRoundRect(c, bx + 1, chipY + 1, chipW - 2, 27, 9, C.border, 1.5);
      D.text(c, label, bx + chipW / 2, chipY + 9, {
        size: 9.5, weight: 'bold', color: C.muted, align: 'center',
      });
      D.text(c, String(value), bx + chipW / 2, chipY + 20, {
        size: 14, weight: 'bold', color: C.ink, align: 'center',
      });
    });
    const isNewBest = this.logic.result === NB;
    if (isNewBest) {
      const bw = Math.min(rect.w - 42, 138);
      const bx = cx - bw / 2;
      const by = cy + 28;
      D.fillRoundRect(c, bx + 1, by + 2, bw, 20, 7, C.shadow);
      D.fillRoundRect(c, bx, by, bw, 20, 7, C.gold);
      D.strokeRoundRect(c, bx + 1, by + 1, bw - 2, 18, 7, C.border, 1.5);
      D.text(c, t('click.newBest'), cx, by + 10, {
        size: 10.5, weight: 'bold', color: C.ink, align: 'center',
      });
    }
    const label = t('click.start');
    const bw = Math.min(rect.w - 24, Math.max(104, actionLabel.width(c, label, { size: 13 }) + 32));
    const bx = cx - bw / 2;
    const by = cy + (isNewBest ? 53 : 37);
    D.fillRoundRect(c, bx + 1, by + 4, bw, 32, 10, C.shadow);
    D.fillRoundRect(c, bx, by, bw, 32, 10, lost ? C.pink : C.lemon);
    D.strokeRoundRect(c, bx + 1, by + 1, bw - 2, 30, 10, C.border, 2);
    c.save();
    c.globalAlpha = 0.55;
    D.fillRoundRect(c, bx + 8, by + 5, bw - 16, 6, 3, C.white);
    c.restore();
    actionLabel.draw(c, 'gamepad', label, cx, by + 16, { size: 13, color: C.ink });
    this.addButton('click-replay', bx, by, bw, 32, () => { this.newGame(); });
  }

  drawLamp(c, r, level) {
    const C = stickers();
    const housing = level <= 1
      ? mixColor(C.card, C.lemon, clamp(level, 0, 1))
      : mixColor(C.lemon, C.pink, clamp(level - 1, 0, 1));
    const bulbOff = C.bulbOff;
    const bulb = level <= 1
      ? mixColor(bulbOff, C.gold, clamp(level, 0, 1))
      : mixColor(C.gold, C.coral, clamp(level - 1, 0, 1));
    const glow = level <= 1
      ? mixColor(C.lilac, C.gold, clamp(level, 0, 1))
      : mixColor(C.gold, C.coral, clamp(level - 1, 0, 1));
    D.fillRoundRect(c, r.x + 1, r.y + 3, r.w, r.h, 12, C.shadow);
    D.fillRoundRect(c, r.x, r.y, r.w, r.h, 12, housing);
    D.strokeRoundRect(c, r.x + 1, r.y + 1, r.w - 2, r.h - 2, 12, C.border, 1.8);
    c.save();
    c.globalAlpha = 0.5;
    D.fillRoundRect(c, r.x + 7, r.y + 6, r.w - 14, 5, 3, C.white);
    c.restore();
    const inset = r.w * 0.21;
    const bx = r.x + inset;
    const by = r.y + inset;
    const bw = r.w - inset * 2;
    c.save();
    c.shadowColor = glow;
    c.shadowBlur = level * 11;
    D.circle(c, bx + bw / 2, by + bw / 2, bw / 2, C.white);
    c.fillStyle = bulb;
    c.beginPath();
    c.arc(bx + bw / 2, by + bw / 2, bw / 2 - 2.2, 0, Math.PI * 2);
    c.fill();
    c.restore();
    D.circle(c, bx + bw * 0.34, by + bw * 0.30, Math.max(1.5, bw * 0.08), 'rgba(255,255,255,0.78)');
  }

  drawUndo(c) {
    const C = stickers();
    const h = this.undoH;
    stickerCard(c, this.undoX, this.undoY, this.undoW, h, 14, C.card, C, { shadow: 4, border: 2 });
    const half = this.undoW / 2;
    const canUndo = this.logic.undoIndex >= 0 && this.logic.result === GAMING && !this.autoplaying;
    const canRedo = this.logic.undoIndex < this.logic.userOpts.length - 1 && this.logic.result === GAMING && !this.autoplaying;
    this.drawUndoButton(c, this.undoX + 3, this.undoY + 5, half - 6, h - 10, 'undo', '↶', t('click.undo'), canUndo, C.sky, () => this.undo());
    this.drawUndoButton(c, this.undoX + half + 3, this.undoY + 5, half - 6, h - 10, 'redo', '↷', t('click.redo'), canRedo, C.pink, () => this.redo());
  }

  drawUndoButton(c, x, y, w, h, iconKey, fallbackIcon, label, enabled, fill, onTap) {
    const C = stickers();
    const cy = y + h / 2;
    D.fillRoundRect(c, x, y, w, h, 9, enabled ? fill : C.card);
    if (enabled) D.strokeRoundRect(c, x + 1, y + 1, w - 2, h - 2, 9, C.border, 1.5);
    const labelW = D.measure(c, label, 12.5, 'bold');
    const groupW = 18 + 6 + labelW;
    const start = x + (w - groupW) / 2;
    c.save();
    c.globalAlpha = enabled ? 1 : 0.35;
    if (!icons.draw(c, iconKey, start + 9, cy, 18, C.ink)) {
      D.text(c, fallbackIcon, start + 9, cy, { size: 18, weight: 'bold', color: C.ink, align: 'center' });
    }
    D.text(c, label, start + 18 + 6 + labelW / 2, cy, {
      size: 12.5, weight: 'bold', color: C.ink, align: 'center',
    });
    c.restore();
    if (enabled) this.addButton('undo-' + label, x, y, w, h, onTap);
  }

  drawFab(c) {
    const T = theme.tokens;
    c.save();
    c.shadowColor = 'rgba(0,0,0,0.12)';
    c.shadowBlur = 10;
    c.shadowOffsetY = 2;
    D.circle(c, this.fabX + this.fabSize / 2, this.fabY + this.fabSize / 2, this.fabSize / 2, T.card);
    fabKit.stroke(c, this.fabX + this.fabSize / 2, this.fabY + this.fabSize / 2, this.fabSize / 2, fabKit.borderOf('help'));
    c.restore();
    if (!icons.draw(c, 'help', this.fabX + this.fabSize / 2, this.fabY + this.fabSize / 2, 22, T.primary)) {
      D.text(c, '?', this.fabX + this.fabSize / 2, this.fabY + this.fabSize / 2, {
        size: 22, weight: 'bold', color: T.primary, align: 'center',
      });
    }
    this.addButton('help', this.fabX, this.fabY, this.fabSize, this.fabSize, () => { this.helpOpen = true; });
    fabKit.drawMute(this, c, fabKit.leftSlot({ x: this.fabX, y: this.fabY, w: this.fabSize, h: this.fabSize }));
  }

  drawConfetti(c) {
    confetti.draw(c, this.confetti.concat(this.bursts || []));
  }

  drawHelp(c) {
    const T = theme.tokens;
    c.fillStyle = 'rgba(0,0,0,0.45)';
    c.fillRect(0, 0, W, H);
    const x = 20;
    const w = W - 40;
    const lines = [];
    ['helpMsg', 'help1', 'help2', 'help3', 'help4'].forEach((k) => {
      if (t('click.' + k) !== 'click.' + k) {
        lines.push(...D.wrapText(c, t('click.' + k), w - 40, 14));
        lines.push('');
      }
    });
    const lineH = 21;
    const h = Math.min(H - 80, 74 + lines.length * lineH + 64);
    const y = (H - h) / 2;
    D.card(c, x, y, w, h, T);
    D.text(c, '?', x + 24, y + 30, { size: 24, weight: 'bold', color: T.primary });
    D.text(c, t('help'), x + 50, y + 30, {
      size: 16, weight: 'bold', color: T.text,
    });
    c.save();
    D.roundRect(c, x + 1, y + 1, w - 2, h - 2, 14);
    c.clip();
    let ly = y + 58;
    lines.forEach((line) => {
      if (line) D.text(c, line, x + 20, ly, { size: 14, color: T.text });
      ly += lineH;
    });
    c.restore();
    const bw = 110;
    const bx = x + (w - bw) / 2;
    const by = y + h - 44;
    D.fillRoundRect(c, bx, by, bw, 30, 8, T.primary);
    D.text(c, t('click.confirmText'), bx + bw / 2, by + 15, { size: 13, weight: 'bold', color: '#fff', align: 'center' });
    this.addButton('help-close', bx, by, bw, 30, () => { this.helpOpen = false; });
  }
}

module.exports = ClickScene;
