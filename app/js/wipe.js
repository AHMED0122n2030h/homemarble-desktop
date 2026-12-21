/* هوم ماربل — «مسح العمليات»: نسخة احتياطية تلقائية، حذف سجلات التشغيل، واستعادة من النسخة.
   ملف إضافي عبر window.HM_EXT — لا يعدّل أي ملف قائم. يظهر للمدير فقط. */
(function () {
  let C = null;
  const W = { counts: null, busy: false, status: "" };

  // ترتيب الحذف: الأبناء أولاً ثم الآباء (العكس عند الاستعادة)
  const TABLES = [
    ["quality_checks", "فحوصات الجودة"],
    ["production_logs", "سجلات الإنتاج"],
    ["order_items", "بنود الطلبات"],
    ["documents", "العروض والتصاميم والعقود والفواتير"],
    ["installation_jobs", "مهام التركيب"],
    ["measurement_visits", "زيارات القياس"],
    ["inventory_reservations", "حجوزات المخزون"],
    ["inventory_movements", "حركات المخزون"],
    ["purchase_requests", "طلبات الشراء"],
    ["fin_entries", "القيود المالية"],
    ["store_orders", "طلبات المتجر الإلكتروني"],
    ["orders", "الطلبات والمشاريع"],
  ];
  const NAMES = {};
  TABLES.forEach(([t, l]) => (NAMES[t] = l));

  const esc = (v) => (C ? C.esc(v) : String(v == null ? "" : v));
  const toast = (m, t) => C.toast(m, t);
  const mgr = () => !!(C && C.isMgr && C.isMgr());

  function projectRef() { try { return new URL(window.HM_CONFIG.url).hostname.split(".")[0]; } catch (e) { return "homemarble"; } }
  function stamp() {
    const d = new Date(), p = (n) => String(n).padStart(2, "0");
    return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate()) + "-" + p(d.getHours()) + p(d.getMinutes());
  }

  async function countOf(t) {
    const r = await C.sb.from(t).select("id", { count: "exact", head: true });
    if (r.error) return null;
    return r.count || 0;
  }
  async function loadCounts() {
    const out = {};
    for (const [t] of TABLES) out[t] = await countOf(t);
    W.counts = out;
    if (C && C.S && C.S.user) C.render(true);
  }
  function totalCount() {
    if (!W.counts) return null;
    let n = 0;
    TABLES.forEach(([t]) => { n += Number(W.counts[t]) || 0; });
    return n;
  }

  async function fetchAllRows(t) {
    const all = [], size = 1000;
    for (let from = 0; ; from += size) {
      const r = await C.sb.from(t).select("*").order("id", { ascending: true }).range(from, from + size - 1);
      if (r.error) throw new Error(NAMES[t] + ": " + C.errMsg(r.error));
      const d = r.data || [];
      all.push(...d);
      if (d.length < size) return all;
    }
  }

  // نسخة كاملة + تحقق أن كل صف في القاعدة موجود في الملف قبل أي حذف
  async function buildBackup() {
    const bk = { app: "HomeMarble", build: window.HM_BUILD || "", project: projectRef(), created_at: new Date().toISOString(), tables: {}, counts: {} };
    for (const [t] of TABLES) {
      const rows = await fetchAllRows(t);
      const n = await countOf(t);
      if (n !== null && n !== rows.length) throw new Error("النسخة الاحتياطية غير مكتملة في " + NAMES[t] + " (" + rows.length + " من " + n + ") — أُوقف المسح");
      bk.tables[t] = rows;
      bk.counts[t] = rows.length;
    }
    return bk;
  }

  function download(name, text) {
    const b = new Blob([text], { type: "application/json;charset=utf-8" });
    const u = URL.createObjectURL(b);
    const a = document.createElement("a");
    a.href = u; a.download = name;
    document.body.appendChild(a); a.click();
    setTimeout(() => { try { URL.revokeObjectURL(u); a.remove(); } catch (e) {} }, 5000);
  }

  async function backupOnly() {
    if (W.busy) return;
    W.busy = true; W.status = "جارٍ تجهيز النسخة الاحتياطية...";
    C.render(true);
    try {
      const bk = await buildBackup();
      download("homemarble-backup-" + stamp() + ".json", JSON.stringify(bk));
      W.status = "تم تنزيل النسخة الاحتياطية (" + Object.keys(bk.tables).length + " جدولاً).";
      toast("تم تنزيل النسخة الاحتياطية على جهازك", "ok");
    } catch (e) { W.status = ""; toast(String(e.message || e), "err"); }
    W.busy = false; C.render(true);
  }

  async function deleteTable(t, ids) {
    let done = 0;
    for (let i = 0; i < ids.length; i += 100) {
      const chunk = ids.slice(i, i + 100);
      const r = await C.sb.from(t).delete().in("id", chunk).select("id");
      if (r.error) throw new Error(NAMES[t] + ": " + C.errMsg(r.error));
      done += (r.data || []).length;
    }
    return done;
  }

  function confirmModal() {
    return new Promise((resolve) => {
      const total = totalCount();
      const list = TABLES.map(([t, l]) => `<li>${esc(l)} <span style="color:var(--muted)">(${W.counts ? (W.counts[t] == null ? "—" : W.counts[t]) : "…"})</span></li>`).join("");
      const html = `<div style="font-size:14px;line-height:1.9">
        <div style="border:1px solid #f0c2c2;background:#fff5f5;border-radius:10px;padding:10px 12px;margin-bottom:10px">
          سيُحذف <b>${total == null ? "" : total}</b> سجلاً نهائياً من قاعدة البيانات. لا يمكن التراجع إلا من ملف النسخة الاحتياطية الذي سيُنزَّل الآن.
        </div>
        <ul style="margin:0 0 10px 18px;padding:0">${list}</ul>
        <div class="field"><label>للتأكيد اكتب كلمة <b>مسح</b> في الخانة</label>
        <input id="wipe-word" autocomplete="off" placeholder="مسح" style="max-width:220px"></div>
      </div>`;
      const ov = C.modal("تأكيد مسح كل العمليات", html, `<button class="btn btn-danger" id="wipe-ok" disabled>امسح الآن</button><button class="btn btn-line" data-close>إلغاء</button>`);
      const inp = ov.querySelector("#wipe-word"), okb = ov.querySelector("#wipe-ok");
      if (inp) { inp.oninput = () => { okb.disabled = inp.value.trim() !== "مسح"; }; setTimeout(() => inp.focus(), 60); }
      if (okb) okb.onclick = () => { C.closeModal(); resolve(true); };
      ov.addEventListener("click", (e) => { if (e.target === ov || (e.target.closest && e.target.closest("[data-close]"))) resolve(false); }, true);
    });
  }

  async function runWipe() {
    if (W.busy) return;
    if (!W.counts) { await loadCounts(); }
    const go = await confirmModal();
    if (!go) return;
    W.busy = true;
    try {
      W.status = "١/٣ جارٍ أخذ النسخة الاحتياطية..."; C.render(true);
      const bk = await buildBackup();
      download("homemarble-backup-before-wipe-" + stamp() + ".json", JSON.stringify(bk));
      await new Promise((r) => setTimeout(r, 1200));

      W.status = "٢/٣ النسخة نزلت. جارٍ المسح..."; C.render(true);
      const done = [];
      for (const [t] of TABLES) {
        const ids = (bk.tables[t] || []).map((r) => r.id).filter(Boolean);
        if (!ids.length) { done.push([t, 0]); continue; }
        done.push([t, await deleteTable(t, ids)]);
      }
      const sum = done.reduce((a, x) => a + x[1], 0);
      W.status = "٣/٣ تم مسح " + sum + " سجلاً. النسخة الاحتياطية على جهازك.";
      W.last = done;
      toast("تم مسح العمليات (" + sum + " سجلاً) — النسخة الاحتياطية محفوظة على جهازك", "ok");
      W.counts = null;
    } catch (e) {
      W.status = "";
      toast("توقف المسح: " + String(e.message || e), "err");
    }
    W.busy = false;
    await loadCounts();
    if (C && C.refresh) { try { await C.refresh(); } catch (e) {} }
  }

  async function restoreFrom(file) {
    if (W.busy) return;
    W.busy = true;
    try {
      const txt = await file.text();
      const bk = JSON.parse(txt);
      if (!bk || !bk.tables) throw new Error("الملف ليس نسخة احتياطية صالحة");
      W.status = "جارٍ الاستعادة..."; C.render(true);
      const order = TABLES.slice().reverse();
      let n = 0;
      for (const [t] of order) {
        const rows = bk.tables[t] || [];
        for (let i = 0; i < rows.length; i += 200) {
          const chunk = rows.slice(i, i + 200);
          const r = await C.sb.from(t).upsert(chunk, { onConflict: "id" });
          if (r.error) throw new Error(NAMES[t] + ": " + C.errMsg(r.error));
          n += chunk.length;
        }
      }
      W.status = "تمت استعادة " + n + " سجلاً من النسخة.";
      toast("تمت الاستعادة من النسخة الاحتياطية", "ok");
      W.counts = null;
    } catch (e) {
      W.status = "";
      toast("تعذّرت الاستعادة: " + String(e.message || e), "err");
    }
    W.busy = false;
    await loadCounts();
    if (C && C.refresh) { try { await C.refresh(); } catch (e) {} }
  }

  function page() {
    if (!mgr()) return '<div class="empty">هذه الصفحة لمدير النظام فقط.</div>';
    const rows = TABLES.map(([t, l]) => {
      const n = W.counts ? (W.counts[t] == null ? "—" : W.counts[t]) : "…";
      return `<tr><td>${esc(l)}</td><td style="text-align:center;font-weight:700">${n}</td></tr>`;
    }).join("");
    const total = totalCount();
    return `<div class="card">
      <div class="card-head"><h3>${C.icon("trash")} مسح العمليات</h3></div>
      <div style="padding:14px 16px">
        <div style="border:1px solid var(--line);border-radius:10px;padding:10px 12px;background:#fff8e6;margin-bottom:12px;font-size:14px;line-height:1.9">
          <b>قبل أي حذف تُنزَّل نسخة احتياطية كاملة على جهازك تلقائياً</b> (ملف JSON)، ومنها تستعيد كل شيء من نفس الصفحة.
          النسخة تحتوي كل سجلات التشغيل كما هي لحظة المسح.
        </div>
        <div class="tbl-wrap"><table><thead><tr><th>سجلات التشغيل</th><th style="text-align:center">العدد</th></tr></thead><tbody>${rows}
          <tr style="background:#fafafa"><td><b>الإجمالي</b></td><td style="text-align:center;font-weight:800">${total == null ? "…" : total}</td></tr>
        </tbody></table></div>
        <div style="font-size:13px;line-height:1.9;color:var(--muted);margin:10px 0 14px">
          لا يُحذف: العملاء، الموردون، بطاقات المنتجات (ترجع أرصدتها صفراً)، الموظفون والصلاحيات، الفروع، الإعدادات، سجل العمليات.
          المحذوف يبقى أيضاً في سلة المحذوفات كخط أمان ثانٍ.
        </div>
        ${W.status ? `<div style="margin-bottom:12px;font-size:14px;font-weight:700;color:var(--brand-dark)">${esc(W.status)}</div>` : ""}
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button class="btn btn-danger" id="wipe-run" ${W.busy ? "disabled" : ""}>مسح كل العمليات</button>
          <button class="btn btn-line" id="wipe-backup" ${W.busy ? "disabled" : ""}>تنزيل نسخة احتياطية فقط</button>
          <label class="btn btn-line" style="margin:0">استعادة من نسخة احتياطية<input type="file" id="wipe-restore" accept="application/json,.json" style="display:none"></label>
        </div>
      </div>
    </div>`;
  }

  function bind(route) {
    if (route !== "wipe") return;
    const run = document.querySelector("#wipe-run"); if (run) run.onclick = runWipe;
    const bk = document.querySelector("#wipe-backup"); if (bk) bk.onclick = backupOnly;
    const rs = document.querySelector("#wipe-restore");
    if (rs) rs.onchange = () => { const f = rs.files && rs.files[0]; if (f) restoreFrom(f); rs.value = ""; };
    if (!W.counts && !W.busy) loadCounts();
  }

  function nav(n) {
    if (!mgr()) return;
    n.push(["wipe", "مسح العمليات", "trash"]);
  }

  // نقطة فحص للقراءة فقط: تتيح تجربة بناء النسخة الاحتياطية بدون حذف
  window.HM_WIPE = { backup: buildBackup, counts: () => W.counts, tables: TABLES.map((x) => x[0]) };

  window.HM_EXT = window.HM_EXT || [];
  window.HM_EXT.push({ name: "wipe", init(ctx) { C = ctx; }, nav, bind, pages: { wipe: page } });
})();
