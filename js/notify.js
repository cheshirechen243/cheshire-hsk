// 站内通知（从现有的提交和布置记录算出来，不另建数据表）+ 学生“本课任务”板
(function () {
  const el = (t, c, h) => { const e = document.createElement(t); if (c) e.className = c; if (h != null) e.innerHTML = h; return e; };
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const when = t => { const d = new Date(t); return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };

  async function items(user) {
    const S = HSKStore;
    const lm = Object.fromEntries((await S.listLessons()).map(l => [l.id, l]));
    const name = id => { const L = lm[id]; return L ? `${L.course || 'HSK3'} · ${L.label || '第' + L.no + '课'} ${typeOf(L)}` : id; };
    const out = [];
    if (user.role === 'teacher') {
      (await S.listSubmissions()).forEach(s => out.push({
        id: `sub|${s.lessonId}|${s.email}|${s.submittedAt}`, at: s.submittedAt, todo: !s.graded,
        href: 'teacher.html?open=' + encodeURIComponent(s.lessonId + '|' + s.email),
        text: `<b>${esc(s.name)}</b>${s.cls ? ' · ' + esc(s.cls) : ''} 交了 <b>${esc(name(s.lessonId))}</b>${s.late ? '（迟交）' : ''}`,
        sub: s.graded ? '已批改 · 点开查看' : '点开批改',
      }));
    } else {
      const mine = await S.listMine(user.email);
      (await S.listForClass(user.cls || '')).forEach(a => out.push({
        id: 'asg|' + a.code, at: a.created, todo: !mine.some(s => s.lessonId === a.lessonId), href: 'lesson.html?a=' + a.code,
        text: `Em có bài tập mới: <b>${esc(name(a.lessonId))}</b>`, sub: '你有新的作业任务' + (a.due ? ' · 截止 ' + esc(a.due) : ''),
      }));
      mine.filter(s => s.graded).forEach(s => out.push({
        id: `grd|${s.lessonId}|${s.gradedAt}`, at: s.gradedAt, href: s.asg ? 'lesson.html?a=' + s.asg : 'index.html',
        text: `Bài <b>${esc(name(s.lessonId))}</b> đã được chấm: <b>${s.finalScore}/${s.finalMax}</b>`, sub: '你的作业已被批改 · 点击查看',
      }));
    }
    return out.sort((a, b) => String(b.at).localeCompare(String(a.at)));
  }

  function mount(host, user) {
    const key = 'hsk3.seen.' + user.email;
    const seen = () => { try { return new Set(JSON.parse(localStorage.getItem(key)) || []); } catch (e) { return new Set(); } };
    const mark = ids => { const s = seen(); ids.forEach(i => s.add(i)); localStorage.setItem(key, JSON.stringify([...s].slice(-500))); };
    const btn = el('button', 'btn ghost sm nf-bell', '🔔'); btn.type = 'button'; btn.title = '通知 Thông báo'; host.insertBefore(btn, host.lastChild);
    let data = [], panel = null;
    const count = () => { const s = seen(), n = data.filter(x => !s.has(x.id)).length; btn.innerHTML = '🔔 ' + (user.role === 'teacher' ? '通知' : 'Thông báo') + (n ? ` <em>${n}</em>` : ''); };
    const paint = () => {
      const s = seen(); panel.innerHTML = '';
      const top = el('div', 'nf-top', '<b>' + (user.role === 'teacher' ? '通知' : 'Thông báo · 通知') + '</b>'); const all = el('button', 'btn ghost sm', user.role === 'teacher' ? '全部标为已读' : 'Đã đọc hết'); all.type = 'button'; all.onclick = () => { mark(data.map(x => x.id)); paint(); count(); }; top.appendChild(all); panel.appendChild(top);
      if (!data.length) panel.appendChild(el('p', 'hint', '还没有通知 · Chưa có thông báo'));
      data.slice(0, 50).forEach(x => { const a = el('a', 'nf-item' + (s.has(x.id) ? '' : ' new'), `<span>${x.text}</span><small>${x.sub} · ${when(x.at)}</small>`); a.href = x.href; a.onclick = () => mark([x.id]); panel.appendChild(a); });
    };
    const cacheKey = 'hsk3.nf.' + user.email;
    const load = async force => {
      try {
        let c = null; try { c = JSON.parse(sessionStorage.getItem(cacheKey)); } catch (e) { }
        if (force || !c || Date.now() - c.t > 5 * 60000) { c = { t: Date.now(), data: await items(user) }; try { sessionStorage.setItem(cacheKey, JSON.stringify(c)); } catch (e) { } }
        data = c.data; count(); if (panel) paint();
      } catch (e) { console.error(e); }
    };
    btn.onclick = e => { e.stopPropagation(); if (panel) { panel.remove(); panel = null; return; } panel = el('div', 'nf-panel'); panel.onclick = ev => ev.stopPropagation(); document.body.appendChild(panel); paint(); load(true); };
    document.addEventListener('click', () => { if (panel) { panel.remove(); panel = null; } });
    count(); load();
  }

  // 学生首页“作业”板块：先选等级，每课一张大卡，里面每份作业一张小卡横着排
  const TYPES = ['练读', '练习', '练习册', '练写', '复习词汇'];
  const typeOf = L => L.task ? L.taskName : L.hw ? '练习' : '练习册';
  // 一课的全部作业 = 同一等级、同一课号的所有条目（模拟卷不算）
  function units(lessons) {
    const R = { HSK1: 'I', HSK2: 'II', HSK3: 'III' }, out = {};
    lessons.filter(l => l.open && !l.label).forEach(l => {
      const course = l.course || 'HSK3', id = (R[course] || course) + '-' + l.no;
      const u = out[id] = out[id] || { id, course, no: l.no, title: l.title, tasks: [] };
      u.tasks.push({ lesson: l.id, name: typeOf(l) });
    });
    Object.values(out).forEach(u => u.tasks.sort((a, b) => TYPES.indexOf(a.name) - TYPES.indexOf(b.name)));
    return Object.values(out).sort((a, b) => lvOrder(a.course, b.course) || a.no - b.no);
  }
  const VI = { 练读: 'Luyện đọc', 练习: 'Luyện tập', 练习册: 'Sổ tay', 练写: 'Luyện viết', 复习词汇: 'Từ vựng' };
  // 8×8 像素小图标（自己画的）：话筒、铅笔、书、毛笔字帖、星星
  const ICON = {
    练读: ['..####..', '..####..', '..####..', '#.####.#', '#..##..#', '.######.', '...##...', '.######.'],
    练习: ['.....##.', '....#..#', '...##.##', '..#..##.', '.#..##..', '#..##...', '#.##....', '###.....'],
    练习册: ['........', '###..###', '#..##..#', '#.#..#.#', '#..##..#', '#.#..#.#', '#..##..#', '########'],
    练写: ['########', '#..##..#', '#..##..#', '########', '########', '#..##..#', '#..##..#', '########'],
    复习词汇: ['...##...', '...##...', '########', '.######.', '..####..', '.######.', '.##..##.', '##....##'],
  };
  const icon = t => '<svg class="hw-ic" viewBox="0 0 8 8" shape-rendering="crispEdges" aria-hidden="true">' + (ICON[t] || ICON.练习).map((r, y) => [...r].map((c, x) => c === '#' ? `<rect x="${x}" y="${y}" width="1" height="1"/>` : '').join('')).join('') + '</svg>';

  async function lessonBoard(box, user) {
    const S = HSKStore, teacher = user.role === 'teacher';
    const [lessons, asgs, mine] = await Promise.all([S.listLessons(), teacher ? [] : S.listForClass(user.cls || ''), S.listMine(user.email)]);
    const lm = Object.fromEntries(lessons.map(l => [l.id, l]));
    const items = {};                                           // 课号 id -> {asg, sub}
    asgs.sort((a, b) => String(a.created).localeCompare(String(b.created))).forEach(a => { (items[a.lessonId] = items[a.lessonId] || {}).asg = a; });
    mine.forEach(s => { (items[s.lessonId] = items[s.lessonId] || {}).sub = s; });
    if (teacher) lessons.filter(l => l.open).forEach(l => { items[l.id] = items[l.id] || {}; });   // 老师预览：列出全部
    const groups = {};
    Object.keys(items).forEach(id => {
      const L = lm[id]; if (!L) return;
      const course = L.course || 'HSK3', key = course + '|' + (L.label || L.no);
      const g = groups[key] = groups[key] || { course, L, tasks: [] };
      const type = typeOf(L);
      g.tasks.push({ id, type, ...items[id] });
    });
    const all = Object.values(groups);
    const outer = el('div', 'card', '<h2>我的作业 · Bài tập của em</h2><p class="hint">每课的作业都放在一张卡片里，点小卡片开始做；交了会打上标记，老师批改后显示分数。<br><span class="vi">Bài tập của mỗi bài nằm chung một thẻ. Bấm vào thẻ nhỏ để làm; nộp xong sẽ được đánh dấu, cô chấm xong sẽ hiện điểm.</span></p>');
    box.appendChild(outer);
    if (!all.length) { outer.appendChild(el('p', 'hint', '现在没有作业。<br><span class="vi">Hiện chưa có bài tập nào.</span>')); return; }
    const levels = [...new Set(all.map(g => g.course))].sort(lvOrder);
    let lvl = localStorage.getItem('hsk3.slevel'); if (!levels.includes(lvl)) lvl = levels[levels.length - 1];
    const bar = el('div', 'lvbar', '<span>等级 · Cấp độ</span>'), body = el('div'); outer.append(bar, body);
    let desc = localStorage.getItem('hsk3.sdesc') === '1';
    const draw = () => {
      body.innerHTML = '';
      all.filter(g => g.course === lvl).sort((a, b) => !!a.L.label - !!b.L.label || (a.L.no - b.L.no) * (desc ? -1 : 1)).forEach(g => {
        const card = el('div', 'hw-lesson'); body.appendChild(card);
        const done = g.tasks.filter(t => t.sub).length;
        card.appendChild(el('div', 'hw-head', `<span class="hw-no">${g.L.label ? '★' : g.L.no}</span><div><h2>${esc(g.L.title)}</h2><small>${esc(g.L.titleVi || '')}</small></div>` + (teacher ? '' : `<span class="badge ${done === g.tasks.length ? 'ok' : 'todo'} nf-b">${done}/${g.tasks.length} đã nộp</span>`)));
        const grid = el('div', 'hw-grid'); card.appendChild(grid);
        g.tasks.sort((a, b) => TYPES.indexOf(a.type) - TYPES.indexOf(b.type)).forEach(t => {
          const s = t.sub, code = s ? (s.asg || (t.asg && t.asg.code)) : (t.asg && t.asg.code);
          const st = s ? (s.graded ? `<span class="badge ok nf-b">Đã chấm ${s.finalScore}/${s.finalMax}</span>` : '<span class="badge wait nf-b">Đã nộp · 已交</span>') : teacher ? '<span class="badge nf-b">预览 Xem</span>' : '<span class="badge todo nf-b">Chưa nộp · 未交</span>';
          const a = el('a', 'lcard hw-task', `${icon(t.type)}<div class="t">${t.type}</div><div class="tv">${VI[t.type] || ''}</div><div class="hw-due">${!s && t.asg && t.asg.due ? '⏰ ' + esc(t.asg.due) : '&nbsp;'}</div>${st}`);
          a.href = code ? 'lesson.html?a=' + encodeURIComponent(code) : teacher ? 'lesson.html?l=' + encodeURIComponent(t.id) : '#';
          grid.appendChild(a);
        });
      });
    };
    levels.forEach(c => { const b = el('button', 'lvbtn' + (c === lvl ? ' on' : ''), esc(c)); b.type = 'button'; b.onclick = () => { lvl = c; localStorage.setItem('hsk3.slevel', c); [...bar.querySelectorAll('.lvbtn')].forEach(x => x.classList.toggle('on', x === b)); draw(); }; bar.appendChild(b); });
    // 倒序：最新的课排在最上面
    const rev = el('button', 'btn ghost sm hw-rev'); rev.type = 'button';
    const label = () => { rev.textContent = '⇅ 倒序 · Đảo thứ tự'; rev.className = 'btn sm hw-rev' + (desc ? '' : ' ghost'); };
    rev.onclick = () => { desc = !desc; localStorage.setItem('hsk3.sdesc', desc ? '1' : ''); label(); draw(); };
    label(); bar.appendChild(rev);
    draw();
  }

  window.HSKNotify = { mount, lessonBoard, units };
})();
