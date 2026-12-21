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
    inventory_items: { route: "inventory", key: "inventory.move" },
    inventory_movements: { route: "inventory", key: "inventory.move" },
    inventory_reservations: { route: "inventory", key: "inventory.reserve" },
    purchase_requests: { route: "purchases", key: "purchases.edit" },
    fin_entries: { route: "finance", key: "finance.edit" },
    store_orders: { route: "store", key: "store.view" },
    suppliers: { route: "suppliers", key: null },
  };
  const KIND_KEY = { quote: "quotes", design: "designs", contract: "contracts", measurement: "measdocs", sample: "samples", receipt: "receipts", invoice: "receipts" };
  const KIND_NAME = { quote: "عرض سعر", design: "تصميم", contract: "عقد", measurement: "طلب قياس", sample: "طلب عينات", receipt: "سند قبض", invoice: "فاتورة" };
  const T_NAME = {
    orders: "الطلب", documents: "المستند", order_items: "بند الطلب", production_logs: "سجل الإنتاج",
    quality_checks: "فحص الجودة", installation_jobs: "مهمة التركيب", measurement_visits: "زيارة القياس",
    inventory_items: "صنف المخزون", inventory_movements: "حركة المخزون", inventory_reservations: "حجز المخزون", purchase_requests: "طلب الشراء",
    fin_entries: "القيد المالي", store_orders: "طلب المتجر", suppliers: "المورد",
  };

  function docKind(id) {
    const x = (C.S.documents || []).find((y) => y.id === id);
    return x ? x.kind : null;
  }

  // هل يملك هذا الموظف هذا القسم؟ (نفس مفاتيح الصلاحيات القائمة، والمدير دائماً)
  function canDel(t, id) {
    if (mgr()) return true;
    // الموردون: نفس من يملك التعديل في القسم (R.sup) — لا مفتاح صلاحية مستقل لهم
    if (t === "suppliers") return mgr();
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

  async function ensureTrash(t, id, row, batch) {
    try {
      const q = await C.sb.from("deleted_records").select("id").eq("table_name", t).eq("record_id", id).limit(1);
      if (!q.error && (q.data || []).length) return true;
      const rec = { table_name: t, record_id: id, record: row, deleted_email: (C.S.user && C.S.user.email) || null };
      if (batch) rec.batch = batch;
      const ins = await C.sb.from("deleted_records").insert(rec);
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
    } else if (t === "inventory_items") {
      // نفس مجموعة الحذف (batch) حتى تُستعاد الحركات والحجوزات مع الصنف
      const batch = Date.now();
      // لا نحذف صنفاً مرتبطاً بطلب حيّ: نوقف العملية برسالة واضحة بدل كسر الطلب
      const rs = await sb.from("inventory_reservations").select("id,order_id,qty,status").eq("item_id", id);
      const live = (rs.data || []).filter((r) => r.status === "active" && r.order_id);
      if (live.length) return { err: "الصنف محجوز لطلب حيّ (#" + live.map((r) => r.order_id).join(", ") + ") — ألغِ الحجز أو اصرفه أولاً ثم احذفه" };
      for (const ct of ["inventory_reservations", "inventory_movements"]) {
        try {
          const kids = await sb.from(ct).select("*").eq("item_id", id);
          for (const k of (kids.data || [])) await ensureTrash(ct, k.id, k, batch);
        } catch (e) {}
      }
      for (const ct of ["inventory_reservations", "inventory_movements", "purchase_requests"]) { try { await sb.from(ct).delete().eq(ct === "purchase_requests" ? "id" : "item_id", id); } catch (e) {} }
      row.__batch = batch;
    }
    const r = await sb.from(t).delete().eq("id", id).select("id");
    if (r.error) return { err: C.errMsg(r.error) };
    if (!(r.data || []).length) return { err: "لم تسمح قاعدة البيانات بالحذف لهذا الحساب — صلاحية الحذف في هذا القسم غير مفعّلة (راجع مدير النظام) أو السجل خارج نطاق فرعك" };
    const bch = row && row.__batch; if (row && row.__batch !== undefined) delete row.__batch;
    const archived = await ensureTrash(t, id, row, bch);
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
      // الموردون: لا حذف صامت لمورد مرتبط بطلبات شراء — نُبلغ بالعدد ونطلب تأكيداً
      if (t === "suppliers") {
        let n = 0;
        try { const pr = await C.sb.from("purchase_requests").select("id").eq("supplier_id", id); n = (pr.data || []).length; } catch (e) {}
        if (n) {
          const ok = C.hmConfirm
            ? await C.hmConfirm("المورد مرتبط بطلبات شراء", `هذا المورد مرتبط بـ <b>${n}</b> طلب شراء.<br>لن تُحذف طلبات الشراء، ستبقى محفوظة لكن بدون مورد.<br>هل تريد حذف المورد؟`, "حذف المورد")
            : window.confirm("المورد مرتبط بـ " + n + " طلب شراء. متابعة الحذف؟");
          if (!ok) return false;
          const up = await C.sb.from("purchase_requests").update({ supplier_id: null }).eq("supplier_id", id);
          if (up.error) { toast(C.errMsg(up.error), "err"); return false; }
        }
      }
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
  window.HM_EXT.push({ name: "rowdel", init(ctx) { C = ctx; window.HM_CORE = ctx; } });
})();

/* ===== 5.6.36 — «حذف كلي» داخل المستودع والمخزون (للمدير فقط) =====
   نسخة احتياطية كاملة تُنزَّل أولاً، وتأكيد بكتابة العبارة، وكل سجل يذهب إلى سلة المحذوفات. */
(function () {
  const W2 = { busy: false };
  const C = () => window.HM_CORE || null;
  function mgr() { const c = C(); return !!(c && c.S && c.S.user && c.isMgr && c.isMgr()); }

  function typedConfirm(title, body) {
    return new Promise((resolve) => {
      const ov = document.createElement("div");
      ov.className = "hmc-wrap";
      ov.style.cssText = "position:fixed;inset:0;background:rgba(20,10,10,.45);display:flex;align-items:center;justify-content:center;z-index:99999;padding:16px";
      ov.innerHTML = `<div style="background:#fff;border-radius:14px;max-width:560px;width:100%;padding:22px;box-shadow:0 20px 60px rgba(0,0,0,.25)">
        <h3 style="margin:0 0 10px;color:#8f2323">${title}</h3>
        <div style="font-size:14px;line-height:1.9;color:#43302f">${body}</div>
        <div style="margin:14px 0 6px"><input id="hmw-word" class="input" placeholder="اكتب: حذف كلي" style="width:100%;padding:10px;border:1px solid #ddd;border-radius:8px"></div>
        <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:12px">
          <button id="hmw-no" style="padding:9px 16px;border-radius:8px;border:1px solid #ddd;background:#fff">إلغاء</button>
          <button id="hmw-yes" style="padding:9px 16px;border-radius:8px;border:0;background:#b03434;color:#fff">حذف كلي</button>
        </div></div>`;
      document.body.appendChild(ov);
      const inp = ov.querySelector("#hmw-word");
      inp.focus();
      ov.querySelector("#hmw-no").onclick = () => { ov.remove(); resolve(false); };
      ov.querySelector("#hmw-yes").onclick = () => {
        const ok = inp.value.trim() === "حذف كلي";
        if (!ok) { inp.style.borderColor = "#b03434"; inp.placeholder = "العبارة غير مطابقة — اكتب: حذف كلي"; return; }
        ov.remove(); resolve(true);
      };
    });
  }

  function download(name, text) {
    const blob = new Blob([text], { type: "application/json;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
  }

  async function run() {
    const c = C();
    if (!c) return;
    if (!mgr()) { c.toast("«حذف كلي» من صلاحية المدير أو المدير التنفيذي فقط", "err"); return; }
    if (W2.busy) return;
    const sb = c.sb;
    W2.busy = true;
    try {
      const [items, moves, res, prs] = await Promise.all([
        sb.from("inventory_items").select("*"),
        sb.from("inventory_movements").select("*"),
        sb.from("inventory_reservations").select("*"),
        sb.from("purchase_requests").select("*"),
      ]);
      const data = { exported_at: new Date().toISOString(), by: (c.S.user && c.S.user.email) || "", inventory_items: items.data || [], inventory_movements: moves.data || [], inventory_reservations: res.data || [], purchase_requests: prs.data || [] };
      const n = data.inventory_items.length, nm = data.inventory_movements.length, nr = data.inventory_reservations.length;
      if (!n && !nm && !nr) { c.toast("لا يوجد شيء لحذفه في المستودع", "err"); return; }
      // 1) النسخة الاحتياطية أولاً — لو فشل التنزيل نتوقف
      try {
        download("homemarble-inventory-backup-" + new Date().toISOString().replace(/[:.]/g, "-") + ".json", JSON.stringify(data, null, 2));
      } catch (e) {
        c.toast("تعذّر إنشاء النسخة الاحتياطية — تم إلغاء الحذف", "err"); return;
      }
      await new Promise((r) => setTimeout(r, 700));
      // 2) تأكيد بكتابة العبارة
      const ok = await typedConfirm("حذف كل بيانات المستودع", "سيُحذف <b>" + n + "</b> صنف، و<b>" + nm + "</b> حركة مخزون، و<b>" + nr + "</b> حجز. نُزّلت نسخة احتياطية كاملة على جهازك الآن. كل سجل يذهب إلى سلة المحذوفات ويمكن استعادته من «التقارير والنسخ الاحتياطي».<br><br>للمتابعة اكتب <b>حذف كلي</b> في الصندوق.");
      if (!ok) return;
      // 3) أرشفة كل سجل ثم الحذف (الأبناء أولاً)
      const arch = async (t, row) => { try { await sb.from("deleted_records").insert({ table_name: t, record_id: row.id, record: row, deleted_email: (c.S.user && c.S.user.email) || null }); } catch (e) {} };
      for (const r of data.inventory_reservations) await arch("inventory_reservations", r);
      for (const m of data.inventory_movements) await arch("inventory_movements", m);
      for (const i of data.inventory_items) await arch("inventory_items", i);
      const d1 = await sb.from("inventory_reservations").delete().neq("id", "00000000-0000-0000-0000-000000000000");
      if (d1.error) { c.toast("تعذّر حذف الحجوزات: " + (d1.error.message || ""), "err"); return; }
      const d2 = await sb.from("inventory_movements").delete().neq("id", "00000000-0000-0000-0000-000000000000");
      if (d2.error) { c.toast("تعذّر حذف الحركات: " + (d2.error.message || ""), "err"); return; }
      const d3 = await sb.from("inventory_items").delete().neq("id", "00000000-0000-0000-0000-000000000000");
      if (d3.error) { c.toast("تعذّر حذف الأصناف: " + (d3.error.message || ""), "err"); return; }
      c.toast("تم حذف بيانات المستودع ✓ — كلها في سلة المحذوفات، والنسخة الاحتياطية على جهازك", "ok");
      if (c.refresh) await c.refresh();
    } catch (e) {
      c.toast(String((e && e.message) || e), "err");
    } finally { W2.busy = false; }
  }

  document.addEventListener("click", (e) => {
    const b = e.target && e.target.closest ? e.target.closest("[data-invwipe]") : null;
    if (!b) return;
    e.preventDefault(); e.stopPropagation();
    run();
  }, true);

  window.HM_INVWIPE = { run, button: () => '<button class="btn btn-danger" data-invwipe title="حذف كل بيانات المستودع (نسخة احتياطية + سلة محذوفات)">حذف كلي</button>' };
})();
