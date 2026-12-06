// 井字棋（Tic-Tac-Toe）· 小游戏 canvas 场景
// 规则：3×3；每方最多留 3 子，下第 4 子时己方最旧子消失；棋子按落子顺序渐暗。
// 人机模式一局接一局记录连胜；双人模式一方三连即结束本局。
const { W, H, SAFE_BOTTOM } = require('../../core/canvas');
const share = require('../../core/share');
const HEADER = require('../../core/header');
const { Scene } = require('../../core/app');
const theme = require('../../core/theme');
const { t } = require('../../core/i18n');
const { getRaw, setRaw } = require('../../core/storage');
const D = require('../../core/draw');
const actionLabel = require('../../core/action-label');
const ParticleField = require('../../core/particles');
const icons = require('../../core/icons');
const fabKit = require('../../core/fab');
const confetti = require('../../core/confetti');
const achv = require('../../core/achv');
const logic = require('./board');
const i18nDict = require('./i18n');

const coreI18n = require('../../core/i18n');
if (!coreI18n.__tttRegistered) {
  coreI18n.register('ttt', i18nDict);
  coreI18n.__tttRegistered = true;
}

const PLAY = 'play';
const WON = 'won';
const LOST = 'lost';
const MODE_BOT = 'bot';
const MODE_PVP = 'pvp';
const BEST_KEY = '__ttt__best';
const STREAK_KEY = '__ttt__streak';
const MODE_KEY = '__ttt__mode';
const STATE_KEY = '__ttt__state';   // 旧版单存档，保留迁移
function stateKey(mode) { return `__ttt__state_${mode}`; }
const BOT_DELAY = 420;
const LINE_MS = 650;
const PIECE_ANIM_MS = 360;   // 旧子降档时尺寸 / 亮度的渐变时长

// 按落子顺序给三档视觉；越旧越小越暗。
function pieceTarget(pos, n) {
  if (pos < 0) return { scale: 1, alpha: 1 };
  if (n >= 3) {
    return {
      scale: pos === 0 ? 0.65 : pos === 1 ? 0.82 : 1,
      alpha: pos === 0 ? 0.14 : pos === 1 ? 0.40 : 1,
    };
  }
  if (n === 2) return { scale: pos === 0 ? 0.75 : 1, alpha: pos === 0 ? 0.24 : 1 };
  return { scale: 1, alpha: 1 };
}

// 胶囊（圆头长条）的外轮廓：从左侧半圆「最左一点」出发，顺时针绕一整圈再回到起点。
// 返回按顺序排列的点列 + 总周长，供「一点出发 → 绕一圈 → 首尾接上」的描边动画使用。
const STICKER_LIGHT = {
  ink: '#3F3548', muted: '#7C6D86', card: '#FFFDF7', cream: '#FFF6DF',
  border: '#4E4259', shadow: '#D8C5B2', tape: 'rgba(255,255,255,0.62)',
  sky: '#DFF4FF', pink: '#FFE2EC', lemon: '#FFF1B6', mint: '#DDF7E8', lilac: '#EDE3FF',
  green: '#43B58B', coral: '#FF7E6B', gold: '#F5B94D', white: '#FFFFFF',
};
const STICKER_DARK = {
  ink: '#FFF7EA', muted: '#C8BADB', card: '#332D47', cream: '#29243A',
  border: '#8C7DA6', shadow: '#171324', tape: 'rgba(255,255,255,0.10)',
  sky: '#30475A', pink: '#594251', lemon: '#5B5336', mint: '#2F5043', lilac: '#453D5D',
  green: '#72E0B0', coral: '#FF9B8C', gold: '#FFD36B', white: '#FFFFFF',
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

const CAP_STEPS = 14;   // 每个半圆采样段数（28 段 ≈ 整圆，误差 < 0.2px）
function capsuleLoop(len, thick) {
  const r = thick / 2;
  const half = Math.max(0, len / 2 - r);
  const pts = [{ x: -half - r, y: 0 }];                       // 起点：左端最左点
  for (let s = 1; s <= CAP_STEPS; s += 1) {                   // 左半圆上半：180° → 270°
    const t = Math.PI + (Math.PI / 2) * (s / CAP_STEPS);
    pts.push({ x: -half + r * Math.cos(t), y: r * Math.sin(t) });
  }
  pts.push({ x: half, y: -r });                               // 上直边
  for (let s = 1; s <= CAP_STEPS * 2; s += 1) {               // 右半圆：270° → 450°
    const t = -Math.PI / 2 + Math.PI * (s / (CAP_STEPS * 2));
    pts.push({ x: half + r * Math.cos(t), y: r * Math.sin(t) });
  }
  pts.push({ x: -half, y: r });                               // 下直边
  for (let s = 1; s <= CAP_STEPS; s += 1) {                   // 左半圆下半：90° → 180°
    const t = Math.PI / 2 + (Math.PI / 2) * (s / CAP_STEPS);
    pts.push({ x: -half + r * Math.cos(t), y: r * Math.sin(t) });
  }
  let total = 0;
  for (let s = 1; s < pts.length; s += 1) {
    total += Math.hypot(pts[s].x - pts[s - 1].x, pts[s].y - pts[s - 1].y);
  }
  return { pts, total };
}

// 只描到 frac（0..1）的轮廓，返回笔尖位置；画满后就是闭合的一圈。
function strokeCapsule(c, loop, frac) {
  const pts = loop.pts;
  const target = loop.total * Math.max(0, Math.min(1, frac));
  c.beginPath();
  c.moveTo(pts[0].x, pts[0].y);
  let acc = 0;
  let tip = pts[0];
  for (let s = 1; s < pts.length; s += 1) {
    const a = pts[s - 1];
    const b = pts[s];
    const seg = Math.hypot(b.x - a.x, b.y - a.y);
    if (acc + seg <= target) {
      c.lineTo(b.x, b.y);
      acc += seg;
      tip = b;
      continue;
    }
    const t = seg > 0 ? (target - acc) / seg : 0;
    tip = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
    c.lineTo(tip.x, tip.y);
    break;
  }
  c.stroke();
  return tip;
}


class TttScene extends Scene {
  constructor(app) {
    super(app);
    this.stickerHelp = true;
    this.stickerChrome = true;
    this.bg = new ParticleField();
    this.mode = getRaw(MODE_KEY, MODE_BOT) === MODE_PVP ? MODE_PVP : MODE_BOT;
    this.board = logic.emptyBoard();
    this.history = logic.emptyHistory();
    this.current = 'X';
    this.phase = PLAY;
    this.best = +(getRaw(BEST_KEY, 0) || 0);
    this.streak = +(getRaw(STREAK_KEY, 0) || 0);
    this.clicks = 0;
    this.winner = null;
    this.winLine = null;
    this.winLineStartAt = 0;
    this.resultShownAt = 0;
    this.pieceFx = new Map();
    this.confetti = [];
    this.confettiUntil = 0;
    this.lastConfettiAt = 0;
    this.botAt = 0;
    this.resultSerial = 0;
    this.pvpLast = null;
    this.pvpWins = { X: 0, O: 0 };
    this.confirming = false;
    this.helpOpen = false;
    this.helpRect = null;
    this.modeRect = null;
    this.scripted = true;
    this.layout();
    if (!this.restoreState(this.mode)) this.startRound(true);
  }

  layout() {
    this.cw = Math.min(W - 32, 440);
    this.cx = (W - this.cw) / 2;
    this.top = HEADER.TOP;
    this.headerH = HEADER.HEIGHT;
    this.homeRect = { ...HEADER.HOME_RECT };
    this.scoreY = this.top + this.headerH + 12;
    this.scoreH = 72;
    this.optY = this.scoreY + this.scoreH + 14;
    this.optH = 62;
    const boardTop = this.optY + this.optH + 14;
    const reserve = SAFE_BOTTOM + 92;
    const availH = Math.max(170, H - boardTop - reserve);
    this.boardSize = Math.min(this.cw, availH);
    this.boardX = (W - this.boardSize) / 2;
    this.boardY = boardTop;
    this.pad = 10;
    this.gap = 8;
    this.cell = (this.boardSize - this.pad * 2 - this.gap * 2) / 3;
    this.helpRect = { x: W - 16 - fabKit.SIZE, y: H - SAFE_BOTTOM - 16 - fabKit.SIZE, w: fabKit.SIZE, h: fabKit.SIZE };
    this.modeRect = fabKit.slotLeft(this.helpRect, 2);
  }

  saveState() {
    try {
      setRaw(stateKey(this.mode), JSON.stringify({
        v: 1,
        mode: this.mode,
        board: this.board,
        history: this.history,
        current: this.current,
        phase: this.phase,
        winner: this.winner,
        winLine: this.winLine,
        clicks: this.clicks,
        streak: this.streak,
        pvpLast: this.pvpLast,
        pvpWins: this.pvpWins,
        resultSerial: this.resultSerial,
      }));
    } catch (e) { /* 存档失败不影响对局 */ }
  }

  // 退出 / 切后台后恢复：棋盘、落子顺序、轮到谁、点击数和连胜都要在。
  restoreState(mode) {
    let s;
    try {
      let raw = getRaw(stateKey(mode), '');
      if (!raw) raw = getRaw(STATE_KEY, '');
      if (!raw) return false;
      s = JSON.parse(raw);
    } catch (e) { return false; }
    if (!s || !Array.isArray(s.board) || s.board.length !== 9) return false;
    // 旧版单存档可能属于另一个模式；不能把 bot 的棋局恢复进双人。
    if (s.mode && s.mode !== mode) return false;
    const board = s.board.map((v) => (v === 'X' || v === 'O' ? v : null));
    const history = { X: [], O: [] };
    for (const player of ['X', 'O']) {
      const arr = s.history && Array.isArray(s.history[player]) ? s.history[player] : [];
      const seen = new Set();
      for (const idx of arr) {
        if (!Number.isInteger(idx) || idx < 0 || idx > 8 || seen.has(idx) || board[idx] !== player) return false;
        if (history[player].length >= 3) return false;
        seen.add(idx);
        history[player].push(idx);
      }
    }
    let occupied = 0;
    board.forEach((v) => { if (v) occupied += 1; });
    if (history.X.length + history.O.length !== occupied) return false;
    this.mode = mode;
    this.pieceFx.clear();
    this.board = board;
    this.history = history;
    this.current = s.current === 'O' ? 'O' : 'X';
    this.clicks = Math.max(0, Number(s.clicks) || 0);
    this.streak = Math.max(0, Number(s.streak) || 0);
    this.pvpLast = s.pvpLast === 'X' || s.pvpLast === 'O' ? s.pvpLast : null;
    this.pvpWins = {
      X: Math.max(0, Number(s.pvpWins && s.pvpWins.X) || 0),
      O: Math.max(0, Number(s.pvpWins && s.pvpWins.O) || 0),
    };
    this.resultSerial = Math.max(0, Number(s.resultSerial) || 0);
    this.winner = s.winner === 'X' || s.winner === 'O' ? s.winner : null;
    this.winLine = Array.isArray(s.winLine) && s.winLine.length === 3 ? s.winLine.slice() : null;
    const phase = s.phase === WON || s.phase === LOST ? s.phase : PLAY;
    if (s.phase === 'round') {
      // 兼容上一版两局之间的过场存档。
      this.startRound(true);
      return true;
    }
    if ((phase === WON || phase === LOST) && this.winner) {
      this.phase = phase;
      // 恢复结算态：连线直接是完成态，遮罩也立即出现，不再重播动画。
      this.winLineStartAt = Date.now() - LINE_MS - 500;
      this.resultShownAt = 0;
      this._resultGateKey = 'ttt:' + this.resultSerial;
      this._resultGateAt = 0;
      this._resultVisibleAt = 0;
      if (this.resultSerial < 1) this.resultSerial = 1;
      return true;
    }
    this.phase = PLAY;
    if (this.mode === MODE_BOT && this.current === 'O') this.scheduleBot();
    return true;
  }

  startRound(randomFirst) {
    achv.beginRound('ttt');
    this.board = logic.emptyBoard();
    this.history = logic.emptyHistory();
    this.winner = null;
    this.winLine = null;
    this.winLineStartAt = 0;
    this.resultShownAt = 0;
    this.pieceFx = new Map();
    this.clicks = 0;
    this.phase = PLAY;
    this.current = randomFirst && Math.random() < 0.5 ? 'O' : 'X';
    this.botAt = 0;
    if (this.mode === MODE_BOT && this.current === 'O') this.scheduleBot();
    this.saveState();
  }

  startNewGame() {
    this.confirming = false;
    this.streak = 0;
    setRaw(STREAK_KEY, '0');
    this.clicks = 0;
    this.pvpLast = null;
    this.startRound(true);
  }

  openConfirm() {
    if (this.helpOpen) return;
    this.confirming = true;
  }

  toggleMode() {
    if (this.confirming || this.helpOpen) return;
    // 先把当前模式的棋局落档，再切到另一个模式；两边各自恢复自己的状态。
    this.saveState();
    this.mode = this.mode === MODE_BOT ? MODE_PVP : MODE_BOT;
    setRaw(MODE_KEY, this.mode);
    this.streak = 0;
    this.clicks = 0;
    this.pvpLast = null;
    this.pvpWins = { X: 0, O: 0 };
    this.winner = null;
    this.winLine = null;
    this.resultSerial = 0;
    if (!this.restoreState(this.mode)) {
      setRaw(STREAK_KEY, '0');
      this.startRound(true);
    }
    setRaw(STREAK_KEY, String(this.streak));
  }

  startConfetti() {
    this.confetti = [];
    this.confettiUntil = Date.now() + 1200;
    this.lastConfettiAt = 0;
  }

  scheduleBot() {
    this.botAt = Date.now() + BOT_DELAY;
  }

  onCell(idx) {
    if (this.phase !== PLAY || this.confirming || this.helpOpen) return;
    if (this.mode === MODE_BOT && this.current === 'O') return;
    this.move(idx, false);
  }

  move(idx, byBot) {
    if (this.phase !== PLAY || this.board[idx]) return;
    const player = this.current;
    this.prunePieceFx();
    if (!logic.place(this.board, this.history, player, idx)) return;
    if (!byBot) this.clicks += 1;
    const line = logic.winner(this.board, player);
    if (line) {
      this.finish(player, line);
      return;
    }
    this.current = player === 'X' ? 'O' : 'X';
    if (this.mode === MODE_BOT && this.current === 'O') this.scheduleBot();
    this.saveState();
  }

  botMove() {
    if (this.phase !== PLAY || this.mode !== MODE_BOT || this.current !== 'O') return;
    const idx = logic.bestMove({ board: this.board, history: this.history }, 'O', 'X');
    if (idx >= 0) this.move(idx, true);
  }

  finish(player, line) {
    this.winner = player;
    this.winLine = line;
    this.winLineStartAt = Date.now();
    this.resultSerial += 1;
    // 先让连线在棋盘上播完，再让结算面板盖住它。
    this.resultShownAt = this.winLineStartAt + LINE_MS;
    this._resultGateKey = 'ttt:' + this.resultSerial;
    this._resultGateAt = this.resultShownAt;
    this._resultVisibleAt = 0;
    if (this.mode === MODE_PVP) {
      this.streak = this.pvpLast === player ? this.streak + 1 : 1;
      this.pvpLast = player;
      this.pvpWins[player] = (this.pvpWins[player] || 0) + 1;
      this.phase = WON;
      this.winAt = Date.now();
      this.app.audio.playSuccess();
      this.startConfetti();
      achv.win('ttt');
      achv.peak('ttt', 'streak', this.streak);
    } else if (player === 'X') {
      this.streak += 1;
      achv.win('ttt');
      achv.peak('ttt', 'streak', this.streak);
      this.app.audio.playSuccess();
      this.startConfetti();
      this.phase = WON;
    } else {
      this.streak = 0;
      this.app.audio.playLose();
      this.phase = LOST;
    }
    setRaw(STREAK_KEY, String(this.streak));
    if (this.streak > this.best) {
      this.best = this.streak;
      setRaw(BEST_KEY, String(this.best));
    }
    this.saveState();
  }

  onHide() {
    this.saveState();
  }

  update(dt) {
    if (this.bg) this.bg.update(dt || 16);
    // 帮助 / 二次确认打开时暂停机器人，避免弹窗底下偷偷落子。
    if (this.helpOpen || this.confirming) return;
    const now = Date.now();
    if (this.confettiUntil && now < this.confettiUntil && now - this.lastConfettiAt >= 40) {
      this.lastConfettiAt = now;
      confetti.spawn(this.confetti, { W, H, startY: H * 0.58 });
    }
    if (this.confetti.length) this.confetti = confetti.update(this.confetti, dt || 16, H);
    if (this.phase === PLAY && this.mode === MODE_BOT && this.current === 'O' && this.botAt && Date.now() >= this.botAt) {
      this.botAt = 0;
      this.botMove();
    }
  }

  // ---------- render ----------
  render(c) {
    this.buttons = [];
    const T = theme.tokens;
    c.fillStyle = T.bg;
    c.fillRect(0, 0, W, H);
    this.bg.draw(c, theme.dark);
    this.drawHeader(c, T);
    this.drawScore(c, T);
    this.drawOptions(c, T);
    this.drawBoard(c, T);
    if (this.phase === WON || this.phase === LOST) this.drawWinFrame(c);
    if (!this.helpOpen && !this.confirming) this.drawFabs(c, T);
    if (this.phase === WON || this.phase === LOST) this.drawResult(c, T);
    confetti.draw(c, this.confetti);
    if (this.helpOpen) this.drawHelp(c, T);
    if (this.confirming) this.drawConfirm(c, T);
  }

  drawHeader(c, T) {
    D.text(c, t('ttt.gameTitle'), W / 2, this.top + this.headerH / 2, {
      size: 15, weight: 'bold', color: T.text, align: 'center',
    });
    const h = this.homeRect;
    const hx = h.x + h.w / 2;
    const hy = h.y + h.h / 2;
    if (!icons.draw(c, 'home', hx, hy, 24, T.text)) {
      D.text(c, '⌂', hx, hy, { size: 24, color: T.text, align: 'center' });
    }
    this.addButton('home', h.x, h.y, h.w, h.h, () => this.app.goHome());
  }

  drawScore(c, T) {
    const C = stickers();
    stickerCard(c, this.cx, this.scoreY, this.cw, this.scoreH, 18, C.card, C, { shadow: 5, border: 2.4 });
    // 手账胶带 + 小星星，给分数卡一点贴纸感
    c.save();
    c.translate(this.cx + 30, this.scoreY + 1);
    c.rotate(-0.14);
    D.fillRoundRect(c, -24, -6, 48, 12, 3, C.tape);
    c.restore();
    stickerSparkle(c, this.cx + this.cw - 22, this.scoreY + 15, 5, C.gold);
    const pvp = this.mode === MODE_PVP;
    const stats = pvp
      ? [
        [t('ttt.xWins'), this.pvpWins.X],
        [t('ttt.oWins'), this.pvpWins.O],
        [t('ttt.clicks'), this.clicks],
      ]
      : [
        [t('ttt.bestStreak'), this.best],
        [t('ttt.curStreak'), this.streak],
        [t('ttt.clicks'), this.clicks],
      ];
    const pad = 8;
    const gap = 6;
    const chipW = (this.cw - pad * 2 - gap * 2) / 3;
    const chipH = this.scoreH - 20;
    const fills = [C.lemon, C.sky, C.pink];
    stats.forEach(([label, value], i) => {
      const x = this.cx + pad + i * (chipW + gap);
      const y = this.scoreY + 10;
      D.fillRoundRect(c, x + 1, y + 3, chipW, chipH, 12, C.shadow);
      D.fillRoundRect(c, x, y, chipW, chipH, 12, fills[i]);
      D.strokeRoundRect(c, x + 1, y + 1, chipW - 2, chipH - 2, 12, C.border, 1.8);
      c.save();
      c.globalAlpha = 0.55;
      D.fillRoundRect(c, x + 7, y + 5, chipW - 14, 5, 3, C.white);
      c.restore();
      D.text(c, label, x + chipW / 2, y + 17, {
        size: 10.5, weight: 'bold', color: C.ink, align: 'center',
      });
      let color = C.ink;
      if (pvp) color = i === 0 ? C.green : i === 1 ? C.coral : C.ink;
      else if (i === 1 && value > 0) color = C.coral;
      D.text(c, String(value), x + chipW / 2, y + 35, {
        size: 22, weight: 'bold', color, align: 'center',
      });
    });
  }

  drawOptions(c, T) {
    const C = stickers();
    stickerCard(c, this.cx, this.optY, this.cw, this.optH, 16, C.card, C, { shadow: 4, border: 2.2 });
    const half = this.cw / 2;
    const side = this.current === 'X' ? 'X' : 'O';
    let text;
    if (this.mode === MODE_BOT) text = (side === 'X' ? t('ttt.yourTurn') : t('ttt.botTurn')) + ` · ${side}`;
    else text = side === 'X' ? t('ttt.turnX') : t('ttt.turnO');
    // 左侧对话气泡：谁要落子，用 X/O 的糖果色区分
    const bubble = { x: this.cx + 12, y: this.optY + 9, w: half - 26, h: this.optH - 18 };
    const bubbleFill = side === 'X' ? C.sky : C.pink;
    D.fillRoundRect(c, bubble.x + 1, bubble.y + 3, bubble.w, bubble.h, 13, C.shadow);
    D.fillRoundRect(c, bubble.x, bubble.y, bubble.w, bubble.h, 13, bubbleFill);
    D.strokeRoundRect(c, bubble.x + 1, bubble.y + 1, bubble.w - 2, bubble.h - 2, 13, C.border, 2);
    // 气泡尾巴
    c.save();
    c.fillStyle = bubbleFill;
    c.strokeStyle = C.border;
    c.lineWidth = 2;
    c.beginPath();
    c.moveTo(bubble.x + bubble.w - 8, bubble.y + bubble.h / 2 - 6);
    c.lineTo(bubble.x + bubble.w + 8, bubble.y + bubble.h / 2);
    c.lineTo(bubble.x + bubble.w - 8, bubble.y + bubble.h / 2 + 6);
    c.closePath();
    c.fill();
    c.stroke();
    c.restore();
    D.text(c, text, bubble.x + bubble.w / 2, bubble.y + 20, {
      size: 12.5, weight: 'bold', color: C.ink, align: 'center',
    });
    D.text(c, this.mode === MODE_BOT ? t('ttt.modeBot') : t('ttt.modePvp'),
      bubble.x + bubble.w / 2, bubble.y + 34, {
        size: 10, color: C.muted, align: 'center',
      });
    // 右侧糖果按钮：厚底阴影 + 高光
    const label = t('ttt.newGame');
    const bw = Math.min(112, actionLabel.width(c, label, { size: 13 }));
    const bx = this.cx + half + (half - bw) / 2;
    const by = this.optY + (this.optH - 32) / 2;
    D.fillRoundRect(c, bx + 1, by + 4, bw, 32, 10, C.shadow);
    D.fillRoundRect(c, bx, by, bw, 32, 10, C.lemon);
    D.strokeRoundRect(c, bx + 1, by + 1, bw - 2, 30, 10, C.border, 2);
    c.save();
    c.globalAlpha = 0.55;
    D.fillRoundRect(c, bx + 8, by + 5, bw - 16, 6, 3, C.white);
    c.restore();
    actionLabel.draw(c, 'gamepad', label, bx + bw / 2, by + 16, { size: 13, color: C.ink });
    this.addButton('ttt-new', bx, by, bw, 32, () => this.openConfirm());
  }

  cellRect(i) {
    const r = Math.floor(i / 3);
    const col = i % 3;
    return {
      x: this.boardX + this.pad + col * (this.cell + this.gap),
      y: this.boardY + this.pad + r * (this.cell + this.gap),
      w: this.cell,
      h: this.cell,
    };
  }

  drawBoard(c, T) {
    const C = stickers();
    // 棋盘本身也是一张贴纸：奶油纸底 + 粗描边 + 厚投影
    D.fillRoundRect(c, this.boardX + 2, this.boardY + 5, this.boardSize, this.boardSize, 20, C.shadow);
    D.fillRoundRect(c, this.boardX, this.boardY, this.boardSize, this.boardSize, 20, C.cream);
    D.strokeRoundRect(c, this.boardX + 1, this.boardY + 1, this.boardSize - 2, this.boardSize - 2, 20, C.border, 2.8);
    const cellFills = [C.sky, C.pink, C.lemon, C.mint, C.lilac, C.sky, C.pink, C.lemon, C.mint];
    for (let i = 0; i < 9; i += 1) {
      const r = this.cellRect(i);
      D.fillRoundRect(c, r.x + 1, r.y + 3, r.w, r.h, 14, C.shadow);
      D.fillRoundRect(c, r.x, r.y, r.w, r.h, 14, cellFills[i]);
      D.strokeRoundRect(c, r.x + 1, r.y + 1, r.w - 2, r.h - 2, 14, C.border, 1.8);
      c.save();
      c.globalAlpha = 0.45;
      D.fillRoundRect(c, r.x + 8, r.y + 6, r.w - 16, 5, 3, C.white);
      c.restore();
      if (!this.board[i]) {
        c.save();
        c.globalAlpha = 0.28;
        D.circle(c, r.x + r.w - 13, r.y + 13, Math.max(1.5, r.w * 0.035), C.ink);
        c.restore();
      }
      if (this.board[i]) this.drawPiece(c, i, r);
      if (this.phase === PLAY && !this.board[i] && !(this.mode === MODE_BOT && this.current === 'O') && !this.confirming && !this.helpOpen) {
        this.addButton('ttt-cell-' + i, r.x, r.y, r.w, r.h, () => this.onCell(i));
      }
    }
  }

  prunePieceFx() {
    for (const key of this.pieceFx.keys()) {
      const [player, at] = key.split(':');
      if (this.board[+at] !== player) this.pieceFx.delete(key);
    }
  }

  pieceVisualFor(player, idx, pos, n) {
    const target = pieceTarget(pos, n);
    const key = `${player}:${idx}`;
    const now = Date.now();
    let fx = this.pieceFx.get(key);
    if (!fx) {
      fx = { fs: target.scale, fa: target.alpha, ts: target.scale, ta: target.alpha, at: now };
      this.pieceFx.set(key, fx);
      return target;
    }
    if (fx.ts !== target.scale || fx.ta !== target.alpha) {
      const p = Math.min(1, Math.max(0, (now - fx.at) / PIECE_ANIM_MS));
      const e = 1 - Math.pow(1 - p, 3);
      const cs = fx.fs + (fx.ts - fx.fs) * e;
      const ca = fx.fa + (fx.ta - fx.fa) * e;
      fx = { fs: cs, fa: ca, ts: target.scale, ta: target.alpha, at: now };
      this.pieceFx.set(key, fx);
    }
    const p = Math.min(1, Math.max(0, (now - fx.at) / PIECE_ANIM_MS));
    const e = 1 - Math.pow(1 - p, 3);
    return {
      scale: fx.fs + (fx.ts - fx.fs) * e,
      alpha: fx.fa + (fx.ta - fx.fa) * e,
    };
  }

  drawPiece(c, idx, r) {
    const C = stickers();
    const player = this.board[idx];
    const hist = this.history[player] || [];
    const pos = hist.indexOf(idx);
    const n = hist.length;
    const visual = this.pieceVisualFor(player, idx, pos, n);
    const alpha = visual.alpha;
    const scale = visual.scale;
    const cx = r.x + r.w / 2;
    const cy = r.y + r.h / 2;
    const size = r.w * 0.30 * scale;
    const color = player === 'X' ? C.green : C.coral;
    const paint = () => {
      if (player === 'X') {
        c.beginPath();
        c.moveTo(cx - size, cy - size); c.lineTo(cx + size, cy + size);
        c.moveTo(cx + size, cy - size); c.lineTo(cx - size, cy + size);
        c.stroke();
      } else {
        c.beginPath();
        c.arc(cx, cy, size * 0.92, 0, Math.PI * 2);
        c.stroke();
      }
    };
    c.save();
    c.globalAlpha = alpha;
    c.lineCap = 'round';
    c.lineJoin = 'round';
    // 白色贴纸描边 + 糖果色主体
    c.strokeStyle = C.white;
    c.lineWidth = Math.max(6, r.w * 0.15 * scale);
    paint();
    c.strokeStyle = color;
    c.lineWidth = Math.max(3.2, r.w * 0.085 * scale);
    paint();
    // 小高光，让棋子看起来像亮晶晶的贴纸
    c.globalAlpha = alpha * 0.9;
    c.strokeStyle = C.white;
    c.lineWidth = Math.max(1.4, r.w * 0.028 * scale);
    c.beginPath();
    if (player === 'X') {
      c.moveTo(cx - size * 0.68, cy - size * 0.8);
      c.lineTo(cx - size * 0.32, cy - size * 0.44);
    } else {
      c.arc(cx, cy, size * 0.68, Math.PI * 1.12, Math.PI * 1.48);
    }
    c.stroke();
    c.restore();
  }

  drawFabs(c, T) {
    fabKit.draw(this, c, this.helpRect, {
      id: 'fab-help', kind: 'help', icon: 'help', fallback: '?', color: T.text,
      onTap: () => { this.helpOpen = true; },
    });
    fabKit.drawMute(this, c, fabKit.leftSlot(this.helpRect));
    const bot = this.mode === MODE_BOT;
    fabKit.draw(this, c, this.modeRect, {
      id: 'ttt-mode', kind: 'mode', icon: bot ? 'robot' : 'mode-emoji',
      fallback: bot ? 'R' : '2', color: T.primary,
      onTap: () => this.toggleMode(),
    });
  }

  drawConfirm(c, T) {
    const C = stickers();
    c.fillStyle = 'rgba(0,0,0,0.42)';
    c.fillRect(0, 0, W, H);
    const w = W - 56;
    const lines = D.wrapText(c, t('ttt.confirmMsg'), w - 44, 13).slice(0, 3);
    const h = 118 + lines.length * 20;
    const x = (W - w) / 2;
    const y = (H - h) / 2;
    D.fillRoundRect(c, x + 2, y + 5, w, h, 18, C.shadow);
    D.fillRoundRect(c, x, y, w, h, 18, C.cream);
    D.strokeRoundRect(c, x + 1, y + 1, w - 2, h - 2, 18, C.border, 2.6);
    c.save();
    c.translate(x + 34, y + 2);
    c.rotate(-0.12);
    D.fillRoundRect(c, -23, -5, 46, 10, 3, C.tape);
    c.restore();
    stickerSparkle(c, x + w - 24, y + 24, 5, C.gold);
    D.text(c, t('ttt.confirmTitle'), x + 22, y + 32, {
      size: 17, weight: 'bold', color: C.ink,
    });
    lines.forEach((line, i) => {
      D.text(c, line, x + 22, y + 60 + i * 20, { size: 13, color: C.muted });
    });
    this.addButton('ttt-confirm-mask', 0, 0, W, H, () => { this.confirming = false; });
    const gap = 12;
    const bw = (w - 44 - gap) / 2;
    const by = y + h - 48;
    this.drawConfirmStickerButton(c, x + 22, by, bw, 32, t('ttt.cancel'), C.lilac,
      'ttt-confirm-cancel', () => { this.confirming = false; });
    this.drawConfirmStickerButton(c, x + 22 + bw + gap, by, bw, 32, t('ttt.confirmOk'), C.lemon,
      'ttt-confirm-ok', () => this.startNewGame());
  }

  drawConfirmStickerButton(c, x, y, w, h, label, fill, id, onTap) {
    const C = stickers();
    D.fillRoundRect(c, x + 1, y + 4, w, h, 9, C.shadow);
    D.fillRoundRect(c, x, y, w, h, 9, fill);
    D.strokeRoundRect(c, x + 1, y + 1, w - 2, h - 2, 9, C.border, 2);
    c.save();
    c.globalAlpha = 0.5;
    D.fillRoundRect(c, x + 8, y + 5, w - 16, 5, 3, C.white);
    c.restore();
    D.text(c, label, x + w / 2, y + h / 2, {
      size: 13, weight: 'bold', color: C.ink, align: 'center',
    });
    this.addButton(id, x, y, w, h, onTap);
  }

  // 胜利连线：只播一次生长动画，随后停成一条静态线。
    // 胜利框：用一枚胶囊（两端半圆的长条）把连成一线的三格圈起来，颜色跟赢家棋子一致
    // （X 绿 / O 红橙）。横向、纵向、斜线都走同一套：按首尾两格中心连线的方向旋转再画。
    winFrame() {
      if (!this.winLine || !this.winLineStartAt) return null;
      const a = this.cellRect(this.winLine[0]);
      const b = this.cellRect(this.winLine[2]);
      const c0 = { x: a.x + a.w / 2, y: a.y + a.h / 2 };
      const c1 = { x: b.x + b.w / 2, y: b.y + b.h / 2 };
      const cell = Math.min(a.w, a.h);
      return {
        cx: (c0.x + c1.x) / 2,
        cy: (c0.y + c1.y) / 2,
        // 两端各多出「半个格子 + 一点」：胶囊刚好把三枚棋子圈在里面，
        // 又不会比棋盘还宽（斜线时胶囊外接框最多超出棋盘约 3px）
        len: Math.hypot(c1.x - c0.x, c1.y - c0.y) + cell * 0.94,
        thick: cell * 0.94,
        angle: Math.atan2(c1.y - c0.y, c1.x - c0.x),
        color: this.winner === 'O' ? theme.tokens.god : theme.tokens.primary,
      };
    }

    drawWinFrame(c) {
      const f = this.winFrame();
      if (!f) return;
      const now = Date.now();
      const age = Math.max(0, now - this.winLineStartAt);
      const REVEAL = 460;                                  // 绕完一圈的时长
      const p = Math.min(1, age / REVEAL);
      const frac = 1 - Math.pow(1 - p, 3);                 // 起笔快、收笔稳
      const flash = Math.max(0, 1 - age / 760);            // 光晕只在前 760ms
      const lw = Math.max(2.5, this.cell * 0.07);
      const loop = capsuleLoop(f.len, f.thick);
      c.save();
      c.translate(f.cx, f.cy);
      c.rotate(f.angle);
      c.lineCap = 'round';
      c.lineJoin = 'round';
      // 外层柔光
      c.globalAlpha = 0.26 + 0.24 * flash;
      c.strokeStyle = f.color;
      c.shadowColor = f.color;
      c.shadowBlur = 9 + 9 * flash;
      c.lineWidth = lw * 2.1;
      strokeCapsule(c, loop, frac);
      // 内芯实线
      c.globalAlpha = 1;
      c.shadowBlur = 0;
      c.shadowColor = 'rgba(0,0,0,0)';
      c.lineWidth = lw;
      const tip = strokeCapsule(c, loop, frac);
      // 笔尖光点：跟着起笔走，闭合后消失
      if (frac < 0.999) {
        c.globalAlpha = 0.9;
        c.fillStyle = '#ffffff';
        c.shadowColor = f.color;
        c.shadowBlur = 6;
        c.beginPath();
        c.arc(tip.x, tip.y, Math.max(1.6, this.cell * 0.03), 0, Math.PI * 2);
        c.fill();
      }
      c.restore();
    }

  drawResult(c, T) {
    if (this.phase !== WON && this.phase !== LOST) return;
    if (Date.now() < this.resultShownAt) return;
    if (!this.resultVisible(200, 'ttt:' + this.resultSerial)) return;
    const C = stickers();
    const lost = this.phase === LOST;
    const rect = share.resultPanel(c, this, this.boardY, this.boardSize, {
      radius: 20, color: C.cream, w: this.boardSize,
    });
    const cx = rect.x + rect.w / 2;
    const cy = rect.y + rect.h / 2;
    // 贴纸边框 + 左上胶带
    D.strokeRoundRect(c, rect.x + 1.5, rect.y + 1.5, rect.w - 3, rect.h - 3, 20, C.border, 3);
    c.save();
    c.translate(rect.x + 34, rect.y + 2);
    c.rotate(-0.12);
    D.fillRoundRect(c, -23, -5, 46, 10, 3, C.tape);
    c.restore();
    stickerSparkle(c, rect.x + 22, rect.y + 55, 4, lost ? C.coral : C.gold);
    stickerSparkle(c, rect.x + rect.w - 20, cy + 28, 4, lost ? C.pink : C.sky);

    let title;
    let titleFill;
    if (this.mode === MODE_PVP) {
      title = this.winner === 'X' ? t('ttt.xWin') : t('ttt.oWin');
      titleFill = this.winner === 'X' ? C.sky : C.pink;
    } else if (lost) {
      title = t('ttt.youLost');
      titleFill = C.pink;
    } else {
      title = t('ttt.youWin');
      titleFill = C.lemon;
    }
    const titleText = `${lost ? '💥' : '🎉'} ${title}`;
    const tw = Math.min(rect.w - 28, D.measure(c, titleText, 18, 'bold') + 36);
    const th = 34;
    const tx = cx - tw / 2;
    const ty = cy - 47;
    D.fillRoundRect(c, tx + 1, ty + 3, tw, th, 12, C.shadow);
    D.fillRoundRect(c, tx, ty, tw, th, 12, titleFill);
    D.strokeRoundRect(c, tx + 1, ty + 1, tw - 2, th - 2, 12, C.border, 2);
    c.save();
    c.globalAlpha = 0.5;
    D.fillRoundRect(c, tx + 8, ty + 4, tw - 16, 5, 3, C.white);
    c.restore();
    D.text(c, titleText, cx, ty + th / 2, {
      size: 17, weight: 'bold', color: C.ink, align: 'center',
    });

    // 两枚小战绩贴纸
    const pvp = this.mode === MODE_PVP;
    const chips = pvp
      ? [[t('ttt.xWins'), this.pvpWins.X], [t('ttt.oWins'), this.pvpWins.O]]
      : lost
        ? [[t('ttt.bestStreak'), this.best], [t('ttt.clicks'), this.clicks]]
        : [[t('ttt.curStreak'), this.streak], [t('ttt.clicks'), this.clicks]];
    const gap = 6;
    const chipW = (rect.w - 24 - gap) / 2;
    const chipY = cy - 5;
    chips.forEach(([label, value], i) => {
      const bx = rect.x + 12 + i * (chipW + gap);
      D.fillRoundRect(c, bx + 1, chipY + 2, chipW, 29, 9, C.shadow);
      D.fillRoundRect(c, bx, chipY, chipW, 29, 9, i === 0 ? C.sky : C.lemon);
      D.strokeRoundRect(c, bx + 1, chipY + 1, chipW - 2, 27, 9, C.border, 1.5);
      D.text(c, label, bx + chipW / 2, chipY + 9, {
        size: 9.5, weight: 'bold', color: C.muted, align: 'center',
      });
      D.text(c, String(value), bx + chipW / 2, chipY + 20, {
        size: 14, weight: 'bold', color: C.ink, align: 'center',
      });
    });

    // 糖果贴纸按钮
    const label = this.mode === MODE_BOT ? t('ttt.nextRoundCta') : t('ttt.replay');
    const bw = Math.min(rect.w - 24, Math.max(104, actionLabel.width(c, label, { size: 13 }) + 32));
    const bx = cx - bw / 2;
    const by = cy + 34;
    D.fillRoundRect(c, bx + 1, by + 4, bw, 32, 10, C.shadow);
    D.fillRoundRect(c, bx, by, bw, 32, 10, lost ? C.pink : C.lemon);
    D.strokeRoundRect(c, bx + 1, by + 1, bw - 2, 30, 10, C.border, 2);
    c.save();
    c.globalAlpha = 0.55;
    D.fillRoundRect(c, bx + 8, by + 5, bw - 16, 6, 3, C.white);
    c.restore();
    actionLabel.draw(c, this.mode === MODE_BOT ? 'play' : 'gamepad', label, cx, by + 16, {
      size: 13, color: C.ink,
    });
    this.addButton('ttt-replay', bx, by, bw, 32, () => { this.startRound(true); });
  }

  // App 的统一帮助弹窗需要这个方法存在；实际面板由 core/help.js 绘制。
  drawHelp() {}
}

module.exports = TttScene;
