/* 设置页：保存配置 + 后台体检 + 关页验证 */

const MODE_DESC = {
  smart: '智能：你开着 Pickcat 页面就直接读它；没开就直连接口，一个页面都不新建。两种都读不到就报错，不会再开后台小窗',
  page: '只读已开页面：只读你自己打开的那个 Pickcat 页面，一个页面都不新建；没开就直接报错',
  direct: '只直连：什么页面都不开，最省资源；读不到（比如跨站 Cookie 带不上）就报未登录'
};

const VIA = { page: '已打开的页面', direct: '直连接口', window: '旧后台页面' };

const MODE_NAME = { smart: '智能', page: '只读已开页面', direct: '只直连' };
const MODE_SHORT = { page: '只读已开页面', direct: '只直连' };

const el = {
  ver: document.getElementById('ver'),
  notifyDeps: document.getElementById('notifyDeps'),
  intervalSeg: document.getElementById('intervalSeg'),
  modeSeg: document.getElementById('modeSeg'),
  modeOther: document.getElementById('modeOther'),
  modeMask: document.getElementById('modeMask'),
  modeBack: document.getElementById('modeBack'),
  modeApply: document.getElementById('modeApply'),
  modeDesc: document.getElementById('modeDesc'),
  maxSeg: document.getElementById('maxSeg'),
  mergeSeg: document.getElementById('mergeSeg'),
  toastCapSeg: document.getElementById('toastCapSeg'),
  swToastSound: document.getElementById('swToastSound'),
  toastToneSeg: document.getElementById('toastToneSeg'),
  toastToneBox: document.getElementById('toastToneBox'),
  swNotify: document.getElementById('swNotify'),
  swSiteSkin: document.getElementById('swSiteSkin'),
  swBadge: document.getElementById('swBadge'),
  swSound: document.getElementById('swSound'),
  swMention: document.getElementById('swMention'),
  swReply: document.getElementById('swReply'),
  swLike: document.getElementById('swLike'),
  swFollow: document.getElementById('swFollow'),
  swSystem: document.getElementById('swSystem'),
  kwInput: document.getElementById('kwInput'),
  kwList: document.getElementById('kwList'),
  kwAdd: document.getElementById('kwAdd'),
  swDnd: document.getElementById('swDnd'),
  dndBox: document.getElementById('dndBox'),
  dndList: document.getElementById('dndList'),
  dndAdd: document.getElementById('dndAdd'),
  allowSeg: document.getElementById('allowSeg'),
  muteAuthors: document.getElementById('muteAuthors'),
  muteItems: document.getElementById('muteItems'),
  muteInput: document.getElementById('muteInput'),
  muteAdd: document.getElementById('muteAdd'),
  muteTip: document.getElementById('muteTip'),
  exportSet: document.getElementById('exportSet'),
  importSet: document.getElementById('importSet'),
  importFile: document.getElementById('importFile'),
  ioStatus: document.getElementById('ioStatus'),
  diag: document.getElementById('diag'),
  checkNow: document.getElementById('checkNow'),
  test: document.getElementById('test'),
  openSite: document.getElementById('openSite'),
  openWelcome: document.getElementById('openWelcome'),
  radiusSeg: document.getElementById('radiusSeg'),
  gapSeg: document.getElementById('gapSeg'),
  swSquare: document.getElementById('swSquare'),
  swNoMotion: document.getElementById('swNoMotion'),
  closedTest: document.getElementById('closedTest'),
  tgtSeg: document.getElementById('tgtSeg'),
  tgtDesc: document.getElementById('tgtDesc'),
  weekSeg: document.getElementById('weekSeg'),
  weekLoad: document.getElementById('weekLoad'),
  weekSave: document.getElementById('weekSave'),
  weekFrom: document.getElementById('weekFrom'),
  weekTo: document.getElementById('weekTo'),
  weekApply: document.getElementById('weekApply'),
  weekCustomToggle: document.getElementById('weekCustomToggle'),
  weekCustomBox: document.getElementById('weekCustomBox'),
  swToast: document.getElementById('swToast'),
  toastTry: document.getElementById('toastTry'),
  toastTip: document.getElementById('toastTip'),
  pushInput: document.getElementById('pushInput'),
  pushSave: document.getElementById('pushSave'),
  pushTest: document.getElementById('pushTest'),
  pushTip: document.getElementById('pushTip'),
  swPush: document.getElementById('swPush'),
  swDigest: document.getElementById('swDigest'),
  swCompact: document.getElementById('swCompact'),
  digestTime: document.getElementById('digestTime'),
  digestTry: document.getElementById('digestTry'),
  digestTip: document.getElementById('digestTip'),
  followInput: document.getElementById('followInput'),
  followAdd: document.getElementById('followAdd'),
  followTip: document.getElementById('followTip'),
  followList: document.getElementById('followList'),
  weekStat: document.getElementById('weekStat'),
  weekModeSeg: document.getElementById('weekModeSeg'),
  weekGranBtn: document.getElementById('weekGranBtn'),
  weekGranBox: document.getElementById('weekGranBox'),
  weekTopSlotsSeg: document.getElementById('weekTopSlotsSeg'),
  weekTopPeopleSeg: document.getElementById('weekTopPeopleSeg'),
  weekZoomOut: document.getElementById('weekZoomOut'),
  weekZoomIn: document.getElementById('weekZoomIn'),
  weekZoomReset: document.getElementById('weekZoomReset'),
  weekZoomLabel: document.getElementById('weekZoomLabel'),
  weekZoomDesc: document.getElementById('weekZoomDesc'),
  weekPreview: document.getElementById('weekPreview'),
  weekPreviewMeta: document.getElementById('weekPreviewMeta'),
  weekPreviewImg: document.getElementById('weekPreviewImg'),
  weekPreviewClose: document.getElementById('weekPreviewClose'),
  weekPreviewSave: document.getElementById('weekPreviewSave'),
  verNow: document.getElementById('verNow'),
  checkUpdate: document.getElementById('checkUpdate'),
  updHint: document.getElementById('updHint'),
  autoHelper: document.getElementById('autoHelper')
};

let settings = null;

function send(msg) {
  /* 刚升级完的那一下，旧的后台进程可能正好在换班，端口会先关掉；
     这种不是错误，重发一次就好，免得控制台里冒一条红字 */
  function once() {
    return new Promise(function (resolve) {
      chrome.runtime.sendMessage(msg, function (resp) {
        const err = chrome.runtime.lastError;
        resolve(err ? { __retry: true } : (resp || {}));
      });
    });
  }
  return once().then(function (r) {
    if (!r || !r.__retry) return r;
    return new Promise(function (resolve) {
      setTimeout(function () {
        chrome.runtime.sendMessage(msg, function (resp) {
          void chrome.runtime.lastError;
          resolve(resp || {});
        });
      }, 120);
    });
  });
}

function pad(n) { return n < 10 ? '0' + n : String(n); }

function clock(ms) {
  const d = new Date(ms);
  return pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds());
}

function row(dot, key, value) {
  return '<span class="dot ' + dot + '"></span><span class="k">' + key + '</span>' + value;
}

function stepText(min) {
  const m = Number(min) || 1;
  return m < 1 ? Math.round(m * 60) + ' 秒' : Math.round(m) + ' 分钟';
}

/* 选中块滑过去而不是跳过去：一块红色药丸在槽里滑行。
   槽本身能横向滚时不放滑块，否则滚起来会和按钮错位。 */
function glideSeg(node) {
  if (!node || !node.classList || !node.classList.contains('seg')) return;
  const on = node.querySelector('button[data-on="1"]');
  if (!on) return;
  let glide = node.querySelector('.seg-glide');
  if (!glide) {
    glide = document.createElement('i');
    glide.className = 'seg-glide';
    node.insertBefore(glide, node.firstChild);
  }
  const scrollable = node.scrollWidth > node.clientWidth + 1;
  glide.style.opacity = scrollable ? '0' : '1';
  if (scrollable) return;
  const sr = node.getBoundingClientRect();
  const br = on.getBoundingClientRect();
  if (!sr.width) return;
  glide.style.left = ((br.left - sr.left) / sr.width * 100).toFixed(2) + '%';
  glide.style.width = (br.width / sr.width * 100).toFixed(2) + '%';
}

function markSeg(node, val) {
  if (!node) return;
  Array.prototype.forEach.call(node.children, function (b) {
    if (!b.dataset) return;
    const v = b.dataset.v !== undefined ? b.dataset.v : b.dataset.m;
    if (v === undefined) return;
    b.setAttribute('data-on', String(v) === String(val) ? '1' : '0');
  });
  glideSeg(node);
  if (node && node.isConnected) {
    window.requestAnimationFrame(function () { glideSeg(node); });
  }
}

function renderSettings(s) {
  settings = s;
  const compact = s.compactDesc !== false;
  document.body.classList.toggle('compact', compact);
  if (el.swCompact) el.swCompact.classList.toggle('on', compact);
  markSeg(el.intervalSeg, s.intervalMin || 1);
  /* 旧值 window / 含 window 的自定义链都按智能显示；后台页兜底已停用 */
  let mode = s.mode || 'smart';
  const rawChain = Array.isArray(s.chain) ? s.chain : [];
  let chain = rawChain.filter(function (k) {
    return k === 'page' || k === 'direct';
  });
  if (mode === 'window' || rawChain.indexOf('window') >= 0) mode = 'smart';
  if (mode === 'custom' && chain.length < 2) mode = chain.length ? 'custom' : 'smart';
  if (mode === 'custom' && chain.length === 2) mode = 'smart';
  if (mode !== 'custom' && mode !== 'page' && mode !== 'direct') {
    mode = 'smart';
    chain = ['page', 'direct'];
  }
  markSeg(el.modeSeg, mode === 'smart' ? 'smart' : '');
  el.modeOther.textContent = mode === 'smart'
    ? '其他方式…'
    : (mode === 'custom' ? '自定义：' + chain.map(function (k) { return MODE_SHORT[k] || k; }).join(' → ') + ' · 改' : MODE_NAME[mode] + ' · 改');
  markSeg(el.maxSeg, s.notifyMax || 3);
  markSeg(el.mergeSeg, (s.mergeWindowMin === 0 || s.mergeWindowMin) ? Number(s.mergeWindowMin) : 5);
  el.modeDesc.textContent = mode === 'custom'
    ? '自定义顺序：' + chain.map(function (k, i) { return (i + 1) + '. ' + MODE_NAME[k]; }).join('　') + '；前一步没成就试下一步'
    : MODE_DESC[mode];
  el.notifyDeps.classList.toggle('off', !s.notify);
  el.swNotify.classList.toggle('on', !!s.notify);
  el.swSiteSkin.classList.toggle('on', s.siteSkin !== false);
  renderSkinStyle(s.siteSkinStyle || {});
  el.swBadge.classList.toggle('on', !!s.badge);
  el.swSound.classList.toggle('on', !!s.sound);
  const nt = Object.assign({ mention: true, reply: true, like: true, follow: true, system: true }, s.notifyTypes || {});
  el.swMention.classList.toggle('on', nt.mention !== false);
  el.swReply.classList.toggle('on', nt.reply !== false);
  el.swLike.classList.toggle('on', nt.like !== false);
  el.swFollow.classList.toggle('on', nt.follow !== false);
  el.swSystem.classList.toggle('on', nt.system !== false);
  renderKw();
  el.swDnd.classList.toggle('on', !!s.dndEnabled);
  el.dndBox.classList.toggle('show', !!s.dndEnabled);
  renderDnd();
  renderAllow();
  renderMutes(s);
  renderTarget(s);
  el.swToast.classList.toggle('on', !!s.toast);
  markSeg(el.toastCapSeg, s.toastCap || 2);
  if (el.swToastSound) el.swToastSound.classList.toggle('on', !!s.toastSound);
  markSeg(el.toastToneSeg, s.toastTone === 'soft' ? 'soft' : 'chime');
  if (el.toastToneBox) el.toastToneBox.classList.toggle('off', !s.toastSound);
  renderPush(s);
  renderFollow(s);
  renderWeek();
}

/* ---------- 点通知去哪 ---------- */
function renderTarget(s) {
  const t = s.notifyTarget === 'center' ? 'center' : 'direct';
  markSeg(el.tgtSeg, t);
  el.tgtDesc.textContent = t === 'center'
    ? '点通知先到消息中心，按这条消息自己的类型停到对应那一栏（@我 / 回复 / 赞 / 系统）'
    : '现在点通知直接落到那一楼，省一步';
}

/* ---------- 推送到手机 ---------- */
function pushTip(text) {
  if (!el.pushTip) return;
  el.pushTip.textContent = text;
  window.clearTimeout(pushTip._t);
  pushTip._t = window.setTimeout(function () {
    if (el.pushTip) el.pushTip.textContent = '第一次保存会问一次这个网址的访问权限，允许之后才发得出去';
  }, 3000);
}

function renderPush(s) {
  if (el.pushInput) el.pushInput.value = s.pushUrl || '';
  el.swPush.classList.toggle('on', !!s.pushOn);
  if (el.swDigest) el.swDigest.classList.toggle('on', s.digestOn !== false);
  if (el.digestTime) el.digestTime.value = s.digestTime || '20:00';
}

async function savePush() {
  const url = String(el.pushInput.value || '').trim();
  if (url && !/^https?:\/\//i.test(url)) {
    pushTip('地址要以 http:// 或 https:// 开头');
    return;
  }
  if (url) {
    try {
      const origin = new URL(url).origin + '/*';
      const ok = await new Promise(function (res) {
        chrome.permissions.request({ origins: [origin] }, function (granted) { res(!!granted); });
      });
      if (!ok) pushTip('没给这个网址权限，推送会发不出去');
    } catch (e) { /* 老版本没这个接口就跳过，发的时候再试 */ }
  }
  const resp = await send({ type: 'PC_SAVE', patch: { pushUrl: url } });
  if (resp.settings) renderPush(resp.settings);
  pushTip(url ? '已保存，打开上面的开关就开始推' : '地址清空了');
}

/* ---------- 追更 ---------- */
const FOLLOW_TIP = '粘一条帖子链接，按＋就加进来';

function followTip(text) {
  if (!el.followTip) return;
  el.followTip.textContent = text;
  window.clearTimeout(followTip._t);
  followTip._t = window.setTimeout(function () {
    if (el.followTip) el.followTip.textContent = FOLLOW_TIP;
  }, 2600);
}

function renderFollow(s) {
  const list = Array.isArray(s.followTopics) ? s.followTopics : [];
  el.followList.innerHTML = '';
  if (!list.length) {
    const p = document.createElement('span');
    p.className = 'dnd-hint';
    p.textContent = '还没追任何帖子';
    el.followList.appendChild(p);
    return;
  }
  list.forEach(function (f) {
    el.followList.appendChild(muteChip(f.title || f.id, '不再追这个帖', async function () {
      const next = list.filter(function (x) { return x.id !== f.id; });
      const resp = await send({ type: 'PC_SAVE', patch: { followTopics: next } });
      if (resp.settings) renderFollow(resp.settings);
    }));
  });
}

async function addFollow() {
  const raw = String(el.followInput.value || '').trim().replace(/[?#].*$/, '');
  if (!raw) return;
  const seg = raw.replace(/^https?:\/\/[^/]+/i, '');
  let m = /^\/forum\/post\/([A-Za-z0-9_-]{4,})/i.exec(seg);
  if (!m) m = /^\/?([A-Za-z0-9_-]{8,})$/.exec(seg);
  if (!m) { followTip('没认出这条：粘帖子的地址，形如 /forum/post/xxxx'); return; }
  const cur = (settings && Array.isArray(settings.followTopics)) ? settings.followTopics.slice() : [];
  if (cur.some(function (x) { return x.id === m[1]; })) { followTip('这条已经在追了'); return; }
  cur.push({ id: m[1], title: '' });
  const resp = await send({ type: 'PC_SAVE', patch: { followTopics: cur } });
  if (resp.settings) renderFollow(resp.settings);
  el.followInput.value = '';
  followTip('加进来了，10 分钟看一次');
}

/* ---------- 通知统计 ----------
   数据来自站点接口（后台 PC_WEEK），不是本地缓存：拉最近 7 天的全部通知。
   统计口径：谁最常找你（actor 计数）、24 小时分布、各类消息占比。
   另外给一张「导出图片」，把同一份数字画成竖版 PNG 存下来。 */
let weekData = null;
let weekDays = 7;
let weekSince = 0;
let weekUntil = 0;
let weekCustom = false;
let weekMode = 'day';
let weekZoom = 0;
let weekTriedFor = 0;
/* 用户点过档位之后，启动时那次异步读 weekDays 不能再把选择改回旧值 */
let weekTouched = false;
let weekZoomTouched = false;
let weekModeTouched = false;
let weekGranOff = [];
let weekTopSlots = 3;
let weekTopPeople = 3;
let weekDrag = null;

const WEEK_MODE_NAME = {
  min1: '按1分钟',
  min5: '按5分钟',
  min15: '按15分钟',
  min30: '按半小时',
  hour: '按小时',
  hour6: '按6小时',
  day: '按天',
  week: '按周',
  month: '按月'
};

/* 范围决定能选的粒度：一天内看到分钟，近 7 天看到 15 分钟，
   近 30 天看到小时，近一年看到月/周/天。自选日期按跨度套同一套规则。 */
function weekAllModeOptions(days) {
  const d = Number(days) || 7;
  if (d <= 1) {
    return [
      { unit: 'hour', label: '1小时' },
      { unit: 'min30', label: '30分钟' },
      { unit: 'min15', label: '15分钟' },
      { unit: 'min5', label: '5分钟' },
      { unit: 'min1', label: '1分钟' }
    ];
  }
  if (d <= 7) {
    return [
      { unit: 'day', label: '1天' },
      { unit: 'hour6', label: '6小时' },
      { unit: 'hour', label: '1小时' },
      { unit: 'min30', label: '30分钟' },
      { unit: 'min15', label: '15分钟' }
    ];
  }
  if (d <= 31) {
    return [
      { unit: 'day', label: '1天' },
      { unit: 'hour6', label: '6小时' },
      { unit: 'hour', label: '1小时' },
      { unit: 'week', label: '1周' }
    ];
  }
  return [
    { unit: 'month', label: '1月' },
    { unit: 'week', label: '1周' },
    { unit: 'day', label: '1天' }
  ];
}

function weekModeOptions(days) {
  const all = weekAllModeOptions(days);
  const on = all.filter(function (o) { return weekGranOff.indexOf(o.unit) < 0; });
  if (on.length) return on;
  /* 全关掉时至少留第一档，不然图上没有粒度可选 */
  const first = all[0].unit;
  weekGranOff = weekGranOff.filter(function (u) { return u !== first; });
  saveWeekGranOff();
  return [all[0]];
}

function weekDefaultMode(days) {
  const opts = weekModeOptions(days);
  return opts[0].unit;
}

function saveWeekGranOff() {
  try { chrome.storage.local.set({ weekGranOff: weekGranOff }); } catch (e) { /* 记不住也无所谓 */ }
}

/* 两个排行各显示几条：最热闹的时段 / 最常找你的人 */
const WEEK_TOP_SLOTS = [1, 3, 5];
const WEEK_TOP_PEOPLE = [1, 3, 5];

function saveWeekTop() {
  try {
    chrome.storage.local.set({ weekTopSlots: weekTopSlots, weekTopPeople: weekTopPeople });
  } catch (e) { /* 记不住也无所谓 */ }
}

function renderWeekTopSeg() {
  if (el.weekTopSlotsSeg) markSeg(el.weekTopSlotsSeg, String(weekTopSlots));
  if (el.weekTopPeopleSeg) markSeg(el.weekTopPeopleSeg, String(weekTopPeople));
}

function setWeekTop(which, value, remember) {
  const v = Number(value);
  if (which === 'slots') {
    if (WEEK_TOP_SLOTS.indexOf(v) < 0) return;
    weekTopSlots = v;
  } else {
    if (WEEK_TOP_PEOPLE.indexOf(v) < 0) return;
    weekTopPeople = v;
  }
  if (remember) saveWeekTop();
  renderWeekTopSeg();
  refreshWeekChart();
}

function weekSlotRank(bk, limit) {
  const n = Math.max(1, Number(limit) || 1);
  return bk.counts.map(function (count, i) {
    return { label: bk.labels[i] || '', count: count, i: i };
  }).filter(function (x) {
    return x.count > 0;
  }).sort(function (a, b) {
    return b.count - a.count || a.i - b.i;
  }).slice(0, n);
}

function renderWeekModeSeg(days) {
  if (!el.weekModeSeg) return;
  const opts = weekModeOptions(days);
  el.weekModeSeg.innerHTML = opts.map(function (o) {
    return '<button type="button" data-m="' + o.unit + '">' + o.label + '</button>';
  }).join('');
  if (WEEK_MODE_NAME[weekMode]) markSeg(el.weekModeSeg, weekMode);
}

function renderWeekGranBox(days) {
  if (!el.weekGranBox) return;
  const all = weekAllModeOptions(days);
  el.weekGranBox.innerHTML = '<span class="wk-gran-label">显示</span>'
    + all.map(function (o) {
      const on = weekGranOff.indexOf(o.unit) < 0;
      return '<label class="wk-gran-item' + (on ? ' on' : '') + '">'
        + '<input type="checkbox" data-g="' + o.unit + '"' + (on ? ' checked' : '') + '>'
        + '<span>' + o.label + '</span></label>';
    }).join('');
}

function weekZoomLimits() {
  if (weekMode === 'weekday') return { min: -1, max: 0 };
  return WEEK_ZOOM_LIMITS[weekMode] || { min: -2, max: 2 };
}

function weekZoomLevelName(z) {
  if (z < 0) return z <= -2 ? '最粗' : '更粗';
  if (z > 0) return z >= 2 ? '最细' : '更细';
  return '标准';
}

function weekZoomUnitName(mode, z) {
  if (mode === 'weekday') return z < 0 ? '工作日 / 周末' : '星期几';
  if (z === 0) return WEEK_UNIT_NAME[mode] || '';
  const unit = (WEEK_MODE_ZOOM_UNITS[mode] || {})[String(z)];
  return WEEK_UNIT_NAME[unit] || '';
}

function syncWeekZoomUI() {
  const lim = weekZoomLimits();
  if (weekZoom < lim.min) weekZoom = lim.min;
  if (weekZoom > lim.max) weekZoom = lim.max;
  if (el.weekZoomOut) el.weekZoomOut.disabled = weekZoom <= lim.min;
  if (el.weekZoomIn) el.weekZoomIn.disabled = weekZoom >= lim.max;
  if (el.weekZoomLabel) {
    el.weekZoomLabel.textContent = weekZoomLevelName(weekZoom) + ' · ' + weekZoomUnitName(weekMode, weekZoom);
  }
  if (el.weekZoomDesc) {
    if (weekMode === 'weekday') {
      el.weekZoomDesc.textContent = weekZoom < 0
        ? '已合并成工作日 / 周末；按 ＋ 回到星期几。'
        : '按星期固定 7 格；按 − 可合并成工作日 / 周末。';
    } else if (weekZoom >= lim.max) {
      el.weekZoomDesc.textContent = '已经是最细；按 − 看更长时间、更粗略的时段。';
    } else if (weekZoom <= lim.min) {
      el.weekZoomDesc.textContent = '已经是最粗；按 ＋ 看更细的时段。';
    } else {
      el.weekZoomDesc.textContent = '放大看更细的时段，缩小看更长的时间范围。';
    }
  }
}

function setWeekMode(mode, remember) {
  if (!WEEK_MODE_NAME[mode]) return;
  weekMode = mode;
  if (weekMode === 'weekday' && weekZoom > 0) weekZoom = 0;
  syncWeekZoomUI();
  if (el.weekModeSeg) markSeg(el.weekModeSeg, mode);
  if (remember) {
    try { chrome.storage.local.set({ weekMode: mode }); } catch (e) { /* 记不住也无所谓 */ }
  }
}

/* 换范围时把粒度按钮换成这个范围能用的几档；
   用户自己选过、而且新范围还支持的粒度就保留，否则回到默认第一档。 */
function setWeekModeDefaultForRange(days, keep) {
  const d = Number(days) || 7;
  const opts = weekModeOptions(d);
  const allowed = opts.some(function (o) { return o.unit === weekMode; });
  const next = (keep && allowed) ? weekMode : opts[0].unit;
  const changed = next !== weekMode;
  if (changed) setWeekMode(next, true);
  renderWeekModeSeg(d);
  renderWeekGranBox(d);
  return changed;
}

function setWeekZoom(z, remember) {
  const lim = weekZoomLimits();
  let level = Math.round(Number(z));
  if (!isFinite(level)) level = 0;
  weekZoom = Math.max(lim.min, Math.min(lim.max, level));
  syncWeekZoomUI();
  if (remember) {
    try { chrome.storage.local.set({ weekZoomLevel: weekZoom }); } catch (e) { /* 记不住也无所谓 */ }
  }
  refreshWeekChart();
}

function refreshWeekChart() {
  if (!weekData || !el.weekStat) return;
  el.weekStat.innerHTML = weekHtml(weekData, weekData, weekData.days || weekDays);
  el.weekStat.dataset.range = weekData.custom ? ('c:' + weekData.since + ':' + weekData.until) : ('d:' + (weekData.days || weekDays));
}

function weekInputValue(ms) {
  const d = new Date(Number(ms) || 0);
  const p = function (n) { return (n < 10 ? '0' : '') + n; };
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
}

function syncWeekDateInputs(since, until) {
  if (!el.weekFrom || !el.weekTo) return;
  if (since) el.weekFrom.value = weekInputValue(since);
  if (until) el.weekTo.value = weekInputValue(until);
}

function weekRangeName(d, custom, since, until) {
  if (custom && since && until) {
    const a = new Date(since), b = new Date(until);
    const ay = a.getFullYear(), by = b.getFullYear();
    const left = (ay !== by ? ay + '/' : '') + (a.getMonth() + 1) + '/' + a.getDate();
    const right = (ay !== by ? by + '/' : '') + (b.getMonth() + 1) + '/' + b.getDate();
    return left === right ? left : left + ' — ' + right;
  }
  return d >= 365 ? '近 12 个月' : ('近 ' + d + ' 天');
}

function weekChartMeta(mode) {
  return {
    title: {
      min1: '每分钟收到多少条',
      min5: '每 5 分钟收到多少条',
      min15: '每 15 分钟收到多少条',
      min30: '每半小时收到多少条',
      hour: '每小时收到多少条',
      hour6: '每 6 小时收到多少条',
      day: '每天收到多少条',
      week: '每周收到多少条',
      month: '每月收到多少条'
    }[mode] || '收到多少条',
    peak: {
      min1: '最多的一分钟',
      min5: '最多的 5 分钟',
      min15: '最多的 15 分钟',
      min30: '最多的半小时',
      hour: '最多的时段',
      hour6: '最多的时段',
      day: '最多的一天',
      week: '最多的一周',
      month: '最多的月份'
    }[mode] || '最热闹',
    avg: {
      min1: '每分钟',
      min5: '每 5 分钟',
      min15: '每 15 分钟',
      min30: '每半小时',
      hour: '每小时',
      hour6: '每 6 小时',
      day: '每天',
      week: '每周',
      month: '每月'
    }[mode] || '每个时段'
  };
}

const WEEK_KIND = {
  USER_MENTIONED: 'mention', WORK_COMMENT_MENTIONED: 'mention',
  REPLY_CREATED: 'reply', WORK_COMMENT_CREATED: 'reply', WORK_COMMENT_REPLY_CREATED: 'reply',
  POST_LIKED: 'like', WORK_LIKED: 'like', WORK_COMMENT_LIKED: 'like',
  USER_FOLLOWED: 'follow'
};
const WEEK_KIND_NAME = { mention: '@我', reply: '回复', like: '赞', follow: '关注', system: '系统', other: '其它' };

function weekKind(type) {
  if (WEEK_KIND[type]) return WEEK_KIND[type];
  const t = String(type || '').toUpperCase();
  if (t.indexOf('MENTION') >= 0) return 'mention';
  if (t.indexOf('COMMENT_CREATED') >= 0 || t.indexOf('REPLY') >= 0) return 'reply';
  if (t.indexOf('LIKED') >= 0) return 'like';
  if (t.indexOf('FOLLOW') >= 0) return 'follow';
  return t ? 'system' : 'other';
}

function weekSummary(items) {
  const actors = {};
  const kinds = { mention: 0, reply: 0, like: 0, follow: 0, system: 0, other: 0 };
  items.forEach(function (x) {
    /* 系统类通知不是某个人找你，「站点」不进「最常找你的」排名 */
    const who = x.actor || '';
    if (who && who !== '站点') actors[who] = (actors[who] || 0) + 1;
    kinds[weekKind(x.type)]++;
  });
  const top = Object.keys(actors).sort(function (a, b) { return actors[b] - actors[a]; }).slice(0, 10);
  return { total: items.length, actors: actors, top: top, kinds: kinds };
}

/* 时段分布：范围只是「取哪些通知」，下面这张图还要单独选「按什么看」。
   缩放不是把柱子拉宽，而是换时间精度：放大到小时/分钟，缩小到周/月/年；
   精度越细，一次只显示最近的一段，避免几千根柱子挤在一起。 */
const WEEK_ZOOM_MAX_BUCKETS = 1500;
const WEEK_UNIT_NAME = {
  min1: '每分钟', min5: '每 5 分钟', min15: '每 15 分钟', min30: '每半小时', hour: '每小时', hour6: '每 6 小时',
  day: '按天', week: '按周', month: '按月', quarter: '按季度', year: '按年'
};
const WEEK_UNIT_META = {
  min1: { title: '哪一分钟最热闹', sub: '每分钟' },
  min5: { title: '哪 5 分钟最热闹', sub: '每 5 分钟' },
  min15: { title: '哪一刻最热闹', sub: '每 15 分钟' },
  min30: { title: '哪半小时最热闹', sub: '每 30 分钟' },
  hour: { title: '几点最热闹', sub: '每小时' },
  hour6: { title: '哪一段最热闹', sub: '每 6 小时' },
  day: { title: '哪一天最热闹', sub: '按天' },
  week: { title: '哪一周最热闹', sub: '按周' },
  month: { title: '哪个月最热闹', sub: '按自然月' },
  quarter: { title: '哪个季度最热闹', sub: '按季度' },
  year: { title: '哪一年最热闹', sub: '按年' }
};
const WEEK_MODE_ZOOM_UNITS = {
  min1: { '-1': 'min5' },
  min5: { '-1': 'min15', '1': 'min1' },
  min15: { '-1': 'min30', '1': 'min5' },
  min30: { '-1': 'hour', '1': 'min15' },
  hour: { '-2': 'day', '-1': 'hour6', '1': 'min15', '2': 'min5' },
  hour6: { '-1': 'day', '1': 'hour', '2': 'min30' },
  day: { '-2': 'month', '-1': 'week', '1': 'hour6', '2': 'hour' },
  week: { '-1': 'month', '1': 'day', '2': 'hour6' },
  month: { '-2': 'year', '-1': 'quarter', '1': 'week', '2': 'day' }
};
const WEEK_ZOOM_LIMITS = {
  min1: { min: -1, max: 0 },
  min5: { min: -1, max: 1 },
  min15: { min: -1, max: 1 },
  min30: { min: -1, max: 1 },
  hour: { min: -2, max: 2 },
  hour6: { min: -1, max: 2 },
  day: { min: -2, max: 2 },
  week: { min: -1, max: 2 },
  month: { min: -2, max: 2 }
};

function weekFloorUnit(dt, unit) {
  const d = new Date(dt);
  if (unit === 'min1' || unit === 'min5' || unit === 'min15' || unit === 'min30') {
    const step = unit === 'min1' ? 1 : (unit === 'min5' ? 5 : (unit === 'min15' ? 15 : 30));
    d.setSeconds(0, 0);
    d.setMinutes(Math.floor(d.getMinutes() / step) * step);
  } else if (unit === 'hour') {
    d.setMinutes(0, 0, 0);
  } else if (unit === 'hour6') {
    d.setMinutes(0, 0, 0);
    d.setHours(Math.floor(d.getHours() / 6) * 6);
  } else if (unit === 'day') {
    d.setHours(0, 0, 0, 0);
  } else if (unit === 'week') {
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  } else if (unit === 'month') {
    d.setHours(0, 0, 0, 0);
    d.setDate(1);
  } else if (unit === 'quarter') {
    d.setHours(0, 0, 0, 0);
    d.setDate(1);
    d.setMonth(Math.floor(d.getMonth() / 3) * 3);
  } else if (unit === 'year') {
    d.setHours(0, 0, 0, 0);
    d.setMonth(0, 1);
  }
  return d;
}

function weekAddUnit(dt, unit, n) {
  const d = new Date(dt);
  if (unit === 'min1' || unit === 'min5' || unit === 'min15' || unit === 'min30') {
    const step = unit === 'min1' ? 1 : (unit === 'min5' ? 5 : (unit === 'min15' ? 15 : 30));
    d.setMinutes(d.getMinutes() + step * n);
  } else if (unit === 'hour') {
    d.setHours(d.getHours() + n);
  } else if (unit === 'hour6') {
    d.setHours(d.getHours() + 6 * n);
  } else if (unit === 'day') {
    d.setDate(d.getDate() + n);
  } else if (unit === 'week') {
    d.setDate(d.getDate() + 7 * n);
  } else if (unit === 'month') {
    d.setMonth(d.getMonth() + n);
  } else if (unit === 'quarter') {
    d.setMonth(d.getMonth() + 3 * n);
  } else if (unit === 'year') {
    d.setFullYear(d.getFullYear() + n);
  }
  return d;
}

function weekUnitLabel(d, unit, multiDay, multiYear) {
  const p = function (n) { return (n < 10 ? '0' : '') + n; };
  const m = d.getMonth() + 1, day = d.getDate(), hh = d.getHours(), mi = d.getMinutes();
  if (unit === 'min1' || unit === 'min5' || unit === 'min15' || unit === 'min30') {
    return (multiDay ? m + '/' + day + ' ' : '') + p(hh) + ':' + p(mi);
  }
  if (unit === 'hour' || unit === 'hour6') {
    return (multiDay ? m + '/' + day + ' ' : '') + hh + '时';
  }
  if (unit === 'day' || unit === 'week') return m + '/' + day;
  if (unit === 'month') return multiYear ? d.getFullYear() + '/' + m : m + ' 月';
  if (unit === 'quarter') return d.getFullYear() + ' Q' + (Math.floor(d.getMonth() / 3) + 1);
  if (unit === 'year') return String(d.getFullYear());
  return m + '/' + day;
}

function weekUnitBuckets(items, days, since, unit, until) {
  const now = until ? new Date(until) : new Date();
  let rawStart = since ? new Date(since) : new Date(now.getTime() - days * 86400000);
  /* 12 个月档按月看时只排当前月往前 11 个月，别多出第 13 根。 */
  if (unit === 'month' && Number(days) >= 365) {
    rawStart = new Date(now.getFullYear(), now.getMonth() - 11, 1);
  }
  const end = weekFloorUnit(now, unit);
  const unitMs = {
    min1: 60000, min5: 300000, min15: 900000, min30: 1800000, hour: 3600000, hour6: 21600000,
    day: 86400000, week: 604800000
  }[unit] || 86400000;
  const span = Math.max(1, now.getTime() - rawStart.getTime());
  const count = Math.min(WEEK_ZOOM_MAX_BUCKETS, Math.max(1, Math.ceil(span / unitMs)));
  const rev = [];
  for (let i = 0; i < count; i++) rev.push(weekAddUnit(end, unit, -i));
  rev.reverse();
  if (!rev.length) return { mode: 'zoom', title: WEEK_UNIT_META[unit].title, sub: WEEK_UNIT_META[unit].sub, labels: [''], counts: [0], axis: ['', '', ''] };
  const multiDay = (rev[rev.length - 1] - rev[0]) >= 86400000;
  const multiYear = rev[0].getFullYear() !== rev[rev.length - 1].getFullYear();
  const labels = rev.map(function (d) { return weekUnitLabel(d, unit, multiDay, multiYear); });
  const counts = new Array(rev.length).fill(0);
  const idx = {};
  rev.forEach(function (d, i) { idx[d.getTime()] = i; });
  items.forEach(function (x) {
    const t = Number(x.at) || 0;
    if (!t) return;
    const b = weekFloorUnit(new Date(t), unit);
    const i = idx[b.getTime()];
    if (i !== undefined) counts[i]++;
  });
  const meta = WEEK_UNIT_META[unit];
  const n = counts.length;
  return {
    mode: 'zoom', title: meta.title, sub: meta.sub, labels: labels, counts: counts,
    axis: [labels[0], labels[Math.floor((n - 1) / 2)], labels[n - 1]]
  };
}

function weekWorkBuckets(items) {
  const counts = [0, 0];
  items.forEach(function (x) {
    const day = new Date(Number(x.at) || 0).getDay();
    counts[(day === 0 || day === 6) ? 1 : 0]++;
  });
  return {
    mode: 'weekday', title: '工作日还是周末更热闹', sub: '按工作日 / 周末合并',
    labels: ['工作日', '周末'], counts: counts, axis: ['工作日', '', '周末']
  };
}

function weekZoomBuckets(items, days, since, mode, zoom, until) {
  const z = Number(zoom) || 0;
  if (mode === 'weekday') {
    if (z < 0) return weekWorkBuckets(items);
    return weekBuckets(items, days, since, 'weekday', 0, until);
  }
  const unit = (WEEK_MODE_ZOOM_UNITS[mode] || {})[String(z)];
  if (!unit) return weekBuckets(items, days, since, mode, 0, until);
  return weekUnitBuckets(items, days, since, unit, until);
}

function weekBuckets(items, days, since, mode, zoom, until) {
  const d = Number(days) || 7;
  const m = WEEK_MODE_NAME[mode] ? mode : weekDefaultMode(d);
  const start = since ? new Date(since) : new Date(Date.now() - d * 86400000);

  if (m === 'month') {
    const now = until ? new Date(until) : new Date();
    /* 12 个月档必须包含当前月：从当前月往前 11 个月排，
       不能从 365 天前的那个月排起，否则当前月会落到第 13 格被截掉。 */
    const baseY = d >= 365 ? now.getFullYear() : start.getFullYear();
    const baseM = d >= 365 ? now.getMonth() - 11 : start.getMonth();
    const span = d >= 365 ? 12 : Math.min(12, Math.max(1, (now.getFullYear() - baseY) * 12 + (now.getMonth() - baseM) + 1));
    const labels = [], counts = new Array(span).fill(0);
    for (let i = 0; i < span; i++) labels.push((new Date(baseY, baseM + i, 1).getMonth() + 1) + ' 月');
    items.forEach(function (x) {
      const t = new Date(Number(x.at) || 0);
      const idx = (t.getFullYear() - baseY) * 12 + (t.getMonth() - baseM);
      if (idx >= 0 && idx < span) counts[idx]++;
    });
    return { mode: m, title: '哪个月最热闹', sub: '按自然月合并',
      labels: labels, counts: counts, axis: [labels[0], labels[Math.floor((span - 1) / 2)], labels[span - 1]] };
  }

  if (m === 'day') {
    /* 按日期：每个自然日一根柱子。起点往后挪一天，保证最后一根是今天；
       否则 now - 7 天起算会正好把今天漏掉。 */
    const base = new Date(start.getFullYear(), start.getMonth(), start.getDate());
    /* 自定义日期是从当天 0 点开始，第一根就应该是这一天；预设档位从当前时刻倒推，才往后挪一天 */
    const fromMidnight = start.getHours() === 0 && start.getMinutes() === 0 && start.getSeconds() === 0;
    if (!fromMidnight) base.setDate(base.getDate() + 1);
    const n = Math.min(366, Math.max(1, d));
    const labels = [], counts = new Array(n).fill(0);
    for (let i = 0; i < n; i++) {
      const t = new Date(base.getFullYear(), base.getMonth(), base.getDate() + i);
      labels.push((t.getMonth() + 1) + '/' + t.getDate());
    }
    items.forEach(function (x) {
      const t = new Date(Number(x.at) || 0);
      const day = new Date(t.getFullYear(), t.getMonth(), t.getDate());
      const idx = Math.round((day - base) / 86400000);
      if (idx >= 0 && idx < n) counts[idx]++;
    });
    return { mode: m, title: '哪一天最热闹', sub: '按日期 · 每天收到多少条',
      labels: labels, counts: counts, axis: [labels[0], labels[Math.floor((n - 1) / 2)], labels[n - 1]] };
  }

  /* 小时、6 小时、15 分钟、5 分钟、周都走同一套时间轴分桶 */
  return weekUnitBuckets(items, d, since, m, until);
}

function weekTicks(bk) {
  const n = bk.counts.length;
  if (!n) return [''];
  if (n <= 7) return bk.labels.slice(0, n);
  const idx = [0, 0.25, 0.5, 0.75, 1].map(function (p) { return Math.round((n - 1) * p); });
  const out = [];
  idx.forEach(function (i) {
    if (out.indexOf(i) < 0) out.push(i);
  });
  return out.map(function (i) { return bk.labels[i] || ''; });
}

function weekScaleMax(v) {
  const n = Math.max(1, Number(v) || 1);
  if (n <= 5) return Math.ceil(n);
  const base = Math.pow(10, Math.floor(Math.log10(n)));
  const f = n / base;
  const step = f <= 1 ? 1 : (f <= 1.5 ? 1.5 : (f <= 2 ? 2 : (f <= 3 ? 3 : (f <= 5 ? 5 : (f <= 7.5 ? 7.5 : 10)))));
  const unit = step * base;
  return Math.ceil(n / unit) * unit;
}

function weekYValues(max) {
  const out = [];
  [0, 0.5, 1].forEach(function (p) {
    const v = Math.round(max * p);
    if (out.indexOf(v) < 0) out.push(v);
  });
  return out;
}

function weekHtml(w, meta, days) {
  const s = weekSummary(w.items);
  const d = Number((meta && meta.days) || days) || 7;
  const custom = !!(meta && meta.custom);
  const rangeName = weekRangeName(d, custom, meta && meta.since, meta && meta.until);
  if (!s.total) {
    return '<div class="upd-status">' + rangeName + '没有通知</div>';
  }
  const bk = weekZoomBuckets(w.items, d, meta && meta.since, WEEK_MODE_NAME[weekMode] ? weekMode : weekDefaultMode(d), weekZoom, meta && meta.until);
  const n = bk.counts.length;
  const maxBar = Math.max.apply(null, bk.counts) || 1;
  const peak = bk.counts.indexOf(maxBar);
  const scaleMax = weekScaleMax(maxBar);
  const yVals = weekYValues(scaleMax);
  const avail = (typeof el !== 'undefined' && el.weekStat && el.weekStat.clientWidth)
    ? Math.max(280, el.weekStat.clientWidth - 8) : 560;
  const baseW = Math.max(3, Math.round((avail / n) * 0.9));
  const chartW = Math.max(100, Math.round(n * baseW));
  const grid = yVals.map(function (v) {
    return '<i style="bottom:' + (scaleMax ? (v / scaleMax * 100) : 0) + '%"></i>';
  }).join('');
  const peakLabel = bk.labels[peak] || '—';
  const slotRank = weekSlotRank(bk, weekTopSlots);
  const topSlotLabel = (slotRank[0] && slotRank[0].label) || peakLabel;
  const cm = weekChartMeta(bk.mode === 'zoom'
    ? ((WEEK_MODE_ZOOM_UNITS[weekMode] || {})[String(weekZoom)] || weekMode)
    : (WEEK_MODE_NAME[weekMode] ? weekMode : weekDefaultMode(d)));
  const avg = Math.round((s.total / n) * 10) / 10;
  const types = ['mention', 'reply', 'like', 'follow', 'system', 'other'].filter(function (k) {
    return s.kinds[k];
  }).map(function (k) {
    return WEEK_KIND_NAME[k] + ' ' + s.kinds[k];
  }).join(' · ');

  function kpi(label, value, sub) {
    return '<div class="wk-kpi"><span>' + label + '</span><b title="' + escapeHtml(value) + '">'
      + escapeHtml(value) + '</b><i>' + escapeHtml(sub) + '</i></div>';
  }

  let rankMain = '<i>—</i>';
  let rankMore = '';
  if (!s.top.length) {
    rankMain = '<i>还没有人找你</i>';
  } else {
    const firstPerson = s.top[0];
    rankMain = '<b title="' + escapeHtml(firstPerson) + '">' + escapeHtml(firstPerson) + '</b>'
      + '<i>' + s.actors[firstPerson] + ' 条</i>';
    s.top.slice(1, weekTopPeople).forEach(function (name, i) {
      rankMore += '<div class="wk-rank-row">'
        + '<b class="wk-rank-no">' + (i + 2) + '</b>'
        + '<span class="wk-rank-name" title="' + escapeHtml(name) + '">' + escapeHtml(name) + '</span>'
        + '<em>' + s.actors[name] + ' 条</em></div>';
    });
  }

  let slotMain = '<i>—</i>';
  let slotMore = '';
  if (slotRank.length) {
    const firstSlot = slotRank[0];
    slotMain = '<b title="' + escapeHtml(firstSlot.label) + '">' + escapeHtml(firstSlot.label) + '</b>'
      + '<i>' + firstSlot.count + ' 条</i>';
    slotRank.slice(1).forEach(function (one, i) {
      slotMore += '<div class="wk-rank-row">'
        + '<b class="wk-rank-no">' + (i + 2) + '</b>'
        + '<span class="wk-rank-name" title="' + escapeHtml(one.label) + '">' + escapeHtml(one.label) + '</span>'
        + '<em>' + one.count + ' 条</em></div>';
    });
  }

  let html = '<div class="wk-kpis">'
    + kpi('这段时间', s.total + ' 条', rangeName)
    + '<div class="wk-kpi"><span>' + escapeHtml(cm.peak) + '</span>' + slotMain
    + (slotMore ? '<div class="wk-rank-list wk-rank-more">' + slotMore + '</div>' : '') + '</div>'
    + '<div class="wk-kpi"><span>最常找你</span>' + rankMain
    + (rankMore ? '<div class="wk-rank-list wk-rank-more">' + rankMore + '</div>' : '') + '</div>'
    + '</div>';

  html += '<div class="wk-chart">'
    + '<div class="wk-chart-head"><b>' + cm.title + '</b><span>' + rangeName + ' · 共 ' + n + ' 个时段</span></div>'
    + '<div class="wk-plot">'
    + '<div class="wk-yaxis">' + yVals.map(function (v) {
      return '<span style="bottom:' + (scaleMax ? (v / scaleMax * 100) : 0) + '%">' + v + '</span>';
    }).join('') + '</div>'
    + '<div class="wk-scroll"><div class="wk-canvas" style="width:max(100%,' + chartW + 'px)">'
    + '<div class="wk-bars"><div class="wk-grid">' + grid + '</div>'
    + '<div class="wk-hours' + (bk.mode === 'month' ? ' wk-months' : '') + '">' + bk.counts.map(function (count, i) {
      const hgt = count ? Math.max(2, Math.round(count / scaleMax * 100)) : 0;
      const lab = bk.labels[i] || '';
      return '<i style="height:' + hgt + '%' + (count ? '' : ';opacity:.25') + '" title="'
        + escapeHtml(lab + ' · ' + count + ' 条') + '" data-label="' + escapeHtml(lab) + '"></i>';
    }).join('') + '</div></div>'
    + '<div class="wk-axis">' + weekTicks(bk).map(function (t) {
      return '<span>' + escapeHtml(t) + '</span>';
    }).join('') + '</div>'
    + '</div></div></div>'
    + '<div class="wk-insight">平均' + cm.avg + ' ' + avg + ' 条；最热闹是 <b>'
    + escapeHtml(topSlotLabel) + '</b>，' + maxBar + ' 条。</div>'
    + '</div>';

  html += '<div class="wk-types"><b>消息类型</b>：' + escapeHtml(types || '暂无') + '</div>';
  if (meta && meta.partial) {
    html += '<div class="upd-status">消息太多，只统计了最近 ' + (w.items.length || 0) + ' 条</div>';
  }
  return html;
}

function currentWeekKey() {
  return weekCustom ? ('c:' + weekSince + ':' + weekUntil) : ('d:' + weekDays);
}

async function loadWeek(days, force, range, resetRange) {
  if (!el.weekStat) return;
  if (range && range.since && range.until) {
    weekCustom = true;
    weekSince = Number(range.since) || 0;
    weekUntil = Number(range.until) || 0;
  } else if (resetRange) {
    weekCustom = false;
    weekSince = 0;
    weekUntil = 0;
  }
  if (days) {
    weekDays = Number(days) || 7;
  }
  const target = weekDays;
  const rangeKey = currentWeekKey();
  if (el.weekSeg) markSeg(el.weekSeg, rangeKey.indexOf('d:') === 0 ? String(target) : 'custom');
  try { await chrome.storage.local.set({ weekDays: target }); } catch (e) { /* 记不住也无所谓 */ }
  /* 同一个范围已经拿过、也画在页面上了，就别再动它——不然设置页一保存、
     或者体检刷新，统计就被清空重拉，看着像一直在刷新 */
  const cached = weekData && Number(weekData.days || target) === target
    && !!weekData.custom === weekCustom
    && (!weekCustom || (Number(weekData.since) === weekSince && Number(weekData.until) === weekUntil));
  if (cached && !force) {
    if (el.weekStat.dataset.range !== rangeKey) refreshWeekChart();
    return;
  }
  /* 这个范围已经试过一次但没成（比如没登录），别因为别处保存设置就偷偷重试、把提示刷掉 */
  if (!force && weekTriedFor === rangeKey) return;
  weekTriedFor = rangeKey;
  el.weekStat.dataset.range = '';
  el.weekStat.innerHTML = '<div class="upd-status">正在问站点要' + weekRangeName(target, weekCustom, weekSince, weekUntil) + '的通知…</div>';
  const resp = await send({
    type: 'PC_WEEK', days: target,
    since: weekCustom ? weekSince : 0,
    until: weekCustom ? weekUntil : 0
  });
  /* 连点几个档位时，只认当前选中的那个：先点的请求晚回来也不算数 */
  if (rangeKey !== currentWeekKey()) return;
  if (!resp || !resp.ok) {
    weekData = null;
    el.weekStat.innerHTML = '<div class="upd-status bad">' + escapeHtml((resp && resp.error) || '拿不到数据') + '</div>';
    return;
  }
  weekData = Object.assign({}, resp, { custom: weekCustom });
  syncWeekDateInputs(weekData.since, weekData.until);
  el.weekStat.innerHTML = weekHtml(weekData, weekData, weekData.days || target);
  el.weekStat.dataset.range = rangeKey;
}

async function renderWeek() {
  let stored = 0, mode = '', storedZoom = 0;
  try {
    const g = await chrome.storage.local.get(['weekDays', 'weekMode', 'weekGranOff', 'weekTopSlots', 'weekTopPeople', 'weekZoomLevel']);
    if ([1, 7, 14, 30, 365].indexOf(Number(g.weekDays)) >= 0) stored = Number(g.weekDays);
    if (WEEK_MODE_NAME[g.weekMode]) {
      mode = g.weekMode;
      weekModeTouched = true;
    }
    if (Number.isFinite(Number(g.weekZoomLevel))) storedZoom = Math.max(-2, Math.min(2, Math.round(Number(g.weekZoomLevel))));
    if (Array.isArray(g.weekGranOff)) {
      weekGranOff = g.weekGranOff.filter(function (u) { return !!WEEK_MODE_NAME[u]; });
    }
    if (WEEK_TOP_SLOTS.indexOf(Number(g.weekTopSlots)) >= 0) weekTopSlots = Number(g.weekTopSlots);
    if (WEEK_TOP_PEOPLE.indexOf(Number(g.weekTopPeople)) >= 0) weekTopPeople = Number(g.weekTopPeople);
  } catch (e) { /* 用默认 */ }
  /* 读存储期间用户可能已经点了别的档位，不能拿旧值盖掉 */
  if (!weekTouched && stored) weekDays = stored;
  if (!weekTouched) {
    if (!mode) mode = weekDays >= 365 ? 'month' : 'day';
    setWeekMode(mode, false);
  }
  if (!weekZoomTouched) setWeekZoom(storedZoom, false);
  setWeekModeDefaultForRange(weekDays, true);
  renderWeekTopSeg();
  if (el.weekCustomBox) el.weekCustomBox.hidden = true;
  if (el.weekFrom && !el.weekFrom.value) {
    syncWeekDateInputs(Date.now() - weekDays * 86400000, Date.now());
  }
  loadWeek(weekDays);
}

/* 导出图片：先画成真实预览，用户确认后再下载。
   长名字和类型名按可用宽度截断，条数固定右对齐；内容多时画布自动加高。 */
let weekPreviewData = null;

function fitCanvasText(g, text, maxWidth) {
  const s = String(text == null ? '' : text);
  if (g.measureText(s).width <= maxWidth) return s;
  let lo = 0, hi = s.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (g.measureText(s.slice(0, mid) + '…').width <= maxWidth) lo = mid;
    else hi = mid - 1;
  }
  return s.slice(0, lo) + '…';
}

function drawWeekCanvas() {
  const d = Number(weekData.days || weekDays) || 7;
  const s = weekSummary(weekData.items);
  const mode = WEEK_MODE_NAME[weekMode] ? weekMode : weekDefaultMode(d);
  const bk = weekZoomBuckets(weekData.items, d, weekData.since, mode, weekZoom, weekData.until);
  const cm = weekChartMeta(bk.mode === 'zoom'
    ? ((WEEK_MODE_ZOOM_UNITS[mode] || {})[String(weekZoom)] || mode)
    : mode);
  const RED = '#FA322D', INK = '#16161A', MUT = '#6B6B73', LINE = '#ECECEF';
  const W = 1080, PAD = 24, GAP = 10, SCALE = 2;
  const rangeName = weekRangeName(d, weekData.custom, weekData.since, weekData.until);
  const maxBar = Math.max.apply(null, bk.counts) || 1;
  const peak = bk.counts.indexOf(maxBar);
  const peakLabel = bk.labels[peak] || '—';
  const slotRank = weekSlotRank(bk, weekTopSlots);
  const topSlotLabel = (slotRank[0] && slotRank[0].label) || peakLabel;
  const slotN = Math.min(weekTopSlots, slotRank.length);
  const peopleN = Math.min(weekTopPeople, s.top.length);
  const maxRows = Math.max(1, slotN, peopleN);
  const kpiH = 92 + (maxRows - 1) * 22;
  const topY = 58;
  const chartY = topY + kpiH + 10;
  const chartH = 356;
  const H = chartY + chartH + 46;
  const cv = document.createElement('canvas');
  cv.width = W * SCALE; cv.height = H * SCALE;
  const g = cv.getContext('2d');
  g.scale(SCALE, SCALE);
  g.fillStyle = '#FFFFFF'; g.fillRect(0, 0, W, H);

  const rr = function (x, y, w, h, r) {
    g.beginPath();
    g.moveTo(x + r, y);
    g.arcTo(x + w, y, x + w, y + h, r);
    g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r);
    g.arcTo(x, y, x + w, y, r);
    g.closePath();
  };

  /* 标题：和设置页一样，红色短竖条 + 通知统计 */
  g.fillStyle = RED; g.fillRect(PAD, 18, 4, 18);
  g.fillStyle = INK; g.font = '600 16px system-ui, "PingFang SC", "Microsoft YaHei", sans-serif';
  g.textAlign = 'left'; g.fillText('通知统计', PAD + 12, 34);
  g.fillStyle = MUT; g.font = '400 11px system-ui, "PingFang SC", sans-serif';
  g.textAlign = 'right';
  g.fillText(fitCanvasText(g, rangeName + ' · 共 ' + s.total + ' 条', 430), W - PAD, 34);
  g.textAlign = 'left';

  /* 三张 KPI 卡：外框、圆角、间距都照设置页来 */
  const cardW = (W - PAD * 2 - GAP * 2) / 3;
  const xs = [PAD, PAD + cardW + GAP, PAD + (cardW + GAP) * 2];
  g.lineWidth = 1;
  xs.forEach(function (x) {
    rr(x, topY, cardW, kpiH, 12);
    g.fillStyle = '#FFFFFF'; g.fill();
    g.strokeStyle = LINE; g.stroke();
  });

  function kpiCard(x, label, big, sub, rows, emptyText) {
    const ix = x + 12;
    const iw = cardW - 24;
    g.textAlign = 'left';
    g.fillStyle = MUT; g.font = '400 11px system-ui, "PingFang SC", sans-serif';
    g.fillText(label, ix, topY + 22);
    if (!big) {
      g.fillStyle = MUT; g.font = '400 11px system-ui, "PingFang SC", sans-serif';
      g.fillText(emptyText, ix, topY + 54);
      return;
    }
    g.fillStyle = INK; g.font = '700 20px system-ui, "PingFang SC", sans-serif';
    g.fillText(fitCanvasText(g, big, iw), ix, topY + 50);
    g.fillStyle = MUT; g.font = '400 11px system-ui, "PingFang SC", sans-serif';
    g.fillText(fitCanvasText(g, sub, iw), ix, topY + 70);
    rows.forEach(function (one, i) {
      const y = topY + 92 + i * 22;
      g.fillStyle = MUT; g.font = '600 10px system-ui, sans-serif';
      g.fillText(String(i + 2), ix, y);
      g.fillStyle = INK; g.font = '600 12px system-ui, "PingFang SC", sans-serif';
      g.fillText(fitCanvasText(g, one.label, iw - 68), ix + 18, y);
      g.fillStyle = MUT; g.font = '400 10px system-ui, sans-serif';
      g.textAlign = 'right';
      g.fillText(one.count + ' 条', x + cardW - 12, y);
      g.textAlign = 'left';
    });
  }

  kpiCard(xs[0], '这段时间', s.total + ' 条', rangeName, [], '');
  kpiCard(xs[1], cm.peak,
    slotRank[0] ? slotRank[0].label : '',
    slotRank[0] ? slotRank[0].count + ' 条' : '',
    slotRank.slice(1, weekTopSlots),
    '这段时间没有记录');
  kpiCard(xs[2], '最常找你',
    s.top[0] || '',
    s.top[0] ? s.actors[s.top[0]] + ' 条' : '',
    s.top.slice(1, weekTopPeople).map(function (name) {
      return { label: name, count: s.actors[name] };
    }),
    '还没有人找你');

  /* 图表卡：外框和页面里的图表卡一致 */
  rr(PAD, chartY, W - PAD * 2, chartH, 12);
  g.fillStyle = '#FFFFFF'; g.fill();
  g.strokeStyle = LINE; g.stroke();
  g.fillStyle = INK; g.font = '600 13px system-ui, "PingFang SC", sans-serif';
  g.textAlign = 'left'; g.fillText(cm.title, PAD + 16, chartY + 26);
  g.fillStyle = MUT; g.font = '400 11px system-ui, "PingFang SC", sans-serif';
  g.textAlign = 'right';
  g.fillText(fitCanvasText(g, rangeName + ' · ' + bk.counts.length + ' 个时段', 360), W - PAD - 16, chartY + 26);
  g.textAlign = 'left';

  const plotX = PAD + 64;
  const plotW = W - PAD * 2 - 80;
  const plotTop = chartY + 54;
  const plotBottom = chartY + 258;
  const plotH = plotBottom - plotTop;
  const scaleMax = weekScaleMax(maxBar);
  const yVals = weekYValues(scaleMax);

  g.strokeStyle = LINE; g.lineWidth = 1;
  yVals.forEach(function (v) {
    const gy = plotBottom - (v / scaleMax) * plotH;
    g.setLineDash([4, 7]);
    g.beginPath(); g.moveTo(plotX, gy); g.lineTo(plotX + plotW, gy); g.stroke();
    g.setLineDash([]);
    g.fillStyle = MUT; g.font = '400 11px system-ui, sans-serif';
    g.textAlign = 'right';
    g.fillText(String(v), plotX - 14, gy + 4);
  });
  g.textAlign = 'left';
  g.strokeStyle = '#C9C9CE'; g.lineWidth = 1;
  g.beginPath();
  g.moveTo(plotX, plotTop);
  g.lineTo(plotX, plotBottom);
  g.lineTo(plotX + plotW, plotBottom);
  g.stroke();

  const bw = plotW / bk.counts.length;
  const gap = bw >= 8 ? 2 : 0;
  const barW = Math.max(1, bw - gap * 2);
  bk.counts.forEach(function (n, i) {
    const h = n ? Math.max(2, Math.round(n / scaleMax * plotH)) : 0;
    g.fillStyle = n ? RED : LINE;
    if (h) g.fillRect(plotX + i * bw + gap, plotBottom - h, barW, h);
  });

  g.fillStyle = MUT; g.font = '400 11px system-ui, sans-serif';
  const ticks = weekTicks(bk);
  ticks.forEach(function (label, i) {
    const last = ticks.length - 1;
    g.textAlign = i === 0 ? 'left' : (i === last ? 'right' : 'center');
    g.fillText(fitCanvasText(g, label, 120), plotX + plotW * (last ? i / last : 0), plotBottom + 22);
  });
  g.textAlign = 'left';

  g.fillStyle = MUT; g.font = '400 11px system-ui, "PingFang SC", sans-serif';
  g.fillText(fitCanvasText(g, '平均' + cm.avg + ' ' + (Math.round((s.total / bk.counts.length) * 10) / 10) + ' 条；最热闹是 ' + topSlotLabel + '，' + maxBar + ' 条。', plotW), PAD + 16, chartY + 306);

  const types = ['mention', 'reply', 'like', 'follow', 'system', 'other'].filter(function (k) {
    return s.kinds[k];
  }).map(function (k) {
    return WEEK_KIND_NAME[k] + ' ' + s.kinds[k];
  }).join(' · ');
  g.fillStyle = MUT; g.font = '400 11px system-ui, "PingFang SC", sans-serif';
  g.fillText(fitCanvasText(g, '消息类型：' + (types || '暂无'), W - PAD * 2 - 32), PAD + 16, chartY + 330);

  g.fillStyle = MUT; g.font = '400 10px system-ui, sans-serif';
  g.fillText('数据来自 Pickcat 站点的通知列表 · 由 pickcat 通知生成 · 只读，不上传', PAD, H - 18);

  return { canvas: cv, total: s.total, days: d };
}

function openWeekPreview() {
  if (!weekData || !Array.isArray(weekData.items) || !weekData.items.length) {
    el.weekStat.insertAdjacentHTML('afterbegin', '<div class="upd-status bad">先拉一遍有数据再导</div>');
    return;
  }
  /* 刚切了时间段、数据还没回来时，别把上一个范围的图导出去 */
  if (!el.weekStat.dataset.range || el.weekStat.dataset.range !== currentWeekKey()) {
    el.weekStat.insertAdjacentHTML('afterbegin', '<div class="upd-status bad">新选的时间段还在拉，等出来再导</div>');
    return;
  }
  const built = drawWeekCanvas();
  const d = new Date();
  const pad = function (n) { return (n < 10 ? '0' : '') + n; };
  const span = built.days >= 365 ? 'year' : (built.days + 'd');
  const name = 'pickcat-stats-' + span + '-' + d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate()) + '.png';
  const url = built.canvas.toDataURL('image/png');
  weekPreviewData = { url: url, name: name, width: built.canvas.width, height: built.canvas.height, total: built.total };
  if (el.weekPreviewImg) el.weekPreviewImg.src = url;
  if (el.weekPreviewMeta) {
    const modeText = WEEK_MODE_NAME[weekMode] || '按天';
    el.weekPreviewMeta.textContent = built.canvas.width + '×' + built.canvas.height
      + ' · 共 ' + built.total + ' 条 · ' + modeText
      + ' · 含已读和系统通知 · ' + name;
  }
  if (el.weekPreview) el.weekPreview.classList.add('show');
}

function closeWeekPreview() {
  if (el.weekPreview) el.weekPreview.classList.remove('show');
  if (el.weekPreviewImg) el.weekPreviewImg.removeAttribute('src');
  weekPreviewData = null;
}

function saveWeekPreview() {
  if (!weekPreviewData || !weekPreviewData.url) return;
  const a = document.createElement('a');
  a.href = weekPreviewData.url;
  a.download = weekPreviewData.name;
  a.click();
  closeWeekPreview();
}

/* 保留旧函数名给按钮绑定用：现在它只打开预览，不再直接下载 */
function exportWeek() {
  openWeekPreview();
}
function escapeHtml(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
  });
}

/* 静音名单：作者和帖子/作品两排，点 × 就放出来 */
function muteChip(label, tip, onDel) {
  const chip = document.createElement('span');
  chip.className = 'kw-chip';
  const text = document.createElement('span');
  text.textContent = label;
  const del = document.createElement('button');
  del.type = 'button';
  del.className = 'kw-del';
  del.textContent = '×';
  del.title = tip;
  del.addEventListener('click', onDel);
  chip.appendChild(text);
  chip.appendChild(del);
  return chip;
}

function renderMutes(s) {
  const authors = Array.isArray(s.muteAuthors) ? s.muteAuthors : [];
  const items = Array.isArray(s.muteItems) ? s.muteItems : [];

  el.muteAuthors.innerHTML = '';
  if (!authors.length) {
    const p = document.createElement('span');
    p.className = 'dnd-hint';
    p.textContent = '还没静音任何作者';
    el.muteAuthors.appendChild(p);
  }
  authors.forEach(function (m) {
    el.muteAuthors.appendChild(muteChip(m.name || m.id, '取消静音', function () {
      unmute({ kind: 'author', id: m.id });
    }));
  });

  el.muteItems.innerHTML = '';
  if (!items.length) {
    const p = document.createElement('span');
    p.className = 'dnd-hint';
    p.textContent = '还没静音任何帖子';
    el.muteItems.appendChild(p);
  }
  items.forEach(function (m) {
    const tag = m.kind === 'work' ? '作品' : '帖子';
    el.muteItems.appendChild(muteChip(tag + ' · ' + (m.label || m.id), '取消静音', function () {
      unmute({ kind: 'item', itemKind: m.kind, id: m.id });
    }));
  });
}

async function unmute(q) {
  const resp = await send({ type: 'PC_MUTE_DEL', kind: q.kind, itemKind: q.itemKind, id: q.id });
  if (resp.settings) renderMutes(resp.settings);
}

/* 粘一条链接就加：个人主页静音此人，帖子/作品静音这一条；
   认不出来就当作者 id 手填。加完顺手清空输入框。 */
function muteTip(text) {
  if (!el.muteTip) return;
  el.muteTip.textContent = text;
  window.clearTimeout(muteTip._t);
  muteTip._t = window.setTimeout(function () {
    if (el.muteTip) el.muteTip.textContent = '粘一条链接，按＋就加进名单';
  }, 2600);
}

function parseMuteInput(raw) {
  const t = String(raw || '').trim().replace(/[?#].*$/, '');
  if (!t) return null;
  const seg = t.replace(/^https?:\/\/[^/]+/i, '');
  let m = /^\/(?:profile|user|u)\/([A-Za-z0-9_-]{4,})/i.exec(seg);
  if (m) return { author: { id: m[1], name: '' } };
  m = /^\/forum\/post\/([A-Za-z0-9_-]{4,})/i.exec(seg);
  if (m) return { item: { kind: 'topic', id: m[1], label: '' } };
  m = /^\/works?\/([A-Za-z0-9_-]{4,})/i.exec(seg);
  if (m) return { item: { kind: 'work', id: m[1], label: '' } };
  m = /^\/?([A-Za-z0-9_-]{6,})$/.exec(seg);
  if (m) return { author: { id: m[1], name: '' } };
  return null;
}

async function addMute() {
  if (!el.muteInput) return;
  const q = parseMuteInput(el.muteInput.value);
  if (!q) {
    muteTip('没认出这条：粘个人主页 / 帖子 / 作品的地址，或者填作者 id');
    return;
  }
  const resp = await send(Object.assign({ type: 'PC_MUTE_ADD' }, q));
  if (resp && resp.settings) renderMutes(resp.settings);
  el.muteInput.value = '';
  muteTip(q.author ? '已静音这个人' : (q.item.kind === 'work' ? '已静音这个作品' : '已静音这个帖子'));
}

/* 备份：把这个页面能设的东西原样导成 JSON；导入前只挑认识的字段，由后台再清洗一遍 */
function exportSettings() {
  const s = settings || {};
  const out = {
    __pickcat: 'pickcat-notify/settings',
    __version: (chrome.runtime.getManifest().version || ''),
    __at: new Date().toISOString(),
    settings: {
      enabled: s.enabled,
      notify: s.notify,
      notifyTypes: s.notifyTypes,
      notifyMax: s.notifyMax,
      badge: s.badge,
      sound: s.sound,
      intervalMin: s.intervalMin,
      mode: s.mode,
      chain: s.chain,
      keywords: s.keywords,
      dndEnabled: s.dndEnabled,
      dndSegments: s.dndSegments,
      dndAllowTypes: s.dndAllowTypes,
      muteAuthors: s.muteAuthors,
      muteItems: s.muteItems,
      siteSkin: s.siteSkin,
      siteSkinStyle: s.siteSkinStyle,
      notifyTarget: s.notifyTarget,
      toast: s.toast,
      pushOn: s.pushOn,
      pushUrl: s.pushUrl,
      followTopics: s.followTopics,
      /* 旧版单段免打扰也一起带上，否则 dndSegments 还是 null 的配置导过去会丢时间 */
      dndStart: s.dndStart,
      dndEnd: s.dndEnd
    }
  };
  const blob = new Blob([JSON.stringify(out, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'pickcat-notify-settings-' + new Date().toISOString().slice(0, 10) + '.json';
  a.click();
  setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
  el.ioStatus.textContent = '已导出';
}

async function importSettings(file) {
  try {
    const text = await file.text();
    const data = JSON.parse(text);
    const body = data && data.settings ? data.settings : data;
    if (!body || typeof body !== 'object') throw new Error('这不是设置文件');
    const resp = await send({ type: 'PC_IMPORT', data: body });
    if (resp.settings) {
      renderSettings(resp.settings);
      el.ioStatus.textContent = '导入完成：' + file.name;
    } else {
      el.ioStatus.textContent = '导入失败，后台没返回设置';
    }
  } catch (e) {
    el.ioStatus.textContent = '导入失败：' + (e.message || '文件读不懂');
  }
}

function renderDiag(d) {
  const s = d.state || {};
  const alarm = d.alarm;
  const lines = [];

  if (alarm) {
    const want = Number(alarm.want) || Number(alarm.period);
    const fast = want < Number(alarm.period);
    const eff = fast ? want : Number(alarm.period);
    lines.push(row('ok', '定时任务', '运行中 · 每 ' + stepText(eff)
      + (fast ? '（计时器执行，闹钟 ' + stepText(alarm.period) + ' 兜底）' : '')
      + ' · 下次 ' + clock(alarm.when)));
  } else {
    lines.push(row('bad', '定时任务', '没有注册（总开关可能关着）'));
  }

  if (s.lastCheck) {
    lines.push(row(s.error ? 'bad' : 'ok', '最近检查', clock(s.lastCheck) + ' · 读到 <b>' + (s.unread || 0) + '</b> 条未读'));
    if (s.via) lines.push(row('ok', '读取方式', VIA[s.via] || s.via));
  } else {
    lines.push(row('', '最近检查', '还没检查过'));
  }

  if (s.error) {
    lines.push(row('bad', '错误', escapeHtml(s.error)));
  }

  el.diag.innerHTML = lines.join('<br>');
}

async function refreshDiag(paintSettings) {
  const d = await send({ type: 'PC_DIAG' });
  /* 只有第一次打开（paintSettings）才整块重画设置。5 秒一次的体检只更新下面那几行，
     否则设置里的东西（比如通知统计）会被反复清空重拉，看着就是一直在刷新 */
  if (paintSettings && d.settings) renderSettings(d.settings);
  renderDiag(d);
  return d;
}

async function save(patch) {
  const resp = await send({ type: 'PC_SAVE', patch: patch });
  if (resp.settings) renderSettings(resp.settings);
  await refreshDiag();
}

/* 快捷档 */
el.intervalSeg.addEventListener('click', function (e) {
  const b = e.target.closest('button');
  if (!b || !b.dataset.v) return;
  markSeg(el.intervalSeg, b.dataset.v);
  save({ intervalMin: Number(b.dataset.v) });
});

/* 检查方式：默认「智能」，其他方式收在弹窗里，可以勾几个、按勾的先后排顺序 */
el.modeSeg.addEventListener('click', function (e) {
  const b = e.target.closest('button');
  if (!b || !b.dataset.v) return;
  save({ mode: b.dataset.v });
});

let pick = [];

function renderPick() {
  Array.prototype.forEach.call(el.modeMask.querySelectorAll('.pick'), function (b) {
    const idx = pick.indexOf(b.dataset.v);
    b.classList.toggle('on', idx >= 0);
    const ord = b.querySelector('.ord');
    if (ord) ord.textContent = idx >= 0 ? String(idx + 1) : '';
  });
  el.modeApply.textContent = pick.length === 2 ? '两项都勾了，就是智能' : (pick.length ? '用这套顺序' : '先勾一个');
}

/* 面板从「其他方式…」那个按钮的位置长出来：算出按钮相对屏幕中心的方向，
   换算成位移和缩放原点，交给 CSS 跑那 0.46 秒 */
function aimSheetFrom() {
  const btn = el.modeOther;
  const mask = el.modeMask;
  if (!btn || !mask) return;
  const w = window.innerWidth;
  const h = window.innerHeight;
  const b = btn.getBoundingClientRect();
  let dx = (b.left + b.width / 2) - w / 2;
  let dy = (b.top + b.height / 2) - h / 2;
  const maxX = w * 0.30;
  const maxY = h * 0.26;
  if (dx > maxX) dx = maxX;
  if (dx < -maxX) dx = -maxX;
  if (dy > maxY) dy = maxY;
  if (dy < -maxY) dy = -maxY;
  const sw = Math.min(400, w - 44);
  let ox = 50 + dx / sw * 100;
  let oy = 50 + dy / (h * 0.55) * 55;
  if (ox < 6) ox = 6;
  if (ox > 94) ox = 94;
  if (oy < 6) oy = 6;
  if (oy > 94) oy = 94;
  mask.style.setProperty('--mx', Math.round(dx) + 'px');
  mask.style.setProperty('--my', Math.round(dy) + 'px');
  mask.style.setProperty('--ox', Math.round(ox) + '%');
  mask.style.setProperty('--oy', Math.round(oy) + '%');
}

function openMask() {
  const s = settings || {};
  let mode = s.mode || 'smart';
  const rawChain = Array.isArray(s.chain) ? s.chain : [];
  if (mode === 'window' || rawChain.indexOf('window') >= 0) mode = 'smart';
  const chain = rawChain.filter(function (k) {
    return k === 'page' || k === 'direct';
  });
  if (mode === 'custom' && chain.length) pick = chain.slice();
  else if (mode === 'page' || mode === 'direct') pick = [mode];
  else pick = ['page', 'direct'];
  renderPick();
  aimSheetFrom();
  el.modeMask.classList.add('show');
}
function closeMask() { el.modeMask.classList.remove('show'); }

el.modeOther.addEventListener('click', openMask);
el.modeMask.addEventListener('click', function (e) {
  if (e.target === el.modeMask) { closeMask(); return; }
  const b = e.target.closest('.pick');
  if (!b) return;
  const v = b.dataset.v;
  const i = pick.indexOf(v);
  if (i >= 0) pick.splice(i, 1); else pick.push(v);
  renderPick();
});
el.modeApply.addEventListener('click', function () {
  if (!pick.length) return;
  const chain = pick.slice();
  closeMask();
  save({ chain: chain });
});
el.modeBack.addEventListener('click', function () {
  closeMask();
  save({ mode: 'smart' });
});
document.addEventListener('keydown', function (e) {
  if (e.key !== 'Escape') return;
  if (el.weekPreview && el.weekPreview.classList.contains('show')) { closeWeekPreview(); return; }
  closeMask();
});

el.maxSeg.addEventListener('click', function (e) {
  const b = e.target.closest('button');
  if (!b || !b.dataset.v) return;
  markSeg(el.maxSeg, b.dataset.v);
  save({ notifyMax: Number(b.dataset.v) });
});

el.mergeSeg.addEventListener('click', function (e) {
  const b = e.target.closest('button');
  if (!b || b.dataset.v === undefined) return;
  markSeg(el.mergeSeg, b.dataset.v);
  save({ mergeWindowMin: Number(b.dataset.v) });
});

el.toastCapSeg.addEventListener('click', function (e) {
  const b = e.target.closest('button');
  if (!b || !b.dataset.v) return;
  markSeg(el.toastCapSeg, b.dataset.v);
  save({ toastCap: Number(b.dataset.v) });
});

if (el.toastToneSeg) el.toastToneSeg.addEventListener('click', function (e) {
  const b = e.target.closest('button');
  if (!b || !b.dataset.v) return;
  markSeg(el.toastToneSeg, b.dataset.v);
  save({ toastTone: b.dataset.v });
});

[['swNotify', 'notify'], ['swBadge', 'badge'], ['swSound', 'sound'], ['swSiteSkin', 'siteSkin']]
  .forEach(function (pair) {
    const node = el[pair[0]];
    node.addEventListener('click', function () {
      const next = !node.classList.contains('on');
      node.classList.toggle('on', next);
      const patch = {};
      patch[pair[1]] = next;
      save(patch);
    });
  });

/* 五类消息单独开 / 关 */
[['swMention', 'mention'], ['swReply', 'reply'], ['swLike', 'like'], ['swFollow', 'follow'], ['swSystem', 'system']]
  .forEach(function (pair) {
    const node = el[pair[0]];
    node.addEventListener('click', function () {
      const next = !node.classList.contains('on');
      node.classList.toggle('on', next);
      const nt = Object.assign({ mention: true, reply: true, like: true, follow: true, system: true }, (settings && settings.notifyTypes) || {});
      nt[pair[1]] = next;
      save({ notifyTypes: nt });
    });
  });

/* ---------- 点通知去哪 ---------- */
el.tgtSeg.addEventListener('click', function (e) {
  const b = e.target.closest('button');
  if (!b || !b.dataset.v) return;
  markSeg(el.tgtSeg, b.dataset.v);
  save({ notifyTarget: b.dataset.v });
});

[['swToast', 'toast'], ['swToastSound', 'toastSound'], ['swPush', 'pushOn'], ['swDigest', 'digestOn']].forEach(function (pair) {
  const node = el[pair[0]];
  if (!node) return;
  node.addEventListener('click', function () {
    const next = !node.classList.contains('on');
    node.classList.toggle('on', next);
    const patch = {};
    patch[pair[1]] = next;
    save(patch);
  });
});

if (el.pushSave) el.pushSave.addEventListener('click', savePush);

if (el.pushTest) el.pushTest.addEventListener('click', async function () {
  const resp = await send({ type: 'PC_PUSH_TEST' });
  pushTip(resp && resp.ok ? '已经发出去一条，看手机' : ('没发出去：' + ((resp && resp.error) || '地址没填或没权限')));
});

if (el.toastTry) el.toastTry.addEventListener('click', async function () {
  const resp = await send({ type: 'PC_TOAST_TEST' });
  el.toastTip.textContent = resp && resp.ok
    ? '已发到 ' + (resp.n || 0) + ' 个 Pickcat 页面'
    : '没发出去：先把 Pickcat 页面开着一个';
});

if (el.digestTime) el.digestTime.addEventListener('change', function () {
  const v = el.digestTime.value || '20:00';
  save({ digestTime: v });
  if (el.digestTip) el.digestTip.textContent = '每天 ' + v + ' 左右推送';
});

if (el.digestTry) el.digestTry.addEventListener('click', async function () {
  if (el.digestTip) el.digestTip.textContent = '正在汇总最近 24 小时…';
  const resp = await send({ type: 'PC_DIGEST_NOW' });
  if (!el.digestTip) return;
  if (resp && resp.ok) {
    el.digestTip.textContent = resp.total
      ? ('已发出：' + resp.total + ' 条，看系统通知')
      : '已发出一条（最近 24 小时没有通知）';
  } else {
    el.digestTip.textContent = '没发成：' + ((resp && resp.error) || '站点可能没登录');
  }
});

if (el.weekSeg) el.weekSeg.addEventListener('click', function (e) {
  const b = e.target.closest('button');
  if (!b || !b.dataset.d) return;
  weekTouched = true;
  const d = Number(b.dataset.d);
  setWeekModeDefaultForRange(d);
  loadWeek(d, true, null, true);
  if (el.weekCustomBox) el.weekCustomBox.hidden = true;
  if (el.weekCustomToggle) el.weekCustomToggle.textContent = '自选日期';
});
if (el.weekCustomToggle) el.weekCustomToggle.addEventListener('click', function () {
  if (!el.weekCustomBox) return;
  const show = el.weekCustomBox.hidden;
  el.weekCustomBox.hidden = !show;
  el.weekCustomToggle.textContent = show ? '收起日期' : '自选日期';
  if (show && el.weekFrom) el.weekFrom.focus();
});
if (el.weekApply) el.weekApply.addEventListener('click', function () {
  const from = el.weekFrom && el.weekFrom.value;
  const to = el.weekTo && el.weekTo.value;
  if (!from || !to) {
    el.weekStat.innerHTML = '<div class="upd-status bad">先把开始和结束日期都选上</div>';
    return;
  }
  const since = new Date(from + 'T00:00:00').getTime();
  const until = new Date(to + 'T23:59:59.999').getTime();
  if (!(since > 0) || !(until > 0) || since > until) {
    el.weekStat.innerHTML = '<div class="upd-status bad">开始日期不能晚于结束日期</div>';
    return;
  }
  const days = Math.max(1, Math.min(3650, Math.ceil((until - since) / 86400000)));
  weekTouched = true;
  if (el.weekCustomBox) el.weekCustomBox.hidden = false;
  if (el.weekCustomToggle) el.weekCustomToggle.textContent = '收起日期';
  setWeekModeDefaultForRange(days);
  loadWeek(days, true, { since: since, until: until });
});
if (el.weekModeSeg) el.weekModeSeg.addEventListener('click', function (e) {
  const b = e.target.closest('button');
  if (!b || !b.dataset.m) return;
  weekTouched = true;
  weekZoomTouched = true;
  weekModeTouched = true;
  setWeekMode(b.dataset.m, true);
  setWeekZoom(0, true);
  refreshWeekChart();
});
if (el.weekZoomOut) el.weekZoomOut.addEventListener('click', function () {
  weekZoomTouched = true;
  setWeekZoom(weekZoom - 1, true);
});
if (el.weekZoomIn) el.weekZoomIn.addEventListener('click', function () {
  weekZoomTouched = true;
  setWeekZoom(weekZoom + 1, true);
});
if (el.weekZoomReset) el.weekZoomReset.addEventListener('click', function () {
  weekZoomTouched = true;
  setWeekZoom(0, true);
});
/* 图表左右拖动：鼠标和触摸都走 Pointer Events，不拦截页面上下滚动 */
if (el.weekStat) {
  el.weekStat.addEventListener('pointerdown', function (e) {
    const sc = e.target.closest && e.target.closest('.wk-scroll');
    if (!sc || e.button !== 0) return;
    weekDrag = { sc: sc, x: e.clientX, left: sc.scrollLeft, id: e.pointerId, moved: false };
    sc.classList.add('dragging');
    try { sc.setPointerCapture(e.pointerId); } catch (err) { /* 老浏览器不支持就算了 */ }
  });
  el.weekStat.addEventListener('pointermove', function (e) {
    if (!weekDrag || weekDrag.id !== e.pointerId) return;
    const dx = e.clientX - weekDrag.x;
    if (Math.abs(dx) > 3) weekDrag.moved = true;
    if (!weekDrag.moved) return;
    e.preventDefault();
    weekDrag.sc.scrollLeft = weekDrag.left - dx;
  });
  function endWeekDrag(e) {
    if (!weekDrag || weekDrag.id !== e.pointerId) return;
    weekDrag.sc.classList.remove('dragging');
    try { weekDrag.sc.releasePointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    weekDrag = null;
  }
  el.weekStat.addEventListener('pointerup', endWeekDrag);
  el.weekStat.addEventListener('pointercancel', endWeekDrag);
}

if (el.weekTopSlotsSeg) el.weekTopSlotsSeg.addEventListener('click', function (e) {
  const b = e.target.closest('button');
  if (!b || !b.dataset.v) return;
  setWeekTop('slots', b.dataset.v, true);
});
if (el.weekTopPeopleSeg) el.weekTopPeopleSeg.addEventListener('click', function (e) {
  const b = e.target.closest('button');
  if (!b || !b.dataset.v) return;
  setWeekTop('people', b.dataset.v, true);
});

if (el.weekGranBtn) el.weekGranBtn.addEventListener('click', function () {
  if (!el.weekGranBox) return;
  const show = el.weekGranBox.hidden;
  el.weekGranBox.hidden = !show;
  el.weekGranBtn.textContent = show ? '收起粒度' : '选粒度';
  if (show) renderWeekGranBox(weekDays);
});

if (el.weekGranBox) el.weekGranBox.addEventListener('change', function (e) {
  const box = e.target && e.target.closest ? e.target.closest('input[data-g]') : null;
  if (!box) return;
  const unit = box.dataset.g;
  const all = weekAllModeOptions(weekDays);
  if (box.checked) {
    weekGranOff = weekGranOff.filter(function (u) { return u !== unit; });
  } else {
    const remaining = all.filter(function (o) {
      return o.unit !== unit && weekGranOff.indexOf(o.unit) < 0;
    });
    if (!remaining.length) {
      box.checked = true;
      return;
    }
    if (weekGranOff.indexOf(unit) < 0) weekGranOff.push(unit);
  }
  saveWeekGranOff();
  setWeekModeDefaultForRange(weekDays, true);
  renderWeekGranBox(weekDays);
  refreshWeekChart();
});

if (el.weekLoad) el.weekLoad.addEventListener('click', function () { weekTouched = true; loadWeek(weekDays, true); });
if (el.weekSave) el.weekSave.addEventListener('click', exportWeek);
if (el.weekPreviewClose) el.weekPreviewClose.addEventListener('click', closeWeekPreview);
if (el.weekPreviewSave) el.weekPreviewSave.addEventListener('click', saveWeekPreview);
if (el.weekPreview) {
  el.weekPreview.addEventListener('click', function (e) {
    if (e.target === el.weekPreview) closeWeekPreview();
  });
}

if (el.followAdd) el.followAdd.addEventListener('click', addFollow);
if (el.followInput) el.followInput.addEventListener('keydown', function (e) {
  if (e.key === 'Enter') { e.preventDefault(); addFollow(); }
});

/* ---------- 关注关键词：标签列表，一次能粘一串 ---------- */
const KW_MAX = 10;

function kwWords() {
  return Array.isArray(settings && settings.keywords) ? settings.keywords.filter(Boolean) : [];
}

function renderKw() {
  if (!el.kwList) return;
  const words = kwWords();
  el.kwList.innerHTML = '';
  if (!words.length) {
    const p = document.createElement('span');
    p.className = 'dnd-hint';
    p.textContent = '还没有关键词。';
    el.kwList.appendChild(p);
    return;
  }
  words.forEach(function (w, i) {
    const chip = document.createElement('span');
    chip.className = 'kw-chip';
    const text = document.createElement('span');
    text.textContent = w;
    const del = document.createElement('button');
    del.type = 'button';
    del.className = 'kw-del';
    del.textContent = '×';
    del.title = '删掉「' + w + '」';
    del.addEventListener('click', function () {
      const next = kwWords().slice();
      next.splice(i, 1);
      if (settings) settings.keywords = next;
      renderKw();
      save({ keywords: next });
    });
    chip.appendChild(text);
    chip.appendChild(del);
    el.kwList.appendChild(chip);
  });
}

/* 逗号、顿号、分号、换行都当分隔；重名跳过，超过 10 个就停 */
function addKeywords() {
  if (!el.kwInput) return;
  const raw = el.kwInput.value;
  el.kwInput.value = '';
  const words = String(raw || '').split(/[,，、;；\n]+/)
    .map(function (s) { return s.trim(); })
    .filter(Boolean);
  if (!words.length) return;
  const cur = kwWords().slice();
  let added = 0;
  words.forEach(function (w) {
    if (cur.length >= KW_MAX) return;
    if (cur.some(function (x) { return String(x).toLowerCase() === w.toLowerCase(); })) return;
    cur.push(w);
    added += 1;
  });
  if (!added) return;
  if (settings) settings.keywords = cur;
  renderKw();
  save({ keywords: cur });
}

if (el.kwAdd) el.kwAdd.addEventListener('click', addKeywords);
if (el.muteAdd) el.muteAdd.addEventListener('click', addMute);
if (el.muteInput) {
  el.muteInput.addEventListener('keydown', function (e) {
    if (e.key !== 'Enter' || e.isComposing) return;
    e.preventDefault();
    addMute();
  });
}
if (el.kwInput) {
  el.kwInput.addEventListener('keydown', function (e) {
    if (e.key !== 'Enter' || e.isComposing) return;
    e.preventDefault();
    addKeywords();
  });
}

/* ---------- 免打扰：多区段 + 按星期 ----------
   每段 { id, on, start, end, days }，days 用 0-6，0 是周日。
   旧数据只有 dndStart / dndEnd 一段，读的时候自动当成「每天一段」。 */
const DND_WEEK = ['日', '一', '二', '三', '四', '五', '六'];
const DND_DAYS = [0, 1, 2, 3, 4, 5, 6];
const DND_TIME_RE = /^\d{2}:\d{2}$/;
const DND_MAX = 8;

function dndNormalize(list) {
  const src = Array.isArray(list) ? list : [];
  const out = [];
  src.slice(0, DND_MAX).forEach(function (seg, i) {
    if (!seg || typeof seg !== 'object') return;
    const days = Array.isArray(seg.days) ? seg.days.filter(function (d) { return d >= 0 && d <= 6; }) : [];
    out.push({
      id: String(seg.id || 'seg' + i + '_' + Math.random().toString(36).slice(2, 6)),
      on: seg.on !== false,
      start: DND_TIME_RE.test(seg.start) ? seg.start : '22:30',
      end: DND_TIME_RE.test(seg.end) ? seg.end : '07:00',
      days: days.length ? days.slice().sort(function (a, b) { return a - b; }) : DND_DAYS.slice()
    });
  });
  return out;
}

function dndNow() {
  const s = settings || {};
  if (Array.isArray(s.dndSegments)) return dndNormalize(s.dndSegments);
  return [{
    id: 'legacy',
    on: true,
    start: s.dndStart || '22:30',
    end: s.dndEnd || '07:00',
    days: DND_DAYS.slice()
  }];
}

/* 渲染签名：内容没变就不重建，免得点星期 / 回读设置时把正在编辑的那行顶掉 */
let dndSig = '';
function dndSignature(list) {
  return JSON.stringify(list.map(function (s) { return [s.on, s.start, s.end, s.days]; }));
}

function dndSave(list) {
  const clean = dndNormalize(list);
  dndSig = dndSignature(clean);
  if (settings) settings.dndSegments = clean;
  const first = clean[0];
  save({
    dndSegments: clean,
    dndStart: first ? first.start : ((settings && settings.dndStart) || '22:30'),
    dndEnd: first ? first.end : ((settings && settings.dndEnd) || '07:00')
  });
}

function renderDnd() {
  if (!el.dndList) return;
  const list = dndNow();
  const sig = dndSignature(list);
  if (sig === dndSig && el.dndList.childElementCount) return;
  dndSig = sig;
  el.dndList.innerHTML = '';

  if (!list.length) {
    const p = document.createElement('span');
    p.className = 'dnd-hint';
    p.textContent = '还没有区段，点下面「添加区段」建一段，比如 22:30 → 07:00 只在工作日生效。';
    el.dndList.appendChild(p);
    return;
  }

  list.forEach(function (seg, idx) {
    const row = document.createElement('div');
    row.className = 'dnd-row' + (seg.on ? '' : ' is-off');

    const on = document.createElement('input');
    on.type = 'checkbox';
    on.checked = seg.on;
    on.title = '这一段的开关';
    on.addEventListener('change', function () {
      list[idx].on = on.checked;
      row.classList.toggle('is-off', !on.checked);
      dndSave(list);
    });

    const start = document.createElement('input');
    start.type = 'time';
    start.className = 'dnd-time';
    start.value = seg.start;
    start.addEventListener('change', function () {
      list[idx].start = start.value || seg.start;
      dndSave(list);
    });

    const arrow = document.createElement('span');
    arrow.className = 'dnd-arrow';
    arrow.textContent = '→';

    const end = document.createElement('input');
    end.type = 'time';
    end.className = 'dnd-time';
    end.value = seg.end;
    end.addEventListener('change', function () {
      list[idx].end = end.value || seg.end;
      dndSave(list);
    });

    const days = document.createElement('div');
    days.className = 'dnd-days';
    DND_DAYS.forEach(function (d) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'dnd-day' + (seg.days.indexOf(d) >= 0 ? ' is-on' : '');
      b.textContent = DND_WEEK[d];
      b.title = '周' + DND_WEEK[d];
      b.addEventListener('click', function () {
        const cur = list[idx].days.slice();
        const at = cur.indexOf(d);
        if (at >= 0) {
          if (cur.length === 1) return;   /* 至少留一天，不然这段永远不生效 */
          cur.splice(at, 1);
        } else {
          cur.push(d);
        }
        list[idx].days = cur.sort(function (x, y) { return x - y; });
        b.classList.toggle('is-on', list[idx].days.indexOf(d) >= 0);
        dndSave(list);
      });
      days.appendChild(b);
    });

    const del = document.createElement('button');
    del.type = 'button';
    del.className = 'dnd-del';
    del.textContent = '删';
    del.title = '删掉这一段';
    del.addEventListener('click', function () {
      const next = dndNormalize(list).filter(function (_, i) { return i !== idx; });
      dndSave(next);
      dndSig = '';
      renderDnd();
    });

    row.appendChild(on);
    row.appendChild(start);
    row.appendChild(arrow);
    row.appendChild(end);
    row.appendChild(days);
    row.appendChild(del);
    el.dndList.appendChild(row);
  });
}

/* 区段里仍然放行的类型（多选，一个都不选就是全静音） */
function renderAllow() {
  if (!el.allowSeg) return;
  const allow = Array.isArray(settings && settings.dndAllowTypes) ? settings.dndAllowTypes : [];
  Array.prototype.forEach.call(el.allowSeg.querySelectorAll('button[data-t]'), function (b) {
    b.setAttribute('data-on', allow.indexOf(b.dataset.t) >= 0 ? '1' : '0');
  });
}

if (el.allowSeg) {
  el.allowSeg.addEventListener('click', function (e) {
    const b = e.target.closest('button[data-t]');
    if (!b) return;
    const cur = Array.isArray(settings && settings.dndAllowTypes) ? settings.dndAllowTypes.slice() : [];
    const at = cur.indexOf(b.dataset.t);
    if (at >= 0) cur.splice(at, 1); else cur.push(b.dataset.t);
    if (settings) settings.dndAllowTypes = cur;
    b.setAttribute('data-on', at < 0 ? '1' : '0');
    save({ dndAllowTypes: cur });
  });
}

if (el.dndAdd) {
  el.dndAdd.addEventListener('click', function () {
    const list = dndNow();
    if (list.length >= DND_MAX) return;
    list.push({
      id: 'seg_' + Date.now().toString(36),
      on: true,
      start: '22:30',
      end: '07:00',
      days: DND_DAYS.slice()
    });
    dndSave(list);
    dndSig = '';
    renderDnd();
  });
}

el.swDnd.addEventListener('click', function () {
  const next = !el.swDnd.classList.contains('on');
  el.swDnd.classList.toggle('on', next);
  el.dndBox.classList.toggle('show', next);
  save({ dndEnabled: next });
});

el.checkNow.addEventListener('click', async function () {
  el.checkNow.disabled = true;
  el.checkNow.textContent = '检查中…';
  await send({ type: 'PC_CHECK_NOW' });
  await refreshDiag();
  el.checkNow.disabled = false;
  el.checkNow.textContent = '立即检查';
});

el.test.addEventListener('click', function () { send({ type: 'PC_TEST' }); });
el.openSite.addEventListener('click', function () { send({ type: 'PC_OPEN' }); });

/* 备份与恢复 */
el.exportSet.addEventListener('click', exportSettings);
el.importSet.addEventListener('click', function () { el.importFile.click(); });
el.importFile.addEventListener('change', function () {
  const f = el.importFile.files && el.importFile.files[0];
  el.importFile.value = '';
  if (f) importSettings(f);
});
el.openWelcome.addEventListener('click', function () { send({ type: 'PC_OPEN_WELCOME' }); });

el.closedTest.addEventListener('click', async function () {
  if (!window.confirm('会关掉所有已打开的 Pickcat 页面，确定继续测试吗？')) return;
  el.closedTest.disabled = true;
  el.closedTest.textContent = '关页并检查中…';
  const resp = await send({ type: 'PC_CLOSED_PAGE_TEST' });
  el.closedTest.disabled = false;
  el.closedTest.textContent = '关掉所有 Pickcat 页面后测试';

  const r = resp.result || {};
  const head = row('', '关掉页面', '已关闭 <b>' + (resp.closed || 0) + '</b> 个 Pickcat 页面');
  const body = r.ok
    ? row('ok', '结果', '照常读到 <b>' + (r.count || 0) + '</b> 条未读 · 方式：' + (VIA[r.via] || r.via || '—'))
    : row('bad', '结果', escapeHtml(r.error || '未知原因'));
  el.diag.innerHTML = head + '<br>' + body;
  setTimeout(refreshDiag, 6000);
});

const mf = chrome.runtime.getManifest();
el.ver.textContent = mf.version_name || ('v' + mf.version);
if (el.verNow) el.verNow.textContent = mf.version_name || ('v' + mf.version);

/* ---------- 版本与更新：只留一条状态 + 一个开关，够了 ---------- */
function fmtBytes(n) {
  const v = Number(n) || 0;
  if (v < 1024) return v + ' B';
  if (v < 1024 * 1024) return (v / 1024).toFixed(v < 10240 ? 1 : 0) + ' KB';
  return (v / 1024 / 1024).toFixed(1) + ' MB';
}

refreshDiag(true);


/* ---------- 版本与更新：一个开关 + 两条状态 ---------- */
const autoEl = {
  sw: document.getElementById('swAutoUpdate'),
  dot: document.getElementById('autoDot'),
  status: document.getElementById('autoStatus'),
  check: document.getElementById('checkUpdate'),
  install: document.getElementById('autoInstall'),
  pick: document.getElementById('autoPick'),
  dirName: document.getElementById('dirName'),
  dl: document.getElementById('autoDl'),
  fill: document.getElementById('autoFill'),
  pct: document.getElementById('autoPct'),
  msg: document.getElementById('autoMsg')
};
let autoBusy = false;
let autoInfo = null;      // { latest, assetUrl, digest }
let dirOk = false;        // 扩展目录授权还能不能写
let autoFlash = null;     // 手动操作后的即时反馈，几秒内别被轮询刷掉

function fmtSecAgo(ts) {
  if (!ts) return '';
  const s = Math.round((Date.now() - ts) / 1000);
  if (s < 60) return s + ' 秒前';
  if (s < 3600) return Math.round(s / 60) + ' 分钟前';
  if (s < 86400) return Math.round(s / 3600) + ' 小时前';
  return Math.round(s / 86400) + ' 天前';
}

function setStatus(text, kind) {
  autoEl.status.textContent = text;
  autoEl.status.className = 'upd-status' + (kind ? ' ' + kind : '');
}

function paintProg(p) {
  if (!p) { autoEl.dl.style.display = 'none'; return; }
  autoEl.dl.style.display = 'block';
  autoEl.pct.textContent = p.phase === 'write' ? (p.files ? p.files + ' 个文件' : '写入中') : (p.phase === 'verify' ? '校验中' : '下载中');
  autoEl.fill.style.width = p.phase === 'write' ? '100%' : '60%';
  autoEl.msg.textContent = p.ver ? ('v' + p.ver) : '';
}

async function refreshDir() {
  try {
    const st = await window.NotifyInstaller.saved();
    dirOk = !!(st && st.ok);
    if (autoEl.dirName) autoEl.dirName.textContent = dirOk ? (st.name || '已连接') : '未连接';
  } catch (e) { dirOk = false; if (autoEl.dirName) autoEl.dirName.textContent = '未连接'; }
  if (autoEl.pick) autoEl.pick.textContent = dirOk ? '换目录' : '选扩展目录';
}

async function refreshAuto() {
  if (autoBusy) return;
  try {
    const r = await send({ type: 'PC_AUTO_GET' });
    if (!r || !r.ok) return;
    const st = r.state || {};
    if (autoEl.sw) autoEl.sw.classList.toggle('on', !!st.enabled);
    autoInfo = st.latest && st.assetUrl ? { latest: st.latest, assetUrl: st.assetUrl, digest: st.digest } : null;
    if (autoFlash && Date.now() - autoFlash.at < 6000) {
      setStatus(autoFlash.text, autoFlash.kind);
      if (autoEl.install) autoEl.install.style.display = autoInfo ? '' : 'none';
      if (autoEl.dot) autoEl.dot.className = 'dot' + (st.enabled ? ' ok' : '');
      await refreshDir();
      return;
    }
    if (st.latest) {
      setStatus('有新版 v' + st.latest, 'new');
      if (autoEl.install) autoEl.install.style.display = '';
    } else {
      setStatus(st.lastCheck ? (fmtSecAgo(st.lastCheck) + '查过') : '未检查');
      if (autoEl.install) autoEl.install.style.display = 'none';
    }
    if (autoEl.dot) autoEl.dot.className = 'dot' + (st.enabled ? ' ok' : '');
    if (st.lastError) setStatus('上次出错：' + st.lastError, 'bad');
    await refreshDir();
  } catch (e) { /* 设置页关掉时忽略 */ }
}

/* 手动点「检查更新」查一次；开了开关才定时查，默认关 */
(function () {
  if (autoEl.sw) {
    autoEl.sw.addEventListener('click', async function () {
      const next = !autoEl.sw.classList.contains('on');
      autoEl.sw.classList.toggle('on', next);
      autoBusy = true;
      setStatus(next ? '检查中…' : '未检查');
      await send({ type: 'PC_AUTO_SET', enabled: next });
      autoBusy = false;
      refreshAuto();
    });
  }

  if (autoEl.check) {
    autoEl.check.addEventListener('click', async function () {
      if (autoBusy) return;
      autoBusy = true;
      autoEl.check.disabled = true;
      setStatus('检查中…');
      paintProg(null);
      const r = await Promise.race([
        send({ type: 'PC_AUTO_CHECK' }),
        new Promise(function (res) { setTimeout(function () { res({ ok: false }); }, 20000); })
      ]);
      autoBusy = false;
      autoEl.check.disabled = false;
      if (r && r.ok && r.hasUpdate) {
        autoInfo = { latest: r.latest, assetUrl: r.assetUrl, digest: r.digest };
        autoFlash = { text: '有新版 v' + r.latest, kind: 'new', at: Date.now() };
        if (autoEl.install) autoEl.install.style.display = '';
      } else if (r && r.ok) {
        autoFlash = { text: '已是最新', kind: '', at: Date.now() };
      } else {
        autoFlash = { text: '检查失败', kind: 'bad', at: Date.now() };
      }
      setStatus(autoFlash.text, autoFlash.kind);
      refreshDir();
    });
  }

  if (autoEl.pick) {
    autoEl.pick.addEventListener('click', async function () {
      el.updHint.classList.add('show');
      el.updHint.textContent = '选扩展目录本身（里面有 manifest.json 的那个文件夹）。';
      const r = await window.NotifyInstaller.pick();
      if (r && r.ok) {
        el.updHint.classList.remove('show');
        await refreshDir();
      } else if (r && r.error === 'cancelled') {
        el.updHint.textContent = '取消了，没选目录。';
      } else {
        el.updHint.textContent = (r && r.error) || '没选成。';
      }
    });
  }

  if (autoEl.install) {
    autoEl.install.addEventListener('click', async function () {
      if (autoBusy) return;
      if (!autoInfo) { setStatus('先点「检查更新」', 'bad'); return; }
      if (!dirOk) {
        const pr = await window.NotifyInstaller.pick();
        if (!pr || !pr.ok) { return; }
        await refreshDir();
        if (!dirOk) return;
      }
      autoBusy = true;
      autoEl.install.disabled = true;
      setStatus('正在安装 v' + autoInfo.latest);
      const r = await window.NotifyInstaller.install(autoInfo, function (p) {
        paintProg(p);
      }).catch(function (e) { return { ok: false, error: String((e && e.message) || e) }; });
      autoBusy = false;
      autoEl.install.disabled = false;
      paintProg(null);
      if (r && r.ok) {
        setStatus('v' + r.version + ' 已写入，正在重载…', 'new');
        autoEl.install.style.display = 'none';
        el.updHint.classList.add('show');
        el.updHint.textContent = '写了 ' + r.files + ' 个文件。扩展马上自己重载，重载后这个页面会断开。';
        await send({ type: 'PC_RELOAD' });
      } else {
        setStatus('安装失败', 'bad');
        el.updHint.classList.add('show');
        el.updHint.textContent = (r && r.error) || '安装失败，再试一次。';
      }
    });
  }

  refreshAuto();
  setInterval(refreshAuto, 4000);
})();
setInterval(function () { refreshDiag(false); }, 5000);

/* ---------- 站点外观的细项：圆角 / 直角 / 动效 / 顶栏距离 ----------
   全部塞进 settings.siteSkinStyle 这一颗，content.js 只读它，改完立刻重绘。 */
function skinStyleNow() {
  return Object.assign({ radius: 28, square: false, motion: true, gap: 8 },
    (settings && settings.siteSkinStyle) || {});
}

function saveSkinStyle(patch) {
  save({ siteSkinStyle: Object.assign(skinStyleNow(), patch) });
}

function renderSkinStyle(st) {
  const s = Object.assign({ radius: 28, square: false, motion: true, gap: 8 }, st || {});
  if (el.radiusSeg) markSeg(el.radiusSeg, String(s.radius));
  if (el.gapSeg) markSeg(el.gapSeg, String(s.gap));
  if (el.swSquare) el.swSquare.classList.toggle('on', s.square === true);
  if (el.swNoMotion) el.swNoMotion.classList.toggle('on', s.motion === false);
}

[['radiusSeg', 'radius'], ['gapSeg', 'gap']].forEach(function (pair) {
  const node = el[pair[0]];
  if (!node) return;
  node.addEventListener('click', function (e) {
    const b = e.target.closest('button');
    if (!b || !b.dataset.v) return;
    const v = Number(b.dataset.v);
    markSeg(node, String(v));
    saveSkinStyle({ [pair[1]]: v });
  });
});

[['swSquare', 'square', true], ['swNoMotion', 'motion', false]].forEach(function (tri) {
  const node = el[tri[0]];
  if (!node) return;
  node.addEventListener('click', function () {
    const on = !node.classList.contains('on');
    node.classList.toggle('on', on);
    const patch = {};
    patch[tri[1]] = on ? tri[2] : !tri[2];
    saveSkinStyle(patch);
  });
});

/* 简洁模式：藏掉每行灰字，只存一个布尔；点击立刻生效，保存后 render 会再对齐一次 */
if (el.swCompact) {
  el.swCompact.addEventListener('click', function () {
    const next = !el.swCompact.classList.contains('on');
    el.swCompact.classList.toggle('on', next);
    document.body.classList.toggle('compact', next);
    save({ compactDesc: next });
  });
}

/* 总览快捷入口：展开对应大组并滚过去 */
document.querySelectorAll('.ov-chip[data-jump]').forEach(function (chip) {
  chip.addEventListener('click', function () {
    const d = document.getElementById(chip.dataset.jump);
    if (!d) return;
    d.open = true;
    try { d.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
    catch (e) { d.scrollIntoView(); }
  });
});

/* 从引导页「去设置」跳过来：滚到自动更新那一栏并闪一下边 */
(function () {
  if (location.hash !== '#auto') return;
  const card = document.getElementById('auto');
  if (!card) return;
  setTimeout(function () {
    try {
      const host = card.closest('details');
      if (host) host.open = true;
      card.scrollIntoView({ block: 'center' });
    } catch (e) { try { card.scrollIntoView(); } catch (e2) {} }
    card.classList.add('flash');
    setTimeout(function () { card.classList.remove('flash'); }, 1600);
  }, 120);
})();