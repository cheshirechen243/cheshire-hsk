// 课程：课件钥匙、总结包的解锁、打包下载。
// 钥匙在 Firestore 的 courseKeys/<课号>（整课）和 courseKeys/<课号>-sum（总结），allow 里是可以读的班级。
(function () {
  const C = window.HSK_CONFIG, S = window.HSKStore;
  const b64 = s => { const r = atob(s), a = new Uint8Array(r.length); for (let i = 0; i < r.length; i++) a[i] = r.charCodeAt(i); return a; };
  const b64s = a => { let s = ''; for (let i = 0; i < a.length; i++) s += String.fromCharCode(a[i]); return btoa(s); };
  const fsdb = () => firebase.firestore();

  // 老师电脑上的课件主密钥 -> 这一课的钥匙
  async function derive(id) {
    let m = localStorage.getItem('cw_master');
    if (!m) { m = prompt('请粘贴「课件主密钥」（课件助手 → 发布 · 预热 里可以复制），这台电脑只需要一次'); if (!m) return null; m = m.trim(); }
    if (!/^[0-9a-f]{64}$/i.test(m)) throw new Error('课件主密钥不对');
    const k = await crypto.subtle.importKey('raw', new Uint8Array(m.match(/../g).map(x => parseInt(x, 16))), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    const sig = new Uint8Array(await crypto.subtle.sign('HMAC', k, new TextEncoder().encode('cw-course:' + id)));
    localStorage.setItem('cw_master', m);
    return b64s(sig);
  }
  // 老师：放钥匙，并让这个班可以读（add=false 是收回）
  async function setAccess(id, cls, add) {
    if (S.isDemo) { const k = await derive(id); if (k) localStorage.setItem('hsk3.demo.key.' + id, k); return !!k; }
    const F = firebase.firestore.FieldValue, ref = fsdb().collection('courseKeys').doc(id);
    if (!add) { await ref.set({ allow: F.arrayRemove(cls) }, { merge: true }); return true; }
    const k = await derive(id); if (!k) return false;
    await ref.set({ k, at: Date.now(), allow: F.arrayUnion(cls) }, { merge: true });
    return true;
  }
  async function readKey(id, isTeacher) {
    if (S.isDemo) return localStorage.getItem('hsk3.demo.key.' + id);
    if (isTeacher) return derive(id);
    const d = await fsdb().collection('courseKeys').doc(id).get();
    return d.exists ? d.data().k : null;
  }
  // 总结包：取回、解密，得到一个完整的网页（文字）
  async function summaryHtml(courseId, isTeacher) {
    let key = null; try { key = await readKey(courseId + '-sum', isTeacher); } catch (e) { key = null; }
    if (!key) throw new Error('这一课的总结还没有发给你们班 · Cô chưa gửi phần tổng kết của bài này');
    const r = await fetch(S.root + 'courses/' + courseId + '/sum.enc?v=' + Date.now(), { cache: 'no-store' });
    if (!r.ok) throw new Error('这一课还没有总结文件（' + r.status + '）');
    const buf = new Uint8Array(await r.arrayBuffer());
    const k = await crypto.subtle.importKey('raw', b64(key), 'AES-GCM', false, ['decrypt']);
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: buf.subarray(0, 12) }, k, buf.subarray(12));
    return new TextDecoder().decode(await new Response(new Blob([pt]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
  }

  // 把这台设备上记住的自评打勾写进总结文件（下载 / 打包时带上）
  function withSaved(html, id) {
    let v = null; try { v = localStorage.getItem('cwsum:' + id); if (v) JSON.parse(v); } catch (e) { v = null; }
    return v ? html.replace('<script type="application/json" id="saved">null</script>', () => '<script type="application/json" id="saved">' + v.replace(/</g, '\\u003c') + '</script>') : html;
  }

  // 只存不压的 zip（几个 html 打成一个文件下载）
  const CRC = (() => { const t = []; for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  const crc32 = a => { let c = 0xffffffff; for (let i = 0; i < a.length; i++) c = CRC[(c ^ a[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  function zip(files) {          // [{name, text}]
    const enc = new TextEncoder(), parts = [], dir = []; let off = 0;
    const head = (len, fill) => { const a = new Uint8Array(len), v = new DataView(a.buffer); fill(v); return a; };
    for (const f of files) {
      const name = enc.encode(f.name), data = enc.encode(f.text), crc = crc32(data);
      const local = head(30, v => { v.setUint32(0, 0x04034b50, true); v.setUint16(4, 20, true); v.setUint16(6, 0x800, true); v.setUint16(12, 0x21, true); v.setUint32(14, crc, true); v.setUint32(18, data.length, true); v.setUint32(22, data.length, true); v.setUint16(26, name.length, true); });
      parts.push(local, name, data);
      dir.push(head(46, v => { v.setUint32(0, 0x02014b50, true); v.setUint16(4, 20, true); v.setUint16(6, 20, true); v.setUint16(8, 0x800, true); v.setUint16(14, 0x21, true); v.setUint32(16, crc, true); v.setUint32(20, data.length, true); v.setUint32(24, data.length, true); v.setUint16(28, name.length, true); v.setUint32(42, off, true); }), name);
      off += local.length + name.length + data.length;
    }
    const size = dir.reduce((n, a) => n + a.length, 0);
    const end = head(22, v => { v.setUint32(0, 0x06054b50, true); v.setUint16(8, files.length, true); v.setUint16(10, files.length, true); v.setUint32(12, size, true); v.setUint32(16, off, true); });
    return new Blob([...parts, ...dir, end], { type: 'application/zip' });
  }
  const save = (blob, name) => { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name.replace(/[\\/:*?"<>|]/g, '_'); document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); };
  const courses = async () => { try { const r = await fetch(S.root + 'courses/index.json?v=' + Date.now(), { cache: 'no-store' }); if (r.ok) return (await r.json()).courses || []; } catch (e) { /* none yet */ } return []; };
  const levelOf = c => /^PY-/.test(c.id || c.courseId || '') ? '入门 Ngữ âm' : c.level || ({ I: 'HSK1', II: 'HSK2', III: 'HSK3' }[(/^([IV]+)-/.exec(c.id || '') || [])[1]] || 'HSK3');
  // 卡片上的课号：入门（拼音）课只写数字，不写 PY
  const codeOf = id => String(id || '').replace(/^PY-/, '');
  const levelName = lv => ({ HSK1: '一级', HSK2: '二级', HSK3: '三级', '入门 Ngữ âm': '入门' }[lv] || lv);
  window.HSKCourse = { setAccess, withSaved, summaryHtml, zip, save, courses, levelOf, codeOf, levelName };
})();
