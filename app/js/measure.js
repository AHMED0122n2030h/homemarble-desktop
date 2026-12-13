/* هوم ماربل v5.6 — آلية القياسات المطوّرة:
   - صفحة المقاسات: تسجيل موعد قياس جديد + البحث عن مواعيد القياس
   - بنود قياس بنوعين: مغسلة (نموذج تفاعلي + رسم 2D تلقائي) / مساحة مفتوحة (محرر رسم 2D + مكتبة رموز)
   - مراجعة واعتماد: بانتظار القياس ← جاري الرفع ← بانتظار المراجعة ← (يحتاج استكمال) ← قياسات مبدئية / نهائية معتمدة
   - تقارير PDF/Word لكل بند أو شامل — يخزّن كل شيء في measurement_visits.measurements (jsonb) دون تغيير قاعدة البيانات
   ملف إضافي عبر window.HM_EXT + window.HM_MEAS. */
(function () {
  "use strict";
  let C = null; // سياق app.js
  const P2 = () => window.HM_P2;
  const esc = (v) => C.esc(v);
  const uid = () => "mi" + Math.random().toString(36).slice(2, 9);

  // ------------------------------------------------------------------ تطبيع بيانات الزيارة
  // القديم: مصفوفة صفوف {label,width,...} — الجديد: كائن {v:2, workflow, items:[...]}
  function norm(m) {
    if (m && typeof m === "object" && !Array.isArray(m) && m.v === 2) return { v: 2, workflow: m.workflow || "pending", items: Array.isArray(m.items) ? m.items : [] };
    return { legacy: true, rows: Array.isArray(m) ? m : [] };
  }
  const WF = {
    pending: ["بانتظار القياس", "b-yellow"],
    measuring: ["جاري رفع القياسات", "b-orange"],
    review: ["بانتظار المراجعة", "b-blue"],
    needs_completion: ["يحتاج إلى استكمال", "b-red"],
    initial: ["قياسات مبدئية", "b-green"],
    final: ["قياسات نهائية معتمدة", "b-green"],
  };
  const IT_ST = { pending: ["لم يبدأ", "b-gray"], draft: ["مسودة", "b-yellow"], submitted: ["مُرسل للمراجعة", "b-blue"], returned: ["مُعاد للاستكمال", "b-red"], approved: ["معتمد", "b-green"] };
  const TYPE_L = { basin: "مغسلة", space: "مساحة مفتوحة" };
  const wfb = (w) => { const s = WF[w] || [w, "b-gray"]; return `<span class="badge ${s[1]}">${s[0]}</span>`; };
  const itb = (s) => { const t = IT_ST[s] || [s || "—", "b-gray"]; return `<span class="badge ${t[1]}">${t[0]}</span>`; };

  const visit = (id) => P2().P.visits.find((v) => v.id === id);
  async function saveMeas(v, data, extra, histLabel) {
    if (histLabel) data.history = (data.history || []).concat([{ at: new Date().toISOString(), by: (C.S.profile && C.S.profile.full_name) || "", action: histLabel }]);
    const row = Object.assign({ measurements: data }, extra || {});
    const r = await C.sb.from("measurement_visits").update(row).eq("id", v.id);
    if (r.error) { C.toast(C.errMsg(r.error), "err"); return false; }
    v.measurements = data;
    if (extra) Object.assign(v, extra);
    return true;
  }

  // ------------------------------------------------------------------ صفحة المقاسات: الخياران + البحث
  function hubPage() {
    if (!P2()) return '<div class="empty">جاري التحميل...</div>';
    const R = P2().R;
    if (!R.visView()) return '<div class="empty">لا تملك صلاحية</div>';
    return `<div class="page-head"><div><h1>المقاسات وطلبات القياس</h1><div class="sub">تسجيل مواعيد القياس ورفع المقاسات واعتمادها</div></div></div>
    <div class="grid g2">
      <div class="card hm-opt" data-act="hm-m-new" style="cursor:pointer;text-align:center;padding:34px 16px">
        <div style="color:var(--brand)">${C.icon("calendar", 44)}</div><h3 style="margin:10px 0 4px">تسجيل موعد قياس جديد</h3>
        <p class="p2-muted">إنشاء طلب قياس للعميل وتحديد بنود القياس المطلوبة وإسناد الفني</p></div>
      <div class="card hm-opt" data-act="hm-m-search" style="cursor:pointer;text-align:center;padding:34px 16px">
        <div style="color:var(--brand)">${C.icon("search", 44)}</div><h3 style="margin:10px 0 4px">البحث عن مواعيد القياس</h3>
        <p class="p2-muted">البحث في كل مواعيد القياس بالعميل أو التاريخ أو الحالة أو الفني</p></div>
    </div>
    <div id="hm-m-host" class="mt"></div>`;
  }

  function searchHTML(f) {
    const P = P2().P, R = P2().R;
    f = f || {};
    let list = P2().myVisits();
    if (f.q) { const q = f.q.toLowerCase(); list = list.filter((v) => (String(v.visit_no) + " " + P2().custName(v.customer_id) + " " + (v.address || "")).toLowerCase().includes(q)); }
    if (f.from) list = list.filter((v) => (v.scheduled_at || "") >= f.from);
    if (f.to) list = list.filter((v) => (v.scheduled_at || "").slice(0, 10) <= f.to);
    if (f.st) list = list.filter((v) => v.status === f.st);
    if (f.wf) list = list.filter((v) => (norm(v.measurements).workflow || "") === f.wf);
    if (f.tech) list = list.filter((v) => v.technician_id === f.tech);
    list = list.slice().sort((a, b) => ((b.scheduled_at || "") > (a.scheduled_at || "") ? 1 : -1)).slice(0, 200);
    const V_ST = P2().V_ST;
    return `<div class="card"><div class="card-head"><h3>${C.icon("search")} البحث عن مواعيد القياس</h3><span class="badge b-gray">${list.length} نتيجة</span></div>
      <div class="filters">
        <input class="input" id="hm-s-q" placeholder="بحث بالعميل أو رقم الزيارة أو العنوان..." value="${esc(f.q || "")}" style="min-width:220px">
        <input type="date" class="input" id="hm-s-from" value="${esc(f.from || "")}" title="من تاريخ"><input type="date" class="input" id="hm-s-to" value="${esc(f.to || "")}" title="إلى تاريخ">
        <select class="input" id="hm-s-st"><option value="">كل حالات الزيارة</option>${Object.keys(V_ST).map((k) => `<option value="${k}" ${f.st === k ? "selected" : ""}>${V_ST[k][0]}</option>`).join("")}</select>
        <select class="input" id="hm-s-wf"><option value="">كل مراحل الاعتماد</option>${Object.keys(WF).map((k) => `<option value="${k}" ${f.wf === k ? "selected" : ""}>${WF[k][0]}</option>`).join("")}</select>
        ${R.visOffice() ? `<select class="input" id="hm-s-tech"><option value="">كل الفنيين</option>${P2().staffWith("measurement_tech").map((s) => `<option value="${s.id}" ${f.tech === s.id ? "selected" : ""}>${esc(s.full_name || s.email)}</option>`).join("")}</select>` : ""}
        <button class="btn btn-primary" data-act="hm-m-find">${C.icon("search", 16)} بحث</button></div>
      <div class="tbl-wrap"><table><thead><tr><th>الرقم</th><th>العميل</th><th>الموعد</th><th>العنوان</th><th>الفني</th><th>البنود</th><th>حالة الزيارة</th><th>مرحلة الاعتماد</th></tr></thead><tbody>
      ${list.map((v) => { const m = norm(v.measurements); const n = m.legacy ? (m.rows.length ? m.rows.length + " صف" : "—") : m.items.length + " بند"; return `<tr class="click" data-href="#/visit/${v.id}"><td>${v.visit_no}</td><td>${esc(P2().custName(v.customer_id))}</td><td>${P2().dt(v.scheduled_at)}</td><td>${esc(v.address || "—")}</td><td>${esc(P2().staffName(v.technician_id))}</td><td>${n}</td><td>${P2().bdg(V_ST, v.status)}</td><td>${m.legacy ? "—" : wfb(m.workflow)}</td></tr>`; }).join("") || '<tr><td colspan="8" class="empty">لا توجد نتائج مطابقة</td></tr>'}</tbody></table></div></div>`;
  }

  // ------------------------------------------------------------------ نموذج تسجيل موعد قياس جديد
  // ينشئ مستند طلب قياس + زيارة ببنودها المحددة (اسم + نوع لكل بند)
  function requestForm(pre) {
    pre = pre || {};
    if (!C.S.customers.length) return C.toast("أضف عميلاً أولاً", "err");
    let items = [];
    const H = P2();
    const ov = C.modal(`${C.icon("ruler", 22)} تسجيل موعد قياس جديد`, `<form id="hm-rf" onsubmit="return false">
      <div class="grid2">
      ${H.field("العميل *", `<select class="input" name="customer_id" required>${C.S.customers.map((c) => `<option value="${c.id}" ${pre.cust === c.id ? "selected" : ""}>${esc(c.name)} — ${esc(c.phone || "")}</option>`).join("")}</select>`)}
      ${H.field("الطلب المرتبط", `<select class="input" name="order_id"></select>`)}
      ${H.field("فني القياس", `<select class="input" name="technician_id">${H.staffOpts(H.staffWith("measurement_tech"), H.has("measurement_tech") && !H.R.visOffice() ? C.S.user.id : "")}</select>`)}
      ${H.field("الموعد *", `<input class="input" type="datetime-local" name="scheduled_at" required>`)}
      ${H.field("جوال التواصل", H.inp("contact_phone", "", 'dir="ltr"'))}
      ${H.field("العنوان / الموقع", H.inp("address", ""))}</div>
      ${H.field("ملاحظات للفني", H.area("notes", ""))}
      <label style="font-size:13px;font-weight:800;color:var(--brand-dark)">بنود القياس المطلوبة في الزيارة * <small style="font-weight:400;color:var(--muted)">(حدّد نوع كل بند ليظهر للفني النموذج المناسب — مثال: مغسلة مجلس الرجال)</small></label>
      <div class="tbl-wrap"><table><thead><tr><th>اسم البند *</th><th style="width:170px">نوع القياس *</th><th style="width:40px"></th></tr></thead><tbody id="hm-rf-items"></tbody></table></div>
      <button type="button" class="btn btn-ghost btn-sm" id="hm-rf-add">${C.icon("plus", 14)} إضافة بند قياس</button></form>`,
      `<button class="btn btn-primary" id="hm-rf-save">حفظ الموعد</button><button class="btn btn-line" data-close>إلغاء</button>`);
    ov.querySelector(".modal").classList.add("modal-wide");
    const cs = ov.querySelector("[name=customer_id]"), os = ov.querySelector("[name=order_id]");
    const fillOrders = () => { os.innerHTML = `<option value="">— بدون —</option>` + C.S.orders.filter((o) => o.customer_id === cs.value).map((o) => `<option value="${o.id}">#${o.order_no} — ${esc(o.work_type)}</option>`).join(""); };
    fillOrders(); cs.addEventListener("change", fillOrders);
    const tb = ov.querySelector("#hm-rf-items");
    const draw = () => { tb.innerHTML = items.map((it, n) => `<tr><td><input class="input" data-i="${n}" data-k="name" value="${esc(it.name)}" placeholder="مثال: مغسلة مجلس الرجال"></td><td><select class="input" data-i="${n}" data-k="type"><option value="basin" ${it.type === "basin" ? "selected" : ""}>مغسلة</option><option value="space" ${it.type === "space" ? "selected" : ""}>مساحة / فراغ مفتوح</option></select></td><td><button type="button" class="btn btn-danger btn-sm" data-rm="${n}">×</button></td></tr>`).join(""); };
    items.push({ name: "", type: "basin" }); draw();
    ov.querySelector("#hm-rf-add").onclick = () => { items.push({ name: "", type: "basin" }); draw(); };
    tb.addEventListener("input", (e) => { const t = e.target; if (t.dataset.i != null) items[t.dataset.i][t.dataset.k] = t.value; });
    tb.addEventListener("click", (e) => { const b = e.target.closest("[data-rm]"); if (b) { items.splice(+b.dataset.rm, 1); if (!items.length) items.push({ name: "", type: "basin" }); draw(); } });
    ov.querySelector("#hm-rf-save").onclick = async () => {
      const f = ov.querySelector("#hm-rf"); if (!f.reportValidity()) return;
      const x = C.formData(f);
      const clean = items.filter((i) => String(i.name || "").trim()).map((i) => ({ id: uid(), name: i.name.trim(), type: i.type === "space" ? "space" : "basin", status: "pending", data: null, photos: [], notes: "" }));
      if (!clean.length) return C.toast("أدخل بند قياس واحداً على الأقل", "err");
      const dateOnly = x.scheduled_at ? x.scheduled_at.slice(0, 10) : null;
      const cust = C.cust(x.customer_id);
      const dres = await C.sb.from("documents").insert({ kind: "measurement", customer_id: x.customer_id, order_id: x.order_id || null, title: "طلب قياس — " + (cust.name || ""), status: "scheduled", scheduled_date: dateOnly, details: x.notes || "", created_by: C.S.user.id }).select().single();
      if (dres.error) return C.toast(C.errMsg(dres.error), "err");
      const row = { customer_id: x.customer_id, order_id: x.order_id || null, document_id: dres.data.id, technician_id: x.technician_id || null, scheduled_at: x.scheduled_at ? new Date(x.scheduled_at).toISOString() : null, contact_phone: x.contact_phone || null, address: x.address || null, notes: x.notes || null, measurements: { v: 2, workflow: "pending", items: clean } };
      const r = await C.sb.from("measurement_visits").insert(row).select().single();
      if (r.error) return C.toast(C.errMsg(r.error), "err");
      C.closeModal(); C.toast("تم تسجيل موعد القياس ✓", "ok");
      await C.refresh(); location.hash = "#/visit/" + r.data.id;
    };
  }

  // ------------------------------------------------------------------ نموذج المغسلة: الرسم التوضيحي التلقائي 2D
  const WALL_MODES = [["right", "جدار يمين واليسار مفتوح"], ["left", "جدار يسار واليمين مفتوح"], ["both", "المغسلة بين جدارين"], ["open", "الجهتان مفتوحتان"]];
  const OBSTACLES = [["door", "باب / كتف باب"], ["window", "نافذة"], ["column", "عمود"], ["protrusion", "بروز في الجدار"], ["cavity", "تجويف في الجدار"], ["switch", "مفتاح كهرباء"], ["outlet", "فيش كهرباء"], ["mirror_light", "تأسيس إنارة مرآة"], ["skirting", "وزرة أرضية"], ["pipes", "تمديدات ظاهرة"], ["level_diff", "اختلاف مستوى الجدار"], ["other", "عوائق أخرى"]];
  const SITE_ST = [["complete", "التشطيبات مكتملة"], ["incomplete", "التشطيبات غير مكتملة"], ["no_tiles", "البلاط غير منفذ"], ["plumbing_incomplete", "السباكة غير مكتملة"], ["ready_final", "الموقع جاهز للقياس النهائي"], ["needs_remeasure", "الموقع يحتاج إلى إعادة قياس"]];
  const N = (v) => { const n = Number(v); return isFinite(n) && n > 0 ? n : 0; };

  function basinSVG(d, big) {
    const W = N(d.width_total) || 120, D = N(d.depth) || 60, WH = N(d.wall_height) || 270, CH = N(d.counter_height) || 90;
    const sc = (big ? 3.2 : 2.2), pw = W * sc + 120, ph = D * sc + 90, ox = 70, oy = 40;
    const wall = (x1, y1, x2, y2) => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#4a1416" stroke-width="7" stroke-linecap="square"/>`;
    let s = `<rect x="${ox}" y="${oy}" width="${W * sc}" height="${D * sc}" fill="#faf5f4" stroke="#7e1416" stroke-width="1.5"/>`;
    s += wall(ox, oy, ox + W * sc, oy); // الجدار الخلفي دائماً
    if (d.wall_mode === "right" || d.wall_mode === "both") s += wall(ox + W * sc, oy, ox + W * sc, oy + D * sc);
    if (d.wall_mode === "left" || d.wall_mode === "both") s += wall(ox, oy, ox, oy + D * sc);
    s += `<text x="${ox + W * sc / 2}" y="${oy - 22}" text-anchor="middle" font-size="12" fill="#2a1a1b">العرض ${W} سم</text><line x1="${ox}" y1="${oy - 12}" x2="${ox + W * sc}" y2="${oy - 12}" stroke="#999" stroke-width="1"/><line x1="${ox}" y1="${oy - 16}" x2="${ox}" y2="${oy - 8}" stroke="#999"/><line x1="${ox + W * sc}" y1="${oy - 16}" x2="${ox + W * sc}" y2="${oy - 8}" stroke="#999"/>`;
    s += `<text x="${ox - 14}" y="${oy + D * sc / 2}" text-anchor="middle" font-size="12" fill="#2a1a1b" transform="rotate(-90 ${ox - 14} ${oy + D * sc / 2})">العمق ${D} سم</text>`;
    const offX = (off) => ox + W * sc - N(off) * sc; // البعد عن الطرف المرجعي (الجدار الأيمن)
    if (d.drain_location && d.drain_location !== "none") {
      const dy = d.drain_location === "wall" ? oy + 8 : oy + D * sc / 2;
      s += `<circle cx="${offX(d.drain_offset)}" cy="${dy}" r="8" fill="none" stroke="#1d6fe0" stroke-width="2.5"/><text x="${offX(d.drain_offset)}" y="${dy + 3.5}" text-anchor="middle" font-size="9" fill="#1d6fe0">ص</text>`;
    }
    if (N(d.water_hot_offset) || N(d.water_hot_height)) s += `<circle cx="${offX(d.water_hot_offset)}" cy="${oy + 14}" r="6" fill="#d63b3b"/>`;
    if (N(d.water_cold_offset) || N(d.water_cold_height)) s += `<circle cx="${offX(d.water_cold_offset)}" cy="${oy + 30}" r="6" fill="#1d6fe0"/>`;
    (d.obstacles || []).forEach((o) => { if (!o.type) return; const ow = (N(o.width) || 20) * sc; s += `<rect x="${offX(o.from_edge) - ow}" y="${oy + 2}" width="${ow}" height="10" fill="#d63b3b" opacity=".55"/><text x="${offX(o.from_edge) - ow / 2}" y="${oy + 26}" text-anchor="middle" font-size="8.5" fill="#d63b3b">${esc(obLabel(o.type))}</text>`; });
    // الواجهة الأمامية
    const eh = WH * sc * 0.55, ey = 40, ex = 70, ew = W * sc;
    let e = `<rect x="${ex}" y="${ey}" width="${ew}" height="${eh}" fill="#faf5f4" stroke="#7e1416" stroke-width="1.5"/>`;
    const yOf = (h) => ey + eh - N(h) * sc * 0.55;
    e += `<line x1="${ex}" y1="${yOf(CH)}" x2="${ex + ew}" y2="${yOf(CH)}" stroke="#4a1416" stroke-width="5"/><text x="${ex + ew + 6}" y="${yOf(CH) + 4}" font-size="11" fill="#4a1416">سطح المغسلة ${CH} سم</text>`;
    e += `<text x="${ex - 12}" y="${ey + eh / 2}" text-anchor="middle" font-size="12" fill="#2a1a1b" transform="rotate(-90 ${ex - 12} ${ey + eh / 2})">ارتفاع الجدار ${WH} سم</text>`;
    if (d.drain_location && d.drain_location !== "none") e += `<circle cx="${ex + (ew - N(d.drain_offset) * sc)}" cy="${yOf(d.drain_height)}" r="8" fill="none" stroke="#1d6fe0" stroke-width="2.5"/><text x="${ex + (ew - N(d.drain_offset) * sc)}" y="${yOf(d.drain_height) - 12}" text-anchor="middle" font-size="9.5" fill="#1d6fe0">صرف ↑${N(d.drain_height)}سم</text>`;
    if (N(d.water_hot_height)) e += `<circle cx="${ex + (ew - N(d.water_hot_offset) * sc)}" cy="${yOf(d.water_hot_height)}" r="6" fill="#d63b3b"/><text x="${ex + (ew - N(d.water_hot_offset) * sc)}" y="${yOf(d.water_hot_height) - 10}" text-anchor="middle" font-size="9" fill="#d63b3b">حار ${N(d.water_hot_height)}</text>`;
    if (N(d.water_cold_height)) e += `<circle cx="${ex + (ew - N(d.water_cold_offset) * sc)}" cy="${yOf(d.water_cold_height)}" r="6" fill="#1d6fe0"/><text x="${ex + (ew - N(d.water_cold_offset) * sc)}" y="${yOf(d.water_cold_height) - 10}" text-anchor="middle" font-size="9" fill="#1d6fe0">بارد ${N(d.water_cold_height)}</text>`;
    (d.obstacles || []).forEach((o) => { if (!o.type) return; const ow = (N(o.width) || 20) * sc, oh = (N(o.height) || 20) * sc * 0.55, x = ex + (ew - N(o.from_edge) * sc) - ow, y = yOf(o.from_floor) - oh; e += `<rect x="${x}" y="${y}" width="${ow}" height="${oh}" fill="#d63b3b" opacity=".45"/><text x="${x + ow / 2}" y="${y - 4}" text-anchor="middle" font-size="8.5" fill="#d63b3b">${esc(obLabel(o.type))}</text>`; });
    return { plan: `<svg viewBox="0 0 ${pw} ${ph}" width="100%" style="max-width:${pw}px" xmlns="http://www.w3.org/2000/svg">${s}</svg>`, elev: `<svg viewBox="0 0 ${ew + 170} ${eh + 80}" width="100%" style="max-width:${ew + 170}px" xmlns="http://www.w3.org/2000/svg">${e}</svg>` };
  }
  const obLabel = (t) => (OBSTACLES.find((o) => o[0] === t) || [t, t])[1];

  // ------------------------------------------------------------------ نموذج المغسلة التفاعلي
  function basinForm(v, it, m, canEdit) {
    const d = Object.assign({ wall_mode: "right", obstacles: [] }, it.data || {});
    const root = overlay(`رفع قياسات مغسلة — ${esc(it.name)} · زيارة #${v.visit_no}`);
    const nf = (k, l, ph) => `<div class="field"><label>${l}</label><input class="input hm-b" data-k="${k}" type="number" step="0.1" min="0" value="${d[k] != null ? d[k] : ""}" placeholder="${ph || "سم"}" ${canEdit ? "" : "disabled"}></div>`;
    const wallSVG = (mode) => { const wl = mode === "left" || mode === "both", wr = mode === "right" || mode === "both"; return `<svg viewBox="0 0 90 66" width="82" xmlns="http://www.w3.org/2000/svg"><rect x="16" y="12" width="58" height="38" fill="#faf5f4" stroke="#c9b6b5"/><rect x="24" y="20" width="42" height="14" rx="3" fill="#e8d8d6" stroke="#7e1416"/><line x1="16" y1="12" x2="74" y2="12" stroke="#4a1416" stroke-width="5"/>${wl ? '<line x1="16" y1="12" x2="16" y2="50" stroke="#4a1416" stroke-width="5"/>' : ""}${wr ? '<line x1="74" y1="12" x2="74" y2="50" stroke="#4a1416" stroke-width="5"/>' : ""}</svg>`; };
    const obsHTML = () => OBSTACLES.map(([k, l]) => { const o = (d.obstacles || []).find((z) => z.type === k) || {}; const on = !!(d.obstacles || []).find((z) => z.type === k); return `<div class="hm-ob ${on ? "on" : ""}" data-ob="${k}">
      <label class="check"><input type="checkbox" class="hm-ob-ch" data-ob="${k}" ${on ? "checked" : ""} ${canEdit ? "" : "disabled"}> ${l}</label>
      <div class="hm-ob-f" ${on ? "" : "hidden"}>
        <input class="input hm-b" data-ob="${k}" data-ok="width" type="number" step="0.1" min="0" placeholder="العرض سم" value="${o.width || ""}" ${canEdit ? "" : "disabled"}>
        <input class="input hm-b" data-ob="${k}" data-ok="height" type="number" step="0.1" min="0" placeholder="الارتفاع سم" value="${o.height || ""}" ${canEdit ? "" : "disabled"}>
        <input class="input hm-b" data-ob="${k}" data-ok="from_floor" type="number" step="0.1" min="0" placeholder="ارتفاعه عن الأرض سم" value="${o.from_floor || ""}" ${canEdit ? "" : "disabled"}>
        <input class="input hm-b" data-ob="${k}" data-ok="from_edge" type="number" step="0.1" min="0" placeholder="بعده عن الطرف المرجعي سم" value="${o.from_edge || ""}" ${canEdit ? "" : "disabled"}>
      </div></div>`; }).join("");
    root.body.innerHTML = `
      <div class="hm-sec"><h4>1 · وضع المغسلة بالنسبة للجدران</h4><div class="hm-walls">${WALL_MODES.map(([k, l]) => `<button type="button" class="hm-wall ${d.wall_mode === k ? "on" : ""}" data-wm="${k}" ${canEdit ? "" : "disabled"}>${wallSVG(k)}<span>${l}</span></button>`).join("")}</div></div>
      <div class="hm-sec"><h4>2 · القياسات المعمارية (سم)</h4><div class="hm-grid">
        ${nf("width_total", "العرض الإجمالي للمساحة *")}${nf("depth", "العمق المتاح *")}${nf("wall_height", "ارتفاع الجدار (أرضية→سقف) *")}${nf("counter_height", "ارتفاع سطح المغسلة المطلوب *")}
        ${d.wall_mode === "right" || d.wall_mode === "both" ? nf("right_wall_depth", "عمق الجدار الأيمن") : ""}
        ${d.wall_mode === "left" || d.wall_mode === "both" ? nf("left_wall_depth", "عمق الجدار الأيسر") : ""}
        ${d.wall_mode === "both" ? nf("front_width", "العرض الأمامي بين الجدارين") + nf("back_width", "العرض الخلفي بين الجدارين") : ""}
        <div class="field"><label>استقامة الجدران والزوايا</label><select class="input hm-b" data-k="walls_straight" ${canEdit ? "" : "disabled"}><option value="">—</option><option value="straight" ${d.walls_straight === "straight" ? "selected" : ""}>مستقيمة</option><option value="not_straight" ${d.walls_straight === "not_straight" ? "selected" : ""}>غير مستقيمة (فرق بالمقاسات)</option></select></div>
      </div></div>
      <div class="hm-sec"><h4>3 · السباكة والتصريف</h4><div class="hm-grid">
        <div class="field"><label>موقع التصريف *</label><select class="input hm-b" data-k="drain_location" ${canEdit ? "" : "disabled"}><option value="">—</option><option value="wall" ${d.drain_location === "wall" ? "selected" : ""}>في الجدار</option><option value="floor" ${d.drain_location === "floor" ? "selected" : ""}>في الأرضية</option><option value="none" ${d.drain_location === "none" ? "selected" : ""}>لم يتم تأسيسه</option></select></div>
        ${nf("drain_height", "ارتفاع مركز فتحة التصريف عن الأرضية")}${nf("drain_offset", "بعد فتحة التصريف عن الطرف المرجعي")}${nf("drain_count", "عدد فتحات التصريف")}
        ${nf("water_hot_height", "ارتفاع تمديد المياه الحارة")}${nf("water_hot_offset", "بعد المياه الحارة عن الطرف المرجعي")}
        ${nf("water_cold_height", "ارتفاع تمديد المياه الباردة")}${nf("water_cold_offset", "بعد المياه الباردة عن الطرف المرجعي")}
        <div class="field"><label>تمديدات إضافية تؤثر على التصميم</label><input class="input hm-b" data-k="extra_plumbing" value="${esc(d.extra_plumbing || "")}" ${canEdit ? "" : "disabled"}></div>
      </div></div>
      <div class="hm-sec"><h4>4 · العوائق والعناصر الموجودة</h4><div class="hm-obs">${obsHTML()}</div></div>
      <div class="hm-sec"><h4>5 · حالة الموقع ونوع القياس</h4><div class="hm-grid">
        <div class="field"><label>حالة الموقع *</label><select class="input hm-b" data-k="site_status" ${canEdit ? "" : "disabled"}><option value="">—</option>${SITE_ST.map(([k, l]) => `<option value="${k}" ${d.site_status === k ? "selected" : ""}>${l}</option>`).join("")}</select></div>
        <div class="field"><label>نوع القياس *</label><select class="input hm-b" data-k="stage" ${canEdit ? "" : "disabled"}><option value="initial" ${d.stage !== "final" ? "selected" : ""}>قياس مبدئي</option><option value="final" ${d.stage === "final" ? "selected" : ""}>قياس نهائي معتمد للتنفيذ</option></select></div>
        <div class="field" style="grid-column:1/-1"><label>ملاحظات</label><textarea class="input hm-b" data-k="notes" ${canEdit ? "" : "disabled"}>${esc(d.notes || "")}</textarea></div>
      </div></div>
      <div class="hm-sec"><h4>6 · صور الموقع للبند</h4><div id="hm-ph"></div>${canEdit ? `<input type="file" class="input" id="hm-ph-in" accept="image/*" multiple>` : ""}</div>
      <div class="hm-sec"><h4>الرسم التوضيحي التلقائي</h4><div class="hm-draws"><div><b>مسقط أفقي</b><div id="hm-svg-plan"></div></div><div><b>واجهة أمامية</b><div id="hm-svg-elev"></div></div></div></div>`;
    const redraw = () => { const sv = basinSVG(d); root.body.querySelector("#hm-svg-plan").innerHTML = sv.plan; root.body.querySelector("#hm-svg-elev").innerHTML = sv.elev; };
    const drawPhotos = async () => {
      const h = root.body.querySelector("#hm-ph");
      const urls = await signedUrls(it.photos || []);
      h.innerHTML = `<div class="ph">${(it.photos || []).map((p, n) => `<span style="position:relative;display:inline-block"><img src="${urls[p] || ""}" style="width:110px;height:82px;object-fit:cover;border-radius:6px;border:1px solid #ddd">${canEdit ? `<button class="btn btn-danger btn-sm hm-ph-del" data-n="${n}" style="position:absolute;top:2px;left:2px;padding:0 6px">×</button>` : ""}</span>`).join("") || '<span class="p2-muted">لا توجد صور</span>'}</div>`;
      h.querySelectorAll(".hm-ph-del").forEach((b) => (b.onclick = () => { it.photos.splice(+b.dataset.n, 1); drawPhotos(); }));
    };
    redraw(); drawPhotos();
    root.body.addEventListener("input", (e) => { const t = e.target; if (!t.classList.contains("hm-b") || t.dataset.ok) return; const k = t.dataset.k; d[k] = t.type === "number" ? (t.value === "" ? null : Number(t.value)) : t.value; redraw(); });
    root.body.addEventListener("input", (e) => { const t = e.target; if (!t.dataset.ok) return; const o = (d.obstacles = d.obstacles || []).find((z) => z.type === t.dataset.ob); if (o) { o[t.dataset.ok] = t.value === "" ? null : Number(t.value); redraw(); } });
    root.body.addEventListener("change", (e) => {
      const t = e.target;
      if (t.classList.contains("hm-ob-ch")) {
        d.obstacles = d.obstacles || [];
        const box = t.closest(".hm-ob");
        if (t.checked) { d.obstacles.push({ type: t.dataset.ob }); box.classList.add("on"); box.querySelector(".hm-ob-f").hidden = false; }
        else { d.obstacles = d.obstacles.filter((z) => z.type !== t.dataset.ob); box.classList.remove("on"); box.querySelector(".hm-ob-f").hidden = true; }
        redraw();
      }
      if (t.id === "hm-ph-in") { P2().upload(t.files, `visits/${v.id}/${it.id}`).then((ps) => { it.photos = (it.photos || []).concat(ps); t.value = ""; drawPhotos(); }); }
      if (t.classList.contains("hm-b") && t.tagName === "SELECT") { d[t.dataset.k] = t.value; redraw(); }
    });
    root.body.querySelectorAll(".hm-wall").forEach((b) => (b.onclick = () => { d.wall_mode = b.dataset.wm; saveDraft(true); openItemForm(v.id, it.id, canEdit); }));
    const collect = () => { it.data = d; };
    root.foot.innerHTML = canEdit
      ? `<button class="btn btn-line" id="hm-b-draft">${C.icon("save", 16)} حفظ مسودة</button><button class="btn btn-primary" id="hm-b-submit">${C.icon("check", 16)} إرسال للمراجعة</button><button class="btn btn-ghost" id="hm-b-close">إغلاق</button>`
      : `<button class="btn btn-ghost" id="hm-b-close">إغلاق</button>`;
    root.foot.querySelector("#hm-b-close").onclick = () => root.close();
    const saveDraft = (silent) => { collect(); it.status = it.status === "submitted" || it.status === "approved" ? it.status : "draft"; return saveMeas(v, Object.assign({}, m, { workflow: m.workflow === "pending" ? "measuring" : m.workflow }), null, silent ? null : "حفظ مسودة — " + it.name).then((ok) => { if (ok && !silent) { C.toast("تم حفظ المسودة", "ok"); C.refresh(); } return ok; }); };
    if (canEdit) {
      root.foot.querySelector("#hm-b-draft").onclick = () => saveDraft(false);
      root.foot.querySelector("#hm-b-submit").onclick = async () => {
        collect();
        const miss = [];
        if (!N(d.width_total)) miss.push("العرض الإجمالي"); if (!N(d.depth)) miss.push("العمق"); if (!N(d.wall_height)) miss.push("ارتفاع الجدار"); if (!N(d.counter_height)) miss.push("ارتفاع سطح المغسلة");
        if (!d.drain_location) miss.push("موقع التصريف"); if (!d.site_status) miss.push("حالة الموقع");
        if (miss.length) return C.toast("أكمل الحقول الإلزامية: " + miss.join("، "), "err");
        it.status = "submitted"; it.submitted_at = new Date().toISOString();
        const allSub = m.items.every((z) => ["submitted", "approved"].includes(z.status));
        const wf = allSub ? "review" : "measuring";
        const extra = v.status === "scheduled" || v.status === "on_the_way" ? { status: "in_progress" } : null;
        if (await saveMeas(v, Object.assign({}, m, { workflow: wf }), extra, "إرسال البند للمراجعة — " + it.name)) { C.toast(allSub ? "اكتملت البنود — أُرسلت القياسات للمراجعة ✓" : "تم إرسال البند للمراجعة ✓", "ok"); root.close(); C.refresh(); }
      };
    }
  }

  // ------------------------------------------------------------------ أدوات مشتركة
  function overlay(title) {
    const root = document.createElement("div"); root.className = "hm-ov";
    root.innerHTML = `<div class="hm-ov-bar"><b>${title}</b><span style="flex:1"></span><button class="btn btn-ghost btn-sm hm-ov-x">✕ إغلاق</button></div><div class="hm-ov-body"></div><div class="hm-ov-foot"></div>`;
    document.body.appendChild(root); document.body.style.overflow = "hidden";
    const close = () => { root.remove(); document.body.style.overflow = ""; };
    root.querySelector(".hm-ov-x").onclick = close;
    return { root, body: root.querySelector(".hm-ov-body"), foot: root.querySelector(".hm-ov-foot"), close };
  }
  const _urls = {};
  async function signedUrls(paths) {
    const need = (paths || []).filter((p) => p && !_urls[p] && !/^(data:|https?:)/.test(p));
    if (need.length) { try { const r = await C.sb.storage.from("hm-files").createSignedUrls(need, 3600); (r.data || []).forEach((u) => { if (u.signedUrl) _urls[u.path] = u.signedUrl; }); } catch (e) {} }
    const o = {}; (paths || []).forEach((p) => (o[p] = _urls[p] || p)); return o;
  }

  // ------------------------------------------------------------------ المساحات المفتوحة: توليد SVG من بيانات المخطط (للتقرير والمعاينة)
  const SYMBOLS = [["door", "باب مفرد"], ["door2", "باب مزدوج"], ["window", "نافذة"], ["column", "عمود مربع"], ["column_c", "عمود دائري"], ["arch", "قوس / فتحة"], ["stairs", "سلالم"], ["protrusion", "بروز"], ["cavity", "تجويف"], ["switch", "مفتاح كهرباء"], ["outlet", "فيش كهرباء"], ["light", "نقطة إنارة"], ["ac", "نقطة تكييف"], ["water", "تغذية مياه"], ["drain", "نقطة تصريف"], ["level", "منسوب مختلف"], ["note", "ملاحظة"]];
  const symLabel = (t) => (SYMBOLS.find((s) => s[0] === t) || [t, t])[1];
  const polyArea = (pts) => { let a = 0; for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; a += p.x * q.y - q.x * p.y; } return Math.abs(a) / 2; };
  const polyPer = (pts, closed) => { let p = 0; const n = closed ? pts.length : pts.length - 1; for (let i = 0; i < n; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; p += Math.hypot(b.x - a.x, b.y - a.y); } return p; };

  function symSVG(s, sc) {
    const x = s.x * sc, y = s.y * sc, c = "#1d6fe0";
    const g = (inner) => `<g>${inner}<text x="${x}" y="${y - 10}" text-anchor="middle" font-size="9" fill="${c}">${esc(symLabel(s.type))}</text></g>`;
    switch (s.type) {
      case "door": return g(`<path d="M ${x - 14} ${y} A 14 14 0 0 1 ${x} ${y - 14}" fill="none" stroke="${c}" stroke-width="1.5"/><line x1="${x - 14}" y1="${y}" x2="${x}" y2="${y}" stroke="${c}" stroke-width="3"/>`);
      case "door2": return g(`<path d="M ${x - 14} ${y} A 14 14 0 0 1 ${x} ${y - 14} M ${x + 14} ${y} A 14 14 0 0 0 ${x} ${y - 14}" fill="none" stroke="${c}" stroke-width="1.5"/><line x1="${x - 14}" y1="${y}" x2="${x + 14}" y2="${y}" stroke="${c}" stroke-width="3"/>`);
      case "window": return g(`<rect x="${x - 12}" y="${y - 4}" width="24" height="8" fill="none" stroke="${c}" stroke-width="1.5"/><line x1="${x - 12}" y1="${y}" x2="${x + 12}" y2="${y}" stroke="${c}"/>`);
      case "column": return g(`<rect x="${x - 8}" y="${y - 8}" width="16" height="16" fill="#1d6fe033" stroke="${c}" stroke-width="1.5"/>`);
      case "column_c": return g(`<circle cx="${x}" cy="${y}" r="8" fill="#1d6fe033" stroke="${c}" stroke-width="1.5"/>`);
      case "arch": return g(`<path d="M ${x - 12} ${y} A 12 12 0 0 1 ${x + 12} ${y}" fill="none" stroke="${c}" stroke-width="2"/>`);
      case "stairs": return g(`<rect x="${x - 12}" y="${y - 10}" width="24" height="20" fill="none" stroke="${c}"/><line x1="${x - 12}" y1="${y - 3}" x2="${x + 12}" y2="${y - 3}" stroke="${c}"/><line x1="${x - 12}" y1="${y + 4}" x2="${x + 12}" y2="${y + 4}" stroke="${c}"/>`);
      case "protrusion": return g(`<rect x="${x - 10}" y="${y - 6}" width="20" height="12" fill="#d63b3b33" stroke="#d63b3b"/>`);
      case "cavity": return g(`<rect x="${x - 10}" y="${y - 6}" width="20" height="12" fill="none" stroke="#d63b3b" stroke-dasharray="3"/>`);
      case "switch": return g(`<circle cx="${x}" cy="${y}" r="5" fill="none" stroke="${c}"/><text x="${x}" y="${y + 3}" text-anchor="middle" font-size="8" fill="${c}">م</text>`);
      case "outlet": return g(`<circle cx="${x}" cy="${y}" r="5" fill="none" stroke="${c}"/><text x="${x}" y="${y + 3}" text-anchor="middle" font-size="8" fill="${c}">ف</text>`);
      case "light": return g(`<circle cx="${x}" cy="${y}" r="6" fill="none" stroke="#e6b422" stroke-width="2"/><text x="${x}" y="${y + 3}" text-anchor="middle" font-size="8" fill="#e6b422">إ</text>`);
      case "ac": return g(`<rect x="${x - 12}" y="${y - 5}" width="24" height="10" rx="3" fill="none" stroke="${c}"/><text x="${x}" y="${y + 3}" text-anchor="middle" font-size="7" fill="${c}">AC</text>`);
      case "water": return g(`<circle cx="${x}" cy="${y}" r="5" fill="#1d6fe0"/>`);
      case "drain": return g(`<circle cx="${x}" cy="${y}" r="6" fill="none" stroke="#1d6fe0" stroke-width="2"/><text x="${x}" y="${y + 3}" text-anchor="middle" font-size="8" fill="#1d6fe0">ص</text>`);
      case "level": return g(`<path d="M ${x - 10} ${y + 6} L ${x} ${y - 8} L ${x + 10} ${y + 6} z" fill="none" stroke="#e6b422" stroke-width="2"/>`);
      case "note": return g(`<circle cx="${x}" cy="${y}" r="7" fill="#e6b422"/><text x="${x}" y="${y + 3}" text-anchor="middle" font-size="9" fill="#fff">!</text>`);
      default: return g(`<circle cx="${x}" cy="${y}" r="5" fill="${c}"/>`);
    }
  }
  function spaceSVG(d) {
    const pts = d.points || [];
    if (!pts.length) return '<div class="p2-muted">لا يوجد مخطط</div>';
    const minX = Math.min(...pts.map((p) => p.x)), minY = Math.min(...pts.map((p) => p.y)), maxX = Math.max(...pts.map((p) => p.x)), maxY = Math.max(...pts.map((p) => p.y));
    const sc = Math.min(500 / Math.max(1, maxX - minX + 80), 380 / Math.max(1, maxY - minY + 80));
    const ox = 50 - minX * sc, oy = 40 - minY * sc;
    const P = (p) => `${p.x * sc + ox},${p.y * sc + oy}`;
    let s = `<polygon points="${pts.map(P).join(" ")}" fill="#faf5f4" stroke="#4a1416" stroke-width="3" stroke-linejoin="round"/>`;
    const n = d.closed ? pts.length : pts.length - 1;
    for (let i = 0; i < n; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      const mx = (a.x + b.x) / 2 * sc + ox, my = (a.y + b.y) / 2 * sc + oy, len = Math.round(Math.hypot(b.x - a.x, b.y - a.y));
      s += `<text x="${mx}" y="${my - 5}" text-anchor="middle" font-size="10" fill="#7e1416" font-weight="700">${len}</text>`;
    }
    (d.symbols || []).forEach((sy) => { s += `<g transform="translate(${ox},${oy})">${symSVG(sy, sc)}</g>`; });
    const w = (maxX - minX) * sc + 100, h = (maxY - minY) * sc + 80;
    return `<svg viewBox="0 0 ${w} ${h}" width="100%" style="max-width:${w}px" xmlns="http://www.w3.org/2000/svg">${s}</svg>`;
  }

  // ------------------------------------------------------------------ محرر رسم المساحات المفتوحة (2D)
  function spaceForm(v, it, m, canEdit) {
    const d = Object.assign({ points: [], closed: false, symbols: [] }, it.data || {});
    const root = overlay(`رفع قياسات مساحة — ${esc(it.name)} · زيارة #${v.visit_no}`);
    let tool = "select", z = 0.8, hist = [], dragPt = null, dragSym = null, rectStart = null, selSym = null;
    root.body.innerHTML = `<div class="hm-ed">
      <div class="hm-ed-tools">
        <button data-t="select" class="on">تحديد/تحريك</button><button data-t="poly">رسم حر (جدران)</button><button data-t="rect">مستطيل</button><button data-t="square">مربع</button><button data-t="lshape">شكل L</button>
        <span class="hm-sep"></span>${SYMBOLS.map((s) => `<button data-t="sym:${s[0]}" title="${esc(s[1])}">${esc(s[1])}</button>`).join("")}
        <span class="hm-sep"></span><button data-t="erase">حذف عنصر</button><button id="hm-undo">↶ تراجع</button><button id="hm-zin">＋</button><button id="hm-zout">−</button>
      </div>
      <div class="hm-ed-main"><canvas id="hm-cv" width="860" height="520"></canvas>
      <div class="hm-ed-side">
        <div class="hm-kv"><div>المساحة: <b id="hm-area">—</b> م²</div><div>المحيط: <b id="hm-per">—</b> م.ط</div></div>
        <div id="hm-sym-props"></div>
        <div class="field"><label>ارتفاع السقف (سم) *</label><input class="input" id="hm-ceil" type="number" step="1" min="0" value="${d.ceiling_height || ""}"></div>
        <div class="field"><label>ارتفاع الجبس (إن وجد)</label><input class="input" id="hm-gyp" type="number" step="1" min="0" value="${d.gypsum_height || ""}"></div>
        <div class="field"><label>سماكة الجدران (سم)</label><input class="input" id="hm-thk" type="number" step="1" min="0" value="${d.wall_thickness || ""}"></div>
        <div class="field"><label>اختلاف ارتفاعات الأسقف</label><input class="input" id="hm-cdiff" value="${esc(d.ceiling_diff || "")}"></div>
        <div class="field"><label>اختلاف مناسيب الأرضيات</label><input class="input" id="hm-fdiff" value="${esc(d.floor_diff || "")}"></div>
        <div class="field"><label>حالة التشطيبات *</label><select class="input" id="hm-fin"><option value="">—</option>${SITE_ST.map(([k, l]) => `<option value="${k}" ${d.finish_status === k ? "selected" : ""}>${l}</option>`).join("")}</select></div>
        <div class="field"><label>نوع القياس</label><select class="input" id="hm-stage"><option value="initial" ${d.stage !== "final" ? "selected" : ""}>قياس مبدئي</option><option value="final" ${d.stage === "final" ? "selected" : ""}>قياس نهائي</option></select></div>
        <div class="field"><label>ملاحظات فنية ومعمارية</label><textarea class="input" id="hm-notes">${esc(d.notes || "")}</textarea></div>
        <div class="field"><label>صور الموقع للبند</label><div id="hm-ph"></div>${canEdit ? '<input type="file" class="input" id="hm-ph-in" accept="image/*" multiple>' : ""}</div>
      </div></div></div>`;
    const cv = root.body.querySelector("#hm-cv"), g = cv.getContext("2d");
    const snap = () => { hist.push(JSON.stringify({ points: d.points, closed: d.closed, symbols: d.symbols })); if (hist.length > 50) hist.shift(); };
    const sx = (x) => x * z, toCm = (px) => Math.round(px / z / 5) * 5;
    const stats = () => {
      root.body.querySelector("#hm-area").textContent = d.closed && d.points.length > 2 ? (polyArea(d.points) / 10000).toFixed(2) : "—";
      root.body.querySelector("#hm-per").textContent = d.points.length > 1 ? (polyPer(d.points, d.closed) / 100).toFixed(2) : "—";
    };
    function draw() {
      g.clearRect(0, 0, cv.width, cv.height); g.fillStyle = "#fff"; g.fillRect(0, 0, cv.width, cv.height);
      g.strokeStyle = "#eee"; g.lineWidth = 1;
      for (let x = 0; x < cv.width; x += 20 * z) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, cv.height); g.stroke(); }
      for (let y = 0; y < cv.height; y += 20 * z) { g.beginPath(); g.moveTo(0, y); g.lineTo(cv.width, y); g.stroke(); }
      const pts = d.points;
      if (pts.length) {
        g.beginPath(); g.moveTo(sx(pts[0].x), sx(pts[0].y));
        for (let i = 1; i < pts.length; i++) g.lineTo(sx(pts[i].x), sx(pts[i].y));
        if (d.closed) { g.closePath(); g.fillStyle = "#faf5f4"; g.fill(); }
        g.strokeStyle = "#4a1416"; g.lineWidth = Math.max(2, ((d.wall_thickness || 15) / 5) * z); g.stroke();
        const n = d.closed ? pts.length : pts.length - 1;
        g.fillStyle = "#7e1416"; g.font = "bold 11px Tajawal"; g.textAlign = "center";
        for (let i = 0; i < n; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; g.fillText(Math.round(Math.hypot(b.x - a.x, b.y - a.y)) + "", sx((a.x + b.x) / 2), sx((a.y + b.y) / 2) - 6); }
        pts.forEach((p, i) => { g.beginPath(); g.arc(sx(p.x), sx(p.y), 5, 0, 7); g.fillStyle = i === 0 ? "#d63b3b" : "#1d6fe0"; g.fill(); });
      }
      (d.symbols || []).forEach((s) => {
        g.save(); g.translate(sx(s.x), sx(s.y));
        g.fillStyle = "#1d6fe0"; g.strokeStyle = "#1d6fe0"; g.lineWidth = 2;
        if (s.type.startsWith("door")) { g.beginPath(); g.arc(0, 0, 13, Math.PI, 1.5 * Math.PI); g.stroke(); g.fillRect(s.type === "door2" ? -13 : -13, -2, s.type === "door2" ? 26 : 13, 3); }
        else if (s.type === "window") { g.strokeRect(-12, -4, 24, 8); }
        else if (s.type === "column") { g.fillRect(-8, -8, 16, 16); }
        else if (s.type === "column_c") { g.beginPath(); g.arc(0, 0, 8, 0, 7); g.fill(); }
        else if (s.type === "arch") { g.beginPath(); g.arc(0, 0, 12, Math.PI, 0); g.stroke(); }
        else if (s.type === "stairs") { g.strokeRect(-12, -10, 24, 20); g.beginPath(); g.moveTo(-12, -3); g.lineTo(12, -3); g.moveTo(-12, 4); g.lineTo(12, 4); g.stroke(); }
        else if (s.type === "protrusion") { g.fillStyle = "#d63b3b88"; g.fillRect(-10, -6, 20, 12); }
        else if (s.type === "cavity") { g.strokeStyle = "#d63b3b"; g.setLineDash([3]); g.strokeRect(-10, -6, 20, 12); g.setLineDash([]); }
        else { g.beginPath(); g.arc(0, 0, 6, 0, 7); if (s.type === "level" || s.type === "note") g.fillStyle = "#e6b422"; g.fill(); }
        if (selSym === s) { g.strokeStyle = "#e6b422"; g.strokeRect(-16, -26, 32, 44); }
        g.fillStyle = "#1d6fe0"; g.font = "9px Tajawal"; g.textAlign = "center"; g.fillText(symLabel(s.type), 0, -12);
        g.restore();
      });
      stats();
    }
    const evPos = (e) => { const r = cv.getBoundingClientRect(); return { x: toCm(e.clientX - r.left), y: toCm(e.clientY - r.top) }; };
    const hitPt = (p) => d.points.findIndex((q) => Math.hypot(q.x - p.x, q.y - p.y) * z < 10);
    const hitSym = (p) => (d.symbols || []).find((s) => Math.abs(s.x - p.x) * z < 16 && Math.abs(s.y - p.y) * z < 16);
    const hitEdge = (p) => { const n = d.closed ? d.points.length : d.points.length - 1; for (let i = 0; i < n; i++) { const a = d.points[i], b = d.points[(i + 1) % d.points.length]; const t = Math.max(0, Math.min(1, ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / (Math.hypot(b.x - a.x, b.y - a.y) ** 2 || 1))); const dx = p.x - (a.x + t * (b.x - a.x)), dy = p.y - (a.y + t * (b.y - a.y)); if (Math.hypot(dx, dy) * z < 8) return i; } return -1; };
    const propsPanel = () => {
      const h = root.body.querySelector("#hm-sym-props");
      if (!selSym) { h.innerHTML = ""; return; }
      const s = selSym, p = s.props || (s.props = {});
      h.innerHTML = `<div class="hm-props"><b>${esc(symLabel(s.type))}</b>
        <input class="input" data-p="width" type="number" placeholder="العرض سم" value="${p.width || ""}">
        ${["window"].includes(s.type) ? `<input class="input" data-p="height" type="number" placeholder="الارتفاع سم" value="${p.height || ""}"><input class="input" data-p="from_floor" type="number" placeholder="ارتفاعه عن الأرض سم" value="${p.from_floor || ""}">` : ""}
        ${["door", "door2"].includes(s.type) ? `<input class="input" data-p="height" type="number" placeholder="الارتفاع سم" value="${p.height || ""}"><select class="input" data-p="open_dir"><option value="">اتجاه الفتح</option><option ${p.open_dir === "داخل" ? "selected" : ""}>داخل</option><option ${p.open_dir === "خارج" ? "selected" : ""}>خارج</option></select>` : ""}
        <input class="input" data-p="from_corner" type="number" placeholder="بعده عن أقرب زاوية سم" value="${p.from_corner || ""}">
        <input class="input" data-p="notes" placeholder="ملاحظات" value="${esc(p.notes || "")}">
        <button class="btn btn-danger btn-sm" id="hm-sym-del">حذف العنصر</button></div>`;
      h.querySelectorAll("[data-p]").forEach((i) => (i.oninput = () => { p[i.dataset.p] = i.value; }));
      h.querySelector("#hm-sym-del").onclick = () => { snap(); d.symbols = d.symbols.filter((x) => x !== s); selSym = null; propsPanel(); draw(); };
    };
    cv.addEventListener("pointerdown", (e) => {
      if (!canEdit) return;
      const p = evPos(e);
      if (tool === "poly") {
        if (d.points.length > 2 && Math.hypot(d.points[0].x - p.x, d.points[0].y - p.y) * z < 12) { d.closed = true; tool = "select"; setTool(); draw(); return; }
        snap(); d.points.push(p); d.closed = false; draw(); return;
      }
      if (tool === "rect" || tool === "square" || tool === "lshape") { rectStart = p; return; }
      if (tool.startsWith("sym:")) { snap(); const s = { id: uid(), type: tool.slice(4), x: p.x, y: p.y, props: {} }; d.symbols.push(s); selSym = s; tool = "select"; setTool(); propsPanel(); draw(); return; }
      if (tool === "erase") { const si = hitSym(p); if (si) { snap(); d.symbols = d.symbols.filter((x) => x !== si); draw(); return; } const pi = hitPt(p); if (pi >= 0) { snap(); d.points.splice(pi, 1); if (d.points.length < 3) d.closed = false; draw(); } return; }
      // select
      const pi = hitPt(p); if (pi >= 0 && canEdit) { dragPt = pi; return; }
      const si = hitSym(p); if (si) { selSym = si; dragSym = si; propsPanel(); draw(); return; }
      selSym = null; propsPanel();
      const ei = hitEdge(p);
      if (ei >= 0 && canEdit) {
        const a = d.points[ei], b = d.points[(ei + 1) % d.points.length];
        const cur = Math.round(Math.hypot(b.x - a.x, b.y - a.y));
        const nv = prompt("طول هذا الجدار (سم):", cur);
        if (nv && Number(nv) > 0) { snap(); const k = Number(nv) / (cur || 1); const ux = (b.x - a.x) / (cur || 1), uy = (b.y - a.y) / (cur || 1); b.x = Math.round((a.x + ux * cur * k) / 5) * 5; b.y = Math.round((a.y + uy * cur * k) / 5) * 5; draw(); }
      }
    });
    cv.addEventListener("pointermove", (e) => {
      const p = evPos(e);
      if (dragPt != null) { if (!dragPt._s) { snap(); dragPt = { i: dragPt, s: 1 }; } d.points[dragPt.i] = p; draw(); return; }
      if (dragSym) { if (!dragSym._s) { snap(); dragSym._s = 1; } dragSym.x = p.x; dragSym.y = p.y; draw(); return; }
    });
    cv.addEventListener("pointerup", (e) => {
      if (rectStart && (tool === "rect" || tool === "square" || tool === "lshape")) {
        const p = evPos(e); const x1 = Math.min(rectStart.x, p.x), y1 = Math.min(rectStart.y, p.y), x2 = Math.max(rectStart.x, p.x), y2 = Math.max(rectStart.y, p.y);
        if (x2 - x1 > 10 && y2 - y1 > 10) {
          snap();
          if (tool === "square") { const s = Math.max(x2 - x1, y2 - y1); d.points = [{ x: x1, y: y1 }, { x: x1 + s, y: y1 }, { x: x1 + s, y: y1 + s }, { x: x1, y: y1 + s }]; }
          else if (tool === "lshape") { const mx = x1 + (x2 - x1) / 2, my = y1 + (y2 - y1) / 2; d.points = [{ x: x1, y: y1 }, { x: x2, y: y1 }, { x: x2, y: my }, { x: mx, y: my }, { x: mx, y: y2 }, { x: x1, y: y2 }]; }
          else d.points = [{ x: x1, y: y1 }, { x: x2, y: y1 }, { x: x2, y: y2 }, { x: x1, y: y2 }];
          d.closed = true; tool = "select"; setTool(); draw();
        }
        rectStart = null;
      }
      if (dragPt != null && dragPt._s) dragPt = null; else if (typeof dragPt === "number") dragPt = null;
      if (dragSym && dragSym._s) delete dragSym._s; dragSym = null;
    });
    const setTool = () => { root.body.querySelectorAll(".hm-ed-tools [data-t]").forEach((b) => b.classList.toggle("on", b.dataset.t === tool)); };
    root.body.querySelectorAll(".hm-ed-tools [data-t]").forEach((b) => (b.onclick = () => { tool = b.dataset.t; setTool(); }));
    root.body.querySelector("#hm-undo").onclick = () => { const h = hist.pop(); if (!h) return; const o = JSON.parse(h); d.points = o.points; d.closed = o.closed; d.symbols = o.symbols; draw(); };
    root.body.querySelector("#hm-zin").onclick = () => { z = Math.min(3, z + 0.2); draw(); };
    root.body.querySelector("#hm-zout").onclick = () => { z = Math.max(0.3, z - 0.2); draw(); };
    const drawPhotos = async () => {
      const h = root.body.querySelector("#hm-ph"); const urls = await signedUrls(it.photos || []);
      h.innerHTML = `<div class="ph">${(it.photos || []).map((p, n) => `<span style="position:relative;display:inline-block"><img src="${urls[p] || ""}" style="width:90px;height:68px;object-fit:cover;border-radius:6px;border:1px solid #ddd">${canEdit ? `<button class="btn btn-danger btn-sm hm-ph-del" data-n="${n}" style="position:absolute;top:2px;left:2px;padding:0 6px">×</button>` : ""}</span>`).join("") || '<span class="p2-muted">لا توجد صور</span>'}</div>`;
      h.querySelectorAll(".hm-ph-del").forEach((b) => (b.onclick = () => { it.photos.splice(+b.dataset.n, 1); drawPhotos(); }));
    };
    draw(); drawPhotos();
    const Q = (id) => root.body.querySelector(id);
    if (canEdit) Q("#hm-ph-in") && (Q("#hm-ph-in").onchange = (e) => { P2().upload(e.target.files, `visits/${v.id}/${it.id}`).then((ps) => { it.photos = (it.photos || []).concat(ps); e.target.value = ""; drawPhotos(); }); });
    const collect = () => { d.ceiling_height = Q("#hm-ceil").value ? Number(Q("#hm-ceil").value) : null; d.gypsum_height = Q("#hm-gyp").value ? Number(Q("#hm-gyp").value) : null; d.wall_thickness = Q("#hm-thk").value ? Number(Q("#hm-thk").value) : null; d.ceiling_diff = Q("#hm-cdiff").value; d.floor_diff = Q("#hm-fdiff").value; d.finish_status = Q("#hm-fin").value; d.stage = Q("#hm-stage").value; d.notes = Q("#hm-notes").value; if (d.closed && d.points.length > 2) { d.area_m2 = +(polyArea(d.points) / 10000).toFixed(2); d.perimeter_m = +(polyPer(d.points, true) / 100).toFixed(2); } it.data = d; };
    root.foot.innerHTML = canEdit
      ? `<button class="btn btn-line" id="hm-s-draft">${C.icon("save", 16)} حفظ مسودة</button><button class="btn btn-primary" id="hm-s-submit">${C.icon("check", 16)} إرسال للمراجعة</button><button class="btn btn-ghost" id="hm-s-close">إغلاق</button>`
      : `<button class="btn btn-ghost" id="hm-s-close">إغلاق</button>`;
    Q("#hm-s-close") && (root.foot.querySelector("#hm-s-close").onclick = () => root.close());
    if (canEdit) {
      root.foot.querySelector("#hm-s-draft").onclick = async () => { collect(); it.status = ["submitted", "approved"].includes(it.status) ? it.status : "draft"; if (await saveMeas(v, Object.assign({}, m, { workflow: m.workflow === "pending" ? "measuring" : m.workflow }), null, "حفظ مسودة — " + it.name)) { C.toast("تم حفظ المسودة", "ok"); C.refresh(); } };
      root.foot.querySelector("#hm-s-submit").onclick = async () => {
        collect();
        if (!d.closed || d.points.length < 3) return C.toast("أكمل رسم حدود المساحة وأغلق الشكل أولاً", "err");
        if (!d.ceiling_height) return C.toast("أدخل ارتفاع السقف", "err");
        if (!d.finish_status) return C.toast("حدّد حالة التشطيبات", "err");
        it.status = "submitted"; it.submitted_at = new Date().toISOString();
        const allSub = m.items.every((z) => ["submitted", "approved"].includes(z.status));
        const extra = v.status === "scheduled" || v.status === "on_the_way" ? { status: "in_progress" } : null;
        if (await saveMeas(v, Object.assign({}, m, { workflow: allSub ? "review" : "measuring" }), extra, "إرسال البند للمراجعة — " + it.name)) { C.toast(allSub ? "اكتملت البنود — أُرسلت القياسات للمراجعة ✓" : "تم إرسال البند للمراجعة ✓", "ok"); root.close(); C.refresh(); }
      };
    }
  }

  // ------------------------------------------------------------------ فتح نموذج البند حسب نوعه
  function openItemForm(visitId, itemId, canEdit) {
    const v = visit(visitId); if (!v) return;
    const m = norm(v.measurements); if (m.legacy) return;
    const it = m.items.find((x) => x.id === itemId); if (!it) return;
    const ed = canEdit == null ? P2().canVisit(v) : canEdit;
    if (it.type === "space") return spaceForm(v, it, m, ed && !["submitted", "approved"].includes(it.status));
    return basinForm(v, it, m, ed && !["submitted", "approved"].includes(it.status));
  }

  // ------------------------------------------------------------------ قسم البنود في صفحة الزيارة
  function visitItemsSection(v, ed) {
    const m = norm(v.measurements);
    if (m.legacy) return "";
    const office = P2().R.visOffice();
    const canRev = office && ["review", "needs_completion"].includes(m.workflow);
    const btns = m.items.map((it) => `<div class="hm-it">
      <div><b>${esc(it.name)}</b> <span class="badge b-gray">${TYPE_L[it.type] || it.type}</span> ${itb(it.status)}${it.data && it.data.stage ? `<span class="badge ${it.data.stage === "final" ? "b-green" : "b-yellow"}">${it.data.stage === "final" ? "نهائي" : "مبدئي"}</span>` : ""}</div>
      <div class="filters">
        <button class="btn btn-primary btn-sm" data-act="hm-it-open" data-id="${v.id}" data-it="${it.id}">${C.icon("ruler", 14)} ${["submitted", "approved"].includes(it.status) ? "عرض النموذج" : "فتح النموذج"}</button>
        ${it.data ? `<button class="btn btn-line btn-sm" data-act="hm-it-report" data-id="${v.id}" data-it="${it.id}">${C.icon("print", 14)} تقرير</button>` : ""}
        ${canRev && it.status === "submitted" ? `<button class="btn btn-success btn-sm" data-act="hm-it-approve" data-id="${v.id}" data-it="${it.id}">اعتماد</button><button class="btn btn-danger btn-sm" data-act="hm-it-return" data-id="${v.id}" data-it="${it.id}">إعادة للفني</button>` : ""}
      </div></div>`).join("");
    const wf = `<div class="card"><div class="card-head"><h3>${C.icon("ruler")} بنود القياس (${m.items.length})</h3>${wfb(m.workflow)}</div>${btns}
      <div class="filters mt">
        ${ed && m.workflow === "review" ? `<button class="btn btn-primary" data-act="hm-v-submit" data-id="${v.id}" disabled style="display:none"></button>` : ""}
        ${canRev ? `<button class="btn btn-success" data-act="hm-v-approve" data-id="${v.id}">${C.icon("check", 16)} اعتماد كل البنود (${m.items.every((i) => i.data && i.data.stage === "final") ? "نهائي" : "مبدئي"})</button><button class="btn btn-line" data-act="hm-v-return" data-id="${v.id}">إعادة للفني للاستكمال</button>` : ""}
        ${m.items.some((i) => i.data) ? `<button class="btn btn-ghost" data-act="hm-v-report" data-id="${v.id}">${C.icon("print", 16)} تقرير قياسات شامل PDF</button><button class="btn btn-ghost" data-act="hm-v-word" data-id="${v.id}">${C.icon("download", 16)} تقرير Word</button>` : ""}
      </div></div>`;
    return wf;
  }

  // ------------------------------------------------------------------ التقارير
  const stLbl = (m) => (WF[m.workflow] || [""])[0];
  // 0 قيمة قياس صحيحة: تُعرض 0 وليس «؟». «؟» للفراغ فقط
  const mv = (v) => (v === null || v === undefined || v === "" ? "؟" : v);
  function basinReportRows(d) {
    const row = (k, v2) => (v2 != null && v2 !== "" ? `<tr><th>${k}</th><td>${esc(v2)}</td></tr>` : "");
    return `<table class="hm-rep-t">${row("وضع المغسلة", (WALL_MODES.find((w) => w[0] === d.wall_mode) || [])[1])}${row("العرض الإجمالي (سم)", d.width_total)}${row("العمق (سم)", d.depth)}${row("ارتفاع الجدار (سم)", d.wall_height)}${row("ارتفاع سطح المغسلة (سم)", d.counter_height)}${row("عمق الجدار الأيمن (سم)", d.right_wall_depth)}${row("عمق الجدار الأيسر (سم)", d.left_wall_depth)}${row("العرض الأمامي بين الجدارين (سم)", d.front_width)}${row("العرض الخلفي بين الجدارين (سم)", d.back_width)}${row("استقامة الجدران", d.walls_straight === "straight" ? "مستقيمة" : d.walls_straight === "not_straight" ? "غير مستقيمة" : "")}${row("موقع التصريف", d.drain_location === "wall" ? "في الجدار" : d.drain_location === "floor" ? "في الأرضية" : d.drain_location === "none" ? "لم يتم تأسيسه" : "")}${row("ارتفاع فتحة التصريف (سم)", d.drain_height)}${row("بعد التصريف عن الطرف المرجعي (سم)", d.drain_offset)}${row("عدد فتحات التصريف", d.drain_count)}${row("المياه الحارة: ارتفاع/بعد (سم)", d.water_hot_height != null ? d.water_hot_height + " / " + (d.water_hot_offset || "—") : "")}${row("المياه الباردة: ارتفاع/بعد (سم)", d.water_cold_height != null ? d.water_cold_height + " / " + (d.water_cold_offset || "—") : "")}${row("تمديدات إضافية", d.extra_plumbing)}${row("حالة الموقع", (SITE_ST.find((s) => s[0] === d.site_status) || [])[1])}${row("نوع القياس", d.stage === "final" ? "نهائي معتمد للتنفيذ" : "مبدئي")}${d.obstacles && d.obstacles.length ? row("العوائق", d.obstacles.map((o) => `${obLabel(o.type)} (${mv(o.width)}×${mv(o.height)} سم، ارتفاعه ${mv(o.from_floor)}، بعده ${mv(o.from_edge)})`).join(" — ")) : ""}${row("ملاحظات", d.notes)}</table>`;
  }
  function spaceReportRows(d) {
    const row = (k, v2) => (v2 != null && v2 !== "" ? `<tr><th>${k}</th><td>${esc(v2)}</td></tr>` : "");
    return `<table class="hm-rep-t">${row("المساحة الإجمالية (م²)", d.area_m2)}${row("المحيط (م.ط)", d.perimeter_m)}${row("ارتفاع السقف (سم)", d.ceiling_height)}${row("ارتفاع الجبس (سم)", d.gypsum_height)}${row("سماكة الجدران (سم)", d.wall_thickness)}${row("اختلاف ارتفاعات الأسقف", d.ceiling_diff)}${row("اختلاف مناسيب الأرضيات", d.floor_diff)}${row("حالة التشطيبات", (SITE_ST.find((s) => s[0] === d.finish_status) || [])[1])}${row("نوع القياس", d.stage === "final" ? "نهائي" : "مبدئي")}${d.symbols && d.symbols.length ? row("العناصر", d.symbols.map((s) => symLabel(s.type) + (s.props && s.props.width ? ` (${s.props.width}سم)` : "")).join("، ")) : ""}${row("ملاحظات", d.notes)}</table>`;
  }
  async function itemReportHTML(v, it, withHead) {
    const c = C.cust(v.customer_id); const urls = await signedUrls(it.photos || []);
    const draw = it.type === "space" ? spaceSVG(it.data || {}) : (() => { const s = basinSVG(it.data || {}, true); return `<div class="hm-draws"><div><b>مسقط أفقي</b>${s.plan}</div><div><b>واجهة أمامية</b>${s.elev}</div></div>`; })();
    return `<h2 style="color:#7e1416">${esc(it.name)} <small>(${TYPE_L[it.type] || it.type})</small></h2>
      ${withHead ? `<div class="meta"><div><b>العميل:</b> ${esc(c.name || "")}</div><div><b>الجوال:</b> ${esc(v.contact_phone || c.phone || "—")}</div><div><b>العنوان:</b> ${esc(v.address || c.address || "—")}</div><div><b>الموعد:</b> ${P2().dt(v.scheduled_at)}</div><div><b>الفني:</b> ${esc(P2().staffName(v.technician_id))}</div><div><b>حالة الاعتماد:</b> ${(IT_ST[it.status] || [""])[0]}</div></div>` : ""}
      ${it.data ? (it.type === "space" ? spaceReportRows(it.data) : basinReportRows(it.data)) : "<p>لم تُدخل بيانات بعد</p>"}
      ${it.data ? draw : ""}
      ${(it.photos || []).length ? `<h3>صور الموقع</h3><div class="ph">${it.photos.map((p) => `<img src="${urls[p] || ""}" style="width:170px;height:128px;object-fit:cover;border-radius:6px;border:1px solid #ddd">`).join("")}</div>` : ""}`;
  }
  async function reportAll(v, itemId, word) {
    const m = norm(v.measurements); if (m.legacy) return C.toast("زيارة بصيغة قديمة — استخدم تقرير PDF القديم", "err");
    const items = itemId ? m.items.filter((i) => i.id === itemId) : m.items.filter((i) => i.data);
    if (!items.length) return C.toast("لا توجد بيانات قياسات للتقرير", "err");
    const parts = [];
    for (const it of items) parts.push(await itemReportHTML(v, it, true));
    const title = itemId ? "تقرير قياسات — " + (items[0] || {}).name : "تقرير قياسات شامل — زيارة #" + v.visit_no;
    const histRows = (m.history || []).map((h) => `<tr><td>${esc(h.action)}</td><td>${esc(h.by || "—")}</td><td>${P2().dt(h.at)}</td></tr>`).join("");
    const body = `${parts.join('<div style="page-break-before:always"></div>')}${histRows ? `<h3>سجل التعديلات والنسخ المعتمدة</h3><table class="hm-rep-t"><tr><th>الإجراء</th><th>بواسطة</th><th>التاريخ</th></tr>${histRows}</table>` : ""}<footer>هوم ماربل · حالة الزيارة: ${stLbl(m)} · تاريخ الطباعة: ${C.d(new Date())}</footer>`;
    if (word) return downloadWord(title, body);
    printReport(title, body);
  }
  function printReport(title, body) {
    const w = window.open("", "_blank"); if (!w) return C.toast("اسمح بالنوافذ المنبثقة", "err");
    w.document.write(`<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>${esc(title)}</title><link href="https://homemarble.vercel.app/fonts/fonts.css" rel="stylesheet"><style>${REP_CSS}</style></head><body><header><div class="brand">${window.logoSVG(160)}<div>Home Marble</div></div><h1>${esc(title)}</h1></header>${body}<script>var im=[].slice.call(document.images);Promise.all(im.map(function(i){return i.complete?1:new Promise(function(r){i.onload=i.onerror=r})})).then(function(){setTimeout(function(){window.print()},400)})<\/script></body></html>`);
    w.document.close();
  }
  function downloadWord(title, body) {
    const html = `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" lang="ar" dir="rtl"><head><meta charset="utf-8"><title>${title}</title><style>${REP_CSS} body{padding:20px}</style></head><body><h1 style="color:#7e1416">${title}</h1>${body}</body></html>`;
    const b = new Blob(["﻿" + html], { type: "application/msword" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(b); a.download = title.replace(/[\\/:*?"<>|]/g, "-") + ".doc"; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }
  const REP_CSS = `body{font-family:Tajawal,sans-serif;color:#2a1a1b;padding:30px 36px}header{display:flex;justify-content:space-between;align-items:center;border-bottom:3px solid #2a1a1b;padding-bottom:12px;margin-bottom:14px}.brand{text-align:center;color:#7e1416;font-size:14px}h1{color:#7e1416;font-size:22px;margin:0}h2{margin:18px 0 6px}h3{color:#4a1416;margin:16px 0 6px}.meta{display:grid;grid-template-columns:1fr 1fr;gap:5px 26px;background:#f6eceb;padding:12px 18px;border-radius:10px;margin:12px 0;font-size:13px}.hm-rep-t{width:100%;border-collapse:collapse;font-size:13px;margin:8px 0}.hm-rep-t th{background:#f6eceb;color:#4a1416;text-align:right;padding:6px 10px;width:230px;border:1px solid #ece4e3}.hm-rep-t td{padding:6px 10px;border:1px solid #ece4e3}.hm-draws{display:flex;gap:16px;flex-wrap:wrap;margin-top:10px}.hm-draws>div{flex:1;min-width:280px}.ph{display:flex;flex-wrap:wrap;gap:8px}footer{margin-top:30px;text-align:center;font-size:12px;color:#7b6b6c;border-top:1px solid #ece4e3;padding-top:8px}@media print{button{display:none}}`;

  // ------------------------------------------------------------------ إجراءات سير الاعتماد
  async function wfAction(a, v, itemId) {
    const m = norm(v.measurements); if (m.legacy) return;
    if (a === "hm-it-approve" || a === "hm-it-return") {
      const it = m.items.find((x) => x.id === itemId); if (!it) return;
      it.status = a === "hm-it-approve" ? "approved" : "returned";
      it.reviewed_by = C.S.user.id; it.reviewed_at = new Date().toISOString();
      const anyRet = m.items.some((x) => x.status === "returned");
      if (await saveMeas(v, Object.assign({}, m, { workflow: anyRet ? "needs_completion" : m.workflow }), null, (a === "hm-it-approve" ? "اعتماد البند — " : "إعادة البند للفني — ") + it.name)) { C.toast("تم", "ok"); C.refresh(); }
      return;
    }
    if (a === "hm-v-return") { m.items.forEach((x) => { if (x.status === "submitted") x.status = "returned"; }); if (await saveMeas(v, Object.assign({}, m, { workflow: "needs_completion" }), null, "إعادة الزيارة للفني للاستكمال")) { C.toast("أُعيدت الزيارة للفني للاستكمال", "ok"); C.refresh(); } return; }
    if (a === "hm-v-approve") {
      const notSub = m.items.filter((x) => !["submitted", "approved"].includes(x.status));
      if (notSub.length) return C.toast("بنود لم تُرسل بعد: " + notSub.map((x) => x.name).join("، "), "err");
      m.items.forEach((x) => { x.status = "approved"; x.reviewed_by = C.S.user.id; x.reviewed_at = new Date().toISOString(); });
      const final = m.items.every((x) => x.data && x.data.stage === "final");
      m.workflow = final ? "final" : "initial";
      const extra = final ? { status: "done" } : null; // الاعتماد النهائي يُغلق الزيارة وطلب القياس تلقائياً
      if (await saveMeas(v, m, extra, final ? "اعتماد القياسات النهائية" : "اعتماد القياسات المبدئية")) { C.toast(final ? "تم اعتماد القياسات النهائية وإغلاق الزيارة ✓" : "تم اعتماد القياسات المبدئية ✓", "ok"); C.refresh(); }
    }
  }

  // ------------------------------------------------------------------ الأحداث العامة
  function action(a, el) {
    const id = el && el.dataset && el.dataset.id;
    if (a === "hm-m-new") { requestForm({}); return true; }
    if (a === "hm-m-search") { const h = document.querySelector("#hm-m-host"); if (h) h.innerHTML = searchHTML({}); return true; }
    if (a === "hm-m-find") {
      const g = (s) => { const e = document.querySelector(s); return e ? e.value : ""; };
      const h = document.querySelector("#hm-m-host"); if (h) h.innerHTML = searchHTML({ q: g("#hm-s-q"), from: g("#hm-s-from"), to: g("#hm-s-to"), st: g("#hm-s-st"), wf: g("#hm-s-wf"), tech: g("#hm-s-tech") });
      return true;
    }
    if (a === "hm-it-open") { openItemForm(id, el.dataset.it); return true; }
    if (a === "hm-it-report") { const v = visit(id); if (v) reportAll(v, el.dataset.it, false); return true; }
    if (a === "hm-v-report") { const v = visit(id); if (v) reportAll(v, null, false); return true; }
    if (a === "hm-v-word") { const v = visit(id); if (v) reportAll(v, null, true); return true; }
    if (["hm-it-approve", "hm-it-return", "hm-v-approve", "hm-v-return"].includes(a)) { const v = visit(id); if (v) wfAction(a, v, el.dataset.it); return true; }
    return undefined;
  }

  // ------------------------------------------------------------------ تسجيل
  (function () { const s = document.createElement("style"); s.textContent = `
    .hm-ov{position:fixed;inset:0;z-index:4500;background:#f6f1f0;display:flex;flex-direction:column;font-family:Tajawal,sans-serif}
    .hm-ov-bar{display:flex;align-items:center;gap:10px;background:#fff;padding:10px 16px;border-bottom:1px solid #e6d9d8;color:#7e1416}
    .hm-ov-body{flex:1;overflow:auto;padding:16px;max-width:1100px;width:100%;margin:0 auto}
    .hm-ov-foot{display:flex;gap:8px;background:#fff;padding:10px 16px;border-top:1px solid #e6d9d8;justify-content:center}
    .hm-sec{background:#fff;border:1px solid #ece4e3;border-radius:12px;padding:14px 16px;margin-bottom:14px}
    .hm-sec h4{margin:0 0 10px;color:#7e1416;font-size:15px}
    .hm-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:10px}
    .hm-walls{display:flex;gap:10px;flex-wrap:wrap}
    .hm-wall{border:2px solid #e6d9d8;border-radius:10px;background:#fff;padding:8px;cursor:pointer;text-align:center;font:inherit;font-size:12.5px;color:#2a1a1b}
    .hm-wall.on{border-color:#7e1416;background:#faf0ef;font-weight:800}
    .hm-wall span{display:block;margin-top:4px}
    .hm-obs{display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:8px}
    .hm-ob{border:1px solid #ece4e3;border-radius:8px;padding:8px}.hm-ob.on{border-color:#7e1416;background:#fdf8f7}
    .hm-ob-f{display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-top:6px}
    .hm-draws{display:grid;grid-template-columns:1fr 1fr;gap:14px}.hm-draws b{color:#4a1416;font-size:13px}
    .hm-it{display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;border:1px solid #ece4e3;border-radius:10px;padding:10px 12px;margin:8px 0;background:#fff}
    .hm-ed{display:flex;flex-direction:column;gap:10px}
    .hm-ed-tools{display:flex;gap:5px;flex-wrap:wrap;background:#fff;border:1px solid #ece4e3;border-radius:10px;padding:8px}
    .hm-ed-tools button{border:1px solid #cdbbba;background:#fff;border-radius:7px;padding:5px 9px;cursor:pointer;font:inherit;font-size:12px;color:#4a1416}
    .hm-ed-tools button.on{background:#7e1416;color:#fff;border-color:#7e1416}
    .hm-sep{width:1px;background:#e6d9d8;margin:0 4px}
    .hm-ed-main{display:flex;gap:12px;flex-wrap:wrap}
    .hm-ed-main canvas{border:1px solid #cdbbba;border-radius:10px;background:#fff;max-width:100%;touch-action:none}
    .hm-ed-side{width:300px;flex:1;min-width:260px}
    .hm-kv{display:flex;gap:14px;background:#fff;border:1px solid #ece4e3;border-radius:10px;padding:10px;margin-bottom:10px}
    .hm-props{background:#fff;border:1px solid #ece4e3;border-radius:10px;padding:10px;margin-bottom:10px;display:grid;gap:6px}
    .hm-opt:hover{box-shadow:0 4px 16px #7e141622;border-color:#7e1416}
    @media(max-width:760px){.hm-draws{grid-template-columns:1fr}.hm-ed-side{width:100%}}`; document.head.appendChild(s); })();

  window.HM_MEAS = { hubPage, requestForm, openItemForm, visitItemsSection, norm, WF, downloadWord, reportAll };
  window.HM_EXT = window.HM_EXT || [];
  window.HM_EXT.push({ name: "measure", init(ctx) { C = ctx; }, action });
})();
