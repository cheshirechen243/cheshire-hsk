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
    function frames(e, el, stage, cls) {
        if (e.fx === 'randombar') { const kf = barFrames(e, el); return cls === 'out' ? kf.slice().reverse().map((f, i) => Object.assign({}, f, { offset: i / (kf.length - 1) })) : kf; }
        const W = stage.W, H = stage.H;
        const g = { x: parseFloat(el.style.left) || 0, y: parseFloat(el.style.top) || 0, w: parseFloat(el.style.width) || 0, h: parseFloat(el.style.height) || 0 };
        const V = { visibility: 'visible' };
        if (cls === 'emph' && e.fx === 'teeter') return ['0', '-8', '8', '-6', '6', '0'].map(d => Object.assign({ rotate: d + 'deg' }, V));          // 摇一摇（答错）
        if (cls === 'emph' && e.fx === 'move') return [Object.assign({ translate: '0 0' }, V), Object.assign({ translate: (e.dx * W) + 'px ' + (e.dy * H) + 'px' }, V)];          // 沿直线移过去，停在那里（答对）
        if (cls === 'emph') return [Object.assign({ scale: '1' }, V), Object.assign({ scale: String(e.by || 1.25) }, V)];          // "grow / shrink" emphasis: stays that size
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
            const t = this.trigs.find(x => x.id === id); if (!t || this.fired.includes(id)) return false;
            this.fired.push(id);
            t.effects.forEach(e => {
                const delay = Math.max(0, e.at || 0) * 1000, dur = Math.max(1, (e.dur == null ? .5 : e.dur) * 1000);
                if (!instant) this.playSnd(e.snd, delay);
                this.targets(e).forEach(el => {
                    const a = el.animate(frames(e, el, this.dims, e.cls), { duration: instant ? 1 : dur, delay: instant ? 0 : delay, fill: 'both', easing: 'ease-out' });
                    this.anims.push(a);
                    if (instant) { try { a.finish(); } catch (er) { /* ignore */ } }
                });
            });
            return true;
        }
        targets(e) {
            const root = this.stage.querySelector(`[data-id="${e.obj}"]`);
            if (!root) return [];
            if (e.para) {
                const tx = root.querySelector('.tx');
                const ps = tx ? Array.from(tx.children).filter(c => c.tagName === 'P') : [];
                return ps.slice(e.para[0], e.para[1] + 1);
            }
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
                    const a = t.animate(kf, { duration: instant ? 1 : Math.max(1, dur), delay: instant ? 0 : start, fill: 'both', easing: e.fx === 'randombar' ? 'linear' : 'ease-out' });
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
