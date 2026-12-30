/* 课件工坊 · 播放器（导出的课件网页和编辑器预览共用） */
(function () {
    'use strict';
    const CW = window.CW;
    const params = new URLSearchParams(location.search);
    const embed = params.get('embed') === '1';
    const MIRROR = params.get('role') === 'mirror';                 // clean window for Meet: follows the presenter through BroadcastChannel
    const STUDENT = params.get('role') === 'student' || MIRROR;     // view-only (+ answering for real students)
    const LIVE = params.get('live') || '', FIT = params.get('fit') === '1' || STUDENT;
    const ROLE = params.get('role') || (params.get('presenter') === '1' ? 'teacher' : '');
    const PRES = ROLE === 'teacher' && !embed;                      // presenter console (the teacher's own screen)
    const CODE = LIVE || 'local';
    const avatarBase = /\/studio\//.test(location.pathname) ? 'data/pixel/' : '../../img/pixel/';
    const avatarUrl = i => avatarBase + 'p' + (((i % 14) + 14) % 14 + 1) + '.png';
    const CWP = (window.CWP = { on(ev, fn) { (this._h[ev] = this._h[ev] || []).push(fn); }, emit(ev, a) { (this._h[ev] || []).forEach(fn => { try { fn(a); } catch (e) { console.warn(ev, e); } }); }, _h: {}, rvd: null });
    let lc = null;
    try { lc = new BroadcastChannel('cwlive-' + CODE); } catch (e) { lc = null; }
    const embed0 = embed;
    const opener = (() => { try { if (window.opener && window.opener.CW_PROJECT) return window.opener; if (embed && window.parent !== window && window.parent.CW_PROJECT) return window.parent; return null; } catch (e) { return null; } })();
    const project = window.LESSON_PROJECT || (opener && opener.CW_PROJECT);
    if (project && project.meta && project.meta.fontAlias) {          // fonts PowerPoint finds by a shortened name (see 助手/font-embed.js aliasMap): the installed font under that name
        const st = document.createElement('style'); st.textContent = Object.entries(project.meta.fontAlias).map(([k, v]) => "@font-face{font-family:'" + k.replace(/'/g, '') + "';src:local('" + String(v).replace(/'/g, '') + "')}").join('\n'); document.head.insertBefore(st, document.head.firstChild);          // first in the head: an embedded @font-face of the same name (published site) comes later and wins
    }
    // 有些中文名的字体（如香萃自在舒畅黑）网页按名字找不到、会掉到雅黑：本机装了就按全名显式加载（没装的电脑加载失败，什么也不改）
    if (project && window.FontFace && document.fonts) {
        const cjk = new Set(); (JSON.stringify(project).match(/font-family:'[^'\\]*[\u4e00-\u9fff][^'\\]*'/g) || []).forEach(m => cjk.add(m.slice(13, -1)));
        cjk.forEach(n => { new FontFace(n, "local('" + n + "')").load().then(face => document.fonts.add(face)).catch(() => {}); });
    }
    if (project && project.meta && project.meta.fontData) {           // subset copies of the template's fonts (import-ppt.js): a preview in a browser that does not use the installed font (user-installed fonts are skipped by some) still draws the right letters
        // 电脑上装了的字体直接用完整版：精简版缺的字母（如 ǎ ộ Đ）会掉到别的字体上
        const cx = document.createElement('canvas').getContext('2d');
        const width = f => { cx.font = '72px ' + f; return cx.measureText('mmmmwwlli0OQg&@').width; };
        const installed = k => ['monospace', 'serif'].some(b => width("'" + k.replace(/'/g, '') + "'," + b) !== width(b));
        const st = document.createElement('style'); st.textContent = Object.entries(project.meta.fontData).filter(([k]) => !installed(k)).map(([k, v]) => "@font-face{font-family:'" + k.replace(/'/g, '') + "';src:url(" + v + ") format('woff2')}").join('\n'); document.head.insertBefore(st, document.head.firstChild);
    }
    if (project && project.meta && project.meta.theme) { document.body.classList.add('themed'); Object.keys(project.meta.theme).forEach(k => document.body.style.setProperty('--m-' + k, project.meta.theme[k])); }          // the template's colours for pop-ups that live on the page (fill-in choices)
    if (!project) { document.body.innerHTML = '<p style="padding:2rem;font:16px sans-serif">没有找到课件数据。</p>'; return; }
    const BUILD = (project.meta && project.meta.build) || 0;
    const resolve = window.CW_RESOLVE || (opener && opener.CW_RESOLVE) || (s => (BUILD && s && !/^(data:|https?:|blob:)/.test(s) ? s + '?v=' + BUILD : s));
    const KEY = 'cwp:' + (project.meta.title || 'x');
    const W = project.meta.W, H = project.meta.H;
    const APP_W = 1920, APP_H = 1080;
    const SC = APP_W / W;

    const $ = (s, r) => (r || document).querySelector(s);
    const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
    const esc = CW.esc;
    function h(tag, props, ...kids) {
        const el = document.createElement(tag);
        if (props) for (const k in props) {
            const v = props[k];
            if (v === false || v == null) continue;
            if (k === 'class') el.className = v; else if (k === 'html') el.innerHTML = v; else if (k === 'text') el.textContent = v;
            else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
            else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
            else el.setAttribute(k, v === true ? '' : v);
        }
        kids.flat(9).forEach(c => { if (c == null || c === false) return; el.append(c.nodeType ? c : document.createTextNode(c)); });
        return el;
    }
    const store = {
        get(k, d) { try { const v = localStorage.getItem(KEY + ':' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
        set(k, v) { try { localStorage.setItem(KEY + ':' + k, JSON.stringify(v)); } catch (e) { /* ignore */ } },
    };

    // ------------------------------------------------------------ speech
    let zhVoice = null;
    function pickVoice() {
        if (!('speechSynthesis' in window)) return;
        const vs = speechSynthesis.getVoices();
        zhVoice = vs.find(v => /zh[-_]CN/i.test(v.lang) && /Xiaoxiao|Yunxi|Huihui|Yaoyao|Kangkang|Xiaoyi|Google/i.test(v.name)) || vs.find(v => /^zh/i.test(v.lang)) || null;
    }
    if ('speechSynthesis' in window) { pickVoice(); speechSynthesis.onvoiceschanged = pickVoice; }
    function speak(text, rate) {
        if (!('speechSynthesis' in window) || !text) return;
        speechSynthesis.cancel();
        const u = new SpeechSynthesisUtterance(text);
        u.lang = 'zh-CN'; if (zhVoice) u.voice = zhVoice; u.rate = rate || 0.85;
        speechSynthesis.speak(u);
    }
    const spkBtn = (text, cls) => STUDENT ? null : h('button', { class: 'spk ' + (cls || ''), title: '朗读', onclick: e => { e.stopPropagation(); speak(text); } }, h('img', { src: 'data:image/png;base64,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', alt: '', style: 'width:1.6em;height:1.6em;display:block;pointer-events:none' }));

    // ------------------------------------------------------------ Hanzi Writer data
    const hzCache = {};
    function hanziGet(ch) {
        if (window.HZ_DATA && window.HZ_DATA[ch]) return Promise.resolve(window.HZ_DATA[ch]);
        if (!hzCache[ch]) hzCache[ch] = fetch('https://cdn.jsdelivr.net/npm/hanzi-writer-data@2.0.1/' + encodeURIComponent(ch) + '.json').then(r => { if (!r.ok) throw new Error('no data'); return r.json(); });
        return hzCache[ch];
    }

    // ------------------------------------------------------------ modals (viewport sized, outside the scaled app)
    let modalKeys = null;
    let modalSync = null, audioSync = null, videoSync = null, tapSync = null, mediaSync = null, mediaSeen = 0, strokeCtl = null;      // what the teacher shows (stroke window, audio bar) -> sent to the students
    function closeModal() { const r = $('#modal-root'); const v = r.firstElementChild; if (v && v._close) v._close(); r.innerHTML = ''; modalKeys = null; if (strokeCtl && strokeCtl.off) strokeCtl.off(); strokeCtl = null; if (modalSync) { modalSync = null; post(); } }
    function openModal(content) {
        const root = $('#modal-root');
        root.innerHTML = '';
        const ov = h('div', { class: 'ov', onclick: e => { if (e.target === ov && !STUDENT) closeModal(); } });
        const mdl = h('div', { class: 'mdl' }, h('button', { class: 'mx', onclick: closeModal, title: '关闭 Esc' }, '×'), content);
        const th = (project.meta && project.meta.theme) || null;          // the pop-up wears the colours / fonts of the template (made by import-ppt.js)
        if (th) { mdl.classList.add('themed'); Object.keys(th).forEach(k => mdl.style.setProperty('--m-' + k, th[k])); }
        ov.append(mdl);
        root.append(ov);
        return ov;
    }
    // 六书 + 部件 (makemeahanzi data), loaded on demand
    function ensureHzInfo(cb) {
        if (window.CW_HZINFO) return cb();
        const srcs = ['hzinfo.js', 'data/hzinfo.js'];
        const tryNext = () => { const s = srcs.shift(); if (!s) return cb(); const el = document.createElement('script'); el.src = s; el.onload = cb; el.onerror = () => { el.remove(); tryNext(); }; document.head.append(el); };
        tryNext();
    }
    const LIUSHU = { '象形': 'Tượng hình', '指事': 'Chỉ sự', '会意': 'Hội ý', '形声': 'Hình thanh', '转注': 'Chuyển chú', '假借': 'Giả tá' };
    // the teacher's own notes win: a line with the character, then a line "形声亻，象" / "象形" / "会意【爲】爪（手），象"
    function hzFromNotes(c) {
        for (const s of project.slides) {
            const lines = String(s.notes || '').split('\n').map(x => x.trim());
            if (s.vocab && s.vocab.han === c) lines.unshift(c);
            for (let i = 0; i < lines.length - 1; i++) {
                if (lines[i] !== c) continue;
                const m = /^(象形|指事|会意|形声|转注|假借)\s*(.*)$/.exec(lines[i + 1]);
                if (!m) continue;
                const head = m[2].split(/\t|本义/)[0];
                const trad = (head.match(/【[^】]*】/) || [''])[0];
                const rest = head.replace(/【[^】]*】/g, '').trim();
                return { t: m[1], rest, trad };
            }
        }
        return null;
    }
    function hzInfoText(c) {
        const n = hzFromNotes(c);
        if (n) {
            const type = LIUSHU[n.t];
            const part = (!n.rest && (n.t === '象形' || n.t === '指事')) ? 'Chữ độc thể' : (n.rest ? 'Bộ thủ: ' + CW.esc(n.rest) : '');
            return '<span>Lục thư: ' + type + '</span>' + ((n.trad || part) ? '<span class="bt">' + CW.esc(n.trad) + (n.trad && part ? ' ' : '') + part + '</span>' : '');
        }
        const r = (window.CW_HZINFO || {})[c]; if (!r) return '';
        const type = { x: 'Hình thanh', i: 'Hội ý', p: 'Tượng hình', z: 'Chỉ sự' }[r.t];
        if (r.t === 'p' || r.t === 'z' || (!r.t && !r.d)) return (type ? '<span>Lục thư: ' + type + '</span>' : '') + '<span class="bt">Chữ độc thể</span>';
        let parts = r.t === 'x' ? [r.s, r.p] : r.t === 'i' ? Array.from(r.d || '') : [r.r];
        parts = parts.filter(Boolean);
        return (type ? '<span>Lục thư: ' + type + '</span>' : '') + (parts.length ? '<span class="bt">Bộ thủ: ' + CW.esc(parts.join('，')) + '</span>' : '');
    }
    // ---- the new-version stroke window: the assistant's v4 page, built at publish time (project.meta.strokeV4 = { tpl, seg: { word: data } }), shown in an iframe
    const V4BRIDGE = "(function(){var ROLE='',applying=false,down=null,lastT=0;function send(m){m.sk=1;try{parent.postMessage(m,'*');}catch(e){}}function pth(el){var p=[];while(el&&el!==document.body&&el.parentNode){p.unshift(Array.prototype.indexOf.call(el.parentNode.children,el));el=el.parentNode;}return p.join('.');}function at(s){var el=document.body;if(!s)return el;var a=s.split('.');for(var i=0;i<a.length&&el;i++)el=el.children[+a[i]];return el;}function rel(el,e){var r=el.getBoundingClientRect();return[Math.round((e.clientX-r.left)/(r.width||1)*1000)/1000,Math.round((e.clientY-r.top)/(r.height||1)*1000)/1000];}document.addEventListener('click',function(e){if(applying||ROLE!=='teacher')return;send({k:'ev',e:{t:'c',p:pth(e.target)}});},true);document.addEventListener('pointerdown',function(e){if(applying||ROLE!=='teacher')return;var sv=e.target.closest&&e.target.closest('svg,canvas');if(!sv)return;down=sv;var r=rel(sv,e);send({k:'ev',e:{t:'d',p:pth(sv),x:r[0],y:r[1]}});},true);document.addEventListener('pointermove',function(e){if(applying||ROLE!=='teacher'||!down)return;var n=Date.now();if(n-lastT<45)return;lastT=n;var r=rel(down,e);send({k:'ev',e:{t:'m',p:pth(down),x:r[0],y:r[1]}});},true);function up(e){if(applying||ROLE!=='teacher'||!down)return;var r=rel(down,e);send({k:'ev',e:{t:'u',p:pth(down),x:r[0],y:r[1]}});down=null;}document.addEventListener('pointerup',up,true);document.addEventListener('pointercancel',up,true);document.addEventListener('input',function(e){if(applying||ROLE!=='teacher')return;var t=e.target;if(t&&(t.tagName==='TEXTAREA'||t.tagName==='INPUT'))send({k:'ev',e:{t:'i',p:pth(t),v:t.value}});},true);document.addEventListener('keydown',function(e){if(ROLE==='mirror'){e.preventDefault();e.stopImmediatePropagation();}},true);function run(v){var el=at(v.p);if(!el)return;if(v.t==='c')el.dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true,view:window}));else if(v.t==='i'){el.value=v.v;el.dispatchEvent(new Event('input',{bubbles:true}));}else{var r=el.getBoundingClientRect(),o={bubbles:true,cancelable:true,pointerId:1,isPrimary:true,pointerType:'mouse',clientX:r.left+v.x*r.width,clientY:r.top+v.y*r.height,buttons:v.t==='u'?0:1};el.dispatchEvent(new PointerEvent(v.t==='d'?'pointerdown':v.t==='m'?'pointermove':'pointerup',o));}}window.addEventListener('message',function(e){var m=e.data;if(!m||!m.sk)return;if(m.k==='role'){ROLE=m.role;if(ROLE==='mirror')document.documentElement.style.pointerEvents='none';}else if(m.k==='apply'){applying=true;try{(m.ev||[]).forEach(function(v){try{run(v);}catch(x){}});}finally{applying=false;}}});})();";
    // ---- 三级课文页的“白板”弹窗：和笔顺页的大白板一样，默认打字。借用笔顺弹窗的通道（word.han = BOARD），老师打的字、画的笔画同步给学生
    const BOARD = '__board';
    function boardHtml() {
        const F = '"[UEE] TuffW01-Normal Pinyin",Calibri,"Segoe UI",Arial,sans-serif';
        return '<!DOCTYPE html><html lang="zh-CN"><head><meta charset="UTF-8"><style>' +
            'html,body{margin:0;height:100%;overflow:hidden;background:#fffaf0}body{box-sizing:border-box;padding:2.6vmin 3vmin 3vmin;display:flex;flex-direction:column;gap:1.5vmin;-webkit-user-select:none;user-select:none}' +
            '.bhead{display:flex;align-items:center;gap:1.4vmin;padding-right:13vmin;cursor:default}.sp{flex:1}.lab{font:700 4vmin ' + F + ';color:#8a6a50}.dots{display:flex;gap:1.6vmin;margin-left:.6vmin}' +
            '.dot{width:6.4vmin;height:6.4vmin;border-radius:50%;border:.75vmin solid #fff;box-shadow:0 0 0 .55vmin #d9c7ad;cursor:pointer;padding:0}.dot.on{box-shadow:0 0 0 .95vmin #5F2C16}' +
            '.bt2{font:700 4vmin ' + F + ';padding:.3em .9em;border:1.5px solid #d9c7ad;border-radius:999px;background:#fffaf0;color:#5F2C16;cursor:pointer}.bt2.on{background:#B5532A;border-color:#B5532A;color:#fff}' +
            '.bd{position:relative;flex:1;min-height:0;border-radius:2.4vmin;border:1.5px solid #d9c7ad;overflow:hidden;background-color:#fff;background-image:radial-gradient(#e2d5c0 .9px,transparent 1.3px);background-size:4.9vmin 4.9vmin}' +
            'canvas{position:absolute;inset:0;width:100%;height:100%;touch-action:none;cursor:crosshair}' +
            'textarea{position:absolute;inset:0;box-sizing:border-box;width:100%;height:100%;border:0;outline:0;background:transparent;resize:none;padding:2.3vmin 3vmin;font:8.3vmin/1.35 "[UEE] TuffW01-Normal Pinyin","LXGW WenKai","Microsoft YaHei",serif;letter-spacing:normal;font-variant-ligatures:none;color:#432B20;-webkit-user-select:text;user-select:text;pointer-events:none}' +
            '.typing textarea{pointer-events:auto}.typing canvas{pointer-events:none}' +
            '</style></head><body><div class="bhead"><span class="lab">Bảng</span><span class="dots"></span><span class="sp"></span><button class="bt2 on" id="bTxt">⌨ Gõ chữ</button><button class="bt2" id="bUndo" title="Hoàn tác">↶</button><button class="bt2" id="bClr">🗑 Xoá</button></div>' +
            '<div class="bd typing"><canvas></canvas><textarea spellcheck="false" placeholder="Gõ chữ ở đây…"></textarea></div><script>(' + boardScript.toString() + ')();<\/script></body></html>';
    }
    function boardScript() {          // runs inside the board's iframe
        const $ = s => document.querySelector(s), bd = $('.bd'), cv = $('canvas'), ta = $('textarea'), ctx = cv.getContext('2d'), bTxt = $('#bTxt'), dots = $('.dots');
        const COLORS = ['#432B20', '#C00000', '#2E6BB0', '#3F8A2C', '#E08A00'], strokes = [];
        let color = COLORS[0], cur = null, typing = true, role = '';
        const lw = () => Math.max(3, Math.min(innerWidth, innerHeight) * .0085);
        function paint() {
            const dpr = devicePixelRatio || 1; ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, cv.clientWidth, cv.clientHeight); ctx.lineCap = ctx.lineJoin = 'round';
            strokes.forEach(s => {
                const p = s.p; ctx.strokeStyle = ctx.fillStyle = s.c; ctx.lineWidth = s.w; ctx.beginPath();
                if (p.length === 1) { ctx.arc(p[0][0], p[0][1], s.w / 2, 0, 7); ctx.fill(); return; }
                ctx.moveTo(p[0][0], p[0][1]); for (let i = 1; i < p.length - 1; i++) ctx.quadraticCurveTo(p[i][0], p[i][1], (p[i][0] + p[i + 1][0]) / 2, (p[i][1] + p[i + 1][1]) / 2); ctx.lineTo(p[p.length - 1][0], p[p.length - 1][1]); ctx.stroke();
            });
        }
        const fit = () => { const dpr = devicePixelRatio || 1; cv.width = Math.max(1, Math.round(cv.clientWidth * dpr)); cv.height = Math.max(1, Math.round(cv.clientHeight * dpr)); paint(); };
        new ResizeObserver(fit).observe(bd);
        const pt = e => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) * cv.clientWidth / (r.width || 1), (e.clientY - r.top) * cv.clientHeight / (r.height || 1)]; };
        cv.addEventListener('pointerdown', e => { if (typing) return; try { cv.setPointerCapture(e.pointerId); } catch (_) { /* replayed events */ } cur = { c: color, w: lw(), p: [pt(e)] }; strokes.push(cur); paint(); e.preventDefault(); });
        cv.addEventListener('pointermove', e => { if (!cur) return; cur.p.push(pt(e)); paint(); e.preventDefault(); });
        cv.addEventListener('pointerup', () => { cur = null; }); cv.addEventListener('pointercancel', () => { cur = null; });
        const focusTa = () => { if (typing && role === 'teacher') ta.focus(); };
        COLORS.forEach((c, i) => {
            const b = document.createElement('button'); b.className = 'dot' + (i ? '' : ' on'); b.style.background = c; b.title = 'Màu bút';
            b.onclick = () => { color = c; ta.style.color = c; Array.from(dots.children).forEach(d => d.classList.toggle('on', d === b)); focusTa(); };
            dots.append(b);
        });
        bTxt.onclick = () => { typing = !typing; bd.classList.toggle('typing', typing); bTxt.classList.toggle('on', typing); if (typing) focusTa(); else ta.blur(); };
        $('#bUndo').onclick = () => { strokes.pop(); paint(); };
        $('#bClr').onclick = () => { strokes.length = 0; ta.value = ''; paint(); focusTa(); };
        addEventListener('message', e => { const m = e.data; if (m && m.sk && m.k === 'role') { role = m.role; focusTa(); } });
    }
    // 白板收起后再打开：字和笔画靠操作记录重放（学生端一起恢复），位置大小也记着
    let boardMem = null, boardRect = { l: 707, t: 472, w: 1160, h: 570 };
    function floatBoard(ov, fr) {          // 像小窗口：拖标题栏移动，拉四边四角改大小；不压暗、不挡住课文
        const mdl = fr.closest('.mdl'), x = mdl.querySelector('.mx'), r = boardRect;
        ov.style.background = 'transparent'; ov.style.pointerEvents = 'none'; x.textContent = '—'; x.title = '隐藏（字会留着）';
        mdl.style.cssText += ';position:absolute;margin:0;padding:0;max-width:none;max-height:none;overflow:visible;pointer-events:auto';
        const place = () => { mdl.style.left = r.l + 'px'; mdl.style.top = r.t + 'px'; mdl.style.width = r.w + 'px'; mdl.style.height = r.h + 'px'; };
        fr.parentNode.style.cssText = 'width:100%;height:100%;margin:0;padding:0'; fr.style.width = fr.style.height = '100%'; place();
        const drag = (el, dir) => {
            let s = null;
            el.addEventListener('pointerdown', e => {
                if (e.button || (!dir && e.target.closest('button'))) return;
                const b = mdl.getBoundingClientRect(); s = { x: e.screenX, y: e.screenY, k: b.width / (mdl.offsetWidth || 1) || 1, r: Object.assign({}, r) };
                try { el.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ } e.preventDefault();
            });
            el.addEventListener('pointermove', e => {
                if (!s) return;
                const dx = (e.screenX - s.x) / s.k, dy = (e.screenY - s.y) / s.k, o = s.r, cl = (a, lo, hi) => Math.max(lo, Math.min(hi, a)), W = 1920, H = 1080, mw = 720, mh = 260;
                if (!dir) { r.l = cl(o.l + dx, 0, W - o.w); r.t = cl(o.t + dy, 0, H - o.h); }
                if (dir.includes('e')) r.w = cl(o.w + dx, mw, W - o.l);
                if (dir.includes('s')) r.h = cl(o.h + dy, mh, H - o.t);
                if (dir.includes('w')) { r.l = cl(o.l + dx, 0, o.l + o.w - mw); r.w = o.l + o.w - r.l; }
                if (dir.includes('n')) { r.t = cl(o.t + dy, 0, o.t + o.h - mh); r.h = o.t + o.h - r.t; }
                place();
            });
            const end = () => { s = null; };
            el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
        };
        const E = { n: 'left:20px;right:20px;top:-6px;height:16px;cursor:ns-resize', s: 'left:20px;right:20px;bottom:-6px;height:16px;cursor:ns-resize', e: 'top:20px;bottom:20px;right:-6px;width:16px;cursor:ew-resize', w: 'top:20px;bottom:20px;left:-6px;width:16px;cursor:ew-resize', nw: 'left:-6px;top:-6px;width:32px;height:32px;cursor:nwse-resize', ne: 'right:-6px;top:-6px;width:32px;height:32px;cursor:nesw-resize', sw: 'left:-6px;bottom:-6px;width:32px;height:32px;cursor:nesw-resize', se: 'right:-4px;bottom:-4px;width:32px;height:32px;cursor:nwse-resize;background:linear-gradient(135deg,transparent 50%,#B5532A 50% 60%,transparent 60% 70%,#B5532A 70% 80%,transparent 80%)' };
        Object.keys(E).forEach(d => { const g = h('div'); g.style.cssText = 'position:absolute;z-index:6;touch-action:none;' + E[d]; mdl.append(g); drag(g, d); });
        fr.addEventListener('load', () => { const hd = fr.contentDocument && fr.contentDocument.querySelector('.bhead'); if (hd) { hd.style.cursor = 'move'; hd.style.touchAction = 'none'; drag(hd, ''); } });
    }
    function openStrokeV4(word, startChar, remote) {
        const board = word.han === BOARD;
        const V = board ? {} : project.meta && project.meta.strokeV4; if (!board && (!V || !V.tpl || !V.seg || !V.seg[word.han])) return false;
        let lastN = 0, ready = false, evs = [], evn = 0, seq = 0, postT = 0, postTm = null;
        if (board && !remote && boardMem) { evs = boardMem.evs; seq = boardMem.seq; evn = boardMem.evn; }
        const html = (board ? boardHtml() : V.tpl.replace('/*SEG*/', () => V.seg[word.han])).replace(/<head[^>]*>/i, m => m + CW.fontCss() + CW.spkScript + '<script>' + V4BRIDGE + '</script>');
        const fr = h('iframe', { class: 'v4f', srcdoc: html });
        fr.style.cssText = (board ? 'width:1160px;height:570px;border-radius:28px;' : V.full ? 'width:1920px;height:1080px;' : 'width:1780px;height:990px;border-radius:28px;') + 'border:0;display:block;background:transparent';          // full = 课件里原来的整页笔顺页
        const role = MIRROR ? 'mirror' : STUDENT ? 'student' : 'teacher';
        const flush = () => { if (!ready) return; const fresh = evs.filter(x => x.n > lastN); if (!fresh.length) return; lastN = fresh[fresh.length - 1].n; fr.contentWindow.postMessage({ sk: 1, k: 'apply', ev: fresh }, '*'); };
        fr.addEventListener('load', () => { ready = true; fr.contentWindow.postMessage({ sk: 1, k: 'role', role }, '*'); flush(); });
        const w0 = { han: word.han, py: word.py, hv: word.hv, vi: word.vi };
        const onMsg = e => { const m = e.data; if (!m || !m.sk || e.source !== fr.contentWindow || m.k !== 'ev' || remote) return; m.e.n = ++seq; evs.push(m.e); if (evs.length > 1500) { const cut = evs.length - 600; evs = evs.filter((x, k) => x.t !== 'm' || k >= cut); } evn++; modalSync = { w: w0, c: startChar || Array.from(word.han)[0], ev: 'v4', evs: evs.slice(), n: evn };
            if (m.e.t === 'm' || m.e.t === 'i') { const now = Date.now(); if (now - postT > 350) { postT = now; post(); } else { clearTimeout(postTm); postTm = setTimeout(() => { postT = Date.now(); post(); }, 360); } } else post(); };
        window.addEventListener('message', onMsg);
        const ov = openModal(h('div', { class: 'v4w' }, fr)); if (V.full) ov.classList.add('full'); if (V.win) ov.classList.add('win');          // win：整页笔顺页缩成弹窗，关闭用窗口左上角自己的 × 圆钮
        modalKeys = () => false;
        if (board && !MIRROR && !STUDENT) floatBoard(ov, fr);
        strokeCtl = { han: word.han, apply(m) { if (m.ev === 'v4' && m.evs) { evs = m.evs.slice(); flush(); } }, off() { if (board && !remote) boardMem = { evs, seq, evn }; clearTimeout(postTm); window.removeEventListener('message', onMsg); } };
        if (!remote) { modalSync = { w: w0, c: startChar || Array.from(word.han)[0], ev: 'load', n: ++evn }; if (board && evs.length) Object.assign(modalSync, { ev: 'v4', evs: evs.slice() }); post(); }
        return true;
    }
    function openStroke(word, startChar, remote) {
        if (openStrokeV4(word, startChar, remote)) return;
        if (!window.HanziWriter) { if (!remote) alert('笔顺组件未加载'); return; }
        const chars = Array.from(word.han || '').filter(CW.isCJK);
        if (!chars.length) return;
        let idx = Math.max(0, chars.indexOf(startChar)), writer = null, outline = true, shown = true, evn = 0, lastN = -1;
        const emit = (ev, extra) => { if (remote) return; evn++; modalSync = Object.assign({ w: { han: word.han, py: word.py, hv: word.hv, vi: word.vi }, c: chars[idx], ev, n: evn }, extra || {}); post(); };
        const S = 540;                                  // the window is part of the 1920x1080 slide: it scales with it
        const host = h('div', { class: 'swrap', style: { width: S + 'px', height: S + 'px' } });
        const msg = h('div', { class: 'smsg' });
        const tabs = h('div', { class: 'schars' });
        const mk = (label, fn, cls) => h('button', { class: 'btn ' + (cls || ''), onclick: fn }, label);
        const setMsg = t => { msg.innerHTML = t || ''; };
        const strokes = {};
        function load(i) {
            idx = i; host.innerHTML = ''; host.style.pointerEvents = ''; outline = true; shown = true;
            $$('button', tabs).forEach((b, k) => b.classList.toggle('on', k === i));
            setMsg('加载笔顺数据…');
            writer = HanziWriter.create(host, chars[i], {
                width: S - 6, height: S - 6, padding: Math.round(S * 0.05),
                showOutline: true, showCharacter: true, strokeColor: (project.meta.stroke && project.meta.stroke.ink) || (project.meta.theme && project.meta.theme.ink) || '#5F2C16', outlineColor: (project.meta.stroke && project.meta.stroke.outline) || '#e6d8c8', highlightColor: (project.meta.stroke && project.meta.stroke.hl) || '#C00000', drawingColor: (project.meta.stroke && project.meta.stroke.ink) || (project.meta.theme && project.meta.theme.ink) || '#432B20',
                drawingWidth: Math.max(14, S / 16), strokeAnimationSpeed: 1, delayBetweenStrokes: 320, showHintAfterMisses: 3,
                charDataLoader: (c, ok, bad) => hanziGet(c).then(d => { strokes[c] = d; setMsg(hzInfoText(c) || ('共 ' + d.strokes.length + ' 画')); ok(d); }).catch(e => { setMsg('没有这个字的笔顺数据（需要联网下载一次）'); if (bad) bad(e); }),
            });
        }
        chars.forEach((c, i) => tabs.append(h('button', { onclick: () => { load(i); emit('load'); } }, c)));
        const total = () => (strokes[chars[idx]] ? strokes[chars[idx]].strokes.length : '');
        // read-only board that repeats what the teacher does: outline + finished strokes + the live pen trail
        const NS = 'http://www.w3.org/2000/svg'; let watch = null;
        const watchStart = () => {
            const d = strokes[chars[idx]]; if (!d) return;
            if (writer) { try { writer.cancelQuiz(); } catch (er) { /* ignore */ } }
            const old = host.querySelector('svg'); if (old) old.style.visibility = 'hidden';
            const prev = host.querySelector('.watch'); if (prev) prev.remove();
            const wb = document.createElement('div'); wb.className = 'watch'; wb.style.cssText = 'position:absolute;inset:0;z-index:3;pointer-events:none';
            const svg = document.createElementNS(NS, 'svg'); svg.setAttribute('viewBox', '-70 -70 1164 1164'); svg.style.cssText = 'width:100%;height:100%;display:block';
            const mk = (fill, op) => { const g = document.createElementNS(NS, 'g'); g.setAttribute('transform', 'scale(1,-1) translate(0,-900)'); svg.appendChild(g); return g; };
            const base = mk(); d.strokes.forEach(p => { const e = document.createElementNS(NS, 'path'); e.setAttribute('d', p); e.setAttribute('fill', '#e6d8c8'); base.appendChild(e); });
            const done = mk(), trail = document.createElementNS(NS, 'polyline');
            trail.setAttribute('fill', 'none'); trail.setAttribute('stroke', '#432B20'); trail.setAttribute('stroke-width', '34'); trail.setAttribute('stroke-linecap', 'round'); trail.setAttribute('stroke-linejoin', 'round'); svg.appendChild(trail);
            wb.appendChild(svg); host.appendChild(wb); host.style.pointerEvents = 'none'; watch = { d, done, trail, k: 0 }; setMsg('老师在写 · Cô đang viết…');
        };
        const watchTrail = tr => { if (!watch) watchStart(); if (!watch) return; watch.trail.setAttribute('points', (tr || []).map(p => ((p[0] * 1164) - 70).toFixed(0) + ',' + ((p[1] * 1164) - 70).toFixed(0)).join(' ')); };
        const watchStroke = k => { if (!watch) watchStart(); if (!watch) return; watch.trail.setAttribute('points', ''); while (watch.k < k && watch.k < watch.d.strokes.length) { const e = document.createElementNS(NS, 'path'); e.setAttribute('d', watch.d.strokes[watch.k]); e.setAttribute('fill', '#5F2C16'); watch.done.appendChild(e); watch.k++; } setMsg('✓ 第 ' + k + ' 笔'); };
        const watchMiss = () => { if (watch) watch.trail.setAttribute('points', ''); setMsg('再试一次 · Thử lại'); };
        const watchEnd = m => { if (watch) watch.trail.setAttribute('points', ''); setMsg('🎉 完成！共错 ' + (m || 0) + ' 次'); };
        const demo = () => { emit('demo'); writer.cancelQuiz(); setMsg('观看笔顺…'); writer.animateCharacter({ onComplete: () => setMsg(hzInfoText(chars[idx]) || ('共 ' + total() + ' 画')) }); };
        const loop = () => { emit('loop'); writer.cancelQuiz(); setMsg('循环示范（点“重置”停止）'); writer.loopCharacterAnimation(); };
        const practice = () => {
            emit('practice'); host.style.pointerEvents = '';
            if (!remote && !host._trailOn) {                       // teacher: send the pen trail (normalised 0..1) about every 120 ms
                host._trailOn = true; let tr = [], last = 0;
                const nrm = ev => { const r = host.getBoundingClientRect(); return [+((ev.clientX - r.left) / r.width).toFixed(3), +((ev.clientY - r.top) / r.height).toFixed(3)]; };
                host.addEventListener('pointerdown', ev => { tr = [nrm(ev)]; });
                host.addEventListener('pointermove', ev => { if (!tr.length || !(ev.buttons & 1)) return; tr.push(nrm(ev)); const n = Date.now(); if (n - last > 120) { last = n; emit('trail', { tr: tr.slice() }); } });
                const endTr = () => { if (tr.length) { tr = []; } };
                host.addEventListener('pointerup', endTr); host.addEventListener('pointercancel', endTr);
            }
            let miss = 0; setMsg('请按笔顺一笔一笔写（写错会有提示）');
            writer.quiz({ onMistake: () => { miss++; setMsg('再试一次 · Thử lại（' + miss + '）'); emit('miss', { k: miss }); }, onCorrectStroke: d => { setMsg('✓ 第 ' + (d.strokeNum + 1) + ' 笔'); emit('stroke', { k: d.strokeNum + 1 }); }, onComplete: d => { emit('done', { m: d.totalMistakes }); host.style.pointerEvents = 'none'; try { host.dispatchEvent(new MouseEvent('mouseup', { bubbles: true })); host.dispatchEvent(new TouchEvent('touchend', { bubbles: true })); } catch (e) { /* ignore */ } setMsg('🎉 完成！共错 ' + d.totalMistakes + ' 次'); if (idx + 1 < chars.length) setTimeout(() => { load(idx + 1); if (!remote) emit('load'); practice(); }, 900); if (STUDENT && !MIRROR && live.sendResp) live.sendResp(slides[S.i].id, 'w:' + chars[idx], d.totalMistakes, 'write'); } });
        };
        const body = h('div', { class: 'stroke' }, chars.length > 1 ? tabs : null, host, msg,
            h('div', { class: 'sbtns' }, mk('▶ 示范', demo, 'primary'), mk('🔁 循环', loop), mk('✍ 我来写', practice),
                mk('👁 字形', () => { emit('shape'); shown = !shown; shown ? writer.showCharacter() : writer.hideCharacter(); }),
                mk('▦ 轮廓', () => { emit('outline'); outline = !outline; outline ? writer.showOutline() : writer.hideOutline(); }),
                mk('↺ 重置', () => { load(idx); emit('load'); }),
                chars.length > 1 ? mk('下一个字 ▶', () => { load((idx + 1) % chars.length); emit('load'); }) : null));
        const head = h('div', { class: 'mhead' }, h('span', { class: 'hz' }, word.han), h('span', { class: 'mp' }, word.py || ''), h('span', { class: 'mv' }, [word.hv, word.vi].filter(Boolean).join(' · ')), spkBtn(word.han));
        const ov = openModal(h('div', null, head, body));
        modalKeys = e => {
            if (e.key === 'ArrowRight' && chars.length > 1) { load((idx + 1) % chars.length); emit('load'); return true; }
            if (e.key === 'ArrowLeft' && chars.length > 1) { load((idx + chars.length - 1) % chars.length); emit('load'); return true; }
            if (e.key === ' ' || e.key.toLowerCase() === 'd') { demo(); return true; }
            if (e.key.toLowerCase() === 'w') { practice(); return true; }
            if (e.key.toLowerCase() === 'r') { load(idx); return true; }
            return false;
        };
        strokeCtl = {
            han: word.han,
            apply(m) {
                const ci = chars.indexOf(m.c);
                if (m.n === lastN) return; lastN = m.n;
                if (m.ev === 'load') { if (ci >= 0) load(ci); }
                else { if (ci >= 0 && ci !== idx) load(ci); if (!writer) return; if (m.ev === 'demo') demo(); else if (m.ev === 'loop') loop(); else if (m.ev === 'practice') { if (MIRROR) { watch = null; watchStart(); } else practice(); } else if (MIRROR && m.ev === 'trail') watchTrail(m.tr); else if (MIRROR && m.ev === 'stroke') watchStroke(m.k); else if (MIRROR && m.ev === 'miss') watchMiss(); else if (MIRROR && m.ev === 'done') watchEnd(m.m); else if (m.ev === 'shape') { shown = !shown; shown ? writer.showCharacter() : writer.hideCharacter(); } else if (m.ev === 'outline') { outline = !outline; outline ? writer.showOutline() : writer.hideOutline(); } }
            },
        };
        ensureHzInfo(() => { load(Math.max(0, chars.indexOf(startChar))); emit('load'); });
    }
    function applyModal(m) {
        if (!m) { if (strokeCtl) closeModal(); return; }
        if (!strokeCtl || strokeCtl.han !== m.w.han) { openStroke(m.w, m.c, true); }
        setTimeout(() => { if (strokeCtl) strokeCtl.apply(m); }, 250);
    }
    CW.openStroke = openStroke; CW.strokeCtl = () => strokeCtl;

    // ------------------------------------------------------------ slides
    const slides = project.slides;
    const COVER = !(project.meta && project.meta.cover === false);
    // the cover over a hidden line: hand-scribbled pencil / crayon strokes in the colours of the courseware
    const PEN = (() => { if (project.meta && project.meta.pen) return [].concat(project.meta.pen); const t =(project.meta && project.meta.theme) || {}, ok = c => /^#[0-9a-f]{6}$/i.test(c || ''); const a = [t.btn, t.ink, t.on, t.accent].filter(ok); return a.length ? a : ['#8a5a3a', '#3b5f8a', '#a8483a']; })();
    function scribbleUri(w, hh, color, seed) {          // a dry-brush / chalk bar with ragged ends, just as wide as the text
        let s = (seed * 7919 + 17) % 233280; const rnd = () => (s = (s * 9301 + 49297) % 233280) / 233280, j = a => (rnd() - .5) * 2 * a;
        const bar = (y0, y1, x0, x1, jag) => {
            const n = Math.max(6, Math.round((x1 - x0) / 26)); let top = [], bot = [];
            for (let i = 0; i <= n; i++) { const x = x0 + (x1 - x0) * i / n; top.push([x, y0 + j(hh * .035)]); bot.push([x, y1 + j(hh * .035)]); }
            const ends = (x, dir) => { const pts = []; for (let k = 0; k < 6; k++) pts.push([x + dir * Math.abs(j(jag)) * (k % 2 ? 1.4 : .5), y0 + (y1 - y0) * (k + .5) / 6]); return pts; };
            const poly = top.concat(ends(x1, 1)).concat(bot.reverse()).concat(ends(x0, -1).reverse());
            return '<polygon points="' + poly.map(q => q[0].toFixed(1) + ',' + q[1].toFixed(1)).join(' ') + '"/>';
        };
        const m = hh * .22, W = w;
        const shapes = '<g fill="' + color + '" fill-opacity=".93">' + bar(hh * .12, hh * .88, m, W - m, hh * .3) + '</g><g fill="' + color + '" fill-opacity=".55">' + bar(hh * .02, hh * .2, m + W * .04, W * .8, hh * .22) + bar(hh * .8, hh * .98, W * .1, W - m * .6, hh * .22) + '</g>';
        const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="' + w + '" height="' + hh + '" viewBox="0 0 ' + w + ' ' + hh + '"><defs><filter id="b" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="0.012 0.5" numOctaves="2" seed="' + (seed % 90 + 1) + '" result="n"/><feColorMatrix in="n" type="matrix" values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 5.5 0 0 0 -1.35" result="m"/><feComposite in="SourceGraphic" in2="m" operator="in" result="c"/><feTurbulence type="fractalNoise" baseFrequency=".5" numOctaves="2" seed="' + (seed % 50 + 3) + '" result="d"/><feDisplacementMap in="c" in2="d" scale="' + (hh * .08).toFixed(1) + '"/></filter></defs><g filter="url(#b)">' + shapes + '</g></svg>';
        return 'url("data:image/svg+xml,' + encodeURIComponent(svg) + '")';
    }
    ((project.meta && project.meta.selfClick) || []).forEach(n => { if (slides[n - 1]) slides[n - 1].selfClick = true; });
    slides.forEach(s => { const ch = CW.choiceOf(s); if (ch) { s.choice = true; s.selfClick = false; } else if ((s.trig || []).length) s.selfClick = true; });          // choose-the-answer pages: the students click for themselves
    slides.forEach(s => { let covered = false; CW.walkObjs(s.objects || [], o => { if (o.cloze && o.cloze.cover) covered = true; }); if (covered) s.selfClick = false; });          // answer boxes over the blanks: only the teacher's click brings them in
    function slideLabel(s, i) {
        if (s.name) return s.name;
        for (const o of s.objects || []) if (o.kind === 'box' && o.html) { const t = o.html.replace(/<[^>]+>/g, '').replace(/&#8203;|&nbsp;|​/g, '').trim(); if (t) return t.slice(0, 24); }
        return { flash: '闪卡', dialog: '课文' }[s.type] || '第 ' + (i + 1) + ' 页';
    }
    let S = { i: Math.min(+(params.get('s') || store.get('pos', 0)) || 0, slides.length - 1) };
    let cur = null;

    let popOff = null;          // the click-away listener of the open pop-up: it must go when the pop-up closes, or it closes the NEXT pop-up at once (second blank could not be filled)
    function closePop() { $$('.czpop').forEach(p => p.remove()); if (popOff) { popOff(); popOff = null; } }

    // ---- choose-the-answer pages (see CW.choiceOf): the student picks, the pick goes to the teacher, the teacher's reveal shows right / wrong
    const CHMINE = (() => { try { return JSON.parse(sessionStorage.getItem('cw_ch_' + courseId) || '{}'); } catch (e) { return {}; } })();
    const chSave = () => { try { sessionStorage.setItem('cw_ch_' + courseId, JSON.stringify(CHMINE)); } catch (e) { /* ignore */ } };
    function choiceUI(stage, slide, runner) {
        const CH = CW.choiceOf(slide); if (!CH) return null;
        const mine = (CHMINE[slide.id] = CHMINE[slide.id] || {}), sid = slide.id, objOf = id => (CW.findObj(slide.objects, id) || {}).obj;
        const box = ids => { const os = ids.map(objOf).filter(Boolean); const x0 = Math.min(...os.map(o => o.x)), y0 = Math.min(...os.map(o => o.y)), x1 = Math.max(...os.map(o => o.x + o.w)), y1 = Math.max(...os.map(o => o.y + o.h)); return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }; };
        const overlay = h('div', { class: 'chlay' }); stage.append(overlay);
        const send = (key, val) => { if (CWP.canAnswer && !CWP.canAnswer('q', key)) return false; if (live.sendResp) live.sendResp(sid, 'q:' + key, val, 'pick'); return true; };
        const place = (el, b, pad) => { el.style.left = (b.x - pad) + 'px'; el.style.top = (b.y - pad) + 'px'; el.style.width = (b.w + 2 * pad) + 'px'; el.style.height = (b.h + 2 * pad) + 'px'; return el; };
        let pop = null; const closeP = () => { if (pop) { pop.remove(); pop = null; } };
        function draw() {
            overlay.innerHTML = ''; closeP();
            if (CH.kind === 'pick') {
                const rv = CH.revealed(runner), my = mine['1'];
                CH.opts.forEach(op => {
                    const b = box(op.ids), isMine = my === op.label;
                    const mv = rv && (((slide.trig || []).find(t => t.id === op.trig) || {}).effects || []).find(e => e.fx === 'move');          // the right answer has moved: the ring goes with it
                    if (mv && !slide.picks) { b.x += mv.dx * W; b.y += mv.dy * H; }
                    if (!rv && !isMine) return;
                    const cls = rv ? (op.ok ? 'ok' : (isMine ? 'bad' : '')) : 'mine'; if (!cls) return;
                    const r = place(h('div', { class: 'chring ' + cls }), b, 10); if (rv) r.append(h('i', { class: 'chbadge' }, op.ok ? '✔' : '✘'));
                    if (rv && slide.picks && (slide.trig || []).some(tg => CH.opts.some(x => x.trig === tg.id) && tg.effects.some(e => e.fx === 'move'))) r.append(h('b', { style: 'position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font-size:44px;color:#333;background:#fff;border-radius:inherit' }, op.label));          // 题目飞走以后，结果框里还写着是哪个字
                    overlay.append(r);
                });
                const nn = !!(rv && !my); if (CWP.chNote !== nn) { CWP.chNote = nn; CWP.emit('chnote'); }
            } else {
                CH.items.forEach((it, i) => {
                    const n = String(i + 1), my = mine[n], rv = CH.revealed(runner, it), SZ = 46, cx = it.x + it.w / 2, cy = it.y + it.h / 2, b = { x: cx - SZ / 2, y: cy - SZ / 2, w: SZ, h: SZ };
                    const eo = stage.querySelector('[data-id="' + it.id + '"]');          // the letter box of the page: one size, letter in the middle of the white square
                    if (eo) { eo.style.left = b.x + 'px'; eo.style.top = b.y + 'px'; eo.style.width = SZ + 'px'; eo.style.height = SZ + 'px'; eo.style.display = 'flex'; eo.style.alignItems = 'center'; eo.style.justifyContent = 'center'; eo.style.background = '#fff'; eo.style.borderRadius = '10px'; eo.style.textAlign = 'center'; Array.from(eo.querySelectorAll('p')).forEach(p => { p.style.margin = '0'; p.style.textAlign = 'center'; p.style.textIndent = '0'; }); }
                    if (rv) { if (my) overlay.append(place(h('div', { class: 'chmark ' + (my === it.letter ? 'ok' : 'bad') }, (my === it.letter ? '✔' : '✘') + ' ' + my), { x: b.x + SZ + 6, y: b.y, w: 90, h: SZ }, 0)); return; }
                    const sp = place(h('button', { class: 'chspot' + (my ? ' has' : '') }, my || '？'), b, 0);
                    sp.onclick = ev => {
                        ev.stopPropagation(); closeP();
                        pop = h('div', { class: 'chpop' }, CH.letters.map(L => h('button', { class: L === my ? 'on' : '', onclick: e2 => { e2.stopPropagation(); mine[n] = L; chSave(); send(n, L); draw(); } }, L)));
                        pop.style.left = Math.max(4, Math.min(b.x - 20, 1280 - 440)) + 'px'; pop.style.top = (b.y + b.h + 6) + 'px'; overlay.append(pop);
                    };
                    overlay.append(sp);
                });
            }
        }
        if (CH.kind === 'pick') stage.addEventListener('click', ev => {
            if (CH.revealed(runner)) return;
            const o = ev.target.closest && ev.target.closest('[data-id]'); if (!o) return;
            const op = CH.opts.find(x => x.ids.includes(o.dataset.id)); if (!op) return;
            ev.stopPropagation(); mine['1'] = op.label; chSave(); send('1', op.label); draw();
        });
        stage.addEventListener('click', () => closeP());
        draw();
        let sig = '';
        return setInterval(() => { const s2 = runner.k + ':' + runner.fired.join(','); if (s2 !== sig) { sig = s2; draw(); } }, 400);
    }

    // ---- free slide
    function freeView(slide, opts) {
        const stage = CW.makeStage(project, slide, Object.assign({ mode: 'player', resolve }, opts || {}));
        stage.style.transform = `scale(${SC})`; stage.style.transformOrigin = '0 0';
        const holder = h('div', { class: 'slideview' + (opts && opts.overlay ? ' overlay' : '') }, stage);
        setTimeout(() => { $$('img[data-once]', stage).forEach(im => CW.playOnce(im)); CW.runFx(stage); }, 0);          // the cover animation starts now (and again whenever this page is shown again)
        if (!embed && !MIRROR && !(opts && opts.overlay)) CW.walkObjs(slide.objects || [], o => { if (!o.bgm || o.keep) return; const a = stage.querySelector('.o[data-id="' + o.id + '"] audio'); if (a) { a.volume = o.vol || .15; a.loop = true; a.play().catch(() => { /* the browser wants a click first */ }); } });          // 背景音：进页自动小声播放，没有图标和播放条，翻页即停
        if (slide.sound && !embed && !MIRROR && !(opts && opts.overlay)) { try { const a = new Audio(resolve(slide.sound)); a.play().catch(() => { /* the browser wants a click first */ }); } catch (e) { /* no sound */ } }          // the sound of the PowerPoint slide transition
        const cover = COVER && CW.coverEligible(slide), sel = STUDENT && !MIRROR && !!slide.selfClick;
        const runner = new CW.AnimRunner(stage, cover ? CW.withoutCover(slide) : slide, W, H);
        const groups = [];
        const textBox = p => { const rg = document.createRange(); rg.selectNodeContents(p); const rr = rg.getBoundingClientRect(), pr = p.getBoundingClientRect(), k = (pr.width / (p.offsetWidth || 1)) || 1; return { x: (rr.left - pr.left) / k, w: rr.width / k }; };
        const paint = () => groups.forEach((g, i) => g.ps.forEach((p, pi) => {
            p.classList.toggle('cwcov', !g.open); if (g.open) { p.style.backgroundImage = ''; p._scr = ''; return; } if (!p.offsetWidth) return;
            const tb = textBox(p), key = p.offsetWidth + 'x' + p.offsetHeight + ':' + Math.round(tb.x) + ':' + Math.round(tb.w); if (p._scr === key || tb.w < 2) return; p._scr = key;
            const pad = Math.max(10, p.offsetHeight * .3), bw = Math.round(tb.w + pad * 2), bh = Math.round(p.offsetHeight * .98);
            p.style.backgroundImage = scribbleUri(bw, bh, PEN[i % PEN.length], i * 13 + pi + 1); p.style.backgroundSize = bw + 'px ' + bh + 'px'; p.style.backgroundPosition = Math.round(tb.x - pad) + 'px 50%';
        }));
        // 挡条按“第几段”挂在文字上；在网页上改过字以后段落元素是新的，要重新认一遍（recover）
        const findCovers = () => {
            const open = groups.map(g => g.open); groups.length = 0;
            slide.anim.filter(e => e.para && e.cls === 'in').forEach(e => {
                const root = stage.querySelector('[data-id="' + e.obj + '"]'), tx = root && root.querySelector('.tx');
                const ps = tx ? Array.from(tx.children).filter(c => c.tagName === 'P').slice(e.para[0], e.para[1] + 1) : [];
                if (ps.length) groups.push({ ps, open: false });
            });
            const boxes = new Set(); groups.forEach(g => { const tx = g.ps[0] && g.ps[0].parentNode; if (tx) boxes.add(tx); });          // the lines without an effect start uncovered, but a click can cover them too
            // meta.coverRule === 'lines': every line of an example box starts covered, except the first one (lines 1 and 4 of a six-line box, blank lines not counted) and the lines in a pinyin-ruby font
            if (project.meta && project.meta.coverRule === 'lines') {
                groups.length = 0;
                // an example box the teacher gave no animation (same page as animated ones) is covered all the same: three or more lines with Chinese in them
                CW.walkObjs(slide.objects || [], o => { if (o.kind !== 'box' || /^生词条/.test(o.name || '')) return; const tx = stage.querySelector('[data-id="' + o.id + '"] .tx'); if (tx && !boxes.has(tx) && Array.from(tx.children).filter(c => c.tagName === 'P' && c.textContent.replace(/[\s\u200b\ufeff]/g, '')).length >= 3 && /[\u3400-\u9fff]/.test(tx.textContent)) boxes.add(tx); });
                boxes.forEach(tx => {
                    const lines = Array.from(tx.children).filter(c => c.tagName === 'P' && c.textContent.replace(/[\s\u200b\ufeff]/g, '')), heads = lines.length === 6 ? [0, 3] : [0];
                    lines.forEach((c, i) => { const ruby = /Mengshen/i.test(c.getAttribute('style') || '') || !!c.querySelector('[style*="Mengshen"]'), free = heads.includes(i) || ruby; groups.push({ ps: [c], open: free, extra: free }); });
                });
            }
            boxes.forEach(tx => Array.from(tx.children).filter(c => c.tagName === 'P' && c.textContent.trim() && !groups.some(g => g.ps.includes(c))).forEach(c => groups.push({ ps: [c], open: true, extra: true })));
            open.forEach((v, i) => { if (groups[i]) groups[i].open = v; });
        };
        if (cover) {
            findCovers();
            paint(); setTimeout(paint, 250); if (document.fonts && document.fonts.ready) document.fonts.ready.then(paint);
            // a clip that lies over the whole box (句子录音) would swallow the click on a covered line: the first click opens the line, later ones play the clip
            stage.addEventListener('click', ev => {
                if (STUDENT && !sel) return;
                if (!ev.target.closest || ev.target.closest('p') || !document.elementsFromPoint) return;
                const g = document.elementsFromPoint(ev.clientX, ev.clientY).map(el => groups.find(x => !x.open && x.ps.includes(el))).find(Boolean); if (!g) return;
                ev.stopPropagation(); g.open = true; paint(); if (ROLE === 'teacher') post();
            }, true);
            stage.addEventListener('click', ev => {
                if (STUDENT && !sel) return;
                const p = ev.target.closest && ev.target.closest('p'); if (!p || (p.parentNode && p.parentNode.isContentEditable)) return;
                const g = groups.find(x => x.ps.includes(p)); if (!g) return;
                ev.stopImmediatePropagation(); g.open = !g.open; paint(); if (ROLE === 'teacher') post();
            });
        }
        if (sel) stage.addEventListener('click', ev => { if (ev.defaultPrevented || runner.trigs.length) return; const g = groups.find(x => !x.open); if (g) { g.open = true; paint(); } else runner.next(); });
        runner.resolve = resolve; runner.live = !STUDENT || sel; runner.onFire = () => { if (ROLE !== 'teacher') return; post(); if (slide.autoNext && runner.fired.includes(slide.autoNext)) setTimeout(() => { if (slides[S.i] === slide) { goTo(S.i + 1); post(); } }, 1500); };          // click-triggered effects: the teacher's click goes to the students, who only watch
        if (embed || MIRROR) runner.resolve = null;
        runner.mouthResolve = resolve; runner.onMedia = (t, again) => { if (ROLE === 'teacher') { mediaSync = { sid: slide.id, id: t && t.id, again: !!again, ts: Date.now() }; post(); } };          // 老师点卡片：学生端和投屏窗口跟着弹动图、放录音
        let chTimer = null;
        if (STUDENT && !MIRROR && slide.choice) chTimer = choiceUI(stage, slide, runner);
        let audio = null;
        const interactive = slide.objects.some(o => o.quiz || o.cloze);
        if (STUDENT && !MIRROR && interactive && stage._scwin) stage._scwin.classList.add('free');
        // video: the teacher's play / pause / seek goes to the students
        const vids = $$('video', stage);
        if (STUDENT) vids.forEach(v => { v.controls = false; v.preload = 'metadata'; v.setAttribute('playsinline', ''); v.setAttribute('webkit-playsinline', ''); });
        else if (ROLE === 'teacher') vids.forEach(v => {
            const id = v.closest('.o').dataset.id; let last = 0;
            const send = f => { const n = Date.now(); if (!f && n - last < 2000) return; last = n; videoSync = { id, p: !v.paused, t: +v.currentTime.toFixed(2), r: v.playbackRate, ts: n }; const bx = v.closest('.o'); if (bx.classList.contains('vpop')) videoSync.vis = bx.classList.contains('open'); post(); };
            ['play', 'pause', 'seeked', 'ratechange', 'ended'].forEach(ev => v.addEventListener(ev, () => send(true)));
            v.addEventListener('timeupdate', () => { if (!v.paused) send(false); });
        });
        // 弹窗视频（o.pop = 喇叭图标的 id）：点图标弹出并播放，点 × 或再点图标收起；老师的操作同步给学生
        CW.walkObjs(slide.objects || [], o => {
            if (o.kind !== 'video' || !o.pop) return;
            const box = stage.querySelector('.o[data-id="' + o.id + '"]'), icon = stage.querySelector('[data-id="' + o.pop + '"]');
            const v = box && box.querySelector('video'); if (!v || !icon) return;
            box.classList.add('vpop');
            if (MIRROR || (STUDENT && LIVE)) return;
            const tell = open => { if (ROLE === 'teacher') { videoSync = { id: o.id, p: open, t: +v.currentTime.toFixed(2), r: v.playbackRate, ts: Date.now(), vis: open }; post(); } };
            const set = open => {
                box.classList.toggle('open', open);
                if (open) { v.currentTime = 0; v.play().catch(() => { }); } else v.pause();
                tell(open);
            };
            box.append(h('button', { class: 'vpx', title: '关闭', onclick: e => { e.stopPropagation(); set(false); } }, '×'));
            icon.style.cursor = 'pointer';
            icon.addEventListener('click', e => { e.stopPropagation(); set(!box.classList.contains('open')); });
        });
        stage.addEventListener('click', e => {
            const t = e.target;
            if (STUDENT) { if (MIRROR) return; const q0 = t.closest('.qz'), c0 = t.closest('.cz'); if (q0) quizClick(q0); else if (c0) clozeClick(c0, e); return; }
            const tile = t.closest('.o-stroke');
            if (tile) { e.stopPropagation(); const o = CW.findObj(slide.objects, tile.dataset.id); if (o) openStroke(o.obj.word || { han: o.obj.char }, o.obj.char); return; }
            const qz = t.closest('.qz');
            if (qz) { e.stopPropagation(); quizClick(qz); return; }
            const cz = t.closest('.cz');
            if (cz) { e.stopPropagation(); clozeClick(cz, e); return; }
            const au = t.closest('.o-audio');
            if (au) { e.stopPropagation(); const ao = (CW.findObj(slide.objects, au.dataset.id) || {}).obj; if (ao && ao.tap) { const a = $('audio', au); a.currentTime = 0; a.play().catch(() => {}); if (ROLE === 'teacher') { tapSync = { id: au.dataset.id, ts: Date.now() }; post(); } return; } toggleAudio($('audio', au), '', au.dataset.id); return; }
            if (t.closest('.o-video video') && t.closest('video').controls) { e.stopPropagation(); return; }
            const go = t.closest('[data-go]');
            if (go) { e.stopPropagation(); const k = slides.findIndex(s => s.id === go.dataset.go); if (k >= 0) goTo(k); return; }
            const u = t.closest('[data-url]');
            if (u) { e.stopPropagation(); window.open(u.dataset.url, '_blank'); return; }
        });
        // ---- choice questions: objects with quiz{q,opt,correct,m}
        function quizOptEls(q, opt) { return $$('.qz[data-q="' + q + '"][data-opt="' + opt + '"]', stage); }
        function quizFrame(q, opt, cls, badge) {
            const els = quizOptEls(q, opt); if (!els.length) return null;
            let x1 = 1e9, y1 = 1e9, x2 = -1e9, y2 = -1e9;
            els.forEach(x => { x1 = Math.min(x1, x.offsetLeft); y1 = Math.min(y1, x.offsetTop); x2 = Math.max(x2, x.offsetLeft + x.offsetWidth); y2 = Math.max(y2, x.offsetTop + x.offsetHeight); });
            const fr = h('div', { class: 'qframe ' + cls, 'data-q': q, 'data-opt': opt }, badge ? h('span', { class: 'qbadge' }, badge) : null);
            Object.assign(fr.style, { left: (x1 - 8) + 'px', top: (y1 - 6) + 'px', width: (x2 - x1 + 16) + 'px', height: (y2 - y1 + 12) + 'px' });
            els[0].parentElement.append(fr);
            return fr;
        }
        // click = choose (blue frame only); the answer is shown later by quizReveal()
        function quizClick(el) {
            const q = el.dataset.q, opt = el.dataset.opt;
            if (stage.dataset.revealed || MIRROR) return;
            if (STUDENT && CWP.canAnswer && !CWP.canAnswer('q', q)) return;
            $$('.qframe[data-q="' + q + '"]', stage).forEach(x => x.remove());
            quizFrame(q, opt, 'sel');
            if (STUDENT && live.sendResp) live.sendResp(slide.id, 'q:' + q, opt, 'quiz');
        }
        function revealNow(data) {
            const qsOf = {}; CW.walkObjs(slide.objects, o => { if (o.quiz && o.quiz.q) (qsOf[o.quiz.q] = qsOf[o.quiz.q] || []).push(o); });
            Object.keys(qsOf).forEach(q => {
                const right = (qsOf[q].find(o => o.quiz.correct) || { quiz: {} }).quiz.opt;
                const chosen = ($('.qframe.sel[data-q="' + q + '"]', stage) || {}).dataset;
                $$('.qframe[data-q="' + q + '"]', stage).forEach(x => x.remove());
                if (!right) return;
                Array.from(new Set(qsOf[q].map(o => o.quiz.opt))).sort().forEach(opt => { if (opt === right) quizFrame(q, opt, 'ok', '✅'); else quizFrame(q, opt, 'bad', '❌'); });
            });
            stage.dataset.revealed = '1';
            if (data) Object.keys(data).forEach(q => {
                const d = data[q];
                Object.keys(d.opts || {}).forEach(opt => {
                    const fr = $('.qframe[data-q="' + q + '"][data-opt="' + opt + '"]', stage); if (!fr) return;
                    const avs = d.opts[opt] || [];
                    if (avs.length) fr.append(h('div', { class: 'qav' }, avs.map(i => h('img', { src: avatarUrl(i), alt: '' }))));
                    if (opt === d.right && d.n) fr.append(h('span', { class: 'qpct' }, Math.round(d.ok / d.n * 100) + '%'));
                });
            });
            post();
        }
        // ---- fill-in-the-blank: box with cloze{bank:[{k,t}],ans:[...]}
        function clozeClick(sp, ev0) {
            const host = sp.closest('.o'); const o = (CW.findObj(slide.objects, host.dataset.id) || {}).obj; if (!o) return;
            const cfg = o.cloze || {}, ans = cfg.ans || [], i = +sp.dataset.i;
            const bank = (cfg.bank && cfg.bank.length) ? cfg.bank : CW.bankFromBoxes(slide);          // 页面上有 A–E 选项框就让学生点选，不打字
            if (!sp._raw) sp._raw = sp.textContent;
            if (sp.classList.contains('ok') || sp.dataset.locked) return;
            if (STUDENT && CWP.canAnswer && !CWP.canAnswer('c', host.dataset.id + ':' + i)) return;
            const kid = 'c:' + host.dataset.id + ':' + i;
            const fill = (txt, cls) => { sp.textContent = txt; sp.classList.remove('ok', 'bad', 'sel'); if (cls) sp.classList.add(cls); if (txt && txt !== sp._raw) sp.dataset.v = txt; else delete sp.dataset.v; if (STUDENT && live.sendResp && txt && txt !== sp._raw) live.sendResp(slide.id, kid, txt, 'cloze'); if (cfg.cover) markCovers(); };
            const setAns = v => { if (STUDENT) return; (CZ.ans[slide.id] = CZ.ans[slide.id] || {})[kid] = v; saveCz(); };     // the teacher's pick = the right answer
            if (!bank.length) {
                if (sp.querySelector('input')) return;
                const inp = h('input', { class: 'czin', type: 'text', style: { width: Math.max(4, sp._raw.length) + 'ch' } });
                sp.textContent = ''; sp.append(inp); inp.focus();
                const done = () => { const v = inp.value.trim(); if (!v) { fill(sp._raw, ''); return; } setAns({ t: v }); fill(v, 'sel'); };
                inp.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') done(); if (e.key === 'Escape') fill(sp._raw, ''); });
                inp.addEventListener('blur', done); inp.addEventListener('click', e => e.stopPropagation());
                return;
            }
            closePop();
            const r = sp.getBoundingClientRect();
            const pop = h('div', { class: 'czpop' }, bank.map(b => h('button', {
                onclick: ev => {
                    ev.stopPropagation(); closePop();
                    setAns({ k: b.k, t: b.t }); fill(b.t, 'sel');
                    if (!STUDENT) { const a = String(ans[i] || ''); CWP.emit('czpick', { key: kid, right: !!a && (String(b.k).toLowerCase() === a.toLowerCase() || b.t === a) }); }
                },
            }, h('b', null, b.k), ' ' + b.t)));
            document.body.append(pop);
            const pw = pop.offsetWidth;
            pop.style.left = Math.max(8, Math.min(innerWidth - pw - 8, r.left + r.width / 2 - pw / 2)) + 'px';
            const below = r.bottom + 8 + pop.offsetHeight < innerHeight;
            pop.style.top = (below ? r.bottom + 8 : r.top - pop.offsetHeight - 8) + 'px';
            setTimeout(() => { if (!pop.isConnected) return; document.addEventListener('click', closePop, { once: true }); popOff = () => document.removeEventListener('click', closePop); }, 0);
        }
        if (PRES) setTimeout(() => {
            const sa = czAnswers(slide);
            $$('.cz', stage).forEach(sp => { const host = sp.closest('.o'), a = sa['c:' + host.dataset.id + ':' + sp.dataset.i]; if (((CW.findObj(slide.objects, host.dataset.id) || {}).obj || { cloze: {} }).cloze.cover) return; if (a && a.t) { if (!sp._raw) sp._raw = sp.textContent; sp.textContent = a.t; sp.classList.add('sel'); } });
        }, 0);
        if (ROLE === 'teacher' && stage._scwin) { let st = 0; stage._scwin.addEventListener('scroll', () => { clearTimeout(st); st = setTimeout(post, 120); }); }
        return {
            el: holder, runner,
            recover() { if (!cover) return; findCovers(); paint(); setTimeout(paint, 250); },
            sync(st) {
                if (!st || st.k == null) return;
                if (st.k > runner.k) { let n = 0; while (runner.k < st.k && n++ < 50) runner.next(); }
                else if (st.k < runner.k && !sel) runner.reset(st.k, false);
                if (st.mm && st.mm.sid === slide.id && st.mm.ts !== mediaSeen) { mediaSeen = st.mm.ts; const mt = runner.trigs.find(x => x.id === st.mm.id); if (mt) runner.playMedia(mt, !runner.resolve, st.mm.again); else if (!st.mm.id) { const pop = stage.querySelector('.cwmouth'); if (pop) pop.remove(); } }
                if (st.tr) { if (!sel && runner.fired.some(id => !st.tr.includes(id))) runner.reset(runner.k, false); st.tr.forEach(id => runner.fire(id)); }
                if (st.cv && groups.length) { st.cv.forEach((v, i) => { if (groups[i]) groups[i].open = sel ? (groups[i].open || !!v) : !!v; }); paint(); }
                if (st.rv && !stage.dataset.revealed) revealNow(st.rvd || null);
                else if (!st.rv && stage.dataset.revealed) this.reset();
                const w = stage._scwin;
                if (w && st.sc != null && !w.classList.contains('free')) w.scrollTo({ top: st.sc * Math.max(0, w.scrollHeight - w.clientHeight), behavior: 'smooth' });
            },
            relayout() { CW.relayoutScroll(stage, slide, false); if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => CW.relayoutScroll(stage, slide, false)); },
            scrollBy(dir) { const w = stage._scwin; if (!w || w.scrollHeight <= w.clientHeight + 2) return false; w.scrollBy({ top: dir * 160, behavior: 'smooth' }); return true; },
            quizReveal(data) { if (data === undefined && CWP.quizData) { data = CWP.quizData(slide); CWP.rvd = data; } revealNow(data); }, hasQuiz: slide.objects.some(o => o.quiz), slide,
            reset() { const had = stage.dataset.revealed; delete stage.dataset.revealed; CWP.rvd = null; $$('.qframe', stage).forEach(x => x.remove()); $$('.cz', stage).forEach(x => { if (x._raw) x.textContent = x._raw; x.classList.remove('ok', 'bad', 'sel', 'miss'); }); $$('.czmine', stage).forEach(x => x.remove()); if (had && ROLE === 'teacher') post(); },
            destroy() { if (CWP.chNote) { CWP.chNote = false; CWP.emit('chnote'); } clearInterval(chTimer); closePop(); if (CZ.rv && CZ.rv.slide === slide.id) CZ.rv = null; $$('audio,video', holder).forEach(m => m.pause()); hideBar(); videoSync = null; tapSync = null; mediaSync = null; hearOff(); },
            next() { const g = groups.find(x => !x.open); if (g) { g.open = true; paint(); return true; } return runner.next(); },
            prev() { const g = groups.slice().reverse().find(x => x.open && !x.extra); if (g) { g.open = false; paint(); return true; } return runner.prev(); },
            finish() { groups.forEach(g => { g.open = true; }); paint(); runner.finish(); },
            state: () => { const w = stage._scwin; return { cv: groups.map(g => g.open ? 1 : 0), k: runner.k, tr: runner.fired.slice(), total: runner.total, rv: !!stage.dataset.revealed, sc: w && w.scrollHeight > w.clientHeight ? +(w.scrollTop / (w.scrollHeight - w.clientHeight)).toFixed(4) : null }; },
        };
    }

    // ---- audio bar (slides up from the bottom, can be collapsed)
    let barAudio = null, barEl = null, barHid = false;
    function toggleAudio(a, icon, id) {
        if (!a) return;
        showBar(a, icon, id);
        if (a.paused) a.play(); else a.pause();
    }
    function ensureBar() {
        if (barEl) return barEl;
        const PLAY = '<svg viewBox="0 0 24 24" width="1em" height="1em"><path d="M7 4.5v15l13-7.5z" fill="currentColor"/></svg>', PAUSE = '<svg viewBox="0 0 24 24" width="1em" height="1em"><path d="M6 4h4.5v16H6zM13.5 4H18v16h-4.5z" fill="currentColor"/></svg>';
        const play = h('button', { class: 'play' }); play.innerHTML = PLAY;
        const range = h('input', { type: 'range', min: 0, max: 1000, value: 0 });
        const t1 = h('span', null, '0:00'), t2 = h('span', null, '0:00');
        const SP = [0.75, 0.9, 1, 1.15]; let spi = 2;
        const speed = h('button', { class: 'btn sm spd', title: '播放速度' }, '1×'); Object.defineProperty(speed, 'value', { get: () => SP[spi], set: v => { const k = SP.indexOf(+v); if (k >= 0) { spi = k; speed.textContent = SP[k] + '×'; } } });
        barEl = h('div', { class: 'pbar' }, play, h('div', { class: 'bar' }, range, h('div', { class: 'tm' }, t1, t2)), speed,
            h('button', { class: 'btn sm rpl', title: '从头播放', onclick: () => { if (barAudio) { barAudio.currentTime = 0; barAudio.play(); } } }, '⟲'),
            h('button', { class: 'btn sm hid', title: '收起播放条', onclick: () => { barEl.classList.remove('show'); barHid = true; audioPost(true); } }, '⌄'));
        barEl._ = { play, range, t1, t2, speed, PLAY, PAUSE };
        play.onclick = () => { if (barAudio) { barAudio.paused ? barAudio.play() : barAudio.pause(); } };
        range.oninput = () => { if (barAudio && barAudio.duration) barAudio.currentTime = barAudio.duration * range.value / 1000; };
        speed.onclick = () => { spi = (spi + 1) % SP.length; speed.textContent = SP[spi] + '×'; if (barAudio) { barAudio.playbackRate = SP[spi]; audioPost(true); } };
        $('#app').append(barEl);
        return barEl;
    }
    const fmt = s => { s = Math.floor(s || 0); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
    let barAudioId = '', lastAuPost = 0;
    function audioPost(force) {
        if (!barAudio) return;
        const now = Date.now(); if (!force && now - lastAuPost < 2000) return; lastAuPost = now;
        audioSync = { id: barAudioId, p: !barAudio.paused, t: +barAudio.currentTime.toFixed(2), r: barAudio.playbackRate, ts: now, hid: barHid ? 1 : 0 }; post();
    }
    function showBar(a, icon, id, hid) {
        const b = ensureBar(); if (hid === undefined) barHid = false; else barHid = !!hid;
        barAudioId = id || barAudioId;
        b._.play.style.backgroundImage = icon ? 'url("' + icon + '")' : '';
        b._.play.classList.toggle('ico', !!icon);
        if (barAudio !== a) {
            if (barAudio) barAudio.pause();
            barAudio = a;
            a.ontimeupdate = () => { b._.range.value = a.duration ? a.currentTime / a.duration * 1000 : 0; b._.t1.textContent = fmt(a.currentTime); b._.t2.textContent = fmt(a.duration); if (!a.paused) audioPost(false); };
            a.onseeked = () => audioPost(true);
            a.onplay = () => { b._.play.innerHTML = b._.PAUSE; b._.play.classList.add('playing'); audioPost(true); };
            a.onpause = () => { b._.play.innerHTML = b._.PLAY; b._.play.classList.remove('playing'); audioPost(true); };
            a.onloadedmetadata = () => { b._.t2.textContent = fmt(a.duration); };
        }
        requestAnimationFrame(() => b.classList.toggle('show', !barHid));
    }
    function hideBar() { if (barEl) barEl.classList.remove('show'); if (barAudio) { barAudio.onpause = null; barAudio.pause(); barAudio = null; } audioSync = null; }
    function applyVideo(vd) {
        if (!vd) return;
        const v = $('.o[data-id="' + vd.id + '"] video'); if (!v) return;
        const vbox = v.closest('.o'); if (vd.vis !== undefined && vbox.classList.contains('vpop')) vbox.classList.toggle('open', !!vd.vis);
        const go = () => {
            const want = vd.p ? vd.t + Math.max(0, Math.min(5, (Date.now() - vd.ts) / 1000)) * (vd.r || 1) : vd.t;
            if (Math.abs(v.currentTime - want) > 1.2) { try { v.currentTime = want; } catch (e) { /* ignore */ } }
            v.playbackRate = vd.r || 1;
            if (vd.p && v.paused) v.play().catch(() => { v.muted = true; v.play().catch(() => { }); hearBtn(() => { v.muted = false; v.play().catch(() => { }); }); });
            else if (!vd.p && !v.paused) v.pause();
        };
        if (v.readyState < 1) { v._goLast = go; if (!v._goWait) { v._goWait = true; v.addEventListener('loadedmetadata', () => { v._goWait = false; v._goLast(); }, { once: true }); v.load(); } } else go();
    }
    function applyAudio(au) {
        if (!au) { if (barAudio) hideBar(); return; }
        const a = $('.o[data-id="' + au.id + '"] audio'); if (!a) return;
        showBar(a, '', au.id, au.hid);
        const go = () => {
            const want = au.p ? au.t + Math.max(0, Math.min(5, (Date.now() - au.ts) / 1000)) * (au.r || 1) : au.t;
            if (Math.abs(a.currentTime - want) > 1.2) { try { a.currentTime = want; } catch (e) { /* ignore */ } }
            a.playbackRate = au.r || 1;
            if (au.p && a.paused) a.play().then(hearOff).catch(() => hearBtn(() => a.play().catch(() => { })));
            else if (!au.p && !a.paused) a.pause();
        };
        if (a.readyState < 1) { a.preload = 'metadata'; a._goLast = go; if (!a._goWait) { a._goWait = true; a.addEventListener('loadedmetadata', () => { a._goWait = false; a._goLast(); }, { once: true }); a.load(); } } else go();          // 状态每 0.25 秒来一次：只 load 一次，不然一直被打断，永远加载不完（学生端播放条不动）
    }

    // ---- 学生端出声
    const SILENT = 'data:audio/wav;base64,UklGRiYAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQIAAAAAAA==';
    const SA = new Audio(); let saOk = false, tapSeen = null, tapFirst = true;
    function hearOff() { const b = document.getElementById('cwhear'); if (b) b.remove(); }
    function hearBtn(go) { hearOff(); document.body.append(h('button', { id: 'cwhear', onclick: e => { e.stopPropagation(); hearOff(); go(); } }, h('img', { src: 'data:image/png;base64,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', alt: '', style: 'width:1.4em;height:1.4em;vertical-align:-.3em' }), ' 点这里听声音 · Chạm để nghe')); }
    if (STUDENT && !MIRROR) document.addEventListener('pointerdown', () => { if (saOk) return; saOk = true; SA.src = SILENT; SA.play().catch(() => { saOk = false; }); }, true);
    function applyTap(tp) {
        const first = tapFirst; tapFirst = false;
        if (!tp || tp.ts === tapSeen) return; tapSeen = tp.ts; if (first) return;          // 刚进课堂时，之前点过的那一下不补播
        const a = $('.o[data-id="' + tp.id + '"] audio'); if (!a) return;
        const src = a.currentSrc || a.src; if (!src) return;
        const go = () => { SA.src = src; SA.play().then(() => { saOk = true; hearOff(); }).catch(() => hearBtn(go)); };
        go();
    }

    // ---- flashcards
    function flashView(slide) {
        const words = (slide.flash && slide.flash.words) || [];
        const cfg = Object.assign({ shuffle: false, front: 'han', auto: false, showHv: true, size: 1 }, store.get('flashCfg', {}));
        if (STUDENT) { cfg.shuffle = false; cfg.front = 'han'; cfg.size = 1; }
        let order = [], pos = 0, flipped = false;
        const root = h('div', { class: 'panel flash' + (slide.flash && slide.flash.sent ? ' sent' : '') });
        const fcfg = (slide.flash && slide.flash.frame) || null;
        if (fcfg && fcfg.color) root.style.background = fcfg.color;
        if (fcfg && fcfg.radius != null) root.style.borderRadius = (fcfg.radius * 0.6) + 'rem';
        const SENT = !!(slide.flash && slide.flash.sent);
        const lineOf = t => String(t).split(/[|｜\s]+/).filter(Boolean);
        const maxLine = Math.max(6, ...words.map(w => Math.max(0, ...lineOf(w.han).map(l => Array.from(l).length))));
        function rebuild() {
            order = words.map((_, i) => i);
            if (cfg.shuffle) for (let a = order.length - 1; a > 0; a--) { const b = Math.floor(Math.random() * (a + 1)); [order[a], order[b]] = [order[b], order[a]]; }
            pos = 0; flipped = false;
        }
        rebuild();
        const saveCfg = () => { if (!STUDENT) store.set('flashCfg', cfg); };
        let showSet = false;
        function faceHtml(w, side) {
            const big = t => `<div class="big ${Array.from(t).length > 5 ? 'xl' : ''}">${esc(t)}</div>`;
            if (side === 'front') {
                if (cfg.front === 'han') return big(w.han);
                if (cfg.front === 'py') return `<div class="py" style="font-size:4.4rem">${esc(w.py)}</div>`;
                return `<div class="vi" style="font-size:3.4rem">${esc(w.vi || '（暂无词义）')}</div>`;
            }
            const parts = [];
            if (cfg.front !== 'han') parts.push(`<div class="fhan">${esc(w.han)}</div>`);
            if (cfg.front !== 'py') parts.push(`<div class="py">${esc(w.py)}</div>`);
            if (cfg.showHv && w.hv) parts.push(`<div class="hv">${esc(w.hv)}</div>`);
            if (cfg.front !== 'vi') parts.push(`<div class="vi">${esc(w.vi || '（暂无词义）')}</div>`);
            return parts.join('');
        }
        function settingsBox() {
            const sel = h('select', { onchange: e => { cfg.front = e.target.value; saveCfg(); draw(); } }, [['han', '汉字'], ['py', '拼音'], ['vi', '词义']].map(([v, t]) => h('option', { value: v, selected: cfg.front === v }, t)));
            return h('div', { class: 'fsettings' }, h('label', null, '先看：', sel),
                h('label', null, h('input', { type: 'checkbox', checked: cfg.showHv, onchange: e => { cfg.showHv = e.target.checked; saveCfg(); draw(); } }), '背面显示汉越音'),
                h('label', null, h('input', { type: 'checkbox', checked: cfg.auto, onchange: e => { cfg.auto = e.target.checked; saveCfg(); } }), '翻页自动朗读'));
        }
        // change the size in place: the card keeps its word and its flip state, nothing is redrawn
        function sizeTo(d) { cfg.size = Math.max(.5, Math.min(1.8, +(cfg.size + d).toFixed(2))); saveCfg(); root.style.setProperty('--fz', cfg.size); post(); }
        function flip() { flipped = !flipped; const c = $('.fcard', root); if (c) c.classList.toggle('flip', flipped); post(); }
        function nextCard() { if (view.next()) return; goTo(S.i + 1); }
        function prevCard() { if (view.prev()) return; goTo(S.i - 1, true); }
        // right (points + next card) / wrong (turn the card over): everybody sees the buttons, only the teacher can press them
        function judgeBar() {
            const ok = h('button', { class: 'jok', onclick: () => { if (STUDENT) return; CWP.emit('judge', { ok: 1 }); if (view.next()) { post(); } else goTo(S.i + 1); CWP.emit('advance'); } }, '✔ 对');
            const no = h('button', { class: 'jno', onclick: () => { if (STUDENT) return; if (!flipped) flip(); } }, '✘ 错');
            return h('div', { class: 'jb' }, no, ok);
        }
        function draw() {
            root.innerHTML = '';
            if (!words.length) { root.append(h('div', { class: 'fempty' }, '这一页的闪卡还没有词语。')); return; }
            const w = words[order[pos]];
            const seg = h('div', { class: 'seg' },
                h('button', { class: cfg.shuffle ? '' : 'on', onclick: () => { cfg.shuffle = false; saveCfg(); rebuild(); draw(); } }, '▶ 顺序'),
                h('button', { class: cfg.shuffle ? 'on' : '', onclick: () => { cfg.shuffle = true; saveCfg(); rebuild(); draw(); } }, '🔀 随机'));
            const tools = h('div', { class: 'ftools' }, seg,
                h('button', { class: 'btn sm', onclick: () => { rebuild(); draw(); } }, '↺ 重来'),
                h('button', { class: 'btn sm' + (showSet ? ' on' : ''), onclick: () => { showSet = !showSet; draw(); } }, '⚙ 设置'),
                h('button', { class: 'btn sm', title: '字小一点', onclick: () => sizeTo(-.1) }, 'A−'), h('button', { class: 'btn sm', title: '字大一点', onclick: () => sizeTo(.1) }, 'A+'),
                h('span', { class: 'fcount' }, (pos + 1) + ' / ' + order.length));
            if (SENT) {
                const sz = Math.min(5.6, 46 / maxLine) * (slide.flash.fz || 1);
                const lines = lineOf(w.han).map(l => '<div class="sl">' + esc(l) + '</div>').join('');
                const sc = h('div', { class: 'fcard sent' + (flipped ? ' flip' : ''), onclick: flip }, h('div', { class: 'sbody', style: { '--sz': sz + 'rem' } }, h('div', { class: 'shan', html: lines }), h('div', { class: 'sre', html: '<div class="py">' + esc(w.py || '') + '</div><div class="vi">' + esc(w.vi || '') + '</div>' })));
                root.style.setProperty('--fz', cfg.size);
                const scorner = h('div', { class: 'corner' }, spkBtn(String(w.han).replace(/[|｜]/g, '')));
                root.append(tools, h('div', { class: 'fstage' }, h('button', { class: 'fnav', onclick: prevCard, title: '上一张 ←' }, '‹'), h('div', { class: 'fwrap' }, sc, scorner), h('button', { class: 'fnav', onclick: nextCard, title: '下一张 →' }, '›')), judgeBar());
                return;
            }
            const front = h('div', { class: 'fface front', html: faceHtml(w, 'front') });
            const back = h('div', { class: 'fface back', html: faceHtml(w, 'back') });
            const corner = h('div', { class: 'corner' }, spkBtn(w.han), h('button', { title: '笔顺', onclick: e => { e.stopPropagation(); openStroke(w); } }, '✍'));
            root.style.setProperty('--fz', cfg.size);
            const card = h('div', { class: 'fcard' + (flipped ? ' flip' : ''), onclick: flip }, h('div', { class: 'in' }, front, back));
            if (showSet) root.append(h('div', { class: 'fsetwrap' }, settingsBox()));
            root.append(tools, h('div', { class: 'fstage' }, h('button', { class: 'fnav', onclick: prevCard, title: '上一张 ←' }, '‹'), h('div', { class: 'fwrap' }, card, corner), h('button', { class: 'fnav', onclick: nextCard, title: '下一张 →' }, '›')), judgeBar());
        }
        draw();
        const view = {
            el: root, comp: true, sectionNav: true,
            next() { if (pos < order.length - 1) { pos++; flipped = false; draw(); if (cfg.auto) speak(words[order[pos]].han); return true; } return false; },
            prev() { if (pos > 0) { pos--; flipped = false; draw(); return true; } return false; },
            key(e) {
                const k = e.key.toLowerCase();
                if (k === ' ' || k === 'enter' || k === 'arrowup' || k === 'arrowdown') { flip(); return true; }
                if (k === 's') { cfg.shuffle = !cfg.shuffle; saveCfg(); rebuild(); draw(); return true; }
                return false;
            },
            state: () => ({ pos: pos + 1, total: order.length, w: order[pos], f: flipped, fz: cfg.size, fr: cfg.front, hv: cfg.showHv }),
            sync(s) {
                if (!s || s.w == null) return;
                const i = order.indexOf(s.w); if (i < 0) return;
                const same = i === pos && cfg.front === s.fr && cfg.showHv === s.hv;
                cfg.size = s.fz || 1; cfg.front = s.fr || 'han'; cfg.showHv = s.hv !== false;
                if (same) { root.style.setProperty('--fz', cfg.size); flipped = !!s.f; const c = $('.fcard', root); if (c) c.classList.toggle('flip', flipped); return; }
                pos = i; flipped = !!s.f; draw();
            },
        };
        return view;
    }

    // ---- dialogue (课文)
    function dialogView(slide) {
        const d = slide.dialog || { lines: [] };
        const prose = d.lines.length > 0 && d.lines.every(l => !(l.speaker || l.name));
        let py = d.py != null ? !!d.py : store.get('textPy', false), fsz = d.fz ? +(2.3 * d.fz).toFixed(2) : store.get('textSz', 2.3), hl = store.get('textHl', false);
        let ind = store.get('textInd', true), plh = store.get('textLh', 1.9);
        const vocab = Array.from(new Set(slides.filter(s => s.vocab && s.vocab.han).flatMap(s => String(s.vocab.han).split(/[\/／、]/)))).filter(Boolean).sort((a, b) => b.length - a.length);
        const dlg = h('div', { class: 'dlg' + (py ? '' : ' nopy') + (hl ? ' hl' : '') });
        if (d.reserve) dlg.style.marginRight = (d.reserve * SC) + 'px';          // room on the right for pictures placed on the page
        function marks(text) {
            const m = new Array(text.length).fill(false);
            vocab.forEach(w => { let i = text.indexOf(w); while (i >= 0) { for (let k = 0; k < w.length; k++) m[i + k] = true; i = text.indexOf(w, i + w.length); } });
            return m;
        }
        function lineEl(l, idx) {
            const side = l.side || (idx % 2 === 0 ? 'left' : 'right');
            const text = (l.tokens || []).map(t => t.z != null ? t.z : t.t).join('');
            const mk = marks(text);
            const toks = (l.tokens || []).map((t, i) => {
                const cl = mk[i] ? ' v' : '';
                return t.z != null ? h('span', { class: 'c' + cl }, h('i', null, t.p), h('span', null, t.z)) : h('span', { class: 't' + cl }, t.t);
            });
            const b = h('div', { class: 'bubble' + (prose ? ' prose' : ''), style: { fontSize: fsz + 'rem' }, onclick: () => { if (!STUDENT) speak(text); } }, toks);
            const av = l.avatar || (project.speakers || {})[l.speaker];
            if (!(l.speaker || l.name)) return h('div', { class: 'line narr' }, b);
            return h('div', { class: 'line ' + side }, h('div', { class: 'av' }, h('div', { class: 'frame' }, av ? h('img', { src: resolve(av), alt: '' }) : null), h('b', null, l.speaker || l.name)), b);
        }
        function draw() {
            dlg.innerHTML = ''; d.lines.forEach((l, i) => dlg.append(lineEl(l, i)));
            dlg.classList.toggle('nopy', !py); dlg.classList.toggle('hl', hl);
            dlg.style.setProperty('--ind', ind ? '2em' : '0'); dlg.style.setProperty('--plh', plh);
            dlg.style.setProperty('--avs', d.avs || 1.3); dlg.style.setProperty('--lgap', ((d.gap != null ? d.gap : 1.6) * .625) + 'rem');
        }
        draw();
        const sv = (k, v) => { if (!STUDENT) store.set(k, v); };
        const tg = (label, get, set, title) => { const b = h('button', { class: 'btn sm' + (get() ? ' on' : ''), title, onclick: () => { set(!get()); b.classList.toggle('on', get()); draw(); post(); } }, label); return b; };
        const bar = h('div', { class: 'thead' }, h('h2', null, d.title || slide.name || '课文'), h('div', { class: 'intro' }, d.intro || ''),
            STUDENT ? null : tg('拼', () => py, v => { py = v; sv('textPy', v); }, '显示 / 隐藏拼音'),
            tg('生词', () => hl, v => { hl = v; sv('textHl', v); }, '高亮本课生词'),
            prose ? tg('缩进', () => ind, v => { ind = v; sv('textInd', v); }, '首行缩进') : null,
            prose ? h('button', { class: 'btn sm', title: '行距小一点', onclick: () => { plh = Math.max(1.2, +(plh - .15).toFixed(2)); sv('textLh', plh); draw(); post(); } }, '≡−') : null,
            prose ? h('button', { class: 'btn sm', title: '行距大一点', onclick: () => { plh = Math.min(3.2, +(plh + .15).toFixed(2)); sv('textLh', plh); draw(); post(); } }, '≡+') : null,
            h('button', { class: 'btn sm', title: '字小一点', onclick: () => { fsz = Math.max(1.4, fsz - .2); sv('textSz', fsz); draw(); post(); } }, 'A−'),
            h('button', { class: 'btn sm', title: '字大一点', onclick: () => { fsz = Math.min(6, fsz + .2); sv('textSz', fsz); draw(); post(); } }, 'A+'));
        let scT = 0;
        if (ROLE === 'teacher') dlg.addEventListener('scroll', () => { clearTimeout(scT); scT = setTimeout(post, 120); });
        const dstate = () => ({ py, hl, fsz, ind, plh, sc: dlg.scrollHeight > dlg.clientHeight ? +(dlg.scrollTop / (dlg.scrollHeight - dlg.clientHeight)).toFixed(4) : 0 });
        const dsync = s => {
            if (!s || s.fsz == null) return;
            const ch = py !== s.py || hl !== s.hl || fsz !== s.fsz || ind !== s.ind || plh !== s.plh;
            py = s.py; hl = s.hl; fsz = s.fsz; ind = s.ind; plh = s.plh;
            if (ch) draw();
            if (s.sc != null) dlg.scrollTo({ top: s.sc * Math.max(0, dlg.scrollHeight - dlg.clientHeight), behavior: 'smooth' });
        };
        return { state: dstate, sync: dsync, el: h('div', { class: 'panel text' }, bar, d.image ? h('div', { class: 'dwrap' }, dlg, h('img', { class: 'dimg', src: resolve(d.image), alt: '' })) : dlg), comp: true };
    }

    // ------------------------------------------------------------ shell
    // 目录只列环节入口（封面 / 目标 / 热身 / 复习 / 生词 / 课文 / 语法 / 练习 / 总结），不列每一页
    function tocOf(list) {
        const plain = s => (s.objects || []).filter(o => o.kind === 'box' && o.html).map(o => o.html.replace(/<style[\s\S]*?<\/style>|<[^>]+>/g, '')).join(' ').replace(/&#8203;|&nbsp;|​/g, '');
        let seenWord = false, seenSum = false;
        const cat = list.map((s, i) => {
            const tag = String(s.tag || ''), t = (s.name || '') + ' ' + (s.section || '') + ' ' + plain(s), head = t.slice(0, 80);
            if (i === 0) return '封面';
            if (seenSum) return '总结';
            if (/html:lesson/.test(tag) || /总结|Tổng kết/i.test(head)) { seenSum = true; return '总结'; }
            if (s.vocab || /vocab/.test(tag)) { seenWord = true; return '生词'; }
            if (s.type === 'flash' || /flash/.test(tag)) return seenWord ? '生词' : '复习';
            if (/listen|quiz|dialog/.test(tag) || s.type === 'dialog' || /听课文|课文\s*\d/.test(head)) return '课文';
            if (/目标|Mục tiêu/i.test(head)) return '目标';
            if (/热身|Khởi động/i.test(head)) return '热身';
            if (/复习|Ôn tập|Ôn lại/i.test(head)) return '复习';
            if (/练习|Luyện tập|Điền từ|选词|连词成句|Sắp xếp/i.test(head)) return '练习';
            if (/语法|Ngữ pháp|Cụm |Câu |Vị trí|Cấu trúc|Cách dùng|Bổ ngữ|Trợ từ|Phó từ|Giới từ|Đại từ|Động từ|Lượng từ|完成句子/i.test(head)) return '语法';
            return '';          // 只有图片的分隔页等：跟后面的环节走
        });
        // 没认出来的页：是整页固定画面（分隔页）就算进后面的环节，否则跟前面
        for (let i = cat.length - 2; i > 0; i--) if (!cat[i] && (list[i].fixed || list[i].shot)) cat[i] = cat[i + 1];
        for (let i = 1; i < cat.length; i++) if (!cat[i]) cat[i] = cat[i - 1] === '封面' ? '热身' : cat[i - 1];
        const out = [];
        cat.forEach((name, i) => { const last = out[out.length - 1]; if (last && last.name === name) last.end = i; else out.push({ name, i, end: i }); });
        // 练习中间夹着的一两页生词 / 课文样子的题目页，仍算练习
        for (let k = out.length - 2; k > 0; k--) if (/^(生词|课文)$/.test(out[k].name) && out[k].end - out[k].i < 2 && out[k - 1].name === '练习') {
            let n = k + 1; while (n < out.length && /^(生词|课文)$/.test(out[n].name) && out[n].end - out[n].i < 2) n++;
            if (n < out.length && out[n].name === '练习') { out[k - 1].end = out[n].end; out.splice(k, n - k + 1); }
        }
        if (!out.some(x => x.name === '目标') && /目标/.test(String((list[0] || {}).name || ''))) out[0].title = '封面 · 目标';
        const total = {}, seq = {}; out.forEach(x => { total[x.name] = (total[x.name] || 0) + 1; });
        out.forEach(x => { seq[x.name] = (seq[x.name] || 0) + 1; x.label = x.title ? x.title : total[x.name] > 1 ? x.name + ' ' + seq[x.name] : x.name; });
        return out;
    }
    function buildOutline() {
        const o = $('#outline'); o.innerHTML = '';
        const ic = { '封面': '🏠', '目标': '🎯', '热身': '🔥', '复习': '🔁', '生词': '📖', '课文': '💬', '语法': '🧩', '练习': '✏️', '总结': '⭐' };
        tocOf(slides).forEach(x => o.append(h('button', { class: 'oi', 'data-i': x.i, 'data-end': x.end, onclick: () => goTo(x.i) }, h('span', { class: 'ic' }, ic[x.name] || '▫️'), x.label, h('small', null, x.i + 1))));
    }
    // 动态背景：整课只有一个视频，放在内容层下面，铺满当前页的舞台；换页时不重载，所以不闪
    let bgVid = null, bgVidFor = null;
    function syncBgVideo(root) {
        const st = root.querySelector('.cw-stage'), bg = st && st.querySelector('.cw-bg[data-bgv]');
        if (!bg) { if (bgVid) bgVid.style.display = 'none'; bgVidFor = null; return; }
        if (!bgVid) {
            bgVid = document.createElement('video'); bgVid.muted = true; bgVid.loop = true; bgVid.autoplay = true; bgVid.playsInline = true; bgVid.preload = 'auto';
            bgVid.style.cssText = 'position:fixed;z-index:1;object-fit:fill;pointer-events:none;';
            const vw = document.getElementById('view'); vw.parentNode.insertBefore(bgVid, vw);          // 和内容层同一个父级、紧挨在它下面
            
        }
        if (bgVidFor !== bg.dataset.bgv) {
            bgVidFor = bg.dataset.bgv; bgVid.src = bgVidFor;
            bgVid.addEventListener('loadedmetadata', () => { try { bgVid.currentTime = (Date.now() / 1000) % (bgVid.duration || 12); } catch (e) { /* ignore */ } bgVid.play().catch(() => {}); }, { once: true });
        }
        bgVid.style.display = ''; placeBgVid(st); requestAnimationFrame(() => placeBgVid(st)); setTimeout(() => placeBgVid(st), 250); setTimeout(() => placeBgVid(st), 900);          // 舞台的缩放稍后才定下来
        if (bgVid.paused) bgVid.play().catch(() => {});
    }
    function placeBgVid(st) {
        // 视频和当前页的舞台用同一套尺寸和缩放（不靠量坐标），舞台缩放变了就跟着变
        const sync = () => { const c = st.style; Object.assign(bgVid.style, { position: 'absolute', left: (c.left || '0px'), top: (c.top || '0px'), width: c.width, height: c.height, transform: c.transform, transformOrigin: c.transformOrigin || '0 0', margin: c.margin });
        };          // 视频是整幅竹林（没有窗口形状），窗口滑入淡入时底下就是竹林
        sync(); if (bgVid._mo) bgVid._mo.disconnect(); bgVid._mo = new MutationObserver(sync); bgVid._mo.observe(st, { attributes: true, attributeFilter: ['style'] });
        const app = document.getElementById('app'); if (app) app.style.background = '#eef2de';
    }    function render(opts) {
        opts = opts || {};
        const s = slides[S.i];
        if (cur && cur.destroy) cur.destroy();
        if ('speechSynthesis' in window) speechSynthesis.cancel();
        const view = $('#view'); const olds = Array.from(view.children);
        const root = h('div', { class: 'slidelayer' }); view.append(root);
        const bgFor = () => { const lay = CW.layoutOf(project, s); return s.bg || (lay && lay.bg) || null; };
        if (s.type === 'flash' || s.type === 'dialog') {
            // component slide: the slide's own background + (optional) free objects underneath
            const bgSt = CW.makeStage(project, s, { mode: 'player', resolve, noObjects: true }); bgSt.style.transform = `scale(${SC})`; bgSt.style.transformOrigin = '0 0';
            const top = freeView(s, { overlay: true });
            const comp = s.type === 'flash' ? flashView(s) : dialogView(s);
            const wrap = h('div', { class: 'compwrap' }, h('div', { class: 'slideview' }, bgSt), h('div', { class: 'compfront' }, comp.el), top.el);
            root.append(wrap); if (top.relayout) top.relayout();
            cur = Object.assign({}, comp, { destroy() { top.destroy(); }, el: wrap });
            document.body.classList.remove('freemode'); document.body.classList.add('compmode');
        } else {
            cur = freeView(s);
            root.append(cur.el); if (cur.relayout) cur.relayout();
            if (cur.hasQuiz && !STUDENT) root.append(h('button', { class: 'revbtn', onclick: e => { e.stopPropagation(); cur.quizReveal(); } }, '显示答案 ✅'));
            document.body.classList.add('freemode'); document.body.classList.remove('compmode');
            if (opts.fromEnd) cur.finish();
        }
        syncBgVideo(root); layoutFxPlay(root, s);
        document.body.classList.toggle('selfclick', STUDENT && !MIRROR && !!(s.selfClick || s.choice)); document.body.classList.toggle('hasvid', (s.objects || []).some(o => o.kind === 'video'));          // a video page: the courseware's bar steps aside, so the video's own bar can be used
        $('#crumb').innerHTML = (s.section ? `<b>${esc(s.section)}</b> · ` : '') + esc(slideLabel(s, S.i));
        $('#pos').textContent = (S.i + 1) + ' / ' + slides.length;
        $('#progress i').style.width = (S.i / Math.max(1, slides.length - 1) * 100) + '%';
        $('#prev').disabled = !PRES && S.i === 0; $('#next').disabled = !PRES && S.i === slides.length - 1;          // 老师端这里是按步走，首末页上可能还有步骤
        $$('#outline .oi').forEach(b => b.classList.toggle('cur', S.i >= +b.dataset.i && S.i <= +b.dataset.end));
        store.set('pos', S.i);
        const dir = opts.dir || 0;
        if (s.noTurn) olds.forEach(o => o.remove());          // 一组连着做的小题：直接换，不要切页效果
        else if (dir === 1 && s.morph && olds.length && root.animate && slides[opts.from]) {          // PowerPoint's Morph: what is the same on both pages stays untouched; only what changed glides / fades
            const ps = slides[opts.from], dur = Math.max(400, (s.morph.dur || 2000)), ease = 'cubic-bezier(.45,0,.25,1)';
            const dropId = (k, v) => k === 'id' ? undefined : v;
            const full = o => JSON.stringify(o, dropId), body = o => JSON.stringify(Object.assign({}, o, { x: 0, y: 0, w: 0, h: 0 }), dropId);
            const sig = o => o.kind === 'image' ? 'i|' + o.src : (o.html != null ? 't|' + String(o.html).replace(/<[^>]*>/g, '') : '');
            const used = new Set(), pairs = [], newObjs = s.objects || [], oldObjs = ps.objects || [];
            const take = (test) => newObjs.forEach(o => { if (pairs.some(q => q[1] === o)) return; const m = oldObjs.find(p => !used.has(p.id) && test(p, o)); if (m) { used.add(m.id); pairs.push([m, o]); } });
            take((p, o) => p.kind === o.kind && full(p) === full(o));                                                                                    // identical: stays
            const alike = (p, o) => Math.max(p.w, o.w) < 2.5 * Math.min(p.w, o.w) && Math.max(p.h, o.h) < 2.5 * Math.min(p.h, o.h);          // 只是重名、大小差很多的（大提示框和小词卡）不算同一个东西
            take((p, o) => p.kind === o.kind && p.name && p.name === o.name && (o.kind !== 'image' || p.src === o.src) && alike(p, o));                              // same name: moves / changes
            take((p, o) => sig(o) && sig(p) === sig(o));                                                                                              // same picture / text: moves
            const stage = root.querySelector('.stage, .o') && (root.querySelector('.o').parentNode);
            const O = { duration: dur, easing: ease }, pairedNew = new Set(pairs.map(q => q[1].id));
            const oldEl = id => olds.map(ol => ol.querySelector('.o[data-id="' + id + '"]')).find(Boolean);
            pairs.forEach(([p, o]) => {
                if (full(p) === full(o)) return;                                                                                                          // nothing changes: no animation at all
                const ne = root.querySelector('.o[data-id="' + o.id + '"]'), oe = oldEl(p.id); if (!ne || !oe) return;
                const a = oe.getBoundingClientRect(), b = ne.getBoundingClientRect();
                if (b.width && b.height && (Math.abs(a.left - b.left) > 1 || Math.abs(a.top - b.top) > 1 || Math.abs(a.width - b.width) > 1 || Math.abs(a.height - b.height) > 1)) {
                    const base = getComputedStyle(ne).transform, bt = base && base !== 'none' ? base + ' ' : '';
                    ne.style.transformOrigin = '0 0';
                    ne.animate([{ transform: 'translate(' + (a.left - b.left) + 'px,' + (a.top - b.top) + 'px) scale(' + (a.width / b.width) + ',' + (a.height / b.height) + ') ' + bt }, { transform: bt || 'none' }], Object.assign({ fill: 'backwards' }, O));
                }
                if (body(p) !== body(o)) { ne.animate([{ opacity: 0 }, { opacity: 1 }], Object.assign({ fill: 'backwards' }, O)); const c = oe.cloneNode(true); ne.parentNode.insertBefore(c, ne); c.animate([{ opacity: 1 }, { opacity: 0 }], Object.assign({ fill: 'forwards' }, O)); setTimeout(() => c.remove(), dur + 50); }   // content changed: old fades out under the new
            });
            const gone = oldObjs.some(p => !used.has(p.id)), OUT = gone ? dur * .35 : dur, IN = gone ? { delay: OUT, duration: dur * .5, easing: ease } : O;          // 有东西要走时：先消失干净，新的再出来
            newObjs.forEach(o => { if (pairedNew.has(o.id)) return; const e = root.querySelector('.o[data-id="' + o.id + '"]'); if (e) e.animate([{ opacity: 0 }, { opacity: 1 }], Object.assign({ fill: 'backwards' }, IN)); });          // new things fade in
            oldObjs.forEach(p => { if (used.has(p.id)) return; const oe = oldEl(p.id); const first = root.querySelector('.o'); if (!oe || !first) return; const c = oe.cloneNode(true); first.parentNode.insertBefore(c, first); c.animate([{ opacity: 1 }, { opacity: 0 }], Object.assign({ fill: 'forwards' }, O, { duration: OUT })); setTimeout(() => c.remove(), OUT + 50); });          // things that go away fade out
            olds.forEach(o => o.remove());
        } else if (dir && olds.length && root.animate && project.meta.fx) {          // 参考课件的切页：背景不动，只有内容框跳
            fxTurn(root, olds, s, slides[opts.from], dir);
        } else if (dir && olds.length && root.animate) {
            // soft fade + a small drift (like the reference courseware): the new page rises into place while the old one dissolves underneath
            const T = 560, ease = 'cubic-bezier(.22,.8,.26,1)';
            root.animate([{ opacity: 0, transform: 'translateY(' + (dir * 22) + 'px) scale(.992)' }, { opacity: 1, transform: 'none' }], { duration: T, easing: ease, fill: 'backwards' });
            olds.forEach(o => o.animate([{ opacity: 1, transform: 'none', offset: 0 }, { opacity: 1, transform: 'none', offset: .3 }, { opacity: 0, transform: 'translateY(' + (-dir * 12) + 'px) scale(.996)', offset: 1 }], { duration: T, easing: 'ease-out', fill: 'forwards' }));
            setTimeout(() => olds.forEach(o => o.remove()), T + 40);
        } else olds.forEach(o => o.remove());
        post();
        preload(S.i, 4);
        CWP.emit('render');
        fxRender(opts);
        keepMusic(s);
    }
    // 一组主题页共用的背景音（o.bgm + o.keep）：翻到同组的页接着放，不从头来；离开这几页就停
    let music = null;
    function keepMusic(slide) {
        if (embed || MIRROR) return;
        let b = null; CW.walkObjs(slide.objects || [], o => { if (o.kind === 'audio' && o.bgm && o.keep) b = o; });
        if (music && (!b || music.src !== b.src)) { music.a.pause(); music = null; }
        if (!b) return;
        if (!music) { const a = new Audio(resolve(b.src)); a.loop = true; a.volume = b.vol || .15; music = { src: b.src, a }; }
        const go = () => { if (music && music.a.paused) music.a.play().catch(() => { document.addEventListener('pointerdown', go, { once: true }); }); };          // the browser wants a click first
        go();
    }
    function goTo(i, fromEnd) { if (i < 0 || i >= slides.length) return; const dir = i === S.i ? 0 : (i > S.i ? 1 : -1), from = S.i; S.i = i; render({ fromEnd, dir, from }); closeOutline(); }
    function next() { if (cur && cur.next && cur.next()) { post(); CWP.emit('advance'); return; } if (S.i < slides.length - 1) goTo(S.i + 1); }
    function prev() { if (cur && cur.prev && cur.prev()) { post(); return; } if (S.i > 0) goTo(S.i - 1, true); }
    /* lesson-fx */
    let fxAc = null, fxPop = null, fxWatch = null;
    const fxNote = (f, t, dur, type, vol, to) => { const o = fxAc.createOscillator(), g = fxAc.createGain(), at = fxAc.currentTime + t; o.type = type; o.frequency.setValueAtTime(f, at); if (to) o.frequency.exponentialRampToValueAtTime(to, at + dur); g.gain.setValueAtTime(.0001, at); g.gain.exponentialRampToValueAtTime(vol, at + .012); g.gain.exponentialRampToValueAtTime(.0001, at + dur); o.connect(g).connect(fxAc.destination); o.start(at); o.stop(at + dur + .03); };
    function fxSound(name) {
        if (embed || MIRROR) return;
        try {
            fxAc = fxAc || new AudioContext(); if (fxAc.state === 'suspended') fxAc.resume();
            if (name === 'page') fxNote(300, 0, .16, 'sine', .07, 620);
            else if (name === 'win') { [523, 659, 784, 1047, 784, 1047].forEach((f, i) => fxNote(f, i * .13, .26, 'triangle', .14)); for (let i = 0; i < 220; i++) fxNote(1200 + Math.random() * 2600, .5 + Math.random() * 2.2, .03, 'square', .01); }
        } catch (e) { /* no sound */ }
    }
    function fxConfetti() {
        const cv = h('canvas', { class: 'fxconf', width: 1920, height: 1080 }), g = cv.getContext('2d');
        const col = ['#d85a4a', '#e0b12b', '#2f8f83', '#3b6fb6', '#8a5fb0', '#f08fb0'];
        const bits = Array.from({ length: 260 }, () => ({ x: Math.random() * 1920, y: -30 - Math.random() * 1000, vy: 3 + Math.random() * 4, a: Math.random() * 6, va: .05 + Math.random() * .15, s: 10 + Math.random() * 12, c: col[Math.random() * col.length | 0] }));
        $('#app').append(cv);
        const sid = slides[S.i].id;
        const tick = () => {
            if (!cv.isConnected || slides[S.i].id !== sid) { cv.remove(); return; }
            g.clearRect(0, 0, 1920, 1080); let live = 0;
            bits.forEach(b => { if (b.y > 1100) return; live++; b.y += b.vy; b.a += b.va; b.x += Math.sin(b.a) * 2; g.save(); g.translate(b.x, b.y); g.rotate(b.a); g.fillStyle = b.c; g.fillRect(-b.s / 2, -b.s / 4, b.s, b.s / 2 * Math.abs(Math.cos(b.a * 1.7)) + 1); g.restore(); });
            if (live) requestAnimationFrame(tick); else cv.remove();
        };
        tick();
    }
    // 一起听课文：播放条出现时弹出插图和下一页的问题，收起时一起消失
    function fxListen() {
        const s = slides[S.i]; let pic = null; CW.walkObjs(s.objects || [], o => { if (o.listenPop) pic = o; });
        const on = !!(pic && barEl && barEl.classList.contains('show'));
        if (!on) { if (fxPop) { fxPop.remove(); fxPop = null; } return; }
        if (fxPop && fxPop.dataset.s === s.id) return;
        if (fxPop) fxPop.remove();
        let qs = [];
        const nx = slides[S.i + 1];
        if (nx) CW.walkObjs(nx.objects || [], o => { const m = o.kind === 'html' && /window\.__MODE="quiz"[\s\S]*?window\.__X=(\{[\s\S]*?\});window\.__FRAME/.exec(o.html || ''); if (m) try { qs = JSON.parse(m[1]).qs; } catch (e) { /* ignore */ } });
        if (pic.qs) qs = pic.qs;          // 下一页不是选择题时（课文一），题目直接写在插图上
        fxPop = h('div', { class: 'fxlisten' }, h('img', { src: resolve(pic.src) }), ...qs.map((q, i) => h('div', { class: 'fxq k' + (i % 6 + 1) }, h('b', null, h('span', { class: 'fxn' }, (i + 1) + '.'), ...(q.qt ? q.qt.map(k => k.z != null ? h('ruby', null, k.z, h('rt', null, k.p || '')) : document.createTextNode(k.t)) : [q.q])))));
        fxPop.dataset.s = s.id; $('#app').append(fxPop);
    }
    function fxRender(opts) {
        if (!project.meta.fx) return;
        const st = project.meta.stations || [], box = $('#progress .fxline');
        if (box) {
            const pos = st.map(x => slides.findIndex(s => s.id === x.id));
            let k = 0; pos.forEach((p, i) => { if (p >= 0 && p <= S.i) k = i; });
            const a = pos[k], b = k + 1 < pos.length ? pos[k + 1] : slides.length - 1;
            const frac = (k + (b > a ? Math.min(1, (S.i - a) / (b - a)) : 0)) / Math.max(1, st.length - 1);
            const pct = Math.min(100, frac * 100);
            box.querySelector('.done').style.width = pct + '%'; box.querySelector('.fish').style.left = pct + '%';
            box.querySelectorAll('.stn').forEach((e, i) => { e.classList.toggle('past', i < k); e.classList.toggle('now', i === k); });
        }
        if (!fxWatch) { fxWatch = new MutationObserver(() => fxListen()); fxWatch.observe($('#app'), { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] }); }
        fxListen();
        fxWaves();
        if (opts.dir) fxSound('page');
        if (slides[S.i].celebrate && opts.dir) { fxConfetti(); fxSound('win'); }
    }
    const fxLayout = sl => (CW.layoutOf(project, sl) || {}).objects || [];
    const fxPanel = o => o.kind === 'box' && o.w > 1000 && o.w < 1279 && o.h > 500;          // 米色内容框
    const fxFrame = sl => fxLayout(sl).filter(o => !fxPanel(o)).map(o => [o.kind, o.src || '', Math.round(o.x), Math.round(o.y), Math.round(o.w), Math.round(o.h), o.fill || ''].join()).sort().join(';');
    const fxBaked = sl => (sl.objects || []).some(o => o.w >= 1200 && o.h >= 650 && (o.kind === 'image' || o.kind === 'video' || (o.kind === 'html' && /__BG="data:/.test(o.html || ''))));          // 背景画在整页图片 / 网页里
    // 版式自带的进场动画（PowerPoint 版式里的动画：荷花图飞入、圆圈放大再弹一下……），project.meta.layoutFx[版式名] = [{ id, kind:'fly'|'pop', from:'r|l|t|b', delay, dur }]
    const lfxList = sl => (project.meta.layoutFx && project.meta.layoutFx[sl.layout]) || [];
    function layoutFxPlay(root, sl) {
        const list = lfxList(sl), st = root.querySelector('.cw-stage'); if (!list.length || !st) return;
        const W = project.W || 1280, H = project.H || 720;
        list.forEach(f => {
            const e = st.querySelector('.o[data-id="' + f.id + '"]'); if (!e) return;
            const x = parseFloat(e.style.left) || 0, y = parseFloat(e.style.top) || 0, w = parseFloat(e.style.width) || 0, h = parseFloat(e.style.height) || 0, o = { duration: f.dur || 1500, delay: f.delay || 0, fill: 'backwards' };
            if (f.kind === 'fly') {
                const d = { r: [W - x, 0], l: [-(x + w), 0], t: [0, -(y + h)], b: [0, H - y] }[f.from || 'b'];
                e.animate([{ translate: d[0] + 'px ' + d[1] + 'px' }, { translate: '0 0' }], Object.assign(o, { easing: 'cubic-bezier(.25,.1,.25,1)' }));
            } else if (f.kind === 'pop') {          // 出现并从无到有放大，再轻轻弹一下
                e.animate([{ scale: 0, opacity: 0 }, { scale: 1, opacity: 1 }], { duration: f.dur || 500, delay: f.delay || 0, fill: 'backwards', easing: 'ease-out' });
                e.animate([{ scale: 1 }, { scale: 1.1, offset: .5 }, { scale: 1 }], { duration: 500, delay: (f.delay || 0) + (f.dur || 500) + 100, easing: 'ease-in-out' });
            }
        });
    }
    function fxTurn(root, olds, sl, from, dir) {
        const lay = fxLayout(sl), stage = root.querySelector('.cw-stage');
        const box = stage && from && lay.some(fxPanel) && !fxBaked(sl) && !fxBaked(from) && fxFrame(sl) === fxFrame(from);
        if (!box) {          // 背景不同或烤在图里：原地淡入，不移动
            root.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 350, easing: 'ease', fill: 'backwards' });
            setTimeout(() => olds.forEach(o => o.remove()), 390);
            return;
        }
        olds.forEach(o => o.remove());
        const vid = !!(project.meta.bgVideo && project.meta.bgVideo.src);          // 有动态背景：整个窗口（外框、页眉、图标、内容框）一起动，只有背景留在原地
        const own = new Set(lfxList(sl).map(f => f.id));          // 版式里带自己进场动画的图（荷花等）不跟着窗口滑
        const still = new Set(vid ? lay.filter(o => own.has(o.id)).map(o => o.id) : lay.filter(o => !fxPanel(o)).map(o => o.id)), panel = new Set((vid ? lay : lay.filter(fxPanel)).map(o => o.id));
        const ent = new Set((sl.anim || []).filter(x => x.cls === 'in').map(x => x.obj));
        if (vid) {          // 和参考课件一样：新页整体从旁边滑进来并淡入（.5s ease），背景不动
            Array.from(stage.children).filter(e => !e.classList.contains('cw-bg') && !still.has(e.dataset.id)).forEach(e => { e.animate(ent.has(e.dataset.id) ? [{ translate: '120px 0' }, { translate: '0 0' }] : [{ translate: '120px 0', opacity: 0 }, { translate: '0 0', opacity: 1 }], { duration: 500, easing: 'ease', fill: 'backwards' }); });          // 有“进入”动画的对象本来是藏着的，只跟着滑，不淡入，否则会先闪出全部内容
            return;
        }
        Array.from(stage.children).filter(e => !e.classList.contains('cw-bg') && !still.has(e.dataset.id)).forEach(e => e.animate([Object.assign({ translate: (dir * 110) + 'px 0', offset: 0 }, panel.has(e.dataset.id) ? {} : { opacity: 0 }), { translate: '0 0', offset: 1 }], { duration: 500, easing: 'ease', fill: 'backwards' }));          // 内容框不变透明，下面的浪花不会透上来
    }
    // 浪花：轻轻起伏，同时一直向左漂。左右两张是互为镜像的一对，向右再接一对，走完一对的宽度正好接回原样；换页时接着原来的节奏
    function fxWaves() {
        const list = $$('#view .cw-stage > .o.decor.o-image').filter(e => parseFloat(e.style.top) > 400 && parseFloat(e.style.width) > 500 && !e.classList.contains('fxwave'));
        if (!list.length) return;
        const lefts = list.map(e => parseFloat(e.style.left) || 0), pair = list.length === 2 && Math.abs(lefts[1] - lefts[0]) > 300;
        const period = pair ? Math.round(Math.abs(lefts[1] - lefts[0]) * 2) : 0, now = performance.now();
        const run = (e, drift) => { e.classList.add('fxwave'); if (drift) { e.classList.add('fxdrift'); e.style.setProperty('--fxp', -period + 'px'); } e.style.animationDelay = -(now % 6400) + 'ms' + (drift ? ', ' + -(now % 36000) + 'ms' : ''); };
        list.forEach((e, k) => {
            if (pair) { const c = e.cloneNode(true); c.removeAttribute('data-id'); c.classList.add('fxclone'); c.style.left = (lefts[k] + period) + 'px'; e.after(c); run(c, true); }
            run(e, pair);
        });
    }
    function fxBoot() {
        if (project.meta.skin) document.body.classList.add('skin-' + project.meta.skin);          // 只给某一套模版用的配色
        if (!project.meta.fx) return;
        document.body.classList.add('lessonfx');          // 页眉只对学生和讲者视图隐藏（见下面 STUDENT / PRES），老师浏览页照常显示
        if (project.meta.bar && project.meta.bar.ink) document.body.classList.add('inkbar');          // 水墨模版：听课文弹窗也换色（老师端同样）
        if (PRES) return;          // 老师端保留原来的进度条（没有节点）
        document.body.classList.add('fxst');
        const st = project.meta.stations || [], p = $('#progress');
        p.innerHTML = '<div class="fxline"><div class="rail"><div class="done"></div></div><span class="fish"></span></div>';
        p.onclick = null;
        const line = p.firstChild;
        const bar = project.meta.bar;          // theme:'leaf' = 叶子 + 深绿渐变； 本课件自选的进度条：{ icon: 图片, ink: 水墨色 }；不写就是锦鲤
        if (bar) {
            if (bar.theme === 'leaf') document.body.classList.add('leafbar'); if (bar.theme === 'pixel') document.body.classList.add('pixbar');
            if (bar.icon) { const f = line.querySelector('.fish'); f.classList.add('pic'); f.style.backgroundImage = 'url("' + (window.CW_RESOLVE ? window.CW_RESOLVE(bar.icon) : bar.icon) + '")'; }
        }
        st.forEach((x, i) => line.append(h('button', { class: 'stn', style: 'left:' + (i / Math.max(1, st.length - 1) * 100) + '%', onclick: () => { const k = slides.findIndex(s => s.id === x.id); if (k >= 0) goTo(k); } }, h('i', null, x.name))));
    }
    function toggleOutline() { $('#outline').classList.toggle('on'); }
    function closeOutline() { $('#outline').classList.remove('on'); }
    function setTopHidden(on) { document.body.classList.toggle('notop', !!on || embed); if (!embed) store.set('hideTop', !!on); }

    // ------------------------------------------------------------ full screen / fixed size
    function isFullScreen() { return FIT || !!document.fullscreenElement || (Math.abs(innerWidth - screen.width) < 3 && Math.abs(innerHeight - screen.height) < 3); }
    function applyScale() {
        const app = $('#app'), box = $('#appbox'); if (!app) return;
        if (PRES) { const ps = $('#pstage'); if (ps) { const w = ps.clientWidth, hh = ps.clientHeight, s = Math.min(w / APP_W, hh / APP_H); box.style.width = w + 'px'; box.style.height = hh + 'px'; app.style.transform = 'translate(' + (w - APP_W * s) / 2 + 'px,' + (hh - APP_H * s) / 2 + 'px) scale(' + s + ')'; app.dataset.scale = s; return; } }
        const AH = STUDENT && !embed ? APP_H + 70 : APP_H;          // students: the bar is its own 70px strip under the 1920x1080 picture
        const fs = isFullScreen();
        document.body.classList.toggle('fs', fs);
        if (fs) { const s = Math.min(innerWidth / APP_W, innerHeight / AH); box.style.width = innerWidth + 'px'; box.style.height = innerHeight + 'px'; app.style.transform = 'translate(' + (innerWidth - APP_W * s) / 2 + 'px,' + (innerHeight - AH * s) / 2 + 'px) scale(' + s + ')'; }
        else { const s = document.documentElement.clientWidth / APP_W; box.style.width = APP_W * s + 'px'; box.style.height = AH * s + 'px'; app.style.transform = 'scale(' + s + ')'; }
    }

    // ------------------------------------------------------------ teacher view
    let bc = null, popup = null;
    try { bc = new BroadcastChannel('cwp-' + (project.meta.title || 'x')); } catch (e) { bc = null; }
    function meta() { return { t: 'meta', title: project.meta.title, slides: slides.map((s, i) => ({ name: slideLabel(s, i), section: s.section || '', notes: s.notes || '', type: s.type, words: s.type === 'flash' ? ((s.flash && s.flash.words) || []).length : 0 })) }; }
    function post() {
        liveSend();
        if (PRES && lc) { try { lc.postMessage({ t: 'state', state: { i: S.i, st: fullState(), ts: Date.now() } }); } catch (e) { /* ignore */ } }
        CWP.emit('state');
        const m = { t: 'state', i: S.i, state: fullState() };
        try { bc && bc.postMessage(m); } catch (e) { /* ignore */ }
        if (popup && !popup.closed) { try { popup.postMessage(m, '*'); } catch (e) { /* ignore */ } }
    }
    function onMsg(m) {
        if (!m || !m.t) return;
        if (m.t === 'cmd') {
            if (m.c === 'next') next(); else if (m.c === 'prev') prev(); else if (m.c === 'goto') goTo(m.i);
            else if (m.c === 'hello') { const mm = meta(); try { bc && bc.postMessage(mm); } catch (e) { /* ignore */ } if (popup && !popup.closed) popup.postMessage(mm, '*'); post(); }
        }
    }
    addEventListener('message', e => onMsg(e.data));
    if (bc) bc.onmessage = e => onMsg(e.data);
    function openTeacher() { popup = window.open('teacher.html?k=' + encodeURIComponent(project.meta.title || 'x'), 'cw_teacher'); setTimeout(() => { onMsg({ t: 'cmd', c: 'hello' }); }, 900); }

    function openHelp() {
        const rows = [['→ / 空格 / 点页面', '下一步（有动画先播动画，再翻页）'], ['←', '上一步'], ['点汉字方块', '弹出笔顺窗口'], ['闪卡：点卡片 / 空格', '翻面'], ['闪卡：← →', '上 / 下一张'], ['闪卡：S', '顺序 ⇄ 随机'], ['O', '目录'], ['H', '隐藏 / 显示页眉'], ['P', '讲者视图（备注）'], ['F', '全屏'], ['Esc', '关闭弹窗']];
        openModal(h('div', { class: 'helpbox' }, h('h3', null, '操作说明'), h('table', null, rows.map(r => h('tr', null, h('td', null, r[0]), h('td', null, r[1]))))));
    }

    // ---- the assistant's html pages (flash / dialogue / quiz) inside the slide: teacher's clicks, changes and pen strokes are replayed on the other screens
    const HV = { id: '', ev: [] }, HQ = { id: '', data: null };
    // fill-in-the-blank pages: the teacher's choices are the right answers (kept per lesson); students are judged against them when the answers are published
    const CZ = { ans: {}, rv: null };
    const CZKEY = 'cwcz:' + (project.meta && (project.meta.source || project.meta.title) || 'x');
    try { CZ.ans = JSON.parse(localStorage.getItem(CZKEY) || '{}') || {}; } catch (e) { CZ.ans = {}; }
    function saveCz() { try { localStorage.setItem(CZKEY, JSON.stringify(CZ.ans)); } catch (e) { /* ignore */ } }
    function czAnswers(sl) {
        const out = Object.assign({}, CZ.ans[sl.id] || {});
        CW.walkObjs(sl.objects || [], o => { if (!o.cloze) return; const bank = o.cloze.bank || []; (o.cloze.ans || []).forEach((a, i) => { const kid = 'c:' + o.id + ':' + i; if (a && !out[kid]) { const b = bank.find(x => String(x.k).toLowerCase() === String(a).toLowerCase() || x.t === a); out[kid] = b ? { k: b.k, t: b.t } : { t: String(a) }; } }); });
        return out;
    }
    function applyCz(rv) {
        if (!rv || !slides[S.i] || rv.slide !== slides[S.i].id) return;
        $$('.cz').forEach(sp => {
            const host = sp.closest('.o'), a = rv.ans['c:' + host.dataset.id + ':' + sp.dataset.i]; if (!a || !a.t) return;
            if (!sp._raw) sp._raw = sp.textContent;
            const mine = sp.dataset.v, plain = STUDENT && !MIRROR;
            if (plain && mine && mine !== a.t) { sp.textContent = ''; sp.append(h('s', null, mine), h('b', null, a.t)); sp.classList.remove('sel', 'ok'); sp.classList.add('bad'); sp.title = '正确答案：' + a.t; }          // wrong: the student's pick is struck through, the right answer stands next to it
            else { sp.textContent = a.t; sp.classList.remove('sel', 'bad'); sp.classList.add('ok'); sp.classList.toggle('miss', plain && !mine); }          // not answered: the answer with a dashed frame
            sp.dataset.locked = '1';
        });
    }
    // a blank with cloze.cover = the answer box the teacher brings in by clicking (PowerPoint's animation): the student's own pick is judged inside that box, as it hides the blank
    function markCovers() {
        const sl = slides[S.i]; if (!sl || !STUDENT || MIRROR) return;
        const ans = czAnswers(sl);
        $$('.cz').forEach(sp => {
            const host = sp.closest('.o'), o = (CW.findObj(sl.objects, host.dataset.id) || {}).obj; if (!o || !o.cloze || !o.cloze.cover) return;
            const p = $('.o[data-id="' + o.cloze.cover + '"] .tx p'); if (!p) return;
            $$('.czmine', p).forEach(x => x.remove());
            const a = ans['c:' + o.id + ':' + sp.dataset.i], mine = sp.dataset.v; if (!a || !a.t || !mine) return;
            if (mine === a.t) p.append(h('span', { class: 'czmine good' }, ' ✔')); else p.prepend(h('s', { class: 'czmine' }, mine));
        });
    }
    CWP.applyCz = applyCz; CWP.czAnswersOf = czAnswers; CWP.markCovers = markCovers;
    CWP.czPublish = () => { const sl = slides[S.i]; if (!sl || ROLE !== 'teacher') return; CZ.rv = { slide: sl.id, ans: czAnswers(sl) }; applyCz(CZ.rv); post(); };
    CWP.czPublished = () => !!(CZ.rv && slides[S.i] && CZ.rv.slide === slides[S.i].id);
    let pendingHv = null, pendingHq = null;
    function htmlFrame() { return $('.o-html iframe', document); }
    function applyHtml(hv, hq) {
        if (hq !== undefined) pendingHq = hq;
        if (ROLE !== 'teacher' && pendingHq && slides[S.i] && pendingHq.id === slides[S.i].id) { const f2 = htmlFrame(); if (f2 && f2._ready && !f2._revealed) { f2._revealed = true; f2.contentWindow.postMessage({ cwb: 1, k: 'reveal', data: pendingHq.data }, '*'); } }
        pendingHv = hv || pendingHv; hv = pendingHv; if (ROLE === 'teacher' || !hv || !slides[S.i] || hv.id !== slides[S.i].id) return;
        const fr = htmlFrame(); if (!fr || !fr._ready) return;
        const from = fr._applied || 0;
        if (hv.ev.length < from) { fr._applied = 0; fr._ready = false; fr.srcdoc = fr.srcdoc; return; }          // the teacher restarted the page
        const fresh = hv.ev.slice(from); if (fresh.length) fr.contentWindow.postMessage({ cwb: 1, k: 'apply', ev: fresh }, '*');
        fr._applied = hv.ev.length;
    }
    // 三级课文页：在 拼 / 生词 / A− / A+ 后面加“白板”。学生端按钮存在但隐藏（老师点了按钮，同步过去的点击不会找错元素）；白板由老师打开后同步给学生
    function addBoardButton(fr) {
        if (!/^III-/.test((project.meta && project.meta.source) || '') || !fr.closest('.o-html[data-hmode="dialog"]')) return;
        const d = fr.contentDocument, tb = d && d.querySelector('.dh .tb'); if (!tb) return;
        d.querySelectorAll('.cwboard,#cwbd').forEach(x => x.remove());          // PPT 页面自带的白板（助手/board-inject.js）换成能同步给学生的这个
        const b = d.createElement('button'); b.className = 'cwboard'; b.textContent = '白板';
        if (STUDENT || MIRROR) b.style.display = 'none';
        b.onclick = ev => { if (ev.isTrusted) openStroke({ han: BOARD }); };
        tb.append(b);
    }
    window.addEventListener('message', e => {
        const m = e.data; if (!m || !m.cwb) return;
        const fr = $$('.o-html iframe', document).find(f => f.contentWindow === e.source); if (!fr) return;
        if (m.k === 'ready') {
            fr._ready = true; fr._applied = 0;
            addBoardButton(fr);
            e.source.postMessage({ cwb: 1, k: 'role', role: MIRROR ? 'mirror' : STUDENT ? 'student' : ROLE === 'teacher' ? 'teacher' : 'view' }, '*');
            if (ROLE === 'teacher') { HV.id = slides[S.i].id; HV.ev = []; HQ.id = ''; HQ.data = null; post(); } else applyHtml();
            CWP.emit('htmlready');
            return;
        }
        if (m.k === 'quiz') {
            fr._quiz = m.qs;
            const d = ROLE === 'teacher' && fr.contentDocument;          // 老师在自己屏幕上点了哪个选项
            if (d && !d.__pick) { d.__pick = 1; d.addEventListener('click', ev => { const op = ev.target.closest && ev.target.closest('.op'), card = op && op.closest('.qc'); if (card) CWP.emit('quizpick', { q: +card.dataset.q, o: +op.dataset.o }); }, true); }
            return;
        }
        if (m.k === 'ans' && STUDENT && !MIRROR) {
            const key = String(m.q + 1);
            if (CWP.canAnswer && !CWP.canAnswer('q', key)) { e.source.postMessage({ cwb: 1, k: 'deny', q: m.q }, '*'); return; }
            if (live.sendResp) live.sendResp(slides[S.i].id, 'q:' + key, String.fromCharCode(65 + m.o), 'quiz');
            return;
        }
        if (m.k === 'rep') { if (STUDENT && !MIRROR && live.sendResp) live.sendResp(slides[S.i].id, 'l:' + m.key, m.val, 'lesson'); if (ROLE === 'teacher') CWP.emit('lessonpick', { key: m.key, val: m.val }); return; }          // 课堂小练习：学生做的答案交给老师端
        if (m.k === 'items') { fr._items = m.list; return; }
        if (m.k === 'game') { fr._game = m.on ? { on: true, t0: Date.now() } : Object.assign({ t0: 0 }, fr._game, { on: false }); CWP.emit('game'); return; }          // 练习游戏开局 / 结束
        if (ROLE !== 'teacher') return;
        if (m.k === 'rev') { CWP.htmlQuizReveal(); return; }
        if (m.k === 'ev' && HV.ev.length < 2500) { HV.ev.push(m.e); post(); }
        else if (m.k === 'nav' && m.a === 'next') CWP.emit('advance');
        else if (m.k === 'nav' && m.a === 'ok') { CWP.emit('judge', { ok: 1 }); CWP.emit('advance'); }
    });
    // teacher: show the quiz answers on every screen, with each student's avatar under the option they chose and the share of right answers
    CWP.htmlQuizReveal = () => {
        const fr = htmlFrame(); if (!fr || !fr._quiz || HQ.data) return;
        const sl = slides[S.i]; HQ.id = sl.id;
        HQ.data = CWP.htmlQuizData ? CWP.htmlQuizData(sl, fr._quiz) : {};
        fr.contentWindow.postMessage({ cwb: 1, k: 'reveal', data: HQ.data }, '*'); post(); CWP.emit('quizreveal');
    };
    CWP.htmlQuizInfo = () => { const fr = htmlFrame(); return fr && fr._quiz ? fr._quiz : null; };
    CWP.htmlQuizDone = () => !!HQ.data;
    CWP.htmlItems = () => { const fr = htmlFrame(); return (fr && fr._items) || null; };
    CWP.htmlGame = () => { const fr = htmlFrame(); return (fr && fr._game) || null; };
    CWP.htmlSend = msg => { const fr = htmlFrame(); if (fr && fr._ready) fr.contentWindow.postMessage(Object.assign({ cwb: 1 }, msg), '*'); };
    const fullState = () => Object.assign({}, (cur && cur.state && cur.state()) || {}, { cz: CZ.rv, hq: HQ.data ? { id: HQ.id, data: HQ.data } : null, hv: HV.id ? { id: HV.id, ev: HV.ev } : null, m: modalSync, au: audioSync, vd: videoSync, tp: tapSync, mm: mediaSync, rvd: CWP.rvd, tn: CWP.turn || null, fl: CWP.fills || null, cl: CWP.cls || null });

    // ------------------------------------------------------------ live class (课堂): teacher writes the state, students follow
    const live = { ref: null, timer: null, db: null, user: null, session: null, members: {}, resp: {}, sendResp: null };
    CWP.live = live;
    function liveSend() {
        if (!live.ref || ROLE !== 'teacher') return;
        clearTimeout(live.timer);
        live.timer = setTimeout(() => { live.ref.update({ state: { i: S.i, st: fullState(), ts: Date.now() } }).catch(() => { }); }, 60);
    }
    function liveApply(state) {
        if (!state || !STUDENT) return;
        if (state.i !== S.i) goTo(state.i);
        setTimeout(() => { const st = state.st || {}; if (cur && cur.sync) cur.sync(st); applyModal(st.m); applyAudio(st.au); applyVideo(st.vd); applyTap(st.tp); applyHtml(st.hv, st.hq || null); applyCz(st.cz); CWP.emit('applied', st); }, 80);
    }
    async function liveInit() {
        if (MIRROR && lc) { lc.onmessage = e => { const m = e.data || {}; if (m.t === 'state') liveApply(m.state); else CWP.emit('msg', m); }; try { lc.postMessage({ t: 'hello' }); } catch (e) { /* ignore */ } return; }
        if (!LIVE) return;
        const load = src => new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error('load ' + src)); document.head.append(s); });
        try {
            if (!window.HSK_CONFIG) await load('../../js/config.js');
            const C = window.HSK_CONFIG; if (!C || !C.firebase) return;
            const base = 'https://www.gstatic.com/firebasejs/10.12.2/';
            if (!window.firebase) { await load(base + 'firebase-app-compat.js'); await Promise.all([load(base + 'firebase-auth-compat.js'), load(base + 'firebase-firestore-compat.js')]); }
            if (!firebase.apps.length) firebase.initializeApp(C.firebase);
            await new Promise(r => { const u = firebase.auth().onAuthStateChanged(() => { u(); r(); }); });
            live.db = firebase.firestore(); live.user = firebase.auth().currentUser;
            live.ref = live.db.collection('live').doc(LIVE);
            live.ref.onSnapshot(d => { const x = d.data(); if (!x) return; live.session = x; CWP.emit('live'); if (x.open === false && !PRES) { document.body.innerHTML = '<p style="padding:3rem;font:700 28px sans-serif;color:#432B20">课堂已结束 · Lớp học đã kết thúc</p>'; return; } if (!PRES && x.state) liveApply(x.state); });
            if (PRES) {
                live.ref.collection('members').onSnapshot(s => { live.members = {}; s.docs.forEach(d => { live.members[d.id] = d.data(); }); CWP.emit('live'); });
                live.ref.collection('resp').onSnapshot(s => { live.resp = {}; s.docs.forEach(d => { live.resp[d.id] = d.data(); }); CWP.emit('resp'); });
                liveSend();
            } else {
                const email = (live.user && live.user.email || '').toLowerCase();
                live.sendResp = (slideId, key, val, type) => {
                    const id = slideId + '__' + key + '__' + email;
                    const who = ((live.session && live.session.roster) || []).find(r => r.email === email);
                    return live.ref.collection('resp').doc(id).set({ slide: slideId, key, val: String(val), type: type || '', email, name: who ? who.name : email, ts: Date.now() }).catch(e => console.warn('resp', e));
                };
                live.ref.collection('ui').doc('cur').onSnapshot(d => CWP.emit('ui', d.data() || {}));
                CWP.emit('student-ready');
            }
        } catch (e) { console.warn('live', e); }
    }

    // ------------------------------------------------------------ boot
    // media is fetched ahead of time (this slide + the next few) and a failed picture is retried
    const preloaded = new Set();
    function preload(i0, n) {
        for (let i = i0; i < Math.min(slides.length, i0 + n); i++) {
            const s = slides[i]; const urls = [];
            if (s.bg && s.bg.img) urls.push(s.bg.img);
            const lay = CW.layoutOf(project, s); if (lay) { if (lay.bg && lay.bg.img) urls.push(lay.bg.img); CW.walkObjs(lay.objects || [], o => { if (o.kind === 'image') urls.push(o.src); }); }
            CW.walkObjs(s.objects || [], o => { if (o.kind === 'image' && o.src) urls.push(o.src); if (o.fillImg && o.fillImg.src) urls.push(o.fillImg.src); });
            if (s.dialog) { (s.dialog.lines || []).forEach(l => urls.push(l.avatar)); Object.values(project.speakers || {}).forEach(a => urls.push(a)); }
            urls.filter(Boolean).forEach(u => { if (preloaded.has(u)) return; preloaded.add(u); const im = new Image(); im.src = resolve(u); });
        }
    }
    document.addEventListener('error', e => {
        const t = e.target; if (!t || t.tagName !== 'IMG') return;
        const n = +t.dataset.retry || 0; if (n >= 3) return; t.dataset.retry = n + 1;
        setTimeout(() => { const s = t.src.split('#')[0]; t.src = s + (s.indexOf('?') >= 0 ? '&' : '?') + 'r=' + Date.now(); }, 1200 * (n + 1));
    }, true);
    function boot() {
        document.title = project.meta.title || '课件';
        document.body.innerHTML = `<div id="appbox"><div id="app">
          <header id="topbar">
            <span class="seal">${esc(project.meta.no || '·')}</span>
            <span class="ttl">${esc(project.meta.title || '')}<small>${esc(project.meta.vi || '')}</small></span>
            <span class="crumb" id="crumb"></span>
            <button class="tbtn" id="bOutline" title="目录 (O)">☰ 目录</button>
            <button class="tbtn" id="bTeacher" title="讲者视图 (P)">🗒 讲者视图</button>
            <button class="tbtn" id="bFull" title="全屏 (F)">⛶</button>
            <button class="tbtn" id="bHelp" title="操作说明">?</button>
            <button class="tbtn" id="bTop" title="隐藏页眉 (H)">⌃</button>
          </header>
          <button id="topShow" title="显示页眉 (H)">⌄</button>
          <aside id="outline"></aside>
          <main id="view"></main>
          <nav id="dock"><button class="nav" id="prev" title="上一步 ←">◀</button><div id="progress"><i></i></div><div id="pos"></div><button class="nav" id="next" title="下一步 →">▶</button></nav>
          <div id="modal-root"></div></div></div>`;
        if (embed) document.body.classList.add('embed');
        applyScale(); addEventListener('resize', applyScale); document.addEventListener('fullscreenchange', applyScale);
        buildOutline();
        $('#prev').onclick = () => (cur && cur.sectionNav ? goTo(S.i - 1) : prev());
        $('#next').onclick = () => (cur && cur.sectionNav ? goTo(S.i + 1) : next());
        CW.spkWatch(document.body);
        fxBoot();
        // 课件里这条是“上一步 / 下一步”；老师端最下面那条才是换页
        $('#bTop').onclick = () => setTopHidden(true); $('#topShow').onclick = () => setTopHidden(false); setTopHidden(store.get('hideTop', false));
        $('#bOutline').onclick = toggleOutline; $('#bTeacher').onclick = () => { const u = new URL(location.href); u.searchParams.set('presenter', '1'); window.open(u.href, 'cw_presenter'); }; $('#bHelp').onclick = openHelp;
        $('#bFull').onclick = () => { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen(); };
        $('#progress').onclick = e => { const r = e.currentTarget.getBoundingClientRect(); goTo(Math.round((e.clientX - r.left) / r.width * (slides.length - 1))); };
        // clicking an empty part of a free slide = next step
        $('#view').addEventListener('click', e => { if (STUDENT) return; const t = e.target; if (!t.isConnected) return; if (t.closest('.compfront') || e.defaultPrevented || t.closest('.czpop')) return; if (t.classList && t.classList.contains('cw-scwin') && e.offsetX > t.clientWidth) return; next(); });
        document.addEventListener('click', e => { if (!(e.target.closest && e.target.closest('#outline,#bOutline'))) closeOutline(); });
        document.addEventListener('keydown', e => {
            if (STUDENT) return;
            if (e.target && e.target.closest && e.target.closest('input,textarea,select')) { if (e.key === 'Escape') e.target.blur(); return; }
            if ($('#modal-root').firstElementChild) { if (e.key === 'Escape') { closeModal(); return; } if (modalKeys && modalKeys(e)) e.preventDefault(); return; }
            if (cur && cur.key && cur.key(e)) { e.preventDefault(); return; }
            if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && cur && cur.scrollBy && cur.scrollBy(e.key === 'ArrowDown' ? 1 : -1)) { e.preventDefault(); return; }
            if ((e.key === 'v' || e.key === 'V') && cur && cur.quizReveal) { cur.quizReveal(); return; }
            if ((e.key === 'r' || e.key === 'R') && cur && cur.reset) { cur.reset(); return; }
            switch (e.key) {
                case 'ArrowRight': case 'PageDown': case ' ': case 'Enter': case 'ArrowDown': e.preventDefault(); next(); break;
                case 'ArrowLeft': case 'PageUp': case 'Backspace': case 'ArrowUp': e.preventDefault(); prev(); break;
                case 'Home': goTo(0); break;
                case 'End': goTo(slides.length - 1); break;
                case 'o': case 'O': toggleOutline(); break;
                case 'p': case 'P': if (!PRES) $('#bTeacher').click(); break;
                case 'h': case 'H': setTopHidden(!document.body.classList.contains('notop')); break;
                case 'f': case 'F': $('#bFull').click(); break;
                case 'Escape': closeOutline(); break;
            }
        });
        if (STUDENT) document.body.classList.add('student', 'notop');
        if (MIRROR) document.body.classList.add('mirror');
        if (PRES) { document.body.classList.add('presenter', 'notop'); }
        render();
        liveInit();
        preload(0, 4);
    }
    boot();
    Object.assign(CWP, { videoReset() { videoSync = null; }, project, slides, h, $, $$, esc, STUDENT, MIRROR, PRES, ROLE, LIVE, CODE, lc, avatarUrl, resolve, params, goTo, next, prev, post, fullState, slideLabel, applyScale, liveSend, store });
    // live getters (Object.assign would copy their current value only)
    Object.defineProperty(CWP, 'S', { get() { return S.i; }, configurable: true });
    Object.defineProperty(CWP, 'cur', { get() { return cur; }, configurable: true });
    CWP.emit('boot');
    window.__cwp = { liveApply, live, goTo, next, prev, slides, get cur() { return cur; }, applyScale };
})();
