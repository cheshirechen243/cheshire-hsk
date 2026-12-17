/* 课件解锁：课件内容（lesson.enc）是密文，要登录、并且是班级学生（或老师）才拿得到钥匙。
   钥匙放在 Firestore 的 courseKeys/<课号>：老师第一次打开某一课时，由老师的浏览器自动放进去。 */
(function () {
    var ID = 'III-01', V = '1797498450506', SCRIPTS = ["core.js?v=1797498450506","anim.js?v=1797498450506","player.js?v=1797498450506","presenter.js?v=1797498450506"];
    var CK = 'cwk_' + ID;
    function say(html) {
        var d = document.getElementById('cw-unlock');
        if (!d) { d = document.createElement('div'); d.id = 'cw-unlock'; d.style.cssText = 'position:fixed;inset:0;display:grid;place-items:center;background:#f4eee4;z-index:99999;font:700 22px "Microsoft YaHei",sans-serif;color:#5F2C16;text-align:center;padding:2rem'; document.body.appendChild(d); }
        d.innerHTML = '<div>' + html + '</div>';
    }
    var b64 = function (s) { var r = atob(s), a = new Uint8Array(r.length); for (var i = 0; i < r.length; i++) a[i] = r.charCodeAt(i); return a; };
    var b64s = function (a) { var s = ''; for (var i = 0; i < a.length; i++) s += String.fromCharCode(a[i]); return btoa(s); };
    function loadScript(src, ordered) { return new Promise(function (res, rej) { var s = document.createElement('script'); s.src = src; s.async = false; s.onload = res; s.onerror = function () { rej(new Error('load ' + src)); }; document.head.appendChild(s); }); }
    async function tryDecrypt(keyBytes) {
        var buf = new Uint8Array(await (await fetch('lesson.enc?v=' + V)).arrayBuffer());
        var key = await crypto.subtle.importKey('raw', keyBytes, 'AES-GCM', false, ['decrypt']);
        var pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: buf.subarray(0, 12) }, key, buf.subarray(12));
        var out = await new Response(new Blob([pt]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();     // compressed before it was locked
        return new TextDecoder().decode(out);
    }
    async function firebaseReady() {
        function load(src) { return new Promise(function (res, rej) { var s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = function () { rej(new Error('load ' + src)); }; document.head.appendChild(s); }); }
        if (!window.HSK_CONFIG) await load('../../js/config.js');
        var C = window.HSK_CONFIG; if (!C || !C.firebase) throw new Error('no firebase');
        var base = 'https://www.gstatic.com/firebasejs/10.12.2/';
        if (!window.firebase) { await load(base + 'firebase-app-compat.js'); await Promise.all([load(base + 'firebase-auth-compat.js'), load(base + 'firebase-firestore-compat.js')]); }
        if (!firebase.apps.length) firebase.initializeApp(C.firebase);
        await new Promise(function (r) { var u = firebase.auth().onAuthStateChanged(function () { u(); r(); }); });
        return C;
    }
    async function masterKey() {        // teacher only: HMAC(master, id)
        var m = localStorage.getItem('cw_master');
        if (!m) { m = prompt('第一次在这台电脑上打开加密课件：请粘贴「课件主密钥」（助手 → 发布 · 预热 里可以复制）'); if (!m) return null; m = m.trim(); }
        var hex = m.match(/../g).map(function (x) { return parseInt(x, 16); });
        var k = await crypto.subtle.importKey('raw', new Uint8Array(hex), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
        var sig = new Uint8Array(await crypto.subtle.sign('HMAC', k, new TextEncoder().encode('cw-course:' + ID)));
        localStorage.setItem('cw_master', m); return sig;
    }
    async function getKey() {
        var c = localStorage.getItem('cw_master') ? localStorage.getItem(CK) : null; if (c) {          /* 只有老师的电脑记住钥匙；学生每次向数据库要（删掉名单或下课后就打不开了） */try { var text = await tryDecrypt(b64(c)); return { text: text, key: c }; } catch (e) { localStorage.removeItem(CK); } }
        say('正在验证身份… · Đang xác thực…');
        var C = await firebaseReady(), user = firebase.auth().currentUser;
        if (!user) { say('请先登录课程网站，再回来打开课件<br><small>Hãy đăng nhập trang web trước</small><br><br><a href="../../index.html" style="color:#B8501C">去登录 · Đăng nhập</a>'); throw new Error('not signed in'); }
        var db = firebase.firestore(), ref = db.collection('courseKeys').doc(ID), snap = null;
        try { snap = await ref.get(); } catch (e) { /* maybe not allowed */ }
        var isTeacher = (C.teacherEmails || []).map(function (x) { return String(x).toLowerCase(); }).indexOf(String(user.email || '').toLowerCase()) >= 0;
        if ((!snap || !snap.exists || !snap.data().k) && isTeacher) {
            var kb = await masterKey(); if (kb) { var text0 = await tryDecrypt(kb); await ref.set({ k: b64s(kb), at: Date.now() }, { merge: true }); localStorage.setItem(CK, b64s(kb)); return { text: text0, key: b64s(kb) }; }
        }
        if (!snap || !snap.exists || !snap.data().k) { say('整课课件只在上课时开放，课后请到网站“课程”里看总结<br><small>Bài giảng chỉ mở trong giờ học. Sau giờ học, em xem phần tổng kết ở mục “Khóa học”.</small><br><br><a href="../../index.html?tab=live" style="color:#B8501C">去课程 · Khóa học</a>'); throw new Error('no key'); }
        var k = snap.data().k, text = await tryDecrypt(b64(k)); localStorage.setItem(CK, k); return { text: text, key: k };
    }
    (async function () {
        try {
            var r = await getKey();
            var s = document.createElement('script'); s.textContent = r.text; document.head.appendChild(s);       // window.LESSON_PROJECT = …
            var d = document.getElementById('cw-unlock'); if (d) d.remove();
            for (var i = 0; i < SCRIPTS.length; i++) await loadScript(SCRIPTS[i]);
        } catch (e) { console.warn('unlock', e); if (!document.getElementById('cw-unlock')) say('课件打不开，请刷新重试 · Không mở được, hãy tải lại trang<br><small>' + String(e.message || e) + '</small>'); }
    })();
})();
