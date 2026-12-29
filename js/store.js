// Data layer. Two interchangeable backends:
//   - Firebase (Google sign-in + Firestore)   when HSK_CONFIG.firebase is filled in
//   - Demo (localStorage, same browser only)  otherwise, so the site can be previewed with no setup
(function () {
  const C = window.HSK_CONFIG;
  const isTeacherEmail = e => C.teacherEmails.map(x => x.toLowerCase()).includes(String(e).toLowerCase());
  const SITE_ROOT = new URL('../', document.currentScript.src).href;   // .../site/
  // Static lesson data: prefer the bundled lessons/data.js (works from file://), fall back to fetching JSON.
  const D = () => window.HSK_DATA || null;
  const j = async (url) => {
    const m = url.match(/lessons\/([\w-]+)\/lesson\.json$/), d = D();
    if (m && d && d.lessons[m[1]]) return d.lessons[m[1]].lesson;
    if (/lessons\/index\.json$/.test(url) && d) return { lessons: d.index };
    const r = await fetch(url, { cache: 'no-store' }); if (!r.ok) throw new Error(url + ' ' + r.status); return r.json();
  };
  const lsGet = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch (e) { return d; } };
  const lsSet = (k, v) => localStorage.setItem(k, JSON.stringify(v));
  const now = () => new Date().toISOString();

  // ---------- shared (static file) lookups ----------
  const common = {
    isDemo: !C.firebase,
    root: SITE_ROOT,
    lessonUrl: id => SITE_ROOT + 'lessons/' + id + '/',
    listLessons: () => j(SITE_ROOT + 'lessons/index.json').then(x => x.lessons),
  };

  // ---------- 作业和总结跟着学生账号走 ----------
  // 布置时把作业代码记到当时班里每个学生名下（asg；课程总结另记 sums），以后改班名、转班、合班都带着，新转来的班以前的作业不会出现。
  const inClass = (s, cls) => !cls || String(s.cls || '').toLowerCase() === String(cls).toLowerCase();
  const inRoster = (s, a) => Array.isArray(s.asg) ? s.asg.includes(a.code) : inClass(s, a.cls);
  const sumId = a => a.kind === 'course' ? a.courseId + '-sum' : null;
  const account = {
    inRoster,
    // mode 'add'：补给现在班里的学生；'reset'：布置的班级改了，不在新班的收回
    async bind(a, mode) {
      const changed = [];
      (await this.listStudents()).forEach(s => {
        const asg = new Set(s.asg || []), sums = new Set(s.sums || []), id = sumId(a);
        if (inClass(s, a.cls)) { asg.add(a.code); if (id) sums.add(id); }
        else if (mode === 'reset') { asg.delete(a.code); if (id) sums.delete(id); }
        if (!Array.isArray(s.asg) || asg.size !== s.asg.length || sums.size !== (s.sums || []).length) changed.push({ email: s.email, asg: [...asg], sums: [...sums] });
      });
      if (changed.length) await this.writeStudents(changed);
    },
    async saveAssignment(a) {
      const cls = a.cls || '';
      if (a.bound !== cls) { await this.bind(a, a.bound === undefined ? 'add' : 'reset'); a.bound = cls; }
      await this.putAssignment(a);
      if (a.links) await this.rememberLinks(a.lessonId, a.links);
    },
    async deleteAssignment(code) {
      const a = await this.getAssignment(code);
      await this.removeAssignment(code);
      if (!a || a.kind !== 'course') return;                       // 作业：名下留着代码无妨，交过的仍能看
      const others = (await this.listCourseShares()).filter(x => x.courseId === a.courseId).map(x => x.code);
      const changed = (await this.listStudents()).filter(s => (s.asg || []).includes(code)).map(s => ({ email: s.email, asg: s.asg.filter(c => c !== code), sums: others.some(c => s.asg.includes(c)) ? (s.sums || []) : (s.sums || []).filter(x => x !== sumId(a)) }));
      if (changed.length) await this.writeStudents(changed);
    },
    // 老师页打开时跑一次：把以前布置的（还没记到账号上的）按现在的班级记下来
    async migrate() {
      const all = [...await this.listAssignments(), ...await this.listCourseShares()];
      const todo = all.filter(a => a.bound === undefined);
      const changed = [];
      (await this.listStudents()).forEach(s => {
        const asg = new Set(s.asg || []), sums = new Set(s.sums || []);
        todo.filter(a => inClass(s, a.cls)).forEach(a => { asg.add(a.code); if (sumId(a)) sums.add(sumId(a)); });
        if (!Array.isArray(s.asg) || asg.size !== s.asg.length || sums.size !== (s.sums || []).length) changed.push({ email: s.email, asg: [...asg], sums: [...sums] });
      });
      if (changed.length) await this.writeStudents(changed);
      for (const a of todo) { a.bound = a.cls || ''; await this.putAssignment(a); if (a.links) await this.rememberLinks(a.lessonId, a.links); }
    },
    // 班级进度：每个班一份；学生名下记着在过哪些班（prog）
    async syncProgress() {
      const students = await this.listStudents(), docs = await this.listProgress();
      for (const cls of new Set(students.map(s => (s.cls || '').trim()).filter(Boolean))) {
        if (docs.some(p => p.cls === cls)) continue;
        const p = { code: 'P' + Math.random().toString(36).slice(2, 10), kind: 'progress', cls, name: cls, records: [] };
        await this.putAssignment(p); docs.push(p);
      }
      // 班名只差图标或空格的旧记录（名单里给班名加了图标以后会多出一份）：没有学生的那份并进现在的班，原记录留着不删
      const used = new Set(students.map(s => (s.cls || '').trim()));
      const bare = v => String(v || '').replace(/[\p{Extended_Pictographic}\uFE0F\u200D\s]/gu, '').toLowerCase();
      for (const old of docs.filter(p => p.cls && !used.has(p.cls) && bare(p.cls))) {
        const now = docs.find(p => p.cls && used.has(p.cls) && bare(p.cls) === bare(old.cls)); if (!now) continue;
        const have = new Set((now.records || []).map(r => r.id));
        now.records = (now.records || []).concat((old.records || []).filter(r => !have.has(r.id)));
        old.merged = now.code; old.cls = '';
        await this.putAssignment(now); await this.putAssignment(old);
      }
      const changed = [];
      students.forEach(s => { const p = docs.find(x => x.cls && x.cls === (s.cls || '').trim()); if (p && !(s.prog || []).includes(p.code)) changed.push({ email: s.email, prog: [...(s.prog || []), p.code] }); });
      if (changed.length) await this.writeStudents(changed);
      return docs;
    },
    async myProgress() { const me = await this.myRecord(); return (await Promise.all(((me && me.prog) || []).map(c => this.getAssignment(c).catch(() => null)))).filter(p => p && p.kind === 'progress'); },
    async renameClass(from, to) {
      await this.migrate();
      const docs = await this.syncProgress(), src = docs.find(p => p.cls === from), dst = docs.find(p => p.cls === to);
      const students = (await this.listStudents()).filter(s => (s.cls || '') === from);
      if (students.length) await this.writeStudents(students.map(s => ({ email: s.email, cls: to })));
      const all = [...await this.listAssignments(), ...await this.listCourseShares()].filter(a => (a.cls || '') === from);
      for (const a of all) { a.cls = to; a.bound = to; await this.putAssignment(a); }
      if (src) {                                                  // 改名：记录跟着改；合并：原班记录留作历史
        if (dst) { src.cls = ''; src.done = true; } else { src.cls = to; if (src.name === from) src.name = to; }
        await this.putAssignment(src);
      }
      await this.syncProgress();
      return { students: students.length, assignments: all.length };
    },
    // 复习词汇链接按课另存一份，删掉布置记录也不丢
    async rememberLinks(lessonId, links) {
      const all = await this.getLinks(), cur = { ...all[lessonId] };
      Object.entries(links).forEach(([k, v]) => { if (v) cur[k] = v; });
      if (JSON.stringify(cur) !== JSON.stringify(all[lessonId] || {})) await this.putLinks({ ...all, [lessonId]: cur });
    },
    // 学生名下记的作业；还没记过（null）就按老办法看班级
    async assigned() {
      if (this._mine && Date.now() - this._mine.t < 10000) return this._mine.p;
      const p = (async () => {
        const me = await this.myRecord();
        if (!me || !Array.isArray(me.asg)) return null;
        return (await Promise.all(me.asg.map(c => this.getAssignment(c).catch(() => null)))).filter(Boolean);
      })();
      this._mine = { t: Date.now(), p };
      return p;
    },
    async hasAssigned(code) { const me = await this.myRecord(); return !!(me && (me.asg || []).includes(code)); },
  };

  // ---------- DEMO backend ----------
  const demoUser = () => {
    const u = lsGet('hsk3.demo.user', null); if (!u) return null;
    const st = lsGet('hsk3.demo.students', []).find(s => s.email === u.email);   // class comes from the student list
    return { ...u, name: (st && st.name) || u.name, cls: (st && st.cls) || '' };
  };
  const demo = {
    ...common,
    ...account,
    onAuth(cb) { this._cb = cb; cb(demoUser()); },
    async signIn(name, email) {
      email = String(email || '').trim().toLowerCase();
      if (!email) return;
      const role = isTeacherEmail(email) ? 'teacher' : 'student';
      lsSet('hsk3.demo.user', { email, name: name || email.split('@')[0], role }); this._cb(demoUser());
    },
    // assignments = a lesson handed to one class; students only get in through its link (?a=CODE)
    async getAssignment(code) { return lsGet('hsk3.demo.asg', {})[code] || null; },
    async listAssignments() { return Object.values(lsGet('hsk3.demo.asg', {})).filter(a => !a.kind); },
    // released course summaries are stored like assignments (kind: 'course'), one per course and class
    async listCourseShares() { return Object.values(lsGet('hsk3.demo.asg', {})).filter(a => a.kind === 'course'); },
    async listCoursesForClass(cls) { const mine = await this.assigned(); return (mine || Object.values(lsGet('hsk3.demo.asg', {})).filter(a => String(a.cls).toLowerCase() === String(cls || '').toLowerCase())).filter(a => a.kind === 'course' && a.open !== false); },
    async listForClass(cls) { const mine = await this.assigned(); return (mine || Object.values(lsGet('hsk3.demo.asg', {})).filter(a => !a.cls || String(a.cls).toLowerCase() === String(cls || '').toLowerCase())).filter(a => !a.kind && a.open !== false); },
    async myRecord() { const u = lsGet('hsk3.demo.user', null); return (u && lsGet('hsk3.demo.students', []).find(s => s.email === u.email)) || null; },
    async writeStudents(changes) { const all = lsGet('hsk3.demo.students', []); changes.forEach(c => Object.assign(all.find(s => s.email === c.email) || {}, c)); lsSet('hsk3.demo.students', all); },
    async getLinks() { return lsGet('hsk3.demo.links', {}); },
    async putLinks(x) { lsSet('hsk3.demo.links', x); },
    async listProgress() { return Object.values(lsGet('hsk3.demo.asg', {})).filter(a => a.kind === 'progress'); },
    async putAssignment(a) { const all = lsGet('hsk3.demo.asg', {}); all[a.code] = a; lsSet('hsk3.demo.asg', all); },
    async removeAssignment(code) { const all = lsGet('hsk3.demo.asg', {}); delete all[code]; lsSet('hsk3.demo.asg', all); },
    async listMine(email) { return Object.values(lsGet('hsk3.demo.subs', {})).filter(s => s.email === email); },
    async signOut() { localStorage.removeItem('hsk3.demo.user'); this._cb(null); },
    async loadLesson(id) {
      const o = lsGet('hsk3.demo.lesson.' + id, null);
      return o ? o.lesson : j(SITE_ROOT + 'lessons/' + id + '/lesson.json');
    },
    async loadKey(id) {
      const o = lsGet('hsk3.demo.lesson.' + id, null);
      if (o && o.key) return o.key;
      // answers are never part of the published site; locally they come from private/keys.js (testing only)
      const k = (window.HSK_KEYS || {})[id]; if (k) return k;
      throw new Error('no key');
    },
    async publishLesson(lesson, key) { lsSet('hsk3.demo.lesson.' + lesson.id, { lesson, key }); },
    async getSubmission(lessonId, email) { return lsGet('hsk3.demo.subs', {})[lessonId + '__' + email] || null; },
    async submit(sub) {
      const all = lsGet('hsk3.demo.subs', {}); const k = sub.lessonId + '__' + sub.email;
      if (all[k]) throw new Error('already submitted');
      all[k] = { ...sub, submittedAt: now() }; lsSet('hsk3.demo.subs', all); return all[k];
    },
    async listSubmissions() { return Object.values(lsGet('hsk3.demo.subs', {})); },
    async saveGrade(lessonId, email, g) {
      const all = lsGet('hsk3.demo.subs', {}); const k = lessonId + '__' + email;
      all[k] = { ...all[k], ...g, gradedAt: now() }; lsSet('hsk3.demo.subs', all);
    },
    async reopen(lessonId, email) { const all = lsGet('hsk3.demo.subs', {}); delete all[lessonId + '__' + email]; lsSet('hsk3.demo.subs', all); },
    async listStudents() { return lsGet('hsk3.demo.students', []); },
    async saveStudents(list) { const old = Object.fromEntries(lsGet('hsk3.demo.students', []).map(s => [s.email, s])); lsSet('hsk3.demo.students', list.map(s => ({ asg: [], sums: [], ...old[s.email], ...s }))); },
  };

  // ---------- FIREBASE backend ----------
  const fb = {
    ...common,
    ...account,
    _ready: null,
    _load() {
      if (this._ready) return this._ready;
      const v = '10.12.2', base = 'https://www.gstatic.com/firebasejs/' + v + '/';
      const load = src => new Promise((res, rej) => { const s = document.createElement('script'); s.src = base + src; s.onload = res; s.onerror = rej; document.head.appendChild(s); });
      this._ready = (async () => {
        await load('firebase-app-compat.js'); await Promise.all([load('firebase-auth-compat.js'), load('firebase-firestore-compat.js')]);
        firebase.initializeApp(C.firebase); this.auth = firebase.auth(); this.db = firebase.firestore();
      })();
      return this._ready;
    },
    async onAuth(cb) {
      await this._load();
      this.auth.onAuthStateChanged(async u => {
        if (!u) return cb(null);
        const email = u.email.toLowerCase();
        let role = 'denied', rec = {};
        if (isTeacherEmail(email)) role = 'teacher';
        else {
          try { const s = await this.db.collection('students').doc(email).get(); if (s.exists) { role = 'student'; rec = s.data(); } } catch (e) { }
        }
        cb({ email, name: rec.name || u.displayName || email, role, cls: rec.cls || '' });
      });
    },
    async signIn() { await this._load(); await this.auth.signInWithPopup(new firebase.auth.GoogleAuthProvider()); },
    async signOut() { await this._load(); await this.auth.signOut(); },
    async loadLesson(id) {
      await this._load();
      try {
        const d = await this.db.collection('lessons').doc(id).get();
        if (d.exists) {
          const lesson = JSON.parse(d.data().json);
          // the audio list (file names and track labels) always comes from the site's own lesson.json, so uploading the site is enough to change it
          try { const r = await fetch(SITE_ROOT + 'lessons/' + id + '/lesson.json?v=' + Math.floor(Date.now() / 60000), { cache: 'no-cache' }); if (r.ok) { const f = await r.json(); if (f.audio) lesson.audio = f.audio; } } catch (e) { }
          return lesson;
        }
      } catch (e) { }
      return j(SITE_ROOT + 'lessons/' + id + '/lesson.json');
    },
    async loadKey(id) {
      await this._load();
      const d = await this.db.collection('keys').doc(id).get();
      if (d.exists) return JSON.parse(d.data().json);
      throw new Error('no key');
    },
    async publishLesson(lesson, key) {
      await this._load();
      await this.db.collection('lessons').doc(lesson.id).set({ json: JSON.stringify(lesson), updatedAt: now() });
      await this.db.collection('keys').doc(lesson.id).set({ json: JSON.stringify(key), updatedAt: now() });
    },
    async getSubmission(lessonId, email) {
      await this._load(); const d = await this.db.collection('submissions').doc(lessonId + '__' + email).get(); return d.exists ? d.data() : null;
    },
    async submit(sub) {
      await this._load(); const ref = this.db.collection('submissions').doc(sub.lessonId + '__' + sub.email);
      const data = { ...sub, submittedAt: now() }; await ref.set(data); return data;
    },
    async listSubmissions() { await this._load(); const q = await this.db.collection('submissions').get(); return q.docs.map(d => d.data()); },
    async listMine(email) { await this._load(); const q = await this.db.collection('submissions').where('email', '==', email).get(); return q.docs.map(d => d.data()); },
    async getAssignment(code) { await this._load(); const d = await this.db.collection('assignments').doc(code).get(); return d.exists ? d.data() : null; },
    async listAssignments() { await this._load(); const q = await this.db.collection('assignments').get(); return q.docs.map(d => d.data()).filter(a => !a.kind); },
    async listCourseShares() { await this._load(); const q = await this.db.collection('assignments').get(); return q.docs.map(d => d.data()).filter(a => a.kind === 'course'); },
    async listCoursesForClass(cls) {
      await this._load(); const mine = await this.assigned();
      if (mine) return mine.filter(a => a.kind === 'course' && a.open !== false);
      if (!cls) return []; const q = await this.db.collection('assignments').where('cls', '==', cls).get(); return q.docs.map(d => d.data()).filter(a => a.kind === 'course' && a.open !== false);
    },
    async myRecord() {
      await this._load(); const u = this.auth.currentUser; if (!u || isTeacherEmail(u.email)) return null;
      try { const d = await this.db.collection('students').doc(u.email.toLowerCase()).get(); return d.exists ? d.data() : null; } catch (e) { return null; }
    },
    async writeStudents(changes) {
      await this._load();
      for (let i = 0; i < changes.length; i += 400) { const b = this.db.batch(); changes.slice(i, i + 400).forEach(({ email, ...f }) => b.set(this.db.collection('students').doc(email), f, { merge: true })); await b.commit(); }
    },
    async listProgress() { await this._load(); const q = await this.db.collection('assignments').where('kind', '==', 'progress').get(); return q.docs.map(d => d.data()); },
    async getLinks() { await this._load(); const d = await this.db.collection('lessons').doc('_links').get(); return d.exists ? JSON.parse(d.data().json) : {}; },
    async putLinks(x) { await this._load(); await this.db.collection('lessons').doc('_links').set({ json: JSON.stringify(x), updatedAt: now() }); },
    // what a student can start: the open assignments of their own class (+ those for every class); two equality queries so the security rules can verify them
    async listForClass(cls) {
      await this._load(); const mine = await this.assigned();
      if (mine) return mine.filter(a => a.kind !== 'course' && a.open !== false);
      const col = this.db.collection('assignments'); const out = {};
      for (const c of new Set([cls || '', ''])) { try { (await col.where('cls', '==', c).get()).docs.forEach(d => { const a = d.data(); if (!a.kind && a.open !== false) out[a.code] = a; }); } catch (e) { } }
      return Object.values(out);
    },
    async putAssignment(a) { await this._load(); await this.db.collection('assignments').doc(a.code).set(a); },
    async removeAssignment(code) { await this._load(); await this.db.collection('assignments').doc(code).delete(); },
    async saveGrade(lessonId, email, g) {
      await this._load(); await this.db.collection('submissions').doc(lessonId + '__' + email).update({ ...g, gradedAt: now() });
    },
    async reopen(lessonId, email) { await this._load(); await this.db.collection('submissions').doc(lessonId + '__' + email).delete(); },
    async listStudents() { await this._load(); const q = await this.db.collection('students').get(); return q.docs.map(d => ({ email: d.id, ...d.data() })); },
    async saveStudents(list) {
      await this._load();
      const cur = await this.db.collection('students').get(); const keep = new Set(list.map(s => s.email));
      const b = this.db.batch();
      cur.docs.forEach(d => { if (!keep.has(d.id)) b.delete(d.ref); });
      const had = new Set(cur.docs.map(d => d.id));          // 只改姓名和班级；名下记的作业保留
      list.forEach(s => b.set(this.db.collection('students').doc(s.email), { name: s.name || '', cls: s.cls || '', ...(had.has(s.email) ? {} : { asg: [], sums: [] }) }, { merge: true }));
      await b.commit();
      // keep the Apps Script's own copy of the roster up to date (it recognises students from it when the Firestore check fails)
      if (C.mailEndpoint) { try { let idToken = ''; try { idToken = await firebase.auth().currentUser.getIdToken(); } catch (e) { } fetch(C.mailEndpoint, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ action: 'roster', idToken, emails: list.map(s => s.email) }) }).catch(() => { }); } catch (e) { } }
    },
  };

  // Mail notification: Apps Script endpoint if configured, otherwise open a mailto: draft.
  async function notify(to, subject, body, html, logoUrl) {
    if (C.mailEndpoint) {
      // the teacher's Firebase login token goes along, so the Apps Script can check who is asking
      let idToken = ''; try { idToken = await firebase.auth().currentUser.getIdToken(); } catch (e) { }
      const payload = JSON.stringify({ idToken, to, subject, body, html: html || '', logoUrl: logoUrl || '' });
      let res;
      try { res = await fetch(C.mailEndpoint, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: payload }); }
      catch (e) { throw new Error('连不上发信脚本。最常见原因:Apps Script 部署时「谁可以访问」没有选「任何人」,或改过脚本后没有「新版本」重新部署。'); }
      const txt = (await res.text()).trim();
      if (txt === 'ok') return 'sent';
      if (/^forbidden/.test(txt)) throw new Error('发信脚本拒绝了这次请求(' + txt + '):要么脚本还是旧版本(请粘贴最新的 mail-appscript.gs 并「新版本」重新部署),要么现在登录的不是老师邮箱。');
      if (/<html|<!doctype/i.test(txt)) throw new Error('发信脚本返回了网页而不是结果:通常是部署权限不对(应选「任何人」),或脚本报错。');
      throw new Error(txt || '发信脚本没有返回结果');
    }
    // No sender configured: open a Gmail compose window with everything filled in (a bare mailto: link just
    // opens a blank tab on computers without a mail app), and keep a copy of the text on the clipboard.
    try { navigator.clipboard && navigator.clipboard.writeText(body).catch(() => { }); } catch (e) { }
    window.open('https://mail.google.com/mail/?view=cm&fs=1&to=' + encodeURIComponent(to) + '&su=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(body), '_blank');
    return 'gmail';
  }

  // Voice answers: the Apps Script saves the file into the teacher's Google Drive (after checking the student's login) and returns its id.
  async function uploadRecording(lessonId, fieldId, rec, uid) {
    if (!C.firebase) return { demo: true };                       // demo mode: the recording simply stays inside the submission
    await fb._load();
    const u = firebase.auth().currentUser; if (!u) throw new Error('登录已失效,请重新登录 · Phiên đăng nhập hết hạn');
    const email = u.email.toLowerCase(); const b64 = String(rec.data).split(',')[1] || '';
    const SZ = 600000, n = Math.max(1, Math.ceil(b64.length / SZ)); const base = lessonId + '__' + email + '__' + fieldId + '__' + (uid || 'x');
    for (let k = 0; k < n; k++) {                                  // every chunk is its own small document (Firestore limit ~1 MB per document); same id on a retry = overwritten, never duplicated
      await fb.db.collection('recordings').doc(base + '__' + k).set({ lessonId, email, fieldId, uid: uid || 'x', k, n, mime: rec.mime || 'audio/webm', dur: rec.dur || 0, data: b64.slice(k * SZ, (k + 1) * SZ), at: now() });
    }
    await fb.db.collection('recmeta').doc(base).set({ lessonId, email, fieldId, uid: uid || 'x', n, size: b64.length, at: now() });
    return { id: base, n };
  }
  // teacher: space used by recordings, and removing them (oldest graded ones first)
  async function listRecMeta() { await fb._load(); const q = await fb.db.collection('recmeta').get(); return q.docs.map(d => ({ id: d.id, ...d.data() })); }
  async function deleteRecording(m) {
    await fb._load(); const col = fb.db.collection('recordings'); const b = fb.db.batch();
    for (let k = 0; k < (m.n || 1); k++) b.delete(col.doc(m.id + '__' + k));
    b.delete(fb.db.collection('recmeta').doc(m.id)); await b.commit();
  }
  // teacher: every recording a student has stored for one lesson -> [{uid, fieldId, mime, url}] (url = a playable blob)
  async function listRecordings(lessonId, email) {
    if (!C.firebase) return [];
    await fb._load();
    const q = await fb.db.collection('recordings').where('email', '==', email).where('lessonId', '==', lessonId).get();
    const groups = {};
    q.docs.forEach(d => { const x = d.data(); (groups[x.fieldId + '|' + x.uid] = groups[x.fieldId + '|' + x.uid] || []).push(x); });
    const out = [];
    Object.values(groups).forEach(parts => {
      parts.sort((a, b) => a.k - b.k);
      if (parts.length < parts[0].n) return;                       // not all chunks have arrived yet
      const bin = parts.map(p => atob(p.data)).join(''); const bytes = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      out.push({ uid: parts[0].uid, fieldId: parts[0].fieldId, mime: parts[0].mime, dur: parts[0].dur, url: URL.createObjectURL(new Blob([bytes], { type: parts[0].mime })) });
    });
    return out;
  }
  // recordings waiting to be uploaded survive a closed tab: kept in IndexedDB (localStorage is far too small for audio)
  const recQueue = (() => {
    let db = null;
    const open = () => new Promise((res, rej) => { if (db) return res(db); const r = indexedDB.open('hsk3rec', 1); r.onupgradeneeded = () => r.result.createObjectStore('q'); r.onsuccess = () => { db = r.result; res(db); }; r.onerror = () => rej(r.error); });
    const write = async fn => { const d = await open(); return new Promise((res, rej) => { const t = d.transaction('q', 'readwrite'); fn(t.objectStore('q')); t.oncomplete = () => res(); t.onerror = () => rej(t.error); }); };
    return {
      put: (k, v) => write(s => s.put(v, k)).catch(() => { }),
      del: k => write(s => s.delete(k)).catch(() => { }),
      all: async prefix => { try { const d = await open(); return await new Promise(res => { const out = []; const r = d.transaction('q').objectStore('q').openCursor(); r.onsuccess = () => { const c = r.result; if (c) { if (String(c.key).startsWith(prefix)) out.push({ key: c.key, ...c.value }); c.continue(); } else res(out); }; r.onerror = () => res([]); }); } catch (e) { return []; } },
    };
  })();
  window.HSKStore = Object.assign(C.firebase ? fb : demo, { listRecMeta, deleteRecording, listRecordings, recQueue, loadLessonFile: async id => {      // the lesson.json file itself (fresh from the server), not the bundled data.js copy; data.js only as a fallback (file://)
      try { const r = await fetch(SITE_ROOT + 'lessons/' + id + '/lesson.json?v=' + Date.now(), { cache: 'no-store' }); if (r.ok) return await r.json(); } catch (e) { }
      return j(SITE_ROOT + 'lessons/' + id + '/lesson.json');
    }, notify, uploadRecording, isTeacherEmail, canAutoMail: !!C.mailEndpoint });
})();
