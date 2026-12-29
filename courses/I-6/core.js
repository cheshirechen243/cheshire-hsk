/* 课件工坊 · 核心：数据模型工具 + 对象/页面渲染（编辑器和播放器共用） */
(function () {
    'use strict';
    const CW = (window.CW = window.CW || {});

    CW.uid = (p) => (p || 'o') + Math.random().toString(36).slice(2, 9);
    CW.esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    CW.clone = o => JSON.parse(JSON.stringify(o));
    CW.isCJK = s => /[㐀-鿿]/.test(s || '');

    // ---------------------------------------------------------------- project helpers
    CW.newProject = function (meta) {
        return {
            v: 1,
            meta: Object.assign({ title: '新课件', no: '', vi: '', W: 960, H: 540 }, meta || {}),
            layouts: {},
            slides: [],
            speakers: {},
            memory: { hanviet: {}, pinyin: {}, nghia: {} },
        };
    };
    CW.newSlide = function (props) {
        return Object.assign({ id: CW.uid('s'), type: 'free', name: '', section: '', layout: '', bg: null, objects: [], anim: [], notes: '' }, props || {});
    };
    CW.findObj = function (list, id) {
        for (const o of list) {
            if (o.id === id) return { obj: o, list };
            if (o.kind === 'group') { const r = CW.findObj(o.children || [], id); if (r) return r; }
        }
        return null;
    };
    CW.walkObjs = function (list, fn) { for (const o of list) { fn(o); if (o.kind === 'group') CW.walkObjs(o.children || [], fn); } };

    // every media path used by the project (for export / copy)
    CW.mediaOf = function (project) {
        const set = new Set();
        const add = p => { if (p && typeof p === 'string' && !/^(data:|https?:|blob:)/.test(p)) set.add(p); };
        const bg = b => { if (b && b.img) add(b.img); };
        const objs = list => CW.walkObjs(list, o => { add(o.src); add(o.poster); add(o.icon); if (o.fillImg) add(o.fillImg.src); });
        Object.values(project.layouts || {}).forEach(l => { bg(l.bg); objs(l.objects || []); });
        project.slides.forEach(s => {
            bg(s.bg); objs(s.objects || []);
            (s.trig || []).forEach(t => { if (t.mouth) add(t.mouth.src); });
            if (s.dialog) { (s.dialog.lines || []).forEach(l => add(l.avatar)); add(s.dialog.image); }
        });
        Object.values(project.speakers || {}).forEach(add);
        return Array.from(set);
    };

    // ---------------------------------------------------------------- shapes
    const POLY = { diamond: '50,0 100,50 50,100 0,50', triangle: '50,0 100,100 0,100', rtri: '0,0 100,100 0,100', parallelogram: '25,0 100,0 75,100 0,100', trapezoid: '20,0 80,0 100,100 0,100', hexagon: '25,0 75,0 100,50 75,100 25,100 0,50', pentagon: '50,0 100,38 82,100 18,100 0,38', octagon: '30,0 70,0 100,30 100,70 70,100 30,100 0,70 0,30' };
    CW.SHAPES = ['rect', 'round', 'ellipse', 'diamond', 'triangle', 'parallelogram', 'trapezoid', 'hexagon', 'pentagon', 'octagon', 'line'];

    // ---------------------------------------------------------------- object element
    const SPEAKER_SVG = "data:image/svg+xml;utf8," + encodeURIComponent("<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'><path d='M8 24h12l14-12v40L20 40H8z' fill='#9a9a9a'/><path d='M42 22c4 4 4 16 0 20M48 16c8 8 8 24 0 32' stroke='#9a9a9a' stroke-width='4' fill='none' stroke-linecap='round'/></svg>");
    CW.SPEAKER_SVG = SPEAKER_SVG;

    function url(ctx, src) { return ctx && ctx.resolve ? ctx.resolve(src) : src; }

    CW.bgCss = function (bg, ctx) {
        if (!bg) return '';
        let css = '';
        if (bg.color) css += `background-color:${bg.color};`;
        if (bg.css) css += `background:${bg.css};`;
        return css;
    };

    CW.objEl = function (o, ctx) {
        ctx = ctx || {};
        const el = document.createElement('div');
        el.className = 'o o-' + o.kind + (o.go ? ' go' : '') + (ctx.decor ? ' decor' : '');
        el.dataset.id = o.id;
        const s = el.style;
        s.left = o.x + 'px'; s.top = o.y + 'px'; s.width = o.w + 'px'; s.height = o.h + 'px';
        if (o.rot) s.transform = `rotate(${o.rot}deg)`;
        if (o.opacity != null && o.opacity < 1) s.opacity = o.opacity;
        if (o.shadow) s.filter = o.shadow;
        if (o.hidden) { if (ctx.mode === 'editor') s.opacity = .25; else s.display = 'none'; }
        if (o.go) el.dataset.go = o.go;
        if (o.url) el.dataset.url = o.url;
        if (o.quiz && o.quiz.q) { el.dataset.q = o.quiz.q; el.dataset.opt = o.quiz.opt || ''; el.dataset.qm = o.quiz.m || ''; el.classList.add('qz'); }
        if (o.cloze) el.classList.add('cloze');
        if (o.snap) el.classList.add('snapitem');
        const build = BUILD[o.kind];
        if (build) build(el, o, ctx);
        return el;
    };

    const BUILD = {};

    // box = text box / shape (optionally with text)
    BUILD.box = function (el, o, ctx) {
        const bg = document.createElement('div');
        bg.className = 'bgl';
        const shape = o.shape || 'rect';
        const flip = [o.flipX ? 'scaleX(-1)' : '', o.flipY ? 'scaleY(-1)' : ''].filter(Boolean).join(' ');
        if (flip) bg.style.transform = flip;
        const line = o.line && o.line.w ? o.line : null;
        const dashArr = line && line.dash && line.dash !== 'solid' ? (({ dash: '4 3', sysDash: '3 1', lgDash: '8 3', dashDot: '4 3 1 3', lgDashDot: '8 3 1 3', dot: '1 1', sysDot: '1 1', lgDashDotDot: '8 3 1 3 1 3', sysDashDot: '3 1 1 1', sysDashDotDot: '3 1 1 1 1 1' })[line.dash] || '4 3').split(' ').map(n => +n * Math.max(1, line.w)).join(' ') : '';          // PowerPoint 的虚线样式：线宽的倍数
        const dash = line && line.dash && line.dash !== 'solid' ? (/dot/i.test(line.dash) && !/dash/i.test(line.dash) ? 'dotted' : 'dashed') : 'solid';
        if (shape === 'rect' || shape === 'round' || shape === 'ellipse') {
            const bs = bg.style;
            if (o.fill) bs.background = o.fill;
            if (o.fillImg) {
                bs.backgroundImage = `url("${url(ctx, o.fillImg.src)}")`;
                bs.backgroundSize = o.fillImg.tile ? 'auto' : '100% 100%';
                bs.backgroundRepeat = o.fillImg.tile ? 'repeat' : 'no-repeat';
                if (o.fillImg.alpha != null && o.fillImg.alpha < 1) bs.opacity = o.fillImg.alpha;
            }
            if (shape === 'ellipse') bs.borderRadius = '50%';
            else if (o.radius != null) bs.borderRadius = typeof o.radius === 'number' ? o.radius + 'px' : o.radius;
            else if (shape === 'round') bs.borderRadius = Math.min(o.w, o.h) * 0.1667 + 'px';
            if (line) bs.border = `${line.w}px ${dash} ${line.color}`;
            if (o.bevel) { const v = o.bevel; bs.boxShadow = `inset ${v * .5}px ${v * .5}px ${v}px rgba(255,255,255,.5), inset -${v * .5}px -${v * .5}px ${v}px rgba(0,0,0,.5), 0 ${Math.max(2, v / 2)}px 0 rgba(0,0,0,.22)`; }          // raised edge of a bevelled shape
            if (o.borders) { const b = o.borders; if (b.l) bs.borderLeft = b.l; if (b.r) bs.borderRight = b.r; if (b.t) bs.borderTop = b.t; if (b.b) bs.borderBottom = b.b; }
            bs.boxSizing = 'border-box';
        } else if ((shape === 'frame' || shape === 'plaque') && o.adjPx != null) {
            const w = o.w, h = o.h, t = Math.min(o.adjPx, w / 2, h / 2);
            const d = shape === 'frame'
                ? `M0 0H${w}V${h}H0ZM${t} ${t}V${h - t}H${w - t}V${t}Z`
                : `M${t} 0H${w - t}A${t} ${t} 0 0 0 ${w} ${t}V${h - t}A${t} ${t} 0 0 0 ${w - t} ${h}H${t}A${t} ${t} 0 0 0 0 ${h - t}V${t}A${t} ${t} 0 0 0 ${t} 0Z`;
            bg.innerHTML = `<svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" width="100%" height="100%" style="overflow:visible"><path d="${d}" fill-rule="evenodd" fill="${o.fill || 'none'}" ${line ? `stroke="${line.color}" stroke-width="${line.w}" vector-effect="non-scaling-stroke"` : ''}/></svg>`;
        } else if (POLY[shape]) {
            bg.innerHTML = `<svg viewBox="0 0 100 100" preserveAspectRatio="none" width="100%" height="100%" style="overflow:visible"><polygon points="${POLY[shape]}" fill="${o.fill || 'none'}" ${line ? `stroke="${line.color}" stroke-width="${line.w}" vector-effect="non-scaling-stroke" ${line.dash && line.dash !== 'solid' ? 'stroke-dasharray="6 4"' : ''}` : ''}/></svg>`;
        } else if (shape === 'line') {
            const w = Math.max(o.w, .01), h = Math.max(o.h, .01);
            const ln = line || { w: 2, color: '#000' };
            bg.innerHTML = `<svg width="${Math.max(w, 2)}" height="${Math.max(h, 2)}" style="overflow:visible"><line x1="0" y1="0" x2="${w}" y2="${h}" stroke="${ln.color}" stroke-width="${ln.w}" ${ln.dash && ln.dash !== 'solid' ? 'stroke-dasharray="6 4"' : ''}/></svg>`;
        } else if (shape === 'path' && o.svg && o.fillImg) {          // freeform filled with a picture (the pixel banners of the HSK3 template): the picture clipped by the path
            const cid = 'cp' + String(o.id || Math.random()).replace(/\W/g, '') + Math.random().toString(36).slice(2, 6);
            // numbers in a path's own units can be millions (EMU): browsers drop an image placed that far away, so everything is scaled down to a ~1000 unit box
            const K = Math.max(o.svg.vw, o.svg.vh) / 1000, rc = o.fillImg.rect || { l: 0, t: 0, r: 0, b: 0 }, vw = o.svg.vw / K, vh = o.svg.vh / K, sc = 'transform="scale(' + (1 / K) + ')"';
            bg.innerHTML = `<svg viewBox="0 0 ${vw} ${vh}" preserveAspectRatio="none" width="100%" height="100%" style="overflow:visible"><defs><clipPath id="${cid}"><path ${sc} d="${o.svg.d}"/></clipPath></defs><image href="${url(ctx, o.fillImg.src)}" x="${rc.l * vw}" y="${rc.t * vh}" width="${vw * (1 - rc.l - rc.r)}" height="${vh * (1 - rc.t - rc.b)}" preserveAspectRatio="none" clip-path="url(#${cid})" ${o.fillImg.alpha != null && o.fillImg.alpha < 1 ? `opacity="${o.fillImg.alpha}"` : ''}/>${line ? `<path ${sc} d="${o.svg.d}" fill="none" stroke="${line.color}" stroke-width="${line.w}" vector-effect="non-scaling-stroke"${dashArr ? ` stroke-dasharray="${dashArr}"` : ""}/>` : ''}</svg>`;        } else if (shape === 'path' && o.svg) {
            bg.innerHTML =`<svg viewBox="0 0 ${o.svg.vw} ${o.svg.vh}" preserveAspectRatio="none" width="100%" height="100%" style="overflow:visible"><path d="${o.svg.d}" fill="${o.fill || 'none'}" ${line ? `stroke="${line.color}" stroke-width="${line.w}" vector-effect="non-scaling-stroke"${dashArr ? ` stroke-dasharray="${dashArr}"` : ""}` : ''}/></svg>`;
        }
        el.append(bg);
        if (o.html != null || (ctx.mode === 'editor' && o.kind === 'box')) {
            const tx = document.createElement('div');
            tx.className = 'tx';
            CW.applyTextProps(tx, o);
            tx.innerHTML = (o.cloze && ctx.mode === 'player') ? CW.blankify(o.html || '') : (o.html || '');
            el.append(tx);
        }
    };

    CW.plainText = html => String(html || '').replace(/<[^>]+>/g, '').replace(/&#8203;|\u200b/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').trim();
    CW.BLANK_RE = /[_\uFF3F]{3,}/g;
    CW.countBlanks = function (html) { const m = String(html || '').replace(/<[^>]+>/g, '').match(CW.BLANK_RE); return m ? m.length : 0; };
    CW.blankify = function (html) {
        let n = 0;
        return String(html).replace(/(^|>)([^<]+)/g, (all, a, txt) => a + txt.replace(CW.BLANK_RE, m => '<span class="cz" data-i="' + (n++) + '">' + m + '</span>'));
    };

    CW.applyTextProps = function (tx, o) {
        const s = tx.style;
        const pad = o.pad || [4.8, 9.6, 4.8, 9.6];
        s.padding = `${pad[0]}px ${pad[1]}px ${pad[2]}px ${pad[3]}px`;
        s.justifyContent = { t: 'flex-start', m: 'center', b: 'flex-end' }[o.anchor || 't'];
        s.whiteSpace = o.nowrap ? 'pre' : 'pre-wrap';
        s.wordWrap = 'break-word';
        s.writingMode = o.vert ? 'vertical-rl' : '';
        const f = o.font || {};
        if (f.family) s.fontFamily = f.family;
        if (f.size) s.fontSize = f.size + 'px';
        if (f.color) s.color = f.color;
        if (f.bold) s.fontWeight = 'bold';
        if (f.italic) s.fontStyle = 'italic';
        if (f.align) s.textAlign = f.align;
        if (f.lh) s.lineHeight = f.lh;
    };

    // every start needs a NEW address: browsers share one animation clock between pictures with the same address, so a second element would show the finished last frame
    const onceBlobs = {};
    CW.playOnce = function (img) {
        const u = img.dataset.once; if (!u) return;
        (onceBlobs[u] = onceBlobs[u] || fetch(u).then(r => r.blob())).then(b => { if (!img.isConnected && !img.parentNode) return; if (img._blobUrl) URL.revokeObjectURL(img._blobUrl); img._blobUrl = URL.createObjectURL(b); img.src = img._blobUrl; }).catch(() => { img.src = u; });
    };
    // moving decoration of the fixed pages (o.fx = { outer: [...], inner: [...] }, made by lib/shots-live.js): Web Animations on the picture (outer: path, fade-in/out) and on its wrapper (inner: wobble, pulse, blink)
    CW.runFx = function (root) {
        root.querySelectorAll('[data-fx]').forEach(el => {
            let fx; try { fx = JSON.parse(el.dataset.fx); } catch (e) { return; }
            const run = (node, list) => (list || []).forEach(a => { try { node.animate(a.keyframes, { delay: a.delay, duration: a.duration, iterations: a.iterations == null ? Infinity : a.iterations, fill: a.fill, easing: a.easing, composite: a.composite }); } catch (e) { /* ignore */ } });
            run(el, fx.outer); run(el.querySelector('.im') || el.firstElementChild || el, fx.inner);
        });
    };
    BUILD.image = function (el, o, ctx) {
        const wrap = document.createElement('div');
        wrap.className = 'im';
        if (o.fx && ctx.mode === 'player') el.dataset.fx = JSON.stringify(o.fx);
        const c = o.crop || { l: 0, t: 0, r: 0, b: 0 };
        const iw = 1 - c.l - c.r, ih = 1 - c.t - c.b;
        const img = document.createElement('img');
        img.draggable = false;
        if (o.once) { if (ctx.mode === 'player') img.dataset.once = url(ctx, o.src); }          // started by CW.playOnce when the page is shown; previews / thumbnails stay on the still picture
        else img.src = url(ctx, o.src);
        img.alt = '';
        const flip = [o.flipX ? 'scaleX(-1)' : '', o.flipY ? 'scaleY(-1)' : ''].filter(Boolean).join(' ');
        Object.assign(img.style, { position: 'absolute', width: (100 / iw) + '%', height: (100 / ih) + '%', left: (-c.l / iw * 100) + '%', top: (-c.t / ih * 100) + '%', maxWidth: 'none', display: 'block' });
        if (flip) wrap.style.transform = flip;                     // flip the cropped picture as a whole (the crop is defined before flipping)
        const ws = wrap.style;
        if (o.shape === 'ellipse') ws.borderRadius = '50%';
        else if (o.radius != null) ws.borderRadius = typeof o.radius === 'number' ? o.radius + 'px' : o.radius;
        if (o.line && o.line.w) { ws.border = `${o.line.w}px solid ${o.line.color}`; ws.boxSizing = 'border-box'; }
        if (o.alpha != null && o.alpha < 1) ws.opacity = o.alpha;
        if (o.soft) {          // PowerPoint "soft edges": the picture fades out over the last <soft> px before its border
            const k = Math.max(1, Math.min(o.w, o.h) / 2), stop = Math.max(0, 100 - o.soft / k * 100), m = o.shape === 'ellipse' ? 'radial-gradient(closest-side,#000 ' + stop + '%,transparent 100%)' : 'linear-gradient(to right,transparent,#000 ' + o.soft + 'px,#000 calc(100% - ' + o.soft + 'px),transparent),linear-gradient(to bottom,transparent,#000 ' + o.soft + 'px,#000 calc(100% - ' + o.soft + 'px),transparent)';
            ws.webkitMaskImage = ws.maskImage = m; if (o.shape !== 'ellipse') { ws.webkitMaskComposite = 'source-in'; ws.maskComposite = 'intersect'; }
        }
        wrap.append(img);
        el.append(wrap);
    };

    BUILD.video = function (el, o, ctx) {
        if (ctx.mode === 'editor' || ctx.mode === 'thumb') {
            el.style.cssText += ';background:#222 center/cover no-repeat;color:#fff;display:grid;place-items:center;font:700 20px sans-serif;overflow:hidden;';
            if (o.poster) el.style.backgroundImage = 'url("' + url(ctx, o.poster) + '")';
            const lab = document.createElement('span');
            lab.textContent = '▶ 视频';
            lab.style.cssText = 'background:rgba(0,0,0,.55);padding:4px 12px;border-radius:8px;';
            el.append(lab);
            return;
        }
        const v = document.createElement('video');
        v.src = url(ctx, o.src);
        if (o.poster) v.poster = url(ctx, o.poster);
        v.preload = 'metadata'; v.playsInline = true;
        v.loop = !!o.loop; v.muted = !!o.muted;
        v.style.objectFit = o.fit || 'cover';
        if (ctx.mode === 'editor') { v.controls = false; v.style.pointerEvents = 'none'; } else v.controls = o.controls !== false;
        const ws = el.style;
        if (o.radius != null) ws.borderRadius = typeof o.radius === 'number' ? o.radius + 'px' : o.radius;
        el.style.overflow = 'hidden';
        el.append(v);
    };

    BUILD.audio = function (el, o, ctx) {
        const sp = document.createElement('span');
        sp.textContent = '\uD83D\uDD0A';
        sp.style.cssText = 'display:grid;place-items:center;width:100%;height:100%;font-size:' + (Math.min(o.w, o.h) * 0.78) + 'px;line-height:1;pointer-events:none;';
        if (o.tap && !(o.skin && o.icon)) { sp.textContent = ''; }          // 句子录音：只是盖在句子上的透明点击区，不画喇叭
        else if (!(o.skin && o.icon)) { sp.textContent = ''; const im0 = document.createElement('img'); im0.src = CW.spkImg; im0.style.cssText = 'width:80%;height:80%;display:block;margin:auto'; sp.append(im0); }          // 默认喇叭图标
        if (o.skin && o.icon) { sp.textContent = ''; const im = document.createElement('img'); im.src = url(ctx, o.icon); im.style.cssText = 'width:100%;height:100%;display:block'; sp.append(im); }          // 自定义喇叭图标
        el.append(sp);
        if (ctx.mode !== 'editor') {
            const a = document.createElement('audio');
            a.src = url(ctx, o.src); a.preload = 'none';
            el.append(a);
        }
    };
    BUILD.stroke = function (el, o, ctx) {
        if (o.src) {          // 照搬 PPT 里的字块图片
            const im = document.createElement('img'); im.src = url(ctx, o.src); im.draggable = false; im.style.cssText = 'width:100%;height:100%;display:block'; el.append(im); return;
        }
        const sp = document.createElement('span');
        sp.textContent = o.char || '';
        const st = o.style || {};
        const fs = Math.min(o.w, o.h) * 0.74;
        el.style.cssText += `;display:grid;place-items:center;background:${st.bg || '#fff'};border:1px solid ${st.border || '#e1d6c4'};box-sizing:border-box;`;
        el.style.fontFamily = st.family || "'KaiTi','Kaiti SC','STKaiti',serif";
        el.style.fontSize = fs + 'px'; el.style.lineHeight = 1; el.style.color = st.color || '#c4c4c4';
        el.innerHTML = '<i class="g1"></i><i class="g2"></i>';
        el.append(sp);
    };

    CW.spkImg = 'data:image/png;base64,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';          // 喇叭统一用老师指定的图标（Fluent 立体喇叭）
    CW.spkSvg = '<img src="' + CW.spkImg + '" style="width:1.2em;height:1.2em;vertical-align:-.25em" alt="">';
    CW.spkWatch = root => {
        const E = /\uD83D\uDD0A\uFE0F?/;
        const fix = r => { const w = document.createTreeWalker(r, NodeFilter.SHOW_TEXT, null), a = []; let n; while ((n = w.nextNode())) if (E.test(n.nodeValue)) a.push(n); a.forEach(t => { const p = t.parentNode; if (!p || /^(SCRIPT|STYLE|TEXTAREA|OPTION|TITLE)$/.test(p.nodeName) || p.isContentEditable) return; const f = document.createDocumentFragment(); t.nodeValue.split(/\uD83D\uDD0A\uFE0F?/).forEach((s, i) => { if (i) { const e = document.createElement('span'); e.className = 'cwspk'; e.style.cssText = 'display:inline-flex;align-items:center;pointer-events:none'; e.innerHTML = CW.spkSvg; f.appendChild(e); } if (s) f.appendChild(document.createTextNode(s)); }); p.replaceChild(f, t); }); };
        let busy = false, tm = 0; const run = () => { if (busy) return; busy = true; try { fix(root); } finally { busy = false; } };
        run(); new MutationObserver(() => { clearTimeout(tm); tm = setTimeout(run, 60); }).observe(root, { childList: true, subtree: true });
    };
    // the loudspeaker symbol looks different on every device (emoji font): pages inside iframes get one drawn picture instead, so it looks the same everywhere
    CW.spkScript = '<script>' + "(function(){var E='\\uD83D\\uDD0A',S='<svg viewBox=\"0 0 48 48\" width=\"1.15em\" height=\"1.15em\" style=\"vertical-align:-.2em\"><path d=\"M6 18h8l10-8v28l-10-8H6z\" fill=\"#9aa0a6\"/><path d=\"M30 17a9 9 0 0 1 0 14M35.5 12a16 16 0 0 1 0 24\" stroke=\"#3b82e6\" stroke-width=\"3.6\" fill=\"none\" stroke-linecap=\"round\"/></svg>';function sp(){var e=document.createElement('span');e.className='cwspk';e.style.cssText='display:inline-flex;align-items:center;pointer-events:none';e.innerHTML=S;return e;}function fix(){var r=document.body;if(!r)return;var w=document.createTreeWalker(r,NodeFilter.SHOW_TEXT,null),a=[],n;while((n=w.nextNode()))if(n.nodeValue.indexOf(E)>=0)a.push(n);a.forEach(function(t){var p=t.parentNode;if(!p||/^(SCRIPT|STYLE|TEXTAREA|OPTION)$/.test(p.nodeName))return;var f=document.createDocumentFragment();t.nodeValue.split(E).forEach(function(s,i){if(i)f.appendChild(sp());if(s)f.appendChild(document.createTextNode(s));});p.replaceChild(f,t);});}var busy=false;function run(){if(busy)return;busy=true;try{fix();}finally{busy=false;}}document.addEventListener('DOMContentLoaded',function(){run();new MutationObserver(run).observe(document.documentElement,{childList:true,subtree:true,characterData:true});});window.addEventListener('load',run);})();" + '</scr' + 'ipt>';
    // the fonts of the page (embedded @font-face rules): an iframe with srcdoc does not inherit them, so they are copied into it
    CW.fontCss = () => {
        if (CW._fc) return CW._fc;
        let t = ''; try { Array.from(document.styleSheets).forEach(ss => { let rs; try { rs = ss.cssRules; } catch (e) { return; } Array.from(rs || []).forEach(r => { if (r.type === 5 || (window.CSSFontFaceRule && r instanceof CSSFontFaceRule)) t += r.cssText + '\n'; }); }); } catch (e) { /* none */ }
        if (t) CW._fc = '<style>' + t + '</style>'; return CW._fc || '';
    };
    BUILD.html = function (el, o, ctx) {
        if (ctx.mode === 'editor' || ctx.mode === 'thumb') { el.style.cssText += ';background:#ddd;display:grid;place-items:center;font:700 16px sans-serif;color:#666;'; el.textContent = '网页内容'; return; }
        const f = document.createElement('iframe');
        const hm = /window\.__MODE=("[a-z]+")/.exec(o.html || '');
        if (hm) el.dataset.hmode = hm[1].replace(/"/g, '');             // assistant page (flash / dialog / quiz): its clicks can be mirrored to the students
        const BR = "<script>(function(){\nvar ROLE='',MODE='',cnt=0,seed=1,applying=false,down=null,lastT=0,locked=false;\nvar FLOW=false;function sync(){MODE=window.__MODE||'';FLOW=MODE==='flash'||MODE==='sflash'||MODE==='dialog';}\nMath.random=function(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};\nfunction pth(el){var p=[];while(el&&el!==document.body&&el.parentNode){p.unshift(Array.prototype.indexOf.call(el.parentNode.children,el));el=el.parentNode;}return p.join('.');}\nfunction at(s){var el=document.body;if(!s)return el;var a=s.split('.');for(var i=0;i<a.length&&el;i++)el=el.children[+a[i]];return el;}\nfunction send(m){m.cwb=1;try{parent.postMessage(m,'*');}catch(e){}}\nfunction rel(el,e){var r=el.getBoundingClientRect();return[(e.clientX-r.left)/(r.width||1),(e.clientY-r.top)/(r.height||1)];}\nfunction css(t){var s=document.createElement('style');s.textContent=t;document.head.appendChild(s);}\ndocument.addEventListener('click',function(e){\n if(applying)return;var t=e.target;\n if(MODE==='quiz'){\n  var op=t.closest&&t.closest('.op'),rv=t.closest&&t.closest('.rv');\n  if(ROLE==='student'){\n   if(rv){e.stopPropagation();e.preventDefault();return;}\n   if(op){e.stopPropagation();e.preventDefault();if(locked)return;var card=op.closest('.qc'),qi=+card.dataset.q,oi=+op.dataset.o;\n    Array.prototype.forEach.call(card.querySelectorAll('.op'),function(x){x.classList.remove('mine');});op.classList.add('mine');send({k:'ans',q:qi,o:oi});}\n   return;}\n  if(ROLE==='teacher'&&rv)send({k:'rev'});\n  return;}\n if(ROLE!=='teacher')return;\n if(t.closest&&t.closest('[data-own]'))return;   /* this part of the page shares its own state (cwState) */\n var nxb=t.closest&&t.closest('[data-a=next]'),atEnd=false;if(nxb){var mm=(document.body.innerText||'').match(/(\\d+)\\s*\\/\\s*(\\d+)/);atEnd=!!(mm&&+mm[1]>=+mm[2]);}\n cnt++;seed=cnt*7919+13;send({k:'ev',e:{t:'c',p:pth(t),s:seed}});var n=t.closest&&t.closest('[data-a]');if(n&&!(atEnd&&n.getAttribute('data-a')==='next'))send({k:'nav',a:n.getAttribute('data-a')});},true);\ndocument.addEventListener('change',function(e){if(ROLE!=='teacher'||applying||MODE==='quiz')return;var t=e.target;cnt++;seed=cnt*7919+13;send({k:'ev',e:{t:'g',p:pth(t),v:t.type==='checkbox'?t.checked:t.value,s:seed}});},true);\ndocument.addEventListener('pointerdown',function(e){if(ROLE!=='teacher'||applying||MODE==='quiz')return;var sv=e.target.closest&&e.target.closest('svg');if(!sv)return;down=sv;var r=rel(sv,e);send({k:'ev',e:{t:'d',p:pth(sv),x:r[0],y:r[1]}});},true);\ndocument.addEventListener('pointermove',function(e){if(ROLE!=='teacher'||applying||!down)return;var n=Date.now();if(n-lastT<60)return;lastT=n;var r=rel(down,e);send({k:'ev',e:{t:'m',p:pth(down),x:r[0],y:r[1]}});},true);\nfunction up(e){if(ROLE!=='teacher'||applying||!down)return;var r=rel(down,e);send({k:'ev',e:{t:'u',p:pth(down),x:r[0],y:r[1]}});down=null;}\ndocument.addEventListener('pointerup',up,true);document.addEventListener('pointercancel',up,true);\nvar scT=0;document.addEventListener('scroll',function(e){if(ROLE!=='teacher'||applying)return;var t=e.target;if(!t||!t.classList||!(t.classList.contains('dl')||t.classList.contains('qd')))return;clearTimeout(scT);scT=setTimeout(function(){var m=t.scrollHeight-t.clientHeight;send({k:'ev',e:{t:'s',p:pth(t),y:m>0?+(t.scrollTop/m).toFixed(4):0}});},120);},true);   /* the teacher scrolls the text / questions: students and the shared window follow */\ndocument.addEventListener('keydown',function(e){if(ROLE==='student'||ROLE==='mirror'){e.stopImmediatePropagation();e.preventDefault();}},true);   /* students must not move the cards with the keyboard */\nwindow.cwState=function(d){if(ROLE==='teacher'&&!applying)send({k:'ev',e:{t:'x',d:d}});};\nwindow.cwReport=function(key,val){if(ROLE==='student'||ROLE==='teacher')send({k:'rep',key:key,val:val});};\nfunction run(ev){if(ev.t==='x'){window.dispatchEvent(new CustomEvent('cwx',{detail:ev.d}));return;}var el=at(ev.p);if(!el)return;\n if(ev.t==='c'){seed=ev.s;el.dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true,view:window}));}\n else if(ev.t==='g'){if(el.type==='checkbox')el.checked=!!ev.v;else el.value=ev.v;seed=ev.s;el.dispatchEvent(new Event('change',{bubbles:true}));}\n else if(ev.t==='s'){el.scrollTo({top:ev.y*Math.max(0,el.scrollHeight-el.clientHeight),behavior:'smooth'});}\n else{if(ROLE!=='mirror')return;   /* pen strokes are only repeated on the shared (Meet) window; real students write for themselves */\n  var r=el.getBoundingClientRect(),o={bubbles:true,cancelable:true,pointerId:1,isPrimary:true,pointerType:'mouse',clientX:r.left+ev.x*r.width,clientY:r.top+ev.y*r.height,buttons:ev.t==='u'?0:1};\n  el.dispatchEvent(new PointerEvent(ev.t==='d'?'pointerdown':ev.t==='m'?'pointermove':'pointerup',o));}}\nfunction reveal(data){locked=true;applying=true;try{\n Array.prototype.forEach.call(document.querySelectorAll('.qc'),function(card,qi){\n  if(card.dataset.shown!=='1'){var chosen=card.querySelector('.op.mine'),b=chosen||card.querySelector('.rv');if(chosen)chosen.classList.remove('mine');if(b)b.dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true,view:window}));}\n  var d=data&&data[qi+1];if(!d)return;\n  Array.prototype.forEach.call(card.querySelectorAll('.op'),function(op,oi){var L=String.fromCharCode(65+oi),old=op.querySelector('.cwav');if(old)old.remove();\n   var urls=(d.opts&&d.opts[L])||[],right=d.right===L&&d.n;if(!urls.length&&!right)return;\n   var box=document.createElement('span');box.className='cwav';urls.forEach(function(u){var im=document.createElement('img');im.src=u;box.appendChild(im);});\n   if(right){var p=document.createElement('b');p.className='cwpct';p.textContent=Math.round(d.ok/d.n*100)+'%';box.appendChild(p);}op.appendChild(box);});});\n }finally{applying=false;}}\nfunction ord(m){var old=document.getElementById('cwOrd');if(old)old.remove();if(!m||!m.list||!m.list.length)return;\n var FR=window.__FRAME,fixed=!!(FR&&FR.ord==='fixed'&&FR.ordP),above=!!(FR&&FR.ord==='above')||fixed;var host=above?document.body:(document.querySelector('.wrap')||document.body);if(getComputedStyle(host).position==='static')host.style.position='relative';\n var d=document.createElement('div');d.id='cwOrd';if(fixed){d.style.left=FR.ordP.x+'%';d.style.top=FR.ordP.y+'%';d.style.transform='translate(-50%,0)';}else if(above){d.style.left=(FR.x+FR.w*((FR.ordX!=null?FR.ordX:72)/100))+'%';d.style.top=FR.y+'%';d.style.transform='translate(-50%,-100%)';}\n function one(x,nx){var s=document.createElement('div');s.className='cwo'+(nx?' nx':'');var im=document.createElement('img');im.src=x.img;var sp=document.createElement('span');sp.textContent=x.name;s.appendChild(im);s.appendChild(sp);return s;}\n m.list.forEach(function(x){d.appendChild(one(x,false));});if(m.nx)d.appendChild(one(m.nx,true));host.appendChild(d);}\nwindow.addEventListener('message',function(e){var m=e.data;if(!m||!m.cwb)return;\n if(m.k==='role'){sync();ROLE=m.role;document.body.dataset.role=ROLE;if(window.__ITEMS&&ROLE==='teacher')send({k:'items',list:window.__ITEMS});\n  css('.op.mine{outline:.7vmin solid #2f6fb0;outline-offset:-.7vmin;background:rgba(47,111,176,.12)}.cwav{margin-left:auto;display:flex;gap:.6vmin;align-items:center}.cwav img{width:5.5vmin;height:5.5vmin;border-radius:0;object-fit:contain;background:none}.cwpct{font:700 3.2vmin sans-serif;color:#2e7d4a;margin-left:1vmin}'\n   +'#cwOrd{position:absolute;left:50%;top:.5%;transform:translateX(-50%);display:flex;gap:3vmin;align-items:flex-start;z-index:9;pointer-events:none;text-align:center}#cwOrd .cwo img{width:6.2vmin;height:6.2vmin;object-fit:contain;display:block;margin:0 auto}#cwOrd .cwo span{display:inline-block;background:#fff;border:.3vmin solid #432B20;border-radius:1.4vmin;padding:0 1.2vmin;font:700 2.1vmin sans-serif;color:#5F2C16}#cwOrd .nx img{animation:cwb 1s ease-in-out infinite}@keyframes cwb{0%,100%{opacity:1}50%{opacity:.2}}');\n  if(ROLE==='student')css('.box:not(.r):not(.qz),.cmp{pointer-events:none !important}');   /* grammar pages: the example box is the teacher's; students only watch */\n  if(ROLE==='student'&&FLOW)css('html,body{pointer-events:none !important}svg,svg *{pointer-events:auto !important}');       /* students cannot flip cards or switch pinyin, only write */\n  if(MODE==='quiz'){var qs=(window.__X&&window.__X.qs)||[];send({k:'quiz',qs:qs.map(function(q){return{n:(q.opts||[]).length,ans:q.ans};})});}}\n else if(m.k==='apply'){applying=true;try{(m.ev||[]).forEach(function(v){try{run(v);}catch(x){}});}finally{applying=false;}}\n else if(m.k==='reveal')reveal(m.data);\n else if(m.k==='deny'){Array.prototype.forEach.call(document.querySelectorAll('.qc[data-q=\"'+m.q+'\"] .op.mine'),function(x){x.classList.remove('mine');});}\n else if(m.k==='ord')ord(m);});\nwindow.addEventListener('load',function(){sync();send({k:'ready'});});\n})();</script>";
        { const FC = CW.fontCss() + '<style>html{-webkit-text-size-adjust:100%;text-size-adjust:100%}</style>' + CW.spkScript,tw = /url\([^)]*\)/.exec((/@font-face\s*\{[^}]*TuffW01-Normal Pinyin[^}]*url\([^}]*\}/.exec(FC) || [''])[0]), src = tw ? String(o.html || '').split("local('UEE-TuffW01-Normal-Pinyin')").join("local('UEE-TuffW01-Normal-Pinyin')," + tw[0].replace(/"/g, "'")) : (o.html || ''); f.srcdoc = (hm ? (/<head[^>]*>/i.test(src) ? src.replace(/<head[^>]*>/i, m => m + FC + BR) : FC + BR + src) : (/<head[^>]*>/i.test(src) ? src.replace(/<head[^>]*>/i, m => m + FC) : FC + src)); }
        f.style.cssText = 'width:100%;height:100%;border:0;background:transparent;';
        if (ctx.mode === 'editor') f.style.pointerEvents = 'none';
        el.append(f);
    };

    BUILD.group = function (el, o, ctx) {
        const gc = document.createElement('div');
        gc.className = 'gc';
        (o.children || []).forEach(c => gc.append(CW.objEl(c, ctx)));
        el.append(gc);
    };


    // ---------------------------------------------------------------- scroll area: auto-height boxes push the content below them
    CW.measureBox = function (el) {
        const tx = el.querySelector(':scope > .tx'); if (!tx) return null;
        const keep = tx.style.cssText;
        tx.style.position = 'relative'; tx.style.inset = 'auto'; tx.style.width = '100%'; tx.style.height = 'auto';
        const hh = tx.offsetHeight;
        tx.style.cssText = keep;
        return hh;
    };
    // returns {pos:Map(id->{y,h}), changed}; write=true stores the result into the model
    CW.relayoutScroll = function (stage, slide, write) {
        const sc = slide.scroll; if (!sc || !stage) return false;
        const objs = (slide.objects || []).filter(o => o.sc).sort((a, b) => a.y - b.y);
        const pos = new Map(objs.map(o => [o.id, { y: o.y, h: o.h }]));
        let changed = false;
        for (const o of objs) {
            if (!o.autoH) continue;
            const el = stage.querySelector('.o[data-id="' + o.id + '"]'); if (!el) continue;
            const m = CW.measureBox(el); if (m == null) continue;
            const p = pos.get(o.id), nh = Math.max(Math.ceil(m), 24), d = nh - p.h;
            if (Math.abs(d) < 1) continue;
            const ob = p.y + p.h;
            objs.forEach(q => { if (q !== o) { const pq = pos.get(q.id); if (pq.y >= ob - 2) pq.y += d; } });
            p.h = nh; changed = true;
        }
        if (!changed) return false;
        let bottom = 0;
        objs.forEach(o => {
            const p = pos.get(o.id); bottom = Math.max(bottom, p.y + p.h);
            if (write) { o.y = +p.y.toFixed(1); o.h = +p.h.toFixed(1); }
            const el = stage.querySelector('.o[data-id="' + o.id + '"]');
            if (el) { el.style.top = (stage._scwin ? p.y - sc.y : p.y) + 'px'; el.style.height = p.h + 'px'; }
        });
        if (stage._scwin) stage._scwin.firstChild.style.height = Math.max(sc.h, bottom - sc.y + 24) + 'px';
        return true;
    };
    // ---------------------------------------------------------------- slide stage
    CW.layoutOf = function (project, slide) {
        return slide.layout && project.layouts ? project.layouts[slide.layout] : null;
    };
    CW.makeStage = function (project, slide, ctx) {
        ctx = Object.assign({ mode: 'player' }, ctx || {});
        const W = project.meta.W, H = project.meta.H;
        const st = document.createElement('div');
        st.className = 'cw-stage';
        if (ctx.overlay) st.style.background = 'transparent';
        st.style.width = W + 'px'; st.style.height = H + 'px';
        const lay = CW.layoutOf(project, slide);
        const bg = slide.bg || (lay && lay.bg) || null;
        const bgEl = document.createElement('div');
        bgEl.className = 'cw-bg';
        if (bg) {
            if (bg.color) bgEl.style.backgroundColor = bg.color;
            if (bg.img) {
                const b2 = document.createElement('div');
                b2.className = 'cw-bgimg';
                b2.style.backgroundImage = `url("${url(ctx, bg.img)}")`;
                b2.style.backgroundSize = bg.fit === 'cover' ? 'cover' : '100% 100%';
                if (bg.alpha != null && bg.alpha < 1) b2.style.opacity = bg.alpha;
                bgEl.append(b2);
            }
        } else bgEl.style.background = '#fff';
        // 动态背景（meta.bgVideo.src）：只用在套了版式、没自己背景的页；各页用同一个时钟对齐，换页不会从头播
        const bv = project.meta && project.meta.bgVideo;
        if (bv && bv.src && lay && !slide.bg && !ctx.overlay && ctx.mode !== 'editor' && ctx.mode !== 'thumb' && ctx.mode !== 'layout') {
            if (ctx.mode === 'player') { bgEl.style.background = 'transparent'; st.style.background = 'transparent'; bgEl.dataset.bgv = url(ctx, bv.src); }          // 播放器里：整课只有一个视频（player.js 里），换页不会重新载入、不闪
            else {
            const v = document.createElement('video');
            v.src = url(ctx, bv.src); v.muted = true; v.loop = true; v.autoplay = true; v.playsInline = true; v.controls = false; v.preload = 'auto';
            v.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%;object-fit:fill;pointer-events:none;';
            v.addEventListener('loadedmetadata', () => { try { v.currentTime = (Date.now() / 1000) % (v.duration || 12); } catch (e) { /* ignore */ } v.play().catch(() => {}); });
            bgEl.append(v);
            }
        }
        if (!ctx.overlay) st.append(bgEl);
        if (lay && !(ctx.mode === 'layout') && !ctx.overlay) (lay.objects || []).forEach(o => st.append(CW.objEl(o, Object.assign({}, ctx, { decor: true }))));
        const sc = slide.scroll;
        const useWin = sc && ctx.mode !== 'editor' && ctx.mode !== 'layout';
        let win = null, cont = null, bottom = 0;
        const mkWin = () => {
            win = document.createElement('div'); win.className = 'cw-scwin' + (sc.snap ? ' snap' : '');
            Object.assign(win.style, { left: sc.x + 'px', top: sc.y + 'px', width: sc.w + 'px', height: sc.h + 'px' });
            if (sc.radius) win.style.borderRadius = sc.radius + 'px';
            cont = document.createElement('div'); cont.className = 'cw-sccont'; win.append(cont); st.append(win);
        };
        (ctx.noObjects ? [] : (slide.objects || [])).forEach(o => {
            if (sc && o.sc) bottom = Math.max(bottom, o.y + o.h);
            if (useWin && o.sc) {
                if (!win) mkWin();
                const el = CW.objEl(o, ctx);
                el.style.left = (o.x - sc.x) + 'px'; el.style.top = (o.y - sc.y) + 'px';
                cont.append(el);
            } else st.append(CW.objEl(o, ctx));
        });
        if (useWin && !ctx.noObjects) {
            if (!win) mkWin();
            cont.style.height = Math.max(sc.h, bottom - sc.y + 24) + 'px';
            st._scwin = win;
        } else if (sc && ctx.mode === 'editor' && !ctx.noObjects) {
            const fr = document.createElement('div'); fr.className = 'cw-scframe';
            Object.assign(fr.style, { left: sc.x + 'px', top: sc.y + 'px', width: sc.w + 'px', height: sc.h + 'px' });
            st.append(fr);
            if (bottom + 24 > H) { st.style.height = (bottom + 24) + 'px'; st.style.background = '#b9b1a4'; bgEl.style.bottom = 'auto'; bgEl.style.height = H + 'px'; }
        }
        return st;
    };
})();
