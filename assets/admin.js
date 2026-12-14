(function () {
  const { $, $$, show } = ZZ;
  const C = ZZ.config;
  const STATES = ["#st-setup", "#st-signin", "#st-loading", "#st-denied", "#st-data"];
  let data = null, filter = "all";

  function go(id) {
    STATES.forEach((s) => show(s, s === id));
    show("#list-card", id === "#st-data");
  }
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  $("#a-deadline").textContent = `回覆截止：${ZZ.fmtMD(C.DEADLINE)}`;

  async function load() {
    go("#st-loading");
    try {
      const res = await ZZ.api("admin");
      data = res;
      $("#who-email").textContent = res.user.email;
      $("#a-deadline").textContent = `回覆截止：${ZZ.fmtMD(res.deadline)}${res.closed ? "（已截止）" : ""}`;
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
      filter === "msg" ? !!r.message : true);
    $("#rlist").innerHTML = rows.length ? rows.map((r) => {
      const chips = r.attending
        ? [`<span class="chip">大人 ${r.adults}</span>`,
           `<span class="chip y">葷 ${r.meat}・素 ${r.veg}</span>`,
           r.kids ? `<span class="chip l">小孩 ${r.kids}${r.highChairs ? `・椅 ${r.highChairs}` : ""}</span>` : ""].join("")
        : `<span class="chip no">不克出席</span>`;
      return `<div class="ritem">
        <div class="top"><span class="nm">${esc(r.name)}</span><span class="tm">${esc(ZZ.fmtDateTime(r.updatedAt))}</span></div>
        <div class="em">${esc(r.email)}</div>
        <div class="chips">${chips}</div>
        ${r.message ? `<div class="m">${esc(r.message)}</div>` : ""}
      </div>`;
    }).join("") : `<p class="notice">沒有符合的回覆</p>`;
  }

  $("#filters").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-f]");
    if (!b) return;
    filter = b.dataset.f;
    $$("#filters button").forEach((x) => x.classList.toggle("on", x === b));
    renderList();
  });

  $("#refresh-btn").addEventListener("click", load);

  $("#copy-btn").addEventListener("click", async () => {
    const t = data.totals;
    const text = `抓週 ${ZZ.fmtMD(C.EVENT.START)} 人數：大人 ${t.adults} 位（葷 ${t.meat}、素 ${t.veg}），小朋友 ${t.kids} 位` +
      (t.highChairs ? `，需要兒童椅 ${t.highChairs} 張` : "") + `，共 ${t.total} 位。`;
    try { await navigator.clipboard.writeText(text); ZZ.toast("已複製"); }
    catch (e) { prompt("請手動複製：", text); }
  });

  ZZ.onSignedIn = () => load();
  ZZ.onSignedOut = () => { data = null; go("#st-signin"); ZZ.renderButton(); };

  if (!ZZ.configured) { go("#st-setup"); return; }
  if (ZZ.loadToken()) load(); else go("#st-signin");
})();
