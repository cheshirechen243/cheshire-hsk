HSKShell.boot({ need: 'teacher' }, async (user, main) => {
  const S = HSKStore, $ = HSKShell.$, G = HSKGrade;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const toast = t => { const d = $('div', 'toast', t); document.body.appendChild(d); setTimeout(() => d.remove(), 2200); };

  window.addEventListener('unhandledrejection', e => toast('出错了:' + ((e.reason && e.reason.message) || e.reason)));
  const extra = $('span'); const a1 = $('a', 'btn ghost sm', '学生页面 Trang học sinh'); a1.href = 'index.html'; extra.appendChild(a1);
  main.appendChild(HSKShell.topline(user, extra));

  const tabs = $('div', 'tabs'); const body = $('div'); main.appendChild(tabs); main.appendChild(body);
  const T = { subs: '作业批改', assign: '布置作业 / 班级链接', students: '学生名单', edit: '题目编辑器', live: '📖 课程' };
  // 顶部只选等级（默认全部）；作业类型在各页里选
  const courseOf = l => (l && l.course) || 'HSK3';
  const TYPES = ['练读', '练习', '练习册', '练写', '复习词汇'];
  const typeOf = l => !l ? '' : l.task ? l.taskName : l.hw ? '练习' : '练习册';
  const typeOpts = all => (all ? '<option value="">全部类型</option>' : '') + TYPES.map(t => `<option>${t}</option>`).join('');
  let curTab = 'subs', curLevel = '';
  const show = k => { curTab = k; [...tabs.children].forEach(b => b.classList.toggle('on', b.dataset.k === k)); lvBar.style.display = (k === 'students' || k === 'live') ? 'none' : ''; ({ subs: viewSubs, assign: viewAssign, students: viewStudents, edit: viewEdit, live: () => HSKLiveTeacher(body, { S, $, esc, toast, user }) })[k](); };
  // a student's voice answer: Drive preview player for uploaded files (the teacher owns them), <audio> for local demo data
  const recPlayer = (rc, graded) => {
    const dur = rc.dur ? ` <span class="vi">${Math.floor(rc.dur / 60)}:${String(rc.dur % 60).padStart(2, '0')}</span>` : '';
    if (rc.id) return `🎤${dur}<br><iframe src="https://drive.google.com/file/d/${encodeURIComponent(rc.id)}/preview" style="width:100%;height:64px;border:2px solid var(--outline);border-radius:8px;background:#fff" allow="autoplay"></iframe><a href="https://drive.google.com/file/d/${encodeURIComponent(rc.id)}/view" target="_blank" rel="noopener" style="font-size:12px">在 Google Drive 打开 · Mở trong Drive</a>`;
    if (rc.url) return `🎤${dur}<br><audio controls src="${rc.url}" style="width:100%"></audio>`;
    if (rc.data) return `🎤${dur}<br><audio controls src="${rc.data}" style="width:100%"></audio>`;
    return rc.pending ? (graded ? '<i>🎤 录音已清理(空间不足时自动清理最早的已批改录音)· đã dọn bản ghi cũ</i>' : '<i>🎤 录音还没传上来(学生可能还在上传,或离开了页面)· chưa có bản ghi</i>') : '<i>(录音丢失)</i>';
  };  // lessons grouped by course (HSK1 / HSK3) for the drop-downs
  const lessonOpts = type => lessons.filter(l => l.open && (!curLevel || courseOf(l) === curLevel) && (!type || typeOf(l) === type))
    .sort((a, b) => courseOf(a).localeCompare(courseOf(b)) || (a.no || 99) - (b.no || 99))
    .map(l => `<option value="${l.id}">${courseOf(l)} · ${l.label ? l.label : '第' + l.no + '课'} ${esc(l.title)}${type ? '' : ' · ' + typeOf(l)}</option>`).join('');
  const classesOf = list => [...new Set(list.map(s => (s.cls || '').trim()).filter(Boolean))].sort();
  try { await S.migrate(); await S.syncProgress(); } catch (e) { toast('旧作业记到学生账号时出错:' + e.message); }
  HSKProgress.watchLive().catch(() => { });
  Object.entries(T).forEach(([k, v]) => { const b = $('button', 'tab', v); b.dataset.k = k; b.onclick = () => show(k); tabs.appendChild(b); });

  const lessons = await S.listLessons().catch(() => []);
  const lessonMap = Object.fromEntries(lessons.map(l => [l.id, l]));
  const inLevel = id => !curLevel || courseOf(lessonMap[id]) === curLevel;
  const lvBar = $('div', 'lvbar');
  const drawLv = () => {
    lvBar.innerHTML = '<span>等级 · Cấp độ</span>';
    [''].concat([...new Set(lessons.filter(l => l.open).map(courseOf))].sort(lvOrder)).forEach(lv => {
      const b = $('button', 'lvbtn' + (lv === curLevel ? ' on' : ''), lv || '全部 Tất cả'); b.type = 'button'; b.onclick = () => { curLevel = lv; drawLv(); show(curTab); }; lvBar.appendChild(b);
    });
  };
  drawLv();
  main.insertBefore(lvBar, tabs);
  const cache = {};   // lesson+key cache
  const getLK = async id => cache[id] || (cache[id] = { lesson: await S.loadLesson(id), key: await S.loadKey(id).catch(() => ({})) });

  // =====================================================  submissions list
  async function viewSubs() {
    body.innerHTML = ''; const card = $('div', 'card'); body.appendChild(card);
    card.innerHTML = '<h2>学生提交 · Bài nộp</h2><p class="hint">布置过的作业,<b>全班每个学生一行</b>:还没交的显示「未提交」,交了就能点进去批改。<br><span class="vi">Mỗi học sinh một dòng: chưa nộp hiện “Chưa nộp”, đã nộp bấm vào để chấm.</span></p>';
    const ctl = $('div', 'row-ctl'); card.appendChild(ctl);
    const sel = $('select'); sel.innerHTML = '<option value="">全部课 Tất cả</option>' + lessonOpts();
    const st = $('select'); st.innerHTML = '<option value="">全部状态</option><option value="none">未提交</option><option value="todo">待批改</option><option value="done">已批改</option>';
    const q = $('input'); q.type = 'text'; q.placeholder = '搜索姓名/邮箱';
    const cl = $('select'); cl.innerHTML = '<option value="">全部班级</option>';
    const csv = $('button', 'btn ghost sm', '导出 CSV'); const rf = $('button', 'btn ghost sm', '刷新');
    const ty = $('select'); ty.innerHTML = typeOpts(true);
    ctl.append(sel, cl, st, ty);
    const ctl2 = $('div', 'row-ctl'); ctl2.append(q, rf, csv); card.appendChild(ctl2);
    ty.onchange = () => { sel.innerHTML = '<option value="">全部课 Tất cả</option>' + lessonOpts(ty.value); draw(); };
    const sum = $('div', 'hint'); card.appendChild(sum);
    const wrap = $('div'); wrap.style.overflowX = 'auto'; card.appendChild(wrap);
    let rows = [];
    const statusOf = r => r._pending ? 'none' : (r.graded ? 'done' : 'todo');
    const load = async () => {
      wrap.textContent = '加载中…';
      const [subs, students, asgs] = await Promise.all([S.listSubmissions(), S.listStudents().catch(() => []), S.listAssignments().catch(() => [])]);
      rows = subs.filter(r => inLevel(r.lessonId));
      // every student of an assigned class gets a row for that lesson, even before handing in
      const seen = new Set(rows.map(r => r.lessonId + '|' + r.email));
      asgs.filter(a => inLevel(a.lessonId)).forEach(a => students.filter(s => S.inRoster(s, a)).forEach(s => {
        const k = a.lessonId + '|' + s.email; if (seen.has(k)) return; seen.add(k);
        rows.push({ _pending: true, lessonId: a.lessonId, lessonNo: (lessonMap[a.lessonId] || {}).no, email: s.email, name: s.name || s.email, cls: s.cls || '', asg: a.code, due: a.due });
      }));
      const keepC = cl.value; cl.innerHTML = '<option value="">全部班级</option>' + classesOf(rows).map(c => `<option>${esc(c)}</option>`).join(''); cl.value = keepC;
      for (const id of new Set(rows.filter(r => !r._pending).map(r => r.lessonId))) await getLK(id).catch(() => { });
      rows.forEach(r => { if (r._pending) return; const lk = cache[r.lessonId]; r._res = lk ? G.gradeAll(lk.lesson, r, lk.key) : null; });
      draw();
    };
    const filtered = () => rows.filter(r => (!ty.value || typeOf(lessonMap[r.lessonId]) === ty.value) && (!sel.value || r.lessonId === sel.value) && (!cl.value || (r.cls || '') === cl.value) && (!st.value || statusOf(r) === st.value) && (!q.value || (r.name + r.email).toLowerCase().includes(q.value.toLowerCase())))
      .sort((a, b) => (!!a._pending - !!b._pending) || (a._pending ? ((a.cls || '').localeCompare(b.cls || '') || String(a.name).localeCompare(String(b.name))) : (b.submittedAt || '').localeCompare(a.submittedAt || '')));
    const draw = () => {
      const f = filtered();
      const cnt = { none: 0, todo: 0, done: 0 }; f.forEach(r => cnt[statusOf(r)]++);
      sum.innerHTML = f.length ? `共 ${f.length} 人 · <b>未提交 ${cnt.none}</b> · 待批改 ${cnt.todo} · 已批改 ${cnt.done}` : '';
      if (!f.length) { wrap.innerHTML = '<p class="hint">还没有内容。先到「学生名单」登记学生,再在「布置作业」生成班级链接。</p>'; return; }
      const t = $('table', 'tbl'); t.innerHTML = '<tr><th>学生</th><th>班级</th><th>课 · 类型</th><th>提交时间</th><th title="没批改完显示自动分；批改完显示最终成绩">分数</th><th>待批改</th><th>状态</th></tr>';
      f.forEach(r => {
        const tr = $('tr', r._pending ? 'row pend' : 'row');
        const who = `<td><b>${esc(r.name)}</b><br><span class="vi">${esc(r.email)}</span></td><td>${esc(r.cls || '-')}</td><td><b>${courseOf(lessonMap[r.lessonId])} · ${(lessonMap[r.lessonId] || {}).no || r.lessonNo}</b><br><span class="vi">${typeOf(lessonMap[r.lessonId])}</span></td>`;
        if (r._pending) {
          const over = r.due && Date.now() > new Date(r.due + 'T23:59:59').getTime();
          tr.innerHTML = who + `<td>${r.due ? '截止 ' + esc(r.due) : '-'}</td><td>-</td><td>-</td><td><span class="badge todo" style="position:static">未提交</span>${over ? ' <span class="badge" style="position:static;background:#FFE3E3">已过期</span>' : ''}</td>`;
        } else {
          const x = r._res;
          const d = new Date(r.submittedAt), tm = `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
          tr.innerHTML = who + `<td>${tm}${r.late ? ' <span class="badge wait" style="position:static">迟交</span>' : ''}</td><td>${r.graded && r.finalMax ? '<b>' + r.finalScore + '/' + r.finalMax + ' · ' + G.pct(r.finalScore, r.finalMax) + '</b> <span class="vi">最终</span>' : (x && x.autoMax ? '<span class="vi">自动</span> ' + x.auto + '/' + x.autoMax + ' · ' + G.pct(x.auto, x.autoMax) : '-')}</td><td>${r.graded ? '0 题' : (x ? x.pending + ' 题' : '-')}</td><td><span class="badge ${r.graded ? 'ok' : 'wait'}" style="position:static">${r.graded ? '已批改' : '待批改'}</span></td>`;
          tr.onclick = () => grade(r);
          const lk = cache[r.lessonId], lf = lk && lk.lesson.fields;
          if (lf && lf.length === 1 && lf[0].type === 'link') quickScore(tr, r, lf[0], load);
        }
        t.appendChild(tr);
      });
      wrap.innerHTML = ''; wrap.appendChild(t);
    };
    [sel, cl, st].forEach(x => x.onchange = draw); q.oninput = draw; rf.onclick = load;
    toolsCard(body);
    csv.onclick = () => {
      const lines = [['姓名', '邮箱', '班级', '课', '提交时间', '自动分', '手动分', '总分', '满分', '百分比', '状态', '评语']];
      filtered().forEach(r => {
        if (r._pending) { lines.push([r.name, r.email, r.cls || '', r.lessonNo, '', '', '', '', '', '', '未提交', '']); return; }
        const x = r._res || {}; const s = r.graded ? r.finalScore : x.total, m = r.graded ? r.finalMax : x.max;
        lines.push([r.name, r.email, r.cls || '', r.lessonNo, r.submittedAt, x.auto, x.manual, s, m, G.pct(s, m), r.graded ? '已批改' : '待批改', r.comment || '']);
      });
      const blob = new Blob(['\ufeff' + lines.map(l => l.map(c => '"' + String(c ?? '').replace(/"/g, '""') + '"').join(',')).join('\n')], { type: 'text/csv' });
      const a = $('a'); a.href = URL.createObjectURL(blob); a.download = 'hsk3-scores.csv'; a.click();
    };
    load();
  }
  // 复习词汇这类只要一个总分：直接在列表里填，不用点进去
  function quickScore(tr, r, field, after) {
    const td = tr.children[4]; td.innerHTML = ''; td.onclick = e => e.stopPropagation();
    const n = $('input', 'inl qs'); n.type = 'number'; n.min = 0; n.max = field.points; n.step = 0.5; n.value = r.graded ? r.finalScore : ''; n.placeholder = '总分';
    const b = $('button', 'btn sm', '打分'); b.type = 'button';
    const save = async () => {
      if (n.value === '') return toast('先填分数');
      const v = Math.max(0, Math.min(field.points, Number(n.value)));
      await S.saveGrade(r.lessonId, r.email, { manual: { [field.id]: v }, comments: {}, comment: r.comment || '', graded: true, finalScore: v, finalMax: field.points });
      toast('已打分 ✓ ' + r.name); after();
    };
    b.onclick = save; n.onkeydown = e => { if (e.key === 'Enter') save(); };
    td.append(n, ' / ' + field.points + ' ', b);
  }

  // =====================================================  pack a student's / class's work into one .html file; recording space + clean-up
  const MB = 1024 * 1024;
  const limitMB = () => { try { return Math.max(100, Number(localStorage.getItem('hsk3.recLimitMB')) || 750); } catch (e) { return 750; } };
  // remove the OLDEST graded recordings until the total is under `targetBytes`; never touches work that is not graded yet
  async function cleanRecordings(targetBytes) {
    const metas = await S.listRecMeta(); let total = metas.reduce((n, m) => n + (m.size || 0), 0);
    if (total <= targetBytes) return { freed: 0, count: 0, total };
    const subs = await S.listSubmissions(); const bySub = Object.fromEntries(subs.map(s => [s.lessonId + '__' + s.email, s]));
    const eligible = metas.map(m => ({ m, s: bySub[m.lessonId + '__' + m.email] })).filter(x => x.s && x.s.graded)
      .sort((a, b) => String(a.s.gradedAt || a.s.submittedAt || '').localeCompare(String(b.s.gradedAt || b.s.submittedAt || '')));
    let freed = 0, count = 0;
    for (const x of eligible) { if (total <= targetBytes) break; await S.deleteRecording(x.m); total -= x.m.size || 0; freed += x.m.size || 0; count++; }
    return { freed, count, total };
  }
  async function autoClean() {
    if (S.isDemo || !S.listRecMeta) return;
    try {
      const lim = limitMB() * MB; const metas = await S.listRecMeta(); const total = metas.reduce((n, m) => n + (m.size || 0), 0);
      if (total > lim) { const r = await cleanRecordings(Math.floor(lim * 0.8)); if (r.count) toast(`录音/照片空间快满了,已自动清理 ${r.count} 个最早的已批改录音和照片(释放 ${(r.freed / MB).toFixed(0)} MB)`); }
    } catch (e) { }
  }
  autoClean();

  function toolsCard(parent) {
    const card = $('div', 'card'); parent.appendChild(card);
    card.innerHTML = '<h2>📦 打包作业 · Đóng gói bài làm</h2><p class="hint">把学生做过的作业(含批改、评语、录音)打包成<b>一个 html 文件</b>,双击就能离线打开,样子和成绩单邮件里点进去的详情一样。清理录音之前可以先打包留底。<br><span class="vi">Gói bài làm (kèm điểm, nhận xét, bản ghi âm) thành một file .html mở được ngoại tuyến.</span></p>';
    const row = $('div', 'row-ctl'); card.appendChild(row);
    const who = $('select'); who.innerHTML = '<option value="">选择学生或班级…</option>'; row.appendChild(who);
    const all = $('label', null, '<input type="checkbox"> 包含所有等级'); const emb = $('label', null, '<input type="checkbox" checked> 嵌入页面图片(离线可看,文件较大)'); row.append(all, emb);
    const go = $('button', 'btn', '生成并下载'); row.appendChild(go); const st = $('div', 'hint'); card.appendChild(st);
    let students = [];
    S.listStudents().then(list => {
      students = list.slice().sort((a, b) => String(a.cls || '').localeCompare(String(b.cls || '')) || String(a.name).localeCompare(String(b.name)));
      who.innerHTML = '<option value="">选择学生或班级…</option>' + classesOf(students).map(c => `<option value="c:${esc(c)}">👥 整班 · ${esc(c)}(一个文件)</option>`).join('') + students.map(s => `<option value="s:${esc(s.email)}">${esc(s.name || s.email)}${s.cls ? ' · ' + esc(s.cls) : ''}</option>`).join('');
    }).catch(() => { });
    go.onclick = async () => {
      if (!who.value) { st.textContent = '请先选择学生或班级'; return; }
      go.disabled = true;
      try {
        const [kind, val] = [who.value.slice(0, 1), who.value.slice(2)];
        const chosen = kind === 'c' ? students.filter(s => (s.cls || '') === val) : students.filter(s => s.email === val);
        const subs = await S.listSubmissions(); const includeAll = all.querySelector('input').checked;
        const rows = chosen.map(s => ({ student: { name: s.name || s.email, email: s.email, cls: s.cls }, subs: subs.filter(x => x.email === s.email && (includeAll || inLevel(x.lessonId))) })).filter(r => r.subs.length);
        if (!rows.length) { st.textContent = '这位(这个班)在当前等级下还没有提交的作业。'; go.disabled = false; return; }
        const label = kind === 'c' ? val : rows[0].student.name;
        const html = await HSKExport.build({ S, rows, getLK, lessonMap, embedImages: emb.querySelector('input').checked, title: `${label} · 作业 · Bài làm`, subtitle: `${label} · ${new Date().toLocaleDateString()}`, progress: t => { st.textContent = t; } });
        const blob = new Blob([html], { type: 'text/html' }); const a = $('a'); a.href = URL.createObjectURL(blob); a.download = `沉鱼汉语-${label.replace(/[\\/:*?"<>|]/g, '_')}-${new Date().toISOString().slice(0, 10)}.html`; a.click();
        st.textContent = `✅ 已生成(${(blob.size / MB).toFixed(1)} MB)· ${rows.length} 位学生 / ${rows.reduce((n, r) => n + r.subs.length, 0)} 份作业`;
      } catch (e) { st.textContent = '打包失败:' + e.message; }
      go.disabled = false;
    };

    if (S.isDemo || !S.listRecMeta) return;
    const sp = $('div', 'howto'); sp.style.marginTop = '14px'; card.appendChild(sp);
    sp.innerHTML = '<b>🧹 录音和照片空间 · Dung lượng bản ghi và ảnh</b><br>';
    const info = $('div'); const ctl = $('div', 'row-ctl'); sp.append(info, ctl);
    const lim = $('input'); lim.type = 'number'; lim.min = 100; lim.step = 50; lim.value = limitMB(); lim.style.width = '90px';
    const clr = $('button', 'btn ghost sm', '立即清理最早的已批改录音'); const rf = $('button', 'btn ghost sm', '刷新');
    ctl.append($('span', 'vi', '上限 MB:'), lim, rf, clr);
    const note = $('div', 'hint', '超过上限时,每次打开老师页会自动清理最早的<b>已批改</b>录音(清到上限的 80%),没批改的不会动。数据库免费空间一共 1024 MB(还要留给作业记录)。');
    sp.appendChild(note);
    const refresh = async () => {
      info.textContent = '统计中…';
      try { const m = await S.listRecMeta(); const t = m.reduce((n, x) => n + (x.size || 0), 0); info.innerHTML = `已用 <b>${(t / MB).toFixed(1)} MB</b>(${m.length} 个录音)/ 上限 ${limitMB()} MB`; } catch (e) { info.textContent = '读取失败:' + e.message; }
    };
    lim.onchange = () => { try { localStorage.setItem('hsk3.recLimitMB', String(lim.value)); } catch (e) { } refresh(); };
    rf.onclick = refresh;
    clr.onclick = async () => {
      if (!confirm('清理最早的已批改录音,清到上限的 80%。被清理的录音以后在批改页就听不到了(没有批改的作业不会动)。继续吗?')) return;
      clr.disabled = true; try { const r = await cleanRecordings(Math.floor(limitMB() * MB * 0.8)); toast(r.count ? `已清理 ${r.count} 个录音,释放 ${(r.freed / MB).toFixed(0)} MB` : '没有需要清理的(还没超过上限的 80%)'); } catch (e) { toast('清理失败:' + e.message); } clr.disabled = false; refresh();
    };
    refresh();
  }

  // =====================================================  grading view
  async function grade(sub) {
    body.innerHTML = '<div class="card">加载中…</div>';
    const { lesson, key } = await getLK(sub.lessonId);
    // recordings upload after the submission: look up the ones that have arrived in Drive (matched by their uid in the file name)
    const waiting = Object.values(sub.answers || {}).filter(v => v && v.rec && v.rec.pending && !v.rec.id && !v.rec.url);
    if (waiting.length && S.listRecordings) { try { const files = await S.listRecordings(sub.lessonId, sub.email); waiting.forEach(v => { const hit = files.find(f => v.rec.uid && f.uid === v.rec.uid); if (hit) { v.rec.url = hit.url; if (!v.rec.dur) v.rec.dur = hit.dur; } }); } catch (e) { toast('读取录音失败:' + e.message); } }
    const photoField = lesson.fields.find(x => x.type === 'photo');
    if (photoField) await HSKTasks.hydrate(S, sub);
    const marks = JSON.parse(JSON.stringify(sub.marks || {})), notes = (sub.notes || []).slice();
    const cleanNotes = () => Array.from(notes, x => x || '');          // 数据库不收“空洞”数组
    const manual = { ...(sub.manual || {}) }, comments = { ...(sub.comments || {}) }; let overall = sub.comment || '';
    body.innerHTML = '';
    const head = $('div', 'card'); body.appendChild(head);
    const back = $('button', 'btn ghost sm', '← 返回列表'); back.onclick = () => show('subs');
    head.innerHTML = `<h2>${esc(sub.name)} · ${lname(lesson)} ${esc(lesson.title)}</h2><div class="vi">${esc(sub.email)} · 提交于 ${new Date(sub.submittedAt).toLocaleString()}</div>`;
    head.prepend(back); back.style.marginBottom = '8px';
    const lay = $('div', 'grade-layout'); body.appendChild(lay);
    const left = $('div'); const side = $('div', 'grade-side card'); lay.append(left, side);
    const sum = $('div'); side.appendChild(sum);
    const list = $('div'); side.appendChild(list);
    const foot = $('div'); side.appendChild(foot);

    const draw = () => {
      const work = { ...sub, manual };
      const res = G.gradeAll(lesson, work, key);
      if (!photoField) HSKRender.renderLesson(left, lesson, {
        base: S.lessonUrl(lesson.id), answers: sub.answers || {}, mode: 'review', results: res.fields, key, showAnswers: true
      });
      sum.innerHTML = `<h2 style="font-size:17px">分数 · Điểm</h2><div>${res.autoMax ? `自动分 <b>${res.auto}/${res.autoMax}</b> (${G.pct(res.auto, res.autoMax)}) · ` : ''}手动分 <b>${res.manual}/${res.manualMax}</b></div>${res.pending ? `<div style="margin-top:6px"><span class="badge wait" style="position:static;display:inline-block;white-space:normal">还有 ${res.pending} 题未批 · Còn ${res.pending} câu chưa chấm</span></div>` : ''}<div class="bigtotal">${res.total} <i>/ ${res.max}</i> <em>${G.pct(res.total, res.max)}</em></div>`;
      return res;
    };

    // per-field panel: show every manual field + wrong auto fields (+ all fields via toggle)
    // list in the order the questions appear on the worksheet (page, then top-to-bottom, left-to-right)
    const pos = f => { const r = f.type === 'choice' && f.options && f.options[0] ? f.options[0].rect : f.rect; return [f.page, Math.round(r[1] * 60), r[0]]; };
    const ordered = lesson.fields.filter(f => f.points > 0).sort((a, b) => { const p = pos(a), q = pos(b); return p[0] - q[0] || p[1] - q[1] || p[2] - q[2]; });
    let mode = 'todo';        // all = every question · todo = wrong + still to grade · wait = only the ones still to grade
    const panel = () => {
      list.innerHTML = '';
      const res = G.gradeAll(lesson, { ...sub, manual }, key);
      const bar = $('div', 'fltbar');
      [['wait', '只看未批 · Chưa chấm'], ['todo', '错题+未批 · Sai & chưa chấm'], ['all', '全部 · Tất cả']].forEach(([m, t]) => {
        const b = $('button', mode === m ? 'on' : '', t); b.type = 'button'; b.onclick = () => { mode = m; panel(); }; bar.appendChild(b);
      });
      list.appendChild(bar);
      let shown = 0;
      if (photoField) list.firstChild.remove();          // 练写只有一个总分，不需要筛选按钮
      ordered.forEach(f => {
        const r = res.fields[f.id], v = (sub.answers || {})[f.id];
        const pending = !r.auto && !r.graded;
        if (mode === 'wait' && !pending) return;
        if (mode === 'todo' && r.auto && r.correct) return;
        if (f.type === 'photo') {
          shown++; const g = $('div', 'gi wait', `<div class="h"><span><b>整体分数</b></span><span><input type="number" min="0" max="${f.points}" step="0.5" value="${r.graded ? r.points : ''}" placeholder="–"> / ${f.points}</span></div><div class="vi">在左边照片上画批注、打字，每张下面可以写点评。</div>`);
          const n = g.querySelector('input'); n.onchange = () => { if (n.value === '') delete manual[f.id]; else manual[f.id] = Math.max(0, Math.min(f.points, Number(n.value))); draw(); }; list.appendChild(g); return;
        }
        shown++;
        const g = $('div', 'gi ' + (r.auto ? (r.correct ? 'ok' : 'bad') : (r.graded ? 'ok' : 'wait')));
        g.title = '点击跳到作业页上的这一题 · Bấm để nhảy tới câu này';
        g.onclick = e => {
          if (e.target.closest('input,textarea,audio,iframe,a,button')) return;
          const t = left.querySelector('[data-fid="' + f.id + '"]'); if (!t) return;
          list.querySelectorAll('.gi.cur').forEach(x => x.classList.remove('cur')); g.classList.add('cur');
          window.scrollTo({ top: Math.max(0, window.scrollY + t.getBoundingClientRect().top - window.innerHeight / 2), behavior: 'smooth' }); t.classList.remove('flash'); void t.offsetWidth; t.classList.add('flash');
        };
        let ans = v == null ? '<i>(空)</i>' : (v && (v.photos || v.done)) ? HSKTasks.answerHtml(v) : (typeof v === 'object' && v.rec ? recPlayer(v.rec, sub.graded) : typeof v === 'object' && v.img ? '<img class="draw" src="' + v.img + '">' : esc(v));
        const strokes = (sub.answers || {})[f.id + '~s'];
        g.innerHTML = `<div class="h"><span>${esc(f.name || f.id.toUpperCase())} <span class="vi">${lesson.layout === 'task' ? '' : '第' + f.page + '页'}</span></span><span><input type="number" min="0" max="${f.points}" step="0.5" value="${r.graded || r.overridden ? r.points : ''}" placeholder="–"> / ${f.points}</span></div>
          <div class="stu${f.pinyin ? ' pyn' : ''}">${ans}${strokes ? ` <span class="vi">笔顺${strokes.done ? '✓' : '✗'}${strokes.mistakes ? ' 错' + strokes.mistakes : ''}</span>` : ''}</div>` +
          (r.auto ? `<div class="vi">正确答案:${esc([].concat(key[f.id]).join(' / '))}</div>` : '') +
          `<textarea placeholder="评语 Nhận xét (可选)">${esc(comments[f.id] || '')}</textarea>`;
        const num = g.querySelector('input'), ta = g.querySelector('textarea');
        num.onchange = () => { if (num.value === '') delete manual[f.id]; else manual[f.id] = Math.max(0, Math.min(f.points, Number(num.value))); draw(); };
        ta.oninput = () => { comments[f.id] = ta.value; };
        list.appendChild(g);
      });
      if (!shown) list.appendChild($('p', 'hint', mode === 'wait' ? '✅ 没有待批改的题了 · Không còn câu nào chờ chấm' : '这里没有题目 · Không có câu nào'));
    };

    draw(); panel();
    if (photoField) {
      const bar = HSKInk.toolbar(); bar.classList.add('tk-inkbar'); bar.querySelector('.zl').textContent = '批改工具'; left.appendChild(bar);
      HSKTasks.photoPages(left, ((sub.answers || {})[photoField.id] || {}).photos || [], marks, notes, false);
      bar.querySelectorAll('.sw')[1].click();           // 默认红笔
    }
    const ov = $('textarea'); ov.placeholder = '总评 Nhận xét chung…'; ov.style.cssText = 'width:100%;min-height:70px;margin-top:8px'; ov.value = overall; ov.oninput = () => { overall = ov.value; };
    const row = $('div', 'row-ctl'); row.style.marginTop = '8px';
    const save = $('button', 'btn', '保存并标记已批改'); const mail = $('button', 'btn ghost', '✉ 通知学生'); const re = $('button', 'btn ghost sm', '让学生重做');
    row.append(save, mail, re); foot.append(ov, row);
    // with the Apps Script mail sender configured, saving the grade also e-mails the student automatically
    let autoBox = null;
    if (S.canAutoMail) { const lb = $('label', null, '<input type="checkbox" checked> 保存后自动邮件通知学生'); lb.style.cssText = 'display:block;margin-top:8px;font-size:13px;font-weight:700'; autoBox = lb.querySelector('input'); foot.appendChild(lb); }
    // the designed grade-report e-mail (HTML + plain-text fallback), built from the saved grade
    const card = () => {
      const res = G.gradeAll(lesson, { ...sub, manual: sub.manual || manual }, key);
      const cm = Object.entries(sub.comments || {}).filter(([, v]) => v).map(([k, v]) => ({ label: G.label(k), text: v }));
      return HSKMailCard.build({
        level: lesson.course || 'HSK3', lessonName: lshort(lesson), title: lesson.title, titleVi: lesson.titleVi, student: sub.name,
        final: sub.finalScore, finalMax: sub.finalMax, auto: res.auto, autoMax: res.autoMax, manual: res.manual, manualMax: res.manualMax,
        comment: sub.comment, comments: cm, link: new URL(sub.asg ? 'lesson.html?a=' + sub.asg : 'index.html', location.href).href,
        contact: `Messenger ${HSK_CONFIG.contact.messenger} · Zalo ${HSK_CONFIG.contact.zalo} · ${HSK_CONFIG.contact.email}`,
      });
    };
    const logoUrl = new URL('img/logo-mail.png', location.href).href;
    // the card builder lives in js/mailcard.js; load it on demand so a missing <script> tag can never make the buttons dead
    const ensureCard = async () => {
      if (window.HSKMailCard) return;
      await new Promise((res, rej) => { const s = document.createElement('script'); s.src = S.root + 'js/mailcard.js?v=' + Date.now(); s.onload = res; s.onerror = () => rej(new Error('找不到 js/mailcard.js —— 请把它上传到网站的 js 文件夹')); document.head.appendChild(s); });
      if (!window.HSKMailCard) throw new Error('js/mailcard.js 加载失败');
    };
    const preview = $('button', 'btn ghost sm', '👁 预览成绩单邮件'); row.appendChild(preview);
    preview.onclick = async () => {
      if (!sub.graded) { toast('请先保存批改'); return; }
      try { await ensureCard(); } catch (e) { alert('无法预览:' + e.message); return; }
      const ov = $('div', 'modal-ov'); const m = $('div', 'modal wide'); m.style.maxWidth = '640px';
      m.innerHTML = '<div class="modal-h"><b>成绩单邮件预览</b><button class="x" type="button">✕</button></div>';
      const fr = $('iframe'); fr.style.cssText = 'width:100%;height:70vh;border:2px solid var(--outline);border-radius:10px;margin-top:8px;background:#fff';
      fr.srcdoc = card().html.replace('{{LOGO}}', logoUrl); m.appendChild(fr); ov.appendChild(m); document.body.appendChild(ov);
      const close = () => ov.remove(); m.querySelector('.x').onclick = close; ov.onclick = e => { if (e.target === ov) close(); };
    };
    const sendMail = async () => {
      try {
        await ensureCard(); const c = card();
        const r = await S.notify(sub.email, c.subject, c.text, c.html, logoUrl);
        toast(r === 'sent' ? '成绩单邮件已发送 ✓' : r === 'sent?' ? '已发出请求(无法确认,请让学生查收)' : '已打开 Gmail 写信窗口(纯文字版),检查后点「发送」');
      } catch (e) { alert('邮件没有发出:' + e.message + '\n\n请检查 config.js 的 mailEndpoint 和 Apps Script 部署(见 SETUP.md 第 4 步)。'); }
    };    save.onclick = async () => {
      const res = G.gradeAll(lesson, { ...sub, manual }, key);
      if (res.pending && !confirm(`还有 ${res.pending} 题没打分,仍然标记为已批改吗?`)) return;
      const g = { ...(photoField ? { marks, notes: cleanNotes() } : {}), manual, comments, comment: overall, graded: true, finalScore: res.total, finalMax: res.max };
      await S.saveGrade(sub.lessonId, sub.email, g); Object.assign(sub, g); toast('已保存 ✓'); draw();
      if (autoBox && autoBox.checked) await sendMail();
    };
    mail.onclick = async () => { if (!sub.graded) { toast('请先保存批改'); return; } await sendMail(); };    re.onclick = async () => { if (!confirm('删除这份提交,让学生重新做?此操作不能撤销。')) return; if (!S.isDemo && S.listRecMeta) { try { for (const m of (await S.listRecMeta()).filter(m => m.lessonId === sub.lessonId && m.email === sub.email)) await S.deleteRecording(m); } catch (e) { } }          // 旧的录音和照片一起删
      await S.reopen(sub.lessonId, sub.email); toast('已删除'); show('subs'); };
  }

  // =====================================================  assignments: one lesson -> one class -> one link
  async function viewAssign() {
    body.innerHTML = ''; const card = $('div', 'card'); body.appendChild(card);
    card.innerHTML = `<h2>单项布置 · Giao từng bài</h2><p class="hint">只发一份作业时用：选类型、课和班级。学生会收到“有新作业”的通知。<br><span class="vi">Giao riêng một bài: chọn loại, bài và lớp. Học sinh sẽ nhận được thông báo.</span></p>`;
    if (location.protocol === 'file:') card.appendChild($('div', 'demo-tag', '⚠️ 现在是本地文件模式,生成的链接只能在这台电脑打开。网站正式发布后再生成给学生的链接。'));
    let students = await S.listStudents().catch(() => []);
    const classes = classesOf(students);
    const form = $('div', 'row-ctl'); form.style.marginTop = '12px'; card.appendChild(form);
    const ty = $('select'); ty.innerHTML = typeOpts(false); ty.value = '练习册';
    const ls = $('select');
    const bl = $('input'); bl.type = 'url'; bl.placeholder = '本次的 Blooket 作业链接（https://…）'; bl.style.cssText = 'width:100%;margin-top:8px';
    const pc = $('input'); pc.type = 'url'; pc.placeholder = '本课的 Purpleculture 自行复习链接（https://…，留空用默认）'; pc.style.cssText = bl.style.cssText;
    const fill = () => { ls.innerHTML = lessonOpts(ty.value) || '<option value="">这个等级还没有这类作业</option>'; bl.style.display = pc.style.display = ty.value === '复习词汇' ? '' : 'none'; };
    const prefill = async () => {
      if (ty.value !== '复习词汇' || !ls.value) return;
      const last = HSKTasks.lastLinks(await S.listAssignments(), ls.value, await S.getLinks().catch(() => ({}))); bl.value = last.blooket; pc.value = last.purpleculture;
    };
    ty.onchange = () => { fill(); prefill(); }; fill();
    const cs = $('select'); cs.innerHTML = '<option value="">全部班级 · tất cả lớp</option>' + classes.map(c => `<option>${esc(c)}</option>`).join('');
    const due = $('input'); due.type = 'date'; due.title = '截止日期(可选)';
    const add = $('button', 'btn', '＋ 布置');
    cs.onchange = prefill; ls.onchange = prefill;
    form.append(ty, ls, cs, $('span', 'vi', '截止:'), due, add); card.append(bl, pc);
    if (!classes.length) card.appendChild($('p', 'hint', '还没有班级:先去「学生名单」给每个学生填班级(每行:邮箱, 姓名, 班级)。'));
    const wrap = $('div'); wrap.style.cssText = 'margin-top:12px;overflow-x:auto'; card.appendChild(wrap);
    const dl = $('datalist'); dl.id = 'clslist'; dl.innerHTML = classes.map(c => `<option value="${esc(c)}">`).join(''); card.appendChild(dl);
    const code = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), b => 'abcdefghjkmnpqrstuvwxyz23456789'[b % 31]).join('');
    const link = a => new URL('l/' + a.lessonId + '.html?a=' + a.code, location.href).href;   // l/<lesson>.html is a stub with the lesson's own <title> (so Classroom shows "I-4 我有两个孩子") that forwards to lesson.html
    const draw = async () => {
      const list = (await S.listAssignments()).filter(a => inLevel(a.lessonId)).sort((a, b) => (b.created || '').localeCompare(a.created || ''));
      const subs = await S.listSubmissions().catch(() => []);
      students = await S.listStudents().catch(() => students);
      if (!list.length) { wrap.innerHTML = '<p class="hint">还没有布置过作业。</p>'; return; }
      const t = $('table', 'tbl'); t.innerHTML = '<tr><th>课 · 类型</th><th>班级</th><th>截止</th><th>进度(已交/全班)</th><th>状态</th></tr>';
      list.forEach(a => {
        const L = lessonMap[a.lessonId] || { no: '?', title: a.lessonId };
        // progress against the class roster (students list), matched by lesson so a re-issued link still counts
        const roster = students.filter(s => S.inRoster(s, a));
        const later = students.filter(s => !S.inRoster(s, a) && (!a.cls || String(s.cls || '').toLowerCase() === String(a.cls).toLowerCase()));   // 布置以后才进班的
        const submitted = new Set(subs.filter(s => s.lessonId === a.lessonId).map(s => s.email));
        const missing = roster.filter(s => !submitted.has(s.email));
        const n = roster.length ? `<b>${roster.length - missing.length}</b> / ${roster.length}` : `${subs.filter(s => s.asg === a.code).length}`;
        const tr = $('tr');
        tr.innerHTML = `<td class="wrapok"><b>${courseOf(L)} · ${L.no} · ${typeOf(L)}</b><br><span class="vi">${esc(L.title)}</span></td><td><input type="text" class="inl cls" list="clslist" placeholder="全部班级" value="${esc(a.cls || '')}" title="班级(留空 = 全部班级)"></td><td><input type="date" class="inl due" value="${esc(a.due || '')}" title="截止日期"></td><td>${n}</td><td></td>`;
        const stc = tr.children[4]; const tog = $('button', 'btn sm ' + (a.open === false ? 'ghost' : 'blue'), a.open === false ? '关闭' : '开放'); tog.title = a.open === false ? '现在已关闭,点击重新开放' : '现在开放中,点击关闭';
        tog.onclick = async () => { a.open = a.open === false; await S.saveAssignment(a); toast(a.open ? '已开放' : '已关闭'); draw(); }; stc.append(tog, ' ');
        const saveField = async (k, v, msg) => { a[k] = v; await S.saveAssignment(a); toast(msg); draw(); };
        tr.querySelector('.cls').onchange = e => saveField('cls', e.target.value.trim(), '班级已保存 ✓');
        tr.querySelector('.due').onchange = e => saveField('due', e.target.value, e.target.value ? '截止日期已保存 ✓' : '已清除截止日期');
        if (missing.length) {
          const mb = $('button', 'btn ghost sm', `未交名单 (${missing.length})`); mb.style.marginTop = '6px'; mb.style.display = 'block'; tr.children[3].appendChild(mb);
          mb.onclick = () => {
            const ov = $('div', 'modal-ov'); const m = $('div', 'modal'); m.style.maxWidth = '520px';
            const nm = s => (window.HSKMailCard ? HSKMailCard.splitName(s.name || s.email) : { zh: s.name || s.email, vi: s.name || s.email });
            const viNames = missing.map(s => nm(s).vi).join(', '), zhNames = missing.map(s => nm(s).zh).join(', ');
            const crs = L.course || 'HSK3', mock = !!L.label, N = missing.length;
            const msg = `Hi cả lớp 👋 Btvn ${mock ? 'bài thi thử' : 'bài ' + L.no} (${crs}) có ${N} bạn chưa nộp: ${viNames}${a.due ? ` (hạn chót: ${a.due})` : ''}\nLink: ${link(a)}\n\n嗨! ${crs}${mock ? '模拟测试' : '第' + L.no + '课'}作业有${N}位还没交的同学: ${zhNames}${a.due ? `(截止 ${a.due})` : ''}\n链接: ${link(a)}`;
            m.innerHTML = `<div class="modal-h"><b>未交名单 · ${lcode(L)} · ${esc(a.cls || '全部')}</b><button class="x" type="button">✕</button></div>`;
            const ul = $('div'); ul.style.cssText = 'margin:8px 0;max-height:200px;overflow:auto;border:2px solid var(--outline);border-radius:8px;background:#fff;padding:6px 10px';
            ul.innerHTML = missing.map(s => `<div>${esc(s.name || '')} <span class="vi">${esc(s.email)}</span></div>`).join('');
            const ta = $('textarea'); ta.value = msg; ta.style.cssText = 'width:100%;min-height:130px';
            const cp = $('button', 'btn', '复制催交消息'); cp.style.marginTop = '8px';
            cp.onclick = async () => { try { await navigator.clipboard.writeText(ta.value); } catch (e) { ta.select(); document.execCommand('copy'); } toast('已复制，可贴到 Messenger / Zalo ✓'); };
            m.append(ul, ta, cp); ov.appendChild(m); document.body.appendChild(ov);
            const close = () => ov.remove(); m.querySelector('.x').onclick = close; ov.onclick = e => { if (e.target === ov) close(); };
          };
        }
        if (later.length) { const rs = $('button', 'btn ghost sm', `补给新同学 (${later.length})`); rs.title = '布置以后才进这个班的学生：' + later.map(s => s.name || s.email).join('、'); rs.style.cssText = 'display:block;margin-top:6px'; rs.onclick = async () => { await S.bind(a, 'add'); toast('已补发 ✓'); draw(); }; tr.children[3].appendChild(rs); }
        const del = $('button', 'btn ghost sm', '删除'); del.onclick = async () => { if (!confirm('删除这项布置？已交的学生仍能看自己的答卷，没交的学生将看不到它。')) return; await S.deleteAssignment(a.code); draw(); }; stc.appendChild(del);
        t.appendChild(tr);
        if (typeOf(L) === '复习词汇') {
          const lr = $('tr', 'lkrow'), td = $('td'); td.colSpan = 5; lr.appendChild(td);
          [['blooket', 'Blooket'], ['purpleculture', 'Purpleculture']].forEach(([k, name]) => {
            const lab = $('label', 'lk', `<span>${name}</span>`), i = $('input', 'inl'); i.type = 'url'; i.placeholder = 'https://…（没填：用默认链接）'; i.value = (a.links && a.links[k]) || '';
            i.onchange = async () => { const v = i.value.trim(); if (v && !/^https:\/\//i.test(v)) return toast('链接要以 https:// 开头'); a.links = { ...(a.links || {}), [k]: v }; await S.saveAssignment(a); toast(name + ' 链接已保存 ✓'); };
            lab.appendChild(i); td.appendChild(lab);
          });
          t.appendChild(lr);
        }
      });
      wrap.innerHTML = ''; wrap.appendChild(t);
    };
    add.onclick = async () => {
      if (!ls.value) return;
      const hasKey = (lessonMap[ls.value] || {}).task || await S.loadKey(ls.value).then(k => Object.keys(k || {}).length > 0).catch(() => false);
      if (!hasKey && !confirm('这一课的答案还没有发布到站点,学生提交后不会自动判分。\n(请先到「题目编辑器」导入答案并发布。)\n仍要生成链接吗?')) return;
      const a = { code: code(), lessonId: ls.value, cls: cs.value || '', due: due.value || '', open: true, created: new Date().toISOString() };
      if (ty.value === '复习词汇') { const lk = {}; for (const [k, v] of [['blooket', bl.value.trim()], ['purpleculture', pc.value.trim()]]) { if (!v) continue; if (!/^https:\/\//i.test(v)) return toast('链接要以 https:// 开头'); lk[k] = v; } if (Object.keys(lk).length) a.links = lk; }
      await S.saveAssignment(a); toast('已布置 ✓'); draw();
    };
    draw();
    HSKTasks.unitCard(body, card, { S, $, esc, toast, classes, code, redraw: draw });
  }

  // =====================================================  students whitelist
  async function viewStudents() {
    body.innerHTML = ''; const card = $('div', 'card'); body.appendChild(card);
    card.innerHTML = `<h2>学生名单 · Danh sách học sinh</h2><p class="hint">只有这里登记的 Google 邮箱才能登录做作业。每行一个:<code>邮箱, 姓名, 班级</code>。<b>班级</b>用来给不同班布置不同进度的作业(例如 <code>HSK3-A</code>),同一个学生只属于一个班。<br><b>姓名</b>可以同时写越南本名和中文名,例如 <code>Trần Ngọc Hà Trang 陈玉荷庄</code>:成绩单邮件的中文行会称呼中文名,越南语行称呼本名。<br><span class="vi">Chỉ email trong danh sách này mới đăng nhập được. Cột lớp dùng để giao bài theo tiến độ từng lớp.</span></p>`;
    const list = await S.listStudents();
    const ta = $('textarea'); ta.style.cssText = 'width:100%;min-height:260px;font-family:var(--sans);font-size:15px;line-height:1.8'; ta.value = list.map(s => [s.email, s.name || '', s.cls || ''].join(', ').replace(/(, )+$/, '')).join('\n');
    const b = $('button', 'btn', '保存名单'); b.style.marginTop = '10px';
    b.onclick = async () => {
      const out = [], seen = new Set();
      ta.value.split('\n').forEach(l => { const p = l.split(/[,，\t]/).map(x => x.trim()); const e = (p[0] || '').toLowerCase(); if (/^\S+@\S+\.\S+$/.test(e) && !seen.has(e)) { seen.add(e); out.push({ email: e, name: p[1] || '', cls: p[2] || '' }); } });
      await S.saveStudents(out); await S.syncProgress(); toast('已保存 ' + out.length + ' 位学生 ✓');
    };
    card.append(ta, b);

    // 班级改名 / 合并：名单和已布置记录一起换名；学生看到的作业记在账号上，不受影响
    const rc = $('div', 'card'); body.appendChild(rc);
    rc.innerHTML = '<h2>班级改名 / 合并</h2><p class="hint">新班名填一个已有的班，就是合并。学生仍只看到自己以前的作业和总结，不会看到另一个班以前的。上面名单里改过还没保存的内容请先保存。</p>';
    const from = $('select'), to = $('input'), go = $('button', 'btn', '改名'), line = $('div', 'row-ctl');
    from.innerHTML = classesOf(list).map(c => `<option>${esc(c)}</option>`).join(''); to.type = 'text'; to.placeholder = '新班名';
    go.onclick = async () => {
      const a = from.value, z = to.value.trim(); if (!a || !z || a === z) return toast('先选旧班级、填新班名');
      if (classesOf(list).includes(z) && !confirm(`把 ${a} 班并入 ${z} 班？`)) return;
      go.disabled = true; const r = await S.renameClass(a, z); toast(`已改名：${r.students} 位学生、${r.assignments} 条布置记录 ✓`); viewStudents();
    };
    line.append(from, $('span', 'vi', '改成'), to, go); rc.appendChild(line);

    // e-mail check: send a sample grade report to the teacher herself, and say exactly what went wrong if it fails
    const mc = $('div', 'card'); body.appendChild(mc);
    mc.innerHTML = `<h2>📧 邮件设置检查</h2><p class="hint">状态:${S.canAutoMail ? '✅ config.js 里已经填了发信地址(mailEndpoint)' : '⚠️ 还没有填发信地址,「通知学生」只会打开 Gmail 写信窗口'}<br>点下面的按钮,会发一封<b>示例成绩单</b>到你自己的邮箱 <b>${esc(user.email)}</b>,用来确认自动发信是否正常。</p>`;
    const tb = $('button', 'btn', '发一封测试成绩单给我'); const ts = $('div', 'hint'); mc.append(tb, ts);
    tb.onclick = async () => {
      tb.disabled = true; ts.textContent = '发送中…';
      try {
        if (!window.HSKMailCard) await new Promise((res, rej) => { const s = document.createElement('script'); s.src = S.root + 'js/mailcard.js?v=' + Date.now(); s.onload = res; s.onerror = () => rej(new Error('找不到 js/mailcard.js,请上传到 js 文件夹')); document.head.appendChild(s); });
        const c = HSKMailCard.build({ level: 'HSK3', lessonName: '第1课', title: '我们去机场接你们', titleVi: 'Chúng tôi sẽ ra sân bay đón các bạn', student: '测试 Test', final: 35, finalMax: 38, auto: 30, autoMax: 32, manual: 5, manualMax: 6, comment: '这是一封测试邮件 / Đây là thư thử.', comments: [{ label: 'Câu 28', text: 'Đặt câu đầy đủ' }], link: new URL('index.html', location.href).href, contact: `Messenger ${HSK_CONFIG.contact.messenger} · Zalo ${HSK_CONFIG.contact.zalo} · ${HSK_CONFIG.contact.email}` });
        const r = await S.notify(user.email, '[测试] ' + c.subject, c.text, c.html, new URL('img/logo-mail.png', location.href).href);
        ts.innerHTML = r === 'sent' ? '✅ 发送成功,请到 <b>' + esc(user.email) + '</b> 查收(也看看「垃圾邮件」)。' : '已打开 Gmail 写信窗口(未配置自动发信)。';
      } catch (e) { ts.innerHTML = '❌ ' + esc(e.message); }
      tb.disabled = false;
    };
  }

  // =====================================================  editor entry

  function viewEdit() {
    body.innerHTML = ''; const card = $('div', 'card'); body.appendChild(card);
    card.innerHTML = '<h2>题目编辑器 · Soạn đề</h2><p class="hint">在 PDF 页面图上框选答题位置、设置标准答案。选一课打开编辑器。</p>';
    const wrap = $('div', 'row-ctl'); wrap.style.marginTop = '8px'; card.appendChild(wrap);
    const es = $('select'); es.innerHTML = lessonOpts('练习') + lessonOpts('练习册');
    const eb = $('a', 'btn', '编辑 · Soạn'); const setHref = () => { eb.href = 'editor.html?l=' + encodeURIComponent(es.value); }; es.onchange = setHref; setHref();
    wrap.append(es, eb);

    // publish every lesson's answers in one go: pick all files of private/keys/ (L01.json … MOCK.json)
    const bulk = $('div', 'howto'); bulk.style.marginTop = '16px';
    bulk.innerHTML = '<b>📤 批量发布答案</b><br>把<b>本机</b> <code>private/keys</code> 文件夹里的全部答案文件(L01.json … MOCK.json)一次选中,题目和答案会一起发布到站点。<br><span class="vi">答案只存进你的 Firestore,不会出现在公开的网站文件里。</span><br>';
    const fi = $('input'); fi.type = 'file'; fi.multiple = true; fi.accept = '.json,application/json'; fi.style.display = 'none';
    const go = $('button', 'btn', '选择答案文件并发布'); go.style.marginTop = '8px'; const st = $('div', 'hint');
    go.onclick = () => fi.click();
    fi.onchange = async () => {
      const files = [...fi.files]; if (!files.length) return; let ok = 0; const fail = [];
      for (const f of files) {
        const id = f.name.replace(/\.json$/i, '');
        try {
          st.textContent = `发布中 ${ok + fail.length + 1}/${files.length}: ${id} …`;
          const key = JSON.parse(await f.text()); const lesson = await S.loadLessonFile(id);      // the lesson.json on the site, not the older copy in Firestore
          await S.publishLesson(lesson, key); ok++;
        } catch (e) { fail.push(id + '(' + e.message + ')'); }
      }
      st.innerHTML = `✅ 已发布 ${ok} 课` + (fail.length ? `<br>❌ 失败:${fail.join('、')}` : ''); fi.value = '';
    };
    bulk.append(go, fi, st); card.appendChild(bulk);
  }

  show('subs');
  const op = new URLSearchParams(location.search).get('open');   // 从通知点进来：直接打开那份作业
  if (op) { const hit = (await S.listSubmissions()).find(x => x.lessonId + '|' + x.email === op); if (hit) { await new Promise(r => setTimeout(r, 300)); grade(hit); } }
});
