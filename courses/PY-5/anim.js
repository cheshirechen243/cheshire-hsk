/* 课件工坊 · 动画：效果列表、时间线、播放 */
(function () {
    'use strict';
    const CW = (window.CW = window.CW || {});

    // effect catalogue (used by the editor panel and the runner)
    CW.FX = {
        appear: { label: '出现', dirs: false },
        fade: { label: '淡入淡出', dirs: false },
        fly: { label: '飞入飞出', dirs: true },
        wipe: { label: '擦除', dirs: true },
        zoom: { label: '缩放', dirs: false },
        grow: { label: '放大淡入', dirs: false },
        float: { label: '浮入', dirs: false },
        compress: { label: '压缩', dirs: false },
        randombar: { label: '随机线条', dirs: false },
        play: { label: '播放媒体', dirs: false, mediaOnly: true },
    };
    CW.DIRS = { l: '自左侧', r: '自右侧', t: '自顶部', b: '自底部' };
    CW.TRIGGERS = { click: '单击时', with: '与上一项同时', after: '上一项之后' };

    // Slide animation list -> click steps with absolute start times
    CW.animPlan = function (slide) {
        const steps = [];
        let cur = null, prevStart = 0, prevEnd = 0;
        (slide.anim || []).forEach((e, i) => {
            const dur = Math.max(0, e.dur == null ? .5 : e.dur) * 1000;
            const delay = Math.max(0, e.delay || 0) * 1000;
            if (!cur || e.trigger === 'click') {
                cur = { auto: i === 0 && e.trigger !== 'click', effects: [] };
                steps.push(cur);
                prevStart = 0; prevEnd = 0;
                const start = delay;
                cur.effects.push({ e, start, dur });
                prevStart = start; prevEnd = start + dur;
                return;
            }
            const start = e.trigger === 'with' ? prevStart + delay : prevEnd + delay;
            cur.effects.push({ e, start, dur });
            prevStart = start; prevEnd = start + dur;
        });
        return steps;
    };

    // “出现 / 消失”是一下子的事：用 step-start，开始就是结果。用 1 毫秒渐变的话，浏览器收尾时进度常差一丝到不了 100%，
    // “消失”就永远停在看得见上（两个小女孩同时出现就是这样来的）
    const easeOf = e => e.cls !== 'emph' && (e.fx === 'appear' || !CW.FX[e.fx]) ? 'step-start' : e.fx === 'randombar' ? 'linear' : 'ease-out';

    function seeded(seed) { let h = 2166136261 >>> 0; for (const c of String(seed)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619) >>> 0; } return () => { h ^= h << 13; h >>>= 0; h ^= h >>> 17; h ^= h << 5; h >>>= 0; return h / 4294967296; }; }
    function barFrames(e, el) {
        const W = Math.max(1, el.offsetWidth || parseFloat(el.style.width) || (el.parentElement && el.parentElement.offsetWidth) || 600), H = Math.max(1, el.offsetHeight || parseFloat(el.style.height) || 60);
        const N = Math.max(12, Math.min(180, Math.round(H / 5))), sh = H / N, rnd = seeded(e.id || e.obj || 'x');
        const order = Array.from({ length: N }, (_, i) => i).sort(() => rnd() - .5);
        const start = i => order[i] / N * 0.7, K = 40, out = [];
        for (let k = 0; k <= K; k++) {
            const off = k / K; let d = '';
            for (let i = 0; i < N; i++) { const p = Math.max(0, Math.min(1, (off - start(i)) / 0.4)); d += 'M0 ' + (i * sh).toFixed(1) + 'h' + W + 'v' + (p * sh + (p >= 1 ? .6 : 0)).toFixed(1) + 'h-' + W + 'Z'; }
            out.push({ offset: off, clipPath: k === K ? 'none' : "path('" + d + "')", visibility: 'visible' });          // 放完后去掉裁剪：缩放时各条之间的缝会显成白线
        }
        return out;
    }
    // 舌位动图：雪碧图 8 列 4 行，12.5 帧/秒；放在被点卡片的另一侧，点一下动图关掉
    const SPK = 'data:image/png;base64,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';          // 老师给的立体喇叭
    // 舌位动图弹窗：居中，右上角 × 关掉，右下角喇叭再听一遍
    CW.mouthPop = function (stage, url, n, onId, replay, closed) {
        const old = stage.querySelector('.cwmouth'); if (old) old.remove();
        const d = document.createElement('div'); d.className = 'cwmouth';
        const W = (stage.dims && stage.dims.W) || parseFloat(stage.style.width) || 1280, H = (stage.dims && stage.dims.H) || parseFloat(stage.style.height) || 720;
        d.style.cssText = 'position:absolute;z-index:50;width:520px;height:390px;box-sizing:content-box;border-radius:30px;border:8px solid #fff;box-shadow:0 18px 50px rgba(40,50,30,.35);background:#BFDDE3 url("' + url + '") 0 0/800% 400% no-repeat;left:' + (W - 536) / 2 + 'px;top:' + (H - 406) / 2 + 'px';
        const t0 = performance.now();
        const step = now => { if (!d.isConnected) return; const f = Math.floor((now - t0) / 80) % (n || 32); d.style.backgroundPosition = ((f % 8) * 100 / 7) + '% ' + (Math.floor(f / 8) * 100 / 3) + '%'; requestAnimationFrame(step); };
        const btn = (cls, title, css, html, act) => { const b = document.createElement('button'); b.type = 'button'; b.className = cls; b.title = title; b.innerHTML = html; b.style.cssText = 'position:absolute;border:0;padding:0;cursor:pointer;display:flex;align-items:center;justify-content:center;' + css; b.addEventListener('click', ev => { ev.stopPropagation(); ev.preventDefault(); act(); }); d.appendChild(b); };
        btn('cwmouth-x', '关闭 Đóng', 'right:12px;top:12px;width:48px;height:48px;border-radius:50%;background:#43291f;color:#fff;font:400 34px/1 sans-serif', '&#215;', () => { d.remove(); if (closed) closed(); });
        btn('cwmouth-spk', '再听一遍 Nghe lại', 'right:4px;bottom:2px;width:52px;height:52px;background:transparent', '<img alt="" src="' + SPK + '" style="width:52px;height:52px;object-fit:contain;filter:drop-shadow(0 0 3px #fff) drop-shadow(0 1px 3px rgba(0,0,0,.35))">', () => { if (replay) replay(); });
        ['click', 'pointerdown', 'pointerup', 'mousedown', 'mouseup'].forEach(t => d.addEventListener(t, ev => ev.stopPropagation()));          // 点在弹窗上不翻页
        stage.appendChild(d); requestAnimationFrame(step);
    };
    // "M x y C ... L ..."（页面宽高的比例）→ 按路程均匀取点的关键帧
    function pathFrames(d, W, H) {
        const t = d.trim().split(/[\s,]+/), pts = []; let i = 0, cmd = '', cur = [0, 0]; const num = () => +t[i++], pt = () => [num() * W, num() * H];
        while (i < t.length) {
            if (/^[A-Za-z]$/.test(t[i])) cmd = t[i++].toUpperCase(); if (cmd === 'E' || cmd === 'Z' || i >= t.length) break;
            if (cmd === 'C') { const a = pt(), b = pt(), c = pt(); for (let k = 1; k <= 12; k++) { const u = k / 12, v = 1 - u; pts.push([0, 1].map(j => v * v * v * cur[j] + 3 * v * v * u * a[j] + 3 * v * u * u * b[j] + u * u * u * c[j])); } cur = c; }
            else { cur = pt(); pts.push(cur); }
        }
        let len = 0; const L = pts.map((p, k) => (len += k ? Math.hypot(p[0] - pts[k - 1][0], p[1] - pts[k - 1][1]) : 0));
        return pts.map((p, k) => ({ translate: p[0] + 'px ' + p[1] + 'px', offset: len ? L[k] / len : k / Math.max(1, pts.length - 1) }));
    }
    function frames(e, el, stage, cls) {
        if (e.fx === 'randombar') { const kf = barFrames(e, el); return cls === 'out' ? kf.slice().reverse().map((f, i) => Object.assign({}, f, { offset: i / (kf.length - 1) })) : kf; }
        const W = stage.W, H = stage.H;
        const g = { x: parseFloat(el.style.left) || 0, y: parseFloat(el.style.top) || 0, w: parseFloat(el.style.width) || 0, h: parseFloat(el.style.height) || 0 };
        const V = { visibility: 'visible' };
        // 强调、移动类动画只改位置颜色大小，不碰“显示/隐藏”：否则排在后面的移动会让还没出场的东西提前露出来（两个小女孩同时出现）
        if (cls === 'emph' && e.fx === 'color') return [{}, { color: e.color }];
        if (cls === 'emph' && e.fx === 'teeter') return ['0', '-8', '8', '-6', '6', '0'].map(d => ({ rotate: d + 'deg' }));          // 摇一摇（答错）
        if (cls === 'emph' && e.fx === 'move' && e.path) return pathFrames(e.path, W, H);          // PowerPoint 画的弯路线
        if (cls === 'emph' && e.fx === 'move') return [{ translate: ((e.sx || 0) * W) + 'px ' + ((e.sy || 0) * H) + 'px' }, { translate: (e.dx * W) + 'px ' + (e.dy * H) + 'px' }];          // 沿直线移过去，停在那里（答对）
        if (cls === 'emph') return [{ scale: '1' }, { scale: String(e.by || 1.25) }];          // "grow / shrink" emphasis: stays that size
        let a, b;
        switch (e.fx) {
            case 'fade': a = Object.assign({ opacity: 0 }, V); b = Object.assign({ opacity: 1 }, V); break;
            case 'fly': {
                const d = e.dir || 'b';
                const t = { l: `${-(g.x + g.w + 20)}px 0`, r: `${W - g.x + 20}px 0`, t: `0 ${-(g.y + g.h + 20)}px`, b: `0 ${H - g.y + 20}px` }[d];
                a = Object.assign({ translate: t }, V); b = Object.assign({ translate: '0 0' }, V); break;
            }
            case 'wipe': {
                let d = e.dir || 'l';
                if (cls === 'out') d = { l: 'r', r: 'l', t: 'b', b: 't' }[d];          // 退出的擦除和 PPT 一样：“自左侧”是从左边开始消失
                const c = { l: 'inset(0 100% 0 0)', r: 'inset(0 0 0 100%)', t: 'inset(0 0 100% 0)', b: 'inset(100% 0 0 0)' }[d];
                a = Object.assign({ clipPath: c }, V); b = Object.assign({ clipPath: 'inset(0 0 0 0)' }, V); break;
            }
            case 'zoom': a = Object.assign({ scale: '0.05', opacity: 0 }, V); b = Object.assign({ scale: '1', opacity: 1 }, V); break;
            case 'grow': a = Object.assign({ scale: '0.6', opacity: 0 }, V); b = Object.assign({ scale: '1', opacity: 1 }, V); break;
            case 'compress': {
                if (!(el.querySelector && el.querySelector(':scope > .tx'))) { a = Object.assign({ opacity: 0 }, V); b = Object.assign({ opacity: 1 }, V); break; }
                const d = W * 0.3;
                a = Object.assign({ left: (g.x - d / 2) + 'px', width: (g.w + d) + 'px', opacity: 0 }, V); b = Object.assign({ left: g.x + 'px', width: g.w + 'px', opacity: 1 }, V); break;
            }
            case 'float': a = Object.assign({ translate: '0 40px', opacity: 0 }, V); b = Object.assign({ translate: '0 0', opacity: 1 }, V); break;
            default: a = { visibility: 'hidden' }; b = { visibility: 'visible' };
        }
        if (cls === 'out') {
            if (e.fx === 'appear' || !CW.FX[e.fx]) return [{ visibility: 'visible' }, { visibility: 'hidden' }];
            // reverse, finish hidden
            return [b, Object.assign({}, a, { visibility: 'hidden' })];
        }
        return [a, b];
    }

    // lines of a text box that appear one by one on click are covered instead (click a line = show it, click again = cover it); see player.js
    // ---- "choose the answer" pages made with PowerPoint effects: the students pick for themselves, the teacher sees the picks, and when the teacher shows the answer every student sees whether theirs was right
    //   pick  = options that are clicked (each with a click trigger; the right one makes the answer appear), or two pictures + words and a click that reveals the answer
    //   match = single letters (A-F) that wipe in one by one over a picture: the students choose a letter for each place
    // 填空页上的选项框（“A 哪”“B 吗”…，至少从 A 起连着三个）= 可点选的词库
    CW.bankFromBoxes = slide => {
        const bank = [];
        (slide.objects || []).forEach(o => {
            if (o.cloze || !o.html || o.kind === 'html') return;
            const m = /^([A-F])(?:\s+|[.、．]\s*)([^：:]{1,20})$/.exec(String(o.html).replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim());
            if (m) bank.push({ k: m[1], t: m[2].trim() });
        });
        bank.sort((a, b) => a.k.localeCompare(b.k));
        return bank.length >= 3 && bank.every((b, i) => b.k === 'ABCDEF'[i]) ? bank : [];
    };
    CW.choiceOf = slide => {
        if (!slide || slide.type !== 'free') return null;
        if (slide.picks) return { kind: 'pick', opts: slide.picks, revealed: r => r.fired.includes(slide.picks.find(x => x.ok).trig) };          // 课件脚本指定的二选一页
        const objs = []; CW.walkObjs(slide.objects || [], o => objs.push(o));
        const byId = {}; objs.forEach(o => { byId[o.id] = o; });
        const txt = o => String((o && (o.text || String(o.html || '').replace(/<[^>]+>/g, ''))) || '').replace(/[\u200b-\u200f\u2060\ufeff\udb40-\udb7f\udc00-\udfff]/g, '').trim();
        const trig = slide.trig || [], anim = slide.anim || [];
        if (trig.length >= 3) {
            const opts = trig.map(t => { const ids = [].concat(t.on).filter(id => byId[id]); const lab = ids.map(id => txt(byId[id])).find(x => x) || ''; const ok = t.ok != null ? !!t.ok : (t.effects || []).some(e => e.cls === 'in' || e.cls === 'emph'); return { label: lab, ids, ok, trig: t.id }; }).filter(x => x.label && x.ids.length);
            if (opts.length >= 3 && opts.filter(x => x.ok).length === 1) return { kind: 'pick', opts, revealed: r => r.fired.includes(opts.find(x => x.ok).trig) };
        }
        if (!trig.length && anim.length === 2 && anim[0].cls === 'out' && anim[1].cls === 'in' && byId[anim[1].obj] && !anim[1].para) {
            const ans = txt(byId[anim[1].obj]), used = new Set(anim.map(e => e.obj));
            const boxes = objs.filter(o => o.kind === 'box' && !used.has(o.id) && o.y > 450 && txt(o) && txt(o).length <= 6 && o.w < 400);
            const imgs = objs.filter(o => o.kind === 'image' && !used.has(o.id));
            const opts = boxes.map(b => { const near = imgs.filter(i => i.y > 450 && Math.abs((i.x + i.w / 2) - (b.x + b.w / 2)) < 80 && Math.abs((i.y + i.h / 2) - (b.y + b.h / 2)) < 90).map(i => i.id); return { label: txt(b), ids: [b.id].concat(near), ok: txt(b) === ans }; });
            if (opts.length === 2 && opts.filter(x => x.ok).length === 1) return { kind: 'pick', opts, revealed: r => r.k >= r.total };
        }
        if (anim.length >= 3 && anim.every(e => e.cls === 'in' && byId[e.obj] && /^[A-Za-z]$/.test(txt(byId[e.obj])))) {
            const items = anim.map((e, i) => { const o = byId[e.obj]; return { id: o.id, x: o.x, y: o.y, w: o.w, h: o.h, letter: txt(o).toUpperCase(), step: i }; });
            items.sort((p, q) => (Math.abs(p.y - q.y) > 60 ? p.y - q.y : p.x - q.x));
            return { kind: 'match', items, letters: Array.from({ length: Math.max(items.length, 4) }, (x, i) => String.fromCharCode(65 + i)), revealed: (r, it) => r.k > it.step };
        }
        return null;
    };
    CW.coverEligible = slide => slide.tag !== 'grammar' && (slide.anim || []).some(e => e.para && e.cls === 'in');
    CW.withoutCover = slide => Object.assign({}, slide, { anim: (slide.anim || []).filter(e => !(e.para && e.cls === 'in')) });

    CW.AnimRunner = class {
        constructor(stageEl, slide, W, H) {
            this.stage = stageEl; this.slide = slide; this.dims = { W, H };
            this.steps = CW.animPlan(slide);
            this.k = 0;
            this.anims = [];
            this.timers = [];
            this.trigs = slide.trig || [];          // "click this object -> these effects" (PowerPoint trigger animations)
            this.fired = []; this.live = true; this.onFire = null; this.resolve = null;
            this.reset(0, true);
            this.trigs.forEach(t => {
                [].concat(t.on).forEach(id => {          // a group that was clicked in PowerPoint is several parts here: any of them
                    const root = this.stage.querySelector(`[data-id="${id}"]`); if (!root) return;
                    root.style.cursor = 'pointer';
                    root.addEventListener('click', ev => { if (!this.live) return; ev.stopPropagation(); if (this.fire(t.id) && this.onFire) this.onFire(); });
                });
            });
        }
        playSnd(src, delay) {
            if (!src || !this.resolve) return;
            this.timers.push(setTimeout(() => { try { new Audio(this.resolve(src)).play().catch(() => { /* the browser wants a click first */ }); } catch (er) { /* no sound */ } }, Math.max(0, delay || 0)));
        }
        // one trigger: its effects run (once per visit of the page, until the page is reset)
        fire(id, instant) {
            const t = this.trigs.find(x => x.id === id); if (!t) return false;
            if (t.effects.length && t.effects.every(e => e.cls === 'media')) { if (!instant) { this.playMedia(t, !this.resolve); if (this.onMedia) this.onMedia(t); } return false; }          // 点一下播一下，不算进度，可以反复点
            const media = t.effects.filter(e => e.cls === 'media');          // 放大动画和声音绑在同一次点击上：声音每点一次都播
            if (media.length && !instant) { this.playMedia({ on: t.on, effects: media, mouth: t.mouth }, !this.resolve); if (this.onMedia) this.onMedia(t); }
            if (this.fired.includes(id)) return false;
            this.fired.push(id);
            t.effects.filter(e => e.cls !== 'media').forEach(e => {
                const delay = Math.max(0, e.at || 0) * 1000, dur = Math.max(1, (e.dur == null ? .5 : e.dur) * 1000);
                if (!instant) this.playSnd(e.snd, delay);
                this.targets(e).forEach(el => {
                    const a = el.animate(frames(e, el, this.dims, e.cls), { duration: instant ? 1 : dur, delay: instant ? 0 : delay, fill: e.sx || e.sy ? 'forwards' : 'both', easing: easeOf(e) });
                    this.anims.push(a);
                    if (instant) { try { a.finish(); } catch (er) { /* ignore */ } }
                });
            });
            return true;
        }
        playMedia(t, quiet, soundOnly) {          // quiet：预览、投屏窗口不出声，动图照样弹
            if (!quiet) this.stage.querySelectorAll('audio').forEach(a => { if (!a.loop) { a.pause(); } });
            if (!quiet) t.effects.forEach(e => this.targets(e).forEach(el => { const m = el.querySelector('audio,video'); if (m) { try { m.currentTime = 0; m.play().catch(() => { /* the browser wants a click first */ }); } catch (er) { /* ignore */ } } }));
            const rs = this.mouthResolve || this.resolve; if (t.mouth && rs && !soundOnly) CW.mouthPop(this.stage, rs(t.mouth.src), t.mouth.n, [].concat(t.on)[0], () => { this.playMedia(t, !this.resolve, true); if (this.onMedia) this.onMedia(t, true); }, () => { if (this.onMedia) this.onMedia(null); });
        }
        targets(e) {
            const root = this.stage.querySelector(`[data-id="${e.obj}"]`);
            if (!root) return [];
            if (e.para) {
                const tx = root.querySelector('.tx');
                const ps = tx ? Array.from(tx.children).filter(c => c.tagName === 'P') : [];
                return ps.slice(e.para[0], e.para[1] + 1);
            }
            if (e.fx === 'color') return [root].concat(Array.from(root.querySelectorAll('span')));
            return [root];
        }
        clearAll() {
            this.anims.forEach(a => { try { a.cancel(); } catch (er) { /* ignore */ } });
            this.timers.forEach(clearTimeout);
            this.anims = []; this.timers = [];
        }
        // rebuild the state "k steps done" instantly, then (for k == 0) run the automatic first step
        reset(k, runAuto) {
            this.clearAll();
            // initial visibility: targets whose first effect is an entrance start hidden
            const first = new Map();
            this.steps.forEach(s => s.effects.forEach(({ e }) => { this.targets(e).forEach(t => { if (!first.has(t)) first.set(t, e.cls); }); }));
            this.stage.querySelectorAll('.o, .tx > p').forEach(n => { n.style.visibility = ''; });
            (this.trigs || []).forEach(tr => tr.effects.forEach(e => { this.targets(e).forEach(t => { if (!first.has(t)) first.set(t, e.cls); }); }));
            first.forEach((cls, t) => { if (cls === 'in') t.style.visibility = 'hidden'; });
            this.fired = [];
            this.k = 0;
            for (let i = 0; i < k; i++) this.runStep(this.steps[i], true);
            this.k = k;
            if (runAuto && k === 0 && this.steps[0] && this.steps[0].auto) { this.runStep(this.steps[0], false); this.k = 1; }
        }
        runStep(step, instant) {
            step.effects.forEach(({ e, start, dur }) => {
                const ts = this.targets(e);
                if (e.snd && !instant) this.playSnd(e.snd, start);
                if (e.cls === 'media' || e.fx === 'play') {
                    ts.forEach(t => { const m = t.querySelector('audio,video'); if (m && !instant) this.timers.push(setTimeout(() => { try { m.play(); } catch (er) { /* ignore */ } }, start)); });
                    return;
                }
                ts.forEach(t => {
                    const kf = frames(e, t, this.dims, e.cls);
                    const a = t.animate(kf, { duration: instant ? 1 : Math.max(1, dur), delay: instant ? 0 : start, fill: e.sx || e.sy ? 'forwards' : 'both', easing: easeOf(e) });
                    this.anims.push(a);
                    if (instant) { try { a.finish(); } catch (er) { /* ignore */ } }
                });
            });
        }
        get total() { return this.steps.length; }
        next() { if (this.k >= this.steps.length) return false; this.runStep(this.steps[this.k], false); this.k++; return true; }
        prev() { if (this.k <= 0) return false; this.reset(this.k - 1, false); return true; }
        // show everything in its final state (e.g. when coming back from the next slide)
        finish() { this.reset(this.steps.length, false); }
    };
})();
