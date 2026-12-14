(function () {
  const { $, $$, show } = ZZ;
  const C = ZZ.config;
  const STATES = ["#st-setup", "#st-signin", "#st-loading", "#st-form", "#st-done", "#st-closed"];
  const state = { adults: 1, veg: 0, kids: 0, highChairs: 0, attending: null };
  let closed = Date.now() > new Date(C.DEADLINE).getTime();
  let current = null; // 目前已存的回覆

  function go(id) { STATES.forEach((s) => show(s, s === id)); }

  // ---------- 活動資訊 ----------
  function renderEvent() {
    const ev = C.EVENT, t = ZZ.tp(ev.START), p2 = (n) => String(n).padStart(2, "0");
    const when = $("#ev-when");
    when.textContent = "";
    [`${t.y}/${p2(t.m)}/${p2(t.d)}（${t.w}）`, `${p2(t.h)}:${p2(t.mi)}`]
      .forEach((s, i) => { if (i) when.appendChild(document.createElement("i")); when.appendChild(document.createTextNode(s)); });
    $("#ev-addr").textContent = [ev.VENUE_NAME, ev.VENUE_ADDRESS].filter(Boolean).join("：") || "查看地圖";
    $("#ev-addr").href = ev.MAP_URL;
    $("#ev-map").href = ev.MAP_URL;

    const days = Math.ceil((new Date(ev.START) - Date.now()) / 86400e3);
    const cd = $("#countdown");
    if (days > 1) { cd.innerHTML = `距離抓週還有<b>${days}</b>天`; show(cd, true); }
    else if (days === 1) { cd.textContent = "就是明天了！"; show(cd, true); }
    else if (days === 0) { cd.textContent = "就是今天！等你來 🎉"; show(cd, true); }

    renderDeadline();
  }
  function renderDeadline() {
    $("#deadline-text").textContent = closed
      ? `報名已於 ${ZZ.fmtMD(C.DEADLINE)} 截止`
      : `請在 ${ZZ.fmtMD(C.DEADLINE)} 前回覆，截止前都可以修改`;
  }

  // ---------- 表單 ----------
  function clamp() {
    state.adults = Math.max(1, Math.min(20, state.adults));
    state.veg = Math.max(0, Math.min(state.adults, state.veg));
    state.kids = Math.max(0, Math.min(20, state.kids));
    state.highChairs = Math.max(0, Math.min(state.kids, state.highChairs));
  }
  const LIMITS = { adults: [1, 20], veg: [0, () => state.adults], kids: [0, 20], highChairs: [0, () => state.kids] };
  function renderCounts() {
    clamp();
    $$(".stepper").forEach((s) => {
      const k = s.dataset.k, [mn, mxR] = LIMITS[k], mx = typeof mxR === "function" ? mxR() : mxR;
      s.querySelector("output").textContent = state[k];
      s.querySelector('[data-d="-1"]').disabled = state[k] <= mn;
      s.querySelector('[data-d="1"]').disabled = state[k] >= mx;
    });
    $("#meat-val").textContent = state.adults - state.veg;
    show("#row-chairs", state.kids > 0);
  }
  function renderAttending() {
    $("#att-yes").checked = state.attending === true;
    $("#att-no").checked = state.attending === false;
    show("#att-fields", state.attending === true);
    show("#msg-field", state.attending !== null);
    $("#submit-btn").disabled = state.attending === null;
  }

  function fillForm(user) {
    const r = current;
    $("#who-email").textContent = user.email;
    $("#f-name").value = r ? r.name : (user.name || "");
    $("#f-msg").value = r ? r.message : "";
    if (r) {
      state.attending = r.attending;
      if (r.attending) Object.assign(state, { adults: r.adults, veg: r.veg, kids: r.kids, highChairs: r.highChairs });
    } else {
      Object.assign(state, { attending: null, adults: 1, veg: 0, kids: 0, highChairs: 0 });
    }
    $("#form-err").textContent = "";
    $("#submit-btn").textContent = r ? "更新回覆" : "送出回覆";
    renderCounts(); renderAttending();
  }

  function renderDone() {
    const r = current;
    const name = r.name || "你";
    const chips = [];
    if (r.attending) {
      $("#done-emoji").textContent = "🎉";
      $("#done-title").textContent = `謝謝 ${name}，等你來！`;
      chips.push(`<span class="chip">大人 ${r.adults} 位</span>`);
      chips.push(`<span class="chip y">葷 ${r.meat}・素 ${r.veg}</span>`);
      if (r.kids) chips.push(`<span class="chip l">小朋友 ${r.kids} 位${r.highChairs ? `・兒童椅 ${r.highChairs}` : ""}</span>`);
    } else {
      $("#done-emoji").textContent = "💌";
      $("#done-title").textContent = `謝謝 ${name} 的祝福！`;
      chips.push(`<span class="chip l">這次不克出席</span>`);
    }
    $("#done-summary").innerHTML = chips.join("");
    $("#done-msg").textContent = r.message ? `「${r.message}」` : "";
    show("#edit-btn", !closed);
    show("#done-closed", closed);
    go("#st-done");
  }

  // ---------- 流程 ----------
  async function afterSignIn(user) {
    go("#st-loading");
    try {
      const res = await ZZ.api("get");
      closed = res.closed; C.DEADLINE = res.deadline || C.DEADLINE; renderDeadline();
      current = res.response;
      if (current) renderDone();
      else if (closed) go("#st-closed");
      else { fillForm({ email: res.user.email, name: res.user.name || user.name }); go("#st-form"); }
    } catch (e) {
      if (!ZZ.token) return; // 已被登出
      go("#st-form"); fillForm({ email: user.email, name: user.name });
      $("#form-err").textContent = e.message;
    }
  }

  ZZ.onSignedIn = afterSignIn;
  ZZ.onSignedOut = () => { current = null; go("#st-signin"); ZZ.renderButton(); };

  $("#st-form").addEventListener("click", (e) => {
    const b = e.target.closest(".stepper button");
    if (!b) return;
    const k = b.closest(".stepper").dataset.k;
    state[k] += Number(b.dataset.d);
    renderCounts();
  });
  $$('input[name="attending"]').forEach((i) => i.addEventListener("change", () => {
    state.attending = i.value === "yes"; renderAttending(); $("#form-err").textContent = "";
  }));

  $("#st-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const err = $("#form-err"); err.textContent = "";
    const name = $("#f-name").value.trim();
    if (!name) { err.textContent = "請填寫你的稱呼"; $("#f-name").focus(); return; }
    if (state.attending === null) { err.textContent = "請選擇是否出席"; return; }
    const btn = $("#submit-btn"), label = btn.textContent;
    btn.disabled = true; btn.textContent = "送出中…";
    try {
      const res = await ZZ.api("submit", {
        name, attending: state.attending,
        adults: state.adults, veg: state.veg, kids: state.kids, highChairs: state.highChairs,
        message: $("#f-msg").value.trim(),
      });
      current = res.response;
      renderDone();
      $("#rsvp").scrollIntoView({ behavior: "smooth", block: "start" });
    } catch (ex) {
      err.textContent = ex.message;
    } finally {
      btn.disabled = false; btn.textContent = label;
    }
  });

  $("#edit-btn").addEventListener("click", () => {
    const p = ZZ.decodeJwt(ZZ.token) || {};
    fillForm({ email: p.email || "", name: p.name || "" });
    go("#st-form");
  });

  // ---------- 啟動 ----------
  renderEvent();
  if (!ZZ.configured) { go("#st-setup"); return; }
  const saved = ZZ.loadToken();
  if (saved) afterSignIn(saved);
  else go("#st-signin");
})();
