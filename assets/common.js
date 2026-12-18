// 共用：登入、API 呼叫、日期格式
(function () {
  const C = window.ZZ_CONFIG;
  const TOKEN_KEY = "zz_id_token";
  const WEEK = ["日", "一", "二", "三", "四", "五", "六"];

  const ZZ = {
    config: C,
    configured: !/^REPLACE/.test(C.CLIENT_ID) && !/^REPLACE/.test(C.API_URL),
    token: null,
    onSignedIn: null,   // 由頁面設定
    onSignedOut: null,

    $(sel, root) { return (root || document).querySelector(sel); },
    $$(sel, root) { return Array.from((root || document).querySelectorAll(sel)); },
    show(el, on) { (typeof el === "string" ? ZZ.$(el) : el).hidden = !on; },

    // 以台北時間格式化
    tp(d) {
      const t = new Date(new Date(d).getTime() + 8 * 3600e3);
      return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate(), w: WEEK[t.getUTCDay()], h: t.getUTCHours(), mi: t.getUTCMinutes() };
    },
    fmtMD(d) { const t = ZZ.tp(d); return `${t.m}/${t.d}（${t.w}）`; },
    fmtDateTime(d) {
      if (!d) return "";
      const t = ZZ.tp(d);
      return `${t.m}/${t.d} ${String(t.h).padStart(2, "0")}:${String(t.mi).padStart(2, "0")}`;
    },

    decodeJwt(tok) {
      try {
        const p = tok.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
        return JSON.parse(decodeURIComponent(escape(atob(p))));
      } catch (e) { return null; }
    },

    saveToken(tok) {
      ZZ.token = tok;
      try { sessionStorage.setItem(TOKEN_KEY, tok); } catch (e) {}
    },
    loadToken() {
      let tok = null;
      try { tok = sessionStorage.getItem(TOKEN_KEY); } catch (e) {}
      const p = tok && ZZ.decodeJwt(tok);
      if (p && p.exp * 1000 > Date.now() + 60e3) { ZZ.token = tok; return p; }
      return null;
    },
    signOut() {
      ZZ.token = null;
      try { sessionStorage.removeItem(TOKEN_KEY); } catch (e) {}
      if (window.google && google.accounts) google.accounts.id.disableAutoSelect();
      ZZ.onSignedOut && ZZ.onSignedOut();
    },

    async api(action, data) {
      if (!ZZ.token) throw new Error("請先登入");
      const p = ZZ.decodeJwt(ZZ.token);
      if (!p || p.exp * 1000 < Date.now() + 30e3) {
        ZZ.signOut();
        throw new Error("登入已過期，請重新登入");
      }
      let res;
      try {
        // 不設 Content-Type → text/plain，避免 CORS 預檢
        res = await fetch(C.API_URL, { method: "POST", body: JSON.stringify({ action, idToken: ZZ.token, data }) });
      } catch (e) {
        throw new Error("連線失敗，請檢查網路後再試一次");
      }
      let json;
      try { json = await res.json(); } catch (e) { throw new Error("伺服器回應異常，請稍後再試"); }
      if (!json.ok) {
        if (/登入/.test(json.error || "")) ZZ.signOut();
        throw new Error(json.error || "發生錯誤");
      }
      return json;
    },

    // GIS 載入完成
    onGsiLoad() {
      if (!ZZ.configured || !window.google || !google.accounts) return;
      google.accounts.id.initialize({
        client_id: C.CLIENT_ID,
        callback: (r) => { ZZ.saveToken(r.credential); ZZ.onSignedIn && ZZ.onSignedIn(ZZ.decodeJwt(r.credential)); },
        auto_select: true,
        cancel_on_tap_outside: true,
        context: "signin",
        ux_mode: "popup",
        itp_support: true,
      });
      ZZ.renderButton();
      ZZ._gsiReady = true;
      if (!ZZ.token && !ZZ.inApp) google.accounts.id.prompt();
    },
    // App 內建瀏覽器（LINE、FB、IG…）不允許 Google 登入
    inApp: (function () {
      const ua = navigator.userAgent || "";
      return /\bLine\/|FBAN|FBAV|FB_IAB|Instagram|Messenger|MicroMessenger|KAKAOTALK|Threads|; wv\)/i.test(ua) ||
        (/iPhone|iPad|iPod/.test(ua) && !/Safari\//.test(ua));
    })(),
    showInAppNote() {
      const note = document.getElementById("inapp-note");
      if (!note) return false;
      const ios = /iPhone|iPad|iPod/.test(navigator.userAgent);
      const url = location.origin + location.pathname;
      document.getElementById("inapp-how").textContent = ios
        ? "目前是 App 內建的瀏覽器，Google 不允許在這裡登入。請點畫面上的「⋯」或分享圖示，選「在 Safari 開啟」；或複製下面的網址，貼到 Safari。"
        : "目前是 App 內建的瀏覽器，Google 不允許在這裡登入。請點右上角「⋮」，選「用瀏覽器開啟」；或複製下面的網址，貼到 Chrome。";
      const input = document.getElementById("inapp-url");
      input.value = url;
      document.getElementById("inapp-copy-btn").onclick = async () => {
        try { await navigator.clipboard.writeText(url); ZZ.toast("已複製網址"); }
        catch (e) { input.focus(); input.select(); document.execCommand && document.execCommand("copy"); ZZ.toast("已複製網址"); }
      };
      note.hidden = false;
      return true;
    },
    renderButton() {
      const el = document.getElementById("gsi-btn");
      if (ZZ.inApp && ZZ.showInAppNote()) { if (el) el.hidden = true; return; }
      if (!el || !window.google || !google.accounts) return;
      el.innerHTML = "";
      google.accounts.id.renderButton(el, {
        type: "standard", theme: "filled_blue", size: "large", shape: "pill",
        text: "continue_with", locale: "zh-TW",
        width: Math.min(320, el.clientWidth || 320),
      });
    },

    toast(msg) {
      const t = document.createElement("div");
      t.className = "toast"; t.textContent = msg;
      document.body.appendChild(t);
      setTimeout(() => t.remove(), 2200);
    },
  };

  document.addEventListener("click", (e) => {
    if (e.target.closest("[data-signout]")) ZZ.signOut();
  });

  window.ZZ = ZZ;
  if (ZZ.inApp && ZZ.showInAppNote()) { const b = document.getElementById("gsi-btn"); if (b) b.hidden = true; }
})();
