/* هوم ماربل — «حذف سجل واحد» (5.6.34)
   ملف إضافي عبر window.HM_EXT — لا يعدّل أي ملف قائم.
   زر حذف على كل سطر في سجلات التشغيل، بصلاحية القسم الذي يملك السجل:
   المدير يحذف أي سجل، والموظف يحذف داخل الأقسام التي يعمل فيها فقط (نفس صلاحيات
   العرض/التعديل ونفس عزل الفروع في قاعدة البيانات). كل حذف يذهب إلى سلة المحذوفات. */
(function () {
  let C = null;
  const W = { busy: false };

  const esc = (v) => (C ? C.esc(v) : String(v == null ? "" : v));
  const toast = (m, t) => C.toast(m, t);
  const icon = (n, s) => (window.icon ? window.icon(n, s || 14) : "×");
  const mgr = () => !!(C && C.isMgr && C.isMgr());

  // الجدول ← القسم الذي يملكه، ومفتاح الصلاحية القائم لذلك القسم
  const SECT = {
    orders: { route: "orders", key: "orders.edit" },
    documents: { route: "docs", key: null },
    order_items: { route: "factory", key: "factory.edit" },
    production_logs: { route: "factory", key: "factory.edit" },
    quality_checks: { route: "quality", key: "quality.edit" },
    installation_jobs: { route: "installations", key: "installs.edit" },
    measurement_visits: { route: "measurements", key: "visits.edit" },
    inventory_movements: { route: "inventory", key: "inventory.move" },
    inventory_reservations: { route: "inventory", key: "inventory.reserve" },
    purchase_requests: { route: "purchases", key: "purchases.edit" },
    fin_entries: { route: "finance", key: "finance.edit" },
    store_orders: { route: "store", key: "store.view" },
  };
  const KIND_KEY = { quote: "quotes", design: "designs", contract: "contracts", measurement: "measdocs", sample: "samples", receipt: "receipts", invoice: "receipts" };
  const KIND_NAME = { quote: "عرض سعر", design: "تصميم", contract: "عقد", measurement: "طلب قياس", sample: "طلب عينات", receipt: "سند قبض", invoice: "فاتورة" };
  const T_NAME = {
    orders: "الطلب", documents: "المستند", order_items: "بند الطلب", production_logs: "سجل الإنتاج",
    quality_checks: "فحص الجودة", installation_jobs: "مهمة التركيب", measurement_visits: "زيارة القياس",
    inventory_movements: "حركة المخزون", inventory_reservations: "حجز المخزون", purchase_requests: "طلب الشراء",
    fin_entries: "القيد المالي", store_orders: "طلب المتجر",
  };

  function docKind(id) {
    const x = (C.S.documents || []).find((y) => y.id === id);
    return x ? x.kind : null;
  }

  // هل يملك هذا الموظف هذا القسم؟ (نفس مفاتيح الصلاحيات القائمة، والمدير دائماً)
  function canDel(t, id) {
    if (mgr()) return true;
    const s = SECT[t];
    if (!s || !window.HM_PERM) return false;
    try {
      if (t === "documents") {
        const k = docKind(id);
        if (!k) return false;
        const key = KIND_KEY[k];
        if (!key) return false;
        return window.HM_PERM.routeOk("docs", k) && window.HM_PERM.ok(key + ".edit");
      }
      return window.HM_PERM.routeOk(s.route) && window.HM_PERM.ok(s.key);
    } catch (e) { return false; }
  }

  // زر الحذف لسطر واحد — يُرجع "" إذا لم يكن مسموحاً
  function btn(t, id, label) {
    if (!C || !C.S || !C.S.user || !id) return "";
    if (!canDel(t, id)) return "";
    return `<button type="button" class="btn btn-sm btn-ghost hm-rdel" data-rdel-t="${esc(t)}" data-rdel-id="${esc(id)}" data-rdel-label="${esc(label || "")}" title="حذف هذا السجل (يُحفظ في سلة المحذوفات)">${icon("trash", 14)}</button>`;
  }

  function confirmDel(t, label) {
    const nm = T_NAME[t] || "السجل";
    const body = `سيُحذف <b>${esc(nm)}</b>${label ? ` <b>«${esc(label)}»</b>` : ""} من القوائم.<br>`
      + `يُحفظ في سلة المحذوفات ويمكن استعادته من «التقارير والنسخ الاحتياطي».`
      + (t === "orders" ? "<br><b>ويُحذف معه مستنداته وبنوده ومهامه وزياراته وحجوزاته.</b>" : "")
      + (t === "order_items" ? "<br><b>ويُحذف معه سجلات الإنتاج وفحوص الجودة الخاصة به.</b>" : "");
    if (C.hmConfirm) return C.hmConfirm("تأكيد حذف السجل", body, "حذف السجل");
    return Promise.resolve(window.confirm(body.replace(/<[^>]+>/g, "")));
  }

  async function rows(t, id) {
    const r = await C.sb.from(t).select("*").eq("id", id).limit(1);
    if (r.error) return { err: C.errMsg(r.error) };
    const row = (r.data || [])[0];
    if (!row) return { err: "السجل غير موجود أو خارج نطاق صلاحيتك" };
    return { row };
  }

  async function ensureTrash(t, id, row) {
    try {
      const q = await C.sb.from("deleted_records").select("id").eq("table_name", t).eq("record_id", id).limit(1);
      if (!q.error && (q.data || []).length) return true;
      const ins = await C.sb.from("deleted_records").insert({ table_name: t, record_id: id, record: row, deleted_email: (C.S.user && C.S.user.email) || null });
      return !ins.error;
    } catch (e) { return false; }
  }

  // الحذف: الأبناء أولاً كما في مسار الحذف القائم داخل البرنامج
  async function doDelete(t, id, row) {
    const sb = C.sb;
    if (t === "orders") {
      const rd = await sb.from("documents").delete().eq("order_id", id);
      if (rd.error) return { err: C.errMsg(rd.error) };
      let itemIds = [];
      try { const ri = await sb.from("order_items").select("id").eq("order_id", id); itemIds = (ri.data || []).map((x) => x.id); } catch (e) {}
      if (itemIds.length) { for (const ct of ["quality_checks", "production_logs"]) { try { await sb.from(ct).delete().in("item_id", itemIds); } catch (e) {} } }
      for (const ct of ["order_items", "installation_jobs", "measurement_visits", "inventory_reservations"]) { try { await sb.from(ct).delete().eq("order_id", id); } catch (e) {} }
    } else if (t === "order_items") {
      for (const ct of ["quality_checks", "production_logs"]) { try { await sb.from(ct).delete().eq("item_id", id); } catch (e) {} }
    }
    const r = await sb.from(t).delete().eq("id", id).select("id");
    if (r.error) return { err: C.errMsg(r.error) };
    if (!(r.data || []).length) return { err: "لم تسمح قاعدة البيانات بالحذف لهذا الحساب — صلاحية الحذف في هذا القسم غير مفعّلة (راجع مدير النظام) أو السجل خارج نطاق فرعك" };
    const archived = await ensureTrash(t, id, row);
    return { ok: true, archived };
  }

  async function onDelete(el) {
    const t = el.dataset.rdelT, id = el.dataset.rdelId, label = el.dataset.rdelLabel;
    if (!t || !id) return;
    await del(t, id, label);
  }

  // هل يملك الموظف هذا القسم أصلاً؟ (لإظهار عمود الحذف في الجدول)
  function any(t) {
    if (mgr()) return true;
    const s = SECT[t];
    if (!s || !window.HM_PERM) return false;
    try {
      if (t === "documents") return Object.keys(KIND_KEY).some((k) => window.HM_PERM.routeOk("docs", k) && window.HM_PERM.ok(KIND_KEY[k] + ".edit"));
      return window.HM_PERM.routeOk(s.route) && window.HM_PERM.ok(s.key);
    } catch (e) { return false; }
  }
  const th = (t) => (any(t) ? '<th class="hm-rdel-th"></th>' : "");
  const cell = (t, id, label) => (any(t) ? `<td class="p2-actions">${btn(t, id, label)}</td>` : "");
  const has = (t) => Object.prototype.hasOwnProperty.call(SECT, t);

  function labelOf(el) {
    try {
      const tr = el.closest("tr"); if (!tr) return "";
      const c = [...tr.children].map((x) => (x.textContent || "").trim().replace(/\s+/g, " ")).filter(Boolean);
      return c.slice(0, 2).join(" — ").slice(0, 80);
    } catch (e) { return ""; }
  }

  // الحذف الكامل لسجل واحد (تأكيد بالاسم ← أرشفة ← حذف الأبناء ← حذف السجل)
  async function del(t, id, label) {
    if (W.busy) return false;
    if (!canDel(t, id)) { toast("ليست لديك صلاحية حذف هذا السجل", "err"); return false; }
    if (!(await confirmDel(t, label))) return false;
    W.busy = true;
    try {
      const g = await rows(t, id);
      if (g.err) { toast(g.err, "err"); return false; }
      const res = await doDelete(t, id, g.row);
      if (res.err) { toast(res.err, "err"); return false; }
      toast("تم حذف السجل ✓ — موجود في سلة المحذوفات" + (res.archived ? "" : " (تعذّر أرشفته)"), "ok");
      await C.refresh();
      return true;
    } catch (e) { toast(String((e && e.message) || e), "err"); return false; }
    finally { W.busy = false; }
  }

  // مستمع واحد لكل الصفحات — لا يحتاج ربطاً بعد كل رسم
  document.addEventListener("click", (e) => {
    const b = e.target && e.target.closest ? e.target.closest("[data-rdel-t]") : null;
    if (!b) return;
    e.preventDefault(); e.stopPropagation();
    onDelete(b);
  }, true);

  (function () {
    const st = document.createElement("style"); st.id = "hm-rdel-css";
    st.textContent = ".hm-rdel-th{width:44px}.hm-rdel{color:#b03434;padding:2px 6px;opacity:.75}.hm-rdel:hover{opacity:1;background:#fbe1e1}";
    document.head.appendChild(st);
  })();

  window.HM_RDEL = { btn, cell, th, any, has, del, canDel, labelOf, tableName: (t) => T_NAME[t] || "سجل", kindName: (k) => KIND_NAME[k] || "مستند" };
  window.HM_EXT = window.HM_EXT || [];
  window.HM_EXT.push({ name: "rowdel", init(ctx) { C = ctx; } });
})();
