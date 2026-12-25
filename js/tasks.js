// 任务型作业（练写拍照 / 分段练读 / 链接任务）+ 老师“整课布置”
(function () {
  const el = (t, c, h) => { const e = document.createElement(t); if (c) e.className = c; if (h != null) e.innerHTML = h; return e; };
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const dur = d => d ? Math.floor(d / 60) + ':' + String(d % 60).padStart(2, '0') : '';
  const safeUrl = u => /^https:\/\//i.test(u || '') ? u : '';

  function zoom(src) { const ov = el('div', 'tk-zoom'); const im = el('img'); im.src = src; ov.appendChild(im); ov.onclick = () => ov.remove(); document.body.appendChild(ov); }
  document.addEventListener('click', e => { const t = e.target.closest && e.target.closest('img.tk-thumb'); if (t) zoom(t.src); });

  // 提交前上传照片（演示模式下照片直接留在提交记录里）
  async function uploadPhotos(S, lessonId, clean) {
    if (S.isDemo) return;
    for (const [fid, v] of Object.entries(clean)) {
      if (!v || !v.photos) continue;
      const refs = [];
      for (const p of v.photos) {
        p.uid = p.uid || Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-5);   // 重试时编号不变，不会传两份
        await S.uploadRecording(lessonId, fid, { data: p.data, mime: 'image/jpeg', dur: 0 }, p.uid);
        refs.push({ uid: p.uid });
      }
      clean[fid] = { photos: refs };
    }
  }
  // 把编号换回图片地址（老师批改、学生查看、打包时用）
  async function hydrate(S, sub) {
    const need = Object.values((sub && sub.answers) || {}).flatMap(v => (v && v.photos) || []).filter(p => !p.data);
    if (!need.length) return sub;
    let files = []; try { files = await S.listRecordings(sub.lessonId, sub.email); } catch (e) { console.error(e); }
    need.forEach(p => { const hit = files.find(f => f.uid === p.uid); if (hit) p.data = hit.url; });
    return sub;
  }

  // 手机照片动辄几 MB：长边缩到 1600，再降质量到约 150 KB
  async function shrink(file) {
    const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
    const c = el('canvas'); let side = 1600, q = .75, out;
    for (let i = 0; i < 6; i++) {
      const k = Math.min(1, side / Math.max(bmp.width, bmp.height));
      c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
      c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
      out = c.toDataURL('image/jpeg', q);
      if (out.length * .75 < 170 * 1024) break;
      side = Math.round(side * .85); q = Math.max(.5, q - .07);
    }
    return out;
  }

  // 学生照片一张一页：上面可以手写/打字批注，下面是这一张的点评
  function photoPages(root, photos, marks, notes, readOnly) {
    photos.forEach((p, i) => {
      if (!p.data) { root.appendChild(el('p', 'hint', '第 ' + (i + 1) + ' 张照片已清理或没传上 · Ảnh không còn')); return; }
      const wrap = el('section', 'page-card'), page = el('div', 'page'), im = el('img');
      page.style.aspectRatio = '3/4'; im.onload = () => { page.style.aspectRatio = im.naturalWidth + '/' + im.naturalHeight; }; im.src = p.data; im.alt = 'ảnh ' + (i + 1); im.draggable = false;
      page.appendChild(im); wrap.append(page, el('div', 'page-no', (i + 1) + ' / ' + photos.length)); root.appendChild(wrap);
      HSKInk.attach(page, i + 1, marks, readOnly, () => {});
      if (!readOnly) { const ta = el('textarea', 'tk-note'); ta.placeholder = `第 ${i + 1} 张点评 · Nhận xét ảnh ${i + 1}`; ta.value = notes[i] || ''; ta.oninput = () => { notes[i] = ta.value; }; wrap.appendChild(ta); }
      else if (notes[i]) wrap.appendChild(el('div', 'tk-note', '💬 ' + esc(notes[i])));
    });
  }

  // 上次填过的链接：Blooket 和 Purpleculture 都按课记，不分班
  function lastLinks(asgs, lessonId, saved) {
    const kept = (saved || {})[lessonId] || {};
    const l = asgs.filter(a => a.lessonId === lessonId && a.links).sort((a, b) => (b.created || '').localeCompare(a.created || ''));
    const pick = (k, list) => { const a = list.find(x => x.links[k]); return a ? a.links[k] : ''; };
    return { blooket: kept.blooket || pick('blooket', l), purpleculture: kept.purpleculture || pick('purpleculture', l) };
  }

  function render(root, lesson, opts) {
    root.innerHTML = '';
    const answers = opts.answers || {}, locked = opts.mode !== 'fill', R = opts.results || {}, refs = {};
    // 说明文字放在页面最上面的标题框里（lesson.js）；只有练写把说明、按钮、照片、练字表合在一个框
    lesson.fields.forEach(f => {
      const card = el('div', 'card tk'); card.dataset.fid = f.id; root.appendChild(card);
      const res = R[f.id];
      card.appendChild(el('h3', null, esc(f.label || f.name) + (res && res.graded ? ` <span class="badge ok">${res.points}/${f.points}</span>` : res ? ' <span class="badge wait">待批改 Chờ chấm</span>' : '')));
      const set = v => { answers[f.id] = v; opts.onChange && opts.onChange(f.id, v); };
      if (f.type === 'photo') {
        const grid = el('div', 'tk-grid'), msg = el('div', 'hint'), row = el('div', 'tk-row');
        if (lesson.intro) card.appendChild(el('div', null, lesson.intro));
        if (lesson.download) { const a = el('a', 'btn blue', esc(lesson.download.label)); a.href = opts.base + '../../' + lesson.download.href; a.target = '_blank'; a.rel = 'noopener'; row.appendChild(a); }
        card.append(row);
        const list = () => (answers[f.id] && answers[f.id].photos) || [];
        const paint = () => {
          grid.innerHTML = '';
          list().forEach((p, i) => {
            const box = el('div', 'tk-ph'); const im = el('img', 'tk-thumb'); im.src = p.data; box.appendChild(im);
            if (!locked) { const x = el('button', null, '✕'); x.type = 'button'; x.title = 'Xoá · 删除'; x.onclick = () => { const l = list().slice(); l.splice(i, 1); set(l.length ? { photos: l } : ''); paint(); }; box.appendChild(x); }
            grid.appendChild(box);
          });
          if (!locked) msg.textContent = `${list().length}/${f.max || 8} ảnh · 张`;
          if (locked && !list().length) grid.appendChild(el('i', null, '(没有照片 · không có ảnh)'));
        };
        if (!locked) {
          const lab = el('label', 'btn tk-add', '📷 Chụp / chọn ảnh · 拍照或选图'); const inp = el('input'); inp.type = 'file'; inp.accept = 'image/*'; inp.multiple = true; inp.hidden = true; lab.appendChild(inp);
          inp.onchange = async () => {
            const room = (f.max || 8) - list().length, files = [...inp.files].slice(0, Math.max(0, room)); const add = [];
            for (let i = 0; i < files.length; i++) { msg.textContent = `Đang xử lý ảnh · 正在压缩 ${i + 1}/${files.length}…`; try { add.push({ data: await shrink(files[i]) }); } catch (e) { alert('这张图打不开，请换 JPG/PNG · Không đọc được ảnh: ' + files[i].name); } }
            if (add.length) set({ photos: list().concat(add) });
            inp.value = ''; paint();
          };
          row.appendChild(lab); card.append(msg);
        }
        // 批改后：照片放大成一页一页，带老师的批注和每张点评
        if (locked && res && res.graded && list().length) photoPages(card, list(), opts.marks || {}, opts.notes || [], true);
        else card.append(grid);
        const due = opts.asg && opts.asg.due;
        if (due && !locked) card.appendChild(el('div', 'asgline', `⏰ Hạn nộp · 截止 <b>${esc(due)}</b>`));
        paint();
      } else if (f.type === 'record') {
        card.appendChild(el('div', 'tk-read', esc(f.text)));
        const btn = el('button', 'btn tk-rec'); btn.type = 'button'; const play = el('div'); card.append(btn, play);
        const paint = () => {
          const rc = answers[f.id] && answers[f.id].rec;
          btn.innerHTML = rc ? `✅ Đã ghi ${dur(rc.dur)} · Ghi lại 重录` : '🎤 Ghi âm · 点这里录音';
          btn.style.display = locked ? 'none' : '';
          play.innerHTML = rc && rc.data ? `<audio controls src="${rc.data}"></audio>` : (locked ? '<i>(没有录音 · chưa có bản ghi)</i>' : '');
        };
        btn.onclick = () => HSKRecorder.open({ label: f.label }, answers[f.id] && answers[f.id].rec, r => { set(r ? { rec: { data: r.data, mime: r.mime, dur: r.dur, name: r.name } } : ''); paint(); });
        paint();
      } else if (f.type === 'link') {
        const asg = opts.asg || {}; const url = safeUrl((asg.links && asg.links[f.key]) || f.url);
        if (asg.due) card.appendChild(el('div', 'asgline', `⏰ Hạn nộp · 截止 <b>${esc(asg.due)}</b>`));
        if (url) { const a = el('a', 'btn', '▶ Mở ' + esc(f.name) + ' · 打开'); a.href = url; a.target = '_blank'; a.rel = 'noopener'; card.appendChild(a); }
        else card.appendChild(el('p', 'hint', '老师还没放链接 · Cô chưa gửi link'));
        const lab = el('label', 'tk-done'); const cb = el('input'); cb.type = 'checkbox'; cb.checked = !!(answers[f.id] && answers[f.id].done); cb.disabled = locked;
        cb.onchange = () => set(cb.checked ? { done: true, at: new Date().toISOString() } : '');
        lab.append(cb, document.createTextNode(' Em đã làm xong · 我做完了（勾选后点右上角提交）')); card.appendChild(lab);
      }
      const cm = opts.comments && opts.comments[f.id];
      if (locked && cm) card.appendChild(el('div', 'tk-note', '💬 ' + esc(cm)));
      refs[f.id] = card;
    });
    // 练字表预览：和练习册、作业一样一页一页排
    if (!locked) (lesson.preview || []).forEach((src, i, all) => {
      const wrap = el('section', 'page-card'), page = el('div', 'page'), im = el('img');
      page.style.aspectRatio = '1000/1393'; im.src = opts.base + '../../' + src; im.alt = 'page ' + (i + 1); im.draggable = false;
      page.appendChild(im); wrap.append(page, el('div', 'page-no', (i + 1) + ' / ' + all.length)); root.appendChild(wrap);
    });
    const linkOf = x => safeUrl((opts.asg && opts.asg.links && opts.asg.links[x.name.toLowerCase()]) || x.url);
    const self = (lesson.selfStudy || []).filter(linkOf);
    if (self.length) {
      const card = el('div', 'card tk', '<h3>📚 Tự ôn thêm · 自行复习</h3><p class="tk-sub">Tự ôn tập (không giới hạn thời gian) ▪ 自行复习（不用提交）</p>');
      self.forEach(x => { const a = el('a', 'btn tk-white', '▶ Mở ' + esc(x.name) + ' · 打开'); a.href = linkOf(x); a.target = '_blank'; a.rel = 'noopener'; card.appendChild(a); });
      root.appendChild(card);
    }
    return refs;
  }

  function answerHtml(v) {
    if (v.photos) return '<div class="tk-grid">' + v.photos.map(p => `<img class="tk-thumb" src="${p.data}">`).join('') + '</div>';
    return '✅ 学生勾选了“做完了”' + (v.at ? ' <span class="vi">' + new Date(v.at).toLocaleString() + '</span>' : '');
  }

  // 老师：一次把一课的全部任务布置给一个班
  async function unitCard(body, before, { S, $, esc, toast, classes, code, redraw }) {
    const units = HSKNotify.units(await S.listLessons());
    const card = $('div', 'card'); body.insertBefore(card, before);
    card.innerHTML = '<h2>🗂 整课布置 · Giao cả bài</h2><p class="hint">选一课和一个班，这一课的所有作业一次发给这个班；下一个班直接再选一次。学生会收到“有新作业”的通知。</p>';
    const row = $('div', 'row-ctl'); card.appendChild(row);
    const us = $('select'); us.innerHTML = units.map(u => `<option value="${u.id}">${u.id} ${esc(u.title)}（${u.tasks.length} 项）</option>`).join('');
    const cs = $('select'); cs.innerHTML = classes.map(c => `<option>${esc(c)}</option>`).join('') || '<option value="">全部班级</option>';
    const due = $('input'); due.type = 'date';
    const go = $('button', 'btn', '一键布置');
    row.append(us, cs, $('span', 'vi', '截止:'), due, go);
    const list = $('div', 'hint'); const bl = $('input'); bl.type = 'url'; bl.placeholder = '本次的 Blooket 作业链接（https://play.blooket.com/…）'; bl.style.cssText = 'width:100%;margin-top:8px';
    const pc = $('input'); pc.type = 'url'; pc.placeholder = '本课的 Purpleculture 自行复习链接（https://…，留空用默认）'; pc.style.cssText = bl.style.cssText;
    card.append(bl, pc, list);
    const show = () => { const u = units.find(x => x.id === us.value); list.innerHTML = '包含：' + u.tasks.map(t => esc(t.name)).join('　|　'); bl.style.display = pc.style.display = u.tasks.some(t => /^VC-/.test(t.lesson)) ? '' : 'none'; };
    const prefill = async () => {
      const u = units.find(x => x.id === us.value), g = u.tasks.find(t => /^VC-/.test(t.lesson)); if (!g) return;
      const last = lastLinks(await S.listAssignments(), g.lesson, await S.getLinks().catch(() => ({}))); bl.value = last.blooket; pc.value = last.purpleculture;
    };
    us.onchange = () => { show(); prefill(); }; cs.onchange = prefill; show(); prefill();
    go.onclick = async () => {
      const u = units.find(x => x.id === us.value), links = {};
      for (const [k, v] of [['blooket', bl.value.trim()], ['purpleculture', pc.value.trim()]]) { if (!v) continue; if (!/^https:\/\//i.test(v)) return toast('链接要以 https:// 开头'); links[k] = v; }
      const have = (await S.listAssignments()).filter(a => a.unit === u.id && a.cls === cs.value);
      if (have.length && !confirm(`${cs.value} 班已经布置过 ${u.id}，还要再发一次吗？`)) return;
      for (const t of u.tasks) {
        const a = { code: code(), lessonId: t.lesson, cls: cs.value, due: due.value || '', open: true, created: new Date().toISOString(), unit: u.id };
        if (/^VC-/.test(t.lesson) && Object.keys(links).length) a.links = links;
        await S.saveAssignment(a);
      }
      toast(`已布置 ${u.tasks.length} 项给 ${cs.value}`); redraw();
    };
  }

  window.HSKTasks = { render, answerHtml, unitCard, photoPages, lastLinks, uploadPhotos, hydrate };
})();
