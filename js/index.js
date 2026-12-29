HSKShell.boot({ need: 'student' }, async (user, main) => {
  const S = HSKStore, $ = HSKShell.$, G = HSKGrade;
  const extra = $('span');
  if (user.role === 'teacher') { const a = $('a', 'btn sm', '老师后台 Trang giáo viên'); a.href = 'teacher.html'; extra.appendChild(a); }
  main.appendChild(HSKShell.topline(user, extra));

  // Students open work from the link the teacher posts for their class in Google Classroom; this page lists the class's
  // open assignments (to start them) together with what they have already handed in.
  const card = $('div', 'card');
  card.innerHTML = `<h1>沉鱼汉语 · HSK 练习册 · 作业</h1><div class="vi" style="margin-top:-2px">Sổ tay luyện tập & bài tập HSK · Tiếng Trung Cheshire</div>
    <div class="howto"><b>📌 怎么做作业 · Cách làm bài</b><br>
    老师布置的作业在下面「📝 作业」里，也可以点右上角 🔔 通知进入。<br>
    <span class="vi">Bài cô giao nằm ở mục “📝 Bài tập” bên dưới, hoặc bấm 🔔 Thông báo ở góc trên.</span>
    ${user.cls ? `<br><span class="vi">Lớp của em · 你的班级: <b>${user.cls}</b></span>` : ''}</div>`;
  main.appendChild(card);

  // three sections: workbook (the HSK 学练手册 exercises) / extra homework set by the teacher / live class
  const tabs = $('div', 'tabs'); const hwBox = $('div'), liveBox = $('div');
  const T2 = { hw: '📝 作业 Bài tập', live: '📖 课程 Khóa học' };
  let curTab = 'hw'; try { const v = localStorage.getItem('hsk3.stab'); curTab = v === 'live' ? v : 'hw'; } catch (e) { /* ignore */ }
  const asked = new URLSearchParams(location.search).get('tab'); if (asked) curTab = asked === 'live' ? 'live' : 'hw';          // the link the teacher posts for a class
  const showTab = k => { curTab = k; try { localStorage.setItem('hsk3.stab', k); } catch (e) { /* ignore */ } [...tabs.children].forEach(b => b.classList.toggle('on', b.dataset.k === k)); hwBox.style.display = k === 'hw' ? '' : 'none'; liveBox.style.display = k === 'live' ? '' : 'none'; };
  Object.entries(T2).forEach(([k, v]) => { const b = $('button', 'tab', v); b.dataset.k = k; b.onclick = () => showTab(k); tabs.appendChild(b); });
  main.appendChild(tabs); main.appendChild(hwBox); main.appendChild(liveBox);
  const liveCard = $('div', 'card');
  // the course summaries the teacher has sent to this class, and everything the student may keep, in one download
  const sumCard = $('div', 'card'); sumCard.innerHTML = '<h2>课程总结 · Tổng kết bài học</h2><p class="hint">老师发给你们班的课程总结在这里，点卡片打开。<br><span class="vi">Phần tổng kết cô đã gửi cho lớp em. Bấm vào thẻ để mở.</span></p>';
  const sumGrid = $('div'); sumCard.appendChild(sumGrid);
  const dlRow = $('div', 'row-ctl'); dlRow.style.marginTop = '16px'; const dlBtn = $('button', 'btn', '📦 打包下载我的学习资料 · Tải tất cả bài của em'); dlBtn.type = 'button'; const dlMsg = $('div', 'hint', '把我交过的作业（含批改、评语、录音）和课程总结打包成一个 zip，保存在自己的电脑里，以后不用登录也能看。<br><span class="vi">Gói bài tập đã nộp và phần tổng kết thành một file zip để lưu lại.</span>'); dlRow.appendChild(dlBtn); sumCard.append(dlRow, dlMsg); liveBox.appendChild(sumCard);
  liveCard.innerHTML = '<h2>上课 · Lớp học trực tuyến</h2><p class="hint">老师开课后，这里会出现你们班的课堂，点“进入”就能看课件；也可以输入老师给的课堂码。<br><span class="vi">Khi cô mở lớp, lớp của em sẽ hiện ở đây. Hoặc nhập mã lớp cô gửi.</span></p>';
  const codeRow = $('div', 'row-ctl'); const codeIn = $('input'); codeIn.type = 'text'; codeIn.placeholder = '课堂码 Mã lớp（6 位）'; codeIn.maxLength = 6; codeIn.style.textTransform = 'uppercase';
  const goBtn = $('button', 'btn seal', '进入 Vào lớp'); goBtn.onclick = () => { const c = codeIn.value.trim().toUpperCase(); if (c.length >= 4) location.href = 'live.html?c=' + encodeURIComponent(c); };
  codeIn.onkeydown = e => { if (e.key === 'Enter') goBtn.click(); };
  codeRow.append(codeIn, goBtn); liveCard.appendChild(codeRow);
  const liveList = $('div'); liveCard.appendChild(liveList); liveBox.appendChild(liveCard);
  const prog = $('div'); liveBox.appendChild(prog); HSKProgress.board(prog, user);
  (async () => {
    liveList.innerHTML = '<p class="hint">正在查看你们班有没有课堂…</p>';
    try {
      if (S.isDemo || !window.HSKLive) throw new Error('demo');
      const rows = (await HSKLive.listOpenForClass(user.cls || '')).sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
      liveList.innerHTML = '';
      if (!rows.length) { liveList.innerHTML = '<p class="hint">现在没有正在进行的课堂。<br><span class="vi">Hiện chưa có lớp nào đang mở.</span></p>'; return; }
      rows.forEach(se => { const a = $('a', 'lcard'); a.href = 'live.html?c=' + se.code; a.innerHTML = '<div class="no">' + (se.no || '▶') + '</div><div class="t">' + se.title + '</div><div class="tv">' + (se.started ? '🔴 正在上课 Đang học' : '⏳ 等待老师开始 Chờ cô bắt đầu') + '</div>'; liveList.appendChild(a); });
    } catch (e) { liveList.innerHTML = ''; }
  })();

  // 老师自己的账号：列出网站上所有打包了总结、可以发放的课；学生只看发给本班的
  const teacher = user.role === 'teacher';
  if (teacher) sumCard.querySelector('.hint').innerHTML = '这里是所有可以发放的课程总结，点卡片预览（只有老师账号看得到全部）。<br><span class="vi">Tất cả phần tổng kết có thể gửi. Chỉ tài khoản giáo viên thấy hết.</span>';
  const all = teacher ? (await HSKCourse.courses()).filter(c => c.sum).map(c => ({ courseId: c.id, title: c.title, vi: c.vi, level: HSKCourse.levelOf(c) })) : await S.listCoursesForClass(user.cls || '').catch(() => []);
  // 课名、等级以网站课程目录里现在的为准（以前发过的记录里可能还是旧名字）
  const now = Object.fromEntries((await HSKCourse.courses()).map(c => [c.id, c]));
  const shares = all.map(x => { const c = now[x.courseId]; return c ? Object.assign({}, x, { title: c.title, vi: c.vi, level: HSKCourse.levelOf(c) }) : Object.assign({}, x, { level: HSKCourse.levelOf(x) }); }).sort((a, b) => String(a.courseId).localeCompare(String(b.courseId)));
  if (!shares.length) sumGrid.innerHTML = teacher ? '<p class="hint">网站上还没有带总结的课。</p>' : '<p class="hint">还没有发给你们班的总结。<br><span class="vi">Cô chưa gửi phần tổng kết nào.</span></p>';
  else {          // 按等级分：入门、一级、二级、三级
    const levels = [...new Set(shares.map(x => x.level))].sort(lvOrder);
    let lv = localStorage.getItem('hsk3.sumlevel'); if (!levels.includes(lv)) lv = levels[levels.length - 1];
    const bar = $('div', 'lvbar', '<span>等级 · Cấp độ</span>'), grid = $('div', 'lessons'); sumGrid.append(bar, grid);
    const draw = () => {
      grid.innerHTML = '';
      shares.filter(x => x.level === lv).forEach(x => { const a = $('a', 'lcard'); a.href = 'course.html?c=' + encodeURIComponent(x.courseId); a.innerHTML = `<div class="no">${HSKCourse.codeOf(x.courseId)}</div><div class="t">${x.title || ''}</div><div class="tv">${x.vi || ''}</div><div class="s">${HSKCourse.levelName(x.level)} · 课程总结 Tổng kết</div>`; grid.appendChild(a); });
      [...bar.querySelectorAll('.lvbtn')].forEach(b => b.classList.toggle('on', b.dataset.lv === lv));
    };
    levels.forEach(k => { const b = $('button', 'lvbtn', HSKCourse.levelName(k)); b.type = 'button'; b.dataset.lv = k; b.onclick = () => { lv = k; try { localStorage.setItem('hsk3.sumlevel', k); } catch (e) { /* ignore */ } draw(); }; bar.appendChild(b); });
    draw();
  }

  const mine = await S.listMine(user.email).catch(() => []);
  const lessons = await S.listLessons().catch(() => []);
  const asgs = await S.listForClass(user.cls || '').catch(() => []);
  const lm = Object.fromEntries(lessons.map(l => [l.id, l]));
  HSKNotify.lessonBoard(hwBox, user);
  showTab(curTab);

  dlBtn.onclick = async () => {
    dlBtn.disabled = true;
    const say = t => { dlMsg.textContent = t; };
    try {
      const files = [], missed = [], day = new Date().toISOString().slice(0, 10);
      if (mine.length) {
        const cache = {}, getLK = async id => cache[id] || (cache[id] = { lesson: await S.loadLesson(id), key: await S.loadKey(id).catch(() => ({})) });
        const rows = [{ student: { name: user.name, email: user.email, cls: user.cls }, subs: mine }];
        const html = await HSKExport.build({ S, rows, getLK, lessonMap: lm, embedImages: true, title: `${user.name} · 作业 · Bài tập`, subtitle: `${user.name} · ${new Date().toLocaleDateString()}`, progress: say });
        files.push({ name: '作业-Bai-tap.html', text: html });
      }
      for (const x of shares) {
        say('正在取课程总结 ' + x.courseId + '…');
        try { files.push({ name: `课程总结-${x.courseId}.html`, text: HSKCourse.withSaved(await HSKCourse.summaryHtml(x.courseId, user.role === 'teacher'), x.courseId) }); } catch (e) { missed.push(x.courseId); }
      }
      if (!files.length) say('还没有可以下载的内容。· Chưa có gì để tải.');
      else { HSKCourse.save(HSKCourse.zip(files), `沉鱼汉语-${user.name}-${day}.zip`); say(`✅ 已下载 ${files.length} 个文件（解压后双击打开）· Đã tải ${files.length} file.` + (missed.length ? ' 没取到：' + missed.join('、') : '')); }
    } catch (e) { say('打包失败 Lỗi: ' + e.message); }
    dlBtn.disabled = false;
  };
});
