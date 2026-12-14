(function () {
  const { $, $$, show } = ZZ;
  const C = ZZ.config;
  const STATES = ["#st-setup", "#st-signin", "#st-loading", "#st-denied", "#st-data"];
  let data = null, filter = "all";

  function go(id) {
    STATES.forEach((s) => show(s, s === id));
    show("#list-card", id === "#st-data");
    if (id !== "#st-data") show("#proxy-card", false);
  }
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  $("#a-deadline").textContent = `回覆截止：${ZZ.fmtMD(C.DEADLINE)}`;

  // ---------- 載入統計 ----------
  async function load(quiet) {
    if (!quiet) go("#st-loading");
    try {
      const res = await ZZ.api("admin");
      data = res;
      $("#who-email").textContent = res.user.email;
      $("#a-deadline").textContent = `回覆截止：${ZZ.fmtMD(res.deadline)}${res.closed ? "（已截止，親友無法再修改；代填仍可使用）" : ""}`;
      const t = res.totals;
      $("#s-total").textContent = t.total;
      $("#s-adults").textContent = t.adults;
      $("#s-kids").textContent = t.kids;
      $("#s-meat").textContent = t.meat;
      $("#s-veg").textContent = t.veg;
      $("#s-chairs").textContent = t.highChairs;
      $("#s-resp").textContent = t.responses;
      $("#s-groups").textContent = t.attendingGroups;
      $("#s-declined").textContent = t.declined;
      $("#sheet-link").href = res.sheetUrl;
      renderList();
      go("#st-data");
    } catch (e) {
      if (!ZZ.token) return;
      $("#denied-msg").textContent = e.message;
      go("#st-denied");
    }
  }

  function renderList() {
    const rows = data.rows.filter((r) =>
      filter === "all" ? true :
      filter === "yes" ? r.attending :
      filter === "no" ? !r.attending :
      filter === "veg" ? r.attending && r.veg > 0 :
      filter === "msg" ? !!r.message :
      filter === "proxy" ? r.proxy : true);
    $("#rlist").innerHTML = rows.length ? rows.map((r) => {
      const chips = r.attending
        ? [`<span class="chip">大人 ${r.adults}</span>`,
           `<span class="chip y">葷 ${r.meat}・素 ${r.veg}</span>`,
           r.kids ? `<span class="chip l">小孩 ${r.kids}${r.highChairs ? `・椅 ${r.highChairs}` : ""}</span>` : ""].join("")
        : `<span class="chip no">不克出席</span>`;
      return `<div class="ritem">
        <div class="top"><span class="nm">${esc(r.name)}${r.proxy ? ' <span class="tag">代填</span>' : ""}</span><span class="tm">${esc(ZZ.fmtDateTime(r.updatedAt))}</span></div>
        <div class="em">${r.proxy ? "主辦人代填" : esc(r.email)}</div>
        <div class="chips">${chips}</div>
        ${r.message ? `<div class="m">${esc(r.message)}</div>` : ""}
        <div class="row-actions">
          <button type="button" class="linkish" data-edit="${esc(r.key)}">編輯</button>
          <button type="button" class="linkish danger" data-del="${esc(r.key)}">刪除</button>
        </div>
      </div>`;
    }).join("") : `<p class="notice">沒有符合的回覆</p>`;
  }

  // ---------- 代填表單 ----------
  const P = { key: "", attending: null, adults: 1, veg: 0, kids: 0, highChairs: 0 };
  const LIM = { adults: [1, 20], veg: [0, () => P.adults], kids: [0, 20], highChairs: [0, () => P.kids] };

  function renderP() {
    P.adults = Math.max(1, Math.min(20, P.adults));
    P.veg = Math.max(0, Math.min(P.adults, P.veg));
    P.kids = Math.max(0, Math.min(20, P.kids));
    P.highChairs = Math.max(0, Math.min(P.kids, P.highChairs));
    $$("#p-form .stepper").forEach((s) => {
      const k = s.dataset.k, [mn, mxR] = LIM[k], mx = typeof mxR === "function" ? mxR() : mxR;
      s.querySelector("output").textContent = P[k];
      s.querySelector('[data-d="-1"]').disabled = P[k] <= mn;
      s.querySelector('[data-d="1"]').disabled = P[k] >= mx;
    });
    $("#p-meat").textContent = P.adults - P.veg;
    show("#p-row-chairs", P.kids > 0);
    $("#p-yes").checked = P.attending === true;
    $("#p-no").checked = P.attending === false;
    show("#p-counts", P.attending === true);
  }

  function openForm(r) {
    Object.assign(P, r
      ? { key: r.key, attending: r.attending, adults: r.attending ? r.adults : 1, veg: r.veg, kids: r.kids, highChairs: r.highChairs }
      : { key: "", attending: true, adults: 1, veg: 0, kids: 0, highChairs: 0 });
    $("#p-title").textContent = r ? (r.proxy ? "編輯代填回覆" : `編輯 ${r.name} 的回覆`) : "代填回覆";
    $("#p-name").value = r ? r.name : "";
    $("#p-msg").value = r ? r.message : "";
    $("#p-err").textContent = "";
    renderP();
    show("#proxy-card", true);
    $("#proxy-card").scrollIntoView({ behavior: "smooth", block: "start" });
  }

  $("#add-btn").addEventListener("click", () => openForm(null));
  $("#p-cancel").addEventListener("click", () => show("#proxy-card", false));
  $("#p-form").addEventListener("click", (e) => {
    const b = e.target.closest(".stepper button");
    if (!b) return;
    P[b.closest(".stepper").dataset.k] += Number(b.dataset.d);
    renderP();
  });
  $$('input[name="p-att"]').forEach((i) => i.addEventListener("change", () => { P.attending = i.value === "yes"; renderP(); }));

  $("#p-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const err = $("#p-err"); err.textContent = "";
    const name = $("#p-name").value.trim();
    if (!name) { err.textContent = "請填寫稱呼"; return; }
    if (P.attending === null) { err.textContent = "請選擇是否出席"; return; }
    const btn = $("#p-save"); btn.disabled = true; btn.textContent = "儲存中…";
    try {
      await ZZ.api("adminSave", {
        key: P.key, name, attending: P.attending,
        adults: P.adults, veg: P.veg, kids: P.kids, highChairs: P.highChairs,
        message: $("#p-msg").value.trim(),
      });
      show("#proxy-card", false);
      ZZ.toast("已儲存");
      await load(true);
    } catch (ex) {
      err.textContent = ex.message;
    } finally {
      btn.disabled = false; btn.textContent = "儲存";
    }
  });

  $("#rlist").addEventListener("click", async (e) => {
    const ed = e.target.closest("[data-edit]");
    if (ed) { openForm(data.rows.find((r) => r.key === ed.dataset.edit)); return; }
    const del = e.target.closest("[data-del]");
    if (!del) return;
    const r = data.rows.find((x) => x.key === del.dataset.del);
    if (!r || !window.confirm(`確定要刪除「${r.name}」的回覆嗎？刪除後無法復原。`)) return;
    del.disabled = true;
    try { await ZZ.api("adminDelete", { key: r.key }); ZZ.toast("已刪除"); await load(true); }
    catch (ex) { ZZ.toast(ex.message); del.disabled = false; }
  });

  // ---------- 其他 ----------
  $("#filters").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-f]");
    if (!b) return;
    filter = b.dataset.f;
    $$("#filters button").forEach((x) => x.classList.toggle("on", x === b));
    renderList();
  });

  $("#refresh-btn").addEventListener("click", () => load());

  $("#copy-btn").addEventListener("click", async () => {
    const t = data.totals;
    const text = `抓週 ${ZZ.fmtMD(C.EVENT.START)} 人數：大人 ${t.adults} 位（葷 ${t.meat}、素 ${t.veg}），小朋友 ${t.kids} 位` +
      (t.highChairs ? `，需要兒童椅 ${t.highChairs} 張` : "") + `，共 ${t.total} 位。`;
    try { await navigator.clipboard.writeText(text); ZZ.toast("已複製"); }
    catch (e) { window.prompt("請手動複製：", text); }
  });

  ZZ.onSignedIn = () => load();
  ZZ.onSignedOut = () => { data = null; go("#st-signin"); ZZ.renderButton(); };

  if (!ZZ.configured) { go("#st-setup"); return; }
  if (ZZ.loadToken()) load(); else go("#st-signin");
})();
