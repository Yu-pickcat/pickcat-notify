/* 运行在 Pickcat 页面里：用页面自身的登录状态读取未读数，供后台取用 */

/* ---------- 换肤要在第一帧之前就挂上 ----------
   皮肤样式表由 manifest 在 document_start 注入（浏览器解析 DOM 之前就已经在），
   这里同步给 <html> 打上 pcl-skin 作用域，页面第一帧出来就是换好的样子。
   以前是等页面画完再塞 <link>，所以会先看清爽的原站、再"啪"一下变皮肤——那一下就是用户看到的那道闪。 */
const SKIN_CLASS = 'pcl-skin';

function markSkinRoot() {
  const root = document.documentElement;
  if (!root) return false;
  if (!root.classList.contains(SKIN_CLASS)) root.classList.add(SKIN_CLASS);
  return true;
}

(function markSkinEarly() {
  if (markSkinRoot()) return;
  /* document_start 时 <html> 偶尔还没建出来，一出现就补上，仍然赶在首帧前面 */
  try {
    const ob0 = new MutationObserver(function () {
      if (markSkinRoot()) ob0.disconnect();
    });
    ob0.observe(document, { childList: true, subtree: true });
  } catch (e) { /* 观察不了就靠文件末尾那句兜底 */ }
})();


const SUMMARY_URL = '/api/v1/notification-summary';
const LIST_URL = '/api/v1/notifications?limit=15';
const ALL_URL = '/api/v1/notifications';

/* 页内 fetch 也要有超时：站点接口半死时 fetch 会一直 pending，
   后台的 sendToTab 跟着永远等下去，pollRunning 就一直是 true。 */
function fetchWithTimeout(url, opts, ms) {
  const ctl = typeof AbortController === 'function' ? new AbortController() : null;
  const o = Object.assign({}, opts || {});
  let timer = 0;
  if (ctl) {
    o.signal = ctl.signal;
    timer = setTimeout(function () { try { ctl.abort(); } catch (e) { } }, ms || 8000);
  }
  return fetch(url, o).finally(function () { if (timer) clearTimeout(timer); });
}

/* 连 body 一起等：只给响应头设超时不够，res.text() 仍可能挂住 */
async function fetchJsonTimed(url, opts, ms) {
  const ctl = typeof AbortController === 'function' ? new AbortController() : null;
  const o = Object.assign({}, opts || {});
  let timer = 0;
  if (ctl) {
    o.signal = ctl.signal;
    timer = setTimeout(function () { try { ctl.abort(); } catch (e) { } }, ms || 8000);
  }
  try {
    const res = await fetch(url, o);
    const text = await Promise.race([
      res.text(),
      new Promise(function (_, reject) {
        setTimeout(function () { reject(new Error('读取响应超时')); }, ms || 8000);
      })
    ]);
    let data = null;
    let badJson = false;
    try { data = text ? JSON.parse(text) : null; } catch (e) { badJson = true; }
    return { ok: !!res.ok, status: res.status, data: data, badJson: badJson };
  } catch (e) {
    return { ok: false, status: 0, data: null, error: String(e) };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function readUnread() {
  const sum = await fetchJsonTimed(SUMMARY_URL, {
    credentials: 'same-origin',
    headers: { accept: 'application/json' },
    cache: 'no-store'
  }, 8000);
  if (!sum.ok) {
    return { ok: false, status: sum.status || 0, error: sum.error || '' };
  }
  if (sum.badJson) return { ok: false, error: '返回内容不是 JSON' };
  const summary = sum.data || {};

  let items = [];
  const list = await fetchJsonTimed(LIST_URL, {
    credentials: 'same-origin',
    headers: { accept: 'application/json' },
    cache: 'no-store'
  }, 8000);
  if (list.ok && list.data) {
    items = list.data.items || (list.data.data && list.data.data.items) || [];
  }

  return {
    ok: true,
    count: Number(summary && summary.unreadCount) || 0,
    byType: (summary && summary.unreadCountByType) || null,
    items: items
  };
}

/* 全部标为已读：唯一一个不是 GET 的请求，只在你手动点按钮时才发 */
async function markAllRead() {
  try {
    const res = await fetchWithTimeout(ALL_URL, {
      method: 'PATCH',
      credentials: 'same-origin',
      headers: { accept: 'application/json', 'content-type': 'application/json' },
      body: JSON.stringify({ read: true })
    }, 8000);
    if (!res.ok) return { ok: false, status: res.status };
    return { ok: true };
  } catch (e) {
    return { ok: false, error: '网络错误：' + String(e) };
  }
}

/* ---------- 站点皮肤：让 Pickcat 网页自己也穿同一套外观 ----------
   样式在 site-skin.css 里，由 manifest 跟着 content script 一起注入，
   所有规则都挂在 html.pcl-skin 下面——开关关掉就是把这个类摘掉，
   规则整层失效，页面立刻回到官网原样。 */
let skinOn = true;
/* 设置里的「关掉动效」：关掉以后不只是把 CSS 的时长压成 0，
   连这里自己写的那几条转场（打开、返回、落场）也一律不接管，页面直接换。 */
let skinMotion = true;

function stripSheets() {
  const list = document.querySelectorAll('.pcl-sheet');
  for (let i = 0; i < list.length; i++) {
    list[i].classList.remove('pcl-sheet', 'pcl-sheet-lg');
    list[i].style.removeProperty('--pcl-ox');
    list[i].style.removeProperty('--pcl-oy');
    list[i].style.removeProperty('--pcl-mx');
    list[i].style.removeProperty('--pcl-my');
  }
}

function applySkin(on, st) {
  skinOn = !!on;
  if (skinOn) {
    markSkinRoot();
    applySkinOptions(st || {});
  } else if (document.documentElement) {
    document.documentElement.classList.remove(SKIN_CLASS, 'pcl-square', 'pcl-noanim', 'pcl-gold', 'pcl-nogold', 'pcl-r24', 'pcl-r28', 'pcl-r32');
  }
  paintShell(!skinOn);
  if (!skinOn) stripSheets();
}

/* 设置页里的可调项：都只改根节点上的类名／变量，关掉就等于原站 */
function applySkinOptions(st) {
  const rt = document.documentElement;
  if (!rt || !skinOn) return;
  const skin = (st && st.siteSkinStyle) || {};
  skinMotion = skin.motion !== false;
  rt.classList.toggle('pcl-square', skin.square === true);
  rt.classList.toggle('pcl-noanim', skin.motion === false);
  rt.classList.remove('pcl-gold');
  rt.classList.remove('pcl-r24', 'pcl-r28', 'pcl-r32');
  rt.classList.add('pcl-r' + (Number(skin.radius) === 24 ? 24 : Number(skin.radius) === 32 ? 32 : 28));
  const gap = Number(skin.gap);
  const want = gap === 6 || gap === 8 || gap === 12 ? gap : 8;
  rt.style.setProperty('--pcl-gap', want + 'px');
  rt.style.setProperty('--pcl-gap-sm', Math.max(4, want - 2) + 'px');
}

/* ---------- 结构层：顶栏 / 底栏 ----------
   站点把这两条的几何（top / inset / 圆角 / 底色）写在 Tailwind v4 的 layer 里，
   还带着 !important，从外挂样式表压不过去，落成内联才稳。
   桌面端只做上面那一条，手机端只做下面那一条，各自把对方的内联清干净。 */
const SHELL_PROPS = [
  'top', 'margin', 'border', 'border-radius', 'background', 'background-image',
  'box-shadow', 'left', 'right', 'bottom', 'width', 'position', 'z-index',
  '-webkit-backdrop-filter', 'backdrop-filter'
];

/* 顶栏要真的"浮在内容之上"，内容才会从玻璃下面滚过去——那才是玻璃。
   但站点原本让顶栏占着布局位置，直接改 fixed 会把它下面的内容顶上来，
   所以在滚动容器最前面插一个等高占位块补回去。 */
let headSpacer = null;

function syncHeadSpacer(head, on, tight) {
  /* 以前是往滚动容器里插一个等高 div 把顶栏让出来——那是 JS 干的活，
     第一帧还没插进去，内容就先贴在顶上闪一下。现在改成写两个 CSS 变量，
     留白由样式表算（html.pcl-skin .v3-scroll-body 的 padding-top）。
     这里只负责把真实高度回填进去，顺手把老的占位块收掉。 */
  const root = document.documentElement;
  if (!on || !root) return;
  const h = Math.round(head.getBoundingClientRect().height);
  if (!h) return;
  /* 顶栏离顶 8、自身 h、下面只留一小段（14 / 8），内容紧贴着顶栏下来。
     原来留 34/20，每页顶上都是一条空带，看着空。 */
  const pad = h + (tight ? 12 : 14);
  root.style.setProperty('--pcl-head-h', h + 'px');
  root.style.setProperty('--pcl-head-pad', pad + 'px');
}

function pickHead() {
  const list = document.querySelectorAll('header');
  for (let i = 0; i < list.length; i++) {
    const r = list[i].getBoundingClientRect();
    /* 要里面带链接（论坛/作品/搜索）才是站点顶栏，其它扩展挂的 header 不带这些 */
    if (r.width > 300 && r.height > 40 && r.height < 140 && list[i].querySelector('a[href]')) return list[i];
  }
  return null;
}

/* 站点在移动端会挂不止一条 bottom-0 的容器（遮罩 / 真导航），
   以前只认第一条，抽到遮罩层就整条不套。这里把合格的全收下。 */
function pickBars() {
  const out = [];
  const list = document.querySelectorAll('[class*="bottom-0"]');
  for (let i = 0; i < list.length; i++) {
    const r = list[i].getBoundingClientRect();
    /* 要里面带导航链接才算站点底栏，别的扩展的悬浮条没有链接，别误伤 */
    if (r.width > 200 && r.height > 30 && r.height < 170 && list[i].querySelector('a[href]')) out.push(list[i]);
  }
  return out;
}

function pickActiveBar(bars) {
  const list = Array.isArray(bars) ? bars : pickBars();
  let target = null;
  for (let i = 0; i < list.length; i++) {
    if (list[i].querySelector('a[aria-current="page"], a.router-link-active')) {
      target = list[i];
      break;
    }
  }
  if (!target && list.length) {
    target = list.slice().sort(function (a, b) {
      return b.querySelectorAll('a[href]').length - a.querySelectorAll('a[href]').length;
    })[0];
  }
  return target;
}

function pickBar() {
  return pickActiveBar(pickBars());
}

function clearShell(el) {
  if (!el) return;
  for (let i = 0; i < SHELL_PROPS.length; i++) el.style.removeProperty(SHELL_PROPS[i]);
}

let shellTry = 0;


/* ---------- 底栏滑块：MagicOS 11 导航栏那颗白块 ----------
   胶囊里只有一颗会滑的块，位置跟着当前 tab 走。切换时宽度和位移同时走 spring，
   块在途中会被"拉长"再收回——液态感就是这么来的，不用额外加关键帧。
   挂在 bar 里靠 z-index:-1 待在背景之上、图标之下，不挡点击。 */
function syncBarThumb(bar, dark, off) {
  const old = document.getElementById('pcl-thumb');
  if (off || !bar) {
    if (old && old.parentNode) old.parentNode.removeChild(old);
    return;
  }
  const act = bar.querySelector('a[aria-current="page"]') || bar.querySelector('a.router-link-active');
  if (!act) { if (old && old.parentNode) old.parentNode.removeChild(old); return; }
  const br = bar.getBoundingClientRect();
  const ar = act.getBoundingClientRect();
  if (!br.width || !ar.width) return;
  let el = old;
  if (!el) {
    el = document.createElement('div');
    el.id = 'pcl-thumb';
    el.setAttribute('aria-hidden', 'true');
    bar.insertBefore(el, bar.firstChild);
  }
  const h = 48;
  el.style.cssText = 'position:absolute;top:' + Math.round((br.height - h) / 2) +
    'px;left:0;width:' + Math.round(ar.width) + 'px;height:' + h + 'px;border-radius:999px;' +
    'z-index:-1;pointer-events:none;transform-origin:center;' +
    'background:' + (dark ? '#2B2D36' : '#F2F3F5') + ';' +
    'box-shadow:' + (dark
      ? 'inset 0 0 0 1px rgba(255,255,255,.10)'
      : 'inset 0 0 0 1px rgba(17,19,26,.05)') + ';' +
    'translate:' + Math.round(ar.x - br.x) + 'px 0;';
}

let thumbTimer = 0;
/* 路由跳完之后 aria-current 要晚一拍才换，滑块得等它 */
function queueThumb(dark) {
  window.clearTimeout(thumbTimer);
  thumbTimer = window.setTimeout(function () {
    const b = pickBar();
    if (b) syncBarThumb(b, dark, false);
  }, 320);
}

/* ---------- 顶栏/底栏挂"转场独立名" ----------
   只有拿到 view-transition-name 的元素才会从整屏快照里分出去，
   转场时自己一张图、原地不动。同一时刻只能有一个元素带这个名字，
   所以先把所有 header 上的类清掉，只给真的那条挂。 */
function pinHead(head) {
  const list = document.querySelectorAll('header.pcl-vt-head');
  for (let i = 0; i < list.length; i++) {
    if (list[i] !== head) list[i].classList.remove('pcl-vt-head');
  }
  if (head && !head.classList.contains('pcl-vt-head')) head.classList.add('pcl-vt-head');
}

function pinNav(bars) {
  /* 同一时刻只能有一个元素带 pcl-nav 这个 view-transition-name。
     站点移动端偶尔挂着不止一条 bottom-0 容器，以前全挂上，Chrome 看到同名
     会直接跳过这次转场。这里只钉真正的那条底栏：优先当前 tab 所在的那条。
     选法和滑块共用 pickActiveBar，避免“滑块在 A、转场钉在 B”。 */
  const target = pickActiveBar(bars);
  const list = document.querySelectorAll('.pcl-vt-nav');
  for (let i = 0; i < list.length; i++) {
    if (list[i] !== target) list[i].classList.remove('pcl-vt-nav');
  }
  if (target && !target.classList.contains('pcl-vt-nav')) target.classList.add('pcl-vt-nav');
}

/* 每页顶上留多少，全部交给 site-skin.css 的固定让位（桌面 80 / 移动 70）。
   站点个别页自己又加了一层 padding 或整块下移，就在 CSS 里按页面单独对齐。
   上一版在这里用 JS 量、用负 margin 硬拉，把三页压成了 0px，这条路径已经拆掉。 */

function paintShell(off) {  /* 不传 off 时按当前开关走：关着就只做清理，别把顶栏又套回去 */
  off = off || !skinOn;
  const head = pickHead();
  const bar = pickBar();
  const dark = document.documentElement.classList.contains('dark');
  const narrow = window.innerWidth <= 1023;

  /* 把当前路由挂到根节点上：CSS 里那些"这一页要单独归位"的规则靠它命中，
     不用在 JS 里算高度。 */
  try {
    const rt = location.pathname;
    if (document.documentElement.getAttribute('data-pcl-route') !== rt) {
      document.documentElement.setAttribute('data-pcl-route', rt);
    }
  } catch (e) { }

  if (head) {
    if (off) {
      clearShell(head);
      head.classList.remove('pcl-vt-head');
      syncHeadSpacer(head, false);
    } else {
      /* 长相交给 site-skin.css（document_start 就注进来了，第一帧就是悬浮卡）。
         这里只做两件 CSS 干不了的事：量真实高度回填留白变量，挂转场独立名。 */
      pinHead(head);
      syncHeadSpacer(head, true, narrow);
    }
  }

  const bars = pickBars();
  bars.forEach(function (b) {
    if (off || !narrow) {
      clearShell(b);
      b.classList.remove('pcl-vt-nav');
      return;
    }
  });
  if (off || !narrow) {
    /* 桌面端不钉底栏；顺手把上一页留下的同名类收干净 */
    const pinned = document.querySelectorAll('.pcl-vt-nav');
    for (let i = 0; i < pinned.length; i++) pinned[i].classList.remove('pcl-vt-nav');
  }
  if (bars.length && !off && narrow) pinNav(bars);
  if (bars.length && !off && narrow) queueThumb(dark);
  else syncBarThumb(null, dark, true);

  /* 元素刚插进 DOM、还没布局的时候 rect 是 0×0，pickHead/pickBar 会认不出来。
     这时候要补几次，不然顶栏就一直停在原站的样子（桌面端最容易踩）。
     找到就停，连试 6 次都没有就不再等。 */
  const need = !off && (narrow ? !bars.length : !head);
  if (need && shellTry < 24) {
    /* 站点首屏有时要两三秒才把顶栏排好版，这段时间一直补齐；每 120ms 一次，很便宜 */
    shellTry += 1;
    window.setTimeout(function () { paintShell(); }, 120);
  } else if (!need) {
    shellTry = 0;
  }
}

let shellTimer = 0;
let shellOnce = false;
/* 站点的 aria-current 有时比路由晚半拍，靠定时对齐一次，滑块不会停在旧格子 */
window.setInterval(function () {
  if (!skinOn || window.innerWidth > 1023) return;
  const b = pickBar();
  if (b) syncBarThumb(b, document.documentElement.classList.contains('dark'), false);
}, 600);

window.addEventListener('popstate', function () {
  window.setTimeout(function () { paintShell(); }, 260);
}, true);

window.addEventListener('resize', function () {
  window.clearTimeout(shellTimer);
  shellTimer = window.setTimeout(function () { paintShell(); }, 180);
}, false);

/* ---------- 站点浮层：跟扩展面板同一套 MagicOS 弹出动作 ----------
   扩展里 .sheet 是从按钮位置长出来的，网页里没有按钮引用，就退一步：
   记下最后一次按下的坐标，等浮层出现时把「缩放原点 + 位移」算好写进去。
   只加 scale / translate / opacity，不接管站点自己的 transform，居中浮层不会被顶歪。 */
function paintMotion() {
  /* 只认站点自己的 Reka 浮层，别去动其它扩展挂出来的 dialog / 菜单。
     站点这套浮层类名都带 --reka- 或 reka- 前缀，原生 <dialog> 不碰。 */
  const SHEET = '[class*="--reka-"], [class*="reka-dialog"], [class*="reka-popover"], [class*="reka-dropdown"], [data-radix-popper-content-wrapper]';
  let px = 0;
  let py = 0;
  let has = false;

  function aim(el, attempt) {
    if (!skinOn) return;
    const n = attempt || 0;
    const r = el.getBoundingClientRect();
    if ((r.width < 8 || r.height < 8) && n < 3) {
      window.requestAnimationFrame(function () { aim(el, n + 1); });
      return;
    }
    /* 页签底下那条会滑的小指示条也带 reka 变量，被扫到就会当成浮窗反复弹。
       浮窗最小也有 80×56，比这小的都不接。 */
    if (r.width < 72 || r.height < 48) return;
    let ox = 50;
    let oy = 40;
    let mx = 0;
    let my = 0;
    const huge = (r.width * r.height) > window.innerWidth * window.innerHeight * 0.55 || r.height > window.innerHeight * 0.8;
    if (huge) {
      /* 占掉半屏以上的大模态（等级成长、设置面板）：别跟着点击点从角落张开，那是错位感的主要来源 */
      el.classList.add('pcl-sheet-lg');
    } else if (has && r.width > 0 && r.height > 0) {
      const narrow = window.innerWidth <= 1023;
      /* 移动端：贴底的窗口一律从底边往上长；桌面端：贴底抽屉同样 */
      const isDrawer = narrow
        ? (r.height < window.innerHeight * 0.92 && r.bottom > window.innerHeight * 0.66)
        : (r.bottom >= window.innerHeight - 80 && r.height < window.innerHeight * 0.9);
      if (isDrawer) {
        ox = 50;
        oy = 100;
      } else {
        ox = Math.max(6, Math.min(94, (px - r.left) / r.width * 100));
        oy = Math.max(6, Math.min(94, (py - r.top) / r.height * 100));
        mx = Math.max(-r.width * 0.3, Math.min(r.width * 0.3, px - (r.left + r.width / 2)));
        my = Math.max(-r.height * 0.26, Math.min(r.height * 0.26, py - (r.top + r.height / 2)));
      }
    }
    el.style.setProperty('--pcl-ox', ox.toFixed(1) + '%');
    el.style.setProperty('--pcl-oy', oy.toFixed(1) + '%');
    el.style.setProperty('--pcl-mx', mx.toFixed(1) + 'px');
    el.style.setProperty('--pcl-my', my.toFixed(1) + 'px');
    if (!el.classList.contains('pcl-sheet')) el.classList.add('pcl-sheet');
  }

  function scan(node) {
    if (!node || node.nodeType !== 1) return;
    if (node.matches && node.matches(SHEET)) {
      if (!node.dataset.pclDone) {
        node.dataset.pclDone = '1';
        aim(node);
      }
      return;
    }
    if (!node.querySelectorAll) return;
    const list = node.querySelectorAll(SHEET);
    for (let i = 0; i < list.length; i++) {
      if (list[i].dataset.pclDone) continue;
      list[i].dataset.pclDone = '1';
      aim(list[i]);
    }
  }

  /* 复用的窗口（等级页那种自己开自己关的），DOM 没新增节点就不会被 observer 抓到。
     点一下之后按时间扫两遍，谁刚露脸就给谁按这次的点击点重新定位。 */
  function sweep() {
    let list;
    try {
      list = document.querySelectorAll(SHEET);
    } catch (e) { return; }
    for (let i = 0; i < list.length; i++) {
      const el = list[i];
      if (el.dataset.pclDone) continue;
      const r = el.getBoundingClientRect();
      if (r.width < 8 || r.height < 8) continue;
      el.dataset.pclDone = '1';
      aim(el);
    }
  }

  document.addEventListener('pointerdown', function (e) {
    px = e.clientX;
    py = e.clientY;
    has = true;
    /* 上一次露过脸的层先解开，这一下点击之后它再出现时要按新位置重算。
       但还开着、还看得见的那一层不要解：它已经长出来了，再"从点击点长一次"
       就成了同一个窗口反复弹——这就是"点哪儿都弹一下、看着太重复"的来源。 */
    const olds = document.querySelectorAll('[data-pcl-done]');
    for (let i = 0; i < olds.length; i++) {
      const r = olds[i].getBoundingClientRect();
      const open = r.width > 8 && r.height > 8 && r.bottom > 0 && r.top < window.innerHeight;
      if (!open) olds[i].dataset.pclDone = '';
    }
    window.setTimeout(sweep, 200);
    window.setTimeout(sweep, 460);
  }, true);

  const ob = new MutationObserver(function (list) {
    for (let i = 0; i < list.length; i++) {
      const added = list[i].addedNodes;
      for (let j = 0; j < added.length; j++) scan(added[j]);
    }
    /* 顶栏/底栏一解析出来就立刻套上，别等 180ms——晚这一下就是"先原样、后弹成悬浮栏"。
       之后换页会整段重建，内联样式也跟着没了，再合并 180ms 补回来。 */
    if (!shellOnce) {
      shellOnce = true;
      paintShell();
      return;
    }
    window.clearTimeout(shellTimer);
    shellTimer = window.setTimeout(function () { paintShell(); }, 180);
  });

  try {
    ob.observe(document.documentElement || document, { childList: true, subtree: true });
  } catch (e) { /* 页面结构异常就不管 */ }
}

paintMotion();

/* 底栏横滑换栏。
   底栏是 fixed 的，手按在上面往下拖，底下的列表不会跟着走——这本来就是"滑不动"。
   与其让它吃掉手势，不如让它自己接住：横向拖过 48px 就切到相邻那一栏，
   竖向拖动（想滚列表的）原样放行，点按也不会被吃掉。 */
(function barSwipe() {
  var sx = 0; var sy = 0; var st = 0; var bar = null; var moved = false;
  var mBar = null; var mx = 0; var my = 0; var mDrag = false;
  var swipeAt = 0;

  function pickBar(target) {
    if (!skinOn) return null;
    /* 从手指/鼠标落点往上找那条 fixed 的底栏：
       不能只看 class 里有没有 bottom-0——外面还套着 desktop:bottom-0 之类的壳，
       真正 fixed 的那一层才是要接手势的。 */
    var el = target;
    for (var d = 0; el && el.nodeType === 1 && d < 12; d++) {
      if (getComputedStyle(el).position === 'fixed' &&
          el.querySelectorAll('a[href]').length >= 2 &&
          el.getBoundingClientRect().top > window.innerHeight * 0.6) return el;
      el = el.parentElement;
    }
    return null;
  }

  /* 按下这一栏、横向拖过 48px → 跳到相邻那一栏 */
  function hop(b, dx, x, y) {
    if (Math.abs(dx) < 48) return false;
    var links = [].slice.call(b.querySelectorAll('a[href]'));
    if (links.length < 2) return false;
    var cur = -1;
    for (var i = 0; i < links.length; i++) {
      try {
        if (new URL(links[i].href, location.href).pathname === location.pathname) { cur = i; break; }
      } catch (e1) {}
    }
    if (cur < 0) cur = 0;
    var next = cur + (dx < 0 ? 1 : -1);
    if (next < 0 || next >= links.length) return false;

    var go = links[next];
    swipeAt = Date.now();
    var ok = bridgeGo(go, { clientX: x, clientY: y });
    if (!ok) location.href = go.href;
    return true;
  }

  /* 划完那一下别让浏览器再接一个 click：鼠标松手的位置往往正好压着另一栏，
     一个 click 会把刚跳过去的页又点回去，看上去就是"划了没反应"。
     只拦真人点击（isTrusted）——切页本身是靠 a.click() 触发的合成点击，拦了就没得跳了。 */
  document.addEventListener('click', function (ev) {
    if (ev.isTrusted && Date.now() - swipeAt < 600) {
      try { ev.stopPropagation(); ev.preventDefault(); } catch (e) {}
    }
  }, { capture: true });

  document.addEventListener('touchstart', function (ev) {
    var t = ev.touches && ev.touches[0];
    if (!t) { bar = null; return; }
    bar = pickBar(ev.target);
    if (!bar) return;
    sx = t.clientX; sy = t.clientY; st = Date.now(); moved = false;
  }, { passive: true, capture: true });

  document.addEventListener('touchmove', function (ev) {
    if (!bar) return;
    var t = ev.touches && ev.touches[0];
    if (!t) return;
    var dx = t.clientX - sx; var dy = t.clientY - sy;
    if (Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(dy) * 1.2) moved = true;
  }, { passive: true, capture: true });

  document.addEventListener('touchend', function (ev) {
    if (!bar) return;
    var t = ev.changedTouches && ev.changedTouches[0];
    var b = bar; bar = null;
    if (!moved || !t) return;
    var dx = t.clientX - sx; var dy = t.clientY - sy;
    if (Math.abs(dx) < 48 || Math.abs(dx) < Math.abs(dy) * 1.4) return;
    hop(b, dx, t.clientX, t.clientY);
  }, { passive: true, capture: true });

  /* 鼠标 / 触控板拖动：桌面把窗口拖窄、或平板接了鼠标时，用的是 pointer 事件，
     上面那套 touch 收不到。这里只接管 mouse，避免同一手势被算两次。
     拖动超过 10px 就先掐掉选区——否则一拖就把底下的卡片文字选蓝了，看着就像"滑不动"。 */
  document.addEventListener('pointerdown', function (ev) {
    if (ev.pointerType !== 'mouse' || ev.button !== 0) return;
    var b = pickBar(ev.target);
    if (!b) return;
    mBar = b; mx = ev.clientX; my = ev.clientY; mDrag = false;
  }, { capture: true });

  /* 按住底栏里的链接拖动时，浏览器默认把它当成"拖这个链接"，手势当场断掉。
     这里把 dragstart 掐死，横滑才接得下去。 */
  document.addEventListener('dragstart', function (ev) {
    if (mBar || pickBar(ev.target)) { try { ev.preventDefault(); } catch (e) {} }
  }, { capture: true });

  document.addEventListener('pointermove', function (ev) {
    if (!mBar || ev.pointerType !== 'mouse') return;
    var dx = ev.clientX - mx; var dy = ev.clientY - my;
    if (!mDrag && Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy)) {
      mDrag = true;
      document.documentElement.classList.add('pcl-dragging');
      try { var sel = window.getSelection(); if (sel) sel.removeAllRanges(); } catch (e) {}
    }
    if (mDrag) { try { ev.preventDefault(); } catch (e) {} }
  }, { capture: true, passive: false });

  document.addEventListener('pointerup', function (ev) {
    if (!mBar) return;
    var b = mBar; mBar = null;
    document.documentElement.classList.remove('pcl-dragging');
    if (!mDrag || ev.pointerType !== 'mouse') { mDrag = false; return; }
    mDrag = false;
    var dx = ev.clientX - mx; var dy = ev.clientY - my;
    if (Math.abs(dx) < Math.abs(dy) * 1.4) return;
    hop(b, dx, ev.clientX, ev.clientY);
  }, { capture: true });

})();

/* ---------- 页面过渡：照 iOS 26 打开 App / MagicOS 11 一镜到底做 ----------
   iOS 那一套的关键不是"白幕闪一下"，而是：
   点下去背景几乎不动、只是慢慢被推到后面并渐渐模糊，新页像一块玻璃从你点的
   位置抬起、连着圆角一起长到满屏，全过程没有中间打断。
   MagicOS 11 蜂鸟架构补的是手感：阻尼 + 一点回弹，不是硬切。
   所以这里用 View Transitions 只做一件事——留住旧页的画面当背景（DOM 换掉之后
   旧页就没了，只有快照能留住它），新旧两层的动画都在合成层跑，不阻塞主线程。

   ::view-transition-old(root)  旧页：缩到 .94、模糊 10px、压暗，一直留在后面当背景
   ::view-transition-new(root)  新页：从点击位置、.34 的尺寸连圆角长到满屏，0.48s
   image-pair 上加一圈高光边，就是液态玻璃抬起时那一下折光。 */
let bridgeBusy = false;

/* 只接管"站内、当前窗口、普通左键"的链接 */
function sameOriginLink(a) {
  if (!a || !a.href) return false;
  if (a.target && a.target !== '_self') return false;
  if (a.hasAttribute('download')) return false;
  var raw = a.getAttribute('href') || '';
  if (!raw || raw.charAt(0) === '#') return false;
  if (/^(mailto|tel|javascript):/i.test(raw)) return false;
  var u;
  try { u = new URL(a.href, location.href); } catch (e) { return false; }
  return u.origin === location.origin;
}

/* 新页到没到：光看"有字"不算，旧页的字也还在。要看到首屏文字真的换了人，
   而且标题那行已经铺出来，否则拍到的就是一张半成品，放大完再换脸 */
function pageReady(oldText) {
  const main = document.querySelector('main') || document.body;
  const nowText = (main && main.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 120);
  if (!nowText || nowText === oldText) return false;
  const head = document.querySelector('main h1, article h1, h1');
  return !!(head && head.textContent && head.textContent.trim());
}

function bridgeGo(a, e) {
  if (bridgeBusy) return false;
  if (!skinOn) return false;
  /* 关掉动效：这一下不接管，链接照站点自己的方式走，页面直接换 */
  if (!skinMotion) return false;
  if (!document.startViewTransition) return false;
  bridgeBusy = true;

  var oldHref = location.href;
  var main0 = document.querySelector('main') || document.body;
  var oldText = (main0 && main0.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 120);

  /* 从点击的位置抬起来；没取到坐标就退回屏幕中心 */
  var vw = window.innerWidth;
  var vh = window.innerHeight;
  var px = (e && typeof e.clientX === 'number' && e.clientX > 0) ? e.clientX : vw / 2;
  var py = (e && typeof e.clientY === 'number' && e.clientY > 0) ? e.clientY : vh / 2;
  var root = document.documentElement;
  root.style.setProperty('--pcl-vt-x', px + 'px');
  root.style.setProperty('--pcl-vt-y', py + 'px');

  /* 同 pathname 只换 query/hash（排序、筛选、分类页签）——骨架没变，
     再照"从点击点抬起来"就是整屏伸缩，看着像换了张脸。这一档降成轻推移。 */
  var soft = false;
  try {
    var u = new URL(a.href, location.href);
    soft = u.pathname === location.pathname;
  } catch (e2) { soft = false; }
  if (soft) root.classList.add('pcl-vt-soft');

  var done = false;
  function release() {
    if (done) return;
    done = true;
    bridgeBusy = false;
    if (document.body) document.body.classList.remove('pcl-push', 'pcl-vt');
    root.classList.remove('pcl-vt-soft');
    root.style.removeProperty('--pcl-vt-x');
    root.style.removeProperty('--pcl-vt-y');
  }
  /* 保险丝：真出意外 2.4 秒后强制解锁，绝不把点击锁死 */
  var grace = window.setTimeout(release, 2400);

  /* 按下这一下先让旧页轻轻退半步 —— 有反应，但不盖东西、不闪白。
     小变动那一档不做这一下：整屏变沉再淡出，比"轻推移"重得多，手感会打架。 */
  if (document.body) {
    document.body.classList.add('pcl-vt');
    if (!soft) document.body.classList.add('pcl-push');
  }

  var vt = null;
  try {
    vt = document.startViewTransition(function () {
      /* 快照已经拍完，这时候把"退半步"的临时状态摘掉，新页才不会带着它 */
      if (document.body) document.body.classList.remove('pcl-push');
      a.click();
      return new Promise(function (resolve) {
        var n = 0;
        var iv = window.setInterval(function () {
          n += 1;
          if (location.href !== oldHref && pageReady(oldText)) {
            window.clearInterval(iv);
            /* 直接 resolve：别挂在 requestAnimationFrame 上，
               没有帧驱动（后台标签、无头）的时候它就永远不回来，过渡会卡死 */
            resolve();
            return;
          }
          /* 最多等 360ms；宁可早一点，也不让点击停在原地等 */
          if (n >= 18) {
            window.clearInterval(iv);
            resolve();
          }
        }, 20);
      });
    });
  } catch (err) {
    window.clearTimeout(grace);
    release();
    return false;
  }
  if (!vt) {
    window.clearTimeout(grace);
    release();
    return false;
  }

  vt.finished.then(function () {
    window.clearTimeout(grace);
    release();
  }).catch(function () {
    window.clearTimeout(grace);
    release();
  });
  return true;
}

function paintBridge() {
  document.addEventListener('click', function (e) {
    if (e.defaultPrevented || e.button !== 0) return;
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    var t = e.target;
    if (!t || !t.closest) return;
    var a = t.closest('a[href]');
    if (!sameOriginLink(a)) return;
    if (!bridgeGo(a, e)) return;
    /* 拦下这一次，交给 a.click() 在快照之后重新派发 */
    e.preventDefault();
    e.stopPropagation();
  }, true);
}


/* ---------- 返回 / 按钮式跳转：也要有一下，但不能跟主转场打架 ----------
   浏览器后退、手势返回、站点自己用 history.back() 或 router.push 的按钮，
   都不走 <a> 那条路，所以拿不到 View Transitions。这里补一层很轻的入场：
   新内容从下方 10px 浮上来、透明度 .72 → 1，0.30 秒收干净。
   它比主转场弱一档——同屏只该有一条主线在动，这一层是"落地感"，不是第二场戏。 */
let enterTimer = 0;

function playEnter() {
  if (!skinOn || !skinMotion) return;
  if (document.body && document.body.classList.contains('pcl-vt')) return;
  /* 挂在 body 上，不挂在 main 上：站点后退时会把 main 整段重建，
     类名跟着节点一起丢掉，动画就白做了；body 不会被换掉。 */
  const body = document.body;
  if (!body) return;
  body.classList.remove('pcl-enter');
  void body.offsetWidth;
  body.classList.add('pcl-enter');
  window.clearTimeout(enterTimer);
  enterTimer = window.setTimeout(function () { body.classList.remove('pcl-enter'); }, 300);
}

let replaying = false;
/* 正在跑的「后退」转场数量。>0 时来的下一次后退不接动画，但事件照样还给站点 */
let vtBusy = 0;

/* 等页面真的换了内容：返回时站点是先派发 popstate、再慢慢把视图换掉，
   固定等一个 40ms 经常会拍在中间态——旧页缩完、新页还是旧的，看着像卡了一下。
   这里盯 main 的文字，变了再放行；最多等 700ms，宁可短一点也不把返回卡住。 */
function waitText(oldText, limit) {
  return new Promise(function (resolve) {
    var n = 0;
    var iv = window.setInterval(function () {
      n += 1;
      var main = document.querySelector('main') || document.body;
      var now = (main && main.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 120);
      if ((now && now !== oldText) || n >= limit / 20) {
        window.clearInterval(iv);
        resolve();
      }
    }, 20);
  });
}

function paintReturn() {
  /* 返回：只拍快照，一个事件都不碰。
     以前为了给后退套转场，在 popstate 上 stopImmediatePropagation 截下来再重放；
     坑在事件对象上"已叫停"的标记会跟着走，重放出去的是同一个被叫停的事件，
     站点等于没收到 —— 地址退回去了、正文还停在原页。
     现在改成：我们只是抢在站点之前开一次 View Transitions（拍下旧页），
     然后让 popstate 照常往下走，站点自己换 DOM；回调里等正文真的变了再收尾。
     全程不阻止、不重放、不碰 history —— 画面有转场，路由还是站点自己的。 */
  window.addEventListener('popstate', function () {
    if (!skinOn || !skinMotion) return;
    /* 快速连退时上一场还没收尾，再开一场会和上一场的 clear 互相踩；
       这一次不接动画，但 popstate 本身照常交给站点，路由不会卡。 */
    if (vtBusy > 0) return;
    if (!document.startViewTransition) { window.setTimeout(playEnter, 40); return; }
    vtBusy += 1;
    const main0 = document.querySelector('main') || document.body;
    const oldText = (main0 && main0.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 120);
    const root = document.documentElement;
    root.classList.add('pcl-vt-back');
    if (document.body) document.body.classList.add('pcl-vt');
    const clear = function () {
      root.classList.remove('pcl-vt-back');
      if (document.body) document.body.classList.remove('pcl-vt');
      vtBusy = Math.max(0, vtBusy - 1);
    };
    try {
      const vt = document.startViewTransition(function () { return waitText(oldText, 700); });
      if (vt && vt.finished) vt.finished.then(clear, clear);
      else window.setTimeout(clear, 760);
    } catch (err) {
      clear();
    }
    window.setTimeout(function () {
      /* 异常路径兜底；正常路径已经减到 0，不会重复减 */
      if (vtBusy > 0) clear();
    }, 1400);
  });
}

  /* 站点的返回箭头、抽屉里的按钮：不是 <a>，走的是 history.back() 或 router.push。
   点下去先记下当前地址，300ms 后地址真变了、而且这一下没被主转场接管，才补入场动画。 */
function paintBackButtons() {
  document.addEventListener('click', function (e) {
    if (!skinOn) return;
    const t = e.target;
    if (!t || !t.closest) return;
    /* 菜单项、头像按钮、带 aria-haspopup 的触发器不是跳转，别给入场淡入 */
    if (t.closest('[role="menu"], [data-reka-menu-content], [role^="menuitem"], [aria-haspopup]')) return;
    const ctl = t.closest('button, [role="button"]');
    if (!ctl) return;
    if (ctl.closest('a[href]')) return;
    /* 只认路径变了才算换页；只改 ?query/#hash 的页签、筛选不再整页淡一下 */
    const fromPath = location.pathname;
    window.setTimeout(function () {
      if (location.pathname !== fromPath) playEnter();
    }, 300);
  }, true);
}

/* ---------- 小变动：同页换页签 / 换筛选，只淡一下 ----------
   这类操作站点不走路由（或者只改 query），拍不到"新旧两页"，
   所以不给 View Transitions，直接让内容淡一下就行——
   屏幕上只有一层在动，不会出现"整屏放大"的假转场。 */
let softTimer = 0;

function softFade() {
  const body = document.body;
  if (!body || body.classList.contains('pcl-vt')) return;
  body.classList.remove('pcl-soft');
  void body.offsetWidth;
  body.classList.add('pcl-soft');
  window.clearTimeout(softTimer);
  softTimer = window.setTimeout(function () { body.classList.remove('pcl-soft'); }, 300);
}

function paintSoft() {
  document.addEventListener('click', function (e) {
    if (!skinOn) return;
    const t = e.target;
    if (!t || !t.closest) return;
    /* 只认真正的页签/分段/筛选条；以前用 button[data-state] 会把头像菜单、
       主题菜单、开关这些普通按钮也算进来，点一下就整页淡一下，看着像闪屏。 */
    if (t.closest('[role="menu"], [data-reka-menu-content], [aria-haspopup]')) return;
    const hit = t.closest('[role="tab"]:not([aria-haspopup]), .pcl-seg button, [data-pcl-soft]');
    if (!hit) return;
    /* 页签本身就是 <a>（会跳路由）的那种交给 bridgeGo 的轻推移，别双份 */
    if (hit.closest('a[href]')) return;
    softFade();
  }, true);
}

/* 换页/离开前把临时类收干净：
   以前快速连点返回时 pcl-vt / pcl-vt-back 会留在 <html> 上，
   下一页一进来顶栏还带着"转场中"的禁用规则，看着就是卡住不动。 */
window.addEventListener('pagehide', function () {
  const root = document.documentElement;
  root.classList.remove('pcl-vt-back', 'pcl-vt-soft');
  if (document.body) document.body.classList.remove('pcl-vt', 'pcl-push', 'pcl-soft', 'pcl-enter');
  bridgeBusy = false;
}, true);

paintReturn();
paintBackButtons();
paintBridge();
paintSoft();

/* 整块可点：帖子卡、作品卡这一整片都能点进去，不用非得点中那行标题字。
   只在"没点在任何可交互元素上、也没在选文本"时接管，所以按钮、点赞、输入框都不受影响。 */
function paintHit() {
  /* 帖子页、作品页这种详情页里，正文常常引用别的帖子链接，
     整卡接管会把"点正文"误跳成别的帖子，所以详情页不接管。 */
  const p = window.location.pathname;
  if (/\/(forum\/post|works|work)\//.test(p)) return;

  const CARD = 'article, [class*="bg-(--ui-card-translucent)"]';
  const LINK = 'a[href*="/forum/post/"], a[href*="/works/"], a[href*="/work/"]';

  document.addEventListener('click', function (e) {
    if (!skinOn) return;
    if (e.defaultPrevented || e.button !== 0) return;
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const t = e.target;
    if (!t || !t.closest) return;
    if (t.closest('a, button, input, textarea, select, label, [role="button"], [role="menuitem"], [contenteditable="true"]')) return;
    /* 顶栏、侧栏、底栏、弹层里一律不接管 */
    if (t.closest('header, nav, aside, footer, [role="dialog"], [role="menu"]')) return;
    const sel = window.getSelection();
    if (sel && String(sel).length > 0) return;

    /* 只认点到的那一张卡，绝不往外扩到列表容器——否则点页面空白都会跳 */
    const card = t.closest(CARD);
    if (!card) return;
    const a = card.querySelector(LINK);
    if (!a || !a.href) return;
    if (bridgeGo(a, e)) return;
    a.click();
  }, false);
}

paintHit();

/* 先按「开着」挂上，再读设置覆盖，中间不会闪一下没样式 */
applySkin(true);

try {
  chrome.storage.local.get(['settings'], function (g) {
    const st = (g && g.settings) || {};
    applySkin(st.siteSkin !== false, st);
  });
  chrome.storage.onChanged.addListener(function (ch) {
    if (ch.settings && ch.settings.newValue) {
      applySkin(ch.settings.newValue.siteSkin !== false, ch.settings.newValue);
    }
  });
} catch (e) {
  /* 不是扩展环境就不管，页面照旧 */
}

/* ---------- 页面内轻提示 ----------
   系统通知在右下角弹一下就走，页面上的这条是给"正在看站、不想切窗口"的人：
   细条 3 秒自散，点一下直接去那条。跟着站点配色走，不另做一套。
   多条同时来的时候最多留 toastCap 条，超出的折成一个「还有 N 条」汇总条。 */
let toastStack = null;
let toastCap = 2;
let toastOverflow = 0;
let toastMoreEl = null;
let toastMoreTimer = 0;

try {
  chrome.storage.local.get('settings', function (got) {
    const n = Number(got && got.settings && got.settings.toastCap);
    if (n >= 1 && n <= 5) toastCap = n;
  });
  chrome.storage.onChanged.addListener(function (changes, area) {
    if (area === 'local' && changes.settings && changes.settings.newValue) {
      const n = Number(changes.settings.newValue.toastCap);
      if (n >= 1 && n <= 5) toastCap = n;
    }
  });
} catch (e) { /* 存储不可用时用默认值 */ }

function ensureToastStack() {
  if (toastStack && toastStack.isConnected) return toastStack;
  if (!document.body) return null;
  toastStack = document.createElement('div');
  toastStack.className = 'pcl-toast-stack';
  document.body.appendChild(toastStack);
  return toastStack;
}

function buildToast(title, text, url, extraClass) {
  const el = document.createElement('div');
  el.className = 'pcl-toast' + (extraClass ? ' ' + extraClass : '');
  const h = document.createElement('div');
  h.className = 'pcl-toast-t';
  h.textContent = title || 'pickcat 有新消息';
  const p = document.createElement('div');
  p.className = 'pcl-toast-d';
  p.textContent = text || '';
  el.appendChild(h);
  el.appendChild(p);
  el.addEventListener('click', function () {
    const u = el.getAttribute('data-url');
    if (u) location.href = u;
    dismissToast(el);
  });
  el.setAttribute('data-url', url || '');
  return el;
}

function dismissToast(el) {
  if (!el || el.__leaving) return;
  el.__leaving = true;
  el.classList.remove('on');
  setTimeout(function () { try { el.remove(); } catch (e) { /* 已移除 */ } }, 200);
}

function showMoreToast() {
  const stack = ensureToastStack();
  if (!stack) return;
  if (!toastMoreEl || !toastMoreEl.isConnected) {
    toastMoreEl = buildToast('还有 ' + toastOverflow + ' 条新消息', '点开消息中心看全部',
      '/notifications', 'pcl-toast-more');
    stack.appendChild(toastMoreEl);
    requestAnimationFrame(function () { if (toastMoreEl) toastMoreEl.classList.add('on'); });
  } else {
    const d = toastMoreEl.querySelector('.pcl-toast-d');
    const t = toastMoreEl.querySelector('.pcl-toast-t');
    if (t) t.textContent = '还有 ' + toastOverflow + ' 条新消息';
    if (d) d.textContent = '点开消息中心看全部';
    toastMoreEl.classList.add('on');
  }
  clearTimeout(toastMoreTimer);
  toastMoreTimer = setTimeout(function () {
    const el = toastMoreEl;
    toastOverflow = 0;
    toastMoreEl = null;
    dismissToast(el);
  }, 3200);
}

function showToast(title, text, url) {
  const stack = ensureToastStack();
  if (!stack) return;
  const normalCount = stack.querySelectorAll('.pcl-toast:not(.pcl-toast-more)').length;
  if (normalCount >= toastCap) {
    /* 屏幕上已经留了上限条数：不再顶掉它们，多出来的并进「还有 N 条」 */
    toastOverflow += 1;
    showMoreToast();
    return;
  }
  const el = buildToast(title, text, url, '');
  stack.appendChild(el);
  requestAnimationFrame(function () { el.classList.add('on'); });
  setTimeout(function () { dismissToast(el); }, 3000);
}

/* 页内提示音：不打包音频文件，用 WebAudio 现合成两个短音。
   @我 / 回复 / 赞 / 系统各一组音高；柔和档换成正弦波、间隔更长。
   只在页面正被看着、且后台设置里开了页内音时调用。 */
let pclAudioCtx = null;
function playNoteSound(noteType, tone) {
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    if (!pclAudioCtx) pclAudioCtx = new AC();
    const ctx = pclAudioCtx;
    if (ctx.state === 'suspended') { try { ctx.resume(); } catch (e) { /* 等下次手势解锁 */ } }
    const map = {
      mention: [880, 1318.5],
      reply: [659.3, 987.8],
      like: [987.8, 1318.5],
      follow: [587.3, 880],
      system: [523.3, 784]
    };
    const freqs = map[noteType] || map.system;
    const soft = tone === 'soft';
    const t0 = ctx.currentTime + 0.01;
    freqs.forEach(function (f, i) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = soft ? 'sine' : 'triangle';
      osc.frequency.value = f;
      const start = t0 + i * (soft ? 0.13 : 0.07);
      const dur = soft ? 0.24 : 0.15;
      const peak = soft ? 0.045 : 0.07;
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(peak, start + 0.018);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + dur + 0.03);
    });
  } catch (e) { /* 音频被浏览器拦住时就静音，不影响提示条 */ }
}

chrome.runtime.onMessage.addListener(function (msg, sender, sendResponse) {
  if (msg && msg.type === 'PC_NAVIGATE' && msg.url) {
    /* 后台让已有标签跳转时走这里：location.assign 会留历史，浏览器后退能回上一页；
       tabs.update 会替换历史，用户一退就退到不知道哪去了。 */
    try {
      if (new URL(msg.url).origin !== location.origin) { sendResponse({ ok: false, error: 'origin' }); return false; }
    } catch (e) { sendResponse({ ok: false, error: 'url' }); return false; }
    sendResponse({ ok: true });
    setTimeout(function () { try { location.assign(msg.url); } catch (e) { } }, 20);
    return false;
  }
  if (msg && msg.type === 'PC_TOAST') {
    /* 这条细条是画在页面里的：人没在看这个标签（切走了、最小化了）就看不见，
       弹了也白弹。只在页面正被看着时显示、播音；桌面通知走系统通道，不受影响。 */
    const visible = document.visibilityState === 'visible';
    if (visible) {
      showToast(msg.title, msg.text, msg.url);
      if (msg.sound) playNoteSound(msg.noteType, msg.tone);
    }
    sendResponse({ ok: true, shown: visible });
    return false;
  }
  if (msg && msg.type === 'PC_READ_UNREAD') {
    readUnread().then(function (r) { sendResponse(r); }).catch(function (e) {
      sendResponse({ ok: false, error: String(e) });
    });
    return true;
  }
  if (msg && msg.type === 'PC_MARK_ALL_READ') {
    markAllRead().then(function (r) { sendResponse(r); }).catch(function (e) {
      sendResponse({ ok: false, error: String(e) });
    });
    return true;
  }
  return false;
});

/* ---------- 帖内静音快捷入口 ----------
   帖子详情页操作行加一个小喇叭：可静音本帖作者或整个帖子，直接写后台同一份
   muteAuthors / muteItems，设置页「静音名单」里能看到、能取消。
   不改动站点自己的「更多」菜单，避免它重渲染把注入项冲掉；按钮丢了就靠定时补。 */
(function () {
  const POST_RE = /\/forum\/post\/([^/?#]+)/;
  const STYLE_ID = 'pcl-mute-style';
  let authors = [];
  let items = [];
  let wrap = null;
  let menuOpen = false;
  let state = { topicId: '', title: '', authorId: '', authorName: '' };

  function injectStyle() {
    if (document.getElementById(STYLE_ID)) return;
    const st = document.createElement('style');
    st.id = STYLE_ID;
    st.textContent = [
      '.pcl-mute-wrap{position:relative;display:inline-flex;align-items:center;}',
      '.pcl-mute-btn{display:inline-flex;align-items:center;justify-content:center;width:32px;height:32px;padding:0;margin:0 0 0 2px;border:0;border-radius:8px;background:transparent;color:var(--ui-text-dimmed,#9aa0aa);cursor:pointer;transition:background .15s,color .15s,transform .1s;}',
      '.pcl-mute-btn:hover{background:var(--ui-bg-elevated,rgba(0,0,0,.06));color:var(--ui-text-highlighted,#111);}',
      '.pcl-mute-btn:active{transform:scale(.9);}',
      '.pcl-mute-btn.on{color:#e5484d;}',
      '.pcl-mute-btn svg{width:18px;height:18px;display:block;}',
      '.pcl-mute-menu{position:fixed;z-index:2147483600;min-width:188px;padding:6px;border-radius:12px;background:var(--ui-bg,#fff);border:1px solid var(--ui-border,rgba(0,0,0,.08));box-shadow:0 12px 32px rgba(0,0,0,.16);font-size:13px;color:var(--ui-text,#222);}',
      '.pcl-mute-item{display:flex;align-items:center;gap:8px;width:100%;padding:8px 10px;border:0;border-radius:8px;background:transparent;color:inherit;text-align:left;cursor:pointer;line-height:1.35;}',
      '.pcl-mute-item:hover{background:var(--ui-bg-elevated,rgba(0,0,0,.06));}',
      '.pcl-mute-item .tick{margin-left:auto;color:#e5484d;font-weight:700;}',
      '.pcl-mute-sep{height:1px;margin:5px 8px;background:var(--ui-border,rgba(0,0,0,.08));}'
    ].join('');
    (document.head || document.documentElement).appendChild(st);
  }

  function loadSettings(cb) {
    try {
      chrome.storage.local.get(['settings'], function (g) {
        const s = (g && g.settings) || {};
        authors = Array.isArray(s.muteAuthors) ? s.muteAuthors : [];
        items = Array.isArray(s.muteItems) ? s.muteItems : [];
        if (cb) cb();
      });
    } catch (e) { if (cb) cb(); }
  }

  try {
    chrome.storage.onChanged.addListener(function (ch, area) {
      if (area === 'local' && ch.settings && ch.settings.newValue) {
        const s = ch.settings.newValue;
        authors = Array.isArray(s.muteAuthors) ? s.muteAuthors : [];
        items = Array.isArray(s.muteItems) ? s.muteItems : [];
        paintBtn();
        if (menuOpen) closeMenu();
      }
    });
  } catch (e) { }

  function authorMuted() {
    return !!(state.authorId && authors.some(function (m) { return m && String(m.id) === String(state.authorId); }));
  }
  function topicMuted() {
    return items.some(function (m) { return m && m.kind === 'topic' && String(m.id) === String(state.topicId); });
  }

  function sendMsg(msg, cb) {
    try {
      chrome.runtime.sendMessage(msg, function (r) {
        if (r && r.settings) {
          authors = Array.isArray(r.settings.muteAuthors) ? r.settings.muteAuthors : authors;
          items = Array.isArray(r.settings.muteItems) ? r.settings.muteItems : items;
        }
        if (cb) cb(r || {});
      });
    } catch (e) { if (cb) cb({}); }
  }

  const ICON_ON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5 6 9H2v6h4l5 4z"/><line x1="22" y1="9" x2="16" y2="15"/><line x1="16" y1="9" x2="22" y2="15"/></svg>';
  const ICON_OFF = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5 6 9H2v6h4l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M18.5 5.5a9 9 0 0 1 0 13"/></svg>';

  function paintBtn() {
    if (!wrap) return;
    const b = wrap.querySelector('.pcl-mute-btn');
    if (!b) return;
    const on = authorMuted() || topicMuted();
    b.classList.toggle('on', on);
    b.innerHTML = on ? ICON_ON : ICON_OFF;
    b.title = on ? '已静音（点击可管理）' : '静音作者或本帖';
    b.setAttribute('aria-label', b.title);
    b.setAttribute('aria-pressed', on ? 'true' : 'false');
  }

  function closeMenu() {
    const m = document.querySelector('.pcl-mute-menu');
    if (m) m.remove();
    menuOpen = false;
    document.removeEventListener('mousedown', onDocDown, true);
  }

  function onDocDown(e) {
    if (wrap && wrap.contains(e.target)) return;
    if (e.target.closest && e.target.closest('.pcl-mute-menu')) return;
    closeMenu();
  }

  function menuRow(label, checked, onClick) {
    const row = document.createElement('button');
    row.type = 'button';
    row.className = 'pcl-mute-item';
    const txt = document.createElement('span');
    txt.textContent = label;
    row.appendChild(txt);
    if (checked) {
      const tick = document.createElement('span');
      tick.className = 'tick';
      tick.textContent = '✓';
      row.appendChild(tick);
    }
    row.addEventListener('click', function (ev) {
      ev.preventDefault();
      ev.stopPropagation();
      onClick();
      closeMenu();
      paintBtn();
    });
    return row;
  }

  function openMenu() {
    closeMenu();
    if (!state.topicId) return;
    const r = wrap.getBoundingClientRect();
    const menu = document.createElement('div');
    menu.className = 'pcl-mute-menu';
    const aOn = authorMuted();
    const tOn = topicMuted();
    const aName = state.authorName || '该作者';

    if (state.authorId) {
      menu.appendChild(menuRow((aOn ? '取消静音作者 ' : '静音作者 ') + aName, aOn, function () {
        if (aOn) sendMsg({ type: 'PC_MUTE_DEL', kind: 'author', id: state.authorId });
        else sendMsg({ type: 'PC_MUTE_ADD', author: { id: state.authorId, name: aName } });
      }));
    }
    menu.appendChild(menuRow(tOn ? '取消静音本帖' : '静音本帖', tOn, function () {
      if (tOn) sendMsg({ type: 'PC_MUTE_DEL', kind: 'item', itemKind: 'topic', id: state.topicId });
      else sendMsg({ type: 'PC_MUTE_ADD', item: { kind: 'topic', id: state.topicId, label: state.title || state.topicId } });
    }));

    document.body.appendChild(menu);
    const mw = menu.offsetWidth || 190;
    let left = Math.min(r.right - mw, window.innerWidth - mw - 8);
    left = Math.max(8, left);
    let top = r.bottom + 6;
    if (top + menu.offsetHeight > window.innerHeight - 8) top = Math.max(8, r.top - menu.offsetHeight - 6);
    menu.style.left = left + 'px';
    menu.style.top = top + 'px';
    menuOpen = true;
    setTimeout(function () { document.addEventListener('mousedown', onDocDown, true); }, 0);
  }

  function findAnchor() {
    return document.querySelector('button[aria-label="分享帖子"]') ||
      document.querySelector('button[aria-label*="分享"]') ||
      document.querySelector('button[aria-label^="更多帖子"]');
  }

  function readState(topicId) {
    let title = '';
    const h1 = document.querySelector('h1');
    if (h1 && h1.textContent.trim()) title = h1.textContent.trim();
    if (!title) {
      title = String(document.title || '').replace(/\s*[·\-|_]\s*PICKCAT.*$/i, '').trim();
    }
    let authorId = state.authorId;
    let authorName = state.authorName;
    const anchor = findAnchor();
    if (anchor && (!authorId || !authorName)) {
      let box = anchor;
      for (let i = 0; i < 8 && box; i++) {
        const a = box.querySelector('a[href*="/profile/"]');
        if (a) {
          const hm = a.getAttribute('href').match(/\/profile\/([^/?#]+)/);
          if (hm) authorId = hm[1];
          const al = a.getAttribute('aria-label') || '';
          const nm = al.match(/查看\s*(.+?)\s*的个人主页/);
          authorName = nm ? nm[1] : (a.textContent.trim() || authorName);
          if (authorId) break;
        }
        box = box.parentElement;
      }
    }
    return { topicId: topicId, title: title, authorId: authorId || '', authorName: authorName || '' };
  }

  function removeWrap() {
    if (menuOpen) closeMenu();
    if (wrap && wrap.parentNode) wrap.parentNode.removeChild(wrap);
    wrap = null;
  }

  function tick() {
    const m = location.pathname.match(POST_RE);
    if (!m) { if (wrap) removeWrap(); return; }
    const topicId = m[1];
    const anchor = findAnchor();
    if (!anchor) return; /* 操作行还没渲染，下一拍再试 */

    if (!wrap || !wrap.isConnected || wrap.dataset.topic !== topicId) {
      removeWrap();
      injectStyle();
      state = { topicId: topicId, title: '', authorId: '', authorName: '' };
      wrap = document.createElement('span');
      wrap.className = 'pcl-mute-wrap';
      wrap.dataset.topic = topicId;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'pcl-mute-btn';
      btn.addEventListener('click', function (e) {
        e.preventDefault();
        e.stopPropagation();
        if (menuOpen) closeMenu(); else openMenu();
      });
      wrap.appendChild(btn);
      /* 优先插在分享按钮后面；找不到分享就插到「更多」前面 */
      if (anchor.getAttribute('aria-label') && anchor.getAttribute('aria-label').indexOf('更多帖子') === 0) {
        anchor.insertAdjacentElement('beforebegin', wrap);
      } else {
        anchor.insertAdjacentElement('afterend', wrap);
      }
      loadSettings(paintBtn);
    }

    const next = readState(topicId);
    if (next.title || next.authorId) state = Object.assign(state, next);
    paintBtn();
  }

  try {
    window.setInterval(tick, 700);
    tick();
  } catch (e) { }
})();

