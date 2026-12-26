// 班级进度：每个班一份上课日期记录。老师可增删改，学生只看自己在过的班。
(function () {
  const S = window.HSKStore;
  const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const toast = t => { const d = el('div', 'toast', t); document.body.appendChild(d); setTimeout(() => d.remove(), 2200); };
  const uid = () => Math.random().toString(36).slice(2, 9);
  const today = d => { d = d || new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  const show = d => d.split('-').reverse().join('-');                       // 存 2026-12-25，显示 25-12-2026
  const sorted = p => [...(p.records || [])].sort((a, b) => a.date.localeCompare(b.date));
  const btn = (cls, text, fn) => { const b = el('button', cls, text); b.type = 'button'; b.onclick = fn; return b; };
  const dateInput = v => { const i = el('input'); i.type = 'date'; i.value = v || today(); return i; };

  // 一段文字里的日期：25-12-2026、25/12/2026、2026-12-25 都认
  function parseDates(text) {
    const out = [];
    (String(text).match(/\d{1,4}[-/.]\d{1,2}[-/.]\d{1,4}/g) || []).forEach(x => {
      let [a, b, c] = x.split(/[-/.]/).map(Number); if (a > 31) [a, c] = [c, a];   // 现在是 日, 月, 年
      const d = new Date(c, b - 1, a);
      if (c > 2000 && d.getMonth() === b - 1 && d.getDate() === a) out.push(today(d));
    });
    return out;
  }

  async function addRecords(cls, dates) {
    const p = (await S.syncProgress()).find(x => x.cls === cls); if (!p) throw new Error('找不到班级 ' + cls);
    p.records = (p.records || []).concat(dates.map(date => ({ id: uid(), date })));
    await S.putAssignment(p);
  }

  // ---------- 下课时的弹窗 ----------
  function ask(cls, date, done) {
    const ov = el('div', 'modal-ov'), m = el('div', 'modal'); ov.appendChild(m);
    m.innerHTML = `<div class="modal-h"><b>记录这次课堂吗？</b></div><p class="hint">班级 <b>${esc(cls)}</b>，记到这个班的进度里。</p><p class="hint pg-dup"></p>`;
    const d = dateInput(date); m.appendChild(d);
    const dup = async () => { const p = (await S.listProgress()).find(x => x.cls === cls); const n = p ? (p.records || []).filter(r => r.date === d.value).length : 0; m.querySelector('.pg-dup').textContent = n ? '⚠️ 这一天已经记过 ' + n + ' 次' : ''; };
    d.onchange = dup; dup();
    const f = el('div', 'modal-f'); m.appendChild(f);
    const close = () => { ov.remove(); done && done(); };
    f.append(btn('btn ghost', '不记录', close), btn('btn', '记录', async () => { try { await addRecords(cls, [d.value || today()]); toast('已记录 ✓'); close(); document.dispatchEvent(new Event('progress-changed')); } catch (e) { toast('记录失败：' + e.message); } }));
    document.body.appendChild(ov);
  }

  // 老师页一直盯着课堂：结束了（老师页或讲者视图里点的都算）就问一次
  async function watchLive() {
    if (S.isDemo || !window.HSKLive) return;
    const db = await window.HSKLive.db(); const queue = []; const seen = new Set(); let busy = false;
    const next = () => {
      if (busy || !queue.length) return; busy = true;
      const se = queue.shift();
      ask(se.cls, today(new Date(se.createdAt)), () => { db.collection('live').doc(se.code).update({ logged: true }).catch(() => { }); busy = false; next(); });
    };
    db.collection('live').where('open', '==', false).onSnapshot(q => {
      q.docs.map(d => d.data()).forEach(se => {
        if (se.logged || seen.has(se.code) || !se.cls || Date.now() - new Date(se.createdAt) > 2 * 864e5) return;
        seen.add(se.code); queue.push(se);
      });
      next();
    });
  }

  // ---------- 列表 ----------
  const ICONS = ['🌻', '🦋', '🐧', '🌈', '🌸', '🍀', '🐳', '🍓', '🐰', '⭐'];
  const iconOf = (p, all) => p.icon || ICONS[[...all].sort((x, y) => String(x.code).localeCompare(String(y.code))).indexOf(p) % ICONS.length];
  const zhDate = v => { const [y, m, d] = v.split('-').map(Number); return y + '年' + m + '月' + d + '日'; };

  // 整条都能点的日期框，显示成“2026年12月25日”
  function dateBox(v) {
    const box = el('label', 'pg-datebox', '<span>📅</span><b></b>'), i = dateInput(v); box.appendChild(i);
    const paint = () => { box.querySelector('b').textContent = zhDate(i.value || today()); };
    i.onchange = paint; paint();
    box.onclick = () => { try { i.showPicker(); } catch (e) { i.focus(); } };
    box.input = i; return box;
  }

  function list(p, edit, redraw) {
    const box = el('div', 'pg-list');
    const rows = sorted(p);
    if (!rows.length) box.appendChild(el('p', 'pg-empty', '还没有记录 · Chưa có buổi học nào'));
    rows.forEach((r, i) => {
      const row = el('div', 'pg-row', `<span class="pg-no">${i + 1}.</span><span class="pg-date">${show(r.date)}</span>`); box.appendChild(row);
      if (!edit) return;
      const save = async () => { await S.putAssignment(p); redraw(); };
      const ed = btn('pg-ic', '✎', () => { const i2 = dateInput(r.date); row.querySelector('.pg-date').replaceChildren(i2); ed.replaceWith(btn('pg-add pg-small', '保存', async () => { if (i2.value) r.date = i2.value; await save(); })); });
      const del = btn('pg-ic', '✕', async () => { if (!confirm('删除 ' + show(r.date) + ' 这条记录？')) return; p.records = p.records.filter(x => x.id !== r.id); await save(); });
      ed.title = '修改日期'; del.title = '删除'; row.append(ed, del);
    });
    return box;
  }

  // ✎ 班级设置：班名、图标、是否毕业
  function settings(p, all, redraw) {
    const ov = el('div', 'modal-ov'), m = el('div', 'modal'); ov.appendChild(m);
    m.innerHTML = '<div class="modal-h"><b>班级设置</b></div><p class="hint">改班名时，学生名单和已布置的作业一起改；填一个已有的班名就是合并。</p>';
    const name = el('input'); name.type = 'text'; name.value = p.cls || p.name; name.style.width = '100%'; m.appendChild(name);
    let icon = iconOf(p, all);
    const pick = el('div', 'pg-icons'); m.appendChild(pick);
    ICONS.forEach(c => { const x = btn(c === icon ? 'on' : '', c, () => { icon = c; [...pick.children].forEach(y => y.classList.toggle('on', y === x)); }); pick.appendChild(x); });
    const lab = el('label', 'pg-hide'), ck = el('input'); ck.type = 'checkbox'; ck.checked = !!p.done; lab.append(ck, ' 这个班已经毕业'); m.appendChild(lab);
    const f = el('div', 'modal-f'); m.appendChild(f);
    f.append(btn('btn ghost', '取消', () => ov.remove()), btn('btn', '保存', async () => {
      const z = name.value.trim(); if (!z) return toast('班名不能为空');
      const rename = p.cls && z !== p.cls;
      if (rename && all.some(x => x.cls === z) && !confirm(`把 ${p.cls} 班并入 ${z} 班？`)) return;
      p.icon = icon; p.done = ck.checked; if (!p.cls) p.name = z;
      await S.putAssignment(p);
      if (rename) await S.renameClass(p.cls, z);
      ov.remove(); toast('已保存 ✓'); redraw();
    }));
    document.body.appendChild(ov);
  }

  async function board(box, user) {
    const edit = user.role === 'teacher' && box.dataset.edit === '1';
    const wrap = el('div', 'pg'); box.appendChild(wrap);
    let cur = null, hide = localStorage.getItem('hsk3.pgHide') === '1';
    const draw = async () => {
      let all;
      try { all = edit ? await S.syncProgress() : user.role === 'teacher' ? await S.listProgress() : await S.myProgress(); }
      catch (e) { wrap.innerHTML = '<h2>📈 班级进度</h2><p class="pg-empty">读取失败，请刷新再试。</p>'; return; }
      const mine = p => String(p.cls || '').toLowerCase() === String(user.cls || '').toLowerCase();
      all.sort((a, b) => (user.role === 'student' ? mine(b) - mine(a) : !!a.done - !!b.done) || String(a.name).localeCompare(String(b.name)));
      const shown = all.filter(p => !(edit && hide && p.done));
      wrap.innerHTML = '';
      const title = el('div', 'pg-title', '<h2>📈 班级进度</h2>'); wrap.appendChild(title);
      if (edit && all.some(p => p.done)) {
        const lab = el('label', 'pg-hide'), ck = el('input'); ck.type = 'checkbox'; ck.checked = hide;
        ck.onchange = () => { hide = ck.checked; localStorage.setItem('hsk3.pgHide', hide ? '1' : ''); draw(); };
        lab.append(ck, ' 隐藏已毕业'); title.appendChild(lab);
      }
      if (!shown.length) { wrap.appendChild(el('div', 'pg-panel', '<p class="pg-empty">还没有班级记录 · Chưa có dữ liệu</p>')); return; }
      const p = shown.find(x => x.code === cur) || shown[0]; cur = p.code;
      const label = x => iconOf(x, all) + ' ' + esc(x.name);
      const tabs = el('div', 'pg-tabs'); wrap.appendChild(tabs);
      shown.forEach(x => tabs.appendChild(btn('pg-tab' + (x === p ? ' on' : ''), label(x) + (x.done ? ' 🎓' : '') + (user.role === 'student' && !mine(x) ? ' <small>以前</small>' : ''), () => { cur = x.code; draw(); })));
      const panel = el('div', 'pg-panel'); wrap.appendChild(panel);
      const head = el('div', 'pg-head', `<b>${label(p)}</b><span class="pg-count">已学 ${(p.records || []).length} 次</span>`); panel.appendChild(head);
      if (edit) {
        const ed = btn('pg-ic', '✎', () => settings(p, all, draw));
        const del = btn('pg-ic pg-x', '✕', async () => { if (!confirm(`删除“${p.name}”的全部 ${(p.records || []).length} 条上课记录？删了不能恢复。`)) return; await S.removeAssignment(p.code); cur = null; draw(); });
        ed.title = '班名 / 图标 / 毕业'; del.title = '删除这个班的全部记录'; head.append(ed, del);
        const add = el('div', 'pg-addrow'), d = dateBox(); panel.appendChild(add);
        add.append(d, btn('pg-add', '＋ 记录', async () => { p.records = (p.records || []).concat({ id: uid(), date: d.input.value || today() }); await S.putAssignment(p); draw(); }));
      }
      const l = list(p, edit, draw); panel.appendChild(l); l.scrollTop = l.scrollHeight;
      if (edit) panel.appendChild(btn('pg-more', '批量添加以前的日期', () => {
        const t = prompt('把以前的上课日期贴进来，用空格或逗号隔开（如 04-08-2026 18-08-2026）'); if (!t) return;
        const ds = parseDates(t); if (!ds.length) return toast('没认出日期');
        if (!confirm(`认出 ${ds.length} 个日期，添加到 ${p.name}？`)) return;
        p.records = (p.records || []).concat(ds.map(date => ({ id: uid(), date }))); S.putAssignment(p).then(draw);
      }));
    };
    const onChange = () => { if (!wrap.isConnected) return document.removeEventListener('progress-changed', onChange); draw(); };
    document.addEventListener('progress-changed', onChange);
    await draw();
  }

  window.HSKProgress = { board, ask, watchLive, parseDates };
})();
