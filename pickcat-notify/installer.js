/* 更新安装器：用 File System Access 直接写扩展目录。
   为什么这么做：Chrome 不给扩展改自己安装目录的权限，而 .cmd + 计划任务那种做法
   会被杀软当木马拦（实测火绒直接把 install.cmd 删了）。改成用户手动授权一次目录，
   之后扩展用 showDirectoryPicker 拿到的句柄自己解压覆盖，不落任何可执行脚本。 */
(function () {
  const DB = 'pickcat-notify';
  const STORE = 'handles';
  const KEY = 'extDir';

  function openDb() {
    return new Promise(function (resolve, reject) {
      const req = indexedDB.open(DB, 1);
      req.onupgradeneeded = function () {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
      };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error); };
    });
  }

  async function idbGet(key) {
    const db = await openDb();
    return new Promise(function (resolve) {
      const tx = db.transaction(STORE, 'readonly');
      const req = tx.objectStore(STORE).get(key);
      req.onsuccess = function () { resolve(req.result || null); };
      req.onerror = function () { resolve(null); };
    });
  }

  async function idbSet(key, value) {
    const db = await openDb();
    return new Promise(function (resolve) {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put(value, key);
      tx.oncomplete = function () { resolve(true); };
      tx.onerror = function () { resolve(false); };
    });
  }

  async function idbDel(key) {
    const db = await openDb();
    return new Promise(function (resolve) {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).delete(key);
      tx.oncomplete = function () { resolve(true); };
      tx.onerror = function () { resolve(false); };
    });
  }

  async function permission(dir) {
    if (!dir || !dir.queryPermission) return 'none';
    return dir.queryPermission({ mode: 'readwrite' });
  }

  /* 之前选过的目录还能不能写 */
  async function saved() {
    const dir = await idbGet(KEY);
    if (!dir) return { ok: false, why: 'none' };
    const p = await permission(dir);
    return { ok: p === 'granted', why: p, dir: dir };
  }

  /* 让用户选一次扩展目录；顺便核对里面有 manifest.json */
  async function pick() {
    if (!window.showDirectoryPicker) {
      return { ok: false, error: '这个浏览器不支持选目录（需要 Chrome/Edge 120+）' };
    }
    let dir;
    try {
      dir = await window.showDirectoryPicker({ id: 'pickcat-notify-ext', mode: 'readwrite', startIn: 'documents' });
    } catch (e) {
      const name = (e && e.name) || '';
      if (name === 'AbortError') return { ok: false, error: 'cancelled' };
      return { ok: false, error: '这个环境打不开选目录框：' + (name || String(e)) };
    }
    try {
      await dir.getFileHandle('manifest.json');
    } catch (e) {
      return { ok: false, error: '这个目录里没有 manifest.json，要选扩展目录本身' };
    }
    const p = await dir.requestPermission({ mode: 'readwrite' });
    if (p !== 'granted') return { ok: false, error: '没给写入权限' };
    await idbSet(KEY, dir);
    return { ok: true, name: dir.name };
  }

  async function inflateRaw(bytes) {
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }

  /* 极简 zip 读取：只认 stored / deflate，够读自己打的包 */
  async function readZip(buf) {
    const dv = new DataView(buf);
    const u8 = new Uint8Array(buf);
    let eocd = -1;
    for (let i = u8.length - 22; i >= Math.max(0, u8.length - 65558); i--) {
      if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    }
    if (eocd < 0) throw new Error('不是有效的 ZIP');
    const count = dv.getUint16(eocd + 10, true);
    let off = dv.getUint32(eocd + 16, true);
    const out = [];
    const dec = new TextDecoder('utf-8');
    for (let i = 0; i < count; i++) {
      if (dv.getUint32(off, true) !== 0x02014b50) throw new Error('ZIP 目录损坏');
      const method = dv.getUint16(off + 10, true);
      const csize = dv.getUint32(off + 20, true);
      const nlen = dv.getUint16(off + 28, true);
      const elen = dv.getUint16(off + 30, true);
      const clen = dv.getUint16(off + 32, true);
      const lho = dv.getUint32(off + 42, true);
      const name = dec.decode(u8.subarray(off + 46, off + 46 + nlen));
      off += 46 + nlen + elen + clen;
      if (name.endsWith('/')) continue;
      const lnlen = dv.getUint16(lho + 26, true);
      const lelen = dv.getUint16(lho + 28, true);
      const start = lho + 30 + lnlen + lelen;
      const raw = u8.subarray(start, start + csize);
      let data;
      if (method === 0) data = raw;
      else if (method === 8) data = await inflateRaw(raw);
      else throw new Error('ZIP 里用了不支持的压缩方式');
      out.push({ name: name, data: data });
    }
    return out;
  }

  async function sha256Hex(bytes) {
    const digest = await crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(digest)).map(function (b) {
      return b.toString(16).padStart(2, '0');
    }).join('');
  }

  /* 把 zip 写进用户授权过的扩展目录；返回写了多少个文件 */
  async function writeDir(dir, entries, onStep) {
    let n = 0;
    for (const item of entries) {
      const parts = item.name.split('/');
      if (parts[0] !== 'pickcat-notify') continue;   // 只认包内顶层目录
      parts.shift();
      if (!parts.length) continue;
      const fileName = parts.pop();
      let cur = dir;
      for (const seg of parts) cur = await cur.getDirectoryHandle(seg, { create: true });
      const fh = await cur.getFileHandle(fileName, { create: true });
      const w = await fh.createWritable();
      await w.write(item.data);
      await w.close();
      n++;
      if (onStep && n % 10 === 0) onStep(n);
    }
    return n;
  }

  /* 完整流程：拿目录授权 → 下载 zip → 校验 sha256 → 解压覆盖 */
  async function install(info, onStep) {
    const st = await saved();
    if (!st.ok) {
      const dir2 = await idbGet(KEY);
      if (dir2) {
        const p = await dir2.requestPermission({ mode: 'readwrite' });
        if (p !== 'granted') return { ok: false, error: '需要重新授权目录' };
      } else {
        return { ok: false, error: '还没选扩展目录' };
      }
    }
    const dir = await idbGet(KEY);
    if (!info || !info.assetUrl) return { ok: false, error: '没有可用的新版本地址' };
    if (onStep) onStep({ phase: 'download', pct: 0 });
    const res = await fetch(info.assetUrl, { cache: 'no-store' });
    if (!res.ok) return { ok: false, error: '下载失败 HTTP ' + res.status };
    const buf = await res.arrayBuffer();
    const bytes = new Uint8Array(buf);
    if (onStep) onStep({ phase: 'verify', pct: 0 });
    const hex = await sha256Hex(bytes);
    if (info.digest && hex !== String(info.digest).toLowerCase()) {
      return { ok: false, error: '校验不一致，包被改过，已放弃' };
    }
    const entries = await readZip(buf);
    const pkg = entries.find(function (e) { return e.name === 'pickcat-notify/manifest.json'; });
    if (!pkg) return { ok: false, error: '包里没有 manifest.json' };
    let pkgVer = '';
    try {
      pkgVer = JSON.parse(new TextDecoder('utf-8').decode(pkg.data)).version || '';
    } catch (e) { return { ok: false, error: '包里 manifest.json 读不出来' }; }
    if (onStep) onStep({ phase: 'write', pct: 0, ver: pkgVer });
    const written = await writeDir(dir, entries, function (n) {
      if (onStep) onStep({ phase: 'write', pct: 0, ver: pkgVer, files: n });
    });
    /* 旧版本可能留了 updater/ 这类已废弃的目录，顺手清掉 */
    for (const junk of ['updater']) {
      try { await dir.removeEntry(junk, { recursive: true }); } catch (e) { }
    }
    return { ok: true, version: pkgVer, files: written, bytes: bytes.length };
  }

  async function forget() {
    await idbDel(KEY);
    return { ok: true };
  }

  window.NotifyInstaller = { saved: saved, pick: pick, install: install, forget: forget };
})();
