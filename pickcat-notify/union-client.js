/* Pickcat adds Union 联盟客户端（PCP-1 v1.0）
   只在白名单域注入：pua.dao5.fun（握手）、站点域（注册触发）。
   不读取页面内容、URL、Cookie、剪贴板或按键；本机只存一个安装令牌。 */

(function () {
  var UNION = 'pickcat-adds-union';
  var PLUGIN_ID = 'shequ.pickcat.notify';
  var TOKEN_KEY = 'union.installToken';
  var STORE_SOURCE = 'pickcat-union-store';
  var CLIENT_SOURCE = 'pickcat-union-client';
  var WHITELIST = ['https://pua.dao5.fun', 'https://shequ.pickcat.com', 'https://pickcat.dao3.fun'];
  var seenNonces = {};

  function getToken() {
    return new Promise(function (res) {
      chrome.storage.local.get(TOKEN_KEY, function (g) { res(g[TOKEN_KEY] || ''); });
    });
  }

  window.addEventListener('message', function (ev) {
    if (ev.source !== window) return;
    if (WHITELIST.indexOf(ev.origin) === -1) return;
    var d = ev.data;
    if (!d) return;
    if (d.source !== STORE_SOURCE || d.type !== 'hello') return;
    if (d.union !== UNION || typeof d.nonce !== 'string') return;
    if (seenNonces[d.nonce]) return;            /* nonce 一次性，防重放 */
    seenNonces[d.nonce] = 1;
    if (Object.keys(seenNonces).length > 8) seenNonces = {};

    getToken().then(function (token) {
      window.postMessage({
        source: CLIENT_SOURCE,
        type: 'present',
        union: UNION,
        pluginId: PLUGIN_ID,
        version: chrome.runtime.getManifest().version,
        installToken: token || 'unregistered',
        nonce: d.nonce
      }, location.origin);
    });
  });

  /* 在目标站点触发一次后台注册（令牌注册走后台服务 worker） */
  if (location.hostname === 'shequ.pickcat.com' || location.hostname === 'pickcat.dao3.fun') {
    chrome.runtime.sendMessage({ type: 'UNION_REGISTER' }, function () { /* 后台自行记录 */ });
  }
})();
