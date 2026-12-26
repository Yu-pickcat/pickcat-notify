/* Pickcat 消息通知助手：后台定时检查未读数，网页关掉后照样弹通知 */

/* 站点已迁到 shequ.pickcat.com；旧域 pickcat.dao3.fun 只剩 301 跳转，
   跳过去的目标域名没有权限就会被浏览器拦掉，所以一律直连新域 */
const BASE = 'https://shequ.pickcat.com';
const SITE_HOSTS = ['shequ.pickcat.com', 'pickcat.dao3.fun'];
const API_SUMMARY = BASE + '/api/v1/notification-summary';
/* 一次多拉几条：站点默认 5 条，消息一多就有几条只进「还有 N 条」的汇总里，
   谁发的、哪条帖子全看不到。15 条足够覆盖一轮的新消息，也不至于把接口拉爆 */
const API_LIST = BASE + '/api/v1/notifications?limit=15';
/* 系统通知里那张图：Windows 的图标位就那么大，能做的是让图案自己占满，
   别留一圈白边——以前用 hot128，150 来个像素里字形只占一半，缩到通知里就一小点。 */
const ICON_PATH = 'icons/notify256.png';

const DEFAULTS = {
  enabled: true,
  mode: 'smart',
  chain: ['page', 'direct'],
  intervalMin: 1,
  notify: true,
  /* 关注类单独一档：想收新粉丝、又不想被管理通知打扰的人，终于能分开设了 */
  notifyTypes: { mention: true, reply: true, like: true, follow: true, system: true },
  notifyMax: 3,
  badge: false,
  sound: true,
  /* 关注关键词：标题、摘要或作者名命中其中任意一个，就不管类型开关，直接弹 */
  keywords: [],
  dndEnabled: false,
  dndStart: '22:30',
  dndEnd: '07:00',
  /* 多区段免打扰：每段 { id, on, start, end, days:[0..6] }，0 = 周日。
     默认 null = 从没设过，读取时把旧的 dndStart / dndEnd 当成「每天一段」；
     用户把段全删光后存 []，就不会再迁移回来 */
  dndSegments: null,
  /* 区段内仍然放行的类型（空数组 = 全静音）；关键词命中始终放行 */
  dndAllowTypes: [],
  /* 静音名单：这里面的作者、帖子、作品不再弹通知（未读数照常统计，不会漏消息） */
  muteAuthors: [],
  muteItems: [],
  /* 站点外观：给站点套同一套皮肤；关掉就是官网原样 */
  siteSkin: true,
  /* 点通知去哪：direct = 直达那一楼；center = 消息中心（按这条消息的类型自动停到对应栏） */
  notifyTarget: 'direct',
  /* 页面内轻提示：右下角细条，3 秒自散 */
  toast: false,
  /* 同类系统通知聚合窗口（分钟）：窗口内的多条合成一条；0 = 每条都单独弹。
     单条仍直达楼层，聚成多条后点通知进对应消息中心分类 */
  mergeWindowMin: 5,
  /* 网页右下角提示条同屏最多几条，超出的折成一个「还有 N 条」 */
  toastCap: 2,
  /* 页内提示音：只在网页提示条显示时由页面合成播放（桌面通知音归系统管）；
     toastTone = chime 清脆双音 / soft 柔和单音。按消息类型给不同音高 */
  toastSound: false,
  toastTone: 'chime',
  /* 推送到手机：一个第三方地址，每条通知同时发一次 */
  pushOn: false,
  pushUrl: '',
  /* 追更：手动记下的帖子，后面有新楼就提醒一次 */
  followTopics: [],
  /* 每日摘要：到点把最近 24 小时汇总成一条系统通知；当天没消息不弹 */
  digestOn: true,
  digestTime: '20:00'
};

/* 扩展内部仍分五类（mention/reply/like/follow/system），用于开关、统计、提示音、聚合。
   站点消息中心 2026-12 改版后左侧只有四栏，tab 名也变了（实测登录态）：
   reply「回复与@」（@我已并进这一栏，旧 ?tab=mention 不再是独立栏）、
   like「收到的赞」、following「关注动态」、system「系统通知」。
   centerUrl 负责把内部类别翻译成站点真实 tab；对不上的一律落 system。 */
const CENTER_TABS = ['reply', 'like', 'following', 'system'];
const SITE_TAB = {
  mention: 'reply',
  reply: 'reply',
  like: 'like',
  follow: 'following',
  following: 'following',
  system: 'system'
};
const TYPE_TAB = {
  USER_MENTIONED: 'mention',
  WORK_COMMENT_MENTIONED: 'mention',
  REPLY_CREATED: 'reply',
  WORK_COMMENT_CREATED: 'reply',
  WORK_COMMENT_REPLY_CREATED: 'reply',
  POST_LIKED: 'like',
  WORK_LIKED: 'like',
  WORK_COMMENT_LIKED: 'like',
  /* 只有“别人关注我”算社交关注；FOLLOWED_AUTHOR_* 是我追更的作者发新内容，仍归系统/追更 */
  USER_FOLLOWED: 'follow'
};
function tabForType(type) {
  const t = String(type || '').toUpperCase();
  if (TYPE_TAB[t]) return TYPE_TAB[t];
  if (t.indexOf('MENTION') >= 0) return 'mention';
  if (t.indexOf('REPLY') >= 0 || t.indexOf('COMMENT_CREATED') >= 0) return 'reply';
  if (t.indexOf('LIKED') >= 0) return 'like';
  if (t === 'USER_FOLLOWED') return 'follow';
  return 'system';
}
function centerUrl(tab) {
  const t = SITE_TAB[tab] || (CENTER_TABS.indexOf(tab) >= 0 ? tab : 'system');
  return BASE + '/notifications?tab=' + t;
}

const EMPTY_STATE = {
  unread: 0,
  lastCount: 0,
  lastCheck: 0,
  via: '',
  error: '',
  loggedOut: false,
  recent: [],
  readSeen: []
};

/* ---------- 版本与更新（参考 PICKCAT Plus 的「关于页检查更新」） ----------
   解压加载的扩展没有自动更新通道，只能自己比对远端版本号。
   源顺序：GitHub Releases API（发布即生效、不走 CDN 缓存）→ jsDelivr 镜像的 manifest.json。
   两个源都返回 Access-Control-Allow-Origin: *，后台直接 fetch，不需要新增 host 权限。 */
const REPO = 'Yu-pickcat/pickcat-notify';
const RELEASES_API = 'https://api.github.com/repos/' + REPO + '/releases?per_page=5';
const RELEASE_PAGE = 'https://github.com/' + REPO + '/releases/tag/';
/* 版本号 → Release 页地址。tag 一律小写 v 前缀（version 只有三段数字），
   直接拼 version 会得到 /releases/tag/2.6.4 这种不存在的地址，点开就是 404 */
function releaseUrl(ver) {
  var t = String(ver || '').trim();
  if (t.charAt(0) === 'V') t = 'v' + t.slice(1);
  else if (t.charAt(0) !== 'v') t = t ? 'v' + t : '';
  return t ? RELEASE_PAGE + encodeURIComponent(t) : 'https://github.com/' + REPO + '/releases';
}
/* 直连 raw.githubusercontent 拉仓库里的 manifest，作为 GitHub API 不通时的备用版本来源 */
const MANIFEST_SOURCES = [
  'https://raw.githubusercontent.com/' + REPO + '/main/pickcat-notify/manifest.json'
];
const UPDATE_KEY = 'updateCheck';
const UPDATE_TTL = 6 * 60 * 60 * 1000;
/* 同一个 Release 资产的下载线路：GitHub 官方 + 19 个常用 GitHub 加速域名。
   它们只改变下载地址，不改文件本身；每条都要在最后用 GitHub API 的 sha256 校验。 */
const UPDATE_MIRRORS = [
  { id: 'github', name: 'GitHub 官方', prefix: '' },
  { id: 'ghproxy', name: 'ghproxy.net', prefix: 'https://ghproxy.net/' },
  { id: 'ghfast', name: 'ghfast.top', prefix: 'https://ghfast.top/' },
  { id: 'gh-proxy', name: 'gh-proxy.com', prefix: 'https://gh-proxy.com/' },
  { id: 'ghproxy-cn', name: 'ghproxy.cn', prefix: 'https://ghproxy.cn/' },
  { id: 'gh-proxy-net', name: 'gh-proxy.net', prefix: 'https://gh-proxy.net/' },
  { id: 'ghps', name: 'ghps.cc', prefix: 'https://ghps.cc/' },
  { id: 'ddlc', name: 'gh.ddlc.top', prefix: 'https://gh.ddlc.top/' },
  { id: 'moeyy', name: 'github.moeyy.xyz', prefix: 'https://github.moeyy.xyz/' },
  { id: 'llkk', name: 'gh.llkk.cc', prefix: 'https://gh.llkk.cc/' },
  { id: '6yit', name: 'gh.6yit.com', prefix: 'https://gh.6yit.com/' },
  { id: 'h233', name: 'gh.h233.eu.org', prefix: 'https://gh.h233.eu.org/' },
  { id: 'llycloud', name: 'gh-proxy.llycloud.com', prefix: 'https://gh-proxy.llycloud.com/' },
  { id: 'ghproxy-cfd', name: 'ghproxy.cfd', prefix: 'https://ghproxy.cfd/' },
  { id: 'gh-proxy-org', name: 'gh-proxy.org', prefix: 'https://gh-proxy.org/' },
  { id: 'ghproxy-org', name: 'ghproxy.org', prefix: 'https://ghproxy.org/' },
  { id: 'ghapi999', name: 'gh.api.99988866.xyz', prefix: 'https://gh.api.99988866.xyz/' },
  { id: 'ghproxy1888', name: 'ghproxy.1888866.xyz', prefix: 'https://ghproxy.1888866.xyz/' },
  { id: 'ghproxy-cc', name: 'ghproxy.cc', prefix: 'https://ghproxy.cc/' },
  { id: 'gh-proxy-vercel', name: 'gh-proxy.vercel.app', prefix: 'https://gh-proxy.vercel.app/' }
];

/* ---------- 联盟（pickcat-adds-union / PCP-1 v1.0） ---------- */
const UNION_PLUGIN_ID = 'shequ.pickcat.notify';
const UNION_API = 'https://pua.dao5.fun/api/v1';
const UNION_TOKEN_KEY = 'union.installToken';
const UNION_REGISTRY_KEY = 'union.registry';
const UNION_REGISTRY_TTL = 24 * 60 * 60 * 1000;

async function getUnionToken() {
  const g = await chrome.storage.local.get(UNION_TOKEN_KEY);
  return g[UNION_TOKEN_KEY] || '';
}
async function saveUnionToken(t) {
  await chrome.storage.local.set({ [UNION_TOKEN_KEY]: t });
}
async function ensureUnionToken(install) {
  let token = await getUnionToken();
  if (!token || install) {
    const uuid = (typeof crypto !== 'undefined' && crypto.randomUUID)
      ? crypto.randomUUID()
      : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) {
          const r = Math.floor(Math.random() * 16); return (c === 'x' ? r : (r & 3 | 8)).toString(16);
        });
    token = uuid.replace(/-/g, '');
    await saveUnionToken(token);
  }
  return token;
}

/* 注册安装令牌：提交令牌 + 扩展 ID + pluginId + 版本，服务端把令牌与扩展 ID 绑定 */
async function registerPresence() {
  const token = await ensureUnionToken(false);
  try {
    const res = await fetch(UNION_API + '/presence/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        installToken: token,
        extensionId: chrome.runtime.id,
        pluginId: UNION_PLUGIN_ID,
        version: chrome.runtime.getManifest().version
      })
    });
    if (!res.ok) throw new Error('http ' + res.status);
    const data = await res.json().catch(function () { return {}; });
    return { ok: true, verified: !!data.verified };
  } catch (e) {
    return { ok: false, error: String((e && e.message) || e) };
  }
}

async function unionRegistry() {
  const cached = (await chrome.storage.local.get(UNION_REGISTRY_KEY))[UNION_REGISTRY_KEY];
  if (cached && cached.fetchedAt && Date.now() - cached.fetchedAt < UNION_REGISTRY_TTL) return cached;
  try {
    const res = await fetch(UNION_API + '/union/registry');
    if (!res.ok) throw new Error('http ' + res.status);
    const data = await res.json();
    const entry = (data.entries || []).find(function (e) { return e.pluginId === UNION_PLUGIN_ID; }) || {};
    const registry = {
      minAllowedVersion: entry.minAllowedVersion || null,
      status: entry.status || null,
      fetchedAt: Date.now()
    };
    await chrome.storage.local.set({ [UNION_REGISTRY_KEY]: registry });
    return registry;
  } catch (e) {
    return cached || { minAllowedVersion: null, status: null, fetchedAt: 0 };
  }
}

/* ---------- 通知记账（参考 PickScribe 的按 id 去重） ----------
   seen = 已经提醒过/已经见过的通知 id，首轮只记账不弹，避免装完把历史未读全弹一遍；
   pending = 通知 id → 点击跳转链接，落盘保存，后台被挂起后点击也还能直达 */
const NOTE_STATE_KEY = 'notifySeen';
const NOTE_PREFIX = 'pickcat-n-';
const SEEN_LIMIT = 300;
const PENDING_LIMIT = 60;

/* ---------- 静音名单 ---------- */

/* 一条消息是不是被静音名单挡掉了：作者、帖子、作品三种，任一命中就闭嘴 */
function mutedBy(c, one) {
  if (!one) return false;
  const authors = Array.isArray(c.muteAuthors) ? c.muteAuthors : [];
  const items = Array.isArray(c.muteItems) ? c.muteItems : [];
  if (one.actorId && authors.some(function (m) { return m && String(m.id) === String(one.actorId); })) return true;
  if (one.topicId && items.some(function (m) { return m && m.kind === 'topic' && String(m.id) === String(one.topicId); })) return true;
  if (one.workId && items.some(function (m) { return m && m.kind === 'work' && String(m.id) === String(one.workId); })) return true;
  return false;
}

/* ---------- 存储 ---------- */

/* 检查方式只留页面和直连：后台页兜底会自己弹小窗，已经停用；
   旧设置里如果还存着 window / custom 含 window，读取时一律收回智能 */
function cleanReadMode(s) {
  const all = ['page', 'direct'];
  const raw = s || {};
  let mode = String(raw.mode || 'smart');
  let chain = Array.isArray(raw.chain)
    ? raw.chain.filter(function (k) { return all.indexOf(k) >= 0; })
    : [];
  const hadWindow = Array.isArray(raw.chain) && raw.chain.indexOf('window') >= 0;
  if (mode === 'window' || hadWindow) mode = 'smart';
  if (mode === 'custom') {
    if (!chain.length) return { mode: 'smart', chain: all };
    if (chain.length === 2) return { mode: 'smart', chain: all };
    return { mode: 'custom', chain: chain };
  }
  if (mode === 'page' || mode === 'direct') return { mode: mode, chain: [mode] };
  return { mode: 'smart', chain: all };
}

async function cfg() {
  const got = await chrome.storage.local.get('settings');
  const merged = Object.assign({}, DEFAULTS, got.settings || {});
  const m = cleanReadMode(merged);
  merged.mode = m.mode;
  merged.chain = m.chain;
  return merged;
}

async function st() {
  const got = await chrome.storage.local.get('state');
  return Object.assign({}, EMPTY_STATE, got.state || {});
}

async function saveSt(patch) {
  const cur = await st();
  const next = Object.assign({}, cur, patch);
  await chrome.storage.local.set({ state: next });
  return next;
}

function sleep(ms) {
  return new Promise(function (r) { setTimeout(r, ms); });
}

/* 新开标签；浏览器刚启动、窗口刚被关掉，或闹钟唤醒 SW 的瞬间，当前窗口可能还没就绪，
   tabs.create 会 reject「No current window」。这里延迟重试一次；仍失败就静默放弃 */
function createOrRetry(url) {
  return chrome.tabs.create({ url: url }).catch(function () {
    return sleep(800).then(function () {
      return chrome.tabs.create({ url: url });
    });
  }).catch(function () { /* 窗口仍未就绪，放弃 */ });
}

/* 打开链接。共存时最关键的一条：消息中心、更新页这类「不带锚点」的地址，
   如果已经开着就直接切过去，不再开第二个标签——同时装了 PICKCAT Plus / PickScribe 时，
   两边都会点开消息中心，这样最多只会有一个消息中心标签，不会开出一排重复页。
   带 #post-<楼号> 的帖子链接也算完整目标：同一层已经开着就直接切过去，
   不同楼层不混用，避免点开还被带到旧楼层。 */
async function focusWindow(windowId) {
  if (windowId == null) return;
  try { await chrome.windows.update(windowId, { focused: true }); } catch (e) { /* 窗口没了 */ }
}

/* 在已有标签里用 location.assign 跳转：tabs.update 会把当前历史整条替换掉，
   用户按后退就回到别的页面；走页面内跳转才会留下“上一页”。内容脚本没接通时
   不再原地替换历史，改为新开标签，旧页留作后退目标。 */
async function goInTab(tabId, url) {
  if (!tabId) return false;
  try {
    const r = await Promise.race([
      chrome.tabs.sendMessage(tabId, { type: 'PC_NAVIGATE', url: url }),
      new Promise(function (_, reject) { setTimeout(function () { reject(new Error('timeout')); }, 1200); })
    ]);
    if (r && r.ok) return true;
  } catch (e) { /* 内容脚本还没注入，或页面不接受消息 */ }
  /* 内容脚本没接通时不能再用 tabs.update：那会把当前页从历史里替换掉，
     用户按后退就回不到刚才那一页。宁可新开一个标签，旧页和历史都保留。 */
  try {
    await chrome.tabs.create({ url: url, active: true });
    return true;
  } catch (e) {
    return false;
  }
}

async function openTab(url) {
  const target = String(url || '');
  if (!target) return;
  let u = null;
  try { u = new URL(target); } catch (e) { u = null; }
  /* 站外地址、扩展自己的页面：新开 */
  if (!u || u.origin !== BASE) {
    createOrRetry(target);
    return;
  }
  try {
    const tabs = await chrome.tabs.query({ url: BASE + '/*' });
    const live = (tabs || []).filter(function (t) {
      return t.id != null && !t.incognito && t.url;
    });
    /* 先找完全相同的地址（带 #post-2 的楼层也算），有就切过去 */
    let hit = live.find(function (t) { return t.url === target; }) || null;

    /* 消息中心只留一个标签：已经开在别的分类，也要把它改到这次该停的分类 */
    if (!hit && u.pathname === '/notifications') {
      hit = live.find(function (t) {
        try { return new URL(t.url).pathname === '/notifications'; } catch (e) { return false; }
      }) || null;
    }

    if (hit) {
      if (hit.url !== target) {
        try { await chrome.tabs.update(hit.id, { active: true }); await goInTab(hit.id, target); }
        catch (e) { await createOrRetry(target); return; }
      } else {
        try { await chrome.tabs.update(hit.id, { active: true }); } catch (e) { /* 标签没了 */ }
      }
      await focusWindow(hit.windowId);
      return;
    }

    /* 没有这个地址时，优先在当前正在看的 Pickcat 标签里打开：
       这样浏览器后退能回到刚才那一页，而不是新开一个空白标签回不去。
       如果当前标签不是站内，再新开。 */
    let act = (await chrome.tabs.query({ active: true, lastFocusedWindow: true }))[0];
    let actUrl = null;
    if (act && act.id != null && act.url && !act.incognito) {
      try { actUrl = new URL(act.url); } catch (e) { actUrl = null; }
    }
    /* 多窗口/无头环境里 lastFocusedWindow 可能指到一个没有地址的标签，
       退一步在所有活动标签里找正在看的 Pickcat 页 */
    if (!actUrl || actUrl.origin !== BASE) {
      const more = await chrome.tabs.query({ active: true });
      const pc = (more || []).find(function (t) {
        if (!t || t.id == null || t.incognito || !t.url) return false;
        try { return new URL(t.url).origin === BASE; } catch (e) { return false; }
      });
      if (pc) {
        act = pc;
        try { actUrl = new URL(pc.url); } catch (e) { actUrl = null; }
      }
    }
    if (actUrl && actUrl.origin === BASE) {
      try {
        await chrome.tabs.update(act.id, { active: true });
        await goInTab(act.id, target);
        await focusWindow(act.windowId);
        return;
      } catch (e) { /* 落到新开 */ }
    }
    await createOrRetry(target);
  } catch (e) {
    /* 查询本身失败（比如没有读标签地址的权限）就老实开新的 */
    createOrRetry(target);
  }
}

function clampMin(v) {
  var n = Number(v) || 1;
  if (n < 0.5) n = 0.5;
  if (n > 60) n = 60;
  return n;
}

/* 手改的 JSON 里可能写 "false" 这种字符串，不能一律当 truthy */
function asBool(v, dflt) {
  if (v === undefined || v === null) return dflt;
  if (typeof v === 'string') {
    const t = v.trim().toLowerCase();
    if (t === 'false' || t === '0' || t === 'off' || t === 'no' || t === '') return false;
    if (t === 'true' || t === '1' || t === 'on' || t === 'yes') return true;
  }
  return !!v;
}

/* ---------- 版本比较 ---------- */

/* 逐段按数字比，不能按字符串比：字符串会把 2.10 判成比 2.9 小。
   返回 1 表示 a 新、-1 表示 a 旧、0 表示一样 */
function verCmp(a, b) {
  const x = String(a || '').split('.');
  const y = String(b || '').split('.');
  const n = Math.max(x.length, y.length);
  for (let i = 0; i < n; i++) {
    const p = Number(x[i]) || 0;
    const q = Number(y[i]) || 0;
    if (p > q) return 1;
    if (p < q) return -1;
  }
  return 0;
}

/* 'v2.4.7-beta' → '2.4.7'；取不到数字就返回空串 */
function tagVersion(tag) {
  const m = String(tag || '').match(/(\d+\.\d+(?:\.\d+)*)/);
  return m ? m[1] : '';
}

/* 带超时的 JSON 请求；失败、超时、非 2xx 都返回 null，不抛错（离线时静默） */
async function readJsonSafe(url, ms) {
  let ctl = null;
  let timer = 0;
  try {
    if (typeof AbortController === 'function') {
      ctl = new AbortController();
      timer = setTimeout(function () { ctl.abort(); }, ms || 8000);
    }
    const res = await fetch(url, {
      cache: 'no-store',
      credentials: 'omit',
      headers: { accept: 'application/json' },
      signal: ctl ? ctl.signal : undefined
    });
    if (!res.ok) return null;
    return await readBodyTimeout(res.json(), ms || 8000);
  } catch (e) {
    return null;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/* 带超时的普通请求：后台检查不能无限等一个半死的连接，
   否则 pollRunning 会一直挂在 true，后面的检查全被跳过 */
function fetchTimeout(url, opts, ms) {
  const ctl = typeof AbortController === 'function' ? new AbortController() : null;
  const o = Object.assign({}, opts || {});
  let timer = 0;
  if (ctl) {
    o.signal = ctl.signal;
    timer = setTimeout(function () { try { ctl.abort(); } catch (e) { } }, Number(ms) > 0 ? Number(ms) : 12000);
  }
  return fetch(url, o).then(function (res) {
    if (timer) clearTimeout(timer);
    return res;
  }, function (err) {
    if (timer) clearTimeout(timer);
    throw err;
  });
}

/* 响应头回来不等于内容回来了：res.json() / res.blob() 还要读 body，
   半死的连接可以卡在这一步。给 body 也加一道超时，避免 poll 永远不结束。 */
function readBodyTimeout(promise, ms) {
  return Promise.race([
    Promise.resolve(promise),
    sleep(Number(ms) > 0 ? Number(ms) : 8000).then(function () {
      throw new Error('读取响应超时');
    })
  ]);
}

/* Release 里挑扩展包；名字固定是 pickcat-notify.zip，找不到时才退到任意 zip */
function releaseAsset(rel) {
  const list = Array.isArray(rel && rel.assets) ? rel.assets : [];
  const a = list.find(function (x) { return x && /^pickcat-notify\.zip$/i.test(x.name); })
    || list.find(function (x) { return x && /\.zip$/i.test(x.name); })
    || null;
  if (!a) return null;
  return {
    name: a.name,
    url: a.browser_download_url || '',
    size: Number(a.size) || 0,
    digest: String(a.digest || '').toLowerCase()
  };
}

/* 取远端最新版本：先问 Releases（能同时拿到 tag 与下载页），再退回镜像里的 manifest */
async function fetchLatestVersion() {
  const rel = await readJsonSafe(RELEASES_API + '&_=' + Date.now(), 9000);
  if (Array.isArray(rel)) {
    const list = rel.filter(function (r) { return r && !r.draft && r.tag_name; });
    if (list.length) {
      const ver = tagVersion(list[0].tag_name);
      if (ver) {
        return {
          version: ver,
          tag: list[0].tag_name,
          url: list[0].html_url || releaseUrl(list[0].tag_name),
          asset: releaseAsset(list[0])
        };
      }
    }
  }
  /* 镜像源各自缓存进度不一样（jsDelivr 边缘节点可能还停在旧版本），
     所以并行拉全部、取其中版本号最大的那个，而不是第一个成功就算数 */
  const got = await Promise.all(MANIFEST_SOURCES.map(function (u) {
    return readJsonSafe(u + '?_=' + Date.now(), 6000);
  }));
  let best = '';
  for (let i = 0; i < got.length; i++) {
    const ver = tagVersion(got[i] && got[i].version);
    if (ver && verCmp(ver, best) > 0) best = ver;
  }
  if (best) return { version: best, tag: '', url: 'https://github.com/' + REPO + '/releases', asset: null };
  return null;
}

/* force=false 时优先用 6 小时内的缓存，避免设置页每开一次都请求外网 */
async function checkUpdate(force) {
  const local = chrome.runtime.getManifest().version;
  const got = await chrome.storage.local.get(UPDATE_KEY);
  const cached = got[UPDATE_KEY];
  if (!force && cached && cached.version && cached.at && Date.now() - cached.at < UPDATE_TTL) {
    return {
      ok: true,
      local: local,
      latest: cached.version,
      url: cached.url || '',
      asset: cached.asset || null,
      hasNew: verCmp(cached.version, local) > 0,
      cached: true,
      at: cached.at
    };
  }
  const r = await fetchLatestVersion();
  if (!r) {
    return { ok: false, local: local, latest: '', url: '', asset: null, hasNew: false, error: '网络不通，稍后再试' };
  }
  const at = Date.now();
  const patch = {};
  patch[UPDATE_KEY] = { version: r.version, url: r.url, asset: r.asset || null, at: at };
  await chrome.storage.local.set(patch);
  return {
    ok: true,
    local: local,
    latest: r.version,
    url: r.url,
    asset: r.asset || null,
    hasNew: verCmp(r.version, local) > 0,
    cached: false,
    at: at
  };
}

/* ---------- 设置页内下载更新包 ----------
   流程：GitHub API 拿版本 + ZIP 地址 + sha256 → 各线路并发探速 →
   选最快下载 → 本地算 SHA-256 对比 → 把校验过的字节交给设置页保存。
   浏览器不允许扩展改写自己的安装目录，所以最后一步仍是用户在扩展管理页点「重新加载」。 */
function emitUpdateProgress(payload) {
  try {
    const p = chrome.runtime.sendMessage(Object.assign({ type: 'PC_UPDATE_PROGRESS', at: Date.now() }, payload || {}));
    if (p && typeof p.catch === 'function') p.catch(function () { });
  } catch (e) { /* 设置页已经关了 */ }
}

/* 只请求第一个字节，测的是响应头到达时间；有的镜像忽略 Range 会回 200，取消 body 即可 */
async function probeUpdateMirror(mirror, asset, ms) {
  const ctl = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = ctl ? setTimeout(function () { try { ctl.abort(); } catch (e) { } }, Number(ms) || 6000) : 0;
  const started = Date.now();
  try {
    const res = await fetch(mirror.prefix + asset.url, {
      cache: 'no-store',
      credentials: 'omit',
      headers: { range: 'bytes=0-0' },
      signal: ctl ? ctl.signal : undefined
    });
    if (!res.ok && res.status !== 206) throw new Error('HTTP ' + res.status);
    try { if (res.body) await res.body.cancel(); } catch (e) { }
    return { mirror: mirror, ms: Date.now() - started, ok: true };
  } catch (e) {
    return { mirror: mirror, ms: 0, ok: false, error: String((e && e.message) || e) };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function downloadUpdateFromMirror(mirror, asset, onProgress) {
  const ctl = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = ctl ? setTimeout(function () { try { ctl.abort(); } catch (e) { } }, 120000) : 0;
  try {
    const res = await fetch(mirror.prefix + asset.url, {
      cache: 'no-store',
      credentials: 'omit',
      signal: ctl ? ctl.signal : undefined
    });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const total = Number(res.headers.get('content-length')) || Number(asset.size) || 0;
    if (!res.body) {
      const buf = await res.arrayBuffer();
      onProgress({ phase: 'verify', received: buf.byteLength, total: total || buf.byteLength, percent: 100 });
      return { buffer: buf, bytes: buf.byteLength };
    }
    const reader = res.body.getReader();
    const chunks = [];
    let received = 0;
    let last = 0;
    while (true) {
      const step = await reader.read();
      if (step.done) break;
      if (!step.value || !step.value.length) continue;
      chunks.push(step.value);
      received += step.value.length;
      const now = Date.now();
      if (now - last > 90) {
        last = now;
        onProgress({
          phase: 'download',
          received: received,
          total: total,
          percent: total ? Math.min(99, Math.round(received / total * 100)) : null
        });
      }
    }
    const out = new Uint8Array(received);
    let offset = 0;
    for (let i = 0; i < chunks.length; i++) {
      out.set(chunks[i], offset);
      offset += chunks[i].length;
    }
    onProgress({ phase: 'verify', received: received, total: total || received, percent: 100 });
    return { buffer: out.buffer, bytes: received };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function sha256Hex(buffer) {
  const hash = await crypto.subtle.digest('SHA-256', buffer);
  const bytes = new Uint8Array(hash);
  let out = '';
  for (let i = 0; i < bytes.length; i++) out += bytes[i].toString(16).padStart(2, '0');
  return out;
}

function bufferToBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + step));
  }
  return btoa(binary);
}

async function downloadUpdatePackage() {
  const rel = await fetchLatestVersion();
  if (!rel) return { ok: false, error: '网络不通，拿不到 Release 信息' };
  const asset = rel.asset;
  if (!asset || !asset.url) return { ok: false, error: '这个 Release 没有扩展 ZIP，去 Release 页手动下载' };
  const expected = String(asset.digest || '').replace(/^sha256:/i, '').toLowerCase();
  if (!/^[a-f0-9]{64}$/.test(expected)) {
    return { ok: false, error: 'Release 没有提供 SHA-256 摘要，无法校验，去 Release 页手动下载' };
  }

  emitUpdateProgress({ phase: 'probe', message: '正在测试下载线路…' });
  const probes = await Promise.all(UPDATE_MIRRORS.map(function (m) {
    return probeUpdateMirror(m, asset, 4200);
  }));
  const good = probes.filter(function (p) { return p.ok; }).sort(function (a, b) { return a.ms - b.ms; });
  emitUpdateProgress({
    phase: 'probed',
    channels: probes.map(function (p) {
      return { name: p.mirror.name, ok: p.ok, ms: p.ms };
    }),
    message: good.length ? ('最快线路：' + good[0].mirror.name + '（' + good[0].ms + ' ms，共测 ' + UPDATE_MIRRORS.length + ' 条）') : '线路都没探通'
  });
  if (!good.length) {
    return { ok: false, error: '所有下载线路都探不通；可以稍后重试，或去 Release 页手动下载' };
  }

  const failed = [];
  for (let i = 0; i < good.length; i++) {
    const mirror = good[i].mirror;
    emitUpdateProgress({ phase: 'channel', channel: mirror.name, message: '正在从 ' + mirror.name + ' 下载…' });
    try {
      const got = await downloadUpdateFromMirror(mirror, asset, function (p) {
        emitUpdateProgress(Object.assign({ channel: mirror.name }, p));
      });
      const actual = await sha256Hex(got.buffer);
      if (actual !== expected) {
        throw new Error('SHA-256 不匹配');
      }
      return {
        ok: true,
        version: rel.version,
        filename: 'pickcat-notify-V' + rel.version + '.zip',
        channel: mirror.name,
        bytes: got.bytes,
        digest: 'sha256:' + actual,
        base64: bufferToBase64(got.buffer)
      };
    } catch (e) {
      failed.push(mirror.name + '：' + String((e && e.message) || e));
      emitUpdateProgress({ phase: 'fallback', channel: mirror.name, message: mirror.name + ' 失败，换下一条线路…' });
    }
  }
  return { ok: false, error: '下载没有完成：' + failed.join('；') };
}

async function openExtensionsPage() {
  const edge = /Edg\//i.test(navigator.userAgent || '');
  const url = edge ? 'edge://extensions/' : 'chrome://extensions/';
  try {
    await chrome.tabs.create({ url: url, active: true });
    return { ok: true, url: url };
  } catch (e) {
    return { ok: false, error: '浏览器不允许直接打开扩展页，请手动打开 ' + url };
  }
}

/* ---------- 自动更新 ----------
   1. 默认关闭，用户在设置页打开才联网查，绝不静默替人更新；
   2. 只认本仓库正式 Release 的资产，校验值用 Release 里的 digest；
   3. 覆盖安装交给设置页：用户选一次扩展文件夹（File System Access 授权）后，
      扩展自己把 zip 解开写进去，装完自动重载。不落 .cmd、不建计划任务、不装额外程序。 */
const AUTO_KEY = 'notifyAutoUpdate';
const AUTO_CHECK_ALARM = 'pickcat-auto-check';
const AUTO_CHECK_MIN = 6 * 60;   // 6 小时，30 分钟太吵
const AUTO_FIRST_DELAY = 5;
const AUTO_RETRY_AFTER = 12 * 3600e3;
const AUTO_ASSET_PREFIX = 'https://github.com/' + REPO + '/releases/download/';

const AUTO_DEFAULTS = {
  enabled: false,          // 必须默认 false
  latest: '',              // 上次查到的新版本号
  assetUrl: '',            // 新版本 zip 地址（只在白名单里）
  digest: '',              // GitHub 给的 sha256
  lastCheck: 0,
  lastError: '',
  installedFrom: ''
};

let autoRunning = null;

async function autoState() {
  const got = await chrome.storage.local.get(AUTO_KEY);
  return Object.assign({}, AUTO_DEFAULTS, got[AUTO_KEY] || {});
}

async function setAutoState(patch) {
  const cur = await autoState();
  const next = Object.assign({}, cur, patch || {});
  const p = {};
  p[AUTO_KEY] = next;
  await chrome.storage.local.set(p);
  return next;
}

/* 只查版本，返回可供设置页直接下载的资产信息 */
async function doAutoCheck(manual) {
  const st = await autoState();
  if (!st.enabled && !manual) return { ok: false, skipped: 'disabled' };
  let latest = null;
  try {
    latest = await fetchLatestVersion();
  } catch (e) {
    const next = await setAutoState({ lastCheck: Date.now(), lastError: String((e && e.message) || e) });
    return { ok: false, error: next.lastError, state: next };
  }
  const current = chrome.runtime.getManifest().version;
  if (!latest || !latest.version || verCmp(latest.version, current) <= 0) {
    const next = await setAutoState({ lastCheck: Date.now(), lastError: '', latest: '', assetUrl: '', digest: '' });
    return { ok: true, hasUpdate: false, current: current, state: next };
  }
  const asset = latest.asset || null;
  const url = asset && asset.url ? String(asset.url) : '';
  if (url.indexOf(AUTO_ASSET_PREFIX) !== 0) {
    const next = await setAutoState({ lastCheck: Date.now(), lastError: 'asset_blocked', latest: '', assetUrl: '', digest: '' });
    return { ok: true, hasUpdate: false, current: current, blocked: true, state: next };
  }
  const digest = String(asset.digest || '').replace(/^sha256:/i, '').toLowerCase();
  const next = await setAutoState({ lastCheck: Date.now(), lastError: '', latest: latest.version, assetUrl: url, digest: digest });
  return { ok: true, hasUpdate: true, current: current, latest: latest.version, assetUrl: url, digest: digest, state: next };
}

function autoCheck(manual) {
  if (autoRunning) return autoRunning;
  autoRunning = doAutoCheck(manual)
    .catch(function (e) { return { ok: false, error: String((e && e.message) || e) }; })
    .finally(function () { autoRunning = null; });
  return autoRunning;
}

async function applyAutoSchedule() {
  const st = await autoState();
  try {
    await chrome.alarms.clear(AUTO_CHECK_ALARM);
    if (!st.enabled) return;
    chrome.alarms.create(AUTO_CHECK_ALARM, { periodInMinutes: AUTO_CHECK_MIN, delayInMinutes: AUTO_FIRST_DELAY });
  } catch (e) { }
}

/* ---------- 通知记账 ---------- */

async function noteState() {
  const got = await chrome.storage.local.get(NOTE_STATE_KEY);
  const s = got[NOTE_STATE_KEY] || {};
  return {
    seeded: !!s.seeded,
    seen: Array.isArray(s.seen) ? s.seen.slice() : [],
    pending: (s.pending && typeof s.pending === 'object') ? s.pending : {}
  };
}

async function saveNoteState(s) {
  const patch = {};
  patch[NOTE_STATE_KEY] = s;
  await chrome.storage.local.set(patch);
}

/* 记账时重新读一遍最新状态：showItemNote / showSummary / 追更可能刚把 pending 写进去，
   不能拿检查开始时的旧对象整块回写，否则点通知的直达链接会被抹掉 */
async function commitSeen(items, skipIds) {
  const latest = await noteState();
  const skip = {};
  (Array.isArray(skipIds) ? skipIds : []).forEach(function (id) { if (id) skip[String(id)] = 1; });
  const keep = (Array.isArray(items) ? items : []).filter(function (it) {
    return !(it && it.id && skip[String(it.id)]);
  });
  latest.seen = mergeSeen(latest.seen, keep);
  latest.seeded = true;
  await saveNoteState(prunePending(latest));
  return latest;
}

/* pending 只留最近 60 条，避免越攒越多 */
function prunePending(s) {
  const p = s.pending || {};
  const keys = Object.keys(p);
  if (keys.length <= PENDING_LIMIT) return s;
  keys.sort(function (a, b) { return (p[b].at || 0) - (p[a].at || 0); });
  const keep = keys.slice(0, PENDING_LIMIT);
  const next = {};
  keep.forEach(function (k) { next[k] = p[k]; });
  s.pending = next;
  return s;
}

/* 本轮真正该弹的：未读、类型开着、以前没见过。首轮（seeded=false）一条都不弹 */
function freshItems(items, seen, seeded) {
  if (!Array.isArray(items)) return [];
  const seenArr = Array.isArray(seen) ? seen : [];
  return items.filter(function (it) {
    if (!it || typeof it !== 'object' || !it.id) return false;
    if (it.readAt !== null && typeof it.readAt !== 'undefined') return false;
    if (!seeded) return false;
    return seenArr.indexOf(it.id) < 0;
  });
}

/* 把本轮见到的 id 并进 seen，去重并裁到 300 条 */
function mergeSeen(seen, items) {
  const out = Array.isArray(seen) ? seen.slice() : [];
  if (Array.isArray(items)) {
    items.forEach(function (it) {
      if (it && it.id && out.indexOf(it.id) < 0) out.push(it.id);
    });
  }
  if (out.length > SEEN_LIMIT) out.splice(0, out.length - SEEN_LIMIT);
  return out;
}


/* ---------- 闹钟 ---------- */

async function ensureAlarm() {
  const c = await cfg();
  await chrome.alarms.clear('pickcat-tick');
  await chrome.alarms.clear('pickcat-follow');
  /* 联盟注册表每天刷新一次，跟消息开关无关 */
  try {
    await chrome.alarms.create('pickcat-union', { periodInMinutes: 1440, delayInMinutes: 5 });
  } catch (e) { /* 建不起来就算了 */ }
  if (!c.enabled) return;
  /* 追更单独一条闹钟：10 分钟一次，跟消息检查的快慢分开，
     免得为了追更把消息接口拉得太频 */
  if (Array.isArray(c.followTopics) && c.followTopics.length) {
    try {
      await chrome.alarms.create('pickcat-follow', { periodInMinutes: 10, delayInMinutes: 2 });
    } catch (e) { /* 建不起来就算了，下一轮再试 */ }
  }
  const m = clampMin(c.intervalMin);
  try {
    await chrome.alarms.create('pickcat-tick', {
      periodInMinutes: m,
      delayInMinutes: m
    });
  } catch (e) {
    /* 老浏览器不认 30 秒，退回 1 分钟 */
    await chrome.alarms.create('pickcat-tick', { periodInMinutes: 1, delayInMinutes: 1 });
  }
}

async function alarmInfo() {
  const a = await chrome.alarms.get('pickcat-tick');
  if (!a) return null;
  const c = await cfg();
  return { when: a.scheduledTime, period: a.periodInMinutes, want: clampMin(c.intervalMin) };
}

/* 30 秒这种比 1 分钟还快的间隔，alarms 在老浏览器会被压成 1 分钟，
   所以再挂一条 setTimeout 链；浏览器把 service worker 挂起时靠 alarms 兜着 */
let ticker = null;

async function startTicker() {
  if (ticker) {
    clearTimeout(ticker);
    ticker = null;
  }
  const c = await cfg();
  if (!c.enabled) return;
  const ms = clampMin(c.intervalMin) * 60000;
  if (ms >= 60000) return;
  ticker = setTimeout(async function () {
    try { await poll(); } catch (e) { /* 忽略 */ }
    startTicker();
  }, ms);
}

/* ---------- 读未读数 ---------- */

async function directFetch(url) {
  const res = await fetchTimeout(url, {
    credentials: 'include',
    headers: { accept: 'application/json' },
    cache: 'no-store'
  }, 12000);
  if (!res.ok) return { ok: false, status: res.status };
  let json = null;
  try { json = await readBodyTimeout(res.json(), 8000); } catch (e) { return { ok: false, status: res.status, bad: true }; }
  return { ok: true, data: json };
}

function describeError(status, fallback) {
  if (status === 401 || status === 403) return '未登录（先在浏览器里登录 Pickcat）';
  if (status === 429) return '请求太频繁，被站点限流了';
  if (status === 0) return '网络不通';
  return fallback || '读取失败';
}

/* 找「已经开着」的 Pickcat 页面。你自己开着的页面优先用，绝不新建；
   旧版留下的后台兜底标签不算，读之前先把它排除掉 */
async function findOpenPickcatTab() {
  const stored = await chrome.storage.local.get(['helperTabId']);
  const helperTabId = stored.helperTabId != null ? stored.helperTabId : null;
  const tabs = await chrome.tabs.query({ url: BASE + '/*' });
  const live = tabs.filter(function (t) {
    return t.id != null && !t.incognito && t.id !== helperTabId;
  });
  if (!live.length) return null;
  return live[0].id;
}

/* 关掉旧版可能留下的后台页（窗口 + 标签），清掉记录；找不到也不报错。
   现在读取不再建后台页，这里只在升级/启动时做一次清理 */
async function closeHelper() {
  const got = await chrome.storage.local.get(['helperWindowId', 'helperTabId']);
  if (got.helperWindowId != null) {
    try {
      /* 只关「整个窗口都是 Pickcat」的 popup，别误关用户后来改成别的网页的窗口 */
      const win = await chrome.windows.get(got.helperWindowId, { populate: true });
      const tabs = (win && win.tabs) || [];
      const onlyPickcat = tabs.length > 0 && tabs.every(function (t) {
        return String(t.url || '').indexOf(BASE) === 0;
      });
      if (win && win.type === 'popup' && onlyPickcat) {
        await chrome.windows.remove(got.helperWindowId);
      }
    } catch (e) { /* 已关闭 */ }
  }
  if (got.helperTabId != null) {
    try {
      const tab = await chrome.tabs.get(got.helperTabId);
      if (tab && String(tab.url || '').indexOf(BASE) === 0) await chrome.tabs.remove(got.helperTabId);
    } catch (e) { /* 已关闭 */ }
  }
  await chrome.storage.local.set({ helperWindowId: null, helperTabId: null });
}

function messageTimeout(promise, ms) {
  return Promise.race([
    Promise.resolve(promise).catch(function () { return null; }),
    sleep(ms).then(function () { return null; })
  ]);
}

async function sendToTab(tabId, msg) {
  if (tabId == null) return null;
  for (let i = 0; i < 5; i++) {
    /* 站点接口偶尔会卡住，内容脚本不回话时不能让整个 poll 永远挂在 true；
       每次最多等 1.2 秒，五次都不回就当这个页面没响应。 */
    const resp = await messageTimeout(chrome.tabs.sendMessage(tabId, msg), 1200);
    if (resp) return resp;
    await sleep(200);
  }
  return null;
}

async function readFromTab(tabId, via) {
  const resp = await sendToTab(tabId, { type: 'PC_READ_UNREAD' });
  if (!resp) throw new Error('这个页面没响应（可能还没加载完）');
  if (!resp.ok) throw new Error(describeError(resp.status, resp.error));
  return { count: Number(resp.count) || 0, items: resp.items || [], via: via };
}

async function readDirect() {
  const d = await directFetch(API_SUMMARY).catch(function () {
    return { ok: false, status: 0 };
  });
  if (!d.ok) throw new Error(describeError(d.status));
  const list = await directFetch(API_LIST).catch(function () { return { ok: false }; });
  const items = (list.ok && list.data && (list.data.items || (list.data.data && list.data.data.items))) || [];
  return { count: Number(d.data && d.data.unreadCount) || 0, items: items, via: 'direct' };
}

/* 读取顺序：
   智能 = 已开着的 Pickcat 页面 → 直连（什么都不开）→ 还不行就报错
   自定义 = 按你勾选的顺序依次试，两项都勾就等于智能
   只读已开页面 = 只读你自己开的那个页面，一个都不新建
   只直连 = 一个页面都不开，不碰后台窗口 */
function modeChain(c) {
  const m = cleanReadMode(c);
  return m.chain;
}

async function readUnread() {
  const c = await cfg();
  const chain = modeChain(c);
  let lastErr = null;

  for (let i = 0; i < chain.length; i++) {
    const step = chain[i];
    if (step === 'page') {
      const tabId = await findOpenPickcatTab();
      if (tabId == null) {
        lastErr = new Error('没开 Pickcat 页面（这个方式只读你已经打开的页面）');
        continue;
      }
      try {
        return await readFromTab(tabId, 'page');
      } catch (e) {
        lastErr = e;
        continue;
      }
    }
    if (step === 'direct') {
      try {
        return await readDirect();
      } catch (e) {
        lastErr = e;
        continue;
      }
    }
  }

  throw lastErr || new Error('读取失败');
}

/* ---------- 通知 ---------- */

/* 五类提醒开关，和站点自己的分类一一对应。
   关注单列一档：以前 USER_FOLLOWED 混在 system 里，想关掉管理/申诉通知就会把新粉丝一起关掉 */
const TYPE_CATEGORY = {
  mention: ['USER_MENTIONED', 'WORK_COMMENT_MENTIONED'],
  reply: ['REPLY_CREATED', 'WORK_COMMENT_CREATED', 'WORK_COMMENT_REPLY_CREATED'],
  like: ['POST_LIKED', 'WORK_LIKED', 'WORK_COMMENT_LIKED'],
  follow: ['USER_FOLLOWED'],
  system: ['MANAGEMENT_ACTION', 'TOPIC_EVENT', 'LEVEL_CERTIFICATION', 'TAKEDOWN_APPEAL_DECIDED', 'QUESTION_DUPLICATE_REQUEST_DECIDED']
};

function categoryOf(type) {
  for (const key in TYPE_CATEGORY) {
    if (TYPE_CATEGORY[key].indexOf(type) >= 0) return key;
  }
  return 'system';
}

/* 只留下用户开着的那几类；全关了就等于不弹 */
function filterByTypes(items, types) {
  const on = Object.assign({ mention: true, reply: true, like: true, follow: true, system: true }, types || {});
  if (!Array.isArray(items)) return [];
  return items.filter(function (it) {
    if (!it || typeof it !== 'object') return false;
    return on[categoryOf(it.type)] !== false;
  });
}

/* 关键词命中判定：拿已经整理好的字段比，避免重复 normalize */
function keywordHit(one, keywords) {
  if (!one || !keywords || !keywords.length) return false;
  const hay = ((one.topicTitle || '') + ' ' + (one.excerpt || '') + ' ' + (one.actor || '')).toLowerCase();
  for (let i = 0; i < keywords.length; i++) {
    const kw = String(keywords[i] || '').trim().toLowerCase();
    if (kw && hay.indexOf(kw) >= 0) return true;
  }
  return false;
}

/* 关注关键词：标题、摘要、作者名任意一处命中就算命中。
   命中后无视上面的类型开关——这是「我就是要盯着这条/这个人」的例外通道 */
function matchKeywords(raw, keywords) {
  if (!keywords || !keywords.length) return false;
  return keywordHit(normalizeItem(raw), keywords);
}

const TYPE_ACTION = {
  USER_MENTIONED: '在帖子里 @了你',
  WORK_COMMENT_MENTIONED: '在作品评论里 @了你',
  REPLY_CREATED: '回复了你的帖子',
  WORK_COMMENT_CREATED: '评论了你的作品',
  WORK_COMMENT_REPLY_CREATED: '回复了你在作品下的评论',
  POST_LIKED: '赞了你的帖子',
  WORK_LIKED: '赞了你的作品',
  WORK_COMMENT_LIKED: '赞了你的评论',
  USER_FOLLOWED: '关注了你',
  TOPIC_EVENT: '你关注的帖子有新动态',
  MANAGEMENT_ACTION: '给你发了管理通知',
  LEVEL_CERTIFICATION: '等级认证出结果了',
  TAKEDOWN_APPEAL_DECIDED: '下架申诉有结果了',
  QUESTION_DUPLICATE_REQUEST_DECIDED: '题目重复提交有结果了'
};

function firstOf(obj, keys) {
  if (!obj) return '';
  for (let i = 0; i < keys.length; i++) {
    const v = obj[keys[i]];
    if (v != null && v !== '') return v;
  }
  return '';
}

function flat(text, max) {
  return String(text == null ? '' : text).replace(/\s+/g, ' ').trim().slice(0, max || 60);
}

/* 头像地址：站点给的是相对路径（/api/v1/avatars/...），这里拼成完整地址；
   兼容头像字段直接是字符串，或嵌套成 { url } 对象这两种形态 */
function resolveAvatar(raw) {
  if (!raw) return '';
  if (typeof raw === 'object') {
    raw = raw.url || raw.src || raw.path || raw.link || '';
  }
  const s = String(raw == null ? '' : raw).trim();
  if (!s) return '';
  if (/^https?:\/\//i.test(s)) return s;
  if (s.indexOf('//') === 0) return 'https:' + s;
  if (s.charAt(0) === '/') return BASE + s;
  return BASE + '/' + s;
}

/* 时间：站点给的是 ISO 字符串（2026-11-14T06:29:24.132Z），转成时间戳 */
function parseTs(v) {
  if (!v) return 0;
  if (typeof v === 'number') return v;
  const n = Date.parse(String(v));
  return isNaN(n) ? 0 : n;
}

/* 头像响应头带 cross-origin-resource-policy: same-origin，扩展弹窗（chrome-extension:// 源）
   直接 <img> 会被浏览器拦掉。这里由后台凭跨源权限把头像抓成 data URL 再给弹窗，
   data URL 同源加载不受 CORP 限制。内存缓存避免重复抓取。 */
const avatarCache = {};
/* 通知序号：只用来给「还有 N 条」这类汇总通知拼一个不重复的 id；
   单条通知直接用消息自己的 id，见 NOTE_PREFIX */
let noteSeq = 0;

function readBlobAsDataUrl(blob) {
  return new Promise(function (resolve) {
    try {
      const fr = new FileReader();
      fr.onload = function () { resolve(fr.result || ''); };
      fr.onerror = function () { resolve(''); };
      fr.readAsDataURL(blob);
    } catch (e) { resolve(''); }
  });
}

async function avatarDataUrl(url) {
  if (!url || !/^https?:\/\//i.test(url)) return '';
  if (avatarCache[url]) return avatarCache[url];
  try {
    const res = await fetchTimeout(url, { credentials: 'include', cache: 'force-cache' }, 8000);
    if (!res.ok) return '';
    const blob = await readBodyTimeout(res.blob(), 8000);
    const data = await readBlobAsDataUrl(blob);
    if (data) avatarCache[url] = data;
    return data;
  } catch (e) {
    return '';
  }
}

/* 把站点返回的一条通知，整理成「谁 + 干了什么 + 涉及什么内容」 */
function normalizeItem(it) {
  if (!it || typeof it !== 'object') return null;
  const d = it.details || {};
  const actorObj = d.actor || d.user || d.from || d.sender || {};
  const actor = firstOf(actorObj, ['username', 'nickname', 'displayName', 'name']);

  let avatarRaw = actorObj.avatar;
  if (!avatarRaw) avatarRaw = firstOf(actorObj, ['avatarUrl', 'avatar_url', 'avatarPath', 'src']);
  const avatar = resolveAvatar(avatarRaw);

  const topicObj = d.topic || {};
  const postObj = d.post || {};
  const commentObj = d.comment || {};
  /* 作品类通知（被赞、被评论、作品评论被赞/被回复）带的是 work 对象，
     帖子和评论区这两种走 topic/post，字段互不相同，这里各取各的。
     管理通知这类是站点先归一化成 details.target 里的扁平字段（workId / topicId / postNumber），
     所以两条路都要认 */
  const workObj = d.work || {};
  const tgt = d.target || {};

  let excerpt = firstOf(d, ['excerpt', 'content', 'title', 'text', 'body']);
  if (!excerpt && commentObj) excerpt = firstOf(commentObj, ['excerpt', 'content', 'body']);
  if (!excerpt && topicObj) excerpt = firstOf(topicObj, ['title', 'excerpt', 'content']);
  if (!excerpt && postObj) excerpt = firstOf(postObj, ['title', 'excerpt', 'content']);
  if (!excerpt && workObj) excerpt = firstOf(workObj, ['workName', 'title', 'excerpt', 'name']);

  const topicTitle = flat(firstOf(topicObj, ['title']) || firstOf(workObj, ['workName', 'title', 'name']), 60);
  /* 帖子楼层是 post.postNumber，作品评论楼层是 comment.commentNumber，两者互斥 */
  const floor = Number(postObj.postNumber) || Number(commentObj.commentNumber) || Number(tgt.postNumber) || 0;
  const postId = postObj.id || tgt.postId || '';
  const topicId = topicObj.id || tgt.topicId || '';
  const workId = workObj.id || tgt.workId || firstOf(d, ['workId']) || '';
  const actorId = actorObj.id || '';
  /* 关注类没有作品/帖子目标，站点也不给，只有对方账号 id——这一类直接开对方主页 */
  const profileId = it.type === 'USER_FOLLOWED' ? actorId : '';

  const action = TYPE_ACTION[it.type] || '有新消息';
  const category = categoryOf(it.type);
  const isRead = !(it.readAt === null || typeof it.readAt === 'undefined');
  const ts = parseTs(firstOf(it, ['createdAt', 'created_at', 'time']));

  return {
    type: it.type || '',
    category: category,
    actor: flat(actor, 24),
    actorId: actorId,
    avatar: avatar,
    action: action,
    excerpt: flat(excerpt, 60),
    topicTitle: topicTitle,
    floor: floor,
    postId: postId,
    topicId: topicId,
    workId: workId,
    profileId: profileId,
    read: isRead,
    ts: ts
  };
}

function arrangeItems(items) {
  if (!Array.isArray(items)) return [];
  const list = items.map(normalizeItem).filter(Boolean);
  const unread = list.filter(function (i) { return !i.read; });
  const read = list.filter(function (i) { return i.read; });
  unread.sort(function (a, b) { return b.ts - a.ts; });
  read.sort(function (a, b) { return b.ts - a.ts; });
  return unread.concat(read);
}

function topicLine(i) {
  let s = '';
  if (i.topicTitle) s = '《' + i.topicTitle + '》';
  else if (i.excerpt) s = i.excerpt;
  if (i.floor) s += ' · 第 ' + i.floor + ' 楼';
  return s;
}

/* 点开后直达对应内容：站点自己的通知链接就是这两种拼法（前端 buildNotificationLink 同样逻辑）——
   作品通知走 /works/<作品 id>，带评论楼号时加 #post-<评论楼号>；
   帖子通知走 /forum/post/<主题 id>，带楼号时加 #post-<楼号>。
   页面加载后会自己滚动定位到那一楼，实测有效；评论 id 的 UUID 形式站点不识别，不要用它 */
function linkFor(i) {
  const work = (i && i.workId) || '';
  const topic = (i && i.topicId) || '';
  const who = (i && i.profileId) || '';
  const floor = Number(i && i.floor) || 0;
  if (work) return BASE + '/works/' + work + (floor > 0 ? '#post-' + floor : '');
  if (topic) return BASE + '/forum/post/' + topic + (floor > 0 ? '#post-' + floor : '');
  /* 关注类只有人，没有内容可落，开对方主页 */
  if (who) return BASE + '/profile/' + who;
  return BASE + '/notifications';
}

/* 弹窗里显示的最近动态，条数跟随「通知里最多列几条」设置（1～5）
   已经点开看过的消息不再回来：用一条稳定 key 记住，下轮检查时直接滤掉 */
function itemKey(i) {
  return [i.category || '', i.actor || '', i.ts || '', i.postId || i.topicId || i.workId || '', i.floor || ''].join('|');
}

function recentFor(items, max, readSeen, keywords) {
  const n = Math.max(1, Math.min(5, Number(max) || 3));
  const skip = Array.isArray(readSeen) ? readSeen : [];
  return arrangeItems(items).filter(function (i) {
    return skip.indexOf(itemKey(i)) === -1;
  }).slice(0, n).map(function (i) {
    return {
      actor: i.actor,
      actorId: i.actorId,
      avatar: i.avatar,
      action: i.action,
      category: i.category,
      excerpt: i.excerpt,
      topicTitle: i.topicTitle,
      floor: i.floor,
      ts: i.ts,
      postId: i.postId,
      topicId: i.topicId,
      workId: i.workId,
      profileId: i.profileId,
      /* 弹窗里给命中关键词的那几条单独标一下，不然用户不知道它为什么没被类型开关拦掉 */
      watch: keywordHit(i, keywords)
    };
  });
}

const DND_ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];

function dndToMin(s) {
  const p = String(s || '').split(':');
  const h = Number(p[0]);
  const m = Number(p[1]);
  if (!isFinite(h) || !isFinite(m) || h < 0 || h > 23 || m < 0 || m > 59) return null;
  return h * 60 + m;
}

/* 把配置里的多段整理成可判定的区间；旧版单段配置在这里被迁移成「每天一段」 */
function dndSegmentsOf(c) {
  const out = [];
  const list = Array.isArray(c && c.dndSegments) ? c.dndSegments : null;
  if (list) {
    list.forEach(function (seg) {
      if (!seg || seg.on === false) return;
      const a = dndToMin(seg.start);
      const b = dndToMin(seg.end);
      if (a == null || b == null) return;
      let days = Array.isArray(seg.days) ? seg.days.filter(function (d) { return d >= 0 && d <= 6; }) : [];
      if (!days.length) days = DND_ALL_DAYS.slice();
      out.push({ a: a, b: b, days: days });
    });
    return out;
  }
  const a = dndToMin(c.dndStart);
  const b = dndToMin(c.dndEnd);
  if (a != null && b != null) out.push({ a: a, b: b, days: DND_ALL_DAYS.slice() });
  return out;
}

/* 免打扰区段内，只有这些类型还能弹；空数组表示一条都不放 */
function dndAllows(raw, types) {
  if (!Array.isArray(types) || !types.length) return false;
  const flags = { mention: false, reply: false, like: false, follow: false, system: false };
  types.forEach(function (t) {
    if (t in flags) flags[t] = true;
  });
  return filterByTypes([raw], flags).length > 0;
}

/* 跨午夜的段按「开始那天」算：22:30 → 07:00 记在周一，周二 01:00 仍算周一那段的尾巴 */
function inDnd(c) {
  if (!c || !c.dndEnabled) return false;
  const segs = dndSegmentsOf(c);
  if (!segs.length) return false;
  const now = new Date();
  const cur = now.getHours() * 60 + now.getMinutes();
  const today = now.getDay();
  const yest = (today + 6) % 7;
  return segs.some(function (s) {
    if (s.a === s.b) return s.days.indexOf(today) >= 0;              /* 起止相同 = 全天 */
    if (s.a < s.b) return s.days.indexOf(today) >= 0 && cur >= s.a && cur < s.b;
    if (cur >= s.a) return s.days.indexOf(today) >= 0;               /* 今天这段刚开始 */
    if (cur < s.b) return s.days.indexOf(yest) >= 0;                 /* 昨天那段的尾巴 */
    return false;
  });
}

/* 通知数量封顶：老浏览器里通知堆多了也占资源，只留最近 5 条。
   Chrome 的 getAll() 返回顺序没有保证，不能拿它的 key 顺序当新旧顺序；
   自己记一条创建顺序，超了先清最早的那条。 */
const NOTE_ORDER_KEY = 'notifyOrder';

async function rememberNote(id) {
  if (!id) return;
  try {
    const got = await chrome.storage.local.get(NOTE_ORDER_KEY);
    let order = Array.isArray(got[NOTE_ORDER_KEY]) ? got[NOTE_ORDER_KEY] : [];
    order = order.filter(function (x) { return x !== id; });
    order.push(id);
    if (order.length > 20) order = order.slice(-20);
    await chrome.storage.local.set({ [NOTE_ORDER_KEY]: order });
  } catch (e) { /* 记录失败不影响通知 */ }
}

async function capNotifications() {
  try {
    const all = await chrome.notifications.getAll();
    let ids = Object.keys(all || {}).filter(function (id) { return id.indexOf('pickcat-') === 0; });
    const got = await chrome.storage.local.get(NOTE_ORDER_KEY);
    let order = Array.isArray(got[NOTE_ORDER_KEY]) ? got[NOTE_ORDER_KEY] : [];
    order = order.filter(function (id) { return ids.indexOf(id) >= 0; });
    while (ids.length > 5) {
      const old = order.find(function (id) { return ids.indexOf(id) >= 0; }) || ids[0];
      try { await chrome.notifications.clear(old); } catch (e) { /* 忽略 */ }
      ids = ids.filter(function (id) { return id !== old; });
      order = order.filter(function (id) { return id !== old; });
    }
    await chrome.storage.local.set({ [NOTE_ORDER_KEY]: order });
  } catch (e) { /* 不支持 getAll 时忽略 */ }
}

/* ---------- 推送到手机 ----------
   不搭服务，只往你自己填的那个地址发一下。三种常见服务各按自家格式发：
   ntfy（POST + Title/Click 头）、Bark（路径里带标题正文）、Server酱（query 里带），
   其它地址按最通用的 title/text/url 三个 query 发。发失败只记一笔，不影响弹通知。 */
async function pushOut(c, title, message, link) {
  if (!c || !c.pushOn) return { ok: false, error: 'off' };
  const raw = String(c.pushUrl || '').trim();
  if (!/^https?:\/\//i.test(raw)) return { ok: false, error: 'no-url' };
  let u;
  try { u = new URL(raw); } catch (e) { return { ok: false, error: 'bad-url' }; }
  try {
    let res;
    const host = u.hostname.toLowerCase();
    if (host.indexOf('ntfy') >= 0) {
      /* ntfy 的旧写法把标题塞进 HTTP 头，标题一带中文就报「String contains non
         ISO-8859-1 code point」——通知标题几乎全是中文，等于一条都发不出去。
         改用官方的 JSON 发布：POST 到站点根，topic 写在 body 里，全 UTF-8 */
      const topic = decodeURIComponent((u.pathname || '').replace(/^\/+/, '').split('/')[0] || 'pickcat');
      res = await fetchTimeout(u.origin, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ topic: topic, title: title, message: message, click: link })
      }, 10000);
    } else if (host.indexOf('day.app') >= 0) {
      const base = u.toString().replace(/\/+$/, '');
      res = await fetchTimeout(base + '/' + encodeURIComponent(title) + '/' + encodeURIComponent(message) + '?url=' + encodeURIComponent(link), {}, 10000);
    } else if (host.indexOf('ftqq') >= 0 || host.indexOf('sctapi') >= 0) {
      const base = u.toString().replace(/\/+$/, '');
      res = await fetchTimeout(base + '?title=' + encodeURIComponent(title) + '&desp=' + encodeURIComponent(message + '\n\n' + link), {}, 10000);
    } else {
      const sep = u.toString().indexOf('?') >= 0 ? '&' : '?';
      res = await fetchTimeout(u.toString() + sep + 'title=' + encodeURIComponent(title) + '&text=' + encodeURIComponent(message) + '&url=' + encodeURIComponent(link), {}, 10000);
    }
    if (res && res.ok === false) return { ok: false, error: 'HTTP ' + res.status };
    return { ok: true };
  } catch (e) {
    /* 第三方不通就算了，别把通知本身拖下水 */
    return { ok: false, error: String((e && e.message) || e) };
  }
}

/* 页面内轻提示：逐页发给已经注入 content script 的 Pickcat 标签。
   不能从后台用 chrome.runtime.sendMessage 广播——那个方向到不了内容脚本，
   真实新消息会一条提示都不出来；设置页的“试一下”一直走的是 tabs.sendMessage，
   所以测试能亮、真消息不亮。这里跟测试按钮用同一条通道。 */
async function toastOut(c, title, message, link, noteType) {
  if (!c || !c.toast) return 0;
  try {
    const tabs = await chrome.tabs.query({ url: BASE + '/*' });
    let n = 0;
    for (let i = 0; i < tabs.length; i++) {
      const tabId = tabs[i].id;
      if (tabId == null) continue;
      const r = await messageTimeout(
        chrome.tabs.sendMessage(tabId, {
          type: 'PC_TOAST', title: title, text: message, url: link, at: Date.now(),
          noteType: noteType || 'system',
          sound: !!c.toastSound, tone: c.toastTone === 'soft' ? 'soft' : 'chime'
        }).catch(function () { return null; }),
        1200
      );
      /* shown=false 表示页面开着但人没在看（旧版内容脚本不回 shown，按已显示算） */
      if (r && r.shown !== false) n++;
    }
    return n;
  } catch (e) {
    return 0;
  }
}

/* 一条新消息单独弹一条通知：谁 + 做了什么 + 哪条帖子第几楼。
   通知 id 用消息自己的 id（稳定），同一条消息不会重复弹；
   跳转链接写进 storage 的 pending，后台被回收后点击仍然能直达 */
/* 建系统通知：失败时用扩展自己的图标再试一次，别让头像地址或系统通知设置把整条提醒吞掉 */
async function createNote(id, opts) {
  try {
    await chrome.notifications.create(id, opts);
    return true;
  } catch (e) {
    try {
      await chrome.notifications.create(id, Object.assign({}, opts, {
        iconUrl: chrome.runtime.getURL(ICON_PATH)
      }));
      return true;
    } catch (e2) {
      return false;
    }
  }
}

/* ---------- 系统通知聚合 ----------
   同一个分类在窗口内的多条消息共用一个稳定通知 id，后到的直接覆盖更新，
   不再一条刷一屏。组状态单独存一个 key，避免和通知点击用的 pending 互相覆盖。
   只聚合系统通知；手机推送仍按每条实时发（第三方通道没有「更新同一条」的能力）。 */
const GROUP_KEY = 'notifyGroupsV1';
const GROUP_LABEL = { mention: '@我', reply: '回复', like: '赞', follow: '关注', system: '系统' };

async function getGroups() {
  const got = await chrome.storage.local.get(GROUP_KEY);
  const g = got[GROUP_KEY];
  return (g && typeof g === 'object') ? g : {};
}

function clipLine(s, n) {
  s = String(s || '').replace(/\s+/g, ' ').trim();
  return s.length > n ? s.slice(0, n - 1) + '…' : s;
}

/* 只计算这一条会并进哪个组、长什么样，先不写盘；通知真的建出来再 commit，
   避免创建失败却已经把计数加上，下轮重试时数字虚高 */
async function peekGroup(key, title, message, winMin) {
  const now = Date.now();
  const gs = await getGroups();
  Object.keys(gs).forEach(function (k) {
    if (!gs[k] || now - (gs[k].lastAt || 0) > winMin * 60000) delete gs[k];
  });
  const old = gs[key];
  const fresh = (!old || now - (old.lastAt || 0) > winMin * 60000);
  const g = fresh ? null : old;
  const gid = g ? g.nid : ('pickcat-grp-' + key + '-' + now);
  const count = (g ? g.count : 0) + 1;
  let gTitle = title;
  let gMessage = message;
  if (count >= 2) {
    gTitle = count + ' 条新' + (GROUP_LABEL[key] || '消息');
    const prev = g && g.items && g.items.length ? g.items[g.items.length - 1] : null;
    const lines = [];
    if (count === 2 && prev && prev.message) lines.push(clipLine(prev.message, 48));
    lines.push(clipLine(message, 48));
    if (count > 2) lines.push('等 ' + count + ' 条，点开看全部');
    gMessage = lines.join('\n');
  }
  return {
    gs: gs, key: key, gid: gid, count: count,
    firstAt: g ? g.firstAt : now,
    title: gTitle, message: gMessage,
    item: { title: clipLine(title, 60), message: clipLine(message, 60), at: now }
  };
}

async function commitGroup(agg) {
  if (!agg) return;
  const gs = agg.gs;
  const old = gs[agg.key] || { nid: agg.gid, firstAt: agg.firstAt, items: [] };
  old.nid = agg.gid;
  old.count = agg.count;
  old.lastAt = Date.now();
  old.firstAt = agg.firstAt || old.firstAt;
  old.items = (old.items || []).concat([agg.item]).slice(-3);
  gs[agg.key] = old;
  await chrome.storage.local.set({ [GROUP_KEY]: gs });
}

async function showItemNote(raw, watch) {
  const c = await cfg();
  const one = normalizeItem(raw);
  if (!one) return null;
  /* 直接拼单条文案：normalizeItem 已经把「谁 + 做了啥 + 哪条」拆好了，
     再走 noteText 会被二次 normalize 丢掉字段 */
  const head = (one.actor || '站点') + ' ' + (one.action || '有新消息');
  /* 命中关注关键词的那条在标题上打个记号，一眼就知道不是普通推送 */
  const title = watch ? '关注提醒 · ' + head : head;
  const message = one.category === 'follow'
    ? '点开看对方主页'
    : (topicLine(one) || '点开消息中心看详情');

  /* 系统通知的图标位很小，头像的留白和长宽比各不相同，放进通知栏就会有的很大、
     有的很小。统一用扩展自己的方形图标，用户一眼看到的是同一条提醒。 */
  const iconUrl = chrome.runtime.getURL(ICON_PATH);

  const nid = NOTE_PREFIX + String(raw.id || Date.now());
  const ns = await noteState();
  /* 落点按设置走：默认直达那一楼；选了消息中心就按这条消息的类型停到对应那一栏 */
  const typeTab = tabForType(one.type);
  const link = c.notifyTarget === 'center' ? centerUrl(typeTab) : linkFor(one);

  /* 同类聚合：窗口内复用同一条系统通知。手机推送和页内提示仍按单条走，
     聚合只作用于会留在通知中心的系统通知，避免第三方通道和网页细条丢消息。 */
  const winMin = Number(c.mergeWindowMin);
  const agg = (winMin > 0)
    ? await peekGroup(typeTab, title, message, winMin)
    : null;
  const useId = agg ? agg.gid : nid;
  /* 聚成多条后没法同时直达几个楼层，统一落到该分类的消息中心；单条保持原落点 */
  const destUrl = (agg && agg.count >= 2) ? centerUrl(typeTab) : link;

  ns.pending[useId] = { url: destUrl, at: Date.now() };
  await saveNoteState(prunePending(ns));

  await capNotifications();
  const ok = await createNote(useId, {
    type: 'basic',
    iconUrl: iconUrl,
    title: agg ? agg.title : title,
    message: agg ? agg.message : message,
    contextMessage: 'pickcat 通知',
    silent: !c.sound,
    priority: 2
  });
  if (!ok) {
    const latest = await noteState();
    delete latest.pending[useId];
    await saveNoteState(prunePending(latest));
    return null;
  }
  if (agg) await commitGroup(agg);
  await rememberNote(useId);
  await capNotifications();

  /* 同时推一份到手机、顺手在页面上走一条细条 */
  await pushOut(c, title, message, link);
  await toastOut(c, title, message, link, typeTab);

  return useId;
}

/* 新消息比设置里允许的条数多时，多出来的合并成一条「还有 N 条」 */
async function showSummary(rest) {
  const c = await cfg();
  await capNotifications();
  const nid = 'pickcat-sum-' + Date.now() + '-' + (++noteSeq);
  const ns = await noteState();
  ns.pending[nid] = { url: BASE + '/notifications', at: Date.now() };
  await saveNoteState(prunePending(ns));
  const ok = await createNote(nid, {
    type: 'basic',
    iconUrl: chrome.runtime.getURL(ICON_PATH),
    title: '还有 ' + rest + ' 条新消息',
    message: '前面几条已经单独提醒过，点这里看全部',
    contextMessage: 'pickcat 通知',
    silent: !c.sound,
    priority: 1
  });
  if (!ok) {
    const latest = await noteState();
    delete latest.pending[nid];
    await saveNoteState(prunePending(latest));
    return null;
  }
  await rememberNote(nid);
  await capNotifications();
  return nid;
}

const ICONS_HOT = {
  '16': 'icons/hot16.png', '24': 'icons/hot24.png', '32': 'icons/hot32.png', '48': 'icons/hot48.png',
  '64': 'icons/hot64.png', '96': 'icons/hot96.png', '128': 'icons/hot128.png',
  '192': 'icons/hot192.png', '256': 'icons/hot256.png'
};
const ICONS_ON = {
  '16': 'icons/icon16.png', '24': 'icons/icon24.png', '32': 'icons/icon32.png', '48': 'icons/icon48.png',
  '64': 'icons/icon64.png', '96': 'icons/icon96.png', '128': 'icons/icon128.png',
  '192': 'icons/icon192.png', '256': 'icons/icon256.png'
};
const ICONS_IDLE = {
  '16': 'icons/idle16.png', '24': 'icons/idle24.png', '32': 'icons/idle32.png', '48': 'icons/idle48.png',
  '64': 'icons/idle64.png', '96': 'icons/idle96.png', '128': 'icons/idle128.png',
  '192': 'icons/idle192.png', '256': 'icons/idle256.png'
};

async function updateBadge(count, c) {
  // 关掉开关就换灰 C，别让用户以为它还在跑
  if (c && c.enabled === false) {
    try {
      await chrome.action.setIcon({ path: ICONS_IDLE });
    } catch (e) { /* 图标缺失时忽略 */ }
    await chrome.action.setBadgeText({ text: '' });
    return;
  }
  const has = count > 0;
  // 未读由字形右下角那块信号块变红表示；数字角标默认关闭（会压小图标），需要时再开
  try {
    await chrome.action.setIcon({ path: has ? ICONS_HOT : ICONS_ON });
  } catch (e) { /* 图标缺失时忽略 */ }

  if (!c.badge) {
    await chrome.action.setBadgeText({ text: '' });
    return;
  }
  await chrome.action.setBadgeBackgroundColor({ color: '#FA322D' });
  await chrome.action.setBadgeText({ text: has ? (count > 99 ? '99+' : String(count)) : '' });
}

/* ---------- 追更 ----------
   手动记下的帖子，隔一会儿去看一眼有没有新楼。站点没有「订阅」接口，
   就抓帖子页，数里面 postNumber 的个数当楼层数；数字变大就提醒一次。
   抓不到、数不出来就当这一轮没变化，不打扰人。 */
async function checkFollows() {
  const c = await cfg();
  const list = Array.isArray(c.followTopics) ? c.followTopics : [];
  if (!list.length) return { n: 0 };
  const got = await chrome.storage.local.get('followState');
  const stt = (got.followState && typeof got.followState === 'object') ? got.followState : {};
  let sent = 0;
  const use = list.slice(0, 50);
  for (let i = 0; i < use.length; i++) {
    const f = use[i];
    if (!f || !f.id) continue;
    try {
      /* 楼层数直接问接口：/topics/<id> 里的 replyCount 就是「除楼主外的回复数」，
         加 1 就是总楼数。以前抓帖子页 HTML 数 "postNumber"，页面是前端渲染的，
         根本数不到，结果永远是 0，追更一次都不会响 */
      const res = await fetchTimeout(BASE + '/api/v1/topics/' + encodeURIComponent(f.id), { credentials: 'include' }, 10000);
      if (!res.ok) continue;
      const info = await readBodyTimeout(res.json(), 8000);
      const n = (Number(info && info.replyCount) || 0) + 1;
      const prev = Number(stt[f.id]) || 0;
      if (!prev || n <= prev || !c.notify) {
        stt[f.id] = n;
        continue;
      }
      /* 静音名单和免打扰同样要管追更：以前这两条路完全不看设置，
         把整段免打扰都绕过去了。这里把基线推到当前楼层，避免解禁后再补一堆旧楼。 */
      const muted = mutedBy(c, { topicId: f.id });
      const quiet = inDnd(c) && !dndAllows({ type: 'TOPIC_EVENT' }, c.dndAllowTypes);
      if (muted || quiet) {
        stt[f.id] = n;
        continue;
      }
      const title = '追更 · ' + (f.title || '你追的帖子');
      const message = '多了 ' + (n - prev) + ' 楼，点开看新回复';
      const link = BASE + '/forum/post/' + f.id;
      const nid = 'pickcat-follow-' + f.id + '-' + n;
      const ns = await noteState();
      ns.pending[nid] = { url: c.notifyTarget === 'center' ? centerUrl('system') : link, at: Date.now() };
      await saveNoteState(prunePending(ns));
      await capNotifications();
      const ok = await createNote(nid, {
        type: 'basic',
        iconUrl: chrome.runtime.getURL(ICON_PATH),
        title: title,
        message: message,
        contextMessage: 'pickcat 追更',
        silent: !c.sound,
        priority: 1
      });
      /* 系统通知没建出来就不推进基线，下一轮还会再试，不能把这波新楼吞掉 */
      if (ok) {
        stt[f.id] = n;
        await rememberNote(nid);
        await capNotifications();
      }
      await pushOut(c, title, message, link);
      await toastOut(c, title, message, link);
      sent++;
    } catch (e) { /* 单条失败跳到下一条 */ }
    if (i < use.length - 1) await sleep(100);
  }
  await chrome.storage.local.set({ followState: stt });
  return { n: sent };
}

/* ---------- 一周小结 ----------
   只读站点自己的通知列表，按 7 天窗口统计；翻页到「超出 7 天」或没有下一页就停。
   最多翻 12 页（240 条），更多也不翻了——一周的量够用，免得把人接口拖慢。 */
function itemTime(n) {
  const raw = n && (n.createdAt || n.created_at || n.occurredAt || n.at || n.timestamp ||
    (n.details && (n.details.createdAt || n.details.at)));
  const t = raw ? Date.parse(raw) : NaN;
  return isNaN(t) ? 0 : t;
}
/* 站点把用户名放在 details.actor.username；系统类通知本来就没有人，统一记成「站点」，
   不再出现「有人」这种谁也不是的说法 */
function itemActor(n) {
  const d = (n && n.details) || {};
  const a = (n && n.actor) || d.actor || {};
  const name = a.username || a.name || a.displayName || n.actorName || n.actorUsername || d.actorName || '';
  if (name) return String(name);
  return '站点';
}
async function weekFetch(days, sinceArg, untilArg) {
  const rawDays = Number(days);
  const d = isFinite(rawDays) && rawDays > 0 ? Math.min(3650, Math.max(1, Math.round(rawDays))) : 7;
  const until = Number(untilArg) > 0 ? Number(untilArg) : Date.now();
  /* 自定义时间段时前端直接给 since；没给才按档位倒推。
     一年档仍按「最近 12 个自然月」取，从当前月往前数 11 个月的第一天开始。 */
  let since = Number(sinceArg) > 0 ? Number(sinceArg) : 0;
  if (!since) {
    if (d >= 365) {
      const n = new Date(until);
      since = new Date(n.getFullYear(), n.getMonth() - 11, 1).getTime();
    } else {
      since = until - d * 24 * 3600 * 1000;
    }
  }
  if (since >= until) since = until - Math.max(1, d) * 24 * 3600 * 1000;
  /* 站点一页只回 20 条，这里自己连着要几趟，界面上不提这件事。
     页数上限给得足够宽，到顶就停，不拖接口 */
  const spanDays = Math.max(1, Math.ceil((until - since) / (24 * 3600 * 1000)));
  const cap = spanDays <= 1 ? 15 : spanDays <= 7 ? 25 : spanDays <= 14 ? 40 : spanDays <= 30 ? 60 : 100;
  const items = [];
  let cursor = '';
  let pages = 0;
  let partial = false;
  while (pages < cap) {
    pages++;
    const u = BASE + '/api/v1/notifications?limit=20' + (cursor ? '&cursor=' + encodeURIComponent(cursor) : '');
    const res = await fetchTimeout(u, { credentials: 'include', headers: { Accept: 'application/json' } }, 15000);
    if (res.status === 401) throw new Error('站点说没登录：先在浏览器里登一下 Pickcat，再点上面的「重新拉一遍」');
    if (!res.ok) throw new Error('站点接口没回数据（HTTP ' + res.status + '）');
    const data = await readBodyTimeout(res.json(), 10000);
    const list = Array.isArray(data.items) ? data.items : ((data.data && data.data.items) || []);
    let old = false;
    list.forEach(function (n) {
      const at = itemTime(n);
      if (!at) return;
      /* 自定义结束时间早于现在时，比 until 新的通知先跳过，继续往旧翻 */
      if (at > until) return;
      if (at < since) { old = true; return; }
      items.push({ at: at, type: String(n.type || ''), actor: itemActor(n) });
    });
    if (old || !list.length) break;
    const info = data.pageInfo || (data.data && data.data.pageInfo) || {};
    if (!info.hasNextPage || !info.nextCursor) break;
    cursor = info.nextCursor;
    if (pages >= cap) partial = true;
  }
  return { since: since, until: until, days: d, items: items, pages: pages, partial: partial };
}

/* ---------- 每日摘要 ----------
   到点把最近 24 小时的通知合成一条，而不是逐条刷。数据直接复用 weekFetch(1)，
   它已经按 cursor 翻页、按时间截断。当天没有消息就不发；免打扰时段内也不发。 */
const DIGEST_ALARM = 'pickcat-digest';
const DIGEST_STATE_KEY = 'digestState';

function digestDayKey(ts) {
  const d = new Date(ts);
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

async function markDigestSent(key) {
  await chrome.storage.local.set({ [DIGEST_STATE_KEY]: { lastDate: key, at: Date.now() } });
}

async function applyDigestSchedule() {
  try { await chrome.alarms.clear(DIGEST_ALARM); } catch (e) { /* 没有旧闹钟 */ }
  const c = await cfg();
  if (c.digestOn === false) return;
  const m = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(String(c.digestTime || ''));
  const hh = m ? Number(m[1]) : 20;
  const mm = m ? Number(m[2]) : 0;
  const n = new Date();
  let when = new Date(n.getFullYear(), n.getMonth(), n.getDate(), hh, mm, 0, 0).getTime();
  /* 今天这个点已经过了（或就在半分钟内），排到明天；之后每 1440 分钟一次 */
  if (when <= Date.now() + 30000) when += 24 * 3600 * 1000;
  await chrome.alarms.create(DIGEST_ALARM, { when: when, periodInMinutes: 1440 });
}

async function runDigest(manual) {
  const c = await cfg();
  const key = digestDayKey(Date.now());
  if (!manual) {
    if (c.digestOn === false) return { skipped: 'off' };
    if (inDnd(c)) return { skipped: 'dnd' };
    const ds = (await chrome.storage.local.get(DIGEST_STATE_KEY))[DIGEST_STATE_KEY] || {};
    if (ds.lastDate === key) return { skipped: 'once' };
  }

  let items = [];
  try {
    const data = await weekFetch(1);
    items = data.items || [];
  } catch (e) {
    /* 手动触发时把错误带回设置页；定时触发不标记，下个闹钟周期可再试 */
    const msg = String((e && e.message) || e);
    if (manual) return { ok: false, error: msg };
    return { ok: false, error: msg };
  }

  if (!items.length && !manual) {
    await markDigestSent(key);
    return { skipped: 'empty', total: 0 };
  }

  const cnt = { reply: 0, mention: 0, like: 0, follow: 0, system: 0 };
  const people = {};
  items.forEach(function (it) {
    if (it.type === 'USER_FOLLOWED') cnt.follow += 1;
    else {
      const t = tabForType(it.type);
      cnt[t] = (cnt[t] || 0) + 1;
    }
    const a = String(it.actor || '').trim();
    if (a && a !== '站点') people[a] = (people[a] || 0) + 1;
  });

  const parts = [];
  if (cnt.reply) parts.push('回复 ' + cnt.reply);
  if (cnt.mention) parts.push('@我 ' + cnt.mention);
  if (cnt.like) parts.push('赞 ' + cnt.like);
  if (cnt.follow) parts.push('新关注 ' + cnt.follow);
  if (cnt.system) parts.push('系统 ' + cnt.system);
  const topPeople = Object.keys(people)
    .sort(function (a, b) { return people[b] - people[a]; })
    .slice(0, 3)
    .map(function (n) { return n + ' ' + people[n]; })
    .join('、');

  const total = items.length;
  let message = total
    ? (parts.join(' · ') || ('共 ' + total + ' 条'))
    : '近 24 小时没有新通知';
  if (topPeople) message += '\n最活跃：' + topPeople;
  const title = total ? ('今日 PICKCAT 小结 · ' + total + ' 条') : '今日 PICKCAT 小结';

  const nid = 'pickcat-digest-' + key + (manual ? '-try' : '');
  const ns = await noteState();
  ns.pending[nid] = { url: BASE + '/notifications', at: Date.now() };
  await saveNoteState(prunePending(ns));
  const ok = await createNote(nid, {
    type: 'basic',
    iconUrl: chrome.runtime.getURL(ICON_PATH),
    title: title,
    message: message,
    contextMessage: 'pickcat 每日摘要',
    silent: !c.sound,
    priority: 0
  });
  if (ok) {
    await rememberNote(nid);
    await capNotifications();
  }
  /* 填了手机推送地址的，摘要也同步发一份 */
  await pushOut(c, title, message, BASE + '/notifications');
  if (!manual) await markDigestSent(key);
  return { ok: !!ok, total: total, message: message };
}

/* ---------- 主流程 ---------- */

/* 并发锁：闹钟、计时器、手动检查可能撞在一起，上一轮还没读完就跳过，避免叠加兜底页 */
let pollRunning = false;

async function poll() {
  if (pollRunning) return { skipped: true, reason: 'already running' };
  pollRunning = true;
  try {
    const c = await cfg();

    if (!c.enabled) {
      await chrome.action.setBadgeText({ text: '' });
      await chrome.action.setIcon({ path: ICONS_IDLE }).catch(function () {});
      return { skipped: true };
    }

    try {
      const res = await readUnread();
      const prev = await st();

      await saveSt({
        unread: res.count,
        lastCount: res.count,
        lastCheck: Date.now(),
        via: res.via,
        error: '',
        loggedOut: false,
        recent: recentFor(res.items, c.notifyMax, prev.readSeen, c.keywords)
      });

      await updateBadge(res.count, c);

      /* 先按 id 记账再决定弹不弹：首轮只记账（避免装完把历史未读一起弹），
         之后只弹「以前没见过 & 未读 & 类型开着」的那几条，一条新消息只弹一次 */
      const ns = await noteState();
      const kw = Array.isArray(c.keywords) ? c.keywords : [];
      /* 先按「没见过」筛，再按「类型开关，或命中了关注关键词」筛。
         关键词是例外通道：命中就不受类型开关和免打扰限制；免打扰只拦普通消息，
         不能把用户明确盯着的关键词一起吞掉。静音名单仍然优先，静音了就不弹。 */
      const allFresh = c.notify
        ? freshItems(res.items, ns.seen, ns.seeded).filter(function (raw) {
            /* 静音名单：这个作者、这条帖子/作品不再弹（未读照常算，不丢消息） */
            return !mutedBy(c, normalizeItem(raw));
          }).filter(function (raw) {
            const hit = matchKeywords(raw, kw);
            if (hit) return true;
            if (!inDnd(c)) return true;
            return dndAllows(raw, c.dndAllowTypes);
          })
        : [];
      const fresh = allFresh.filter(function (raw) {
        return matchKeywords(raw, kw) || filterByTypes([raw], c.notifyTypes).length > 0;
      });
      let noteCount = 0;

      if (fresh.length) {
        const max = Math.max(1, Math.min(5, Number(c.notifyMax) || 3));
        const shown = fresh.slice(0, max);
        const failed = [];
        for (let k = 0; k < shown.length; k++) {
          const nid = await showItemNote(shown[k], matchKeywords(shown[k], kw));
          if (nid) noteCount += 1;
          else if (shown[k] && shown[k].id) failed.push(shown[k].id);
        }
        if (fresh.length > shown.length) {
          const rest = fresh.slice(shown.length);
          const sid = await showSummary(rest.length);
          if (sid) {
            noteCount += rest.length;
          } else {
            rest.forEach(function (it) { if (it && it.id) failed.push(it.id); });
          }
        }
        /* 创建失败的条目不能记成已见，否则下一轮 freshItems 会把它们滤掉，
           这条消息就永久静音了；只把真正提醒过/本来就该忽略的记进去。 */
        await commitSeen(res.items, failed);
      } else {
        await commitSeen(res.items);
      }

      return { ok: true, count: res.count, via: res.via, notes: noteCount };
    } catch (e) {
      const msg = String((e && e.message) || e);
      await saveSt({
        lastCheck: Date.now(),
        error: msg,
        loggedOut: /未登录/.test(msg)
      });
      return { ok: false, error: msg };
    }
  } finally {
    pollRunning = false;
  }
}

/* ---------- 事件 ---------- */

chrome.alarms.onAlarm.addListener(function (alarm) {
  if (alarm.name === 'pickcat-tick') {
    poll();
    startTicker();
  }
  if (alarm.name === 'pickcat-follow') {
    checkFollows();
  }
  if (alarm.name === 'pickcat-union') {
    unionRegistry();
  }
  if (alarm.name === AUTO_CHECK_ALARM) {
    autoCheck(false);
  }
  if (alarm.name === DIGEST_ALARM) {
    runDigest(false);
  }
});

chrome.runtime.onInstalled.addListener(async function (details) {
  const got = await chrome.storage.local.get(['settings', 'welcomeShown']);
  if (!got.settings) await chrome.storage.local.set({ settings: DEFAULTS });
  else await chrome.storage.local.set({ settings: await cfg() });
  /* 旧版可能留下一个最小化后台页，升级时顺手关掉 */
  await closeHelper();
  await ensureAlarm();
  /* 联盟：首次安装生成新令牌，随后注册绑定；升级保留旧令牌并重新注册 */
  await ensureUnionToken(!!details && details.reason === 'install');
  registerPresence();
  await applyAutoSchedule();
  await applyDigestSchedule();
  poll();
  startTicker();

  /* 升级安装时弹一次「已更新」通知，同一个版本只弹一次（参考 PickScribe 的升级提示） */
  if (details && details.reason === 'update') await showUpdateNotice();

  if (!got.welcomeShown) {
    await chrome.storage.local.set({ welcomeShown: true });
    try {
      await chrome.windows.create({
        url: chrome.runtime.getURL('welcome.html'),
        type: 'popup',
        width: 760,
        height: 620,
        focused: true
      });
    } catch (e) {
      openTab(chrome.runtime.getURL('welcome.html'));
    }
    /* 不再跟着弹一条「pickcat 通知已开启」的测试通知：
       装完只看引导页，系统通知只留给真的新消息。 */
  }
});

chrome.runtime.onStartup.addListener(async function () {
  await closeHelper();
  await chrome.storage.local.set({ settings: await cfg() });
  await ensureAlarm();
  await applyAutoSchedule();
  await applyDigestSchedule();
  poll();
  startTicker();
});

chrome.notifications.onClicked.addListener(async function (id) {
  if (id === 'pickcat-welcome-once') {
    openTab(chrome.runtime.getURL('welcome.html'));
    return;
  }
  /* 升级提示：点正文直接去看更新内容 */
  if (id.indexOf('pickcat-update-') === 0) {
    openTab(releaseUrl(id.slice('pickcat-update-'.length)));
    return;
  }
  /* 单条新消息的通知 id 就是这条消息的 id，直达链接存在 storage 的 pending 里；
     多条汇总的通知回消息中心；都没记到就回消息中心 */
  const ns = await noteState();
  const hit = ns.pending && ns.pending[id];
  const url = (hit && hit.url) || BASE + '/notifications';
  if (hit) {
    delete ns.pending[id];
    await saveNoteState(ns);
  }
  /* 点开的这条就不再留痕：通知历史整块已经去掉了，站点自己那边照常记未读 */
  openTab(url);
});

/* 升级提示上的按钮：第一个去看更新内容，第二个关掉 */
chrome.notifications.onButtonClicked.addListener(async function (id, index) {
  if (id.indexOf('pickcat-update-') !== 0) return;
  const ver = id.slice('pickcat-update-'.length);
  if (index === 0) openTab(releaseUrl(ver));
  try { await chrome.notifications.clear(id); } catch (e) { /* 通知已消失 */ }
});

/* 每个版本到底改了什么：升级提示里直接列出来，不再写空话 */
const UPDATE_NOTES = {
  '2.9.3': [
  '跟进站点消息中心改版：分类移到左侧，@我 并入「回复与@」，新增独立的「关注动态」；点通知按新版分类落位',
  '帖子页分享键旁加了静音喇叭，可直接静音该作者或本帖，设置页静音名单里能看到、能取消',
  '同类通知在设定时间窗内合并成一条留在系统通知中心；页内提示条可设同屏上限，多出的折成一条',
  '页内提示音按回复、@、赞、关注、系统分成不同短音，可选清脆或柔和；桌面通知音仍由系统控制',
  '新增每日摘要：到点把最近一天的回复、@、赞和新关注合成一条，推送时间可改、可单独关闭，默认 20:00',
  '设置页从八个折叠整理成「通知与推送 / 屏蔽与追更 / 猫衣 / 数据 / 版本与关于」五组，引导页直达保持有效',
  ],
  '2.9.2': [
  '自动更新不碰脚本：设置页点「选扩展目录」授权一次，之后点「安装更新」扩展自己把包解开写进目录，校验 SHA-256 通过才写，写完自己重载',
  '不再随包附带 .cmd 和计划任务：那套会被杀毒软件当成木马直接删除，已整条去掉；扩展权限只剩闹钟、通知、本地存储',
  '设置页拆成「版本与更新」和「自动更新」两栏：前者只看当前版本和检查更新，开关、安装位置、安装更新归后者，不写解释文字',
  '猫衣皮肤回到「只换皮不改骨」：顶栏改用 sticky 保留原来的占位，首页 / 论坛 / 作品 / 个人主页的内容位置和原站一致（之前个人主页整整被推下去 80px）',
  '圆角交还站点：不再整体改写 rounded-lg/md/sm，也不再单独给表格、图片、标签、带描边的块削角，原本连成一片的内容不会被切出缝；顺手修掉页脚被染成一条灰带',
  ],
  '2.9.1': [
  '接入 Pickcat adds Union 联盟：商城页做安装态握手，本机随机生成安装令牌并后台注册，每天拉一次兼容注册表',
  '只提交 pluginId、扩展 ID、安装令牌、版本，不采集账号、页面正文、浏览记录、Cookie；不远程加载或执行代码',
  '其余功能与 2.9.0 一致，本次为联盟接入补丁'
  ],
  '2.9.0': [
  '通知统计重做：选时间后先给总数、最多的一天、最常找你，再用一张柱状图看趋势；近 1 天 / 7 天 / 30 天 / 1 年和自选日期都在同一行，不再堆缩放、拖动',
  '通知统计不再自己刷新：以前设置页每 5 秒体检一次会顺手把统计清空重拉，看两眼就没了；现在只在切时间段和点「重新拉一遍」时取数',
  '一年范围不再画 24 小时：那个尺度下看小时没意义，改成看每个月哪个月最热闹',
  '修掉「有人」：以前取名字的层级错了，站点把用户名放在 details.actor.username；系统类通知本来就没有人，统一记成「站点」',
  '通知历史整块删了：弹窗里的「历史」入口、历史页、已读 / 未读标、点开就标已读都没了。站点那边本来就能看到全部消息，本地再存一份只会多一层误导',
  '点「消息中心」不再让你选分类：直接按这条消息自己的类型落到对应那一栏，@我 进提到我的、回复进回复我的、赞进收到的赞，关注和系统进系统通知',
  '页内那条提示放大：宽度跟屏幕走（桌面约三成屏宽、手机铺满两边），字号和内边距一起放大，位置还是右下角，3 秒自己散',
  '通知统计改成直接问站点要：拉最近 7 天的全部通知来统计，不再只数本机弹过的；多了一个「导出图片」，画成一张 PNG 存下来',
  '导出图片先预览再保存：点「导出图片」先看真实成图，长名字会截断、条数右对齐，确认后点「保存 PNG」才下载',
  '没登录时通知统计会直说「先去登录」，不再画一张空图糊弄人',
  ],
  '2.8.17': [
  '点通知去哪可以选了：默认还是直达那一楼；选「消息中心」就停在站点的消息列表，还能指定停在哪个分类（提到我的 / 回复我的 / 收到的赞 / 系统通知）',
  '点开就标已读：直达帖子时站点那边这条还是未读，现在本机历史里会记一笔「已读」，历史页每条都有已读 / 未读标，筛选也改成这两个词',
  '页内提示：开着站的时候，新消息在右下角走一条细的，3 秒自己消失，点一下跳过去；默认关，设置页能试发一条',
  '推送到手机：填一个 ntfy / Bark / Server酱 的地址，每条通知同时往那边发一次；第一次保存会问一次该网址的权限',
  '追更：把帖子粘进来，之后这帖有新楼提醒一次；10 分钟看一遍，抓不到就当没变化',
  '一周小结：设置页多了一块，数这一周谁最常找你、哪个时段最热闹、各类消息占比，只数本机记录',
  ],
  '2.8.16': [
  '设置里「保留站点原来的暖橙图标」这一项删了。它本来想让人退回站点的金色，可站点那套金色其实就是分类图标上那点底色，留着不好看，留着这个开关只会让人猜它到底管什么。现在金色一律换橙，不再问',
  ],
  '2.8.15': [
  '手机顶上那条空带没了：那 68px 是给桌面那条悬浮顶栏留的位置，手机顶栏本来就不悬浮、自己占着地方，现在只在桌面档留白',
  '手机顶栏加厚了模糊，内容滚到下面能透出来，看得出是一层玻璃；位置和底色还是站点原样',
  ],
  '2.8.14': [
  '个人主页（含「我的」）不再白屏：皮肤把资料卡那层底刷成了实色，站点在那儿写的是白字，白底白字整块看不见。现在那块交还站点，封面图、名字、粉丝数、关注按钮都回来了',
  '手机上的顶栏不再被当成桌面顶栏涂成一条白色胶囊，顶栏的悬浮样式只在桌面档生效',
  '卡片回到站点本来的颜色，不再自己调乳白和渐变，皮肤只留圆角和一圈描边',
  '站点不走类名、直接把颜色写进样式的那几处（等级、待回答、榜单小标）也一并从金色换成橙色',
  ],
  '2.8.13': [
  '装完不再弹「pickcat 通知已开启」那条测试通知，系统通知只留给真的新消息',
  '站点那套偏黄的金色统一换成橙色（帖子页标签、分类图标、待回答都跟着换）；设置里打开「保留站点原来的暖橙图标」可以退回原金',
  '返回的转场回来了：现在只是抢在站点前面拍一张快照，不拦 popstate、不重放事件，路由完全交给站点',
  '个人主页在窄窗口下被自己顶掉 42px 的那条规则删了，头部不再钻到顶栏底下',
  ],
  '2.8.12': [
  '返回真的修好了：以前在 popstate 上截事件再重放，事件对象带着"已叫停"的标记，站点等于没收到——地址退回去了、正文还停在原来那页。现在一次都不拦，返回完全交给站点，我们只补一层很轻的入场',
  '撤掉页面底那层暖白光和顶栏底栏的暖光边：那是自己铺的，不是站点原样，看着发黄',
  ],
  '2.8.11': [
  '返回不再乱跳：以前转场还没收尾时又退一次，那一下会被吞掉，地址和画面对不上；现在每一次后退都必定还给站点，动画照旧',
  '配色默认回到站点原样：站点什么颜色就用什么颜色；「保留站点原来的暖橙图标」默认开着，关掉才会把那套暖橙收成中性灰',
  '「关掉动效」真的关干净了：打开帖子和返回时的翻页动画也一起停，页面直接换',
  '设置页：静音名单可以粘链接直接加（个人主页 / 帖子 / 作品都认），回车或按＋都行',
  '系统通知的图标换成满幅的一张，缩到通知里不再是一小点',
  '折叠只留「站点外观」，「关于与更新」「作者与仓库」改成一直展开',
  ],
  '2.8.10': [
  '通知历史：弹过的那一条都留一份在本机（最多 200 条），点弹窗里的「历史」能回看、能直接点回那一楼',
  '静音名单：某个作者连赞刷屏、某条帖子不想再看，就在历史里点「静音」，之后这些不再弹；未读数照常统计',
  '设置能导出了：导出成 JSON 文件，换电脑再导回来，关键词、免打扰、静音名单都跟着走',
  ],
  '2.8.9': [
  '免打扰从一段变多段：最多 8 段，每段单独选星期，跨午夜按开始那天算',
  '每段还能挑「这几类照样放行」，其余照旧静音；一个都不选就是全静音',
  '关注关键词改成标签列表：一次能粘一串（逗号、顿号、分号、换行都认），点 × 单独删',
  ],
  '2.8.8': [
  '配色回到站点原样：白卡 + 原来的灰底，去掉了上一版加的乳白光场',
  '圆角按用途分档：输入框 10、标签 6、列表和正文直角、图片 12',
  '顶部留白所有页统一：桌面 8、移动 6，不再有某页贴住顶栏',
  '设置页新增：卡片圆角 24/28/32、全直角、关动效、暖橙图标、顶栏距离，每项可展开详细',
  ],
  '2.8.7': [
    '首页、消息中心、个人主页、板块页顶上的空带一起撤掉：滚动容器让位之外，站点 main 还压着一层 24px padding，现在只留让位',
    '手机和平板顶栏不再重复「论坛 / 作品」，底栏和板块页已经有同样的入口；关注 / 推荐 / 最新那行高度从 44 收到 32',
    '「你问我答」「活动与赛事」两个分类图标的暖橙（金色）底改成中性灰，其它分类的蓝、紫不动',
  ],
  '2.8.6': [
    '浅色卡片从死白改成乳白（#FCFAF6 带一点暖），顶上压一道暖光、底下收一道极淡冷边，白块变成"被光照着的纸"',
    '底栏横滑现在也认鼠标：桌面把窗口拖窄、或平板接鼠标，按住底栏横着一拖就换栏（原来只认手指）',
    '拖动底栏那一瞬间整页禁止选字，不会再拖出一片蓝色选区把手势吃掉',
  ],
  '2.8.5': [
    '按荣耀 MagicOS 11「流光通透」那条片子补一层冷暖光：顶栏 / 底栏 / 二级窗口上边一道暖白、下边一道极淡冷蓝',
    '页底加两团很淡的光场（左上暖、右上冷），白不再是一块死灰，卡片对比度保持不变',
    '没有加模糊、没有折射、没有彩虹膜——只加亮边和光，避免又回到"越糊越假"那一版',
  ],
'2.8.4': [    '移动顶栏从 68 收到 56，上下留白各 8，logo 尺寸不变，首屏多出 12px 给内容',
    '系统栏（顶栏 + 底栏）关掉选字：手指在上面横着划不会再选中文字',
    '底栏支持横滑换栏：横向拖过 48px 切到相邻一栏，竖向拖和点按都不受影响',
    '转场不再给新页套圆角：屏幕是方的，中间那一帧曾经出现四条圆角纸边',
    '卡片圆角 24 → 28，顶栏 24 → 26，浮层 26 → 30，整体软一档',
    '弹窗开场改成显式过冲：0.90 起 → 1.035 冲过头 → 0.995 回落 → 1 落位',
  ],
  '2.8.3': [
    '浅色配色重做：页面底色压到 #E6E9EF，卡片回到纯白、圆角 24、底下垫一道窄影加一层散影——以前是死白贴纸，现在是浮起来的纸',
    '深色卡片抬到 #1A1B20，和顶栏、二级窗口同一层，不再是"比页面亮一点点"的灰块',
    '卡片悬停时影子再抬一档，点进去之前在视觉上先有回应',
    '卡片圆角统一 24（原来 16 在大卡上偏方），登录卡、列表卡、侧栏小卡同一把尺子',
  ],
  '2.8.2': [
    '顶栏和底栏的长相全部搬进样式表：文档开始就注进去了，第一帧就是悬浮胶囊，不用再等脚本量完高度才变——那道"打开先看到原站"的闪没有了',
    '顶栏、底栏在转场里有自己的名字，转场时原地不动：以前点一下连顶栏都跟着缩放，现在是整块画面走、这两条钉在屏幕上',
    '小变动不再整屏放大：同一路径只换 query/hash、点页签、换筛选这类，降成 0.30 秒的轻推移，旧页淡下去、新页升 8px 上来',
    '同页切页签的轻淡入单独一层，只动内容层，顶栏底栏不参与',
    '返回修好了：重放的 popstate 立刻复位标记，退回上一页不会停在原地；等新内容真的换上来才结束过渡，不再拍在半成品上',
    '换页、离开前把转场中的临时类收干净，快速连点也不会把"转场中"的状态带到下一页',
    '删掉了顶栏"落座"那条入场动画——它正是"刚打开不像、过一会儿才弹成悬浮卡"的来源',
    '字体链统一：HarmonyOS Sans SC → PingFang SC → 微软雅黑 → 系统字体；时间、计数这类数字开等宽，行里不再抖',
    '登录 / 注册那张卡拉回 24 圆角、补上同一圈描边和双层软影，跟列表卡片、悬浮顶栏同一把尺子',
    '浮层只在新长出来的时候演一次：已经开着的那层再点别处不会重新从点击点长出，同一个窗口不会反复弹',
  ],
  '2.8.1': [
    '底栏换成悬浮胶囊，里面放一颗会滑的块：切 tab 时它横着过去、途中被拉长一点再收回，MagicOS 11 导航栏那颗白块就是这么动的',
    '顶栏圆角提到 24，换成发丝描边加双层软影：贴着一道窄影，外面再散一层，靠影子浮起来而不是描边',
    '手机上的顶栏也真浮起来了，内容从它下面滚过去，下面补回等高留白，页面不会被吃掉一截',
    '不折腾液态玻璃了：纯 CSS 做不出真折射，半透明那版在浅色页上只会又糊又灰，全站改回实底卡，干净也耐看',
    '转场照 iOS 26 / MagicOS 11：点下去旧页往后退、变糊变暗，新页从你点的那个位置抬起来，0.55 秒带一点回弹',
    '返回也是两层一起动：旧页往右退，新页从左边滑进来，不再是一言不合就瞬切',
    '打开站点不再先闪原站：皮肤样式在文档开始前就注进去，首帧就是换好的样子',
    '全站一条 spring 曲线（1.56 回弹）：按钮按下缩到 0.94 再弹回，卡片悬停抬 1px，弹窗和滑块都用同一条，不再混着 ease-out',
    '设置页把「关于与更新」「作者与仓库」收进折叠区，默认收起，点一下才展开',
    '浮层从触发它的那个位置长出来，缩放原点就在按钮上，不再从屏幕正中飘出来',
    '深浅色都过了一遍：深色卡片比页面亮一档（#1A1B20 对 #0B0B0C），描边淡到 8%，靠层次不靠发光',
    '首页、帖子、作品、分类、个人主页、通知、编辑器逐页巡检，顶栏浮起、占位、底栏滑块都正常',
    '版本号回到 2.8 线：2.9.x 那一串作废，这次只是修补位，不另开新号',
  ],
  '2.8.0': [
    '外观整套换掉：三页和 Pickcat 网页统一成墨底 + 连续圆角，一级内容纯实底，只有浮起来的顶栏、底栏、浮窗才用浏览器原生模糊',
    '设置页多了「站点外观」开关：不想让网页跟着变，一个开关就回到官网原样，开了关了当场生效',
    '点开帖子、作品会从卡片平滑过渡到详情页；整卡都能点进去，头像、名字、标签仍走各自的目标',
    '修掉点哪儿都跳帖子：现在只有落在帖子卡片上才跳，点空白、点正文、点按钮都不再乱开',
    '弹窗改成从你点的位置长出来；等级页那种大窗口改成淡入上浮，不再从左上角炸开'
  ],
  '2.7.0': [
    '「新增关注」从系统通知里拆成单独一档：只想收新粉丝、不想被管理处罚那类打扰，现在能分开设',
    '加了关注关键词：标题、摘要或作者名里的词一命中就一定弹，无视类型开关，通知标题前面带「关注提醒」',
    '一轮最多读 15 条（原来 5 条），新消息一多不再只剩一句「还有 N 条」什么都看不到'
  ],
  '2.6.9': [
    '「关注了你」点开进对方主页，不再一律落到消息中心',
    '管理通知这类把目标藏在 details.target 里的，现在也认得出作品和帖子',
    '现在除了等级/申诉这种站点自己也不给目标的，每条通知点下去都有具体落点'
  ],
  '2.6.8': [
    '修掉作品类通知点开没反应：被赞、被评论、作品评论被赞/被回复，现在直接打开作品页',
    '作品页地址按站点自己的规则拼：/works/作品id，带评论就落到那一条（#post-楼号）',
    '通知正文补上作品名，不再只剩一句「点开消息中心看详情」'
  ],
  '2.6.7': [
    '扩展名统一成「pickcat 通知」，和弹窗、设置页、系统通知保持一致',
    '页面标题、通知正文里的旧名字一起换掉'
  ],
  '2.6.6': [
    '修掉更新提示点开就 404：Release 地址补上了 tag 的 v 前缀',
    '更新提示、设置页检查更新用的是同一个地址生成方式'
  ],
  '2.6.5': [
    '图标按官网原图重新量的：右上那条起笔斜边改成真直线',
    '直边统一用直线，圆角用切线连续的曲线，边缘不再有起伏'
  ],
  '2.6.4': [
    '图标改成几何矢量：该直的是直线，圆角是真圆弧',
    '字形的开口尖角按官网原字还原，边缘不再有起伏'
  ],
  '2.6.3': [
    '图标 SVG 先平滑再转路径，边缘不再有像素抖动',
    '页面图标全部矢量，设置页仍是带红块那版'
  ],
  '2.6.2': [
    '页面里的图标换成 SVG 矢量，放在多大都是硬的',
    '设置页头部用带红块那版图标',
    '工具栏图标仍是 9 档位图（Chrome 只收位图，已按 DPI 备齐）'
  ],
  '2.6.1': [
    '设置页内容宽度跟屏幕走，大屏不再一条窄条',
    '弹窗宽度改成按屏幕宽度算，不再是四档跳',
    '升级提示改成列出这一版的具体改动'
  ],
  '2.6.0': [
    '图标换成官网 logo 里的 C，右下角斜块变红＝有未读',
    '数字角标默认关闭，不再压住图标',
    '看过的动态点开就从列表撤掉'
  ],
  '2.5.0': [
    '界面照官网重做',
    '图标重画，底色改成超椭圆'
  ]
};

/* 升级后弹一次提示，同一个版本只弹一次（参考 PickScribe 的 showUpdateNotice） */
async function showUpdateNotice() {
  const mf = chrome.runtime.getManifest();
  const ver = mf.version;
  const name = mf.version_name || ('V' + ver);
  const got = await chrome.storage.local.get('updateNotice');
  if (got.updateNotice === ver) return;
  const notes = UPDATE_NOTES[ver] || [];
  let body;
  if (notes.length) {
    body = '这版改了什么：\n' + notes.map(function (t, i) { return (i + 1) + '. ' + t; }).join('\n');
  } else {
    body = '这版有改动，点「看看更新内容」可以看完整说明。';
  }
  const ok = await createNote('pickcat-update-' + ver, {
    type: 'basic',
    iconUrl: chrome.runtime.getURL(ICON_PATH),
    title: 'pickcat 通知已更新到 ' + name,
    message: body,
    contextMessage: 'pickcat 通知',
    buttons: [{ title: '看看更新内容' }, { title: '以后再说' }],
    priority: 1
  });
  /* 只有通知真的建出来才记版本；建失败不能把这次提示吞掉 */
  if (ok) {
    await rememberNote('pickcat-update-' + ver);
    await capNotifications();
    await chrome.storage.local.set({ updateNotice: ver });
  }
}

/* 把一坨改动合并进设置，并逐项校验。设置页点按钮和导入 JSON 都走这里，
   两边的清洗规则必须一致，否则导入能把奇怪的值塞进来 */
let saveQueue = Promise.resolve();

/* 设置页每个开关都单独保存，快速连点两个时两个 savePatch 会同时读旧值再写，
   后写的会把前一个改动覆盖掉。这里串成一条队列，后一次一定读到前一次落盘后的值。 */
function savePatch(patch) {
  const run = saveQueue.then(function () { return savePatchNow(patch); });
  saveQueue = run.catch(function () { /* 队列不能因为一次失败断掉 */ });
  return run;
}

async function savePatchNow(patch) {
  const cur = await cfg();
  const next = Object.assign({}, cur, patch || {});
  /* 开关类统一按布尔清洗：导入文件里写 "false"、0、off 都不能被当成开 */
  if (patch) {
    ['enabled', 'notify', 'badge', 'sound', 'siteSkin', 'toast', 'pushOn', 'toastSound'].forEach(function (k) {
      if (patch[k] !== undefined) next[k] = asBool(patch[k], next[k]);
    });
    if (patch.notifyTypes && typeof patch.notifyTypes === 'object') {
      const nt = Object.assign({ mention: true, reply: true, like: true, follow: true, system: true }, next.notifyTypes || {}, patch.notifyTypes);
      ['mention', 'reply', 'like', 'follow', 'system'].forEach(function (k) {
        nt[k] = asBool(nt[k], true);
      });
      next.notifyTypes = nt;
    }
    if (patch.mode != null) {
      const m = String(patch.mode);
      /* 后台页兜底已经停用：旧值 window 一律收回智能 */
      next.mode = ['smart', 'page', 'direct', 'custom'].indexOf(m) >= 0 ? m : 'smart';
    }
    if (patch.dndStart != null) {
      const t = String(patch.dndStart || '');
      if (dndToMin(t) != null) next.dndStart = t;
    }
    if (patch.dndEnd != null) {
      const t = String(patch.dndEnd || '');
      if (dndToMin(t) != null) next.dndEnd = t;
    }
  }
  if (patch && patch.intervalMin != null) next.intervalMin = clampMin(patch.intervalMin);
  if (patch && patch.notifyMax != null) next.notifyMax = Math.max(1, Math.min(5, Number(patch.notifyMax) || 3));
  if (patch && patch.mergeWindowMin != null) {
    const mw = Number(patch.mergeWindowMin);
    next.mergeWindowMin = [0, 1, 3, 5, 10].indexOf(mw) >= 0 ? mw : 5;
  }
  if (patch && patch.toastCap != null) next.toastCap = Math.max(1, Math.min(5, Number(patch.toastCap) || 2));
  if (patch && patch.toastTone != null) next.toastTone = patch.toastTone === 'soft' ? 'soft' : 'chime';
  if (patch && patch.digestOn !== undefined) next.digestOn = asBool(patch.digestOn, next.digestOn);
  if (patch && patch.digestTime != null) {
    next.digestTime = /^([01]?\d|2[0-3]):([0-5]\d)$/.test(String(patch.digestTime))
      ? String(patch.digestTime) : '20:00';
  }
  /* 关键词：逗号/顿号/分号/换行都当分隔符，去空、去重、最多 10 个，防止输入框里塞一长串 */
  if (patch && Array.isArray(patch.keywords)) {
    const seen = {};
    next.keywords = patch.keywords.map(function (k) {
      return String(k == null ? '' : k).trim().slice(0, 24);
    }).filter(function (k) {
      if (!k || seen[k.toLowerCase()]) return false;
      seen[k.toLowerCase()] = 1;
      return true;
    }).slice(0, 10);
  }
  if (patch && Array.isArray(patch.dndAllowTypes)) {
    const allowAll = ['mention', 'reply', 'like', 'follow', 'system'];
    next.dndAllowTypes = patch.dndAllowTypes.filter(function (t) {
      return allowAll.indexOf(t) >= 0;
    }).slice(0, 5);
  }
  /* 多区段：最多 8 段，时间必须是合法 HH:MM，星期只认 0-6 且至少留一天 */
  if (patch && Array.isArray(patch.dndSegments)) {
    next.dndSegments = patch.dndSegments.slice(0, 8).filter(function (seg) {
      return seg && typeof seg === 'object' && dndToMin(seg.start) != null && dndToMin(seg.end) != null;
    }).map(function (seg, i) {
      const days = Array.isArray(seg.days) ? seg.days.filter(function (d) { return d >= 0 && d <= 6; }) : [];
      return {
        id: String(seg.id || 'seg' + i),
        on: seg.on !== false,
        start: seg.start,
        end: seg.end,
        days: days.length ? days : [0, 1, 2, 3, 4, 5, 6]
      };
    });
  }
  /* 静音名单：作者记 id + 名字，帖子/作品记 kind + id + 标题，各留 50 条 */
  if (patch && Array.isArray(patch.muteAuthors)) {
    const seen = {};
    next.muteAuthors = patch.muteAuthors.filter(function (m) {
      if (!m || !m.id) return false;
      const id = String(m.id);
      if (seen[id]) return false;
      seen[id] = 1;
      return true;
    }).map(function (m) {
      return { id: String(m.id), name: String(m.name || '').slice(0, 24) };
    }).slice(-50);
  }
  if (patch && Array.isArray(patch.muteItems)) {
    next.muteItems = patch.muteItems.filter(function (m) {
      return m && m.id && (m.kind === 'topic' || m.kind === 'work');
    }).map(function (m) {
      return { kind: m.kind, id: String(m.id), label: String(m.label || '').slice(0, 60) };
    }).slice(-50);
  }
  if (patch && patch.siteSkin != null) {
    next.siteSkin = asBool(patch.siteSkin, next.siteSkin);
  }
  if (patch && patch.siteSkinStyle && typeof patch.siteSkinStyle === 'object') {
    const s = patch.siteSkinStyle;
    const keep = Object.assign({ radius: 28, square: false, motion: true, gap: 8 }, next.siteSkinStyle || {});
    if (s.radius != null) keep.radius = [24, 28, 32].indexOf(Number(s.radius)) >= 0 ? Number(s.radius) : 28;
    if (s.gap != null) keep.gap = [6, 8, 12].indexOf(Number(s.gap)) >= 0 ? Number(s.gap) : 8;
    if (s.square != null) keep.square = asBool(s.square, keep.square);
    if (s.motion != null) keep.motion = asBool(s.motion, keep.motion);
    next.siteSkinStyle = keep;
  }
  if (patch && Array.isArray(patch.followTopics)) {
    next.followTopics = patch.followTopics.filter(function (f) {
      return f && f.id;
    }).map(function (f) {
      return { id: String(f.id), title: String(f.title || '').slice(0, 80) };
    }).slice(-50);
  }
  if (patch && patch.notifyTarget != null) {
    next.notifyTarget = patch.notifyTarget === 'center' ? 'center' : 'direct';
  }
  if (patch && patch.toast != null) next.toast = asBool(patch.toast, next.toast);
  if (patch && patch.pushOn != null) next.pushOn = asBool(patch.pushOn, next.pushOn);
  if (patch && patch.pushUrl != null) next.pushUrl = String(patch.pushUrl || '').trim().slice(0, 300);
  if (patch && Array.isArray(patch.chain)) {
    const all = ['page', 'direct'];
    const hadWindow = patch.chain.indexOf('window') >= 0;
    const picked = patch.chain.filter(function (s) { return all.indexOf(s) >= 0; });
    next.chain = picked;
    if (picked.length === 2 || hadWindow) {
      next.mode = 'smart';
      next.chain = all;
    } else if (picked.length) {
      next.mode = 'custom';
    } else {
      next.mode = 'smart';
      next.chain = all;
    }
  }
  if (patch && patch.mode && !Array.isArray(patch.chain)) {
    if (next.mode === 'smart') next.chain = ['page', 'direct'];
    else if (next.mode !== 'custom') next.chain = [next.mode];
  }
  const cleanedMode = cleanReadMode(next);
  next.mode = cleanedMode.mode;
  next.chain = cleanedMode.chain;
  await chrome.storage.local.set({ settings: next });
  /* 摘要开关或时间变了，重排每日闹钟；失败不影响设置保存 */
  if (patch && (patch.digestOn !== undefined || patch.digestTime != null)) {
    applyDigestSchedule().catch(function () { /* 闹钟不可用时忽略 */ });
  }
  return next;
}

chrome.runtime.onMessage.addListener(function (msg, sender, sendResponse) {
  if (!msg || !msg.type) return;

  if (msg.type === 'UNION_REGISTER') {
    registerPresence().then(function (r) { sendResponse(r); }).catch(function (e) {
      sendResponse({ ok: false, error: String(e) });
    });
    return true;
  }
  if (msg.type === 'UNION_REGISTRY') {
    unionRegistry().then(function (r) { sendResponse({ ok: true, registry: r }); }).catch(function (e) {
      sendResponse({ ok: false, error: String(e) });
    });
    return true;
  }

  if (msg.type === 'PC_CHECK_NOW') {
    poll().then(async function (r) {
      sendResponse({ result: r, state: await st() });
    });
    return true;
  }

  /* 设置页 / 弹窗里的「检查更新」：force=true 忽略 6 小时缓存 */
  if (msg.type === 'PC_CHECK_UPDATE') {
    (async function () {
      try {
        sendResponse(await checkUpdate(!!msg.force));
      } catch (e) {
        sendResponse({ ok: false, local: chrome.runtime.getManifest().version, hasNew: false, error: String((e && e.message) || e) });
      }
    })();
    return true;
  }

  /* 设置页里的「下载并校验」：后台选最快线路、算摘要，再把字节交回设置页保存 */
  if (msg.type === 'PC_DOWNLOAD_UPDATE') {
    (async function () {
      try {
        sendResponse(await downloadUpdatePackage());
      } catch (e) {
        sendResponse({ ok: false, error: String((e && e.message) || e) });
      }
    })();
    return true;
  }

  if (msg.type === 'PC_OPEN_EXTENSIONS') {    (async function () {
      sendResponse(await openExtensionsPage());
    })();
    return true;
  }

  /* 自动更新：设置页读状态 */
  if (msg.type === 'PC_AUTO_GET') {
    (async function () {
      try {
        sendResponse({
          ok: true,
          current: chrome.runtime.getManifest().version,
          state: await autoState()
        });
      } catch (e) {
        sendResponse({ ok: false, error: String((e && e.message) || e) });
      }
    })();
    return true;
  }

  /* 自动更新开关：打开立刻查一次，关掉就清空闹钟 */
  if (msg.type === 'PC_AUTO_SET') {
    (async function () {
      try {
        const state = await setAutoState({ enabled: msg.enabled === true, lastError: '' });
        await applyAutoSchedule();
        if (state.enabled) await autoCheck(false);
        sendResponse({ ok: true, state: await autoState() });
      } catch (e) {
        sendResponse({ ok: false, error: String((e && e.message) || e) });
      }
    })();
    return true;
  }

  /* 只查版本；资产地址与校验值一并返回，设置页拿到后自己下载 */
  if (msg.type === 'PC_AUTO_CHECK') {
    autoCheck(true).then(sendResponse);
    return true;
  }

  /* 写完之后让扩展自己重载 */
  if (msg.type === 'PC_RELOAD') {
    sendResponse({ ok: true });
    setTimeout(function () { chrome.runtime.reload(); }, 200);
    return false;
  }

  /* 打开扩展页里的外部链接（设置页的「去下载」） */
  if (msg.type === 'PC_OPEN_URL') {
    openTab(String(msg.url || ''));
    sendResponse({ ok: true });
    return false;
  }

  if (msg.type === 'PC_MARK_ALL_READ') {
    (async function () {
      try {
        const tabId = await findOpenPickcatTab();
        if (tabId == null) throw new Error('先把 Pickcat 页面开着一个');
        const r = await sendToTab(tabId, { type: 'PC_MARK_ALL_READ' });
        if (!r) throw new Error('页面没响应（可能还没加载完）');
        if (!r.ok) throw new Error(describeError(r.status, r.error));
        await saveSt({ unread: 0, lastCount: 0, recent: [], error: '' });
        await updateBadge(0, await cfg());
        sendResponse({ ok: true });
      } catch (e) {
        sendResponse({ ok: false, error: String((e && e.message) || e) });
      }
    })();
    return true;
  }

  if (msg.type === 'PC_SAVE') {
    (async function () {
      const next = await savePatch(msg.patch);
      try {
        await ensureAlarm();
        await startTicker();
        await updateBadge((await st()).unread || 0, next);
        if (next.enabled) poll();
      } catch (e) {
        /* 闹钟/角标出问题也不能让设置页卡住 */
      }
      sendResponse({ settings: next, state: await st() });
    })();
    return true;
  }

  if (msg.type === 'PC_TEST') {
    (async function () {
      const c = await cfg();
      const ok = await createNote('pickcat-test-' + Date.now(), {
        type: 'basic',
        iconUrl: chrome.runtime.getURL(ICON_PATH),
        title: '测试通知 · 羽Yu 赞了你',
        message: '被赞的那条帖子标题会显示在这里\n真实通知只在有新动静时才出现。',
        contextMessage: '这是测试，不是真消息',
        silent: !c.sound,
        priority: 2
      });
      sendResponse({ ok: !!ok });
    })();
    return true;
  }

  if (msg.type === 'PC_OPEN') {
    openTab(BASE + '/');
    sendResponse({ ok: true });
    return false;
  }

  if (msg.type === 'PC_OPEN_POST') {
    openTab(linkFor({ topicId: msg.topicId, workId: msg.workId, profileId: msg.profileId, floor: msg.floor }));
    /* 点开看过的这条，立刻从「最近动态」里撤掉，下次检查也不再冒出来 */
    (async function () {
      try {
        const s = await st();
        const key = itemKey({ category: msg.category, actor: msg.actor, ts: msg.ts, postId: msg.postId, topicId: msg.topicId, workId: msg.workId, floor: msg.floor });
        const readSeen = (Array.isArray(s.readSeen) ? s.readSeen : []).concat([key]).slice(-300);
        const recent = (Array.isArray(s.recent) ? s.recent : []).filter(function (x) { return itemKey(x) !== key; });
        await saveSt({ readSeen: readSeen, recent: recent });
      } catch (e) { /* 记录失败不影响打开帖子 */ }
    })();
    sendResponse({ ok: true });
    return false;
  }

  if (msg.type === 'PC_OPEN_OPTIONS') {
    chrome.runtime.openOptionsPage();
    sendResponse({ ok: true });
    return false;
  }

  /* 设置页「立即发一份摘要」：强制跑一次，不受当天已发 / 免打扰限制 */
  if (msg.type === 'PC_DIGEST_NOW') {
    runDigest(true).then(function (r) { sendResponse(r || { ok: false }); })
      .catch(function (e) { sendResponse({ ok: false, error: String((e && e.message) || e) }); });
    return true;
  }

  /* 设置页那两个「试一条」：不走真实消息，只验通道通不通 */
  if (msg.type === 'PC_TOAST_TEST') {
    (async function () {
      try {
        const c = await cfg();
        const tabs = await chrome.tabs.query({ url: ['https://shequ.pickcat.com/*', 'https://pickcat.dao3.fun/*'] });
        let n = 0;
        for (let i = 0; i < tabs.length; i++) {
          try {
            await chrome.tabs.sendMessage(tabs[i].id, {
              type: 'PC_TOAST',
              title: 'pickcat 有新消息',
              text: '羽Yu 赞了你的帖子（这条是试的）',
              url: BASE,
              noteType: 'like',
              sound: !!c.toastSound,
              tone: c.toastTone === 'soft' ? 'soft' : 'chime'
            });
            n++;
          } catch (e) { /* 那个标签还没加载 content script */ }
        }
        sendResponse({ ok: n > 0, n: n });
      } catch (e) {
        sendResponse({ ok: false, error: String((e && e.message) || e) });
      }
    })();
    return true;
  }

  if (msg.type === 'PC_PUSH_TEST') {
    (async function () {
      const c = await cfg();
      if (!String(c.pushUrl || '').trim()) {
        sendResponse({ ok: false, error: '地址还没填' });
        return;
      }
      const r = await pushOut(Object.assign({}, c, { pushOn: true }),
        'pickcat 推送测试', '能看到这条，说明手机那头通了', BASE + '/notifications');
      sendResponse(r && r.ok ? { ok: true } : { ok: false, error: (r && r.error) || '发送失败' });
    })();
    return true;
  }

  /* ---------- 一周小结：直接问站点要最近 7 天的全部通知 ----------
     接口是站点自己的 GET /api/v1/notifications?limit=20&cursor=...
     （没登录回 401，这里如实说「先去登录」，不拿本地缓存冒充） */
  if (msg.type === 'PC_WEEK') {
    (async function () {
      try {
        sendResponse(Object.assign({ ok: true }, await weekFetch(msg.days, msg.since, msg.until)));
      } catch (e) {
        sendResponse({ ok: false, error: String((e && e.message) || e) });
      }
    })();
    return true;
  }

  /* ---------- 静音名单 ---------- */
  if (msg.type === 'PC_MUTE_ADD') {
    (async function () {
      const cur = await cfg();
      const next = Object.assign({}, cur);
      const authors = (Array.isArray(cur.muteAuthors) ? cur.muteAuthors : []).slice();
      const items = (Array.isArray(cur.muteItems) ? cur.muteItems : []).slice();
      const a = msg.author;
      if (a && a.id) {
        const id = String(a.id);
        if (!authors.some(function (m) { return String(m.id) === id; })) {
          authors.push({ id: id, name: String(a.name || '').slice(0, 24) });
        }
      }
      const it = msg.item;
      if (it && it.id && (it.kind === 'topic' || it.kind === 'work')) {
        const id = String(it.id);
        if (!items.some(function (m) { return m.kind === it.kind && String(m.id) === id; })) {
          items.push({ kind: it.kind, id: id, label: String(it.label || '').slice(0, 60) });
        }
      }
      next.muteAuthors = authors.slice(-50);
      next.muteItems = items.slice(-50);
      await chrome.storage.local.set({ settings: next });
      sendResponse({ settings: next });
    })();
    return true;
  }

  if (msg.type === 'PC_MUTE_DEL') {
    (async function () {
      const cur = await cfg();
      const next = Object.assign({}, cur);
      if (msg.kind === 'author') {
        next.muteAuthors = (Array.isArray(cur.muteAuthors) ? cur.muteAuthors : []).filter(function (m) {
          return String(m.id) !== String(msg.id);
        });
      } else {
        next.muteItems = (Array.isArray(cur.muteItems) ? cur.muteItems : []).filter(function (m) {
          return !(m.kind === msg.itemKind && String(m.id) === String(msg.id));
        });
      }
      await chrome.storage.local.set({ settings: next });
      sendResponse({ settings: next });
    })();
    return true;
  }

  /* ---------- 设置导入：只收自己认识的字段，别的一概丢掉 ---------- */
  if (msg.type === 'PC_IMPORT') {
    (async function () {
      const raw = msg.data && typeof msg.data === 'object' ? msg.data : {};
      const cur = await cfg();
      const next = Object.assign({}, cur);
      const pick = ['enabled', 'notify', 'notifyMax', 'badge', 'sound', 'intervalMin', 'mode', 'siteSkin', 'notifyTarget', 'toast', 'pushOn', 'pushUrl'];
      pick.forEach(function (k) {
        if (raw[k] !== undefined) next[k] = raw[k];
      });
      if (raw.notifyTypes && typeof raw.notifyTypes === 'object') {
        next.notifyTypes = Object.assign({}, cur.notifyTypes, raw.notifyTypes);
      }
      if (Array.isArray(raw.chain)) {
        /* 交给 savePatch 清洗：旧导入里的 window 会被识别并收回智能 */
        next.chain = raw.chain.slice();
      }
      if (Array.isArray(raw.keywords)) next.keywords = raw.keywords;
      if (raw.dndEnabled != null) next.dndEnabled = asBool(raw.dndEnabled, next.dndEnabled);
      if (Array.isArray(raw.dndSegments)) next.dndSegments = raw.dndSegments;
      if (Array.isArray(raw.dndAllowTypes)) next.dndAllowTypes = raw.dndAllowTypes;
      if (Array.isArray(raw.followTopics)) next.followTopics = raw.followTopics;
      if (raw.dndStart != null && dndToMin(raw.dndStart) != null) next.dndStart = String(raw.dndStart);
      if (raw.dndEnd != null && dndToMin(raw.dndEnd) != null) next.dndEnd = String(raw.dndEnd);
      if (Array.isArray(raw.muteAuthors)) {
        next.muteAuthors = raw.muteAuthors.filter(function (m) { return m && m.id; }).map(function (m) {
          return { id: String(m.id), name: String(m.name || '').slice(0, 24) };
        }).slice(-50);
      }
      if (Array.isArray(raw.muteItems)) {
        next.muteItems = raw.muteItems.filter(function (m) {
          return m && m.id && (m.kind === 'topic' || m.kind === 'work');
        }).map(function (m) {
          return { kind: m.kind, id: String(m.id), label: String(m.label || '').slice(0, 60) };
        }).slice(-50);
      }
      if (raw.siteSkinStyle && typeof raw.siteSkinStyle === 'object') next.siteSkinStyle = raw.siteSkinStyle;

      /* 再走一遍保存时的清洗，别让手改的 JSON 塞进奇怪的值 */
      const saved = await savePatch(next);
      try {
        await ensureAlarm();
        await startTicker();
        await updateBadge((await st()).unread || 0, saved);
        if (saved.enabled) poll();
      } catch (e) { /* 同上，不让导入卡住 */ }
      sendResponse({ settings: saved });
    })();
    return true;
  }

  if (msg.type === 'PC_OPEN_WELCOME') {
    openTab(chrome.runtime.getURL('welcome.html'));
    sendResponse({ ok: true });
    return false;
  }

  if (msg.type === 'PC_CLOSE_HELPER') {
    (async function () {
      await closeHelper();
      sendResponse({ ok: true });
    })();
    return true;
  }

  if (msg.type === 'PC_DIAG') {
    (async function () {
      const gotHelper = await chrome.storage.local.get(['helperWindowId', 'helperTabId']);
      sendResponse({
        settings: await cfg(),
        state: await st(),
        alarm: await alarmInfo(),
        helper: gotHelper.helperWindowId || null,
        helperTab: gotHelper.helperTabId || null
      });
    })();
    return true;
  }

  if (msg.type === 'PC_CLOSED_PAGE_TEST') {
    (async function () {
      const tabs = await chrome.tabs.query({ url: BASE + '/*' });
      let closed = 0;
      for (const t of tabs) {
        if (t.id != null) {
          try { await chrome.tabs.remove(t.id); closed++; } catch (e) { /* 忽略 */ }
        }
      }
      await sleep(1800);
      const r = await poll();
      sendResponse({ result: r, state: await st(), closed: closed });
    })();
    return true;
  }

  if (msg.type === 'PC_AVATAR') {
    (async function () {
      sendResponse({ data: await avatarDataUrl(String(msg.url || '')) });
    })();
    return true;
  }

  if (msg.type === 'PC_STATE') {
    (async function () {
      sendResponse({ settings: await cfg(), state: await st() });
    })();
    return true;
  }

  return false;
});


