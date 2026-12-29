// Teacher: "课程" tab — one card per courseware (by level): browse it, open a live class, or send its summary to a class.
window.HSKLiveTeacher = async function (body, X) {
  const { S, $, esc, toast } = X, L = window.HSKLive, K = window.HSKCourse;
  body.innerHTML = '';
  const card = $('div', 'card'); body.appendChild(card);
  card.innerHTML = '<h2>📖 课程 · Khóa học</h2><p class="hint">每一课一张卡片。“浏览”看完整课件；“上课”生成课堂码；“发放”总结后，那个班的学生在自己的“课程”里能看到这一课的总结（只有总结那几页）。<br><span class="vi">Mỗi bài một thẻ. Gửi phần tổng kết cho lớp nào thì học sinh lớp đó mới xem được.</span></p>';
  const courses = await K.courses();
  const students = await S.listStudents().catch(() => []);
  const classes = [...new Set(students.map(s => (s.cls || '').trim()).filter(Boolean))].sort();

  const LV = [['入门 Ngữ âm', '入门'], ['HSK1', '一级'], ['HSK2', '二级'], ['HSK3', '三级']];
  let level = 'HSK1'; try { level = localStorage.getItem('hsk3.liveLevel') || 'HSK1'; } catch (e) { /* ignore */ }
  const lvBar = $('div', 'lvbar', '<span>等级 · Cấp độ</span>'); card.appendChild(lvBar);
  LV.forEach(([k, t]) => { const b = $('button', 'lvbtn' + (k === level ? ' on' : ''), t); b.type = 'button'; b.onclick = () => { level = k; try { localStorage.setItem('hsk3.liveLevel', k); } catch (e) { /* ignore */ } [...lvBar.querySelectorAll('.lvbtn')].forEach(x => x.classList.toggle('on', x === b)); drawCards(); drawLive(); }; lvBar.appendChild(b); });
  const ctl = $('div', 'row-ctl'); card.appendChild(ctl);
  const cl = $('select'); cl.innerHTML = classes.map(c => `<option>${esc(c)}</option>`).join('') || '<option value="">（学生名单里还没有班级）</option>';
  ctl.append($('span', 'vi', '上课 / 发放给哪个班 · Lớp:'), cl);
  const grid = $('div', 'lessons'); card.appendChild(grid);
  const liveBox = $('div', 'card'); body.appendChild(liveBox);
  const sentBox = $('div', 'card'); body.appendChild(sentBox);

  const studentLink = () => new URL(S.root + 'index.html?tab=live', location.href).href;
  const copy = text => navigator.clipboard.writeText(text).then(() => toast('链接已复制，可以贴到班级群 / Google Classroom'), () => prompt('复制这个链接：', text));

  function drawCards() {
    grid.innerHTML = '';
    const list = courses.filter(c => K.levelOf(c) === level);
    if (!list.length) { grid.appendChild($('p', 'hint', '这个等级还没有课件，请先从课件工坊发布。')); return; }
    list.forEach(c => {
      const a = $('div', 'lcard', `<div class="no">${esc(K.codeOf(c.id))}</div><div class="t">${esc(c.title)}</div><div class="tv">${esc(c.vi || '')}</div>`);
      const row = $('div', 'row-ctl'); row.style.cssText = 'flex-wrap:nowrap;gap:8px;margin-top:10px'; a.appendChild(row);
      const see = $('a', 'btn ghost sm', '浏览'); see.href = S.root + 'courses/' + (c.path || c.id) + '/index.html'; see.target = '_blank';
      const go = $('button', 'btn seal sm', '上课'); go.type = 'button'; go.onclick = () => start(c);
      row.append(see, go);
      if (c.sum) { const give = $('button', 'btn sm', '发放'); give.title = '把这一课的总结发给所选班级'; give.type = 'button'; give.onclick = () => send(c); row.append(give); }
      grid.appendChild(a);
    });
  }

  async function send(c) {
    const cls = cl.value; if (!cls) { toast('请先选班级'); return; }
    if (!await K.setAccess(c.id + '-sum', cls, true)) return;
    const have = (await S.listCourseShares()).find(x => x.courseId === c.id && x.cls === cls);
    await S.saveAssignment({ code: have ? have.code : 'C' + L.newCode(), kind: 'course', courseId: c.id, cls, title: c.title, vi: c.vi || '', no: c.no || '', level: K.levelOf(c), open: true, created: new Date().toISOString() });
    toast('已发给 ' + cls); copy(studentLink()); drawSent();
  }

  async function drawSent() {
    const list = (await S.listCourseShares()).sort((a, b) => String(a.cls).localeCompare(String(b.cls)) || String(a.courseId).localeCompare(String(b.courseId)));
    sentBox.innerHTML = '<h2>已发放的总结 · Đã gửi</h2>';
    const now = Object.fromEntries((await K.courses()).map(c => [c.id, c])); const nm = x => (/^PY-/.test(x.courseId) ? '入门 ' : '') + K.codeOf(x.courseId) + ' ' + ((now[x.courseId] || {}).title || x.title);
    if (!list.length) { sentBox.appendChild($('p', 'hint', '还没有发放过。')); return; }
    list.forEach(x => {
      const row = $('div', 'row-ctl', `<b>${esc(nm(x))}</b><span class="vi">班级 ${esc(x.cls)}</span>`);
      const cp = $('button', 'btn ghost sm', '复制学生链接'); cp.onclick = () => copy(studentLink());
      const off = $('button', 'btn ghost sm', '收回'); off.onclick = async () => { if (!confirm(`收回 ${nm(x)} 给 ${x.cls} 的总结？`)) return; await K.setAccess(x.courseId + '-sum', x.cls, false); await S.deleteAssignment(x.code); drawSent(); };
      row.append(cp, off); sentBox.appendChild(row);
    });
  }

  let db = null;
  const timers = [], unsubs = [];
  const clear = () => { timers.forEach(clearInterval); unsubs.forEach(u => u()); timers.length = 0; unsubs.length = 0; };

  async function start(c) {
    const cls = cl.value;
    if (!db) { toast('演示模式下不能开课'); return; }
    if (!cls) { toast('请先选班级'); return; }
    const mem = students.filter(s => String(s.cls || '').trim() === cls);
    if (!mem.length) { toast('这个班级还没有学生'); return; }
    if (!await K.setAccess(c.id, cls, true)) return;
    const code = L.newCode();
    const av = L.assign(mem.map(s => s.email), cls);
    const roster = mem.map(s => ({ email: s.email, name: s.name || s.email.split('@')[0], av: av[s.email] }));
    await db.collection('live').doc(code).set({ code, level: K.levelOf(c), cls, courseId: c.id, coursePath: c.path || c.id, title: c.title, no: c.no || '', roster, open: true, started: false, state: { i: 0, st: null, ts: Date.now() }, createdAt: new Date().toISOString() });
    toast('课堂已生成：' + code);
    await drawLive(); liveBox.scrollIntoView({ behavior: 'smooth' });
  }

  async function drawLive() {
    clear(); liveBox.innerHTML = '<h2>进行中的课堂 · Lớp đang mở</h2>';
    if (!db) { liveBox.appendChild($('p', 'hint', '⚠ 现在是演示模式（没连 Firebase），上课功能需要正式站点。')); return; }
    const q = await db.collection('live').where('open', '==', true).get();
    const sessions = q.docs.map(d => d.data()).filter(x => (x.level || 'HSK3') === level).sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
    if (!sessions.length) { liveBox.appendChild($('p', 'hint', '这个等级现在没有进行中的课堂。')); return; }
    sessions.forEach(se => liveBox.appendChild(panel(se)));
  }

  function panel(se) {
    const link = new URL(S.root + 'live.html?c=' + se.code, location.href).href;
    const p = $('div', 'live-panel');
    p.innerHTML = `<div class="lp-head"><b>${esc(se.no ? se.no + '：' : '')}${esc(se.title)}</b> · 班级 ${esc(se.cls)} · 课堂码 <span class="lp-code">${se.code}</span> <span class="lp-n"></span></div><div class="lp-link">${esc(link)}</div>`;
    const lg = $('div', 'live-grid'); p.appendChild(lg);
    const cards = {};
    se.roster.forEach(r => {
      const c = $('div', 'live-stu off', `<img src="${L.pix(r.av)}" alt=""><span>${esc(r.name)}</span>`);
      lg.appendChild(c); cards[r.email] = c;
    });
    let members = {};
    const paint = () => { let n = 0; Object.keys(cards).forEach(e => { const on = L.online(members[e]); cards[e].classList.toggle('off', !on); if (on) n++; }); p.querySelector('.lp-n').textContent = `· 已进入 ${n} / ${se.roster.length}`; };
    unsubs.push(db.collection('live').doc(se.code).collection('members').onSnapshot(s => { members = {}; s.docs.forEach(d => { members[d.id] = d.data(); }); paint(); }));
    timers.push(setInterval(paint, 8000));
    const row = $('div', 'row-ctl'); p.appendChild(row);
    const go = $('button', 'btn seal', se.started ? '▶ 回到讲者视图' : '▶ 开始上课（打开讲者视图）');
    go.onclick = async () => {
      await db.collection('live').doc(se.code).update({ started: true });
      window.open(S.root + 'courses/' + se.coursePath + '/index.html?live=' + se.code + '&role=teacher', '_blank');
      go.textContent = '▶ 回到讲者视图';
    };
    const cp = $('button', 'btn ghost sm', '复制学生链接'); cp.onclick = () => { navigator.clipboard.writeText(link).then(() => toast('已复制')); };
    const end = $('button', 'btn ghost sm', '结束课堂'); end.onclick = async () => {
      if (!confirm('结束这个课堂？学生会被请出。')) return;
      await db.collection('live').doc(se.code).update({ open: false, started: false });
      await K.setAccess(se.courseId, se.cls, false).catch(() => { });
      const ms = await db.collection('live').doc(se.code).collection('members').get(); const b = db.batch(); ms.docs.forEach(d => b.delete(d.ref)); await b.commit();
      drawLive();
    };
    row.append(go, cp, end);
    return p;
  }

  const prog = $('div'); prog.dataset.edit = '1'; body.appendChild(prog);        // 课程板块下面：班级进度
  window.HSKProgress.board(prog, X.user);
  drawCards();
  if (!S.isDemo) db = await L.db();
  drawLive(); drawSent();
};
