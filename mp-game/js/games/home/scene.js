const { W, H, DPR, SAFE_TOP, SAFE_BOTTOM } = require('../../core/canvas');
const fabKit = require('../../core/fab');
const { Scene } = require('../../core/app');
const theme = require('../../core/theme');
const i18n = require('../../core/i18n');
const { t } = i18n;
const { getRaw, setRaw } = require('../../core/storage');
const audio = require('../../core/audio');
const haptics = require('../../core/haptics');
const icons = require('../../core/icons');
const D = require('../../core/draw');
const ParticleField = require('../../core/particles');
const homeI18n = require('./i18n');
const tiles = require('../../core/tiles');
const achv = require('../../core/achv');
const daily = require('../../core/daily');
const AchvPage = require('./achv-page');
const DailyPage = require('./daily-page');

// 分段控件滑块动画时长（web 的 .seg-slider 是 0.32s）
const SEG_SLIDE_MS = 320;
const HEADER = require('../../core/header');
const textsize = require('../../core/textsize');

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

const ORDER_KEY = '__games_hub__home_order';
let homeIntroPlayed = false;
function entryHash(str) {
  let h = 0;
  for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) | 0;
  return Math.abs(h);
}

const DEFAULT_ORDER = [
  'click', 'match', 'point24', 'guess',
  'detective', 'hunter', 'master',
  'g2048', 'three', 'snake', 'link',
  'puzzle', 'mirror', 'down',
  'crush', 'sudoku', 'sort', 'slide',
  'ttt', 'combo', 'solo',
  'logicpuzzle', 'quesheng', 'legend', 'gambler',
];

const coreI18n = require('../../core/i18n');
if (!coreI18n.__homeRegistered) {
  coreI18n.register('home', homeI18n);
  coreI18n.__homeRegistered = true;
}


class HomeScene extends Scene {
  constructor(app) {
    super(app);
    this.stickerChrome = true;
    this.bg = new ParticleField();
    tiles.preload();
    this.settingsOpen = false;
    this.settingsAnim = 0;
    this.achvOpen = false;
    this.achvAnim = 0;
    this.achvScroll = 0;
    this.achvDrag = null;
    this.achvPress = null;        // 长按判定：{ x, y, index, scroll }
    this.achvPressTimer = null;
    this.achvVel = 0;             // 松手后的惯性速度（px/帧）
    this.achvTrack = [];          // 最近几次移动采样，用来算甩动速度
    this.achvCard = null;         // 拖动中的卡：{ index, grabDy, fingerY }
    this.achvPage = new AchvPage(SAFE_TOP, SAFE_BOTTOM);
    this.dailyOpen = false;
    this.dailyAnim = 0;
    this.dailyYear = new Date().getFullYear();
    this.dailyMonth = new Date().getMonth();
    this.dailySwipe = null;       // 月历区域横向滑动：{ x, y, active }
    this.dailyPage = new DailyPage(SAFE_TOP);
    this.settingsSurface = null;   // 圆形展开用的离屏画布（懒创建）
    this.segSlide = {};            // 分段控件滑块的弹性动画：key → { from, to, at }
    this.order = this.loadOrder();
    this.drag = null;
    this.press = null;
    this.pressTimer = null;
    this.suppressOpen = false;
    this.secretTaps = 0;
    this.secretAt = 0;
    this.now = Date.now();
    // 与小程序一致：首次进入首页播一次逐格跳动，返回首页不重播。
    this.enterStart = homeIntroPlayed ? 0 : Date.now();
    homeIntroPlayed = true;
    this.layout();
  }

  loadOrder() {
    let saved = [];
    try {
      const raw = getRaw(ORDER_KEY, '');
      const arr = typeof raw === 'string' ? JSON.parse(raw) : raw;
      if (Array.isArray(arr)) saved = arr.filter(id => typeof id === 'string');
    } catch (e) { saved = []; }
    const out = [];
    saved = saved.map(id => (id === 'poker' ? 'ttt' : id));
    saved.forEach((id) => { if (DEFAULT_ORDER.includes(id) && !out.includes(id)) out.push(id); });
    DEFAULT_ORDER.forEach((id) => { if (!out.includes(id)) out.push(id); });
    return out;
  }

  saveOrder() {
    setRaw(ORDER_KEY, JSON.stringify(this.order));
  }

  layout() {
    // 与微信右上角胶囊按钮同一水平线。
    this.titleY = HEADER.TITLE_Y;
    this.gearRect = { x: W - 16 - fabKit.SIZE, y: H - SAFE_BOTTOM - 16 - fabKit.SIZE, w: fabKit.SIZE, h: fabKit.SIZE };
    // 成就按钮：齿轮左边一格
    this.achvRect = { x: this.gearRect.x - 12 - fabKit.SIZE, y: this.gearRect.y, w: fabKit.SIZE, h: fabKit.SIZE };
    // 每日挑战按钮：成就按钮左边一格
    this.dailyRect = { x: this.achvRect.x - 12 - fabKit.SIZE, y: this.gearRect.y, w: fabKit.SIZE, h: fabKit.SIZE };
    // ---- 版式：页眉 / 每日挑战卡 / 5×5 索引网格（固定位置，比「卡片平铺」更像一本目录）
    const pad = 16;
    const heroH = Math.max(62, Math.min(78, Math.round(H * 0.095)));
    // 页眉必须**整个落在微信胶囊按钮下方**：胶囊那一行（HEADER.TITLE_Y）右边是 ●●●◉，
    // 标题行贴着它会压在一起（玩家截图里就是这里）。留 10px 呼吸位。
    this.mastheadY = Math.round(HEADER.TOP + HEADER.HEIGHT + 10 + 12);
    this.mastheadRect = { x: pad, y: this.mastheadY - 12, w: W - pad * 2, h: 24 };
    this.heroRect = { x: pad, y: this.mastheadY + 18, w: W - pad * 2, h: heroH };
    const gridTop = this.heroRect.y + heroH + 12;
    const gridBottom = this.gearRect.y - 10;
    const cols = 5;
    const rows = 5;
    const cellW = (W - pad * 2) / cols;
    // 单元格高度夹在 52~92 之间，剩余空间上下均分（大屏不稀稀拉拉）
    const cellH = Math.max(52, Math.min(92, (gridBottom - gridTop) / rows));
    const gridH = cellH * rows;
    const gy = Math.max(gridTop, gridTop + (gridBottom - gridTop - gridH) / 2);
    this.grid = { x: pad, y: gy, w: W - pad * 2, h: gridH, cellW, cellH, cols, rows };
    const names = {
      click: ['home.clickTitle', 'click'], match: ['home.matchTitle', 'match'],
      point24: ['home.point24Title', 'point24'], guess: ['home.guessTitle', 'guess'],
      detective: ['home.detectiveTitle', 'detective'], hunter: ['home.hunterTitle', 'hunter'],
      master: ['home.masterTitle', 'master'],
      g2048: ['home.g2048Title', 'g2048'], three: ['home.threeTitle', 'three'],
      snake: ['home.snakeTitle', 'snake'], link: ['home.linkTitle', 'link'],
      puzzle: ['home.puzzleTitle', 'puzzle'], mirror: ['home.mirrorTitle', 'mirror'], down: ['home.downTitle', 'down'],
      crush: ['home.crushTitle', 'crush'], sudoku: ['home.sudokuTitle', 'sudoku'],
      sort: ['home.sortTitle', 'sort'], slide: ['home.slideTitle', 'slide'],
      ttt: ['home.tttTitle', 'ttt'], combo: ['home.comboTitle', 'combo'],
      solo: ['home.soloTitle', 'solo'],
      logicpuzzle: ['home.logicpuzzleTitle', 'tangram'],
      quesheng: ['home.queshengTitle', 'quesheng'],
      legend: ['home.legendTitle', 'legend'], gambler: ['home.gamblerTitle', 'gambler'],
    };
    const accents = {
      click: 'logic', match: 'memory', point24: 'number', guess: 'number',
      detective: 'memory', hunter: 'memory', master: 'memory',
      g2048: 'number', three: 'number', snake: 'action', link: 'logic',
      puzzle: 'logic', mirror: 'memory', down: 'action',
      crush: 'memory', sudoku: 'number', sort: 'logic', slide: 'action',
      ttt: 'logic', combo: 'card', solo: 'card', logicpuzzle: 'logic',
      quesheng: 'card', legend: 'card', gambler: 'card',
    };
    this.hexes = [];
    this.order.forEach((id, i) => {
      if (!names[id]) return;
      const col = i % cols;
      const row = Math.floor(i / cols);
      const x = this.grid.x + col * cellW;
      const y = this.grid.y + row * cellH;
      this.hexes.push({
        id, x, y, w: cellW, h: cellH,
        cx: x + cellW / 2, cy: y + cellH / 2,
        index: i + 1,
        // 始终使用完整名称；拖拽重排 / 切语言都走同一份 title，不能一套短名一套全名。
        title: t(names[id][0]),
        kind: names[id][1], accent: accents[id] || 'logic',
      });
    });
  }

  update(dt) {
    this.now = Date.now();
    this.bg.update(dt);
    const step = Math.min(50, dt || 16);
    // 与 web 的 clip-path 0.6s 对齐：展开 600ms、收拢 480ms
    if (this.settingsOpen) this.settingsAnim = Math.min(1, this.settingsAnim + step / 600);
    else if (this.settingsAnim > 0) this.settingsAnim = Math.max(0, this.settingsAnim - step / 480);
    if (this.achvOpen) this.achvAnim = Math.min(1, this.achvAnim + step / 600);
    else if (this.achvAnim > 0) this.achvAnim = Math.max(0, this.achvAnim - step / 480);
    if (this.dailyOpen) this.dailyAnim = Math.min(1, this.dailyAnim + step / 600);
    else if (this.dailyAnim > 0) this.dailyAnim = Math.max(0, this.dailyAnim - step / 480);
    if (this.achvAnim > 0) this.achvPage.update(step);
    // 新达成的成就：打开面板时自动滚到那张卡（缓动 520ms，用户一动手就取消）
    if (this.achvScrollAnim) {
      const a = this.achvScrollAnim;
      const now = Date.now();
      const t = Math.max(0, Math.min(1, (now - a.at) / a.dur));
      const e = 1 - Math.pow(1 - t, 3);
      this.achvScroll = a.from + (a.to - a.from) * e;
      if (t >= 1) this.achvScrollAnim = null;
    }
    if (!this.achvDrag && !this.achvCard && Math.abs(this.achvVel) > 0.2) {
      // 甩动惯性：松手后继续滑、按 0.94/帧 衰减，撞到两端就停
      const max = this.achvPage.maxScroll();
      const k = step / 16.67;
      let next = this.achvScroll + this.achvVel * k;
      if (next <= 0) {
        next = 0;
        this.achvVel = 0;
      } else if (next >= max) {
        next = max;
        this.achvVel = 0;
      } else {
        this.achvVel *= Math.pow(0.94, k);
      }
      this.achvScroll = next;
    }
    if (this.achvCard) {
      // 拖着卡走到列表上下边缘时自动滚动，长列表也能一步拖到底
      const top = this.achvPage.headerH;
      const bottom = H - SAFE_BOTTOM;
      const edge = 52;
      let next = this.achvScroll;
      if (this.achvCard.fingerY < top + edge) next -= 7;
      else if (this.achvCard.fingerY > bottom - edge) next += 7;
      if (next !== this.achvScroll) {
        this.achvScroll = Math.min(this.achvPage.maxScroll(), Math.max(0, next));
      }
    }
  }

  render(c) {
    if (this.panelActive()) this.secretTaps = 0;
    const T = theme.tokens;
    c.fillStyle = T.bg;
    c.fillRect(0, 0, W, H);
    this.bg.draw(c, theme.dark);
    // 首页本体始终先画：面板圆形展开时要能逐渐盖住它，而不是先整屏清空。
    if (!this.panelCovered()) {
      const C = stickers();
      const pad = 16;
      const title = t('home.homeTitle');
      const titleW = D.measure(c, title, 17, 'bold', undefined, true);
      D.text(c, title, pad, this.mastheadY, {
        size: 17, weight: 'bold', color: C.ink, fixed: true,
      });
      D.fillRoundRect(c, pad, this.mastheadY + 11, Math.min(72, titleW * 0.52), 4, 2, C.gold);
      stickerSparkle(c, Math.min(pad + titleW + 8, W - 96), this.mastheadY - 2, 4, C.coral);
      if (!this.panelActive()) {
        this.addButton('home-title-egg', pad - 6, this.mastheadY - 14, Math.min(titleW + 12, W * 0.56), 28,
          () => this.tapSecretTitle());
      }
      let played = 0;
      this.hexes.forEach((h) => { if (achv.playsOf(h.id) > 0) played += 1; });
      const streak = daily.bestStreak();
      const stat = t('home.playCount').replace('{a}', String(played)).replace('{b}', String(this.hexes.length))
        + (streak > 0 ? '  ·  ' + t('home.heroStat').replace('{a}', String(streak))
          .replace('{b}', String(daily.completedTotal())) : '');
      const statW = D.measure(c, stat, 9.5, 'bold', undefined, true) + 16;
      const sx = W - pad - statW;
      stickerCard(c, sx, this.mastheadY - 10, statW, 21, 10, C.card, C, { shadow: 1.5, border: 1.2 });
      D.text(c, stat, W - pad - 8, this.mastheadY, {
        size: 9.5, weight: 'bold', color: C.muted, align: 'right', fixed: true,
      });
      c.save();
      c.fillStyle = C.border;
      c.globalAlpha = 0.4;
      for (let dx = pad + 2; dx < W - pad; dx += 9) {
        D.circle(c, dx, Math.round(this.mastheadY) + 14, 1.1, C.border);
      }
      c.restore();
      // 面板动画期间仍然画首页内容，但不注册首页按钮，避免点到盖在下面的格子。
      this.drawHero(c);
      this.drawGridRules(c);
      this.hexes.forEach((item) => {
        if (this.drag && this.drag.id === item.id) return;
        this.drawTile(c, item, item.cx, item.cy, false);
      });
      if (this.drag) {
        const item = this.hexes.find(h => h.id === this.drag.id);
        if (item) this.drawTile(c, item, this.drag.x, this.drag.y, true, 1.08);
      }
    }
    if (this.dailyAnim > 0) this.drawDaily(c);
    else if (this.achvAnim > 0) this.drawAchv(c);
    else if (this.settingsAnim > 0) this.drawSettings(c);
    else if (!this.settingsOpen && !this.achvOpen && !this.dailyOpen) {
      this.drawDailyButton(c);
      this.drawAchvButton(c);
      this.drawSettingsButton(c);
    }
  }

  // 彩蛋：首页标题连续点 5 次，打开已隐藏的扑克英雄。超时或其他操作不清零，
  // 只靠每次点击的间隔判断「连续」，避免玩家点得稍慢就被吞。
  tapSecretTitle() {
    const now = Date.now();
    if (now - this.secretAt > 1100) this.secretTaps = 0;
    this.secretAt = now;
    this.secretTaps += 1;
    if (this.secretTaps < 5) return;
    this.secretTaps = 0;
    this.secretAt = 0;
    this.app.openGame('poker', { x: W / 2, y: this.mastheadY });
  }

  // 面板完全展开后整屏已被不透明面板盖住，可以停画首页；展开 / 收起过程中仍要画。
  panelCovered() {
    return (this.dailyOpen && this.dailyAnim >= 0.995)
      || (this.achvOpen && this.achvAnim >= 0.995)
      || (this.settingsOpen && this.settingsAnim >= 0.995);
  }

  // 面板展开 / 收起期间：首页继续作为底图，但首页按钮全部失效。
  panelActive() {
    return !!(this.dailyOpen || this.achvOpen || this.settingsOpen
      || this.dailyAnim > 0 || this.achvAnim > 0 || this.settingsAnim > 0);
  }

  onTheme() {
    this.layout();
  }

  // ---------- 长按拖动排序 ----------
  // 命中：网格里每个条目就是一个矩形单元格（和绘制完全一致，不用再估算外接框）
  hexAt(x, y) {
    for (let i = this.hexes.length - 1; i >= 0; i--) {
      const item = this.hexes[i];
      if (x >= item.x && x <= item.x + item.w && y >= item.y && y <= item.y + item.h) return item;
    }
    return null;
  }

  startDrag() {
    if (!this.press) return;
    const item = this.hexes.find(h => h.id === this.press.id);
    if (!item) return;
    this.drag = {
      id: this.press.id,
      x: item.cx, y: item.cy,
      ox: item.cx, oy: item.cy,
      startX: this.press.x, startY: this.press.y,
    };
    this.suppressOpen = true;
    if (wx.vibrateShort) wx.vibrateShort({ type: 'light' });
  }

  onTouchStart(p) {
    if (!p) return;
    if (this.dailyOpen) {
      this.dailySwipe = { x: p.x, y: p.y, active: false };
      return;
    }
    if (this.achvOpen) {
      this.achvScrollAnim = null;
      this.achvVel = 0;
      this.achvTrack.length = 0;
      const index = this.achvPage.hitIndex(p.y, this.achvScroll);
      this.achvPress = { x: p.x, y: p.y, index };
      this.achvDrag = { y: p.y, scroll: this.achvScroll || 0 };
      if (this.achvPressTimer) clearTimeout(this.achvPressTimer);
      this.achvPressTimer = null;
      if (index >= 0) {
        // 长按 260ms 拿起卡片（和首页蜂窝长按拖动同一套节奏）
        this.achvPressTimer = setTimeout(() => {
          this.achvPressTimer = null;
          const press = this.achvPress;
          if (!press || press.index !== index) return;
          const card = this.achvPage.cardList(this.achvScroll).find((c) => c.index === index);
          if (!card) return;
          this.achvCard = { index, grabDy: press.y - card.y, fingerY: press.y };
          this.achvDrag = null;
          if (wx.vibrateShort) wx.vibrateShort({ type: 'light' });
        }, 260);
      }
      return;
    }
    if (this.settingsOpen) {
      // 设置面板内容比屏幕高时可以拖动滚动；拖过 6px 就不再触发点击
      this.settingsDrag = { y: p.y, scroll: this.settingsScroll || 0 };
      return;
    }
    const item = this.hexAt(p.x, p.y);
    if (!item) return;
    this.suppressOpen = false;
    this.press = { id: item.id, x: p.x, y: p.y };
    if (this.pressTimer) clearTimeout(this.pressTimer);
    this.pressTimer = setTimeout(() => { this.pressTimer = null; this.startDrag(); }, 260);
  }

  onTouchMove(p) {
    if (!p) return;
    if (this.dailySwipe) {
      const dx = p.x - this.dailySwipe.x;
      const dy = p.y - this.dailySwipe.y;
      if (!this.dailySwipe.active && Math.abs(dx) > 12 && Math.abs(dx) > Math.abs(dy)) {
        this.dailySwipe.active = true;
      }
      if (this.dailySwipe.active) this.dailySwipe.lastX = p.x;
      return;
    }
    if (this.achvCard) {
      this.achvCard.fingerY = p.y;
      const target = this.achvPage.hitIndex(p.y, this.achvScroll);
      if (target >= 0 && target !== this.achvCard.index) {
        if (this.achvPage.moveItem(this.achvCard.index, target)) this.achvCard.index = target;
      }
      return;
    }
    if (this.achvDrag) {
      // 手指移动超过 8px 就取消长按（想滚动而不是拖卡）
      if (this.achvPress && this.achvPressTimer
        && Math.abs(p.y - this.achvPress.y) > 8) {
        clearTimeout(this.achvPressTimer);
        this.achvPressTimer = null;
        this.achvPress = null;
      }
      const max = this.achvPage.maxScroll();
      this.achvScroll = Math.min(max, Math.max(0, this.achvDrag.scroll - (p.y - this.achvDrag.y)));
      // 记录最近几次位移，松手时用来算甩动速度
      this.achvTrack.push({ s: this.achvScroll, t: Date.now() });
      if (this.achvTrack.length > 6) this.achvTrack.shift();
      return;
    }
    if (this.settingsDrag) {
      const L = this.settingsLayout();
      const maxScroll = Math.max(0, L.contentH - H);
      this.settingsScroll = Math.min(maxScroll, Math.max(0, this.settingsDrag.scroll - (p.y - this.settingsDrag.y)));
      return;
    }
    if (!this.drag) {
      if (this.press) {
        const dx = p.x - this.press.x;
        const dy = p.y - this.press.y;
        if (dx * dx + dy * dy > 144) {
          if (this.pressTimer) clearTimeout(this.pressTimer);
          this.pressTimer = null;
          this.press = null;
        }
      }
      return;
    }
    this.drag.x = this.drag.ox + (p.x - this.drag.startX);
    this.drag.y = this.drag.oy + (p.y - this.drag.startY);
    const target = this.hexAt(p.x, p.y);
    if (!target || target.id === this.drag.id) return;
    const from = this.order.indexOf(this.drag.id);
    const to = this.order.indexOf(target.id);
    if (from < 0 || to < 0) return;
    const arr = this.order.slice();
    [arr[from], arr[to]] = [arr[to], arr[from]];
    this.order = arr;
    this.saveOrder();
    this.layout();
  }

  onTouchEnd() {
    if (this.dailySwipe) {
      const swipe = this.dailySwipe;
      this.dailySwipe = null;
      const dx = (swipe.lastX == null ? swipe.x : swipe.lastX) - swipe.x;
      if (swipe.active && Math.abs(dx) > 44) this.shiftDailyMonth(dx > 0 ? -1 : 1);
      return;
    }
    if (this.achvPressTimer) {
      clearTimeout(this.achvPressTimer);
      this.achvPressTimer = null;
    }
    this.achvPress = null;
    if (this.achvCard) {
      this.achvCard = null;
      achv.saveOrder(this.achvPage.data.games.map((g) => g.id));
      return;
    }
    if (this.achvDrag) {
      this.achvDrag = null;
      const tr = this.achvTrack;
      if (tr.length >= 2) {
        const first = tr[0];
        const last = tr[tr.length - 1];
        const dt = Math.max(16, last.t - first.t);
        const v = ((last.s - first.s) / dt) * 16.67;
        this.achvVel = Math.abs(v) > 1.2 ? Math.max(-45, Math.min(45, v)) : 0;
      } else {
        this.achvVel = 0;
      }
      this.achvTrack.length = 0;
      return;
    }
    if (this.settingsDrag) {
      this.settingsDrag = null;
      return;
    }
    if (this.pressTimer) clearTimeout(this.pressTimer);
    this.pressTimer = null;
    this.press = null;
    if (this.drag) {
      this.drag = null;
      this.saveOrder();
      setTimeout(() => { this.suppressOpen = false; }, 400);
    }
  }

  onTouchCancel() {
    if (this.pressTimer) clearTimeout(this.pressTimer);
    this.pressTimer = null;
    this.press = null;
    this.drag = null;
  }

  onHide() {
    if (this.pressTimer) clearTimeout(this.pressTimer);
    this.pressTimer = null;
    this.press = null;
    this.drag = null;
  }

  entryAnim(id) {
    if (!this.enterStart) return null;
    const elapsed = this.now - this.enterStart;
    const h = entryHash(id);
    const delay = 350 + (h % 400);
    const dur = 520 + (h % 160);
    const p = (elapsed - delay) / dur;
    if (p <= 0) return { scale: 0.82, alpha: 0, skip: true };
    if (p >= 1) return null;
    let scale;
    let alpha = 1;
    if (p < 0.55) {
      const t = p / 0.55;
      const e = 1 - Math.pow(1 - t, 2);
      scale = 0.82 + 0.27 * e;
      alpha = t;
    } else if (p < 0.78) {
      const t = (p - 0.55) / 0.23;
      scale = 1.09 - 0.12 * t;
    } else {
      const t = (p - 0.78) / 0.22;
      scale = 0.97 + 0.03 * t;
    }
    return { scale, alpha };
  }

  // 目录式单元格：序号 + 图标 + 名称 + 分类色条（不画卡片底，靠发丝分割线分区）
  drawTile(c, item, cx, cy, ghost, scale) {
    const T = theme.tokens;
    const C = stickers();
    const anim = ghost ? null : this.entryAnim(item.id);
    if (anim && anim.skip) {
      if (!this.panelActive()) {
        this.addButton(item.id + '-game', item.x, item.y, item.w, item.h, () => {
          if (this.suppressOpen) { this.suppressOpen = false; return; }
          this.app.openGame(item.id, { x: cx, y: cy });
        });
      }
      return;
    }
    const accents = {
      logic: C.green, number: '#3B78B8', memory: '#8064C7',
      action: C.coral, card: '#B7802A',
    };
    const fills = {
      logic: C.sky, number: C.lemon, memory: C.pink,
      action: C.mint, card: C.lilac,
    };
    const accent = accents[item.accent] || accents.logic;
    const fill = ghost ? C.cream : (fills[item.accent] || fills.logic);
    const w = item.w;
    const h = item.h;
    const k = scale || 1;
    const cw = w - 8;
    const ch = h - 8;
    const baseX = cx - cw / 2;
    const baseY = cy - ch / 2;
    c.save();
    if (anim) {
      c.globalAlpha = anim.alpha;
      c.translate(cx, cy);
      c.scale(anim.scale, anim.scale);
      c.translate(-cx, -cy);
    }
    if (ghost) {
      c.save();
      c.globalAlpha = 0.96;
      c.shadowColor = 'rgba(0,0,0,0.18)';
      c.shadowBlur = 20;
      c.shadowOffsetY = 8;
      D.roundRect(c, baseX, baseY, cw, ch, 12);
      c.fillStyle = fill;
      c.fill();
      c.restore();
    } else {
      D.fillRoundRect(c, baseX + 1, baseY + 3, cw, ch, 12, C.shadow);
      D.fillRoundRect(c, baseX, baseY, cw, ch, 12, fill);
    }
    D.strokeRoundRect(c, baseX + 1, baseY + 1, cw - 2, ch - 2, 12, C.border, 1.8);
    c.save();
    c.globalAlpha = ghost ? 0.2 : 0.5;
    D.fillRoundRect(c, baseX + 7, baseY + 5, cw - 14, 5, 3, C.white);
    c.restore();
    D.text(c, (item.index < 10 ? '0' : '') + item.index, baseX + 7, baseY + 13, {
      size: 8.5, weight: 'bold', color: C.muted,
    });
    const ICON_SCALE = { g2048: 1.2, three: 1.5 };
    const iconSize = Math.min(27 * k * (ICON_SCALE[item.id] || 1), cw * 0.5);
    const iy = baseY + ch * 0.43;
    const glyphs = {
      click: 'idea', match: 'bulb', point24: 'calculator', guess: 'counter',
      detective: 'incognito', hunter: 'target', master: 'layers',
      g2048: 'numeric', three: 'numeric-3', snake: 'snake', link: 'link',
      puzzle: 'puzzle', mirror: 'mirror', down: 'down',
      crush: 'crush', sudoku: 'sudoku', sort: 'sort', slide: 'slide',
      ttt: 'ttt', poker: 'mode-poker', solo: 'mode-mahjong',
      combo: 'alchemy', tangram: 'tangram', quesheng: 'quesheng', legend: 'legend', gambler: 'gambler',
    };
    const fallbacks = {
      click: '💡', match: '💡', point24: '🧮', guess: '1A2B',
      detective: '🕵', hunter: '🎯', master: '🧩',
      g2048: '2048', three: '3', snake: '🐍', link: '🔗',
      puzzle: '🧩', mirror: '🪞', down: '⬇️',
      crush: '😄', sudoku: '数', sort: '🧃', slide: '↔',
      ttt: '#', poker: '🃏', solo: '🀄',
      combo: '⚗', tangram: '🧩', quesheng: '🀄', legend: '🀄', gambler: '🀄',
    };
    if (!icons.draw(c, glyphs[item.kind], baseX + cw / 2, iy, iconSize, accent)) {
      let fallbackSize = Math.round(iconSize * 0.74);
      if (fallbacks[item.kind] === '1A2B') fallbackSize = 10;
      if (item.id === 'g2048') fallbackSize = Math.min(15, cw * 0.28);
      if (item.id === 'three') fallbackSize = Math.min(22, cw * 0.44);
      D.text(c, fallbacks[item.kind], baseX + cw / 2, iy, {
        size: fallbackSize,
        weight: 'bold', color: accent, align: 'center',
        family: '"Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif',
      });
    }
    let nameSize = cw < 58 ? 9.5 : 10.5;
    while (nameSize > 6.5 && D.measure(c, item.title, nameSize, 'bold') > cw - 8) nameSize -= 0.5;
    D.text(c, item.title, baseX + cw / 2, baseY + ch * 0.76, {
      size: nameSize, weight: 'bold', color: C.ink, align: 'center',
    });
    const barW = Math.min(16, cw * 0.3);
    D.fillRoundRect(c, baseX + cw / 2 - barW / 2, baseY + ch * 0.76 + 7.5, barW, 2, 1, accent);
    c.restore();
    if (ghost || this.panelActive()) return;
    this.addButton(item.id + '-game', item.x, item.y, item.w, item.h, () => {
      if (this.suppressOpen) { this.suppressOpen = false; return; }
      this.app.openGame(item.id, { x: cx, y: cy });
    });
  }

  // 每日挑战卡（页眉下方）：今天玩什么 + 连签进度，一眼看到、一点直达
  drawHero(c) {
    const C = stickers();
    const r = this.heroRect;
    const task = daily.todayTask ? daily.todayTask() : null;
    const done = task ? !!task.done : !daily.hasNew();
    stickerCard(c, r.x, r.y, r.w, r.h, 16, C.card, C, { shadow: 4, border: 2.2 });
    c.save();
    c.translate(r.x + 34, r.y + 2);
    c.rotate(-0.13);
    D.fillRoundRect(c, -23, -5, 46, 10, 3, C.tape);
    c.restore();
    const iconCx = r.x + 32;
    const iconCy = r.y + r.h / 2;
    D.fillRoundRect(c, iconCx - 16, iconCy - 16 + 2, 32, 32, 11, C.shadow);
    D.fillRoundRect(c, iconCx - 16, iconCy - 16, 32, 32, 11, C.sky);
    D.strokeRoundRect(c, iconCx - 15, iconCy - 15, 30, 30, 11, C.border, 1.8);
    if (!icons.draw(c, 'calendar', iconCx, iconCy, 19, C.ink)) {
      this.drawCalendarGlyph(c, iconCx, iconCy, 19, C.ink);
    }
    const textX = r.x + 56;
    const pillW = 60;
    const pillH = 24;
    const pillX = r.x + r.w - 12 - pillW;
    const textW = pillX - textX - 10;
    D.text(c, t('dailyTitle'), textX, r.y + r.h * 0.36, {
      size: 13.5, weight: 'bold', color: C.ink,
    });
    const desc = task && task.desc ? task.desc : '';
    let size = 10.5;
    let shown = desc;
    if (shown && D.measure(c, shown, size, 'bold') > textW) {
      while (shown.length > 4 && D.measure(c, shown + '…', size) > textW) shown = shown.slice(0, -1);
      shown += '…';
    }
    D.text(c, shown, textX, r.y + r.h * 0.68, { size, color: C.muted });
    D.fillRoundRect(c, pillX + 1, iconCy - pillH / 2 + 3, pillW, pillH, pillH / 2, C.shadow);
    D.fillRoundRect(c, pillX, iconCy - pillH / 2, pillW, pillH, pillH / 2, done ? C.mint : C.lemon);
    D.strokeRoundRect(c, pillX + 1, iconCy - pillH / 2 + 1, pillW - 2, pillH - 2, pillH / 2, C.border, 1.8);
    D.text(c, done ? t('home.heroDone') : t('home.heroGo'), pillX + pillW / 2, iconCy, {
      size: 11, weight: 'bold', color: C.ink, align: 'center',
    });
    if (this.panelActive()) return;
    this.addButton('home-hero', r.x, r.y, r.w, r.h, () => this.openDaily());
    const taskGame = task && task.game && task.game !== '*' ? task.game : null;
    this.addButton('home-hero-go', pillX, iconCy - pillH / 2, pillW, pillH, () => {
      if (!done && taskGame) {
        this.app.openGame(taskGame, { x: pillX + pillW / 2, y: iconCy });
        return;
      }
      this.openDaily();
    });
  }

  // 发丝分割线：把 5×5 网格画成一张表，而不是 25 张浮在空中的卡
  drawGridRules(c) { /* 贴纸卡片之间留白即可，不再画目录分割线。 */ }

  getGameOrigin(id) {
    const item = this.hexes.find(h => h.id === id);
    return item ? { x: item.cx, y: item.cy } : { x: W / 2, y: H / 2 };
  }

  refreshLabels() {
    this.hexes.forEach((item) => {
      if (item.id === 'click') item.title = t('home.clickTitle');
      if (item.id === 'match') item.title = t('home.matchTitle');
      if (item.id === 'point24') item.title = t('home.point24Title');
      if (item.id === 'guess') item.title = t('home.guessTitle');
      if (item.id === 'detective') item.title = t('home.detectiveTitle');
      if (item.id === 'hunter') item.title = t('home.hunterTitle');
      if (item.id === 'master') item.title = t('home.masterTitle');
      if (item.id === 'g2048') item.title = t('home.g2048Title');
      if (item.id === 'three') item.title = t('home.threeTitle');
      if (item.id === 'snake') item.title = t('home.snakeTitle');
      if (item.id === 'link') item.title = t('home.linkTitle');
      if (item.id === 'puzzle') item.title = t('home.puzzleTitle');
      if (item.id === 'mirror') item.title = t('home.mirrorTitle');
      if (item.id === 'down') item.title = t('home.downTitle');
      if (item.id === 'crush') item.title = t('home.crushTitle');
      if (item.id === 'sudoku') item.title = t('home.sudokuTitle');
      if (item.id === 'sort') item.title = t('home.sortTitle');
      if (item.id === 'slide') item.title = t('home.slideTitle');
      if (item.id === 'ttt') item.title = t('home.tttTitle');
      if (item.id === 'poker') item.title = t('home.pokerTitle');
      if (item.id === 'combo') item.title = t('home.comboTitle');
      if (item.id === 'solo') item.title = t('home.soloTitle');
      if (item.id === 'logicpuzzle') item.title = t('home.logicpuzzleTitle');
      if (item.id === 'quesheng') item.title = t('home.queshengTitle');
      if (item.id === 'legend') item.title = t('home.legendTitle');
      if (item.id === 'gambler') item.title = t('home.gamblerTitle');
    });
  }

  // ---------- 成就 ----------

  openAchv() {
    // 取走「最新达成」：取走即清空 + 标记已看过，所以这个动画每次解锁只播一次
    const newest = achv.takeNewest();
    this.achvPage.setData(achv.pageData());
    this.achvOpen = true;
    this.achvAnim = 0;
    this.achvScroll = 0;
    this.achvScrollAnim = null;
    // 没有新解锁就清掉上次的高亮（保证动画只在「刚达成」的那次打开时播）
    this.achvPage.startSpot(newest && newest.key ? newest.key : null);
    if (newest && newest.key) {
      // 滚到那张卡（中心落在可视区偏上）
      const to = this.achvPage.focusNew(newest.key);
      if (to > 0.5) {
        // 等圆形展开一点再滚，不然会跟展开动画抢视线
        this.achvScrollAnim = { from: 0, to, at: Date.now() + 280, dur: 520 };
      }
    }
    this.achvDrag = null;
    this.achvCard = null;
    this.achvPress = null;
    this.achvVel = 0;
    this.achvTrack.length = 0;
  }

  // 手绘奖杯：icon font 里没有 trophy，索性画一个（杯身 + 双耳 + 底座）
  drawTrophy(c, cx, cy, size, color) {
    const s = size;
    c.save();
    c.fillStyle = color;
    c.beginPath();
    c.moveTo(cx - s * 0.42, cy - s * 0.46);
    c.lineTo(cx + s * 0.42, cy - s * 0.46);
    c.lineTo(cx + s * 0.42, cy - s * 0.16);
    c.quadraticCurveTo(cx + s * 0.42, cy + s * 0.06, cx, cy + s * 0.06);
    c.quadraticCurveTo(cx - s * 0.42, cy + s * 0.06, cx - s * 0.42, cy - s * 0.16);
    c.closePath();
    c.fill();
    // 双耳
    c.lineWidth = Math.max(1.4, s * 0.09);
    c.strokeStyle = color;
    c.beginPath();
    c.arc(cx - s * 0.5, cy - s * 0.28, s * 0.16, Math.PI * 0.55, Math.PI * 1.55);
    c.stroke();
    c.beginPath();
    c.arc(cx + s * 0.5, cy - s * 0.28, s * 0.16, Math.PI * 1.45, Math.PI * 0.45);
    c.stroke();
    // 杯柄 + 底座
    c.fillRect(cx - s * 0.07, cy + s * 0.04, s * 0.14, s * 0.2);
    c.beginPath();
    c.moveTo(cx - s * 0.3, cy + s * 0.42);
    c.quadraticCurveTo(cx - s * 0.3, cy + s * 0.26, cx, cy + s * 0.26);
    c.quadraticCurveTo(cx + s * 0.3, cy + s * 0.26, cx + s * 0.3, cy + s * 0.42);
    c.closePath();
    c.fill();
    c.restore();
  }

  // 设置 / 成就面板是否开着（App 的边缘手势用它判断该不该拦手）
  overlayOpen() {
    return !!this.settingsOpen || !!this.achvOpen || !!this.dailyOpen;
  }

  // 从屏幕边缘内滑关闭面板（和点 ✕ / 遮罩同一套收起动画）
  closeOverlay() {
    if (this.dailyOpen) {
      this.dailyOpen = false;
      return true;
    }
    if (this.achvOpen) {
      this.achvOpen = false;
      return true;
    }
    if (this.settingsOpen) {
      this.settingsOpen = false;
      return true;
    }
    return false;
  }

  drawStickerFab(c, r, fill, iconKey, fallback, id, onTap, opts) {
    const C = stickers();
    const o = opts || {};
    const cx = r.x + r.w / 2;
    const cy = r.y + r.h / 2;
    D.circle(c, cx + 1, cy + 3, r.w / 2, C.shadow);
    D.circle(c, cx, cy, r.w / 2, fill);
    c.save();
    c.strokeStyle = C.border;
    c.lineWidth = 2;
    c.beginPath();
    c.arc(cx, cy, r.w / 2 - 1, 0, Math.PI * 2);
    c.stroke();
    c.restore();
    if (o.progress > 0) {
      c.save();
      c.strokeStyle = C.green;
      c.lineWidth = 2.6;
      c.lineCap = 'round';
      c.beginPath();
      c.arc(cx, cy, r.w / 2 - 1, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, o.progress));
      c.stroke();
      c.restore();
    }
    let drawn = false;
    if (iconKey === 'trophy') drawn = icons.draw(c, 'trophy', cx, cy - 1, 21, C.ink);
    else if (iconKey === 'calendar') drawn = icons.draw(c, 'calendar', cx, cy - 1, 21, C.ink);
    else drawn = icons.draw(c, iconKey, cx, cy - 1, 21, C.ink);
    if (!drawn) {
      if (iconKey === 'trophy') this.drawTrophy(c, cx, cy - 1, 21, C.ink);
      else if (iconKey === 'calendar') this.drawCalendarGlyph(c, cx, cy - 1, 21, C.ink);
      else D.text(c, fallback, cx, cy, { size: 20, weight: 'bold', color: C.ink, align: 'center' });
    }
    if (o.dot) D.circle(c, cx + r.w * 0.34, cy - r.h * 0.34, 4.2, C.coral);
    this.addButton(id, r.x, r.y, r.w, r.h, onTap);
  }

  drawAchvButton(c) {
    const C = stickers();
    const unlocked = achv.unlockedCount();
    const total = Math.max(1, achv.totalCount());
    this.drawStickerFab(c, this.achvRect, C.lemon, 'trophy', '🏆', 'achv', () => this.openAchv(), {
      progress: unlocked / total,
      dot: achv.hasNew(),
    });
  }

  drawAchv(c) {
    const anim = this.achvAnim;
    const ease = anim < 0.5 ? 2 * anim * anim : 1 - Math.pow(-2 * anim + 2, 2) / 2;
    const page = this.achvPage;
    const r = this.achvRect;
    const cx = r.x + r.w / 2;
    const cy = r.y + r.h / 2;
    const maxR = Math.max(
      Math.hypot(cx, cy), Math.hypot(W - cx, cy),
      Math.hypot(cx, H - cy), Math.hypot(W - cx, H - cy),
    );
    const maxScroll = page.maxScroll();
    const scroll = Math.min(Math.max(0, this.achvScroll || 0), maxScroll);
    this.achvScroll = scroll;
    const open = ease >= 0.995;

    if (open) {
      // 遮罩先注册（后注册优先），否则会把关闭按钮压掉
      this.addButton('achv-mask', 0, 0, W, H, () => { this.achvOpen = false; });
      page.draw(c, {
        ease,
          scroll,
        interactive: true,
        scrolling: !!this.achvDrag || !!this.achvCard || Math.abs(this.achvVel) > 0.2,
        drag: this.achvCard
          ? { index: this.achvCard.index, top: this.achvCard.fingerY - this.achvCard.grabDy }
          : null,
      });
    } else {
      c.save();
      c.beginPath();
      c.arc(cx, cy, Math.max(0.1, maxR * ease), 0, Math.PI * 2);
      c.clip();
      // 底色跟着圆形一起长（不透明），只有内容晚一点淡入 —— 和设置面板完全同一套
      page.draw(c, {
        ease,
          scroll: 0,   // 展开过程中不跟滚动偏移，落定后才用真实 scroll
        interactive: false,
        bgAlpha: 1,
        contentAlpha: Math.min(1, Math.max(0, (ease - 0.18) / 0.5)),
      });
      c.restore();
    }

    // 关闭按钮：画在「设置齿轮」那一格（右下角），不是成就 FAB 的位置
    const g = this.gearRect;
    const gx = g.x + g.w / 2;
    const gy = g.y + g.h / 2;
    const closeAlpha = Math.min(1, Math.max(0, (ease - 0.45) / 0.4));
    const CC = stickers();
    c.save();
    c.globalAlpha = closeAlpha;
    D.circle(c, gx + 1, gy + 3, g.w / 2, CC.shadow);
    D.circle(c, gx, gy, g.w / 2, CC.lemon);
    c.strokeStyle = CC.border;
    c.lineWidth = 2;
    c.beginPath();
    c.arc(gx, gy, g.w / 2 - 1, 0, Math.PI * 2);
    c.stroke();
    if (!icons.draw(c, 'close', gx, gy, 20, CC.ink)) {
      D.text(c, '×', gx, gy, { size: 20, color: CC.ink, align: 'center' });
    }
    c.restore();
    if (ease > 0.75) {
      this.addButton('achv-close', g.x, g.y, g.w, g.h, () => { this.achvOpen = false; });
    }
  }

  // ---------- 每日挑战 ----------

  openDaily() {
    daily.ensureToday();
    this.dailyYear = new Date().getFullYear();
    this.dailyMonth = new Date().getMonth();
    this.refreshDaily();
    this.dailyOpen = true;
    this.dailyAnim = 0;
    this.dailySwipe = null;
  }

  refreshDaily() {
    this.dailyPage.setData(daily.pageData(this.dailyYear, this.dailyMonth));
  }

  // 切换月份：超出现在（未来）就夹回当前月
  shiftDailyMonth(dir) {
    const now = new Date();
    let y = this.dailyYear;
    let m = this.dailyMonth + dir;
    if (m < 0) {
      m = 11;
      y -= 1;
    } else if (m > 11) {
      m = 0;
      y += 1;
    }
    const isFuture = y > now.getFullYear() || (y === now.getFullYear() && m > now.getMonth());
    if (isFuture) return false;
    const from = this.dailyPage.data && this.dailyPage.data.month ? this.dailyPage.data.month : null;
    this.dailyYear = y;
    this.dailyMonth = m;
    this.dailyPage.setData(daily.pageData(y, m), { slideFrom: from, dir });
    return true;
  }

  // 手绘日历图标（icon font 里没有日历）
  drawCalendarGlyph(c, cx, cy, size, color) {
    const w = size * 0.82;
    const h = size * 0.74;
    c.save();
    c.strokeStyle = color;
    c.fillStyle = color;
    c.lineWidth = Math.max(1.2, size * 0.07);
    D.roundRect(c, cx - w / 2, cy - h / 2 + size * 0.06, w, h, size * 0.14);
    c.stroke();
    c.beginPath();
    c.moveTo(cx - w * 0.28, cy - h / 2);
    c.lineTo(cx - w * 0.28, cy - h / 2 + size * 0.14);
    c.moveTo(cx + w * 0.28, cy - h / 2);
    c.lineTo(cx + w * 0.28, cy - h / 2 + size * 0.14);
    c.stroke();
    c.beginPath();
    c.moveTo(cx - w / 2, cy - h * 0.08);
    c.lineTo(cx + w / 2, cy - h * 0.08);
    c.stroke();
    c.beginPath();
    c.arc(cx - w * 0.22, cy + h * 0.2, size * 0.045, 0, Math.PI * 2);
    c.arc(cx, cy + h * 0.2, size * 0.045, 0, Math.PI * 2);
    c.arc(cx + w * 0.22, cy + h * 0.2, size * 0.045, 0, Math.PI * 2);
    c.fill();
    c.restore();
  }

  drawDailyButton(c) {
    const C = stickers();
    const done = !daily.hasNew();
    this.drawStickerFab(c, this.dailyRect, C.sky, 'calendar', '📅', 'daily', () => this.openDaily(), {
      dot: !done,
    });
  }

  drawDaily(c) {
    const anim = this.dailyAnim;
    const ease = anim < 0.5 ? 2 * anim * anim : 1 - Math.pow(-2 * anim + 2, 2) / 2;
    const page = this.dailyPage;
    const r = this.dailyRect;
    const cx = r.x + r.w / 2;
    const cy = r.y + r.h / 2;
    const maxR = Math.max(
      Math.hypot(cx, cy), Math.hypot(W - cx, cy),
      Math.hypot(cx, H - cy), Math.hypot(W - cx, H - cy),
    );
    const open = ease >= 0.995;

    if (open) {
      this.addButton('daily-mask', 0, 0, W, H, () => { this.dailyOpen = false; });
      page.draw(c, { ease, interactive: true });
      // 月份切换按钮：月历卡头部两侧
      if (page.prevHit && page.nextHit) {
        const prev = page.prevHit;
        const next = page.nextHit;
        this.addButton('daily-prev', prev.x, prev.y, prev.w, prev.h, () => this.shiftDailyMonth(-1));
        this.addButton('daily-next', next.x, next.y, next.w, next.h, () => this.shiftDailyMonth(1));
      }
    } else {
      c.save();
      c.beginPath();
      c.arc(cx, cy, Math.max(0.1, maxR * ease), 0, Math.PI * 2);
      c.clip();
      // 与设置 / 成就同一套：圆形里先铺不透明底色，内容再淡入
      page.draw(c, {
        ease,
        interactive: false,
        bgAlpha: 1,
        contentAlpha: Math.min(1, Math.max(0, (ease - 0.18) / 0.5)),
      });
      c.restore();
    }

    // 关闭 ✕：和其它面板一样画在设置齿轮那一格
    const g = this.gearRect;
    const gx = g.x + g.w / 2;
    const gy = g.y + g.h / 2;
    const closeAlpha = Math.min(1, Math.max(0, (ease - 0.45) / 0.4));
    const CC = stickers();
    c.save();
    c.globalAlpha = closeAlpha;
    D.circle(c, gx + 1, gy + 3, g.w / 2, CC.shadow);
    D.circle(c, gx, gy, g.w / 2, CC.lemon);
    c.strokeStyle = CC.border;
    c.lineWidth = 2;
    c.beginPath();
    c.arc(gx, gy, g.w / 2 - 1, 0, Math.PI * 2);
    c.stroke();
    if (!icons.draw(c, 'close', gx, gy, 20, CC.ink)) {
      D.text(c, '×', gx, gy, { size: 20, color: CC.ink, align: 'center' });
    }
    c.restore();
    if (ease > 0.75) {
      this.addButton('daily-close', g.x, g.y, g.w, g.h, () => { this.dailyOpen = false; });
    }
  }

  drawSettingsButton(c) {
    const C = stickers();
    this.drawStickerFab(c, this.gearRect, C.pink, 'settings', '⚙', 'settings', () => {
      this.settingsOpen = true;
      this.settingsAnim = 0;
      this.settingsScroll = 0;
      this.segSlide = {};
    });
  }

  // 设置面板：整屏、标题徽章 + 每组一张卡、卡内是「分段控件 + 绿色滑块」、
  // 开关行用 iOS 风格开关 —— 与 web 的 shared/SettingsSheet.vue 同一套观感。
  // （web 是点击处圆形扩张；canvas 里改成淡入 + 轻微上移，内容布局保持一致。）
  settingsLayout() {
    const pad = 16;
    const blockGap = 12;
    const segPad = 4;
    const segItemH = 40;
    const segH = segItemH + segPad * 2;
    const blockHeadH = 24;        // h3（14px）+ 间距
    const blockPadY = 12;
    const switchRowH = 56;
    const heroH = 38;
    // 设置徽章 / 文字与微信右上角胶囊同一水平线；后续内容整体上移。
    const top = HEADER.TITLE_Y - heroH / 2;
    const blocks = [
      { kind: 'seg', title: t('home.theme'), key: 'theme' },
      { kind: 'seg', title: t('home.language'), key: 'lang' },
      { kind: 'seg', title: t('home.face'), key: 'face' },
      { kind: 'seg', title: t('home.textSize'), key: 'textSize' },
      { kind: 'switch', title: '', key: 'switch' },
    ];
    let y = top;
    const hero = { x: pad, y, w: heroH, h: heroH };
    y += heroH + 12;
    const laid = blocks.map((b) => {
      const h = b.kind === 'seg'
        ? blockPadY * 2 + blockHeadH + segH
        : blockPadY * 2 + switchRowH * 2 + 8;   // 音效 + 震动两行
      const rect = { x: pad, y, w: W - pad * 2, h };
      y += h + blockGap;
      return Object.assign({}, b, { rect });
    });
    const footY = y + 6;
    const contentH = footY + 18 + SAFE_BOTTOM + 12;
    return { pad, segPad, segItemH, segH, blockPadY, blockHeadH, switchRowH, hero, blocks: laid, footY, contentH };
  }

  // 与 web 的 .seg-slider 同一节奏：320ms，cubic-bezier(0.34, 1.25, 0.5, 1)（会轻微过冲，有弹性）

  // 三次贝塞尔求值：给定 x 反解 t，再算 y（浏览器就是这么做 easing 的）
  bezier(t, p1, p2) {
    const u = 1 - t;
    return 3 * u * u * t * p1 + 3 * u * t * t * p2 + t * t * t;
  }

  springEase(t) {
    if (t <= 0) return 0;
    if (t >= 1) return 1;
    // 二分找 x(t) = t 的参数
    let lo = 0;
    let hi = 1;
    let mid = t;
    for (let i = 0; i < 12; i += 1) {
      mid = (lo + hi) / 2;
      const x = this.bezier(mid, 0.34, 0.5);
      if (x < t) lo = mid; else hi = mid;
    }
    return this.bezier(mid, 1.25, 1);
  }

  // 当前视觉上的滑块位置（可能是小数，正在滑动）
  segIndexFloat(key) {
    const slide = this.segSlide[key];
    const now = this.now || Date.now();
    if (!slide) return null;
    const t = Math.min(1, Math.max(0, (now - slide.at) / SEG_SLIDE_MS));
    if (t >= 1) {
      delete this.segSlide[key];
      return slide.to;
    }
    return slide.from + (slide.to - slide.from) * this.springEase(t);
  }

  segIndex(key, itemW, gap) {
    const sliding = this.segIndexFloat(key);
    if (sliding != null) return sliding;
    const meta = this.settingSegOptions(key);
    return Math.max(0, meta.options.findIndex(o => o[0] === meta.current));
  }

  slideSeg(key, value) {
    const meta = this.settingSegOptions(key);
    const to = Math.max(0, meta.options.findIndex(o => o[0] === value));
    if (to < 0) return;
    const sliding = this.segIndexFloat(key);
    const from = sliding != null ? sliding : Math.max(0, meta.options.findIndex(o => o[0] === meta.current));
    if (Math.abs(to - from) < 0.001) return;
    this.segSlide[key] = { from, to, at: Date.now() };
    this.now = this.now || Date.now();
  }

  settingSegOptions(key) {
    if (key === 'theme') {
      return {
        current: theme.mode,
        options: [
          ['system', t('home.followSystem'), 'monitor'],
          ['light', t('home.light'), 'sun'],
          ['dark', t('home.dark'), 'moon'],
        ],
        onPick: (value) => { this.slideSeg('theme', value); theme.setMode(value); },
      };
    }
    if (key === 'lang') {
      return {
        current: i18n.langMode,
        options: [
          ['system', t('home.followSystem'), 'monitor'],
          ['cn', t('home.chinese'), null],
          ['en', t('home.english'), null],
        ],
        onPick: (value) => { this.slideSeg('lang', value); i18n.setLangMode(value); this.refreshLabels(); },
      };
    }
    if (key === 'textSize') {
      return {
        current: textsize.mode,
        options: [
          ['small', t('home.textSmall')],
          ['medium', t('home.textMedium')],
          ['large', t('home.textLarge')],
        ],
        onPick: (value) => {
          this.slideSeg('textSize', value);
          textsize.setMode(value);
          this.layout();
        },
      };
    }
    return {
      current: getRaw('__games_hub__face', 'emoji'),
      options: [
        ['emoji', t('home.faceEmoji'), null],
        ['poker', t('home.facePoker'), null],
        ['mahjong', t('home.faceMahjong'), null],
      ],
      onPick: (value) => { this.slideSeg('face', value); setRaw('__games_hub__face', value); },
    };
  }

  // 设置面板的内容：只画内容（不含展开动画 / 遮罩 / 关闭按钮）。
  // drawSettings 决定直接画到主画布（完全展开）还是画到离屏画布再按圆形裁剪。
  // interactive 为真时才注册按钮 —— 动画过程中不响应点击（和 web 一致）。
  drawSettingsContent(c, opts) {
    const T = theme.tokens;
    const C = stickers();
    const L = opts.L;
    const scroll = opts.scroll || 0;
    const interactive = !!opts.interactive;
    const addBtn = (id, x, y, w, h, onTap) => {
      if (!interactive) return;
      this.addButton(id, x, y - scroll, w, h, onTap);
    };

    // 标题：奶油贴纸徽章 + 「设置」
    const hero = L.hero;
    D.fillRoundRect(c, hero.x + 1, hero.y + 3, hero.w, hero.h, 12, C.shadow);
    D.fillRoundRect(c, hero.x, hero.y, hero.w, hero.h, 12, C.lemon);
    D.strokeRoundRect(c, hero.x + 1, hero.y + 1, hero.w - 2, hero.h - 2, 12, C.border, 2);
    if (!icons.draw(c, 'settings', hero.x + hero.w / 2, hero.y + hero.h / 2, 21, C.ink)) {
      D.text(c, '⚙', hero.x + hero.w / 2, hero.y + hero.h / 2, { size: 20, color: C.ink, align: 'center' });
    }
    D.text(c, t('home.settings'), hero.x + hero.w + 12, hero.y + hero.h / 2 + 1, {
      size: 21, weight: 'bold', color: C.ink,
    });
    D.fillRoundRect(c, hero.x + hero.w + 12, hero.y + hero.h / 2 + 14, 44, 4, 2, C.gold);
    stickerSparkle(c, hero.x + hero.w + 66, hero.y + 8, 4, C.coral);

    // 卡片（含组标题、卡内空白）先注册一个空热区：点它不关闭面板；
    // 只有点卡片之外的空白处才会落到遮罩（关闭）。选项按钮随后注册，仍优先于这里。
    if (interactive) {
      const titleW = D.measure(c, t('home.settings'), 21, 'bold');
      addBtn('settings-hero', hero.x - 6, hero.y - 6, hero.w + 12 + titleW + 12, hero.h + 12, () => {});
      L.blocks.forEach((blk, bi2) => {
        addBtn(`settings-panel-${bi2}`, blk.rect.x, blk.rect.y, blk.rect.w, blk.rect.h, () => {});
      });
    }

    L.blocks.forEach((block, bi) => {
      const r = block.rect;
      stickerCard(c, r.x, r.y, r.w, r.h, 14, C.card, C, { shadow: 4, border: 2 });
      if (block.kind === 'seg') {
        D.text(c, block.title, r.x + 16, r.y + 12 + 7, { size: 14, weight: 'bold', color: C.ink });
        const seg = { x: r.x + 12, y: r.y + 12 + L.blockHeadH, w: r.w - 24, h: L.segH };
        // 分段容器用页面底色（web 的 .seg 也是 --bg-color）
        D.fillRoundRect(c, seg.x, seg.y, seg.w, seg.h, 14, C.cream);
        D.strokeRoundRect(c, seg.x + 1, seg.y + 1, seg.w - 2, seg.h - 2, 14, C.border, 1.5);
        const meta = this.settingSegOptions(block.key);
        const n = meta.options.length;
        const gap = 6;
        const itemW = (seg.w - L.segPad * 2 - gap * (n - 1)) / n;
        // 选中态是一块绿色滑块（web 的 .seg-slider）：切换时带弹性滑过去，而不是瞬移
        // 过冲时最多溢出 0.12 个格子，避免滑块顶出分段容器
        const index = Math.min(n - 1 + 0.12, Math.max(-0.12, this.segIndex(block.key, itemW, gap)));
        D.fillRoundRect(c, seg.x + L.segPad + index * (itemW + gap), seg.y + L.segPad, itemW, L.segItemH, 11, C.lemon);
        D.strokeRoundRect(c, seg.x + L.segPad + index * (itemW + gap) + 1, seg.y + L.segPad + 1, itemW - 2, L.segItemH - 2, 11, C.border, 1.5);
        meta.options.forEach((opt, oi) => {
          const value = opt[0];
          const label = opt[1];
          const icon = opt[2];
          const cx = seg.x + L.segPad + oi * (itemW + gap);
          const cy = seg.y + L.segPad + L.segItemH / 2;
          const on = meta.current === value;
          const color = on ? C.ink : C.muted;
          const iconSize = 16;
          const textW = D.measure(c, label, 13, 'bold');
          const groupW = icon ? iconSize + 6 + textW : textW;
          let gx = cx + (itemW - groupW) / 2;
          if (icon) {
            if (!icons.draw(c, icon, gx + iconSize / 2, cy, iconSize, color)) {
              D.text(c, '▫', gx + iconSize / 2, cy, { size: 14, color, align: 'center' });
            }
            gx += iconSize + 6;
          }
          D.text(c, label, gx, cy, { size: 13, weight: 'bold', color });
          addBtn(`setting-${bi}-${value}`, cx, seg.y + L.segPad, itemW, L.segItemH,
            () => meta.onPick(value));
        });
      } else {
          // 开关卡：两行 —— 游戏音效 / 震动反馈（小游戏没有背景音乐资源，不画音乐开关）
          const rowsMeta = [
            {
              key: 'sfx',
              label: t('home.sfx'),
              on: audio.enabled,
              iconOn: 'volume',
              iconOff: 'volume-off',
              textOn: '♪',
              textOff: '×',
              toggle: () => audio.setEnabled(!audio.enabled),
            },
            {
              key: 'haptic',
              label: t('home.haptic'),
              on: haptics.enabled,
              // 图标字体没有震动图标：用「闪电」表示体感反馈，靠底色区分开关
              iconOn: 'bolt',
              iconOff: 'bolt',
              textOn: '≈',
              textOff: '≈',
              toggle: () => haptics.setEnabled(!haptics.enabled),
            },
          ];
          rowsMeta.forEach((meta, ri) => {
            const row = { x: r.x + 12, y: r.y + 12 + ri * (L.switchRowH + 8), w: r.w - 24, h: L.switchRowH };
            D.fillRoundRect(c, row.x, row.y, row.w, row.h, 14, C.cream);
            D.strokeRoundRect(c, row.x + 1, row.y + 1, row.w - 2, row.h - 2, 14, C.border, 1.5);
            const on = meta.on;
            const tile = { x: row.x + 12, y: row.y + (row.h - 34) / 2, w: 34, h: 34 };
            D.fillRoundRect(c, tile.x, tile.y, tile.w, tile.h, 11, on ? C.lemon : C.card);
            D.strokeRoundRect(c, tile.x + 1, tile.y + 1, tile.w - 2, tile.h - 2, 11, C.border, 1.6);
            const iconColor = on ? C.ink : C.muted;
            if (!icons.draw(c, on ? meta.iconOn : meta.iconOff, tile.x + tile.w / 2, tile.y + tile.h / 2, 19, iconColor)) {
              D.text(c, on ? meta.textOn : meta.textOff, tile.x + tile.w / 2, tile.y + tile.h / 2,
                { size: 17, color: iconColor, align: 'center' });
            }
            D.text(c, meta.label, tile.x + tile.w + 12, row.y + row.h / 2, { size: 14, weight: 'bold', color: C.ink });
            const sw = { x: row.x + row.w - 12 - 46, y: row.y + (row.h - 28) / 2, w: 46, h: 28 };
            D.fillRoundRect(c, sw.x, sw.y, sw.w, sw.h, 14, on ? C.green : C.lilac);
            D.strokeRoundRect(c, sw.x + 1, sw.y + 1, sw.w - 2, sw.h - 2, 14, C.border, 1.4);
            D.circle(c, sw.x + (on ? 33 : 14), sw.y + 14, 11, C.white);
            addBtn(`setting-${bi}-${meta.key}`, row.x, row.y, row.w, row.h, meta.toggle);
          });
      }
    });

    // 底部提示（web 的 .sheet-foot）
    const footText = `${t('home.dragTip')} · ${t('home.footer')}`;
    let footSize = 11.5;
    while (footSize > 9 && D.measure(c, footText, footSize) > W - L.pad * 2) footSize -= 0.5;
    D.text(c, footText, W / 2, L.footY, { size: footSize, color: C.muted, align: 'center' });
  }

  // 离屏画布：拿不到第二块画布时返回 null，调用方退化成「直接显示」
  ensureSettingsSurface() {
    if (this.settingsSurface) return this.settingsSurface;
    try {
      if (!wx.createCanvas) return null;
      const surface = wx.createCanvas();
      if (!surface) return null;
      // DPR 封顶 2：这块画布只在 0.6s 展开动画里用，没必要按 3x 占内存
      const dpr = Math.min(DPR, 2);
      surface.width = Math.round(W * dpr);
      surface.height = Math.round(H * dpr);
      const ctx = surface.getContext('2d');
      ctx.scale(dpr, dpr);
      this.settingsSurface = { canvas: surface, ctx, dpr };
      return this.settingsSurface;
    } catch (e) {
      return null;
    }
  }

  drawSettings(c) {
    const anim = this.settingsAnim;
    // 与 web 的 clip-path 0.6s ease-in-out 同一节奏
    const ease = anim < 0.5 ? 2 * anim * anim : 1 - Math.pow(-2 * anim + 2, 2) / 2;
    const L = this.settingsLayout();
    const maxScroll = Math.max(0, L.contentH - H);
    const scroll = Math.min(Math.max(0, this.settingsScroll || 0), maxScroll);
    const open = ease >= 0.995;

    // 圆心 = 右下角齿轮的中心；半径 = 到最远屏幕角
    const gear = this.gearRect;
    const cx = gear.x + gear.w / 2;
    const cy = gear.y + gear.h / 2;
    const maxR = Math.max(
      Math.hypot(cx, cy), Math.hypot(W - cx, cy),
      Math.hypot(cx, H - cy), Math.hypot(W - cx, H - cy),
    );

    if (open) {
      // ⚠️ 遮罩必须**先注册**：命中判定是「后注册优先」，晚注册会把所有选项按钮全压掉
      //（踩过：点任何地方都变成关闭设置）
      this.addButton('settings-mask', 0, 0, W, H, () => { this.settingsOpen = false; });
      c.save();
      c.fillStyle = stickers().cream;
      c.fillRect(0, 0, W, H);
      c.translate(0, -scroll);
      this.drawSettingsContent(c, { L, scroll, interactive: true });
      c.restore();
    } else {
      const surface = this.ensureSettingsSurface();
      if (!surface) {
        // 没有第二块画布时也必须按圆形裁剪；整屏铺底会让首页在展开时先消失。
        c.save();
        c.beginPath();
        c.arc(cx, cy, Math.max(0.1, maxR * ease), 0, Math.PI * 2);
        c.clip();
        c.fillStyle = stickers().cream;
        c.fillRect(0, 0, W, H);
        c.translate(0, -scroll);
        this.drawSettingsContent(c, { L, scroll, interactive: false });
        c.restore();
      } else {
        const off = surface.ctx;
        off.save();
        off.setTransform(surface.dpr, 0, 0, surface.dpr, 0, 0);
        off.clearRect(0, 0, W, H);
        off.translate(0, -scroll);
        this.drawSettingsContent(off, { L, scroll: 0, interactive: false });
        off.restore();
        c.save();
        c.beginPath();
        c.arc(cx, cy, Math.max(0.1, maxR * ease), 0, Math.PI * 2);
        c.clip();
        // 圆形里先铺**不透明**面板底色：离屏画布只装内容（透明底），
        // 底色跟着圆形一起长出来，否则展开过程中会透出首页蜂窝。
        c.fillStyle = stickers().cream;
        c.fillRect(0, 0, W, H);
        // 只有「内容」比圆形晚一点显形（web：opacity .28s delay .16s）
        c.globalAlpha = Math.min(1, Math.max(0, (ease - 0.18) / 0.5));
        c.drawImage(surface.canvas, 0, 0, W, H);
        c.restore();
      }
    }

    // 关闭按钮：画在齿轮那一格，展开过半后才可点
    const closeAlpha = Math.min(1, Math.max(0, (ease - 0.45) / 0.4));
    const CC = stickers();
    c.save();
    c.globalAlpha = closeAlpha;
    D.circle(c, gear.x + gear.w / 2 + 1, gear.y + gear.h / 2 + 3, gear.w / 2, CC.shadow);
    D.circle(c, gear.x + gear.w / 2, gear.y + gear.h / 2, gear.w / 2, CC.lemon);
    c.strokeStyle = CC.border;
    c.lineWidth = 2;
    c.beginPath();
    c.arc(gear.x + gear.w / 2, gear.y + gear.h / 2, gear.w / 2 - 1, 0, Math.PI * 2);
    c.stroke();
    if (!icons.draw(c, 'close', gear.x + gear.w / 2, gear.y + gear.h / 2, 20, CC.ink)) {
      D.text(c, '×', gear.x + gear.w / 2, gear.y + gear.h / 2, { size: 20, color: CC.ink, align: 'center' });
    }
    c.restore();
    if (ease > 0.75) {
      this.addButton('settings-close', gear.x, gear.y, gear.w, gear.h, () => { this.settingsOpen = false; });
    }
  }


}

module.exports = HomeScene;
