/* 课件工坊 · 讲者视图 + 课堂工具（激光笔 / 笔 / 荧光笔 / 橡皮 / 放大 / 黑白板）+ 回答顺序 + 学生端显示 + 课堂中改字
   老师页 (role=teacher / presenter=1) 把画面同步给学生（Firestore）和“学生同款窗口”（BroadcastChannel）。 */
(function () {
    'use strict';
    const P = window.CWP;
    if (!P || !P.project) return;
    if (P.params && P.params.get('embed') === '1') return;                      // the editor preview needs none of this
    const { h, $, $$, esc, STUDENT, MIRROR, PRES, LIVE, slides, project, lc, live } = P;
    const CW = window.CW;
    const W = 1920, H = 1080;
    let board = '', zoom = { s: 1, x: W / 2, y: H / 2 };
    let tool = 'cursor', color = '#E53935', pw = 6;
    const ink = {};                                   // key -> [{t:'pen'|'hl', c, w, p:[x,y,...]}]
    const slideId = () => slides[P.S].id;
    const inkKey = () => (board ? 'board_' + board : 's_' + slideId());
    const lcPost = m => { if (lc) { try { lc.postMessage(m); } catch (e) { /* ignore */ } } };
    const myEmail = () => ((live.user && live.user.email) || '').toLowerCase();
    const toast = t => { const d = h('div', { class: 'ctoast' }, t); ($('#app') || document.body).append(d); setTimeout(() => d.remove(), 2200); };
    const safe = (fn, name) => { try { fn(); } catch (e) { console.warn(name || 'presenter', e); } };

    // ------------------------------------------------------------------ layers (inside the scaled stage)
    function setupLayers() {
        const view = $('#view'); if (!view || $('#zl')) return;
        const zl = h('div', { id: 'zl' });
        view.parentNode.insertBefore(zl, view); zl.append(view);
        zl.append(h('div', { id: 'board' }), h('canvas', { id: 'ink', width: 2880, height: 1620 }), h('div', { id: 'laser' }));
    }
    const cv = () => $('#ink');
    function drawStroke(c, s, k) {
        const p = s.p; if (!p || p.length < 2) return;
        c.save(); c.lineCap = 'round'; c.lineJoin = 'round'; c.strokeStyle = s.c; c.lineWidth = s.w * k; c.globalAlpha = s.t === 'hl' ? 0.42 : 1;
        c.beginPath(); c.moveTo(p[0] * k, p[1] * k);
        if (p.length === 2) c.lineTo(p[0] * k + 0.1, p[1] * k);
        for (let i = 2; i < p.length; i += 2) c.lineTo(p[i] * k, p[i + 1] * k);
        c.stroke(); c.restore();
    }
    function redraw() {
        const el = cv(); if (!el) return;
        const c = el.getContext('2d'); c.clearRect(0, 0, el.width, el.height);
        const k = el.width / W;
        (ink[inkKey()] || []).forEach(s => drawStroke(c, s, k));
    }
    function applyBoard() { const b = $('#board'); if (b) b.className = board ? 'on ' + board : ''; }
    function applyZoom(z) {
        zoom = Object.assign({ s: 1, x: W / 2, y: H / 2 }, z || {});
        const zl = $('#zl'); if (!zl) return;
        zl.style.transformOrigin = zoom.x + 'px ' + zoom.y + 'px';
        zl.style.transform = zoom.s > 1 ? 'scale(' + zoom.s + ')' : 'none';
        setTimeout(renderMarks, 400);
    }
    let laserT = 0;
    function showLaser(l) {
        const d = $('#laser'); if (!d) return;
        if (!l || !l.on) { d.style.display = 'none'; return; }
        const zl = $('#zl'), m = $('#modal-root'), over = !!(m && m.firstElementChild && zl);          // 弹窗开着：红点挪到弹窗上面
        const home = over ? m.parentNode : zl; if (home && d.parentNode !== home) home.append(d);
        d.style.zIndex = over ? 90 : ''; d.style.display = 'block'; d.style.left = (l.x + (over ? zl.offsetLeft : 0)) + 'px'; d.style.top = (l.y + (over ? zl.offsetTop : 0)) + 'px';
        clearTimeout(laserT); laserT = setTimeout(() => { d.style.display = 'none'; }, 2500);
    }

    // ------------------------------------------------------------------ sending (teacher)
    let inkT = 0, lastUi = 0;
    function pushInk(key) {
        lcPost({ t: 'ink', key, strokes: ink[key] || [] });
        clearTimeout(inkT);
        inkT = setTimeout(() => { if (live.ref) live.ref.collection('ink').doc(key).set({ s: JSON.stringify(ink[key] || []) }).catch(() => { }); }, 250);
    }
    function sendUi(patch, throttle) {
        lcPost({ t: 'ui', patch });
        if (PRES && (patch.q !== undefined || patch.qa !== undefined || patch.ord !== undefined)) applyUi({ q: patch.q, qa: patch.qa, ord: patch.ord });
        if (!live.ref) return;
        if (throttle) { const n = Date.now(); if (n - lastUi < 220) return; lastUi = n; }
        live.ref.collection('ui').doc('cur').set(patch, { merge: true }).catch(() => { });
    }

    // ------------------------------------------------------------------ receiving (students + mirror)
    let subKey = '', unsub = null, laserTs = 0;
    function subInk() {
        if (!STUDENT) return;
        const key = inkKey(); redraw();
        if (MIRROR || !live.ref || key === subKey) return;
        if (unsub) { unsub(); unsub = null; }
        subKey = key;
        unsub = live.ref.collection('ink').doc(key).onSnapshot(d => { ink[key] = d.exists ? JSON.parse(d.data().s || '[]') : []; if (inkKey() === key) redraw(); }, () => { });
    }
    let qState = { q: null, list: [] }, ordView = null, turnView = null, jfTs = 0;
    function applyUi(u) {
        if (!u) return;
        if (u.board !== undefined && (u.board || '') !== board) { board = u.board || ''; applyBoard(); subKey = ''; subInk(); }
        if (u.zoom) applyZoom(u.zoom);
        if (u.laser && u.laser.ts !== laserTs) { laserTs = u.laser.ts; showLaser(u.laser); }
        if (u.q !== undefined) { qState.q = u.q; renderQ(); }
        if (u.qa !== undefined) { qState.list = u.qa || []; renderQ(); }
        if (u.ord !== undefined) { ordView = u.ord; renderOrd(); renderMarks(); renderScore(); }
        if (u.score !== undefined && !PRES) { score = u.score || {}; renderScore(); }
        if (u.cd !== undefined && !PRES) cdSet(u.cd);
        if (u.hint !== undefined && !PRES) { hintView = u.hint; paintBar(); }
        if (u.jf && !PRES && u.jf.ts !== jfTs) { jfTs = u.jf.ts; if (Date.now() - u.jf.ts < 6000) { stuJudge(); judgeFlash(u.jf.k); } }
    }

    // ------------------------------------------------------------------ live editing: text fixes made during the lesson reach everybody, and are kept for next time
    const courseId = (() => { const seg = decodeURIComponent(location.pathname).split('/').filter(Boolean); const last = seg[seg.length - 1] || ''; return /\.html?$/.test(last) ? (seg[seg.length - 2] || 'dev') : (last || 'dev'); })();
    const patches = {};
    const PKEY = 'cwpatch:' + courseId + ':' + ((project.meta && project.meta.build) || 0);
    function applyPatchLocal(sid, oid, val) {
        const sl = slides.find(s => s.id === sid); if (!sl) return;
        if (oid === 'notes') { sl.notes = val; return; }
        if (/~g$/.test(oid)) {          // position / size of a text box (made with the edit tool)
            const gid = oid.slice(0, -2), gr = CW.findObj(sl.objects || [], gid); if (!gr) return;
            try { Object.assign(gr.obj, JSON.parse(val)); } catch (e) { return; }
            const ge = slides[P.S] && slides[P.S].id === sid ? $('.o[data-id="' + gid + '"]') : null;
            if (ge) { ge.style.left = gr.obj.x + 'px'; ge.style.top = gr.obj.y + 'px'; ge.style.width = gr.obj.w + 'px'; ge.style.height = gr.obj.h + 'px'; }
            return;
        }
        const r = CW.findObj(sl.objects || [], oid); if (!r) return;
        r.obj.html = val;
        if (slides[P.S] && slides[P.S].id === sid) {
            const el = $('.o[data-id="' + oid + '"] > .tx');
            if (el && !el.isContentEditable) { el.innerHTML = r.obj.cloze ? CW.blankify(val) : val; if (P.cur && P.cur.recover) P.cur.recover(); }
        }
    }
    function savePatch(sid, oid, val) {
        patches['p_' + sid + '_' + oid] = val;
        try { localStorage.setItem(PKEY, JSON.stringify(patches)); } catch (e) { /* ignore */ }
        lcPost({ t: 'patch', sid, oid, val });
        if (live.db) live.db.collection('coursePatch').doc(courseId).set({ ['p_' + sid + '_' + oid]: val }, { merge: true }).catch(e => console.warn('patch', e));
    }
    let patchSub = false;
    function subPatches() {
        if (patchSub || !live.db) return; patchSub = true;
        live.db.collection('coursePatch').doc(courseId).onSnapshot(d => {
            const x = d.data() || {};
            Object.keys(x).forEach(k => { const m = /^p_([^_]+)_([^_]+)$/.exec(k); if (m) { patches[k] = x[k]; applyPatchLocal(m[1], m[2], x[k]); } });
        }, () => { });
    }
    function downloadPatches() {
        const blob = new Blob([JSON.stringify({ course: courseId, title: project.meta.title, at: new Date().toISOString(), patches }, null, 1)], { type: 'application/json' });
        const a = h('a', { href: URL.createObjectURL(blob), download: 'patches-' + courseId + '.json' }); document.body.append(a); a.click(); a.remove();
    }
    function bindEditing() {
        const view = $('#view'); if (!view) return;
        view.addEventListener('click', e => {
            if (tool !== 'edit') return;
            const tx = e.target.closest && e.target.closest('.o-box > .tx');
            if (!tx || tx.isContentEditable) { if (tx) e.stopPropagation(); return; }
            e.stopPropagation(); e.preventDefault();
            const oid = tx.parentElement.dataset.id, sid = slideId();
            const r = CW.findObj(slides[P.S].objects || [], oid); if (!r) return;
            tx.innerHTML = r.obj.html || '';                         // raw text (no blanks) while editing
            tx.contentEditable = 'true'; tx.focus(); tx.classList.add('editing');
            const box = tx.parentElement, obj = r.obj, grips = [];
            const grip = (kind, txt, title) => {                     // ✥ moves the text box, ⇲ changes its size (kept like a text fix: students and the next lesson see it)
                const g = h('div', { class: 'pgrip ' + kind, title }, txt); box.append(g); grips.push(g);
                g.addEventListener('pointerdown', e => {
                    e.preventDefault(); e.stopPropagation(); g.setPointerCapture(e.pointerId);
                    const s = (box.getBoundingClientRect().width / (obj.w || 1)) || 1, x0 = e.clientX, y0 = e.clientY, o0 = { x: obj.x, y: obj.y, w: obj.w, h: obj.h };
                    const mv = ev => { const dx = (ev.clientX - x0) / s, dy = (ev.clientY - y0) / s; if (kind === 'mv') { obj.x = o0.x + dx; obj.y = o0.y + dy; } else { obj.w = Math.max(40, o0.w + dx); obj.h = Math.max(24, o0.h + dy); } box.style.left = obj.x + 'px'; box.style.top = obj.y + 'px'; box.style.width = obj.w + 'px'; box.style.height = obj.h + 'px'; };
                    const up = () => { g.removeEventListener('pointermove', mv); g.removeEventListener('pointerup', up); savePatch(sid, oid + '~g', JSON.stringify({ x: +obj.x.toFixed(1), y: +obj.y.toFixed(1), w: +obj.w.toFixed(1), h: +obj.h.toFixed(1) })); toast('文字框位置/大小已保存，学生和下次上课都会看到'); };
                    g.addEventListener('pointermove', mv); g.addEventListener('pointerup', up);
                });
            };
            grip('mv', '✥', '拖动：移动文字框'); grip('rs', '⇲', '拖动：改文字框大小');
            const done = () => {
                grips.forEach(g => g.remove());
                tx.removeEventListener('blur', done); tx.contentEditable = 'false'; tx.classList.remove('editing');
                const html = tx.innerHTML.replace(/<div>/g, '<p>').replace(/<\/div>/g, '</p>');
                if (html !== r.obj.html) { applyPatchLocal(sid, oid, html); savePatch(sid, oid, html); toast('已修改，学生和下次上课都会看到'); }
                tx.innerHTML = r.obj.cloze ? CW.blankify(r.obj.html) : r.obj.html;
                if (P.cur && P.cur.recover) P.cur.recover();
            };
            tx.addEventListener('blur', done);
            tx.addEventListener('keydown', ev => { ev.stopPropagation(); if (ev.key === 'Escape') tx.blur(); });
        }, true);
    }

    // ------------------------------------------------------------------ question popup (everybody sees it; answers appear with the pixel avatars)
    function renderQ() {
        const q = qState.q; let box = $('#qpop');
        if (!q) { if (box) box.remove(); return; }
        const me = myEmail(), real = STUDENT && !MIRROR;
        const canAnswer = real && !q.closed && (q.mode === 'one' ? q.who === me : true);
        const sig = q.id + ':' + (q.closed ? 1 : 0) + ':' + canAnswer;
        if (!box || box.dataset.id !== sig) {
            const keep = box && $('textarea', box) ? $('textarea', box).value : '';
            if (box) box.remove();
            box = h('div', { id: 'qpop', 'data-id': sig },
                PRES ? h('button', { class: 'qx', title: '收回问题', onclick: () => recallQ() }, '✕') : null,
                h('div', { class: 'qhead' }, q.mode === 'one' && q.whoName ? '👉 ' + q.whoName + ' 回答' : '👥 全班回答'),
                h('div', { class: 'qt' }, q.text), h('div', { class: 'qa' }));
            if (canAnswer) {
                const ta = h('textarea', { placeholder: '请输入你的回答 · Gõ câu trả lời của em', rows: 2 }); ta.value = keep;
                const st = h('span', { class: 'qs' });
                box.append(h('div', { class: 'qin' }, ta, h('button', { onclick: () => { const v = ta.value.trim(); if (!v) return; if (live.sendResp) live.sendResp(q.slide, 'n:' + q.idx, v, 'note'); st.textContent = '✓ 已提交 Đã gửi'; } }, '提交 Gửi'), st));
            } else if (real && !q.closed) box.append(h('div', { class: 'qwait' }, q.mode === 'one' ? '请听 ' + (q.whoName || '同学') + ' 回答…' : ''));
            if (q.mode !== 'one' && !q.closed && !canAnswer && !real) box.append(h('div', { class: 'qwait' }, '等待学生回答…（答完或老师截止后公布）'));
            $('#app').append(box);
        }
        const qa = $('.qa', box); qa.innerHTML = '';
        (qState.list || []).forEach(x => qa.append(h('div', { class: 'qc' }, h('img', { src: P.avatarUrl(x.av), alt: '' }), h('div', null, h('b', null, x.name), h('span', null, x.val)))));
    }
    function recallQ() { activeQ = null; sendUi({ q: null, qa: [] }); renderSide(); }
    P.on('chnote', () => { if (STUDENT) paintBar(); }); P.on('ui', applyUi); P.on('live', () => renderScore());
    P.on('msg', m => {
        if (m.t === 'ui') applyUi(m.patch);
        else if (m.t === 'ink') { ink[m.key] = m.strokes || []; if (inkKey() === m.key) redraw(); }
        else if (m.t === 'patch') applyPatchLocal(m.sid, m.oid, m.val);
        else if (m.t === 'end' && MIRROR) { try { window.close(); } catch (e) { /* ignore */ } document.body.innerHTML = '<p style="color:#fff;font:24px sans-serif;padding:2rem">课堂已结束，可以关闭这个窗口。</p>'; }
    });
    P.on('render', () => { redraw(); subInk(); setTimeout(renderMarks, 60); });
    P.on('live', () => { if (STUDENT || PRES) subPatches(); });

    // ------------------------------------------------------------------ teacher: drawing
    function pt(e) { const r = cv().getBoundingClientRect(); return { x: +((e.clientX - r.left) / r.width * W).toFixed(1), y: +((e.clientY - r.top) / r.height * H).toFixed(1) }; }
    function setTool(t) {
        tool = t;
        const c = cv(); if (c) c.style.pointerEvents = (t === 'cursor' || t === 'edit') ? 'none' : 'auto';
        if (c) c.style.cursor = { laser: 'none', pen: 'crosshair', hl: 'crosshair', eraser: 'cell', zoom: 'zoom-in' }[t] || 'default';
        if (t !== 'laser') sendUi({ laser: { on: false, ts: Date.now() } });
        showLaser(null);
        watchModal(); laserCap();
        document.body.classList.toggle('editing', t === 'edit');
        $$('#ptool [data-tool]').forEach(b => b.classList.toggle('on', b.dataset.tool === t));
        const pal = $('#ppal'); if (pal) pal.style.display = (t === 'pen' || t === 'hl') ? 'flex' : 'none';
    }
    function bindDrawing() {
        const el = cv(); let curS = null, erasing = false;
        el.addEventListener('pointerdown', e => {
            const p = pt(e);
            if (tool === 'pen' || tool === 'hl') {
                el.setPointerCapture(e.pointerId);
                curS = { t: tool, c: tool === 'hl' ? '#FFE600' : color, w: tool === 'hl' ? 34 : pw, p: [p.x, p.y] };
                (ink[inkKey()] = ink[inkKey()] || []).push(curS); redraw();
            } else if (tool === 'eraser') { el.setPointerCapture(e.pointerId); erasing = true; eraseAt(p); }
            else if (tool === 'zoom') { if (zoom.s > 1) applyZoom({ s: 1 }); else applyZoom({ s: 2.2, x: p.x, y: p.y }); sendUi({ zoom: Object.assign({}, zoom) }); }
        });
        el.addEventListener('pointermove', e => {
            const p = pt(e);
            if (curS) { const n = curS.p.length; if (Math.hypot(p.x - curS.p[n - 2], p.y - curS.p[n - 1]) > 2) { curS.p.push(p.x, p.y); redraw(); } }
            else if (erasing) eraseAt(p);
            else if (tool === 'laser') { const l = { x: p.x, y: p.y, on: true, ts: Date.now() }; showLaser(l); sendUi({ laser: l }, true); }
        });
        const end = () => { if (curS) { curS = null; pushInk(inkKey()); } if (erasing) { erasing = false; pushInk(inkKey()); } };
        el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
        el.addEventListener('pointerleave', () => { if (tool === 'laser') { showLaser(null); sendUi({ laser: { on: false, ts: Date.now() } }); } });
    }
    // 弹窗（笔顺等）盖住了画布：激光笔选中时，在弹窗上铺一层接住鼠标
    function laserCap() {
        const m = $('#modal-root'), zl = $('#zl'); let cap = $('#lasercap');
        if (!(PRES && tool === 'laser' && m && m.firstElementChild && zl)) { if (cap) cap.remove(); return; }
        if (cap) return;
        const app = m.parentNode; cap = h('div', { id: 'lasercap', style: { position: 'absolute', left: 0, top: 0, right: 0, bottom: 0, zIndex: 80, cursor: 'none' } });
        cap.addEventListener('pointermove', e => { const r = app.getBoundingClientRect(), k = r.width / app.offsetWidth; const l = { x: +((e.clientX - r.left) / k - zl.offsetLeft).toFixed(1), y: +((e.clientY - r.top) / k - zl.offsetTop).toFixed(1), on: true, ts: Date.now() }; showLaser(l); sendUi({ laser: l }, true); });
        cap.addEventListener('pointerleave', () => { showLaser(null); sendUi({ laser: { on: false, ts: Date.now() } }); });
        app.append(cap);
    }
    let capWatch = null;
    function watchModal() { const m = $('#modal-root'); if (!PRES || capWatch || !m) return; capWatch = new MutationObserver(laserCap); capWatch.observe(m, { childList: true }); }
    function eraseAt(p) {
        const key = inkKey(), list = ink[key] || []; const r = 28 / Math.max(1, zoom.s);
        const keep = list.filter(s => !s.p.some((v, i) => i % 2 === 0 && Math.hypot(v - p.x, s.p[i + 1] - p.y) < r + s.w / 2));
        if (keep.length !== list.length) { ink[key] = keep; redraw(); }
    }
    function clearPage() { ink[inkKey()] = []; redraw(); pushInk(inkKey()); }
    function setBoard(b) { board = board === b ? '' : b; applyBoard(); redraw(); sendUi({ board }); }

    // ------------------------------------------------------------------ roster, answers
    const SIMS = [{ email: 'sim1@preview', name: '小明', av: 2 }, { email: 'sim2@preview', name: '小红', av: 10 }, { email: 'sim3@preview', name: '小华', av: 7 }];
    let simOn = false; const simResp = [];
    const cnName = n => { const m = String(n || '').match(/[\u3400-\u9fff\u00b7]+/g); return m ? m.join('') : String(n || ''); };
    const rosterOf = () => ((live.session && live.session.roster) || []).map(r => Object.assign({}, r, { name: cnName(r.name) })).concat(simOn ? SIMS : []);
    const avOf = email => { const r = rosterOf().find(x => x.email === email); return r ? r.av : 0; };
    const onlineEmails = () => rosterOf().filter(r => { if (r.email.endsWith('@preview')) return true; const m = live.members[r.email]; return m && !m.left && (Date.now() - (m.lastSeen || 0)) < 120000; }).map(r => r.email);
    const allResp = () => Object.values(live.resp || {}).concat(simResp);
    const respFor = (slide, key) => allResp().filter(r => r.slide === slide && r.key === key);
    const nameOf = email => { const r = rosterOf().find(x => x.email === email); return r ? r.name : email; };
    const qsOf = slide => { const out = {}; CW.walkObjs(slide.objects || [], o => { if (o.quiz && o.quiz.q) (out[o.quiz.q] = out[o.quiz.q] || []).push(o); }); return out; };
    P.htmlQuizData = (slide, info) => {
        const out = {};
        (info || []).forEach((q, qi) => {
            const key = String(qi + 1), right = q.ans >= 0 ? String.fromCharCode(65 + q.ans) : '';
            const rows = respFor(slide.id, 'q:' + key), opts = {}; let ok = 0;
            rows.forEach(r => { (opts[r.val] = opts[r.val] || []).push(P.avatarUrl(avOf(r.email))); if (r.val === right) ok++; });
            out[key] = { opts, right, ok, n: rows.length };
        });
        return out;
    };
    P.quizData = slide => {
        const out = {}, qs = qsOf(slide);
        Object.keys(qs).forEach(q => {
            const right = (qs[q].find(o => o.quiz.correct) || { quiz: {} }).quiz.opt;
            const rows = respFor(slide.id, 'q:' + q); const opts = {}; let ok = 0;
            rows.forEach(r => { (opts[r.val] = opts[r.val] || []).push(avOf(r.email)); if (r.val === right) ok++; });
            out[q] = { opts, right, ok, n: rows.length };
        });
        return out;
    };

    // ------------------------------------------------------------------ answer order (回答顺序): endless loop, not reset by changing page
    let ord = { list: [], i: 0, on: true, made: false, used: false }; let ordOpen = null, ordPos = null;
    const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
    function publishOrd() {
        const on = new Set(onlineEmails()); let nx = -1;
        for (let k = 1; k <= ord.list.length; k++) { const j = (ord.i + k) % ord.list.length; if (on.has(ord.list[j].e) && j !== ord.i) { nx = j; break; } }
        sendUi({ ord: { list: ord.list.map(x => ({ e: x.e, name: x.name, av: x.av, on: on.has(x.e) })), i: ord.i, nx, show: ord.on, pos: ordPos, open: !!ordOpen } });
    }
    function buildOrd(reshuffle) {
        const ro = rosterOf(), on = onlineEmails();
        const info = e => { const r = ro.find(x => x.email === e); return { e, name: r ? r.name : e, av: r ? r.av : 0 }; };
        if (reshuffle || (!ord.made && on.length >= 2)) {
            if (!reshuffle && on.length < 2) return;
            ord.list = shuffle(on.map(info)); ord.i = 0; ord.made = true; ord.used = false;
        } else if (ord.made) {
            const have = new Set(ord.list.map(x => x.e));
            on.forEach(e => { if (!have.has(e)) ord.list.push(info(e)); });              // late comers join at the end
            if (!simOn) ord.list = ord.list.filter(x => !x.e.endsWith('@preview'));
            if (ord.i >= ord.list.length) ord.i = 0;
        }
        publishOrd();
    }
    let ordRestored = false;
    function restoreOrd() {
        if (ordRestored || !live.ref) return; ordRestored = true;
        live.ref.collection('ui').doc('cur').get().then(d => {
            const o = (d.data() || {}).ord; if ((d.data() || {}).score) { score = d.data().score; renderScore(); }
            if (o && o.list && o.list.length && !ord.made) { ord.list = o.list.map(x => ({ e: x.e, name: cnName(x.name), av: x.av })); ord.i = o.i || 0; ord.made = true; ord.used = true; buildOrd(false); }
        }).catch(() => { });
    }
    function advanceOrd(force) {
        if (!ord.list.length || (!ord.on && !force)) return;
        const on = new Set(onlineEmails());
        for (let k = 1; k <= ord.list.length; k++) { const j = (ord.i + k) % ord.list.length; if (on.has(ord.list[j].e)) { ord.i = j; break; } }
        ord.used = true; selStu = null;          // 换人后，加分框又跟着轮到的同学走
        publishOrd(); renderSide(); renderMarks();
    }
    // ------------------------------------------------------------------ points (积分): the teacher gives them, everybody sees them
    let score = {}, scoreSeen = null;
    const scoreOf = e => score[e] || 0;
    let selStu = null;          // the student the +5 / +10 buttons are for (click an avatar); default: whose turn it is
    const selEmail = () => { const r = rosterOf(); if (selStu && r.some(x => x.email === selStu)) return selStu; const cu = ord.list[ord.i]; return cu ? cu.e : null; };
    function addScore(email, d) {
        if (!email) { toast('先点右边栏里的一位同学（或等轮到谁），再加分'); return; }
        if (!PRES || !email) return;
        score[email] = Math.max(0, scoreOf(email) + d);
        sendUi({ score: Object.assign({}, score) }); renderScore(); if (d > 0) cheer(); try { renderSide(); } catch (e) { /* ignore */ }
    }
    function cheer() { try { const a = new (window.AudioContext || window.webkitAudioContext)(), o = a.createOscillator(), g = a.createGain(); o.type = 'triangle'; o.frequency.setValueAtTime(660, a.currentTime); o.frequency.setValueAtTime(990, a.currentTime + .09); g.gain.setValueAtTime(.12, a.currentTime); g.gain.exponentialRampToValueAtTime(.001, a.currentTime + .35); o.connect(g); g.connect(a.destination); o.start(); o.stop(a.currentTime + .36); } catch (e) { /* no sound */ } }
    // ------------------------------------------------------------------ the students' bottom bar (semi-transparent): progress, own pixel friend + speech bubble, points, countdown, full screen
    let hintView = null, cd = null, hintSent = null, lastMy = null;
    const LVL = (() => { const mt = project.meta || {}; const m = /^(I{1,3})-/.exec(courseId) || /^(I{1,3})-/.exec(String(mt.title || '')); return +mt.level || (m ? m[1].length : 3); })();
    const fmtT = s => Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
    function beep() { try { const A = window.AudioContext || window.webkitAudioContext, c = new A(); [0, .25, .5].forEach(d => { const o = c.createOscillator(), g = c.createGain(); o.frequency.value = 880; g.gain.value = .12; o.connect(g); g.connect(c.destination); o.start(c.currentTime + d); o.stop(c.currentTime + d + .15); }); } catch (e) { /* silent */ } }
    function cdSet(c) {
        if (!c || !c.sec) { cd = null; tickCd(); return; }
        let t0 = Date.now();
        try { const k = 'cwcd_' + c.id, s = sessionStorage.getItem(k); if (s) t0 = +s; else { if (!PRES && Date.now() - c.id > (c.sec + 8) * 1000) { cd = null; tickCd(); return; } sessionStorage.setItem(k, String(t0)); } } catch (e) { /* ignore */ }
        cd = { id: c.id, sec: c.sec, end: t0 + c.sec * 1000 }; tickCd();
    }
    function tickCd() {
        const left = cd ? Math.max(0, Math.ceil((cd.end - Date.now()) / 1000)) : null;
        const sv = $('#scdv'); if (sv) { if (cd) { sv.style.visibility = 'visible'; sv.textContent = left > 0 ? '⏱ ' + fmtT(left) : '⏰ 时间到！'; sv.className = left <= 0 ? 'end' : left <= 10 ? 'low' : ''; } else { sv.style.visibility = 'visible'; sv.textContent = '⏱ 0:00'; sv.className = 'idle'; } }
        const ph = $('#pcdshow'); if (ph) ph.textContent = cd ? (left > 0 ? '剩余 ' + fmtT(left) : '时间到！') : '';
        if (cd && left === 0 && !cd.done) { cd.done = true; cd.clearAt = Date.now() + 6000; if (STUDENT || PRES) beep(); }
        if (cd && cd.clearAt && Date.now() > cd.clearAt) { cd = null; tickCd(); }
    }
    setInterval(tickCd, 300);
    function paintBar() {
        if (!STUDENT) return; const dock = $('#dock'); if (!dock) return;
        let bar = $('#sbar');
        if (!bar) {
            bar = h('div', { id: 'sbar' }, h('div', { id: 'sme' }, h('img', { alt: '' }), h('span', { class: 'sn' })), h('div', { id: 'sbub' }), h('b', { id: 'ssc' }), h('div', { id: 'scdv' }),
                h('button', { id: 'sfull', class: 'nav', title: '全屏', onclick: () => { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen().catch(() => { }); } }, '⛶'));
            dock.append(bar);
        }
        const fx = !!(project.meta && project.meta.fx);
        const r = rosterOf().find(x => x.email === myEmail()) || (fx ? { email: '', av: 0, name: 'Bạn' } : null), me = $('#sme'), sc = $('#ssc');
        me.style.display = sc.style.display = r ? '' : 'none';
        if (r) {
            me.querySelector('img').src = P.avatarUrl(r.av); me.querySelector('.sn').textContent = r.name;
            const v = '⭐ ' + scoreOf(r.email); if (sc.textContent !== v) { const up = lastMy !== null && scoreOf(r.email) > lastMy; sc.textContent = v; if (up) { sc.classList.remove('bump'); void sc.offsetWidth; sc.classList.add('bump'); } } lastMy = scoreOf(r.email);
        }
        const o = ordView, mine = o && o.list && o.list[o.i] && o.list[o.i].e === myEmail() && !MIRROR && o.show !== false, bub = $('#sbub');
        let key, html;
        if (mine) { key = 'turn'; html = '✋ 轮到你回答啦！ Đến lượt em!'; }
        else if (hintView && ((hintView.lines && hintView.lines.length) || hintView.text)) {
            key = 'hint' + (hintView.id || '');
            html = hintView.lines && hintView.lines.length ? hintView.lines.map((l, i) => '<div class="hq"><b>' + esc(String(l.q).replace(/^\s*(?:[(（]\d{1,2}[)）]|\d{1,2}\s*[.、．)）])\s*/, '')) + '</b>' + (l.opts && l.opts.length ? '<div class="ho">' + l.opts.map((x, k) => '<span>' + String.fromCharCode(65 + k) + '. ' + esc(x) + '</span>').join('') + '</div>' : '') + '</div>').join('') : esc(hintView.text);
        } else if (P.chNote) { key = 'note'; html = '你还没有选答案 · Em chưa chọn'; }
        else { key = 'def'; html = esc((project.meta && project.meta.bubble) || ('NEW HSK' + LVL + ' COURSE - 沉鱼汉语')); }
        if (bub.dataset.k !== key) { bub.dataset.k = key; bub.className = key.replace(/\d+$/, ''); bub.innerHTML = html; }
        tickCd();
    }
    function sendHint(h0) { hintSent = h0 ? Object.assign({ id: Date.now() }, h0) : null; sendUi({ hint: hintSent }); renderSide(); }
    function renderScore() { const old = $('#scorebar'); if (old) old.remove(); paintBar(); }
    // flash cards: ✔ = read correctly (point + next card), ✘ = wrong (turn the card over to show the pinyin and the meaning)
    const isFlash = () => { const sl = slides[P.S] || {}; return sl.type === 'flash' || /^html:s?flash/.test(sl.tag || ''); };
    const flashDoc = () => { try { const f = $('.o-html iframe'); return f && f.contentDocument; } catch (e) { return null; } };
    // 对 / 错 按钮跟着课件画面走：固定在内容框里靠下的位置（按 1280×720 的画面换算），窗口变大变小都不会掉出框外
    function placeJudge() {
        const jb = $('#jbar'), stg = $('#pstage'), view = $('#view .cw-stage'); if (!jb || !stg || !view) return;
        const v = view.getBoundingClientRect(), p = stg.getBoundingClientRect(), k = v.width / 1280;
        jb.style.transform = 'scale(' + k + ')';
        jb.style.left = (v.left - p.left + v.width / 2 - 164 * k) + 'px';
        jb.style.top = (v.top - p.top + v.height * 0.837) + 'px';
    }
    addEventListener('resize', () => requestAnimationFrame(placeJudge));
    function manual(n) { const cu = ord.list[ord.i]; if (cu) addScore(cu.e, n); else toast('还没有回答顺序，请直接点右边栏里同学的 +5 / +10'); }
    function judgeFlash(k) { const b = $('#jbar .' + (k === 'ok' ? 'jok' : 'jno')); if (!b) return; b.classList.remove('hit'); void b.offsetWidth; b.classList.add('hit'); }
    function stuJudge() {          // 学生 / 投屏窗口：同样位置的两个按钮（只看不点）
        if (!STUDENT) return;
        const view = $('#view .cw-stage'); let jb = $('#jbar');
        if (!isFlash() || !view) { if (jb) jb.remove(); return; }
        if (!jb) { jb = h('div', { id: 'jbar', class: 'stu' }, h('span', { class: 'jok' }, '✔ 对'), h('span', { class: 'jno' }, '✘ 错')); document.body.append(jb); }
        const v = view.getBoundingClientRect(), k = v.width / 1280;
        jb.style.transform = 'scale(' + k + ')'; jb.style.left = (v.left + v.width / 2 - 164 * k) + 'px'; jb.style.top = (v.top + v.height * 0.837) + 'px';
    }
    P.on('render', () => { setTimeout(stuJudge, 120); setTimeout(stuJudge, 900); });
    if (STUDENT) setInterval(stuJudge, 700);          // 刚进页面时画面还没排好 / 跟着老师翻页
    addEventListener('resize', () => setTimeout(stuJudge, 120));
    function flashWrong() {
        judgeFlash('no'); if (PRES) sendUi({ jf: { k: 'no', ts: Date.now() } });
        { const d0 = flashDoc(), b = d0 && d0.querySelector('[data-a=no]'); if (b) { b.click(); return; } }
        const d = flashDoc();
        if (d) { const sx = d.querySelector('.sx'); if (sx && sx.classList.contains('on')) return; const c = d.querySelector('[data-a=flip]'); if (c && !c.classList.contains('flip')) c.click(); return; }
        const c = $('.fcard'); if (c && !c.classList.contains('flip')) c.click();
    }
    function flashRight() {
        judgeFlash('ok'); if (PRES) sendUi({ jf: { k: 'ok', ts: Date.now() } });
        { const d0 = flashDoc(), b = d0 && d0.querySelector('[data-a=ok]'); if (b) { b.click(); return; } }
        const cu = ord.list[ord.i]; if (cu) addScore(cu.e, 1); else toast('还没有回答顺序，请直接点右边栏里同学的 +5 / +10');
        const d = flashDoc(); const nb = d && d.querySelector('[data-a=next]'); if (nb) nb.click(); else P.next();
    }
    // 课文问答答对自动加 10 分：学生在自己设备上答对的，公布答案时加给本人；没有人用设备答时，老师点中正确选项就加给当前回答的同学
    const paid = new Set();
    const pay = (key, email) => { if (email && !paid.has(key)) { paid.add(key); addScore(email, 10); } };
    P.on('quizreveal', () => { if (!PRES || !project.meta.fx) return; const sl = slides[P.S]; (P.htmlQuizInfo() || []).forEach((q, qi) => respFor(sl.id, 'q:' + (qi + 1)).forEach(r => { if (q.ans >= 0 && r.val === String.fromCharCode(65 + q.ans)) pay(sl.id + '|' + qi + '|' + r.email, r.email); })); });
    P.on('quizpick', m => { if (!PRES || !project.meta.fx) return; const sl = slides[P.S], q = (P.htmlQuizInfo() || [])[m.q], cu = ord.list[ord.i]; if (!q || q.ans !== m.o || respFor(sl.id, 'q:' + (m.q + 1)).length) return; if (!cu) return toast('还没有回答顺序，请直接点右边栏里同学的 +10'); pay(sl.id + '|' + m.q, cu.e); });
    P.on('judge', () => { if (!PRES) return; const cu = ord.list[ord.i]; if (cu) addScore(cu.e, 1); else toast('还没有回答顺序，请直接点右边栏里同学的 +5 / +10'); });
    // 语法快答、连词成句、填空题：答对自动 +5（每人每题只加一次；刷新讲者视图也不重复加）
    const paid5 = new Set((() => { try { return JSON.parse(sessionStorage.getItem('cw_paid5') || '[]'); } catch (e) { return []; } })());
    function pay5(key, email) { if (!email || paid5.has(key)) return; paid5.add(key); try { sessionStorage.setItem('cw_paid5', JSON.stringify(Array.from(paid5))); } catch (e) { /* ignore */ } addScore(email, 5); }
    const rightLesson = (key, val) => /^(选择题|舞狮|连词)/.test(key) && / ✓$/.test(String(val));
    function checkRight() {          // 学生在自己设备上答的：快答 / 连词当场判；填空公布答案后判
        if (!PRES || !project.meta.fx) return; const sl = slides[P.S]; if (!sl) return;
        const mine = allResp().filter(r => r.slide === sl.id);
        mine.forEach(r => { if (/^l:/.test(r.key) && rightLesson(r.key.slice(2), r.val)) pay5(sl.id + '|' + r.key + '|' + r.email, r.email); });
        if (P.czPublished && P.czPublished()) { const ans = P.czAnswersOf(sl); mine.forEach(r => { const a = /^c:/.test(r.key) && ans[r.key]; if (a && a.t && r.val === a.t) pay5(sl.id + '|' + r.key + '|' + r.email, r.email); }); }
    }
    setInterval(() => { try { checkRight(); } catch (e) { console.warn('pay', e); } }, 600);
    function payTurn(key) {          // 没有人用设备答、老师在自己屏幕上替当前同学点对了
        const sl = slides[P.S], cu = ord.list[ord.i]; if (respFor(sl.id, key).length) return;
        if (!cu) return toast('还没有回答顺序，请直接点右边栏里同学的 +5'); pay5(sl.id + '|' + key + '|' + cu.e, cu.e);
    }
    P.on('lessonpick', m => { if (PRES && project.meta.fx && rightLesson(m.key, m.val)) payTurn('l:' + m.key); });
    P.on('czpick', m => { if (PRES && project.meta.fx && m.right) payTurn(m.key); });
    // the side tab (hidden at the right edge; open it to see the whole order, drag it anywhere)
    function renderOrd() {
        const o = ordView; let tab = $('#ordtab'), panel = $('#ordpanel');
        if (!o || !o.list || !o.list.length || o.show === false) { if (tab) tab.remove(); if (panel) panel.remove(); renderMe(); return; }
        if (ordOpen === null) { try { ordOpen = localStorage.getItem('cw_ord_open') === '1'; } catch (e) { ordOpen = false; } }
        const follow = MIRROR && o.open !== undefined;                        // only the shared (Meet) window copies what the teacher does with it
        const pinned = false;                                                  // real students keep their own window: they may hide or drag it; only the shared (Meet) window follows the teacher
        const open = pinned ? true : follow ? !!o.open : ordOpen;
        const flip = v => { if (follow || pinned) return; ordOpen = v; try { localStorage.setItem('cw_ord_open', v ? '1' : '0'); } catch (e) { /* ignore */ } renderOrd(); if (PRES) publishOrd(); };
        if (pinned) { if (tab) tab.remove(); tab = null; }
        else if (!tab) { tab = h('button', { id: 'ordtab', title: '回答顺序' }, '👥'); $('#app').append(tab); }
        if (tab) tab.onclick = () => flip(!ordOpen);
        if (panel) panel.remove();
        renderMe();
        if (!open) return;
        const pos = pinned ? { x: 1700, y: 160 } : (follow && o.pos ? { x: o.pos.x, y: o.pos.y } : null) || (() => { try { return JSON.parse(localStorage.getItem('cw_ord_pos') || 'null'); } catch (e) { return null; } })() || { x: 1700, y: 160 };
        if (PRES) ordPos = { x: pos.x, y: pos.y };
        panel = h('div', { id: 'ordpanel', style: { left: pos.x + 'px', top: pos.y + 'px' } });
        const head = h('div', { class: 'ohead' }, '回答顺序', pinned ? null : h('button', { onclick: () => flip(false) }, '✕'));
        panel.append(head);
        o.list.forEach((x, k) => panel.append(h('div', { class: 'oi2' + (k === o.i ? ' cur' : '') + (k === o.nx ? ' nxt' : '') + (x.on ? '' : ' off') }, h('img', { src: P.avatarUrl(x.av), alt: '' }), h('span', null, x.name))));
        $('#app').append(panel);
        head.addEventListener('pointerdown', e => {
            if (e.target.tagName === 'BUTTON' || follow || pinned) return;
            const ar = $('#app').getBoundingClientRect(), sc = ar.width / W; const sx = e.clientX, sy = e.clientY, ox = pos.x, oy = pos.y;
            const mv = ev => { pos.x = Math.max(0, Math.min(W - 160, ox + (ev.clientX - sx) / sc)); pos.y = Math.max(0, Math.min(H - 200, oy + (ev.clientY - sy) / sc)); panel.style.left = pos.x + 'px'; panel.style.top = pos.y + 'px'; };
            const up = () => { document.removeEventListener('pointermove', mv); document.removeEventListener('pointerup', up); try { localStorage.setItem('cw_ord_pos', JSON.stringify(pos)); } catch (er) { /* ignore */ } if (PRES) { ordPos = { x: pos.x, y: pos.y }; publishOrd(); } };
            document.addEventListener('pointermove', mv); document.addEventListener('pointerup', up); e.preventDefault();
        });
    }
    // the notes of a vocabulary page: the 字源 blocks (type / parts / 本义 / 演变) as cards, anything else (the questions) as plain lines
    function notesHtml(sl) {
        const lines = String(sl.notes || '').split('\n').map(x => x.replace(/\s+$/, ''));
        const TYPE = /^(象形|指事|会意|形声|转注|假借)(.*)$/;
        const hanChars = Array.from(new Set(Array.from((sl.vocab && sl.vocab.han) || '').filter(c => /[\u3400-\u9fff]/.test(c))));
        const cards = []; const rest = []; let k = 0, cardNo = 0;
        while (k < lines.length) {
            let ch = '', head = null;
            if (/^[\u3400-\u9fff]$/.test(lines[k].trim()) && TYPE.test((lines[k + 1] || '').trim())) { ch = lines[k].trim(); k++; }
            const m = TYPE.exec((lines[k] || '').trim());
            if (!m) { rest.push(lines[k]); k++; continue; }
            if (!ch) ch = hanChars[cardNo] || '';
            const card = { ch, type: m[1], parts: m[2].trim(), ben: '', yan: '' }; k++;
            while (k < lines.length && /^(本义|演变)[：:]/.test(lines[k].trim())) { const mm = /^(本义|演变)[：:]\s*(.*)$/.exec(lines[k].trim()); if (mm[1] === '本义') card.ben = mm[2]; else card.yan = mm[2]; k++; }
            cards.push(card); cardNo++;
        }
        const html = cards.map(c => '<div class="zyc"><div class="zyh"><span class="zych">' + esc(c.ch) + '</span><span class="zyt">' + esc(c.type) + '</span>' + (c.parts ? '<span class="zyp">' + esc(c.parts) + '</span>' : '') + '</div>' +
            (c.ben ? '<div class="zyl"><b>本义：</b>' + esc(c.ben) + '</div>' : '') + (c.yan ? '<div class="zyl"><b>演变：</b>' + esc(c.yan) + '</div>' : '') + '</div>').join('');
        const other = rest.join('\n').trim();
        return html + (other ? '<div class="zyo">' + esc(other).replace(/\n/g, '<br>') + '</div>' : '');
    }
    function renderMe() { const old = $('#ordme'); if (old) old.remove(); paintBar(); }
    // avatar in front of the sentence / question being answered, or above the word of a flashcard
    function exampleP() {
        const sl = slides[P.S]; const ps = [];
        (sl.anim || []).forEach(a => { if (a.para) { const tx = $('.o[data-id="' + a.obj + '"] > .tx'); if (tx) { const kids = Array.from(tx.children).filter(c => c.tagName === 'P'); for (let i = a.para[0]; i <= a.para[1]; i++) if (kids[i]) ps.push(kids[i]); } } });
        const vis = ps.filter(p => getComputedStyle(p).visibility !== 'hidden' && !p.classList.contains('cwcov'));
        return vis[vis.length - 1] || null;
    }
    const ROWMARK = !(project.meta && project.meta.ordSide);
    function placeMark(el, who, below) {
        const zl = $('#zl'); if (!zl || !el) return;
        const zr = zl.getBoundingClientRect(), ratio = zr.width / W, r = el.getBoundingClientRect();
        const m = h('div', { class: 'ordmark' + (below ? ' nxt' : '') }, h('img', { src: P.avatarUrl(who.av), alt: '' }), h('span', null, who.name));
        if (below) { m.style.left = Math.max(4, (r.left - zr.left) / ratio - 10) + 'px'; m.style.top = ((r.bottom - zr.top) / ratio + 2) + 'px'; }
        else { m.style.left = Math.max(4, (r.left - zr.left) / ratio - 96) + 'px'; m.style.top = ((r.top - zr.top) / ratio - 4) + 'px'; }
        zl.append(m);
    }
    P.on('htmlready', () => renderMarks());
    function renderMarks() {
        if (P.htmlSend && !/^html:s?flash/.test(((slides[P.S] || {}).tag) || '')) P.htmlSend({ k: 'ord', list: null });
        $$('.ordmark').forEach(e => e.remove()); $$('.ordtag').forEach(e => e.remove()); $$('.clmark').forEach(e => e.remove());
        const o = ordView || { list: [], i: 0 }; if (o.show === false) return;
        const cu = o.list[o.i];
        const sl = slides[P.S], tn = STUDENT ? turnView : P.turn;
        if (!cu) { /* no order yet */ } else if (tn && tn.slide === sl.id && tn.mode === 'order') {
            const k0 = (tn.keys || [])[0] || '';
            let el = null;
            if (/^c:/.test(k0)) { const [, oid, idx] = k0.split(':'); const sp = $('.o[data-id="' + oid + '"] .cz[data-i="' + idx + '"]'); el = sp ? (sp.closest('p') || sp) : null; }
            else if (/^q:/.test(k0)) el = $('.qz[data-q="' + k0.slice(2) + '"]');
            placeMark(el, { name: tn.name, av: tn.av });
        } else if (/^html:s?flash/.test(sl.tag || '')) {
            const nx = o.list[o.nx];
            if (P.htmlSend) P.htmlSend({ k: 'ord', list: [{ name: cu.name, img: P.avatarUrl(cu.av) }], nx: nx && nx !== cu ? { name: nx.name, img: P.avatarUrl(nx.av) } : null });
        } else if (sl.type === 'flash') {
            const wrap = $('#view .fwrap'); const nx = o.list[o.nx];
            if (wrap) wrap.append(h('div', { class: 'ordtag row' }, h('div', null, h('img', { src: P.avatarUrl(cu.av), alt: '' }), h('span', null, cu.name)), nx && nx !== cu ? h('div', { class: 'nxt' }, h('img', { src: P.avatarUrl(nx.av), alt: '' }), h('span', null, nx.name)) : null));
        } else if (ROWMARK && (sl.anim || []).some(a => a.para)) { const ep = exampleP(); placeMark(ep, cu); const nx = o.list[o.nx]; if (nx && nx !== cu) placeMark(ep, nx, true); }   // level 3: a person on every example row
    }
    P.on('advance', () => {
        if (!PRES) return;
        const sl = slides[P.S], tag = sl.tag || '';
        if (sl.type === 'flash' || /^html:s?flash/.test(tag) || (ROWMARK && /vocab|grammar/.test(tag) && (sl.anim || []).some(a => a.para))) { if (ord.used) advanceOrd(false); ord.used = true; }          // levels 1/2 (meta.ordSide): only flash cards change the person by themselves
        renderMarks();
    });

    // ------------------------------------------------------------------ turn by turn on question pages (cloze / choice)
    const pageMode = {}, closedPages = {}, shownEmail = {}; let lastTurn = '', turnPrev = null; const simAsked = new Set(); let clView = null;
    function unitsOfPage() {
        const stage = $('#view .cw-stage'); if (!stage) return [];
        const out = [];
        $$('.o.cloze', stage).forEach(box => { const oid = box.dataset.id; $$('.tx > p', box).forEach((p, pi) => { const sp = $$('.cz', p); if (sp.length) out.push({ kind: 'c', key: 'u:' + oid + ':' + pi, keys: sp.map(s => 'c:' + oid + ':' + s.dataset.i) }); }); });
        if (!out.length) { const seen = {}; $$('.qz', stage).forEach(e => { const q = e.dataset.q; if (!seen[q]) { seen[q] = 1; out.push({ kind: 'q', key: 'q:' + q, keys: ['q:' + q] }); } }); }
        return out;
    }
    function updateTurn() {
        if (!PRES) return;
        const sl = slides[P.S], us = unitsOfPage(); let tn = null, fl = null, cl = null;
        if (us.length) {
            const mode = pageMode[sl.id] || 'class';
            if (mode === 'order' && ord.list.length) {
                const isDone = u => u.keys.some(k => respFor(sl.id, k).length);
                if (turnPrev && turnPrev.slide === sl.id) { const pu = us.find(u => u.key === turnPrev.ukey); if (pu && isDone(pu)) { advanceOrd(true); turnPrev = null; } }
                fl = {}; let cu = null;
                us.forEach(u => { if (isDone(u)) u.keys.forEach(k => { const r = respFor(sl.id, k)[0]; if (r) fl[k] = r.val; }); else if (!cu) cu = u; });
                const who = ord.list[ord.i];
                if (cu && who) {
                    tn = { slide: sl.id, mode: 'order', ukey: cu.key, key: cu.key, keys: cu.keys, who: who.e, name: who.name, av: who.av };
                    turnPrev = tn;
                    if (simOn && who.e.endsWith('@preview') && !simAsked.has(sl.id + cu.key)) {
                        simAsked.add(sl.id + cu.key);
                        setTimeout(() => {
                            cu.keys.forEach(k => { if (respFor(sl.id, k).length) return; const val = /^q:/.test(k) ? (qsOf(sl)[k.slice(2)] || [{ quiz: { opt: 'A' } }])[0].quiz.opt : '（模拟回答）'; simResp.push({ slide: sl.id, key: k, val, email: who.e, name: who.name, ts: Date.now(), type: /^q:/.test(k) ? 'quiz' : 'cloze' }); });
                            renderSide(); updateTurn();
                        }, 2200);
                    }
                } else turnPrev = null;
            } else turnPrev = null;
        } else turnPrev = null;
        const sig = JSON.stringify([tn, fl, cl]);
        if (sig !== lastTurn) { lastTurn = sig; P.turn = tn; P.fills = fl; P.cls = cl; P.post(); renderMarks(); }
    }
    let appliedFills = {};
    function applyFills(fl) {
        Object.keys(appliedFills).forEach(k => { if (!fl || fl[k] === undefined) { const m = /^c:([^:]+):(\d+)$/.exec(k); const sp = m && $('.o[data-id="' + m[1] + '"] .cz[data-i="' + m[2] + '"]'); if (sp && sp._raw) { sp.textContent = sp._raw; sp.classList.remove('sel'); } } });
        appliedFills = fl ? Object.assign({}, fl) : {};
        if (!fl) return;
        Object.keys(fl).forEach(k => {
            const m = /^c:([^:]+):(\d+)$/.exec(k); if (!m) return;
            const sp = $('.o[data-id="' + m[1] + '"] .cz[data-i="' + m[2] + '"]'); if (!sp) return;
            if (!sp._raw) sp._raw = sp.textContent;
            if (sp.querySelector('input')) return;
            sp.textContent = fl[k]; sp.classList.remove('ok', 'bad'); sp.classList.add('sel'); sp.dataset.locked = '1';
        });
    }
    P.canAnswer = (kind, key) => {
        if (!STUDENT || MIRROR) return true;
        const sl = slides[P.S], tn = turnView;
        if (kind === 'c' && clView && clView.slide === sl.id && clView.closed) { toast('已截止 · Đã hết giờ'); return false; }
        if (!tn || tn.slide !== sl.id || tn.mode !== 'order') return true;
        if (tn.who !== myEmail()) { toast('现在轮到 ' + tn.name + ' 回答'); return false; }
        if (kind === 'c') return (tn.keys || []).includes('c:' + key);
        if (kind === 'q') return tn.key === 'q:' + key;
        return true;
    };
    P.on('applied', st => { turnView = st ? st.tn || null : null; clView = st ? st.cl || null : null; applyFills(st && st.fl); if (clView && clView.slide === slides[P.S].id && clView.closed) $$('.cz').forEach(s => { s.dataset.locked = '1'; }); renderMarks(); renderMe(); });

    // ------------------------------------------------------------------ teacher: answers, auto reveal, simulated students
    let lastQA = '';
    function syncQA() {
        if (!PRES || !activeQ) return;
        const ans = respFor(activeQ.slide, 'n:' + activeQ.idx).sort((x, y) => (x.ts || 0) - (y.ts || 0));
        const on = onlineEmails();
        if (activeQ.mode === 'class' && !activeQ.closed && on.length && on.every(em => ans.some(r => r.email === em))) activeQ.closed = true;
        const visible = activeQ.mode === 'one' ? ans.filter(r => r.email === activeQ.who) : (activeQ.closed ? ans : []);
        const list = visible.map(r => ({ name: nameOf(r.email), av: avOf(r.email), val: r.val }));
        const sig = JSON.stringify([list, activeQ.closed]);
        if (sig !== lastQA) { lastQA = sig; sendUi({ q: activeQ, qa: list }); }
    }
    function sendQ(q, mode) {
        const cu = ord.list[ord.i];
        activeQ = Object.assign({}, q, { mode, closed: false, who: mode === 'one' && cu ? cu.e : null, whoName: mode === 'one' && cu ? cu.name : '' });
        lastQA = ''; sendUi({ q: activeQ, qa: [] }); simRespondQ(); renderSide();
    }
    let autoOn = true;
    // 自动公布只数“这次翻到本页以后”交的答案：同一节课里的作答记录会一直留着，上一遍做过的不能算“做完了”（用库里记录的变化判断，不比两台电脑的钟）
    let ansOld = null, ansPage = null, ansLoaded = false;
    const ansSnap = () => new Map(Object.entries(live.resp || {}).map(([id, r]) => [id, r.ts]));
    function ansEnter() { const sl = slides[P.S]; if (!sl || ansPage === sl.id) return; ansPage = sl.id; ansOld = ansLoaded ? ansSnap() : null; }
    P.on('render', ansEnter);
    P.on('resp', () => { ansEnter(); if (!ansLoaded) { ansLoaded = true; ansOld = ansSnap(); } });          // 第一次读到记录时里面已有的都是旧的
    const answered = (sid, key, em) => respFor(sid, key).some(r => r.email === em && !(ansOld && ansOld.get(sid + '__' + key + '__' + em) === r.ts));
    function checkCz() {
        if (!PRES || !autoOn || P.czPublished()) return;
        const sl = slides[P.S], stage = $('#view .cw-stage'); if (!stage || (pageMode[sl.id] || 'class') === 'order') return;
        let covered = false; CW.walkObjs(sl.objects || [], o => { if (o.cloze && o.cloze.cover) covered = true; }); if (covered) return;          // answer boxes on this page: the teacher decides when they appear
        const keys = $$('.cz', stage).map(sp => 'c:' + sp.closest('.o').dataset.id + ':' + sp.dataset.i); if (!keys.length) return;
        const on = onlineEmails(); if (!on.length) return;
        if (on.every(em => keys.every(k => answered(sl.id, k, em)))) P.czPublish();
    }
    function checkAuto() {
        safe(checkCz, 'cz');
        if (PRES && autoOn && /^html:quiz/.test((slides[P.S] || {}).tag || '') && P.htmlQuizInfo && P.htmlQuizInfo() && !P.htmlQuizDone()) {
            const sl = slides[P.S], info = P.htmlQuizInfo(), on = onlineEmails();
            if (info.length && on.length && on.every(em => info.every((q, qi) => answered(sl.id, 'q:' + (qi + 1), em)))) P.htmlQuizReveal();
            return;
        }
        if (!PRES || !autoOn || !P.cur || !P.cur.hasQuiz) return;
        const st = P.cur.state(); if (st && st.rv) return;
        const sl = slides[P.S]; if ((pageMode[sl.id] || 'class') === 'order') return;
        const qs = Object.keys(qsOf(sl)); const on = onlineEmails();
        if (!qs.length || !on.length) return;
        if (on.every(em => qs.every(q => answered(sl.id, 'q:' + q, em)))) P.cur.quizReveal();
    }
    function simRespondQ() {
        if (!simOn || !activeQ) return;
        const q = activeQ, texts = ['我觉得是这样。', 'Em nghĩ là vậy ạ.', '我不太确定……', '我喜欢！'];
        SIMS.forEach((s, k) => {
            if (q.mode === 'one' && q.who !== s.email) return;
            setTimeout(() => { if (!activeQ || activeQ.id !== q.id) return; simResp.push({ slide: q.slide, key: 'n:' + q.idx, val: texts[(k + (q.idx || 0)) % texts.length], email: s.email, name: s.name, ts: Date.now(), type: 'note' }); syncQA(); renderSide(); }, 1500 + k * 1800);
        });
    }
    // 练习游戏：把全班成绩（含模拟学生）排好送进游戏页的排行榜
    let rankSig = '';
    setInterval(() => {
        const g = PRES && P.htmlGame && P.htmlGame(); if (!g) { rankSig = ''; return; }
        const sl = slides[P.S], key = 'l:游戏';
        if (simOn) SIMS.forEach((s, k) => {
            let r = simResp.find(x => x.email === s.email && x.slide === sl.id && x.key === key);
            if (!r || r.ts < g.t0) { if (!g.on) return; if (r) simResp.splice(simResp.indexOf(r), 1); r = { slide: sl.id, key, val: '0/0', email: s.email, name: s.name, ts: Date.now(), type: 'lesson' }; simResp.push(r); }
            if (/✓/.test(r.val)) return; let [a, b] = r.val.split('/').map(Number);
            if (!g.on) { r.val = a + '/' + b + ' ✓'; return; }
            if (Math.random() < .28 + .06 * (k % 3)) { b++; if (Math.random() < .8 - .1 * (k % 3)) a++; r.val = a + '/' + b; }
        });
        const list = respFor(sl.id, key).filter(r => (r.ts || 0) >= g.t0 - 3000).map(r => ({ name: nameOf(r.email), val: String(r.val) }))
            .sort((x, y) => parseInt(y.val) - parseInt(x.val) || (+x.val.split('/')[1] || 0) - (+y.val.split('/')[1] || 0));
        const sig = sl.id + JSON.stringify(list);
        if (sig !== rankSig) { rankSig = sig; P.htmlSend({ k: 'rank', list }); renderSide(); }
    }, 900);
    function simRespondQuiz() {
        if (simOn) { const sl2 = slides[P.S];          // 课堂小练习（快速选择、连词成句）：模拟学生也交答案
            SIMS.forEach((s, k) => setTimeout(() => { if (slides[P.S] !== sl2) return; (P.htmlItems && P.htmlItems() || []).forEach(it => { const key = 'l:' + it.key; if (simResp.some(r => r.email === s.email && r.slide === sl2.id && r.key === key)) return; simResp.push({ slide: sl2.id, key, val: it.vals[Math.floor(Math.random() * it.vals.length)], email: s.email, name: s.name, ts: Date.now(), type: 'lesson' }); }); renderSide(); }, 1800 + k * 900));
        }
        const ch0 = simOn && CW.choiceOf(slides[P.S]);
        if (ch0) {          // 看图点选页（选择 / 连线）：模拟学生也点答案
            const sl3 = slides[P.S];
            SIMS.forEach((s, k) => setTimeout(() => {
                if (slides[P.S] !== sl3) return;
                (ch0.kind === 'pick' ? [{ key: 'q:1', vals: ch0.opts.map(o => o.label) }] : ch0.items.map((it, i) => ({ key: 'q:' + (i + 1), vals: ch0.letters }))).forEach(q => { if (simResp.some(r => r.email === s.email && r.slide === sl3.id && r.key === q.key)) return; simResp.push({ slide: sl3.id, key: q.key, val: q.vals[Math.floor(Math.random() * q.vals.length)], email: s.email, name: s.name, ts: Date.now(), type: 'pick' }); });
                renderSide(); checkAuto();
            }, 2000 + k * 1500));
            return;
        }
        if (simOn && $('#view .cw-stage .cz') && (pageMode[(slides[P.S] || {}).id] || 'class') !== 'order') {        // fill-in-the-blank page: the simulated students fill the blanks too
            const sl1 = slides[P.S];
            SIMS.forEach((s, k) => setTimeout(() => {
                if (slides[P.S] !== sl1) return;
                $$('#view .cw-stage .cz').forEach(sp => {
                    const host = sp.closest('.o'), key = 'c:' + host.dataset.id + ':' + sp.dataset.i;
                    if (simResp.some(r => r.email === s.email && r.slide === sl1.id && r.key === key)) return;
                    const o = (CW.findObj(sl1.objects, host.dataset.id) || {}).obj, bank = (o && o.cloze && o.cloze.bank && o.cloze.bank.length) ? o.cloze.bank : CW.bankFromBoxes(sl1);
                    const val = bank.length ? bank[Math.floor(Math.random() * bank.length)].t : '（模拟回答）';
                    simResp.push({ slide: sl1.id, key, val, email: s.email, name: s.name, ts: Date.now(), type: 'cloze' });
                });
                renderSide(); checkAuto();
            }, 2000 + k * 1500));
        }
        if (simOn && /^html:quiz/.test((slides[P.S] || {}).tag || '')) {                 // the quiz page made by the assistant: the simulated students answer too
            const sl0 = slides[P.S];
            SIMS.forEach((s, k) => setTimeout(() => {
                if (slides[P.S] !== sl0) return;
                const info = P.htmlQuizInfo && P.htmlQuizInfo(); if (!info) return;
                info.forEach((q, qi) => { const key = 'q:' + (qi + 1); if (simResp.some(r => r.email === s.email && r.slide === sl0.id && r.key === key)) return; simResp.push({ slide: sl0.id, key, val: String.fromCharCode(65 + Math.floor(Math.random() * Math.max(1, q.n))), email: s.email, name: s.name, ts: Date.now(), type: 'quiz' }); });
                renderSide(); checkAuto();
            }, 2500 + k * 1500));
            return;
        }
        if (!simOn || !P.cur || !P.cur.hasQuiz) return;
        const sl = slides[P.S], qs = qsOf(sl); if ((pageMode[sl.id] || 'class') === 'order') return;
        SIMS.forEach((s, k) => setTimeout(() => {
            if (slides[P.S] !== sl) return;
            Object.keys(qs).forEach(q => {
                if (simResp.some(r => r.email === s.email && r.slide === sl.id && r.key === 'q:' + q)) return;
                const opts = Array.from(new Set(qs[q].map(o => o.quiz.opt))).sort();
                simResp.push({ slide: sl.id, key: 'q:' + q, val: opts[Math.floor(Math.random() * opts.length)], email: s.email, name: s.name, ts: Date.now(), type: 'quiz' });
            });
            renderSide(); checkAuto();
        }, 2000 + k * 1500));
    }

    // ------------------------------------------------------------------ teacher: presenter console
    function buildPresenter() {
        const mkTool = (k, ic, title) => h('button', { 'data-tool': k, title, class: 'pt', onclick: () => setTool(k) }, ic);
        const act = (ic, title, fn, id) => h('button', { class: 'pt', title, id, onclick: fn }, ic);
        const colors = ['#E53935', '#1E88E5', '#222222', '#2E9B57', '#FB8C00'];
        const pal = h('div', { id: 'ppal' }, colors.map(c => h('button', { class: 'dot', style: { background: c }, onclick: e => { color = c; $$('#ppal .dot').forEach(d => d.classList.toggle('on', d === e.currentTarget)); } })),
            h('button', { class: 'wd', title: '细', onclick: () => { pw = 4; } }, '·'), h('button', { class: 'wd', title: '粗', onclick: () => { pw = 10; } }, '●'));
        const tools = h('div', { id: 'ptool' },
            mkTool('cursor', '🖱', '光标（Esc）'), mkTool('laser', '🔴', '激光笔（L）'), mkTool('pen', '✏️', '笔（P）'), mkTool('hl', '🖍', '荧光笔（H）'), mkTool('eraser', '🧽', '橡皮（E）'),
            act('🗑', '清除本页的笔迹', clearPage), mkTool('zoom', '🔍', '放大（Z）：点一下放大，再点还原'),
            act('⬛', '黑板（B）', () => setBoard('black')), act('⬜', '白板（W）', () => setBoard('white')),
            h('span', { class: 'sep' }), mkTool('edit', '✎', '修改文字：点文字框直接改（学生和下次上课都会看到）'),
            h('span', { class: 'sep' }), act('▦', '所有页面（G）', openGrid), act('🪟', '打开“学生同款窗口”（Meet 共享 / 录制用）', openMirror), act('⛶', '全屏', () => { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen(); }),
            pal, h('span', { class: 'grow' }), LIVE ? h('button', { class: 'btn end', title: '下课：结束课堂并关闭这个窗口', onclick: endClass }, '结束课堂') : null);
        const foot = h('div', { id: 'pfoot' }, act('◀', '上一页', () => { if (P.S > 0) P.goTo(P.S - 1); }), h('span', { id: 'ppos' }), act('▶', '下一页（直接换页，不用点完动画和挡条）', () => { if (P.S < slides.length - 1) P.goTo(P.S + 1); }),
            h('span', { id: 'pstep' }), h('span', { id: 'pscore' }, h('button', { class: 'btn sc-ok', id: 'sc-ok', title: '读对了：给当前同学加 1 分，并翻到下一张（Y）', onclick: flashRight }, '✔ 对 +1'), h('button', { class: 'btn sc-no', id: 'sc-no', title: '读错了：翻面看拼音和意思（X）', onclick: flashWrong }, '✘ 错')), h('span', { class: 'grow' }), h('label', { id: 'pauto', title: '全部在线学生答完选择题就自动显示答案' }, h('input', { type: 'checkbox', checked: true, onchange: e => { autoOn = e.target.checked; checkAuto(); } }), ' 答完自动显示答案'),
            h('button', { class: 'btn', id: 'prev-rv', onclick: () => P.cur && P.cur.quizReveal && P.cur.quizReveal() }, '显示答案 ✅'));
        const side = h('aside', { id: 'pside' },
            h('section', null, h('h4', null, '下一步'), h('div', { id: 'pnext' }), h('div', { id: 'pnextl' })),
            h('section', { id: 'pcdsec' }, h('h4', null, '⏱ 倒计时（学生底部条同步计时）'), h('div', { id: 'pcd' })),
            h('section', { id: 'phsec' }, h('h4', null, '💬 学生的提示气泡'), h('div', { id: 'phint' })),
            h('section', null, h('h4', { class: 'rowh' }, h('span', null, '备注（点一下可以改）')), h('div', { id: 'pnotes' })),
            h('section', { id: 'pqsec' }, h('h4', null, '提问（点“发给全班”让学生打字回答）'), h('div', { id: 'pq' })),
            h('section', { id: 'pmsec' }, h('h4', null, '本页回答方式'), h('div', { id: 'pmode' })),
            h('section', null, h('h4', { class: 'rowh' }, h('span', { id: 'pstuh' }, '学生'), h('span', { id: 'pstuadd' }, h('button', { title: '给框住的同学加 5 分', onclick: () => { addScore(selEmail(), 5); selStu = null; } }, '+5'), h('button', { title: '给框住的同学加 10 分', onclick: () => { addScore(selEmail(), 10); selStu = null; } }, '+10'))), h('div', { id: 'pstu' }), h('div', { id: 'pord' })),
            h('section', { id: 'pasec' }, h('h4', null, '本页学生作答（按完成先后）'), h('div', { id: 'pans2' })),
            h('section', null, h('button', { class: 'btn sm', onclick: downloadPatches, title: '把上课时改过的文字存成文件，回课件工坊“导入课堂中的修改”' }, '⬇ 下载课堂中的修改'), ' ', h('button', { class: 'btn sm', title: '已经合并进课件并重新导出后，清掉网站上保存的修改', onclick: () => { if (!confirm('清除网站上保存的所有课堂修改？（请先下载并合并回课件）')) return; Object.keys(patches).forEach(k => delete patches[k]); try { localStorage.removeItem(PKEY); } catch (e) { /* ignore */ } if (live.db) live.db.collection('coursePatch').doc(courseId).delete().catch(() => { }); toast('已清除'); } }, '清除')));
        const stage = h('div', { id: 'pstage' });
        const root = h('div', { id: 'pres' }, tools, stage, foot, side);
        document.body.prepend(root);
        stage.append($('#appbox'));
        P.applyScale(); addEventListener('resize', P.applyScale);
        new ResizeObserver(() => P.applyScale()).observe(stage);
        setTool('cursor');
    }
    async function endClass() {
        if (!confirm('下课：结束这个课堂并关闭窗口？（学生会被请出）')) return;
        try {
            if (live.ref) {
                await live.ref.update({ open: false, started: false, final: Object.assign({}, score), endedAt: Date.now() });
                const ms = await live.ref.collection('members').get(); const b = live.db.batch(); ms.docs.forEach(d => b.delete(d.ref)); await b.commit();
                const se = (await live.ref.get()).data();          // 下课：这个班不能再打开整课课件
                if (se && se.courseId && window.firebase) await live.db.collection('courseKeys').doc(se.courseId).set({ allow: firebase.firestore.FieldValue.arrayRemove(se.cls) }, { merge: true });
            }
        } catch (e) { console.warn('end', e); }
        lcPost({ t: 'end' });
        try { window.close(); } catch (e) { /* ignore */ }
        document.body.innerHTML = '<p style="color:#fff;background:#2b231d;font:22px sans-serif;padding:2rem;height:100vh">课堂已结束，可以关闭这个窗口。</p>';
    }
    function openMirror() {
        const u = new URL(location.href); u.searchParams.delete('presenter'); u.searchParams.set('role', 'mirror'); u.searchParams.set('fit', '1'); u.searchParams.set('live', P.CODE);
        window.open(u.href, 'cw_mirror', 'width=1280,height=720');
    }
    // all pages: like PowerPoint's slide sorter (sections on the left, thumbnails on the right)
    function openGrid() {
        const root = $('#modal-root'); root.innerHTML = '';
        let ov = null; const close = () => { root.innerHTML = ''; document.removeEventListener('keydown', onKey, true); };
        const onKey = e => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
        document.addEventListener('keydown', onKey, true);
        const secs = []; let last = null;
        slides.forEach((s, i) => { const name = s.section || '（未分节）'; if (!last || last.name !== name) { last = { name, items: [] }; secs.push(last); } last.items.push(i); });
        const nav = h('nav', { class: 'so-nav' }, h('h3', null, '分节'), secs.map((sc, k) => h('button', { 'data-k': k, onclick: () => { $$('.so-nav button', root).forEach(b => b.classList.toggle('on', +b.dataset.k === k)); const t = $('#so-sec-' + k, root); if (t) toView(t, 0); } }, sc.name)));
        const main = h('div', { class: 'so-main' });
        const toView = (el, mid) => { const m = main.getBoundingClientRect(), z = (m.height / main.offsetHeight) || 1; main.scrollTop += (el.getBoundingClientRect().top - m.top) / z - (mid ? (main.clientHeight - el.offsetHeight) / 2 : 0); };          // 只滚缩略图列表
        const W0 = project.meta.W, sc0 = 300 / W0, pending = [];
        secs.forEach((sc, k) => {
            const grid = h('div', { class: 'so-grid' });
            sc.items.forEach(i => {
                const th = h('div', { class: 'so-th' + (i === P.S ? ' cur' : '') }, h('div', { class: 'so-img' }), h('div', { class: 'so-num' }, String(i + 1)));
                th.onclick = () => { close(); P.goTo(i); };
                grid.append(th); pending.push(() => { try { const st = CW.makeStage(project, slides[i], { mode: 'thumb', resolve: P.resolve }); st.style.transform = 'scale(' + sc0 + ')'; st.style.transformOrigin = '0 0'; $('.so-img', th).append(st); } catch (e) { /* ignore */ } });
            });
            main.append(h('h4', { id: 'so-sec-' + k }, sc.name), grid);
        });
        ov = h('div', { class: 'sorter' }, nav, main, h('button', { class: 'so-x', onclick: close, title: '关闭 Esc' }, '✕'));
        root.append(ov);
        const cur = $('.so-th.cur', ov); if (cur) toView(cur, 1);
        (function step() { for (let n = 0; n < 6 && pending.length; n++) pending.shift()(); if (pending.length) setTimeout(step, 10); })();
    }

    // the "next step" picture
    function renderNext() {
        const box = $('#pnext'); if (!box) return;
        const W0 = project.meta.W, H0 = project.meta.H;
        const i = P.S, cur = P.cur, st = cur && cur.state ? cur.state() : null;
        let sl = null, k = 0, label = '', full = false;
        if (cur && st && st.cv && st.cv.some(v => !v) && slides[i].type === 'free') { sl = slides[i]; k = st.total || 0; full = true; label = '本页不挡的样子（全部显示）'; }
        else if (cur && cur.runner && st && st.k < st.total) { sl = slides[i]; k = st.k + 1; label = '同一页的下一步（' + k + ' / ' + st.total + '）'; }
        else if (i + 1 < slides.length) { sl = slides[i + 1]; label = '下一页：' + P.slideLabel(sl, i + 1); }
        else label = '已经是最后一页';
        $('#pnextl').textContent = label;
        box.innerHTML = '';
        if (!sl) return;
        const w = box.clientWidth || 328, sc = w / W0;
        box.style.height = (H0 * sc) + 'px';
        try {
            const stg = CW.makeStage(project, sl, { mode: 'thumb', resolve: P.resolve });
            stg.style.transform = 'scale(' + sc + ')'; stg.style.transformOrigin = '0 0'; box.append(stg);
            safe(() => { if (sl.type === 'free' && (sl.anim || []).length) { const cov = !(project.meta && project.meta.cover === false) && CW.coverEligible(sl); const r = new CW.AnimRunner(stg, cov ? CW.withoutCover(sl) : sl, W0, H0); if (cov && (sl !== slides[i] || full)) r.finish(); else r.reset(k, false); } }, 'next-anim');
            if (sl.type === 'flash') box.append(h('div', { class: 'pcomp' }, '🃏 闪卡 ' + (((sl.flash || {}).words || []).length || '')));
            if (sl.type === 'dialog') box.append(h('div', { class: 'pcomp' }, '💬 ' + ((sl.dialog || {}).title || '课文')));
        } catch (e) { console.warn('next', e); }
    }
    let activeQ = null;
    function questionsOf(sl) {
        const out = [];
        String(sl.notes || '').split('\n').forEach((ln, idx) => { const t = ln.trim(); if (/[？?]$/.test(t) && t.length > 3) out.push({ idx, text: t, slide: sl.id }); });
        return out;
    }
    const blankNo = k => { const p = k.split(':'); let n = 0, at = 0; CW.walkObjs((slides[P.S] || {}).objects || [], o => { if (!o.cloze) return; if (String(o.id) === p[1]) at = n + +p[2] + 1; n += CW.countBlanks(o.html) || 1; }); return at || +p[2] + 1; };          // 这一页的第几个空
        const keyLabel = k => /^l:/.test(k) ? k.slice(2) : /^q:/.test(k) ? '第 ' + k.slice(2) + ' 题' : /^c:/.test(k) ? '填空 ' + blankNo(k) : /^w:/.test(k) ? '笔顺 ' + k.slice(2) : /^n:/.test(k) ? '提问' : k;
    function renderSide() {
        if (!PRES || !$('#pside')) return;
        const sl = slides[P.S], st = P.cur && P.cur.state ? P.cur.state() : {};
        if (hintSent && hintSent.slide === sl.id) { hintSent = null; sendUi({ hint: null }); }      // the questions are now on the page itself
        safe(() => {
            const bx = $('#pcd'); bx.innerHTML = '';
            [10, 15, 30, 60, 90].forEach(s => bx.append(h('button', { class: 'btn sm', onclick: () => { const c = { id: Date.now(), sec: s }; cdSet(c); sendUi({ cd: c }); } }, s + ' 秒')));
            const keep = $('#pcdin') ? $('#pcdin').value : (window._cdIn || '');
            const cin = h('input', { id: 'pcdin', type: 'number', min: 5, max: 3600, placeholder: '秒', title: '自定义时间（秒），回车开始', style: { width: '4.2rem' } }); cin.value = keep; cin.oninput = () => { window._cdIn = cin.value; };
            const go = () => { const s = Math.round(+cin.value); if (s >= 3 && s <= 7200) { const c = { id: Date.now(), sec: s }; cdSet(c); sendUi({ cd: c }); } };
            cin.onkeydown = e => { e.stopPropagation(); if (e.key === 'Enter') go(); }; cin.onkeyup = e => e.stopPropagation();
            bx.append(h('div', { style: { flexBasis: '100%', width: '100%', height: '.45rem' } }), cin, h('button', { class: 'btn sm', title: '按左边输入的秒数开始', onclick: go }, '开始'));
            bx.append(h('button', { class: 'btn sm', onclick: () => { cdSet(null); sendUi({ cd: null }); } }, '停止'), h('span', { id: 'pcdshow' }));
            tickCd();
        }, 'cd');
        safe(() => {
            const bx = $('#phint'); bx.innerHTML = '';
            if (hintSent) bx.append(h('div', { class: 'pqt' }, '已发给全班：' + (hintSent.lines ? hintSent.lines.map(l => l.q).join(' / ') : hintSent.text)), h('button', { class: 'btn sm', onclick: () => sendHint(null) }, '收回，改回默认提示'));
            const sec = $('#phsec'); if (sec) sec.style.display = hintSent ? '' : 'none';
        }, 'hint');
        safe(() => {
            $('#ppos').textContent = (P.S + 1) + ' / ' + slides.length + '  ' + P.slideLabel(sl, P.S);
            $('#pstep').textContent = st && st.k != null && st.total ? '步骤 ' + st.k + ' / ' + st.total : (st && st.pos ? '闪卡 ' + st.pos + ' / ' + st.total : '');
            const nt = $('#pnotes');
            if (!nt.querySelector('textarea')) {
                nt.innerHTML = sl.notes ? notesHtml(sl) : esc('（这一页没有备注，点这里可以写）');
                nt.onclick = () => {
                    if (nt.querySelector('textarea')) return;
                    const ta = h('textarea', { rows: 8, style: { width: '100%' } }); ta.value = sl.notes || ''; nt.innerHTML = ''; nt.append(ta); ta.focus();
                    ta.onblur = () => { const v = ta.value; if (v !== (sl.notes || '')) { applyPatchLocal(sl.id, 'notes', v); savePatch(sl.id, 'notes', v); } nt.innerHTML = ''; renderSide(); };
                };
            }
        }, 'notes');
        safe(() => {
            let bx = $('#pcz'); if (!bx) { bx = h('div', { id: 'pcz', style: { margin: '8px 0' } }); const sec = $('#pqsec'); if (sec) sec.parentNode.insertBefore(bx, sec); }
            const has = !!$('#view .cw-stage .cz'); bx.innerHTML = '';
            if (has) bx.append(h('button', { class: 'btn sm', title: '你在讲者视图选的就是正确答案；公布后学生那边显示对错', onclick: () => { P.czPublish(); renderSide(); } }, P.czPublished() ? '✓ 已公布填空答案' : '公布填空答案（学生那边显示对错）'));
        }, 'czbtn');
        safe(() => {                       // 看图点选页：每个学生点了什么
            let bx = $('#pchans'); if (!bx) { bx = h('div', { id: 'pchans', style: { margin: '6px 0 10px' } }); const a = $('#pcz'); if (a) a.after(bx); }
            const sl = slides[P.S], ch = CW.choiceOf(sl); bx.innerHTML = '';
            if (!ch) return;
            bx.append(h('h4', null, '学生的点选答案'));
            (ch.kind === 'pick' ? [{ key: 'q:1', right: (ch.opts.find(o => o.ok) || {}).label }] : ch.items.map((it, i) => ({ key: 'q:' + (i + 1), right: it.letter, n: (i + 1) + '. ' }))).forEach(q => {
                const groups = {}; respFor(sl.id, q.key).forEach(r => { (groups[r.val] = groups[r.val] || []).push(avOf(r.email)); });
                bx.append(h('div', { class: 'czrow' }, q.n ? h('b', null, q.n) : null,
                    Object.keys(groups).length ? Object.keys(groups).map(v => h('span', { class: 'czg ' + (v === q.right ? 'ok' : 'no') }, v + ' ', groups[v].map(av => h('img', { src: P.avatarUrl(av), alt: '' })))) : h('i', null, '还没有人答'),
                    h('span', { class: 'czr' }, '　✓ ' + q.right)));
            });
        }, 'chans');
        safe(() => {                       // what every student answered in each blank (grouped by answer, with the avatars)
            let bx = $('#pczans'); if (!bx) { bx = h('div', { id: 'pczans', style: { margin: '6px 0 10px' } }); const a = $('#pcz'); if (a) a.after(bx); }
            const stage = $('#view .cw-stage'), czs = stage ? $$('.cz', stage) : []; bx.innerHTML = '';
            if (!czs.length) return;
            const sl = slides[P.S], ans = P.czAnswersOf ? P.czAnswersOf(sl) : {};
            bx.append(h('h4', null, '学生的填空答案'));
            czs.forEach((sp, n) => {
                const key = 'c:' + sp.closest('.o').dataset.id + ':' + sp.dataset.i, rows = respFor(sl.id, key), groups = {};
                rows.forEach(r => { (groups[r.val] = groups[r.val] || []).push(avOf(r.email)); });
                const right = (ans[key] || {}).t;
                bx.append(h('div', { class: 'czrow' }, h('b', null, (n + 1) + '. '),
                    Object.keys(groups).length ? Object.keys(groups).map(v => h('span', { class: 'czg' + (right ? (v === right ? ' ok' : ' no') : '') }, v + ' ', groups[v].map(av => h('img', { src: P.avatarUrl(av), alt: '' })))) : h('i', null, '还没有人答'),
                    right ? h('span', { class: 'czr' }, '　✓ ' + right) : null));
            });
        }, 'czans');
        safe(() => {
            const qs = questionsOf(sl), pq = $('#pq'); pq.innerHTML = '';
            const others = String(sl.notes || '').split('\n').map(x => x.trim()).filter(x => x && x.length <= 120 && !qs.some(q => q.text === x) && !/^(本义|演变)\s*[:：]|^(形声|会意|象形|指事|假借|转注)|^[\u3400-\u9fff]$/.test(x));          // 字源那几行不算提问
            $('#pqsec').style.display = qs.length || others.length ? '' : 'none';
            others.forEach(t => pq.append(h('div', { class: 'pqi' }, h('div', { class: 'pqt' }, t), h('div', { class: 'pqb' }, h('button', { class: 'btn sm', title: '把这一行发到学生底部条的提示气泡', onclick: () => sendHint({ text: t }) }, '💬 发气泡')))));
            qs.forEach(q => {
                const sent = activeQ && activeQ.slide === q.slide && activeQ.idx === q.idx, cu = ord.list[ord.i];
                const btns = sent
                    ? [activeQ.mode === 'class' && !activeQ.closed ? h('button', { class: 'btn sm', onclick: () => { activeQ.closed = true; lastQA = ''; syncQA(); sendUi({ q: activeQ }); renderSide(); } }, '截止并公布') : null, h('button', { class: 'btn sm', onclick: recallQ }, '收回')]
                    : [h('button', { class: 'btn sm', onclick: () => sendQ(q, 'class') }, '发给全班'), cu ? h('button', { class: 'btn sm', title: '只让当前轮到的同学回答，答完全班都能看到', onclick: () => sendQ(q, 'one') }, '发给 ' + cu.name) : null];
                pq.append(h('div', { class: 'pqi' + (sent ? ' sent' : '') }, h('div', { class: 'pqt' }, q.text), h('div', { class: 'pqb' }, btns, h('button', { class: 'btn sm', title: '只把这一句发到学生底部条的提示气泡', onclick: () => sendHint({ lines: [{ q: q.text }] }) }, '💬 发气泡'))));
                if (sent) {
                    const ans = respFor(q.slide, 'n:' + q.idx).sort((a, b) => (a.ts || 0) - (b.ts || 0));
                    pq.append(h('div', { class: 'pans' }, ans.length ? ans.map(r => h('div', null, h('b', null, nameOf(r.email) + '：'), r.val)) : h('i', null, '等待学生回答…')));
                }
            });
        }, 'questions');
        safe(() => {
            const us = unitsOfPage(), pm = $('#pmode'); pm.innerHTML = '';
            $('#pmsec').style.display = us.length ? '' : 'none';
            if (us.length) {
                const mode = pageMode[sl.id] || 'class';
                const opt = (v, t) => h('label', { class: 'pchk' }, h('input', { type: 'radio', name: 'pmode', checked: mode === v, onchange: () => { pageMode[sl.id] = v; lastTurn = ''; updateTurn(); renderSide(); } }), ' ' + t);
                pm.append(opt('order', '按回答顺序：一人一题（像素形象出现在题前，轮到的同学才能答）'), opt('class', '全班一起答'));
            }
        }, 'mode');
        safe(() => {
            const ro = rosterOf(), on = new Set(onlineEmails()), stu = $('#pstu'); stu.innerHTML = '';
            const qk = Object.keys(qsOf(sl));
            $('#pstuh').textContent = ro.length ? '学生（' + on.size + ' / ' + ro.length + ' 在线）' : '学生';
            ro.forEach(r => {
                let mark = '';
                if (qk.length && on.has(r.email)) mark = qk.every(q => respFor(sl.id, 'q:' + q).some(x => x.email === r.email)) ? '✓' : '…';
                const me = r.email === selEmail();
                stu.append(h('div', { class: 'ps' + (on.has(r.email) ? '' : ' off') + (me ? ' sel' : ''), title: '点一下选中，再点右上方的 +5 / +10 加分', onclick: () => { selStu = r.email; renderSide(); } }, h('img', { src: P.avatarUrl(r.av), alt: '' }), h('span', null, r.name), mark ? h('i', null, mark) : null,
                    h('div', { class: 'psc' }, h('b', null, '⭐' + scoreOf(r.email)))));
            });
            const os = $('#pord'); os.innerHTML = '';
            os.append(h('label', { class: 'pchk' }, h('input', { type: 'checkbox', checked: ord.on, onchange: e => { ord.on = e.target.checked; publishOrd(); } }), ' 回答顺序自动换人（例句、闪卡、题目答完就换）'),
                h('div', { class: 'pob' }, h('button', { class: 'btn sm', title: '当前同学答不上来或断线时，手动换下一位', onclick: () => advanceOrd(true) }, '⏭ 换人（N）'), h('button', { class: 'btn sm', onclick: () => { buildOrd(true); } }, '🔀 重新随机'),
                    h('label', { class: 'pchk' }, h('input', { type: 'checkbox', checked: simOn, onchange: e => { simOn = e.target.checked; if (!simOn) simResp.length = 0; buildOrd(false); renderSide(); } }), ' 模拟学生（预览用）')));
            const cu = ord.list[ord.i]; if (cu) os.append(h('div', { class: 'pcur' }, '现在轮到：', h('img', { src: P.avatarUrl(cu.av) }), h('b', null, cu.name)));
        }, 'students');
        safe(() => {
            const rows = allResp().filter(r => r.slide === sl.id && r.type !== 'note').sort((a, b) => (a.ts || 0) - (b.ts || 0)), box = $('#pans2'); box.innerHTML = '';
            $('#pasec').style.display = rows.length ? '' : 'none';
            // 按题号归在一起：每题一块，下面是每个学生选了什么（绿=对，红=错），一眼能看出哪题错得多
            const by = new Map(); rows.forEach(r => { if (!by.has(r.key)) by.set(r.key, []); by.get(r.key).push(r); });
            const order = rosterOf().map(x => x.email), at = e => { const i = order.indexOf(e); return i < 0 ? 999 : i; };
            Array.from(by.keys()).sort((x, y) => keyLabel(x).localeCompare(keyLabel(y), 'zh', { numeric: true })).forEach(key => {
                const list = by.get(key).sort((x, y) => at(x.email) - at(y.email)), ok = list.filter(r => / ✓$/.test(r.val)).length, judged = list.filter(r => / [✓✗]$/.test(r.val)).length;
                box.append(h('div', { class: 'pqg' }, h('div', { class: 'pqgh' }, h('b', null, keyLabel(key) + (/ → /.test(list[0].val) ? '　' + list[0].val.split(' → ')[0] : '')), judged ? h('span', null, '对 ' + ok + ' / ' + judged) : null),
                    h('div', { class: 'pqgc' }, list.map(r => h('span', { class: 'pch' + (/ ✓$/.test(r.val) ? ' ok' : / ✗$/.test(r.val) ? ' bad' : ''), title: nameOf(r.email) + '：' + r.val }, h('img', { src: P.avatarUrl(avOf(r.email)), alt: '' }), h('i', null, nameOf(r.email)), h('b', null, String(r.val).replace(/^.* → /, '')))))));
            });
        }, 'answers');
        const fd = flashDoc(), fb = isFlash() && !(fd && fd.querySelector('[data-a=ok]')) && !$('.jb'); ['sc-ok', 'sc-no'].forEach(id => { const b = $('#' + id); if (b) b.style.display = 'none'; });
        { let jb = $('#jbar'); const stg = $('#pstage'); if (fb && stg) { if (!jb) { jb = h('div', { id: 'jbar' }, h('button', { class: 'jok', title: '读对了：给当前同学加 5 分，并翻到下一张（Y）', onclick: flashRight }, '✔ 对'), h('button', { class: 'jno', title: '读错了：翻面看拼音和意思（X）', onclick: flashWrong }, '✘ 错')); stg.append(jb); } placeJudge(); } else if (jb) jb.remove(); }
        renderScore();
        const rv = $('#prev-rv'); if (rv) rv.style.display = P.cur && P.cur.hasQuiz ? '' : 'none';
        const au = $('#pauto'); if (au) au.style.display = P.cur && P.cur.hasQuiz && live.ref ? '' : 'none';
    }
    // hello from a freshly opened student-like window
    P.on('msg', m => {
        if (!PRES || m.t !== 'hello') return;
        P.post(); publishOrd(); lcPost({ t: 'ui', patch: { board, zoom: Object.assign({}, zoom), laser: { on: false, ts: Date.now() }, score: Object.assign({}, score) } });
        lcPost({ t: 'ink', key: inkKey(), strokes: ink[inkKey()] || [] });
        Object.keys(patches).forEach(k => { const m2 = /^p_([^_]+)_([^_]+)$/.exec(k); if (m2) lcPost({ t: 'patch', sid: m2[1], oid: m2[2], val: patches[k] }); });
    });

    // ------------------------------------------------------------------ boot
    let nx = 0;
    function init() {
        setupLayers();
        if (PRES && cv() && !cv()._bound) { cv()._bound = true; bindDrawing(); }
        try { Object.assign(patches, JSON.parse(localStorage.getItem(PKEY) || '{}')); Object.keys(patches).forEach(k => { const m = /^p_([^_]+)_([^_]+)$/.exec(k); if (m) applyPatchLocal(m[1], m[2], patches[k]); }); } catch (e) { /* ignore */ }
        if (PRES) {
            buildPresenter(); bindEditing();
            P.on('render', () => {
                safe(() => { const sl = slides[P.S], st = P.cur && P.cur.state ? P.cur.state() : null; if (sl.type === 'flash' || /^html:s?flash/.test(sl.tag || '') || (ROWMARK && /vocab|grammar/.test(sl.tag || '') && st && st.k >= 1 && (sl.anim || []).some(a => a.para))) { if (ord.used) advanceOrd(false); ord.used = true; } }, 'rot');
                renderNext(); safe(renderSide, 'side'); pushBoardInk(); simRespondQuiz(); setTimeout(updateTurn, 150);
            });
            P.on('state', () => { clearTimeout(nx); nx = setTimeout(renderNext, 80); safe(renderSide, 'side'); renderMarks(); });
            P.on('live', () => { restoreOrd(); buildOrd(false); safe(renderSide, 'side'); });
            P.on('resp', () => { safe(renderSide, 'side'); checkAuto(); syncQA(); updateTurn(); });
            document.addEventListener('keydown', e => {
                if (e.target && e.target.closest && e.target.closest('input,textarea,select,[contenteditable=true]')) return;
                if ($('#modal-root').firstElementChild) return;
                if (e.key === '+' || e.key === '=') { manual(5); return; } if (isFlash() && (e.key === 'y' || e.key === 'Y')) { flashRight(); e.preventDefault(); return; } if (isFlash() && (e.key === 'x' || e.key === 'X')) { flashWrong(); e.preventDefault(); return; }
                const k = e.key.toLowerCase(), m = { l: 'laser', p: 'pen', h: 'hl', e: 'eraser', z: 'zoom' }[k];
                if (m) { setTool(m); e.preventDefault(); }
                else if (k === 'escape') setTool('cursor');
                else if (k === 'n') advanceOrd(true); else if (k === 'b') setBoard('black'); else if (k === 'w') setBoard('white'); else if (k === 'g') openGrid();
            });
            renderSide(); renderNext();
        }
        redraw(); applyBoard();
        if (STUDENT && project.meta && project.meta.fx) { P.on('render', paintBar); paintBar(); }
    }
    function pushBoardInk() { lcPost({ t: 'ink', key: inkKey(), strokes: ink[inkKey()] || [] }); }
    if (P.cur) init(); else P.on('boot', init);
})();
