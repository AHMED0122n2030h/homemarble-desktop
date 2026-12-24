/* هوم ماربل — نظام الإدارة | المرحلة الأولى + المرحلة الثانية (إضافات عبر نقاط ربط فقط) */
(function () {
  const sb = supabase.createClient(HM_CONFIG.url, HM_CONFIG.key);
  const $ = (s, r) => (r || document).querySelector(s);
  const app = $("#app");

  // ---------- نقاط ربط الإضافات (المرحلة الثانية) — لا تؤثر على المرحلة الأولى إن لم توجد إضافات ----------
  const HMX = window.HM_EXT || [];
  const X = (fn, ...args) => HMX.map((e) => { try { return typeof e[fn] === "function" ? e[fn](...args) : undefined; } catch (er) { console.error("[HM_EXT]", fn, er); return undefined; } });
  const XS = (fn, ...args) => X(fn, ...args).filter((v) => typeof v === "string").join("");
  const xPage = (r) => HMX.find((e) => e.pages && typeof e.pages[r] === "function");

  const ROLE_LABEL = { admin: "المدير العام (مدير النظام)", executive: "المدير التنفيذي", sales: "موظف المبيعات", factory_manager: "مدير المصنع", accountant: "المحاسبة" };
  const EXT_ROLE = { purchasing: "المشتريات", warehouse: "أمين المستودع", cutting_supervisor: "مشرف القص", assembly_supervisor: "مشرف التجميع", polishing_supervisor: "مشرف التلميع", quality_inspector: "مراقب الجودة", measurement_tech: "فني القياسات", installer: "فريق التركيبات", support: "الدعم الفني" };
  const ROLE_DESC = { admin: "كل الصلاحيات", executive: "نفس صلاحيات المدير العام بالكامل (بما فيها تعديل الصلاحيات)", sales: "العملاء والعقود وعروض الأسعار", factory_manager: "إدارة المصنع والتصنيع", accountant: "الفواتير والدفعات" };
  const STATUS = {
    design: ["قيد التصميم", "b-blue", "#3d7bd6"],
    measurement: ["قيد القياس", "b-yellow", "#e6b422"],
    awaiting_contract: ["بانتظار اعتماد العقد", "b-red", "#d63b3b"],
    manufacturing: ["قيد التصنيع", "b-orange", "#ef9a3c"],
    ready_install: ["جاهز للتركيب", "b-green", "#5aa58a"],
    completed: ["مكتمل", "b-green", "#2f9e5b"],
  };
  const DOC = {
    quote: ["عرض سعر", "quote"], contract: ["عقد", "contract"], design: ["تصميم", "design"],
    measurement: ["طلب مقاس", "ruler"], receipt: ["سند قبض", "receipt"], invoice: ["فاتورة", "orders"], sample: ["طلب عينات", "layers"],
  };
  const DOC_STATUS = { draft: ["مسودة", "b-gray"], sent: ["مُرسل", "b-blue"], approved: ["معتمد", "b-green"], rejected: ["مرفوض", "b-red"], scheduled: ["مجدول", "b-yellow"], done: ["منفّذ", "b-green"] };

  const S = { session: null, user: null, profile: null, roles: [], branches: [], customers: [], orders: [], documents: [], profiles: [], allRoles: [], audit: [], delUsers: [], route: "", channel: null };

  // ---------- helpers ----------
  const esc = (v) => String(v == null ? "" : v).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const money = (n) => Number(n || 0).toLocaleString("en-US", { maximumFractionDigits: 2 });
  const d = (t) => (t ? new Date(t).toLocaleDateString("en-CA").replace(/-/g, "/") : "—");
  const has = (...r) => S.roles.some((x) => r.includes(x));
  const isMgr = () => has("admin", "executive");
  const canSell = () => has("admin", "executive", "sales", "accountant");
  const branchLabel = (b) => {
    const s = ((b && b.name) || "") + " " + ((b && b.city) || "");
    if (/الرياض/.test(s)) return "معرض الرياض";
    if (/الخرج/.test(s)) return "معرض الخرج";
    return (b && b.name) || "—";
  };
  // معرضان فقط في القوائم: أي فرع قديم (مثل «الفرع الرئيسي») يُدمج في معرضه،
  // ويظهر باسمه الأصلي فقط لو كان هو المختار حالياً حتى لا تتغيّر بيانات سجل قديم.
  const branchList = (sel) => {
    const groups = {};
    (S.branches || []).forEach((b) => { const lbl = branchLabel(b); (groups[lbl] = groups[lbl] || []).push(b); });
    const out = [];
    Object.keys(groups).forEach((lbl) => {
      const arr = groups[lbl];
      const canon = arr.find((b) => String(b.name || "").trim() === lbl) || arr[0];
      const chosen = arr.find((b) => b.id === sel);
      out.push(chosen && chosen.id !== canon.id ? chosen : canon);
    });
    return out;
  };
  const branchName = (id) => { const b = S.branches.find((x) => x.id === id); return b ? branchLabel(b) : "—"; };
  const cityOf = (id) => (S.branches.find((b) => b.id === id) || {}).city || "—";
  const cust = (id) => S.customers.find((c) => c.id === id) || {};
  const badge = (st) => { const s = STATUS[st] || [st, "b-gray"]; return `<span class="badge ${s[1]}">${s[0]}</span>`; };
  const dbadge = (st) => { const s = DOC_STATUS[st] || [st, "b-gray"]; return `<span class="badge ${s[1]}">${s[0]}</span>`; };
  const paidFor = (orderId) => S.documents.filter((x) => x.order_id === orderId && x.kind === "receipt").reduce((a, b) => a + Number(b.amount), 0);
  const VAT_RATE = 0.15;
  const orderTotals = (o) => {
    const base = Number(o.total_value || 0);
    const q = S.documents.filter((x) => x.order_id === o.id && (x.kind === "quote" || x.kind === "contract")).sort((a, b) => (a.created_at < b.created_at ? 1 : -1))[0];
    const vatOff = !!(q && q.meta && q.meta.vat === false);
    const vat = vatOff ? 0 : base * VAT_RATE;
    const total = base + vat;
    const paid = paidFor(o.id);
    return { base, vat, total, paid, due: Math.max(0, total - paid) };
  };

  // ---------- سجل العمليات: يُكتب من البرنامج نفسه ----------
  // القاعدة الحالية تحفظ: table_name, action, record_id, payload, user_id, created_at
  // (لا توجد مُشغِّلات audit على القاعدة، لذلك كل عملية تُسجَّل من الواجهة بعد نجاحها)
  const rawFrom = sb.from.bind(sb);
  const AUD_ACT = { insert: "INSERT", update: "UPDATE", delete: "DELETE" };
  const AUD_RPC = {
    hm_move_item: ["order_items", "UPDATE", "نقل بند تصنيع"],
    hm_receive_purchase: ["purchase_requests", "UPDATE", "استلام توريد"],
    hm_consume_reservation: ["inventory_reservations", "UPDATE", "صرف حجز مخزون"],
    hm_store_place_order: ["store_orders", "INSERT", "طلب من المتجر"],
    hm_support_set_password: ["auth_password", "UPDATE", "تعيين كلمة مرور"],
    hm_restore_deleted: ["deleted_records", "UPDATE", "استعادة من سلة المحذوفات"],
    hm_import_items: ["order_items", "INSERT", "استيراد بنود"],
  };
  function audSlim(o) {
    if (!o || typeof o !== "object") return null;
    const out = {};
    Object.keys(o).forEach((k) => {
      const v = o[k];
      if (v == null) return;
      if (typeof v === "string" && v.length > 300) out[k] = v.slice(0, 300) + "…";
      else out[k] = v;
    });
    return out;
  }
  function audLabel(o) {
    if (!o || typeof o !== "object") return "";
    return o.name || o.title || o.full_name || o.email || o.code || (o.doc_no ? "مستند #" + o.doc_no : "") || (o.order_no ? "طلب #" + o.order_no : "") || (o.pr_no ? "طلب شراء #" + o.pr_no : "") || (o.role ? ROLE_LABEL[o.role] || o.role : "") || "";
  }
  function audWrite(table, action, info) {
    if (!S.user) return;
    try {
      const body = { at: new Date().toISOString(), by: S.user.email || "" };
      const lbl = audLabel(info.row) || audLabel(info.values) || info.label || "";
      if (lbl) body.label = String(lbl);
      const nw = audSlim(info.values);
      if (nw && Object.keys(nw).length) body.new = nw;
      if (info.id) body.id = info.id;
      rawFrom("audit_log")
        .insert({ table_name: table, action: action, record_id: info.id || null, payload: body, user_id: S.user.id })
        .then(() => {}, () => {});
    } catch (e) {}
  }
  function audHook(builder, table, method, values) {
    if (!builder || typeof builder.then !== "function") return;
    const origThen = builder.then.bind(builder);
    let once = false;
    builder.then = function (ok, bad) {
      return origThen(function (res) {
        if (!once) {
          once = true;
          try {
            if (res && !res.error && table !== "audit_log") {
              let id = null;
              if (method === "delete") { try { const q = builder.url.searchParams.get("id") || ""; id = q.replace(/^eq\./, "") || null; } catch (e) {} }
              let row = Array.isArray(res.data) ? res.data[0] : res.data && res.data.id ? res.data : null;
              if (!row && id) { // حذف: نأخذ اسم السجل من الذاكرة قبل اختفائه من الشاشة
                const src = { customers: S.customers, orders: S.orders, documents: S.documents, profiles: S.profiles, branches: S.branches }[table];
                if (src) row = src.find((x) => x.id === id) || null;
              }
              audWrite(table, AUD_ACT[method], { values: values, row: row, id: (row && row.id) || id });
            }
          } catch (e) {}
        }
        return ok ? ok(res) : res;
      }, bad);
    };
  }
  (function audPatch() {
    try {
      const origFrom = sb.from.bind(sb);
      sb.from = function (table) {
        const q = origFrom(table);
        ["insert", "update", "delete"].forEach((m) => {
          const orig = q[m].bind(q);
          q[m] = function () {
            const args = Array.prototype.slice.call(arguments);
            const b = orig.apply(null, args);
            try { audHook(b, table, m, args[0]); } catch (e) {}
            return b;
          };
        });
        return q;
      };
      const origRpc = sb.rpc.bind(sb);
      sb.rpc = function (fn, args) {
        const b = origRpc(fn, args);
        try {
          const meta = AUD_RPC[fn];
          if (meta && b && typeof b.then === "function") {
            const origThen = b.then.bind(b);
            let once = false;
            b.then = function (ok, bad) {
              return origThen(function (res) {
                if (!once) { once = true; try { if (res && !res.error) audWrite(meta[0], meta[1], { values: audSlim(args), label: meta[2] }); } catch (e) {} }
                return ok ? ok(res) : res;
              }, bad);
            };
          }
        } catch (e) {}
        return b;
      };
      window.HM_AUDIT = audWrite;
    } catch (e) { console.error("[audit]", e); }
  })();

  function toast(msg, type) {
    const t = document.createElement("div");
    t.className = "toast " + (type || "");
    t.textContent = msg;
    $("#toast-root").appendChild(t);
    setTimeout(() => t.remove(), 4200);
  }
  function errMsg(e) {
    const raw = String((e && (e.message || e.error_description || e.details)) || "");
    const code = String((e && (e.code || e.status)) || "");
    const ar = /[\u0600-\u06FF]/.test(raw);
    if (code === "PGRST202" || /schema cache/i.test(raw)) return "الخدمة غير متاحة مؤقتاً — حدّث الصفحة (Ctrl+R) وحاول مرة أخرى";
    if (code === "42501" || /row-level security|permission denied/i.test(raw)) return "لا تملك صلاحية لهذا الإجراء";
    if (code === "23505" || /duplicate key/i.test(raw)) return "هذا السجل موجود بالفعل";
    if (code === "23503" || /foreign key/i.test(raw)) return "لا يمكن التنفيذ — السجل مرتبط بسجلات أخرى";
    if (code === "23502" || /null value/i.test(raw)) return "لازم تعبئة حقل مطلوب";
    if (/user_banned|user is banned|banned_until/i.test(raw)) return "هذا الحساب محذوف أو موقوف — بياناته محفوظة ويمكن استعادته من «الحسابات المحذوفة»، أو تواصل مع الدعم الفني";
    if (/invalid login credentials|invalid_credentials|invalid grant/i.test(raw)) return "البريد أو كلمة المرور غير صحيحة — وإن كان حسابك محذوفاً أو موقوفاً فتواصل مع الدعم الفني لاستعادته";
    if (/already registered|user_already_exists/i.test(raw)) return "هذا البريد مسجل بالفعل — سجّل الدخول أو استعد كلمة المرور";
    if (/rate limit|too many|over_request_rate_limit|over_email_send_rate_limit/i.test(raw)) return "محاولات كثيرة في وقت قصير — انتظر دقيقة ثم حاول مرة أخرى";
    if (/Failed to fetch|NetworkError|Load failed|network/i.test(raw)) return "تعذر الاتصال بالسيرفر — تحقق من الإنترنت وحاول مرة أخرى";
    if (raw && !ar) return "حدث خطأ غير متوقع — أعد المحاولة، وإن تكرر أبلغ الدعم الفني";
    return raw || "حدث خطأ غير متوقع";
  }

  function modal(title, body, actions) {
    const root = $("#modal-root");
    root.innerHTML = `<div class="overlay"><div class="modal"><div class="modal-head"><h3>${title}</h3><button data-close>${icon("x")}</button></div><div class="modal-body">${body}</div>${actions ? `<div class="modal-foot">${actions}</div>` : ""}</div></div>`;
    const ov = root.firstChild;
    ov.addEventListener("click", (e) => { if (e.target === ov || e.target.closest("[data-close]")) closeModal(); });
    return ov;
  }
  function closeModal() { $("#modal-root").innerHTML = ""; }
  function formData(form) { const o = {}; new FormData(form).forEach((v, k) => (o[k] = v)); return o; }

  // ---------- data ----------
  // تحميل كل الصفوف على دفعات (1000 صف لكل دفعة) لتجاوز حد قاعدة البيانات — بلا حد أقصى لعدد العملاء
  async function fetchAll(table, col, asc) {
    const all = []; const size = 1000;
    for (let from = 0; ; from += size) {
      const r = await sb.from(table).select("*").order(col, { ascending: asc }).order("id", { ascending: true }).range(from, from + size - 1);
      if (r.error) return all.length ? { data: all, error: null } : r;
      const d = r.data || []; all.push(...d);
      if (d.length < size) return { data: all, error: null };
    }
  }
  async function loadAll() {
    const q = await Promise.all([
      sb.from("branches").select("*").order("name"),
      fetchAll("customers", "created_at", false),
      fetchAll("orders", "order_no", false),
      fetchAll("documents", "created_at", false),
      isMgr() ? fetchAll("profiles", "created_at", true) : sb.from("profiles_directory").select("*"),
      sb.from("user_roles").select("*"),
    ]);
    S.branches = q[0].data || []; S.customers = q[1].data || []; S.orders = q[2].data || [];
    S.documents = (q[3].data || []).map((x) => { if (!Array.isArray(x.items) && x.meta && Array.isArray(x.meta.items)) x.items = x.meta.items; return x; });
    S.profiles = q[4].data || []; S.allRoles = q[5].data || [];
    if (isMgr()) {
      const a = await sb.from("audit_log").select("*").order("created_at", { ascending: false }).limit(5000); S.audit = a.data || [];
      const du = await sb.from("deleted_records").select("id,table_name,record_id,record,deleted_at,deleted_email,restored_at").eq("table_name", "profiles").order("deleted_at", { ascending: false }).limit(200);
      S.delUsers = du.data || [];
    }
    try { await Promise.all(X("load")); } catch (er) { console.error("[HM_EXT] load", er); }
  }

  // ---------- المزامنة اللحظية بين كل الأجهزة (قاعدة Supabase واحدة) ----------
  // 1) Realtime: أي إضافة/تعديل/حذف يصل لكل من فاتح البرنامج أو الموقع خلال ثوانٍ.
  // 2) احتياطي: إن انقطع الاتصال اللحظي (نوم الجهاز، ضعف الشبكة) نعيد الاشتراك ونحدّث البيانات تلقائياً.
  let reloadTimer, rtOk = false, lastSync = Date.now(), reloading = false;
  const typingNow = () => { const a = document.activeElement; return !!(a && a !== document.body && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && a.id !== "gs" && app.contains(a)); };
  function setLive() {
    const el = document.querySelector(".live"); if (!el) return;
    el.lastChild.textContent = rtOk ? " مباشر" : " إعادة الاتصال…";
    el.style.opacity = rtOk ? "" : ".6";
  }
  async function syncNow() {
    if (!S.user || reloading) return;
    if (typingNow() || document.getElementById("modal-root").firstChild) { clearTimeout(reloadTimer); reloadTimer = setTimeout(syncNow, 2500); return; }
    reloading = true;
    try { await loadRoles(); await loadAll(); lastSync = Date.now(); render(true); setLive(); }
    catch (er) { console.error("[sync]", er); }
    finally { reloading = false; }
  }
  function scheduleSync() { clearTimeout(reloadTimer); reloadTimer = setTimeout(syncNow, 300); }
  function subscribeRealtime() {
    if (S.channel) sb.removeChannel(S.channel);
    rtOk = false;
    const ch = (S.channel = sb.channel("hm-live-" + Math.random().toString(36).slice(2)));
    ["customers", "orders", "documents", "user_roles", "profiles"].concat(...X("realtimeTables").filter(Array.isArray)).forEach((t) =>
      ch.on("postgres_changes", { event: "*", schema: "public", table: t }, scheduleSync)
    );
    ch.subscribe((st) => {
      if (ch !== S.channel) return;
      const ok = st === "SUBSCRIBED";
      if (ok && !rtOk) scheduleSync(); // استرجعنا الاتصال ← حدّث ما فاتنا
      rtOk = ok; setLive();
      if (st === "CHANNEL_ERROR" || st === "TIMED_OUT" || st === "CLOSED") setTimeout(() => { if (S.user && ch === S.channel) subscribeRealtime(); }, 4000);
    });
  }
  setInterval(() => {
    if (!S.user || document.hidden) return;
    // الاتصال اللحظي سليم: تحديث أمان كل دقيقتين. غير سليم: كل 15 ثانية.
    if (Date.now() - lastSync > (rtOk ? 120000 : 15000)) syncNow();
  }, 5000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden && S.user && Date.now() - lastSync > 20000) { if (!rtOk) subscribeRealtime(); syncNow(); } });
  window.addEventListener("online", () => { if (S.user) { subscribeRealtime(); syncNow(); } });

  async function loadRoles() {
    if (!S.user) { S.roles = []; S.profile = null; return; }
    const { data } = await sb.from("user_roles").select("role").eq("user_id", S.user.id);
    S.roles = (data || []).map((r) => r.role);
    const p = await sb.from("profiles").select("*").eq("id", S.user.id).maybeSingle();
    S.profile = p.data;
  }

  // خطأ دخول مؤقت (خدمة/شبكة/مهلة) — وليس بيانات دخول خاطئة: يُعاد تلقائياً مرة واحدة
  function isTransientAuthErr(e) {
    const s = String(((e && (e.code || "")) + " " + (e && (e.message || "")) + " " + (e && e.status ? e.status : "")) || "");
    if (/invalid login credentials|invalid_credentials|invalid grant|email not confirmed|email_not_confirmed/i.test(s)) return false;
    return /unexpected|timeout|timed out|fetch|network|lock|abort|50[0234]/i.test(s);
  }
  // ---------- auth ----------
  function renderAuth(mode) {
    hmBootDone();
    mode = mode || "in";
    app.innerHTML = `
    <div class="auth">
      <div class="auth-side">${logoLockup(240, "light")}<p>نظام إداري وتشغيلي متكامل للمعارض والمصنع والمبيعات — كل التحديثات تظهر لحظياً لجميع أصحاب الصلاحية.</p></div>
      <div class="auth-form"><div class="auth-card">
        <h2>${mode === "in" ? "تسجيل الدخول" : mode === "up" ? "إنشاء حساب موظف" : "استعادة كلمة المرور"}</h2>
        <p class="sub">${mode === "reset" ? "أدخل بريدك وسنرسل لك رابط الاستعادة" : "مرحباً بك في نظام هوم ماربل"}</p>
        ${mode !== "reset" ? `<div class="tabs"><button data-mode="in" class="${mode === "in" ? "on" : ""}">دخول</button><button data-mode="up" class="${mode === "up" ? "on" : ""}">حساب جديد</button></div>` : ""}
        <form id="authf">
          ${mode === "up" ? `<div class="field"><label>الاسم الكامل</label><input class="input" name="full_name" required></div>` : ""}
          <div class="field"><label>البريد الإلكتروني</label><input class="input" type="email" name="email" required dir="ltr"></div>
          ${mode !== "reset" ? `<div class="field"><label>كلمة المرور</label><input class="input" type="password" name="password" minlength="6" required dir="ltr"></div>` : ""}
          <button class="btn btn-primary btn-block" type="submit">${mode === "in" ? "دخول" : mode === "up" ? "إنشاء الحساب" : "إرسال الرابط"}</button>
        </form>
        <p style="margin-top:16px;text-align:center;font-size:14px">${mode === "reset" ? `<a data-mode="in">العودة لتسجيل الدخول</a>` : `<a data-mode="reset">نسيت كلمة المرور؟</a>`}</p>
      </div></div>
    </div>`;
    app.querySelectorAll("[data-mode]").forEach((b) => b.addEventListener("click", () => renderAuth(b.dataset.mode)));
    // شاشة «الحساب يحتاج تفعيل البريد»: رسالة صريحة + إعادة إرسال الرابط
    function needConfirm(email, text) {
      const card = app.querySelector(".auth-card");
      if (!card) { toast(text, "err"); return; }
      card.innerHTML = `<h2>تفعيل الحساب</h2><p class="sub">${esc(text)}</p>
        <p style="font-size:14px;color:var(--muted);direction:ltr;text-align:center;margin:12px 0">${esc(email)}</p>
        <button class="btn btn-primary btn-block" id="ac-resend">إعادة إرسال رابط التفعيل</button>
        <p style="margin-top:16px;text-align:center;font-size:14px"><a data-mode="in">العودة لتسجيل الدخول</a></p>`;
      card.querySelectorAll("[data-mode]").forEach((b) => b.addEventListener("click", () => renderAuth(b.dataset.mode)));
      const rb = card.querySelector("#ac-resend");
      rb.onclick = async () => {
        rb.disabled = true;
        const opts = location.protocol.startsWith("http") ? { emailRedirectTo: location.href.split("#")[0] } : undefined;
        const r = await sb.auth.resend({ type: "signup", email: email, options: opts });
        rb.disabled = false;
        if (r.error) return toast(errMsg(r.error), "err");
        toast("تم إرسال رابط التفعيل مرة أخرى — راجع بريدك ومجلد الرسائل غير المرغوب فيها", "ok");
      };
    }
    $("#authf").addEventListener("submit", async (e) => {
      e.preventDefault();
      const f = formData(e.target); const btn = e.target.querySelector("button"); btn.disabled = true;
      try {
        if (mode === "in") {
          const creds = { email: f.email, password: f.password };
          let { error } = await sb.auth.signInWithPassword(creds);
          if (error && isTransientAuthErr(error)) { // محاولة أولى تفشل بعطل مؤقت ثم تنجح — نعيدها بصمت
            await new Promise((r) => setTimeout(r, 900));
            ({ error } = await sb.auth.signInWithPassword(creds));
          }
          if (error) throw error;
        } else if (mode === "up") {
          const { data, error } = await sb.auth.signUp({ email: f.email, password: f.password, options: { data: { full_name: f.full_name }, ...(location.protocol.startsWith("http") ? { emailRedirectTo: location.href.split("#")[0] } : {}) } });
          if (error) throw error;
          if (data && data.session) toast("تم إنشاء الحساب وتسجيل الدخول", "ok");
          else return needConfirm(f.email, "تم إنشاء الحساب، لكنه لم يُفعّل بعد. أرسلنا رابط تفعيل إلى بريدك — افتح الرابط ثم سجّل الدخول.");
        } else {
          const { error } = await sb.auth.resetPasswordForEmail(f.email, { redirectTo: location.href.split("#")[0] + "#/reset-password" });
          if (error) throw error;
          toast("تم إرسال رابط الاستعادة إلى بريدك", "ok");
        }
      } catch (er) {
        const txt = String((er && (er.code || er.message || er.error_description)) || "");
        if (mode === "in" && /email_not_confirmed|email not confirmed/i.test(txt)) {
          return needConfirm(f.email, "هذا الحساب موجود، لكن بريده لم يُفعّل بعد. اضغط رابط التفعيل الذي وصلك على البريد، أو أعد إرساله الآن.");
        }
        toast(errMsg(er), "err");
      } finally { btn.disabled = false; }
    });
    X("authRendered", mode);
  }

  function renderResetPassword() {
    app.innerHTML = `<div class="pending"><div class="card"><h2 style="color:var(--brand-dark);margin-bottom:14px">تعيين كلمة مرور جديدة</h2>
    <form id="rp"><div class="field"><label>كلمة المرور الجديدة</label><input class="input" type="password" name="password" minlength="6" required dir="ltr"></div><button class="btn btn-primary btn-block">حفظ</button></form></div></div>`;
    $("#rp").addEventListener("submit", async (e) => {
      e.preventDefault();
      const { error } = await sb.auth.updateUser({ password: formData(e.target).password });
      if (error) return toast(errMsg(error), "err");
      toast("تم تحديث كلمة المرور", "ok"); location.hash = "#/"; boot();
    });
  }

  function renderDeletedAccount() {
    app.innerHTML = `<div class="pending"><div class="card">${logoSVG(180)}<h2 style="margin:20px 0 8px;color:var(--brand-dark)">هذا الحساب محذوف</h2>
    <p style="color:var(--muted)">تم حذف حسابك (${esc(S.user.email)}) من النظام. للاستعادة تواصل مع مدير النظام.</p>
    <button class="btn btn-ghost mt" id="lo">${icon("logout", 18)} تسجيل الخروج</button></div></div>`;
    $("#lo").onclick = () => sb.auth.signOut();
  }

  function renderPending() {
    app.innerHTML = `<div class="pending"><div class="card">${logoSVG(180)}<h2 style="margin:20px 0 8px;color:var(--brand-dark)">حسابك بانتظار التفعيل</h2>
    <p style="color:var(--muted)">تم تسجيل حسابك (${esc(S.user.email)}). سيقوم مدير النظام بتحديد وظيفتك وصلاحياتك، وستظهر لك الشاشة تلقائياً فور التفعيل.</p>
    <button class="btn btn-ghost mt" id="lo">${icon("logout", 18)} تسجيل الخروج</button></div></div>`;
    $("#lo").onclick = () => sb.auth.signOut();
    X("pendingRendered");
  }

  // ---------- shell ----------
  function navItems() {
    const n = [["", "الرئيسية", "home"]];
    n.push(["customers", "العملاء", "users"]);
    n.push(["orders", "الطلبات والمشاريع", "orders"]);
    n.push(["docs/quote", "العروض والأسعار", "quote"]);
    n.push(["docs/design", "التصاميم", "design"]);
    n.push(["docs/contract", "العقود", "contract"]);
    n.push(["docs/measurement", "المقاسات", "ruler"]);
    n.push(["docs/sample", "طلب عينات", "layers"]);
    n.push(["docs/receipt", "الفواتير والدفعات", "receipt"]);
    if (isMgr() || has("sales") || has("accountant")) n.push(["salesdash", "لوحة المبيعات", "coins"]);
    if (isMgr()) { n.push(["sep"]); n.push(["users", "المستخدمون والصلاحيات", "shield"]); n.push(["audit", "سجل العمليات", "log"]); }
    X("nav", n);
    if (window.HM_PERM) return n.filter((i) => i[0] === "sep" || window.HM_PERM.navOk(i[0]));
    return n;
  }
  function alertsList() {
    const a = [];
    // تنبيهات كل قسم تظهر لأصحاب القسم فقط (مبيعات/محاسبة/إدارة) — وليس لكل الموظفين
    const sellers = canSell();
    const due = sellers ? S.orders.filter((o) => paidFor(o.id) < Number(o.required_deposit) && o.status !== "completed").length : 0;
    const pendingContracts = sellers ? S.orders.filter((o) => !o.contract_approved).length : 0;
    const readyToSend = sellers ? S.orders.filter((o) => !o.sent_to_factory_at && o.contract_approved && paidFor(o.id) >= Number(o.required_deposit)).length : 0;
    const meas = sellers || has("factory_manager") ? S.documents.filter((x) => x.kind === "measurement" && x.status !== "done").length : 0;
    if (pendingContracts) a.push(["a-orange", "contract", "مراجعة عقود بانتظار اعتماد", pendingContracts, "orders"]);
    if (due) a.push(["a-red", "coins", "دفعات مقدمة مستحقة من عملاء", due, "orders"]);
    if (readyToSend) a.push(["a-blue", "factory", "طلبات جاهزة للإرسال للمصنع", readyToSend, "orders"]);
    if (meas) a.push(["a-orange", "ruler", "طلبات قياس مفتوحة", meas, "docs/measurement"]);
    X("alerts", a);
    return a;
  }
  // ---- المشاهَد من التنبيهات: يُخفى من العدّاد ويُنقل لأسفل تحت «تمت مشاهدتها» (يعود كجديد إذا تغيّر عدده)
  const alSeenKey = () => "hm_alseen_" + (S.user && S.user.id);
  const alSig = (x) => x[2] + "#" + x[3];
  const alSeen = () => { try { return JSON.parse(localStorage.getItem(alSeenKey()) || "[]"); } catch (e) { return []; } };
  const alMark = (sigs) => { try { localStorage.setItem(alSeenKey(), JSON.stringify(Array.from(new Set(alSeen().concat(sigs))).slice(-300))); } catch (e) {} };
  function alSplit() { const all = alertsList(), sn = alSeen(); return { fresh: all.filter((x) => !sn.includes(alSig(x))), old: all.filter((x) => sn.includes(alSig(x))) }; }
  const alRow = (a, sz) => `<div class="alert ${a[0]}" data-go="${a[4]}" data-sig="${esc(alSig(a))}">${icon(a[1], sz)}${a[2]}<span class="n">${a[3]}</span></div>`;
  function alHtml(sz, empty) {
    const { fresh, old } = alSplit();
    if (!fresh.length && !old.length) return `<div class="empty">${empty}</div>`;
    return (fresh.length ? `<div class="alerts">${fresh.map((a) => alRow(a, sz)).join("")}</div>` : `<div class="empty">لا توجد تنبيهات جديدة 👌</div>`)
      + (old.length ? `<details class="al-seen"><summary>تمت مشاهدتها (${old.length})</summary><div class="alerts">${old.map((a) => alRow(a, sz)).join("")}</div></details>` : "");
  }
  function alBind(root) {
    (root || document).querySelectorAll("[data-go]").forEach((x) => (x.onclick = () => { if (x.dataset.sig) alMark([x.dataset.sig]); closeModal(); location.hash = "#/" + x.dataset.go; }));
  }

  function shell(inner) {
    const r = S.route.split("/")[0];
    const sub = S.route;
    const name = (S.profile && S.profile.full_name) || S.user.email;
    const al = alertsList();
    return `<div class="shell">
      <aside class="sidebar" id="sidebar">
        <div class="brand">${logoLockup(170, "light")}</div>
        <nav class="nav">${navItems().map((n) => n[0] === "sep" ? '<div class="sep"></div>' : `<a href="#/${n[0]}" class="${(n[0] === sub || (n[0] && n[0] === r && !n[0].includes("/"))) || (n[0] === "" && sub === "") ? "on" : ""}">${icon(n[2])}${n[1]}</a>`).join("")}</nav>
        <div class="side-foot">${XS("footer") || "المرحلة الأولى · الأساس والمبيعات"}</div>
      </aside>
      <div class="main">
        <header class="topbar">
          <button class="burger" id="burger">${icon("menu", 24)}</button>
          <div class="gsearch">${icon("search", 18)}<input class="input" id="gs" placeholder="ابحث عن عميل، رقم طلب، فاتورة أو جوال..." autocomplete="off"><div class="gresults" id="gr" hidden></div></div>
          <div class="top-spacer"></div>
          ${XS("topbar")}
          <span class="live"><i></i> مباشر</span>
          <button class="bell" id="bell">${icon("bell", 22)}${(() => { const f = alSplit().fresh; return f.length ? `<span class="dot">${f.reduce((a, b) => a + b[3], 0)}</span>` : ""; })()}</button>
          <div class="me"><div class="avatar">${esc(name.trim()[0] || "؟")}</div><div><b>${esc(ROLE_LABEL[S.roles[0]] || "")}</b><small>${esc(name)}${S.profile && S.profile.branch_id ? " · " + esc(branchName(S.profile.branch_id)) : ""}</small></div></div>
          <button class="btn btn-ghost btn-sm" id="lo" title="خروج">${icon("logout", 18)}</button>
        </header>
        <main class="content">${inner}</main>
      </div></div>`;
  }

  function bindShell() {
    $("#lo").onclick = () => sb.auth.signOut();
    $("#burger").onclick = () => $("#sidebar").classList.toggle("open");
    $("#bell").onclick = () => {
      const ov = modal("المهام والتنبيهات", alHtml(20, "لا توجد تنبيهات") + (alSplit().fresh.length ? '<div style="margin-top:10px;text-align:left"><button class="btn btn-ghost btn-sm" id="al-allseen">تعليم الكل كمشاهَد</button></div>' : ""));
      alBind(ov);
      const b = ov.querySelector("#al-allseen"); if (b) b.onclick = () => { alMark(alertsList().map(alSig)); closeModal(); render(true); };
    };
    const gs = $("#gs"), gr = $("#gr");
    gs.addEventListener("input", () => {
      const q = gs.value.trim().toLowerCase();
      if (!q) { gr.hidden = true; return; }
      const res = [];
      S.customers.forEach((c) => { if ((c.name + " " + (c.phone || "")).toLowerCase().includes(q)) res.push([`#/customer/${c.id}`, c.name, "عميل · " + (c.phone || "")]); });
      S.orders.forEach((o) => { const c = cust(o.customer_id); if ((String(o.order_no) + " " + o.work_type + " " + (c.name || "")).toLowerCase().includes(q)) res.push([`#/order/${o.id}`, `طلب #${o.order_no} — ${c.name || ""}`, o.work_type]); });
      S.documents.forEach((x) => { if ((String(x.doc_no) + " " + x.title).toLowerCase().includes(q)) res.push([`#/doc/${x.id}`, `${DOC[x.kind][0]} #${x.doc_no}`, x.title]); });
      X("search", q, res);
      gr.innerHTML = res.slice(0, 15).map((r) => `<a href="${r[0]}"><span>${esc(r[1])}</span><span class="kind">${esc(r[2])}</span></a>`).join("") || '<div class="empty">لا توجد نتائج</div>';
      gr.hidden = false;
    });
    gs.addEventListener("blur", () => setTimeout(() => (gr.hidden = true), 200));
  }

  // ---------- charts ----------
  function donut(parts, total, label) {
    const R = 70, C = 2 * Math.PI * R; let off = 0;
    const segs = parts.filter((p) => p.v > 0).map((p) => { const len = (p.v / (total || 1)) * C; const s = `<circle r="${R}" cx="90" cy="90" fill="none" stroke="${p.c}" stroke-width="26" stroke-dasharray="${len} ${C - len}" stroke-dashoffset="${-off}" transform="rotate(-90 90 90)"/>`; off += len; return s; }).join("");
    return `<svg width="180" height="180" viewBox="0 0 180 180"><circle r="${R}" cx="90" cy="90" fill="none" stroke="#f1eaea" stroke-width="26"/>${segs}<text x="90" y="88" text-anchor="middle" font-size="30" font-weight="800" fill="#2a1a1b">${total}</text><text x="90" y="112" text-anchor="middle" font-size="12" fill="#7b6b6c">${label}</text></svg>`;
  }
  function bars(groups, series) {
    const W = 320, H = 200, pad = 34;
    const max = Math.max(1, ...groups.flatMap((g) => g.vals));
    const gw = (W - pad) / groups.length, bw = Math.min(26, gw / (series.length + 1));
    let out = "";
    for (let i = 0; i <= 3; i++) { const y = H - 24 - ((H - 40) * i) / 3; out += `<line x1="${pad}" x2="${W}" y1="${y}" y2="${y}" stroke="#f1eaea"/><text x="${pad - 6}" y="${y + 4}" font-size="10" text-anchor="end" fill="#7b6b6c">${Math.round((max * i) / 3 / 1000)}K</text>`; }
    groups.forEach((g, gi) => {
      g.vals.forEach((v, si) => { const h = ((H - 40) * v) / max; const x = pad + gi * gw + (gw - bw * series.length) / 2 + si * bw; out += `<rect x="${x}" y="${H - 24 - h}" width="${bw - 3}" height="${h}" rx="2" fill="${series[si].c}"><title>${money(v)}</title></rect>`; });
      out += `<text x="${pad + gi * gw + gw / 2}" y="${H - 6}" font-size="11" text-anchor="middle" fill="#7b6b6c">${g.label}</text>`;
    });
    return `<svg viewBox="0 0 ${W} ${H}" width="100%">${out}</svg><ul class="legend" style="flex-direction:row;gap:16px;justify-content:center">${series.map((s) => `<li><span class="dot" style="background:${s.c}"></span>${s.n}</li>`).join("")}</ul>`;
  }

  // ---------- pages ----------
  function ordersTable(list, cols) {
    cols = cols || ["no", "cust", "branch", "type", "value", "status", "date"];
    const H = { no: "رقم الطلب", cust: "اسم العميل", branch: "الفرع", type: "نوع العمل", value: "القيمة", status: "الحالة", date: "تاريخ التحديث" };
    if (!list.length) return '<div class="empty">لا توجد طلبات</div>';
    return `<div class="tbl-wrap"><table><thead><tr>${cols.map((c) => `<th>${H[c]}</th>`).join("")}${window.HM_RDEL ? window.HM_RDEL.th("orders") : ""}</tr></thead><tbody>${list.map((o) => `<tr class="click" data-href="#/order/${o.id}">${cols.map((c) => `<td>${c === "no" ? o.order_no : c === "cust" ? esc(cust(o.customer_id).name) : c === "branch" ? esc(cityOf(o.branch_id)) : c === "type" ? esc(o.work_type) : c === "value" ? money(o.total_value) : c === "status" ? badge(o.status) : d(o.updated_at)}</td>`).join("")}${window.HM_RDEL ? window.HM_RDEL.cell("orders", o.id, "طلب #" + (o.order_no || "")) : ""}</tr>`).join("")}</tbody></table></div>`;
  }

  function pageDashboard() {
    if (!isMgr() && has("factory_manager") && !has("sales")) return `<div class="page-head"><div><h1>الرئيسية</h1><div class="sub">آخر التحديثات</div></div></div>${XS("dashboard", S.filter || { branch: "", from: "", to: "" })}`;
    if (!isMgr()) return pageSalesHome();
    const f = S.filter || { branch: "", from: "", to: "" };
    const inRange = (t) => (!f.from || t >= f.from) && (!f.to || t <= f.to + "T23:59");
    const SH = showrooms();
    const fIds = f.branch ? (sdIdsOf(f.branch) || [f.branch]) : null;
    const inF = (brid) => !fIds || fIds.includes(brid);
    const orders = S.orders.filter((o) => inF(o.branch_id) && inRange(o.created_at));
    const receipts = S.documents.filter((x) => x.kind === "receipt" && inRange(x.created_at) && inF((S.orders.find((o) => o.id === x.order_id) || cust(x.customer_id)).branch_id));
    const revenue = receipts.reduce((a, b) => a + Number(b.amount), 0);
    const pipeline = orders.reduce((a, b) => a + Number(b.total_value), 0);
    const quotes = S.documents.filter((x) => x.kind === "quote" && inRange(x.created_at));
    const cnt = (s) => orders.filter((o) => o.status === s).length;
    const parts = Object.keys(STATUS).map((k) => ({ k, v: cnt(k), c: STATUS[k][2] }));
    const months = []; const now = new Date();
    for (let i = 2; i >= 0; i--) { const m = new Date(now.getFullYear(), now.getMonth() - i, 1); months.push(m); }
    const groups = months.map((m) => ({ label: m.toLocaleDateString("ar-SA-u-ca-gregory", { month: "long" }), vals: SH.map((g) => S.orders.filter((o) => g.ids.includes(o.branch_id) && new Date(o.created_at).getMonth() === m.getMonth() && new Date(o.created_at).getFullYear() === m.getFullYear()).reduce((a, o) => a + Number(o.total_value), 0)) }));
    const colors = ["#3d7bd6", "#2f9e5b", "#ef9a3c", "#7e1416"];
    const late = orders.filter((o) => !o.sent_to_factory_at && (Date.now() - new Date(o.created_at)) / 864e5 > 14).length;
    const al = alertsList();
    const conv = quotes.length ? Math.round((quotes.filter((q) => q.status === "approved").length / quotes.length) * 100) : 0;
    const contractRate = orders.length ? Math.round((orders.filter((o) => o.contract_approved).length / orders.length) * 100) : 0;
    const collectRate = pipeline ? Math.min(100, Math.round((revenue / pipeline) * 100)) : 0;

    return `<div class="page-head"><div><h1>نظرة عامة</h1><div class="sub">مؤشرات هوم ماربل لحظة بلحظة</div></div>
      <div class="filters"><select class="input" id="fb"><option value="">كل المعارض</option>${SH.map((g) => `<option value="${g.key}" ${f.branch === g.key ? "selected" : ""}>${esc(g.name)}</option>`).join("")}</select>
      <input type="date" class="input" id="ff" value="${f.from}"><input type="date" class="input" id="ft" value="${f.to}"></div></div>
    <div class="grid g4">
      <div class="card"><div class="kpi"><div><div class="lbl">إجمالي الطلبات</div><div class="val">${orders.length}</div><div class="unit">طلب</div></div><div class="ico">${icon("orders", 26)}</div></div>
        <ul class="legend">${[["design", "قيد التصميم"], ["manufacturing", "قيد التنفيذ"], ["ready_install", "جاهز للتركيب"], ["completed", "مكتمل"]].map((s) => `<li><span class="dot" style="background:${STATUS[s[0]][2]}"></span>${s[1]}<b>${cnt(s[0])}</b></li>`).join("")}<li><span class="dot" style="background:var(--red)"></span>متأخر<b style="color:var(--red)">${late}</b></li></ul></div>
      <div class="card"><div class="kpi"><div><div class="lbl">قيمة المشاريع</div><div class="val">${money(pipeline)}</div><div class="unit">ريال سعودي</div></div><div class="ico">${icon("coins", 26)}</div></div><div class="kpi-foot">إجمالي قيمة الطلبات المسجلة</div></div>
      <div class="card"><div class="kpi"><div><div class="lbl">المحصّل</div><div class="val">${money(revenue)}</div><div class="unit">ريال سعودي</div></div><div class="ico">${icon("receipt", 26)}</div></div><div class="kpi-foot"><span class="up">${collectRate}%</span> نسبة التحصيل من قيمة المشاريع</div></div>
      <div class="card"><div class="kpi"><div><div class="lbl">المتبقي على العملاء</div><div class="val">${money(Math.max(0, pipeline - revenue))}</div><div class="unit">ريال سعودي</div></div><div class="ico">${icon("cart", 26)}</div></div><div class="kpi-foot">${S.customers.length} عميل مسجل · ${quotes.length} عرض سعر</div></div>
    </div>
    <div class="grid g3 mt">
      <div class="card"><div class="card-head"><h3>مبيعات الفروع</h3></div>${bars(groups, SH.map((g, i) => ({ n: g.name.replace("معرض ", ""), c: colors[i % 4] })))}</div>
      <div class="card"><div class="card-head"><h3>حالة الطلبات</h3></div><div style="display:flex;align-items:center;gap:14px;flex-wrap:wrap;justify-content:center">${donut(parts, orders.length, "إجمالي الطلبات")}<ul class="legend" style="min-width:150px">${parts.map((p) => `<li><span class="dot" style="background:${p.c}"></span>${STATUS[p.k][0]}<b>${p.v}</b></li>`).join("")}</ul></div></div>
      <div class="card"><div class="card-head"><h3>أداء الأقسام</h3></div>
        ${[["العروض المعتمدة", conv, "#2f9e5b"], ["توقيع العقود", contractRate, "#c98a6a"], ["التحصيل", collectRate, "#e2c9a8"]].map((x) => `<div class="hbar"><span>${x[0]}</span><div class="track"><div class="fill" style="width:${x[1]}%;background:${x[2]}"></div></div><b>${x[1]}%</b></div>`).join("")}</div>
    </div>
    <div class="grid g-wide mt">
      <div class="card"><div class="card-head"><h3>أحدث الطلبات</h3><a href="#/orders">عرض الكل</a></div>${ordersTable(orders.slice(0, 6))}</div>
      <div class="card"><div class="card-head"><h3>المهام والتنبيهات</h3>${alSplit().fresh.length ? `<span class="badge b-red">${alSplit().fresh.length}</span>` : ""}</div>${alHtml(18, "لا توجد تنبيهات 👌")}</div>
    </div>${XS("dashboard", f)}`;
  }

  function pageSalesHome() {
    const mine = S.orders.filter((o) => !S.profile || !S.profile.branch_id || o.branch_id === S.profile.branch_id);
    const upcoming = S.documents.filter((x) => (x.kind === "measurement") && x.scheduled_date).sort((a, b) => (a.scheduled_date > b.scheduled_date ? 1 : -1)).slice(0, 5);
    const tiles = [["new-customer", "عميل جديد", "userPlus"], ["new-doc:quote", "عرض سعر", "quote"], ["new-doc:design", "تصميم", "design"], ["new-doc:contract", "عقد جديد", "contract"], ["new-doc:measurement", "طلب مقاس", "ruler"], ["new-order", "رفع أوردر", "file"], ["new-doc:sample", "طلب عينات", "layers"], ["go:docs/measurement", "جدول القياسات", "calendar"], ["go:customers", "متابعة العملاء", "users"], ["new-doc:receipt", "الفواتير والدفعات", "receipt"]];
    return `<div class="page-head"><h1>الرئيسية</h1></div>
      <div class="tiles">${tiles.map((t) => `<div class="tile" data-act="${t[0]}">${icon(t[2], 36)}${t[1]}</div>`).join("")}</div>
      <div class="card mt"><div class="card-head"><h3>${icon("store")} طلباتي الحالية</h3><a href="#/orders">عرض الكل</a></div>${ordersTable(mine.slice(0, 6), ["no", "cust", "type", "status", "date"])}</div>
      <div class="grid g2 mt">
        <div class="card"><div class="card-head"><h3>${icon("users")} آخر العملاء المضافين</h3><a href="#/customers">عرض الكل</a></div>
          <div class="tbl-wrap"><table><thead><tr><th>الاسم</th><th>رقم الجوال</th><th>المدينة</th></tr></thead><tbody>${S.customers.slice(0, 5).map((c) => `<tr class="click" data-href="#/customer/${c.id}"><td>${esc(c.name)}</td><td dir="ltr" style="text-align:right">${esc(c.phone)}</td><td>${esc(c.city)}</td></tr>`).join("")}</tbody></table></div></div>
        <div class="card"><div class="card-head"><h3>${icon("calendar")} مواعيد القياس القادمة</h3><a href="#/docs/measurement">عرض الكل</a></div>
          ${upcoming.length ? `<div class="tbl-wrap"><table><thead><tr><th>التاريخ</th><th>العميل</th><th>الحالة</th></tr></thead><tbody>${upcoming.map((x) => `<tr class="click" data-href="#/doc/${x.id}"><td>${d(x.scheduled_date)}</td><td>${esc(cust(x.customer_id).name)}</td><td>${dbadge(x.status)}</td></tr>`).join("")}</tbody></table></div>` : '<div class="empty">لا توجد مواعيد</div>'}</div>
      </div>`;
  }

  // ---------- v5.6: لوحة المبيعات حسب الفرع (الخرج / الرياض ...) للمدير وقسم المبيعات ----------
  // صلاحية كل فرع على اللوحة: الخرج والرياض مفصولتان (salesdash.kharj / salesdash.riyadh)، والمدير يرى الكل
  // معرضان فقط: الخرج والرياض. أي فرع باسم/مدينة الرياض (مثل «الفرع الرئيسي») يُحتسب داخل معرض الرياض
  // حتى لا تختفي تحصيلات أو طلبات مسجلة على الفرع القديم ولا تتكرر في تبويب منفصل.
  const sdKeyOf = (b) => (/الخرج/.test((b.name || "") + " " + (b.city || "")) ? "kharj" : /الرياض/.test((b.name || "") + " " + (b.city || "")) ? "riyadh" : null);
  function showrooms() {
    const out = [{ key: "kharj", name: "معرض الخرج", city: "الخرج", ids: [] }, { key: "riyadh", name: "معرض الرياض", city: "الرياض", ids: [] }];
    const extra = [];
    (S.branches || []).forEach((b) => { const k = sdKeyOf(b); if (k) out.find((g) => g.key === k).ids.push(b.id); else extra.push({ key: b.id, name: b.name, city: b.city || "", ids: [b.id] }); });
    return out.filter((g) => g.ids.length).concat(extra);
  }
  const sdIdsOf = (key) => { if (!key) return null; const g = showrooms().find((x) => x.key === key); return g ? g.ids : [key]; };
  window.HM_SHOWROOMS = showrooms; window.HM_SHOWROOM_IDS = sdIdsOf;
  const sdOk = (key) => { if (!key) return true; const k = showrooms().find((g) => g.key === key); const perm = k && (k.key === "kharj" ? "salesdash.kharj" : k.key === "riyadh" ? "salesdash.riyadh" : null); return !perm || isMgr() || !window.HM_PERM || window.HM_PERM.ok(perm); };
  const sdCanSee = (b) => { const k = sdKeyOf(b); return !k || isMgr() || !window.HM_PERM || window.HM_PERM.ok("salesdash." + k); };
  function pageSalesDash(branchId) {
    if (!isMgr() && !has("sales") && !has("accountant")) return '<div class="empty">لا تملك صلاحية لفتح هذه الصفحة — راجع مدير النظام</div>';
    const bid = branchId || "";
    const b = showrooms().find((x) => x.key === bid) || null;
    if (b && !sdOk(b.key)) return '<div class="empty">لا تملك صلاحية عرض لوحة مبيعات هذا المعرض — راجع مدير النظام</div>';
    const allowed = showrooms().filter((g) => sdOk(g.key)).reduce((a, g) => a.concat(g.ids), []);
    const scopeIds = bid ? (sdIdsOf(bid) || []) : allowed;
    const inScope = (brid) => scopeIds.includes(brid);
    const ob = (o) => inScope(o.branch_id);
    const cb = (c) => inScope(c.branch_id);
    const docB = (x) => inScope((S.orders.find((o) => o.id === x.order_id) || cust(x.customer_id)).branch_id);
    const orders = S.orders.filter(ob);
    const quotes = S.documents.filter((x) => x.kind === "quote" && docB(x));
    const contracts = S.documents.filter((x) => x.kind === "contract" && docB(x));
    const receipts = S.documents.filter((x) => x.kind === "receipt" && docB(x));
    const pipeline = orders.reduce((a, o) => a + Number(o.total_value), 0);
    const revenue = receipts.reduce((a, x) => a + Number(x.amount), 0);
    const remaining = Math.max(0, pipeline - revenue);
    const approvedQ = quotes.filter((x) => x.status === "approved").length;
    const conv = quotes.length ? Math.round((approvedQ / quotes.length) * 100) : 0;
    const avg = orders.length ? pipeline / orders.length : 0;
    const custs = S.customers.filter(cb);
    const done = orders.filter((o) => o.status === "completed").length;
    const active = orders.filter((o) => o.status !== "completed" && o.status !== "cancelled").length;
    // اتجاه آخر 6 أشهر (محصّل الفرع)
    const months = []; const now = new Date();
    for (let i = 5; i >= 0; i--) { const m = new Date(now.getFullYear(), now.getMonth() - i, 1); months.push(m); }
    const trend = months.map((m) => ({ label: m.toLocaleDateString("ar-SA-u-ca-gregory", { month: "long" }), v: receipts.filter((x) => { const t = new Date(x.created_at); return t.getMonth() === m.getMonth() && t.getFullYear() === m.getFullYear(); }).reduce((a, x) => a + Number(x.amount), 0) }));
    const maxV = Math.max(1, ...trend.map((t) => t.v));
    const topCust = custs.map((c) => ({ c, v: receipts.filter((x) => x.customer_id === c.id).reduce((a, x) => a + Number(x.amount), 0) })).sort((x, y) => y.v - x.v).filter((x) => x.v > 0).slice(0, 5);
    const tabGroups = showrooms().filter((g) => sdOk(g.key));
    const tabs = (tabGroups.length > 1 ? `<a class="btn ${!bid ? "btn-primary" : "btn-line"} btn-sm" href="#/salesdash">كل فروعي</a>` : "") + tabGroups.map((g) => `<a class="btn ${bid === g.key ? "btn-primary" : "btn-line"} btn-sm" href="#/salesdash/${g.key}">${esc(g.name)}</a>`).join("");
    const kpi = (lbl, val, unit, ic) => `<div class="card"><div class="kpi"><div><div class="lbl">${lbl}</div><div class="val">${val}</div><div class="unit">${unit}</div></div><div class="ico">${icon(ic, 26)}</div></div></div>`;
    return `<div class="page-head"><div><h1>لوحة المبيعات ${b ? "— " + esc(b.name) : ""}</h1><div class="sub">مؤشرات المبيعات مفصّلة حسب الفرع (الخرج / الرياض)</div></div>
      <div class="filters" style="gap:6px;flex-wrap:wrap">${tabs}</div></div>
    <div class="grid g4">
      ${kpi("المحصّل", money(revenue), "ريال سعودي", "receipt")}
      ${kpi("قيمة الطلبات", money(pipeline), "ريال سعودي", "coins")}
      ${kpi("المتبقي على العملاء", money(remaining), "ريال سعودي", "cart")}
      ${kpi("متوسط قيمة الطلب", money(avg), "ريال سعودي", "quote")}
    </div>
    <div class="grid g4 mt">
      ${kpi("الطلبات", orders.length, `${active} نشط · ${done} مكتمل`, "orders")}
      ${kpi("عروض الأسعار", quotes.length, `${approvedQ} معتمد`, "quote")}
      ${kpi("العقود", contracts.length, "عقد مسجل", "contract")}
      ${kpi("العملاء", custs.length, `تحويل العروض ${conv}%`, "users")}
    </div>
    <div class="grid g-wide mt">
      <div class="card"><div class="card-head"><h3>المحصّل آخر 6 أشهر ${b ? "— " + esc(b.name) : ""}</h3></div>
        <div style="display:flex;align-items:flex-end;gap:10px;height:150px;padding:6px 4px">${trend.map((t) => `<div style="flex:1;text-align:center"><div style="background:var(--brand);border-radius:6px 6px 0 0;height:${Math.round((t.v / maxV) * 120)}px;min-height:2px" title="${money(t.v)}"></div><div style="font-size:11px;color:var(--muted);margin-top:4px">${t.label}</div><div style="font-size:11px;font-weight:700">${money(t.v)}</div></div>`).join("")}</div></div>
      <div class="card"><div class="card-head"><h3>أعلى العملاء تحصيلاً</h3></div>
        ${topCust.length ? `<div class="tbl-wrap"><table><thead><tr><th>العميل</th><th>المحصّل</th></tr></thead><tbody>${topCust.map((x) => `<tr class="click" data-href="#/customer/${x.c.id}"><td>${esc(x.c.name)}</td><td>${money(x.v)}</td></tr>`).join("")}</tbody></table></div>` : '<div class="empty">لا توجد تحصيلات بعد</div>'}</div>
    </div>
    <div class="card mt"><div class="card-head"><h3>أحدث الطلبات ${b ? "— " + esc(b.name) : ""}</h3><a href="#/orders">عرض الكل</a></div>${ordersTable(orders.slice(0, 8))}</div>`;
  }

  function pageCustomers() {
    const q = (S.cq || "").toLowerCase();
    const list = S.customers.filter((c) => !q || (c.name + (c.phone || "") + (c.city || "") + (c.customer_type === "company" ? "شركة" : "فرد") + (c.contact_person || "")).toLowerCase().includes(q));
    return `<div class="page-head"><div><h1>العملاء</h1><div class="sub">${S.customers.length} عميل مسجل</div></div>
      <div class="filters"><input class="input" id="cq" placeholder="بحث بالاسم أو الجوال" value="${esc(S.cq || "")}">${XS("customersTools")}${canSell() ? `<button class="btn btn-primary" data-act="new-customer">${icon("plus", 18)} عميل جديد</button>` : ""}</div></div>
      <div class="card"><div class="tbl-wrap"><table><thead><tr><th>الاسم</th><th>النوع</th><th>الجوال</th><th>المدينة</th><th>الفرع</th><th>الطلبات</th><th>تاريخ الإضافة</th></tr></thead><tbody>
      ${list.map((c) => `<tr class="click" data-href="#/customer/${c.id}"><td><b>${esc(c.name)}</b></td><td><span class="badge ${c.customer_type === "company" ? "b-blue" : "b-gray"}">${c.customer_type === "company" ? "شركة" : "فرد"}</span></td><td dir="ltr" style="text-align:right">${esc(c.phone)}</td><td>${esc(c.city)}</td><td>${esc(branchName(c.branch_id))}</td><td>${S.orders.filter((o) => o.customer_id === c.id).length}</td><td>${d(c.created_at)}</td></tr>`).join("") || '<tr><td colspan="6" class="empty">لا توجد نتائج</td></tr>'}
      </tbody></table></div></div>`;
  }

  function docsTable(list, showCust) {
    if (!list.length) return '<div class="empty">لا توجد مستندات</div>';
    return `<div class="tbl-wrap"><table><thead><tr><th>الرقم</th><th>النوع</th><th>العنوان</th>${showCust ? "<th>العميل</th>" : ""}<th>المبلغ</th><th>الحالة</th><th>التاريخ</th>${window.HM_RDEL ? window.HM_RDEL.th("documents") : ""}</tr></thead><tbody>${list.map((x) => `<tr class="click" data-href="#/doc/${x.id}"><td>${x.doc_no}</td><td>${DOC[x.kind][0]}</td><td>${esc(x.title)}</td>${showCust ? `<td>${esc(cust(x.customer_id).name)}</td>` : ""}<td>${money(x.amount)}</td><td>${dbadge(x.status)}</td><td>${d(x.scheduled_date || x.created_at)}</td>${window.HM_RDEL ? window.HM_RDEL.cell("documents", x.id, (DOC[x.kind] ? DOC[x.kind][0] : "مستند") + " #" + (x.doc_no || "")) : ""}</tr>`).join("")}</tbody></table></div>`;
  }

  function pageCustomer(id) {
    const c = cust(id); if (!c.id) return '<div class="empty">العميل غير موجود</div>';
    const orders = S.orders.filter((o) => o.customer_id === id);
    const docs = S.documents.filter((x) => x.customer_id === id);
    const total = orders.reduce((a, b) => a + Number(b.total_value), 0);
    const paid = docs.filter((x) => x.kind === "receipt").reduce((a, b) => a + Number(b.amount), 0);
    const tab = S.ctab || "orders";
    const tabs = [["orders", "سجل الطلبات"], ["contract", "العقود"], ["invoice", "الفواتير"], ["receipt", "الدفعات"], ["design", "التصاميم"], ["quote", "عروض الأسعار"], ["measurement", "المقاسات"]];
    return `<div class="page-head"><div><h1>${esc(c.name)}</h1><div class="sub">الملف الإلكتروني الموحد للعميل</div></div>
      <div class="filters">${canSell() ? `<button class="btn btn-ghost" data-act="edit-customer" data-id="${c.id}">${icon("edit", 18)} تعديل</button><button class="btn btn-primary" data-act="new-order" data-cust="${c.id}">${icon("plus", 18)} طلب جديد</button><button class="btn btn-line" data-act="new-doc:quote" data-cust="${c.id}">عرض سعر</button>` : ""}${isMgr() ? `<button class="btn btn-danger" data-act="del-customer" data-id="${c.id}">${icon("trash", 18)}</button>` : ""}</div></div>
      <div class="grid g-wide">
        <div class="card"><div class="card-head"><h3>بيانات التواصل</h3></div><dl class="kv"><dt>نوع العميل</dt><dd><span class="badge ${c.customer_type === "company" ? "b-blue" : "b-gray"}">${c.customer_type === "company" ? "شركة" : "فرد"}</span></dd>${c.customer_type === "company" ? `<dt>الشخص المسؤول</dt><dd>${esc(c.contact_person) || "—"}</dd><dt>السجل التجاري</dt><dd dir="ltr" style="text-align:right">${esc(c.cr_no) || "—"}</dd><dt>الرقم الضريبي</dt><dd dir="ltr" style="text-align:right">${esc(c.tax_no) || "—"}</dd>` : ""}<dt>الجوال</dt><dd dir="ltr" style="text-align:right">${esc(c.phone) || "—"}</dd><dt>البريد</dt><dd>${esc(c.email) || "—"}</dd><dt>المدينة</dt><dd>${esc(c.city) || "—"}</dd><dt>العنوان</dt><dd>${esc(c.address) || "—"}</dd><dt>الفرع</dt><dd>${esc(branchName(c.branch_id))}</dd><dt>ملاحظات</dt><dd>${esc(attClean(c.notes)) || "—"}</dd></dl></div>
        <div class="card"><div class="card-head"><h3>الملخص المالي</h3></div><dl class="kv"><dt>عدد الطلبات</dt><dd>${orders.length}</dd><dt>إجمالي القيمة</dt><dd>${money(total)} ر.س</dd><dt>المدفوع</dt><dd style="color:var(--green)">${money(paid)} ر.س</dd><dt>المتبقي</dt><dd style="color:var(--red)">${money(Math.max(0, total - paid))} ر.س</dd></dl></div>
      </div>
      ${attOf(c.notes).length ? `<div class="card mt"><div class="card-head"><h3>مرفقات العميل (${attOf(c.notes).length})</h3></div><div class="filters">${attOf(c.notes).map((p, n) => `<button class="btn btn-line btn-sm" data-act="open-att" data-path="${esc(p)}">${icon("file", 16)} مرفق ${n + 1}</button>`).join("")}</div></div>` : ""}
      <div class="card mt"><div class="tabbar">${tabs.map((t) => `<button data-ctab="${t[0]}" class="${tab === t[0] ? "on" : ""}">${t[1]}</button>`).join("")}</div>
        ${tab === "orders" ? ordersTable(orders, ["no", "type", "value", "status", "date"]) : docsTable(docs.filter((x) => x.kind === tab))}</div>${XS("customerSection", c)}`;
  }

  function pageOrders() {
    const f = S.of || "";
    const list = S.orders.filter((o) => !f || o.status === f);
    return `<div class="page-head"><div><h1>الطلبات والمشاريع</h1><div class="sub">متابعة الطلبات من التصميم حتى التسليم</div></div>
      <div class="filters"><select class="input" id="of"><option value="">كل الحالات</option>${Object.keys(STATUS).map((k) => `<option value="${k}" ${f === k ? "selected" : ""}>${STATUS[k][0]}</option>`).join("")}</select>${canSell() ? `<button class="btn btn-primary" data-act="new-order">${icon("plus", 18)} رفع أوردر</button>` : ""}</div></div>
      <div class="card">${ordersTable(list)}</div>`;
  }

  function pageOrder(id) {
    const o = S.orders.find((x) => x.id === id); if (!o) return '<div class="empty">الطلب غير موجود</div>';
    const c = cust(o.customer_id);
    const docs = S.documents.filter((x) => x.order_id === id);
    const paid = paidFor(id);
    const depOk = paid >= Number(o.required_deposit);
    const ready = o.contract_approved && depOk; // v5.4: اعتماد العقد وحده كافٍ
    const pct = Number(o.total_value) ? Math.min(100, Math.round((paid / Number(o.total_value)) * 100)) : 0;
    const sent = !!o.sent_to_factory_at;
    const row = (ok, label, sub, act) => `<div class="gate-row"><span class="st ${ok ? "ok" : "no"}">${icon(ok ? "check" : "x", 16)}</span><div><b>${label}</b><div style="font-size:13px;color:var(--muted)">${sub}</div></div><div class="act">${act || ""}</div></div>`;
    return `<div class="page-head"><div><h1>طلب #${o.order_no} — ${esc(o.work_type)}</h1><div class="sub"><a href="#/customer/${c.id}">${esc(c.name)}</a> · ${esc(branchName(o.branch_id))} · ${badge(o.status)}</div></div>
      <div class="filters">${canSell() ? `<button class="btn btn-ghost" data-act="edit-order" data-id="${o.id}">${icon("edit", 18)} تعديل</button><button class="btn btn-line" data-act="new-doc:receipt" data-cust="${c.id}" data-order="${o.id}">${icon("receipt", 18)} سند قبض</button>` : ""}${isMgr() ? `<button class="btn btn-danger" data-act="del-order" data-id="${o.id}">${icon("trash", 18)}</button>` : ""}</div></div>
      <div class="grid g-wide">
        <div class="card"><div class="card-head"><h3>${icon("factory")} ضوابط الإرسال للمصنع</h3>${sent ? `<span class="badge b-green">أُرسل ${d(o.sent_to_factory_at)}</span>` : ""}</div>
          <div class="gate">
            ${row(o.contract_approved, "اعتماد العقد", o.contract_approved ? "تم توقيع واعتماد العقد" : "العقد بانتظار الاعتماد", canSell() && !sent ? `<button class="btn btn-sm ${o.contract_approved ? "btn-line" : "btn-success"}" data-toggle="contract_approved">${o.contract_approved ? "إلغاء" : "اعتماد"}</button>` : "")}
            ${row(depOk, "الدفعة المقدمة", `المطلوب ${money(o.required_deposit)} ر.س · المدفوع ${money(paid)} ر.س`, "")}
          </div>
          ${sent ? "" : `<button class="btn ${ready ? "btn-primary" : "btn-line"} btn-block mt" id="send-factory" ${ready && canSell() ? "" : "disabled"}>${icon("factory", 18)} إرسال الطلب للمصنع</button>${ready ? "" : '<p style="font-size:13px;color:var(--muted);margin-top:8px;text-align:center">لا يُرسل الطلب للمصنع إلا بعد اعتماد العقد وتحقق الدفعة المقدمة المطلوبة.</p>'}`}
        </div>
        <div class="card"><div class="card-head"><h3>تفاصيل الطلب</h3></div><dl class="kv"><dt>قيمة الطلب</dt><dd>${money(o.total_value)} ر.س</dd><dt>الدفعة المطلوبة</dt><dd>${money(o.required_deposit)} ر.س</dd><dt>المتبقي</dt><dd style="color:var(--red)">${money(Math.max(0, o.total_value - paid))} ر.س</dd><dt>تاريخ الإنشاء</dt><dd>${d(o.created_at)}</dd><dt>الوصف</dt><dd style="white-space:pre-wrap">${esc(o.description) || "—"}</dd></dl>
          <div style="margin-top:14px;font-size:13px">نسبة السداد ${pct}%<div class="progress"><div style="width:${pct}%"></div></div></div>
          ${isMgr() || has("factory_manager") ? `<div class="field mt"><label>تحديث الحالة</label><select class="input" id="ost">${Object.keys(STATUS).map((k) => `<option value="${k}" ${o.status === k ? "selected" : ""}>${STATUS[k][0]}</option>`).join("")}</select></div>` : ""}
        </div>
      </div>
      <div class="card mt"><div class="card-head"><h3>مستندات الطلب</h3>${canSell() ? `<div class="filters">${["quote", "design", "contract", "measurement", "invoice"].map((k) => `<button class="btn btn-ghost btn-sm" data-act="new-doc:${k}" data-cust="${c.id}" data-order="${o.id}">+ ${DOC[k][0]}</button>`).join("")}</div>` : ""}</div>${docsTable(docs)}</div>${XS("orderSection", o)}`;
  }

  function pageDocs(kind) {
    if (kind === "measurement" && window.HM_MEAS) return HM_MEAS.hubPage();
    const list = S.documents.filter((x) => x.kind === kind);
    const title = { quote: "العروض والأسعار", design: "التصاميم", contract: "العقود", measurement: "المقاسات وطلبات القياس", receipt: "الفواتير والدفعات", sample: "طلب عينات", invoice: "الفواتير" }[kind];
    const extra = kind === "receipt" ? S.documents.filter((x) => x.kind === "invoice") : [];
    return `<div class="page-head"><div><h1>${title}</h1><div class="sub">${list.length} مستند</div></div>${canSell() ? `<div class="filters"><button class="btn btn-primary" data-act="new-doc:${kind}">${icon("plus", 18)} ${kind === "receipt" ? "سند قبض جديد" : DOC[kind][0] + " جديد"}</button>${kind === "receipt" ? `<button class="btn btn-ghost" data-act="new-doc:invoice">${icon("plus", 18)} فاتورة</button>` : ""}</div>` : ""}</div>
      <div class="card">${kind === "receipt" ? '<div class="card-head"><h3>سندات القبض</h3></div>' : ""}${docsTable(list, true)}</div>
      ${kind === "receipt" ? `<div class="card mt"><div class="card-head"><h3>الفواتير</h3></div>${docsTable(extra, true)}</div>` : ""}`;
  }

  function pageDoc(id) {
    const x = S.documents.find((y) => y.id === id); if (!x) return '<div class="empty">المستند غير موجود</div>';
    const c = cust(x.customer_id); const o = S.orders.find((y) => y.id === x.order_id);
    const items = Array.isArray(x.items) ? x.items : [];
    return `<div class="page-head"><div><h1>${DOC[x.kind][0]} #${x.doc_no}</h1><div class="sub"><a href="#/customer/${c.id}">${esc(c.name)}</a>${o ? ` · <a href="#/order/${o.id}">طلب #${o.order_no}</a>` : ""} · ${dbadge(x.status)}</div></div>
      <div class="filters"><button class="btn btn-primary" data-act="print" data-id="${x.id}">${icon("print", 18)} طباعة / PDF</button>${canSell() ? `<button class="btn btn-ghost" data-act="edit-doc" data-id="${x.id}">${icon("edit", 18)} تعديل</button>` : ""}${isMgr() ? `<button class="btn btn-danger" data-act="del-doc" data-id="${x.id}">${icon("trash", 18)}</button>` : ""}</div></div>
      <div class="card"><dl class="kv"><dt>العنوان</dt><dd>${esc(x.title)}</dd><dt>المبلغ</dt><dd>${money(x.amount)} ر.س</dd>${x.kind === "invoice" && (S.orders.find((y) => y.id === x.order_id)) ? (() => { const oo = S.orders.find((y) => y.id === x.order_id); const tt = orderTotals(oo); return `<dt>قيمة الطلب بدون ضريبة</dt><dd>${money(tt.base)} ر.س</dd><dt>ضريبة القيمة المضافة 15%</dt><dd>${money(tt.vat)} ر.س</dd><dt>المدفوع مقدماً</dt><dd style="color:var(--green)">${money(tt.paid)} ر.س</dd><dt>المتبقي</dt><dd style="color:var(--red)">${money(Math.max(0, Number(x.amount || 0) - tt.paid))} ر.س</dd>`; })() : ""}${x.scheduled_date ? `<dt>الموعد</dt><dd>${d(x.scheduled_date)}</dd>` : ""}<dt>التفاصيل</dt><dd style="white-space:pre-wrap">${esc(x.details) || "—"}</dd><dt>التاريخ</dt><dd>${d(x.created_at)}</dd></dl>
      ${x.meta && x.meta.attachments && x.meta.attachments.length ? `<div class="card mt"><div class="card-head"><h3>المرفقات (${x.meta.attachments.length})</h3></div><div class="filters">${x.meta.attachments.map((p, n) => `<button class="btn btn-line btn-sm" data-act="open-att" data-path="${esc(p)}">${icon("file", 16)} مرفق ${n + 1}</button>`).join("")}</div></div>` : ""}${x.kind === "contract" ? "" : items.length ? `<div class="tbl-wrap mt"><table><thead><tr><th>البند</th><th>الوحدة</th><th>الكمية</th><th>السعر</th><th>الإجمالي</th></tr></thead><tbody>${items.map((i) => `<tr><td>${esc(i.name)}</td><td>${esc(unitLbl(i) || "قطعة")}</td><td>${esc(i.qty)}</td><td>${money(i.price)}</td><td>${money(itemTotal(i))}</td></tr>`).join("")}</tbody></table></div>` : ""}</div>
      ${x.kind === "contract" ? `<div class="card mt hmc-preview"><div class="card-head"><h3>معاينة العقد الموحد (أفقي)</h3></div><div class="hmc-scroll">${contractHtml(x)}</div></div>` : ""}${XS("docSection", x)}`;
  }

  function pageUsers() {
    if (!isMgr()) return '<div class="empty">لا تملك صلاحية</div>';
    const admin = has("admin", "executive");
    return `<div class="page-head"><div><h1>المستخدمون والصلاحيات</h1><div class="sub">حدد وظيفة وفرع كل موظف — يتم تطبيق الصلاحيات فوراً<br><b style="color:var(--brand-dark)">الحساب الجديد لا يستطيع الدخول قبل تفعيل بريده: افتح رابط التفعيل الذي وصله، أو أرسله له من زر «إرسال رابط التفعيل» في صف الموظف.</b></div></div></div>
      <div class="card"><div class="tbl-wrap"><table><thead><tr><th>الاسم</th><th>البريد</th><th>الفرع</th>${Object.keys(ROLE_LABEL).map((r) => `<th title="${esc(ROLE_DESC[r] || "")}">${ROLE_LABEL[r]}</th>`).join("")}${window.HM_PERM ? "<th>صلاحيات فرعية</th>" : ""}<th>إجراءات</th></tr></thead><tbody>
      ${S.profiles.map((p) => { const rs = S.allRoles.filter((r) => r.user_id === p.id).map((r) => r.role); return `<tr><td><b>${esc(p.full_name)}</b></td><td dir="ltr" style="text-align:right">${esc(p.email)}</td>
        <td>${admin ? `<select class="input" data-branch="${p.id}" style="min-width:130px"><option value="">—</option>${branchList(p.branch_id).map((b) => `<option value="${b.id}" ${p.branch_id === b.id ? "selected" : ""}>${esc(branchLabel(b))}</option>`).join("")}</select>` : esc(branchName(p.branch_id))}</td>
        ${Object.keys(ROLE_LABEL).map((r) => `<td style="text-align:center"><input type="checkbox" class="check" style="accent-color:var(--brand);width:18px;height:18px" data-role="${r}" data-uid="${p.id}" ${rs.includes(r) ? "checked" : ""} ${admin && !(p.id === S.user.id && (r === "admin" || r === "executive")) ? "" : "disabled"}></td>`).join("")}${window.HM_PERM ? `<td>${window.HM_PERM.userCell(p, rs)}</td>` : ""}<td style="white-space:nowrap">${admin ? `<button class="btn btn-sm btn-line" data-act="resend-confirm" data-email="${esc(p.email)}" title="إن لم يستطع الموظف الدخول لأن بريده غير مُفعَّل — هذا الزر يعيد إرسال رابط التفعيل إلى بريده">إرسال رابط التفعيل</button> ` : ""}${admin ? `<button class="btn btn-sm btn-line" data-act="user-roles" data-id="${p.id}" title="الوظائف والصلاحيات التفصيلية">الوظائف</button>` : ""}${admin && p.id !== S.user.id ? ` <button class="btn btn-sm btn-danger" data-act="del-user" data-id="${p.id}" title="حذف الحساب (يمكن استعادته)">${icon("trash", 14)}</button>` : ""}</td></tr>`; }).join("")}
      </tbody></table></div><p style="font-size:13px;color:var(--muted);margin-top:12px">الموظف الجديد ينشئ حسابه من شاشة الدخول ← "حساب جديد"، ثم يظهر هنا. لا يستطيع الدخول قبل فتح رابط التفعيل الذي يصله على بريده. زر «إرسال رابط التفعيل» يعيد إرسال ذلك الرابط فقط، ولا يفتح الحساب من داخل البرنامج. أول حساب في النظام يصبح مدير النظام تلقائياً.</p></div>
      ${admin ? (() => { const dl = (S.delUsers || []).filter((x) => !x.restored_at); return `<div class="card mt"><div class="card-head"><h3>الحسابات المحذوفة</h3><span class="badge ${dl.length ? "b-red" : "b-gray"}">${dl.length}</span></div>
        ${dl.length ? `<div class="tbl-wrap"><table><thead><tr><th>الاسم</th><th>البريد</th><th>حذفه</th><th>تاريخ الحذف</th><th></th></tr></thead><tbody>${dl.map((x) => { const r = x.record || {}; return `<tr><td><b>${esc(r.full_name || "—")}</b></td><td dir="ltr" style="text-align:right">${esc(r.email || "")}</td><td>${esc(x.deleted_email || "—")}</td><td>${d(x.deleted_at)}</td><td><button class="btn btn-sm btn-success" data-act="restore-user" data-id="${x.record_id}">${icon("refresh", 14)} استعادة</button></td></tr>`; }).join("")}</tbody></table></div>` : '<div class="empty">لا توجد حسابات محذوفة</div>'}
        <p style="font-size:13px;color:var(--muted);margin-top:12px">الحساب المحذوف يتوقف عن العمل داخل البرنامج فوراً ويبقى محفوظاً هنا حتى تستعيده. تسجيل الدخول نفسه يُلغى عند الحذف إن نجح اتصال دالة السيرفر؛ وإن فشل يظهر تنبيه بذلك. ولأن تسجيل الدخول الملغى لا يُستعاد، الموظف المستعاد قد يحتاج إلى إنشاء حساب جديد بنفس البريد.</p></div>`; })() : ""}
      ${admin ? `<div class="card mt"><div class="card-head"><h3>الفروع / المعارض</h3><button class="btn btn-ghost btn-sm" data-act="new-branch">${icon("plus", 16)} فرع جديد</button></div><div class="tbl-wrap"><table><thead><tr><th>الفرع</th><th>المدينة</th><th>العملاء</th><th>الطلبات</th></tr></thead><tbody>${S.branches.map((b) => `<tr><td>${esc(b.name)}</td><td>${esc(b.city)}</td><td>${S.customers.filter((c) => c.branch_id === b.id).length}</td><td>${S.orders.filter((o) => o.branch_id === b.id).length}</td></tr>`).join("")}</tbody></table></div></div>` : ""}`;
  }

  function userRolesForm(p) {
    const cur = S.allRoles.filter((r) => r.user_id === p.id).map((r) => r.role);
    const all = Array.from(new Set(Object.keys(ROLE_LABEL).concat(Object.keys(EXT_ROLE))));
    const self = p.id === S.user.id;
    const ov = modal("وظائف «" + esc(p.full_name) + "»", `<p style="font-size:13px;color:var(--muted);margin-bottom:10px">${esc(p.email)} — حدد كل ما ينطبق على الموظف. التغيير يُطبَّق فوراً.</p>
      <div class="grid2">${all.map((r) => `<label class="check" style="display:flex;gap:8px;align-items:center;padding:6px 0"><input type="checkbox" class="check" data-ur="${r}" ${cur.includes(r) ? "checked" : ""} ${self && (r === "admin" || r === "executive") ? "disabled" : ""} style="accent-color:var(--brand);width:18px;height:18px"> ${esc(ROLE_LABEL[r] || EXT_ROLE[r])}</label>`).join("")}</div>`,
      `<button class="btn btn-primary" id="save">حفظ الوظائف</button><button class="btn btn-line" data-close>إلغاء</button>`);
    $("#save", ov).onclick = async () => {
      const want = Array.from(ov.querySelectorAll("input[data-ur]")).filter((c) => c.checked).map((c) => c.dataset.ur);
      try {
        const fresh = await sb.from("user_roles").select("role").eq("user_id", p.id);
        if (fresh.error) throw fresh.error;
        const curNow = (fresh.data || []).map((x) => x.role);
        const add = want.filter((r) => !curNow.includes(r));
        const rem = curNow.filter((r) => !want.includes(r));
        for (const r of add) { const x = await sb.from("user_roles").insert({ user_id: p.id, role: r }); if (x.error && !/duplicate|23505/i.test(x.error.message || "")) throw x.error; }
        for (const r of rem) { const x = await sb.from("user_roles").delete().eq("user_id", p.id).eq("role", r); if (x.error) throw x.error; }
        closeModal(); toast("تم تحديث الوظائف: " + add.length + " إضافة، " + rem.length + " إزالة", "ok"); await refresh();
      } catch (er) { toast(errMsg(er), "err"); }
    };
  }

  async function deleteAccount(p, roles) {
    try {
      // الجلسة قد تكون انتهت (أي تسجيل خروج في أي جهاز يلغي كل جلسات المستخدم) — نتحقق ونجدّد قبل أي حذف
      const sess = await sb.auth.getSession();
      let live = !!(sess && sess.data && sess.data.session);
      if (!live) {
        const rf = await sb.auth.refreshSession();
        live = !!(rf && rf.data && rf.data.session);
      }
      if (!live) return toast("انتهت جلستك — سجّل الدخول من جديد ثم أعد المحاولة. لم يُحذف أي شيء.", "err");
      // الحساب والصلاحيات لا يوجد عليهما مُشغِّل سلة محذوفات في القاعدة، لذلك يُحفظان هنا صراحةً قبل الحذف
      const batch = Date.now();
      const arc = (table, rec) => sb.from("deleted_records").insert({ table_name: table, record_id: p.id, record: rec, batch: batch, deleted_by: S.user.id, deleted_email: S.user.email || "" });
      const a1 = await arc("profiles", { id: p.id, full_name: p.full_name, email: p.email, branch_id: p.branch_id, created_at: p.created_at });
      if (a1.error) throw a1.error;
      for (const r of roles) {
        const a2 = await arc("user_roles", { user_id: p.id, role: r });
        if (a2.error) throw a2.error;
        const x = await sb.from("user_roles").delete().eq("user_id", p.id).eq("role", r);
        if (x.error) throw x.error;
      }
      const pr = await sb.from("profiles").delete().eq("id", p.id);
      if (pr.error) throw pr.error;
      let revoked = false, why = "", deadSession = false;
      try {
        const callRevoke = async () => {
          const rv = await sb.functions.invoke("admin-delete-user", { body: { action: "ban_user", confirm: true, email: p.email, ban: true } });
          const data = rv && rv.data;
          if (data && data.ok && (data.banned || data.removed)) return { revoked: true };
          if (data && data.ok && data.found === false) return { why: "لا يوجد مستخدم دخول بهذا البريد" };
          if (data && data.ok && data.removed === false) return { why: "لا يوجد مستخدم دخول بهذا البريد" };
          if (data && (data.error === "bad_session" || data.error === "no_session")) return { dead: true };
          const st = rv && rv.error && rv.error.context && rv.error.context.status;
          if (st === 401) return { dead: true };
          return { why: (data && (data.error || data.detail)) || (rv && rv.error && rv.error.message) || "invoke_failed" };
        };
        await sb.auth.refreshSession();
        let res = await callRevoke();
        if (res.dead) { // جلسة ميتة: نجدد مرة أخرى ثم نعيد المحاولة، وإن فشلت نقولها بصراحة
          const rf = await sb.auth.refreshSession();
          if (rf && rf.error) deadSession = true;
          else { res = await callRevoke(); if (res.dead) deadSession = true; }
        }
        if (res.revoked) revoked = true; else if (!deadSession) why = res.why || "";
      } catch (e) { why = String((e && e.message) || e); }
      S.profiles = S.profiles.filter((x) => x.id !== p.id);
      S.allRoles = S.allRoles.filter((r) => r.user_id !== p.id);
      render(true);
      if (revoked) toast("تم حذف الحساب وإيقاف تسجيل الدخول — البيانات محفوظة في «الحسابات المحذوفة» ويمكن استعادته", "ok");
      else if (deadSession) toast("تم حذف الحساب من النظام وحُفظ في «الحسابات المحذوفة»، لكن جلستك انتهت قبل إيقاف تسجيل الدخول. سجّل الدخول من جديد ثم أعد المحاولة من سلة المحذوفات.", "err");
      else toast("تم حذف الحساب من النظام وحُفظ في «الحسابات المحذوفة»، لكن تعذّر إيقاف تسجيل الدخول" + (why ? " (" + why + ")" : "") + " — أعد المحاولة أو أوقفه من قسم Authentication في لوحة Supabase", "err");
      await refresh();
    } catch (er) { toast(errMsg(er), "err"); await refresh(); }
  }
  async function restoreAccount(uid) {
    try {
      const rec = (S.delUsers || []).find((x) => x.record_id === uid && !x.restored_at);
      if (!rec) return toast("الحساب غير موجود في المحذوفات", "err");
      // أولاً: إعادة تفعيل تسجيل الدخول (كان موقوفاً عند الحذف) حتى يجد ملف الموظف مستخدم دخول يستند إليه
      try {
        const em = (rec.record && rec.record.email) || "";
        if (em) await sb.functions.invoke("admin-delete-user", { body: { action: "ban_user", confirm: true, email: em, ban: false } });
      } catch (e) { console.error("[restore unban]", e); }
      // ثم: الاستعادة تمر بدالة القاعدة (نفس مسار سلة المحذوفات) لأن الإدخال المباشر في profiles تمنعه سياسات RLS
      const r = await sb.rpc("hm_restore_deleted", { _id: rec.id });
      if (r.error) throw r.error;
      const n = Number((r.data && r.data.ok) || 0);
      if (!n) throw new Error("لم تُستعد أي سجلات — راجع سلة المحذوفات");
      S.delUsers = (S.delUsers || []).filter((x) => x.record_id !== uid);
      S.profiles = S.profiles.filter((x) => x.id !== uid);
      toast("تمت استعادة الحساب وصلاحياته ✓", "ok");
      await refresh();
    } catch (er) { toast(errMsg(er), "err"); }
  }

  function pageAudit() {
    if (!isMgr()) return '<div class="empty">لا تملك صلاحية</div>';
    const T = {
      customers: "العملاء", orders: "الطلبات", documents: "المستندات", user_roles: "الصلاحيات", profiles: "الموظفون",
      branches: "الفروع", order_items: "بنود التصنيع", production_logs: "سجل الإنتاج", quality_checks: "فحص الجودة",
      measurement_visits: "زيارات القياس", installation_jobs: "التركيبات", suppliers: "الموردون",
      inventory_items: "أصناف المخزون", inventory_movements: "حركات المخزون", inventory_reservations: "حجز المواد",
      purchase_requests: "طلبات الشراء", auth_password: "كلمات المرور", deleted_records: "سلة المحذوفات",
      store_orders: "طلبات المتجر", store_products: "منتجات المتجر", coupons: "الكوبونات", hm_notes: "ملحوظات العملاء",
      hm_templates: "قوالب العقود", saved_reports: "التقارير", support_threads: "الدعم الفني", support_messages: "رسائل الدعم",
      chat_rooms: "الدردشات", chat_messages: "رسائل الدردشات", announcements: "الإشعارات", hr_employees: "الموارد البشرية",
      fin_entries: "المالية", mkt_campaigns: "التسويق", hm_user_perms: "الصلاحيات الفرعية",
    };
    X("auditLabels").forEach((m) => { if (m && typeof m === "object") Object.assign(T, m); });
    const A = { INSERT: ["إضافة", "b-green"], UPDATE: ["تعديل", "b-blue"], DELETE: ["حذف", "b-red"] };
    const who = (l) => l.user_email || ((S.profiles.find((p) => p.id === l.user_id) || {}).email || "") || "—";
    const desc = (l) => {
      const p = l.payload || {};
      const ch = l.changes || {};
      const r = ch.new || ch || {};
      return p.label || r.name || r.title || r.full_name || r.email || (r.doc_no ? "مستند #" + r.doc_no : "") || (r.order_no ? "طلب #" + r.order_no : "") || (r.pr_no ? "طلب شراء #" + r.pr_no : "") || (r.role ? ROLE_LABEL[r.role] || r.role : "") || (l.record_id ? "…" + String(l.record_id).slice(-6) : "") || XS("auditDesc", l.table_name, r) || "";
    };
    const q = String(S.aq || "").trim().toLowerCase();
    const list = (S.audit || []).filter((l) => !q || ((T[l.table_name] || l.table_name) + " " + who(l) + " " + desc(l) + " " + l.action).toLowerCase().includes(q));
    return `<div class="page-head"><div><h1>سجل العمليات</h1><div class="sub">آخر ${money((S.audit || []).length)} عملية مع التاريخ والمستخدم المسؤول</div></div>
      <div class="filters"><input class="input" id="aq" placeholder="بحث بالمستخدم أو القسم أو السجل" value="${esc(S.aq || "")}"></div></div>
      <div class="card"><div class="tbl-wrap"><table><thead><tr><th>التاريخ والوقت</th><th>المستخدم</th><th>العملية</th><th>القسم</th><th>السجل</th></tr></thead><tbody>
      ${list.map((l) => `<tr><td>${new Date(l.created_at).toLocaleString("en-GB")}</td><td>${esc(who(l))}</td><td><span class="badge ${(A[l.action] || [l.action, "b-gray"])[1]}">${(A[l.action] || [l.action])[0]}</span></td><td>${esc(T[l.table_name] || l.table_name)}</td><td>${esc(desc(l))}</td></tr>`).join("") || '<tr><td colspan="5" class="empty">لا توجد عمليات بعد</td></tr>'}
      </tbody></table></div></div>`;
  }

  // ---------- forms ----------
  const branchOpts = (sel) => branchList(sel).map((b) => `<option value="${b.id}" ${sel === b.id ? "selected" : ""}>${esc(branchLabel(b))}</option>`).join("");
  const custOpts = (sel) => (sel ? "" : `<option value="">— اختر العميل —</option>`) + S.customers.map((c) => `<option value="${c.id}" ${sel === c.id ? "selected" : ""}>${esc(c.name)} — ${esc(c.phone || "")}</option>`).join("");

  function customerForm(c) {
    c = c || { branch_id: S.profile && S.profile.branch_id };
    const ov = modal(c.id ? "تعديل بيانات العميل" : "إضافة عميل جديد", `<form id="mf">
      <div class="field"><label>نوع العميل *</label><div class="seg" id="ctype"><label><input type="radio" name="customer_type" value="individual" ${c.customer_type === "company" ? "" : "checked"}> فرد</label><label><input type="radio" name="customer_type" value="company" ${c.customer_type === "company" ? "checked" : ""}> شركة</label></div></div>
      <div class="grid2"><div class="field"><label id="lb-name">اسم العميل *</label><input class="input" name="name" required value="${esc(c.name)}"></div>
      <div class="field co-only"><label>الشخص المسؤول (جهة الاتصال)</label><input class="input" name="contact_person" value="${esc(c.contact_person)}"></div>
      <div class="field co-only"><label>السجل التجاري</label><input class="input" name="cr_no" dir="ltr" value="${esc(c.cr_no)}"></div>
      <div class="field co-only"><label>الرقم الضريبي</label><input class="input" name="tax_no" dir="ltr" value="${esc(c.tax_no)}"></div>
      <div class="field"><label>رقم الجوال</label><input class="input" name="phone" dir="ltr" value="${esc(c.phone)}"></div>
      <div class="field"><label>البريد</label><input class="input" name="email" type="email" dir="ltr" value="${esc(c.email)}"></div>
      <div class="field"><label>المدينة</label><input class="input" name="city" value="${esc(c.city)}"></div></div>
      <div class="field"><label>العنوان</label><input class="input" name="address" value="${esc(c.address)}"></div>
      <div class="field"><label>الفرع</label><select class="input" name="branch_id">${branchOpts(c.branch_id)}</select></div>
      <div class="field"><label>المرفقات (صور وملفات — معاينة وحذف وأكثر من ملف)</label><input class="input" type="file" id="cu-att" multiple accept="image/*,.pdf,.doc,.docx,.xls,.xlsx,.dwg"><div id="cu-att-list" style="margin-top:8px"></div></div>
      <div class="field"><label>ملاحظات</label><textarea class="input" name="notes">${esc(attClean(c.notes))}</textarea></div></form>`,
      `<button class="btn btn-primary" id="save">حفظ</button><button class="btn btn-line" data-close>إلغاء</button>`);
    const syncType = () => { const sel = ov.querySelector('#mf [name="customer_type"]:checked'); const co = !!sel && sel.value === "company"; ov.querySelectorAll(".co-only").forEach((e) => (e.style.display = co ? "" : "none")); $("#lb-name", ov).textContent = co ? "اسم الشركة *" : "اسم العميل *"; };
    ov.querySelectorAll('input[name="customer_type"]').forEach((e) => (e.onchange = syncType)); syncType();
    const cmeta = { attachments: attOf(c.notes) };
    (function wireCuAtt() {
      const F = FILES(); const box = $("#cu-att-list", ov); const input = $("#cu-att", ov); if (!box || !input) return;
      const draw = () => {
        box.innerHTML = F ? F.photos(cmeta.attachments, "cu-att-del") : '<div class="p2-muted">الرفع غير متاح</div>';
        if (F) F.hydratePhotos(box);
        box.querySelectorAll("[data-act='cu-att-del']").forEach((b) => (b.onclick = (ev) => { ev.stopPropagation(); cmeta.attachments = cmeta.attachments.filter((p) => p !== b.dataset.path); draw(); }));
      };
      input.onchange = async (e) => { if (!F) return toast("الرفع غير متاح", "err"); const paths = await F.upload(e.target.files, "customers"); cmeta.attachments = cmeta.attachments.concat(paths); e.target.value = ""; draw(); };
      draw();
    })();
    $("#save", ov).onclick = async () => {
      const f = $("#mf", ov); if (!f.reportValidity()) return;
      const v = formData(f);
      v.notes = attSet(v.notes, cmeta.attachments || []);
      if (v.customer_type !== "company") { v.contact_person = null; v.cr_no = null; v.tax_no = null; }
      const save = (val) => (c.id ? sb.from("customers").update(val).eq("id", c.id).select().single() : sb.from("customers").insert({ ...val, created_by: S.user.id }).select().single());
      let r = await save(v);
      if (r.error && /customer_type|contact_person|cr_no|tax_no/.test(r.error.message || "")) { toast("تنبيه: شغّل ملف 0004 في Supabase لحفظ نوع العميل", "err"); const { customer_type, contact_person, cr_no, tax_no, ...rest } = v; r = await save(rest); }
      if (r.error) return toast(errMsg(r.error), "err");
      closeModal(); toast("تم حفظ بيانات العميل", "ok"); await refresh(); location.hash = "#/customer/" + r.data.id;
    };
  }

  function orderForm(o, custId) {
    o = o || { customer_id: custId };
    if (!S.customers.length) return toast("أضف عميلاً أولاً", "err");
    const ov = modal(o.id ? `تعديل طلب #${o.order_no}` : "رفع أوردر جديد", `<form id="mf">
      <div class="field"><label>العميل *</label><select class="input" name="customer_id" required>${custOpts(o.customer_id)}</select></div>
      <div class="grid2"><div class="field"><label>نوع العمل *</label><input class="input" name="work_type" required list="wt" value="${esc(o.work_type)}"><datalist id="wt"><option>مطابخ رخام</option><option>مغاسل رخام</option><option>درج رخام</option><option>طاولات رخام</option><option>أعمال خشبية</option><option>غرفة ملابس</option><option>مجلس</option></datalist></div>
      <div class="field"><label>الفرع</label><select class="input" name="branch_id">${branchOpts(o.branch_id || cust(o.customer_id).branch_id || (S.profile && S.profile.branch_id))}</select></div>
      <div class="field"><label>قيمة الطلب (ر.س)</label><input class="input" type="number" step="0.01" name="total_value" value="${o.total_value || 0}"></div>
      <div class="field"><label>الدفعة المقدمة المطلوبة (ر.س)</label><input class="input" type="number" step="0.01" name="required_deposit" value="${o.required_deposit || 0}"></div></div>
      ${o.id ? "" : `<div class="field"><label>الحالة</label><select class="input" name="status">${["design", "measurement", "awaiting_contract"].map((k) => `<option value="${k}">${STATUS[k][0]}</option>`).join("")}</select></div>`}
      <div class="field"><label>الوصف والمواصفات</label><textarea class="input" name="description">${esc(o.description)}</textarea></div></form>`,
      `<button class="btn btn-primary" id="save">حفظ</button><button class="btn btn-line" data-close>إلغاء</button>`);
    const tv = $("[name=total_value]", ov), dep = $("[name=required_deposit]", ov);
    if (!o.id) tv.addEventListener("input", () => (dep.value = (Number(tv.value) * 0.5).toFixed(2)));
    $("#save", ov).onclick = async () => {
      const f = $("#mf", ov); if (!f.reportValidity()) return;
      const v = formData(f);
      if (!v.customer_id) return toast("اختر العميل أولاً", "err");
      if (Number(v.total_value || 0) < 0 || Number(v.required_deposit || 0) < 0) return toast("القيم لا تكون بالسالب", "err");
      if (Number(v.required_deposit || 0) > Number(v.total_value || 0)) return toast("الدفعة المقدمة أكبر من قيمة الطلب", "err");
      const r = o.id ? await sb.from("orders").update(v).eq("id", o.id).select().single() : await sb.from("orders").insert({ ...v, created_by: S.user.id }).select().single();
      if (r.error) return toast(errMsg(r.error), "err");
      closeModal(); toast("تم حفظ الطلب", "ok"); await refresh(); location.hash = "#/order/" + r.data.id;
    };
  }

  // ======================= v5.4: المستندات (عرض سعر مرتبط بالمخزن + عقد موحد أفقي) =======================
  const FILES = () => window.HM_FILES || null;
  const STOCK = () => window.HM_STOCK || null;
  const SALE_LBL = { piece: "قطعة", meter: "متر طولي", sqm: "متر مربع" };
  const unitLbl = (i) => (i && i.sale_type ? SALE_LBL[i.sale_type] || "" : "");
  /* v5.6.51: تطبيع الأرقام — يقبل الفواصل (9,750) والفواصل العربية (١٢٣٤٫٥٦) والأرقام الهندية والمسافات */
  const num = (v) => {
    if (v == null || v === "") return 0;
    if (typeof v === "number") return isFinite(v) ? v : 0;
    let s = String(v).trim(); if (!s) return 0;
    s = s.replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))).replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)));
    s = s.replace(/[٬،,\s\u00a0\u202f']/g, "").replace(/٫/g, ".");
    s = s.replace(/[^0-9.\-]/g, "");
    const parts = s.split("."); if (parts.length > 2) s = parts[0] + "." + parts.slice(1).join("");
    const n = parseFloat(s);
    return isFinite(n) ? n : 0;
  };
  /* v5.6.53: مرفقات العميل بدون تغيير في قاعدة البيانات — بتتخزن كعلامة مخفية جوه حقل الملاحظات */
  const attOf = (notes) => { const m = String(notes || "").match(/\[\[hmfiles:(\[.*?\])\]\]/); try { const a = m ? JSON.parse(m[1]) : []; return Array.isArray(a) ? a : []; } catch (e) { return []; } };
  const attClean = (notes) => String(notes || "").replace(/\n?\[\[hmfiles:\[.*?\]\]\]/g, "").trim();
  const attSet = (notes, arr) => { const clean = attClean(notes); return (arr && arr.length) ? clean + (clean ? "\n" : "") + "[[hmfiles:" + JSON.stringify(arr) + "]]" : clean; };
  const itemTotal = (i) => (i && i.total_manual != null && i.total_manual !== "" ? num(i.total_manual) : num(i.qty) * num(i.price)); /* v5.6.41: الإجمالي = الكمية × السعر تلقائياً، ويمكن كتابة رقم يدوي بدلاً منه — بدون أي حساب مقاس أو مساحة */
  const CT_FIELDS = [["material", "نوع الخامة / الرخام"], ["color", "اللون"], ["thickness", "السماكة"], ["finish", "التشطيب"], ["dimensions", "الأبعاد / المقاسات"], ["area", "المساحة الإجمالية (م²)"], ["delivery", "مدة التنفيذ / موعد التسليم"], ["install", "ملاحظات التركيب"]];
  const CT_TERMS = `أولاً: الرخام
1. يبدأ التصنيع بعد اعتماد هذا العقد.
2. يتم سداد كامل قيمة الفاتورة قبل موعد التركيب بـ (24) ساعة.
3. الرخام الطبيعي والصناعي يتميز بعروق وتدرجات لونية تختلف من قطعة لأخرى، وهو ما يمنحه طابعه الفريد، ولا يعتبر ذلك عيباً في المنتج ولا يمكن مطابقة اللون والعرق الرخامي بنسبة 100%.
4. لا يمكن إجراء تعديلات على التصميم أو المقاسات بعد بدء التصنيع، وفي حال إمكانية تنفيذ التعديل يتم احتساب تكلفته بعد موافقة العميل.
5. الحد الأقصى لطول المغسلة المصنعة من قطعة واحدة هو 2 متر، وما زاد عن ذلك يتم تنفيذه وفق الحلول الفنية المناسبة لطبيعة المشروع.
6. عند تنفيذ الأعمال خارج محافظة الخرج تضاف تكلفة النقل والتركيب حسب موقع المشروع، ويتم توضيحها للعميل مسبقاً.
7. في حال تأخر العميل في استلام المنتج لأكثر من 30 يوماً من تاريخ إشعاره بالجاهزية، تحتفظ المؤسسة بحق احتساب رسوم التخزين إن وجدت.
ثانياً: الأعمال الخشبية
1. تنفذ الأعمال الخشبية وفق المواصفات والخامات المعتمدة في العقد.
2. للمحافظة على جودة المنتج، ينصح بتجنب التعرض للمياه والرطوبة المباشرة واستخدامه بالطريقة المخصصة له.
3. لا تشمل الأعمال الخشبية أي ضمان.
ثالثاً: الأدوات الصحية والإكسسوارات
1. تخضع الأدوات الصحية والإكسسوارات لضمان الشركة المصنعة.
2. يقتصر الضمان على عيوب الصناعة، ولا يشمل الكسر أو سوء الاستخدام أو التركيب من قبل جهة أخرى.
رابعاً: الاستلام والصيانة
1. يرجى معاينة الأعمال عند الاستلام، وإبلاغ المؤسسة بأي ملاحظات خلال 7 أيام من تاريخ التسليم.
2. للمحافظة على الرخام الطبيعي، ينصح باستخدام المنظفات المخصصة له، وتجنب المواد الحمضية أو الكيميائية القوية.
3. جميع المقاسات المذكورة في العقد تعتمد على الرفع الميداني والمخططات المعتمدة.
الصور والتصاميم ثلاثية الأبعاد هي للتوضيح، وقد تطرأ تعديلات بسيطة أثناء التنفيذ بما لا يؤثر على الشكل العام أو جودة العمل.`;
  const CT_CSS = `.hmc{font-family:Tajawal,sans-serif;color:#2a1a1b;font-size:13px;line-height:1.6;background:#fff}
  .hmc-head{display:flex;justify-content:space-between;align-items:center;border-bottom:3px solid #2a1a1b;padding-bottom:8px}
  .hmc-brand{text-align:center;color:#7e1416;font-size:13px}.hmc-title{text-align:center}.hmc-title h1{color:#7e1416;font-size:26px;margin:0}.hmc-title div{color:#7b6b6c}
  .hmc-meta{text-align:left;font-size:13px}
  .hmc-parties{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin:10px 0}
  .hmc-box{border:1px solid #d9c9c8;border-radius:8px;padding:8px 12px;background:#faf5f4}.hmc-box h4{margin:0 0 4px;color:#7e1416;font-size:14px}
  .hmc-main{display:grid;grid-template-columns:1fr 1.5fr;gap:12px;margin-top:6px;page-break-inside:avoid}
  .hmc-sec{border:1px solid #d9c9c8;border-radius:8px;padding:8px 10px}.hmc-sec h4{margin:0 0 6px;color:#4a1416;font-size:14px}
  .hmc-imgs{display:flex;flex-wrap:wrap;gap:6px}.hmc-imgs img{max-width:100%;max-height:250px;object-fit:contain;border:1px solid #ece4e3;border-radius:6px;background:#fff}
  .hmc-imgs.many img{max-width:48%}.hmc-none{color:#9a8b8c;font-size:12px;padding:20px 0;text-align:center;width:100%}
  .hmc-draw{display:grid;grid-template-columns:1.25fr 1fr;gap:10px}
  .hmc-fields{display:grid;grid-template-columns:auto 1fr;gap:3px 10px;align-content:start;font-size:12.5px}.hmc-fields dt{color:#7b6b6c;font-weight:700}.hmc-fields dd{margin:0;border-bottom:1px dotted #cfc2c1;min-height:18px}
  .hmc table{width:100%;border-collapse:collapse;margin-top:10px;font-size:12.5px}.hmc th{background:#7e1416;color:#fff;padding:6px 8px;text-align:right}.hmc td{border-bottom:1px solid #ece4e3;padding:5px 8px}
  .hmc-tot{display:flex;gap:18px;justify-content:flex-end;margin-top:8px;font-weight:800;color:#7e1416;font-size:14px;flex-wrap:wrap}
  .hmc-terms{white-space:pre-wrap;margin-top:8px;font-size:12px}
  .hmc-sign{display:flex;justify-content:space-between;margin-top:34px}.hmc-sign div{border-top:1px solid #999;width:230px;text-align:center;padding-top:6px}
  @media (max-width:820px){.hmc-main,.hmc-draw,.hmc-parties{grid-template-columns:1fr}}`;


  // ---------- v5.6: تفصيقة المبلغ كتابة + بيانات المنشأة الثابتة ----------
  const CO = { name: "هوم ماربل للرخام و المغاسل والادوات الصحية", addr: "الخرج - حي الخزامى - طريق الملك سعود", phone: "0551666774", tax: "310918393300003", cr: "7023174316", cr2: "1011145888" };
  function tafqeet(num) {
    num = Math.round((Number(num) || 0) * 100) / 100;
    if (!num) return "صفر";
    const ones = ["", "واحد", "اثنان", "ثلاثة", "أربعة", "خمسة", "ستة", "سبعة", "ثمانية", "تسعة", "عشرة", "أحد عشر", "اثنا عشر", "ثلاثة عشر", "أربعة عشر", "خمسة عشر", "ستة عشر", "سبعة عشر", "ثمانية عشر", "تسعة عشر"];
    const tens = ["", "عشرة", "عشرون", "ثلاثون", "أربعون", "خمسون", "ستون", "سبعون", "ثمانون", "تسعون"];
    const hund = ["", "مائة", "مائتان", "ثلاثمائة", "أربعمائة", "خمسمائة", "ستمائة", "سبعمائة", "ثمانمائة", "تسعمائة"];
    const three = (n) => { const h = Math.floor(n / 100), r = n % 100; const parts = []; if (h) parts.push(hund[h]); if (r) { if (r < 20) parts.push(ones[r]); else { const o = r % 10, t = Math.floor(r / 10); parts.push(o ? ones[o] + " و" + tens[t] : tens[t]); } } return parts.join(" و"); };
    const grp = (n, one, two, many) => { if (n === 1) return one; if (n === 2) return two; if (n >= 3 && n <= 10) return three(n) + " " + many; return three(n) + " " + one; };
    const int = Math.floor(num), frac = Math.round((num - int) * 100);
    const parts = [];
    const m = Math.floor(int / 1000000), th = Math.floor((int % 1000000) / 1000), r = int % 1000;
    if (m) parts.push(grp(m, "مليون", "مليونان", "ملايين"));
    if (th) parts.push(grp(th, "ألف", "ألفان", "آلاف"));
    if (r) parts.push(three(r));
    let out = (parts.join(" و") || "صفر") + " ريال سعودي";
    if (frac) out += " و" + three(frac) + " هللة";
    return out + " فقط لا غير";
  }
  (function () { const s = document.createElement("style"); s.id = "hmc-css"; s.textContent = CT_CSS; document.head.appendChild(s); })();
  // ---------- v5.6: العقد بهيكلة «اتفاقية عمل» من 5 صفحات (نموذج هوم ماربل التصنيعي) ----------
  const CT_CSS2 = `.hm5{font-family:Tajawal,sans-serif;color:#2a1a1b;font-size:12.5px;line-height:1.55;background:#fff}
  .hm5-pg{page-break-after:always;break-after:page;position:relative;min-height:176mm;padding:0 1mm 8mm}
  .hm5-pg:last-child{page-break-after:auto}
  .hm5-head{display:flex;justify-content:space-between;align-items:center;border-bottom:1.5px solid #999;padding-bottom:6px;margin-bottom:10px}
  .hm5-brand{text-align:center;color:#7e1416}.hm5-brand b{color:#7e1416;font-size:15px}.hm5-brand small{display:block;font-size:12px}
  .hm5-title{text-align:center;font-size:21px;font-weight:800;text-decoration:underline;margin:2px 0 7px}
  .hm5-dl{display:flex;flex-direction:column;gap:4px}
  .hm5-dl span{display:inline-block;border:1px dashed #999;border-radius:5px;padding:1px 12px;font-size:12px;min-width:110px}
  .hm5-box{border:1.5px solid #7e1416;margin:7px 0}
  .hm5-box h4{margin:0;background:#fff;border-bottom:1.5px solid #7e1416;padding:6px;text-align:center;color:#2a1a1b;font-size:15px}
  .hm5-box .bd{padding:7px 14px;text-align:center;line-height:1.85}
  .hm5-sub{border-top:1.5px solid #7e1416;padding:6px 14px;text-align:center;line-height:1.85}
  .hm5-sub2{border-top:1.5px solid #7e1416;padding:14px;text-align:center;color:#8a7b7c}
  .hm5-kv{width:100%;border-collapse:collapse;margin:6px 0}.hm5-kv th{background:#f6eceb;color:#2a1a1b;border:1.5px solid #7e1416;padding:5px;text-align:right;width:46%;font-size:13px}.hm5-kv td{border:1.5px solid #7e1416;padding:5px;font-weight:700}
  .hm5-note{border:1.5px solid #7e1416;padding:8px;text-align:center;font-weight:800;margin-top:-2px}
  table.hm5-it{width:100%;border-collapse:collapse;margin-top:8px;font-size:13px}
  .hm5-it th{background:#7e1416;color:#fff;padding:7px;text-align:right}.hm5-it td{border:1px solid #d9c9c8;padding:6px 8px}
  .hm5-tot{margin-top:10px;font-size:13px}.hm5-tot div{display:flex;justify-content:space-between;border-bottom:1px solid #ece4e3;padding:5px 2px}.hm5-tot b{color:#7e1416}
  .hm5-words{margin-top:10px;border:1.5px solid #7e1416;padding:8px 12px;font-weight:700}
  .hm5-imgs{display:flex;flex-wrap:wrap;gap:8px;justify-content:center}.hm5-imgs img{max-width:100%;max-height:86mm;object-fit:contain;border:1px solid #ece4e3;border-radius:6px}
  .hm5-imgs.many img{max-width:32%;max-height:78mm}
  .hm5-none{color:#9a8b8c;text-align:center;padding:30px 0;border:1px dashed #d9c9c8;border-radius:8px}
  .hm5-terms{font-size:12px;line-height:1.8}.hm5-terms h4{color:#7e1416;margin:12px 0 2px;font-size:14px}
  .hm5-pgnum{position:absolute;bottom:2mm;left:0;right:0;text-align:center;font-size:11px;color:#999}
  .hm5-sig{display:flex;justify-content:space-between;margin-top:24px}.hm5-sig div{border-top:1px solid #999;width:220px;text-align:center;padding-top:6px;font-size:13px}`;
  function contractHtml(x, urls) {
    urls = urls || {};
    const c = cust(x.customer_id); const o = S.orders.find((y) => y.id === x.order_id);
    const m = x.meta || {}; const f = m.fields || {}; const items = Array.isArray(x.items) ? x.items : [];
    const total = Number(x.amount || 0); const dep = Number(m.deposit != null && m.deposit !== "" ? m.deposit : o ? o.required_deposit : 0);
    const rem = Math.max(0, total - dep);
    const rep = f.rep_name || (S.profile && S.profile.full_name) || "";
    const loc = f.location || c.address || c.city || "";
    const img = (p) => `<img src="${esc(urls[p] || "")}" alt="">`;
    const gal = (arr, emptyTxt) => (arr && arr.length ? `<div class="hm5-imgs ${arr.length > 1 ? "many" : ""}">${arr.map(img).join("")}</div>` : `<div class="hm5-none">${emptyTxt}</div>`);
    const head = `<div class="hm5-head"><div class="hm5-dl"><span>اليوم: ${new Date(x.created_at || Date.now()).toLocaleDateString("ar-SA-u-ca-gregory", { weekday: "long" })}</span><span>التاريخ: ${d(x.created_at || new Date())}</span></div>
      <div class="hm5-brand"><b>Home Marble</b><small>هوم ماربل</small></div>${logoSVG(110)}</div><div class="hm5-title">اتفاقية عمـــل</div>`;
    const pgNum = (n) => `<div class="hm5-pgnum">${n} / 5</div>`;
    const subtotal = (x.meta && x.meta.totals && x.meta.totals.sub != null) ? Number(x.meta.totals.sub) : items.reduce((a2, i) => a2 + itemTotal(i), 0); const ct = quoteTotals(x);
    // صفحة 1: بيانات العميل وبيانات الموظف مدخل الطلب
    const p1 = `<div class="hm5-pg">${head}
      <div class="hm5-box"><h4>موضوع الاتفاقيه</h4><div class="bd" style="font-weight:800">${esc(x.title || "")}</div></div>
      <div class="hm5-box"><h4>الطرف الأول</h4><div class="bd">${esc(CO.name)}<br>س. ت رقم ${CO.cr2}<br>مدينة الخرج طريق الملك سعود<br>هاتف رقم ${CO.phone}</div>
        <div class="hm5-sub">ويمثل هذا العقد &nbsp;: <b>${esc(rep)}</b> &nbsp; بصفته ممثل مبيعات</div></div>
      <div class="hm5-box"><h4>الطرف الثاني</h4><div class="bd" style="text-align:right;line-height:2.4">
        <div>السيد &nbsp;: <b>${esc(c.name || "—")}</b>${c.customer_type === "company" && c.contact_person ? ` — المسؤول: ${esc(c.contact_person)}` : ""}</div>
        <div>رقم الجوال &nbsp;: <span dir="ltr">${esc(c.phone || "—")}</span></div>
        <div>الموقع &nbsp;: ${esc(loc || "—")}</div></div>
        <div class="hm5-sub2">التوقيع</div></div>
      <p style="text-align:center;line-height:2.2;margin-top:14px">بما ان الطرف الأول مؤسسة تعمل في مجال المغاسل الرخاميه والرخام و الاخشاب ولديها مصنع متخصص في هذا المجال . ولديها الإمكانيات الفنيه للعمل لذا اتفق الطرفان وذلك حسب المواصفات الفنيه والرسومات الهندسيه والتعليمات التي اعتمدها الطرفان ومرفق لها نسخه بهذا العقد .</p>
      ${pgNum(1)}</div>`;
    // صفحة 2: قيمة العقد + مكان عرض السعر
    const p2 = `<div class="hm5-pg">${head}
      <table class="hm5-kv"><tr><th>قيمة العقد</th><td>${money(total)} ر.س</td></tr>
      <tr><th>تم استلام دفعة مقدمة</th><td>${money(dep)} ر.س</td></tr>
      <tr><th>المبلغ المتبقي</th><td>${money(rem)} ر.س</td></tr>
      <tr><th>مدة التنفيذ</th><td>${esc(f.delivery || "—")}</td></tr></table>
      <div class="hm5-note">لن يتم تحديد موعد التركيب إلا بعد سداد المبلغ المتبقي بالكامل</div>
      ${m.payment_terms ? `<div class="hm5-terms"><b>شروط الدفع:</b> ${esc(m.payment_terms)}</div>` : ""}
      <h3 style="color:#7e1416;margin:16px 0 4px">مكان عرض السعر</h3>
      ${items.length ? `<table class="hm5-it"><thead><tr><th>الرقم</th><th>رقم الصنف</th><th>اسم الصنف</th><th>الوحدة</th><th>المستودع</th><th>الكمية</th><th>السعر الفرعي</th><th>السعر الإجمالي</th></tr></thead><tbody>${items.map((i, n2) => { const inv = i.inventory_item_id && STOCK() ? STOCK().list().find((z) => z.id === i.inventory_item_id) : null; return `<tr><td>${n2 + 1}</td><td>${esc(inv && inv.sku || i.sku || "—")}</td><td>${esc(i.name)}</td><td>${esc(unitLbl(i) || "قطعة")}</td><td>${esc((inv && inv.location) || "—")}</td><td>${esc(i.qty)}</td><td>${money(i.price)}</td><td>${money(itemTotal(i))}</td></tr>`; }).join("")}</tbody></table>` : `<div class="hm5-none">لا توجد بنود</div>`}
      <div class="hm5-tot"><div><span>الإجمالي قبل الخصم</span><b>${money(ct.sub)} ر.س</b></div><div><span>الخصم</span><b>${money(ct.disc)} ر.س</b></div><div><span>الإجمالي غير شامل ضريبة القيمة المضافة</span><b>${money(ct.net)} ر.س</b></div><div><span>قيمة العقد الإجمالية</span><b>${money(total)} ر.س</b></div></div>
      <div class="hm5-words">المبلغ كتابةً: ${esc(tafqeet(total))}</div>
      ${pgNum(2)}</div>`;
    // صفحة 3: مقاسات التصميم
    const p3 = `<div class="hm5-pg">${head}
      <h3 style="color:#7e1416;margin:4px 0 8px">مقاسات التصميم</h3>
      <table class="hm5-kv">${CT_FIELDS.map((k) => `<tr><th>${k[1]}</th><td>${esc(f[k[0]] || "—")}</td></tr>`).join("")}</table>
      <h3 style="color:#7e1416;margin:14px 0 6px">الرسم الهندسي</h3>${gal(m.drawing_images, "لم يُرفق رسم هندسي")}
      ${pgNum(3)}</div>`;
    // صفحة 4: صور التصميم
    const p4 = `<div class="hm5-pg">${head}
      <h3 style="text-align:center;font-size:20px;margin:6px 0 12px">التصميم</h3>${gal(m.design_images, "لم تُرفق صورة تصميم")}
      ${pgNum(4)}</div>`;
    // صفحة 5: التعليمات والشروط
    const p5 = `<div class="hm5-pg">${head}
      <h3 style="text-align:center;color:#7e1416;letter-spacing:6px;margin:4px 0 8px">التعليمـــات</h3>
      <div class="hm5-terms" style="white-space:pre-wrap">${esc(x.details || CT_TERMS)}</div>
      <div class="hm5-sig"><div>توقيع الطرف الثاني (العميل)</div><div>ختم وتوقيع الطرف الأول</div></div>
      ${pgNum(5)}</div>`;
    return `<div class="hm5">${p1}${p2}${p3}${p4}${p5}</div>`;
  }
  async function printContract(x) {
    const w = window.open("", "_blank"); if (!w) return toast("اسمح بالنوافذ المنبثقة للطباعة", "err");
    const m = x.meta || {}; const paths = [].concat(m.design_images || [], m.drawing_images || []); const urls = {};
    if (paths.length) { try { const r = await sb.storage.from("hm-files").createSignedUrls(paths, 3600); (r.data || []).forEach((u) => { if (u.signedUrl) urls[u.path] = u.signedUrl; }); } catch (e) { console.error(e); } }
    w.document.write(`<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>اتفاقية عمل ${x.doc_no || ""}</title><link href="https://homemarble.vercel.app/fonts/fonts.css" rel="stylesheet"><style>@page{size:A4 landscape;margin:8mm}body{margin:0;padding:6px}${CT_CSS2}@media print{button{display:none}}</style></head><body>${contractHtml(x, urls)}<script>var im=[].slice.call(document.images);Promise.all(im.map(function(i){return i.complete?1:new Promise(function(r){i.onload=i.onerror=r})})).then(function(){setTimeout(function(){window.print()},400)})<\/script></body></html>`);
    w.document.close();
  }

  function docForm(kind, x, custId, orderId) {
    x = x || { kind, customer_id: custId, order_id: orderId, status: kind === "measurement" ? "scheduled" : "draft", items: [] };
    const isNew = !x.id; kind = x.kind;
    if (kind === "measurement" && isNew && window.HM_MEAS) { HM_MEAS.requestForm(); return; }
    if (!S.customers.length) return toast("أضف عميلاً أولاً", "err");
    const withItems = ["quote", "invoice", "contract"].includes(kind);
    const withDate = ["measurement", "sample"].includes(kind);
    const isContract = kind === "contract";
    const meta0 = x.meta || {};
    const meta = { design_images: (meta0.design_images || []).slice(), drawing_images: (meta0.drawing_images || []).slice(), attachments: (meta0.attachments || []).slice(), fields: Object.assign({}, meta0.fields || {}), deposit: meta0.deposit, payment_terms: meta0.payment_terms || "" };
    const orderOpts = () => `<option value="">— بدون —</option>` + S.orders.filter((o) => o.customer_id === $("[name=customer_id]", ov).value).map((o) => `<option value="${o.id}" ${x.order_id === o.id ? "selected" : ""}>#${o.order_no} — ${esc(o.work_type)}</option>`).join("");
    const stk = STOCK(); const stockList = stk ? stk.list() : [];
    const receiptTitle = () => {
      if (kind !== "receipt") return "";
      const oo = orderId ? S.orders.find((y) => y.id === orderId) : null;
      return receiptLabelFor(oo, 0);
    };
    const defTitle = kind === "receipt" ? receiptTitle() : "";
    const qtBlock = kind === "quote" ? `
      <div class="grid2 mt"><div class="field"><label>الخصم (ر.س)</label><input class="input" type="text" inputmode="decimal" dir="ltr" id="qt-disc" value="${num(meta0.discount || 0)}"></div>
      <div class="field"><label>نوع العرض</label><select class="input" id="qt-type">${["توريد وتركيب", "توريد فقط", "تركيب فقط"].map((t) => `<option value="${t}" ${meta0.offer_type === t || (!meta0.offer_type && t === "توريد وتركيب") ? "selected" : ""}>${t}</option>`).join("")}</select></div>
      <div class="field"><label>ضريبة القيمة المضافة</label><label style="display:flex;gap:8px;align-items:center;font-weight:700;padding:8px 0"><input type="checkbox" id="qt-vat" ${meta0.vat === false ? "" : "checked"}> إضافة 15% على الإجمالي بعد الخصم</label></div></div>` : "";
    const ctBlock = isContract ? `
      <div class="grid2 mt"><div class="field"><label>صورة التصميم (يمكن رفع أكثر من صورة)</label><input type="file" id="ct-design" accept="image/*" multiple class="input"><div id="ct-design-list"></div></div>
      <div class="field"><label>صور الرسم الهندسي</label><input type="file" id="ct-drawing" accept="image/*" multiple class="input"><div id="ct-drawing-list"></div></div></div>
      <label style="font-size:13px;font-weight:700;color:var(--brand-dark)">بيانات بجوار الرسم الهندسي</label>
      <div class="grid2" style="margin-top:6px">${CT_FIELDS.map((k) => `<div class="field"><label>${k[1]}</label><input class="input" data-cf="${k[0]}" value="${esc(meta.fields[k[0]] || "")}"></div>`).join("")}</div>
      <div class="grid2"><div class="field"><label>يمثل العقد (ممثل المبيعات)</label><input class="input" data-cf="rep_name" value="${esc(meta.fields.rep_name || (isNew && S.profile ? S.profile.full_name : "") || "")}"></div><div class="field"><label>موقع العميل</label><input class="input" data-cf="location" value="${esc(meta.fields.location || "")}"></div></div>
      <div class="grid2"><div class="field"><label>الدفعة المقدمة (ر.س)</label><input class="input" type="number" step="0.01" id="ct-dep" value="${meta.deposit != null && meta.deposit !== "" ? esc(meta.deposit) : ""}" placeholder="تؤخذ من الطلب تلقائياً"></div><div class="field"><label>شروط الدفع</label><input class="input" id="ct-pay" value="${esc(meta.payment_terms)}" placeholder="مثال: 50% مقدم، 30% عند التصنيع، 20% عند التسليم"></div></div>` : "";
    const ov = modal(`${x.id ? "تعديل" : "إنشاء"} ${DOC[kind][0]}`, `<form id="mf" onsubmit="return false">
      <div class="grid2"><div class="field"><label>العميل *</label>
        <div data-cpick>
          <input type="hidden" name="customer_id" value="${x.customer_id || ""}">
          <input class="input" data-cp="q" autocomplete="off" placeholder="ابحث بالاسم أو رقم الجوال…" value="${x.customer_id && cust(x.customer_id) ? esc(cust(x.customer_id).name + (cust(x.customer_id).phone ? " — " + cust(x.customer_id).phone : "")) : ""}">
          <div data-cp="list" class="cpick-list" style="display:none"></div>
          <div style="margin-top:6px;display:flex;gap:8px;align-items:center;flex-wrap:wrap">
            <button type="button" class="btn btn-line btn-sm" data-cp="new">+ عميل جديد بالاسم والجوال</button>
            <span data-cp="chosen" style="font-size:12.5px;color:var(--muted)">${x.customer_id && cust(x.customer_id) ? "مختار: " + esc(cust(x.customer_id).name) : "لم يتم اختيار عميل"}</span>
          </div>
          <div data-cp="form" style="display:none;margin-top:6px" class="grid2">
            <input class="input" data-cp="name" placeholder="اسم العميل">
            <input class="input" data-cp="phone" placeholder="رقم الجوال" dir="ltr">
            <div style="grid-column:1/-1"><button type="button" class="btn btn-primary btn-sm" data-cp="save">إضافة واختيار</button></div>
          </div>
        </div>
      </div>
      <div class="field"><label>الطلب المرتبط</label><select class="input" name="order_id"></select></div></div>
      <div class="field"><label>${kind === "quote" ? "عنوان العرض (داخلي — لا يُطبع)" : "العنوان *"}</label><input class="input" name="title" ${kind === "quote" ? "" : "required"} value="${esc(x.title || defTitle)}"></div>
      ${withItems ? `<label style="font-size:13px;font-weight:700;color:var(--brand-dark)">البنود ${kind === "quote" ? "— اختر الصنف من المخزن ليُسحب سعره ونوع بيعه ويظهر المتاح" : ""}</label><div class="tbl-wrap items-tbl" style="margin:6px 0 10px"><table><thead><tr><th style="width:38px">الرقم</th><th style="width:80px">رقم الصنف</th><th style="min-width:150px">اسم الصنف</th><th style="width:106px">الوحدة</th><th style="width:88px">المستودع</th><th style="width:74px">الكمية</th><th style="width:112px">السعر الفرعي</th><th style="width:116px">السعر الإجمالي</th><th style="width:34px"></th></tr></thead><tbody id="items"></tbody></table></div><button type="button" class="btn btn-ghost btn-sm" id="additem">+ بند</button>` : ""}
      <div class="grid2 mt"><div class="field"><label>${kind === "receipt" ? "المبلغ المستلم *" : (kind === "invoice" ? "المبلغ الإجمالي شامل الضريبة 15%" : "المبلغ الإجمالي")} (ر.س)</label><input class="input" type="number" step="0.01" name="amount" value="${x.amount || 0}" ${withItems ? "readonly" : ""}></div>
      <div class="field"><label>الحالة</label><select class="input" name="status">${Object.keys(DOC_STATUS).map((k) => `<option value="${k}" ${x.status === k ? "selected" : ""}>${DOC_STATUS[k][0]}</option>`).join("")}</select></div>
      ${withDate ? `<div class="field"><label>الموعد</label><input class="input" type="date" name="scheduled_date" value="${x.scheduled_date || ""}"></div>` : ""}</div>
      ${ctBlock}${qtBlock}
      <div class="field"><label>المرفقات (صور وملفات — معاينة وحذف وأكثر من ملف)</label><input class="input" type="file" id="doc-att" multiple accept="image/*,.pdf,.doc,.docx,.xls,.xlsx,.dwg"><div id="doc-att-list" style="margin-top:8px"></div></div><div class="field"><label>${kind === "measurement" ? "تفاصيل الموقع والملاحظات" : isContract ? "شروط العقد" : kind === "receipt" ? "طريقة الدفع والملاحظات" : "التفاصيل"}</label><textarea class="input" name="details" rows="${isContract ? 6 : 3}">${esc(x.details != null && x.details !== "" ? x.details : isContract && isNew ? CT_TERMS : "")}</textarea></div></form>`,
      `<button class="btn btn-primary" id="save">حفظ</button><button class="btn btn-line" data-close>إلغاء</button>`);
    if (withItems) ov.querySelector(".modal").classList.add("modal-wide"); /* v5.6.39: توسيع نافذة المستند لقراءة أعمدة البنود كاملة */
    const os = $("[name=order_id]", ov); os.innerHTML = orderOpts();
    /* اختيار العميل: بحث بالاسم أو الجوال + إضافة عميل جديد من نفس الشاشة */
    (function wireCustPicker() {
      const host = ov.querySelector("[data-cpick]"); if (!host) return;
      const q = host.querySelector('[data-cp="q"]');
      const list = host.querySelector('[data-cp="list"]');
      const hid = host.querySelector('[name="customer_id"]');
      const chosen = host.querySelector('[data-cp="chosen"]');
      const formBox = host.querySelector('[data-cp="form"]');
      const pick = (c) => {
        hid.value = c.id;
        q.value = c.name + (c.phone ? " — " + c.phone : "");
        chosen.textContent = "مختار: " + c.name;
        list.style.display = "none";
        hid.dispatchEvent(new Event("change", { bubbles: true }));
      };
      const draw = (term) => {
        const t = String(term || "").trim();
        const digits = t.replace(/[^0-9]/g, "");
        const hits = S.customers.filter((c) => {
          if (!t) return false;
          const byName = String(c.name || "").indexOf(t) >= 0;
          const byPhone = digits.length >= 2 && String(c.phone || "").replace(/[^0-9]/g, "").indexOf(digits) >= 0;
          return byName || byPhone;
        }).slice(0, 8);
        if (!t) { list.style.display = "none"; return; }
        list.innerHTML = hits.length
          ? hits.map((c) => `<div class="cpick-item" data-cid="${c.id}"><b>${esc(c.name)}</b><span dir="ltr">${esc(c.phone || "")}</span></div>`).join("")
          : `<div class="cpick-item" style="color:var(--muted)">لا يوجد عميل مطابق — استخدم «عميل جديد»</div>`;
        list.style.display = "block";
        list.querySelectorAll("[data-cid]").forEach((el) => (el.onclick = () => { const c = S.customers.find((y) => y.id === el.dataset.cid); if (c) pick(c); }));
      };
      q.addEventListener("input", () => draw(q.value));
      q.addEventListener("focus", () => draw(q.value));
      host.querySelector('[data-cp="new"]').onclick = () => { formBox.style.display = formBox.style.display === "none" ? "grid" : "none"; };
      host.querySelector('[data-cp="save"]').onclick = async () => {
        const nm = host.querySelector('[data-cp="name"]').value.trim();
        const ph = host.querySelector('[data-cp="phone"]').value.trim();
        if (!nm) return toast("اكتب اسم العميل", "err");
        const cr = await sb.from("customers").insert({ name: nm, phone: ph || null, customer_type: "individual", branch_id: S.profile && S.profile.branch_id, created_by: S.user.id }).select().single();
        if (cr.error) return toast(errMsg(cr.error), "err");
        S.customers.push(cr.data);
        pick(cr.data);
        formBox.style.display = "none";
        toast("تمت إضافة العميل واختياره", "ok");
      };
    })();
    let items = (x.items || []).map((i) => Object.assign({}, i));
    const invOpts = (sel) => `<option value="">— بند حر —</option>` + stockList.map((i) => `<option value="${i.id}" ${sel === i.id ? "selected" : ""}>${esc(i.name)}</option>`).join("");
    const availTxt = (i) => (i.inventory_item_id && stk ? (() => { const a = stk.avail(i.inventory_item_id); const bad = Number(i.qty) > a; return `<span style="color:${bad ? "var(--red)" : "var(--green)"};font-weight:700">${a}</span>`; })() : "—");
    const sum = () => { let t = items.reduce((a, i) => a + itemTotal(i), 0); if (kind === "quote") { const disc = num(($("#qt-disc", ov) || { value: 0 }).value); t = Math.max(0, t - disc); if ($("#qt-vat", ov) && $("#qt-vat", ov).checked) t = t * 1.15; } else if (kind === "invoice") { const sel = $("[name=order_id]", ov); const oid = sel ? sel.value : (x.order_id || ""); const oo = oid ? S.orders.find((y) => y.id === oid) : null; const base = t > 0 ? t : (oo ? Number(oo.total_value || 0) : 0); const vatOff = !!(x && x.meta && x.meta.vat === false); t = vatOff ? base : base * (1 + VAT_RATE); t = Math.round(t * 100) / 100; } $("[name=amount]", ov).value = t.toFixed(2); };
    const drawItems = () => {
      const tb = $("#items", ov); if (!tb) return;
      try { hideSug(); } catch (e) {}
      tb.innerHTML = items.map((i, n) => { const iv = i.inventory_item_id && stk ? stockList.find((z) => z.id === i.inventory_item_id) : null; return `<tr><td style="text-align:center;font-weight:700">${n + 1}</td><td dir="ltr" style="text-align:center;white-space:nowrap;font-size:12.5px">${esc((iv && iv.sku) || i.sku || "—")}</td><td><input class="input" data-i="${n}" data-k="name" value="${esc(i.name)}" placeholder="اكتب أو اختر الصنف" autocomplete="off" style="min-width:140px;width:100%;padding:6px 8px;box-sizing:border-box"></td><td><select class="input" data-i="${n}" data-k="sale_type" style="width:100%;min-width:0;padding:6px 2px;box-sizing:border-box;font-size:12.5px"><option value="piece" ${i.sale_type !== "meter" && i.sale_type !== "sqm" ? "selected" : ""}>قطعة</option><option value="sqm" ${i.sale_type === "sqm" ? "selected" : ""}>متر مربع</option><option value="meter" ${i.sale_type === "meter" ? "selected" : ""}>متر طولي</option></select></td><td style="font-size:12.5px;white-space:nowrap">${esc((iv && iv.location) || "—")}</td><td><input class="input" type="text" inputmode="decimal" dir="ltr" data-i="${n}" data-k="qty" value="${i.qty}" style="width:100%;min-width:0;text-align:center;padding:6px 2px;box-sizing:border-box"></td><td><input class="input" type="text" inputmode="decimal" dir="ltr" data-i="${n}" data-k="price" value="${i.price}" title="سعر الوحدة" style="width:100%;min-width:0;text-align:center;padding:6px 2px;box-sizing:border-box;font-size:12px"></td><td><input class="input" type="text" inputmode="decimal" dir="ltr" data-i="${n}" data-k="total_manual" value="${i.total_manual != null && i.total_manual !== "" ? Number(i.total_manual).toFixed(2) : Number(itemTotal(i)).toFixed(2)}" title="يُحسب تلقائياً: الكمية × السعر — اكتب رقماً لتغييره" style="width:100%;min-width:0;font-weight:700;padding:6px 2px;box-sizing:border-box;font-size:12px"></td><td><button type="button" class="btn btn-danger btn-sm" data-rm="${n}">×</button></td></tr>`; }).join("");
      sum();
    };
    /* v5.6.49: اقتراحات البند من المخزن + الأصناف المستخدمة قبل كده في المستندات */
    const itemIndex = () => { const out = []; const seen = new Set(); stockList.forEach((z) => { const k = String(z.name || "").trim(); if (!k || seen.has(k)) return; seen.add(k); out.push({ name: k, sku: z.sku || "", loc: z.location || "", price: Number(z.sale_price || 0), id: z.id, type: stk.saleOf(z) }); }); (S.documents || []).forEach((d0) => (d0.items || []).forEach((it) => { const k = String(it.name || "").trim(); if (!k || seen.has(k)) return; seen.add(k); out.push({ name: k, sku: it.sku || "", loc: "", price: Number(it.price || 0), id: it.inventory_item_id || "", type: it.sale_type || "piece" }); })); return out; };
    let sugEl = null;
    const hideSug = () => { if (sugEl) sugEl.style.display = "none"; };
    const showSug = (n, term) => {
      const inp = ov.querySelector(`#items [data-i="${n}"][data-k="name"]`); if (!inp) return;
      const t = String(term || "").trim().toLowerCase();
      const hits = itemIndex().filter((o) => !t || o.name.toLowerCase().indexOf(t) >= 0).slice(0, 12);
      if (!hits.length) { hideSug(); return; }
      if (!sugEl) {
        sugEl = document.createElement("div"); sugEl.setAttribute("data-hm-sug", "1");
        sugEl.style.cssText = "position:fixed;z-index:99999;background:#fff;border:1px solid #e6dcdb;border-radius:10px;box-shadow:0 8px 22px rgba(0,0,0,.18);max-height:240px;overflow:auto;display:none";
        document.body.appendChild(sugEl);
        sugEl.addEventListener("mousedown", (e) => {
          const p = e.target.closest("[data-pick]"); if (!p) return; e.preventDefault();
          const hit = (sugEl._hits || [])[+p.dataset.pick]; if (!hit) return;
          const it = items[sugEl._n]; it.name = hit.name; it.inventory_item_id = hit.id || ""; it.sku = hit.sku || "";
          if (hit.type) it.sale_type = hit.type;
          if (!Number(it.price) && hit.price) it.price = hit.price;
          hideSug(); drawItems();
        });
        window.addEventListener("scroll", hideSug, true);
      }
      sugEl._hits = hits; sugEl._n = n;
      const r = inp.getBoundingClientRect(); const w = Math.max(240, Math.round(r.width));
      sugEl.style.width = w + "px";
      sugEl.style.left = Math.max(8, Math.min(Math.round(r.left), window.innerWidth - w - 8)) + "px";
      sugEl.style.top = Math.round(r.bottom + 4) + "px";
      sugEl.innerHTML = hits.map((o, k) => `<div class="cpick-item" data-pick="${k}"><b>${esc(o.name)}</b><span style="font-size:11.5px;color:var(--muted);white-space:nowrap">${esc([o.sku, o.loc, o.price ? money(o.price) : ""].filter(Boolean).join(" · ") || "بند حر")}</span></div>`).join("");
      sugEl.style.display = "block";
    };
    const newItem = () => ({ name: "", size: "", qty: 1, price: 0, sale_type: "piece", inventory_item_id: "" });
    const autoFill = () => {
      // تعبئة تلقائية للعقد: العنوان + البنود من آخر عرض سعر للطلب/العميل + مبلغ الطلب
      if (!(isContract || kind === "invoice") || !isNew) return;
      const cid = $("[name=customer_id]", ov).value, oid = os.value; if (!cid) return; const c = cust(cid); const o = S.orders.find((y) => y.id === oid);
      const t = $("[name=title]", ov); if (!t.dataset.touched) t.value = `${isContract ? "عقد" : "فاتورة"} ${c.name || ""}${o ? " — " + o.work_type : ""}`;
      const items0 = items.filter((i) => i.name);
      if (!items0.length) {
        const pick = (k) => S.documents.filter((d0) => d0.kind === k && d0.customer_id === cid && (!oid || d0.order_id === oid) && Array.isArray(d0.items) && d0.items.length).sort((a, b) => (a.created_at < b.created_at ? 1 : -1))[0];
        const q = (kind === "invoice" ? pick("contract") : null) || pick("quote");
        if (q) { items = q.items.map((i) => Object.assign({ sale_type: "piece" }, i)); drawItems(); }
        else if (o && Number(o.total_value) > 0) { items = [{ name: o.work_type || "أعمال", qty: 1, price: Number(o.total_value), sale_type: "piece", inventory_item_id: "" }]; drawItems(); }
      }
    };
    if (withItems) {
      if (!items.length) items.push(newItem());
      drawItems();
      $("#additem", ov).onclick = () => { items.push(newItem()); drawItems(); };
      const tb = $("#items", ov);
      tb.addEventListener("input", (e) => { const t = e.target; if (t.dataset.i == null || t.dataset.k === "inventory_item_id") return; const it = items[t.dataset.i]; it[t.dataset.k] = ["qty", "price", "total_manual"].includes(t.dataset.k) ? Math.max(0, num(t.value)) : t.value; if (t.dataset.k === "qty" || t.dataset.k === "price") { it.total_manual = null; const ti = tb.querySelector(`[data-i="${t.dataset.i}"][data-k="total_manual"]`); if (ti) ti.value = Number(itemTotal(it)).toFixed(2); } if (t.dataset.k === "qty") { const av = tb.querySelector(`[data-av="${t.dataset.i}"]`); if (av) av.innerHTML = availTxt(it); } if (t.dataset.k === "name") showSug(t.dataset.i, t.value); sum(); });
      tb.addEventListener("change", (e) => { const t = e.target; if (t.dataset.i == null) return; const it = items[t.dataset.i];
        if (t.dataset.k === "sale_type") { it.sale_type = t.value; return; }
        if (["qty", "price", "total_manual"].includes(t.dataset.k)) { it[t.dataset.k] = Math.max(0, num(t.value)); t.value = it[t.dataset.k]; if (t.dataset.k !== "total_manual") { it.total_manual = null; const ti = tb.querySelector(`[data-i="${t.dataset.i}"][data-k="total_manual"]`); if (ti) ti.value = Number(itemTotal(it)).toFixed(2); } sum(); return; }
        if (t.dataset.k === "name") { const hit = stockList.find((z) => String(z.name || "").trim() === String(t.value || "").trim()); it.inventory_item_id = hit ? hit.id : ""; it.sku = hit ? (hit.sku || "") : ""; if (hit) { it.sale_type = stk.saleOf(hit); if (!Number(it.price) && Number(hit.sale_price)) it.price = Number(hit.sale_price); } drawItems(); return; }
        if (t.dataset.k !== "inventory_item_id") return;
        it.inventory_item_id = t.value; const inv = stockList.find((z) => z.id === t.value);
        if (inv) { it.name = inv.name; it.sale_type = stk.saleOf(inv); if (Number(inv.sale_price)) it.price = Number(inv.sale_price); }
        drawItems(); });
      tb.addEventListener("click", (e) => { const b = e.target.closest("[data-rm]"); if (b) { items.splice(+b.dataset.rm, 1); if (!items.length) items.push(newItem()); drawItems(); } });
      tb.addEventListener("focusin", (e) => { if (e.target.dataset && e.target.dataset.k === "name") showSug(e.target.dataset.i, e.target.value); });
      tb.addEventListener("focusout", (e) => { if (!e.target.dataset || e.target.dataset.k !== "name") return; setTimeout(hideSug, 180); });
    }
    (function wireAtt() {
      const F = FILES(); const box = $("#doc-att-list", ov); const input = $("#doc-att", ov); if (!box || !input) return;
      const draw = () => {
        box.innerHTML = F ? F.photos(meta.attachments, "doc-att-del") : '<div class="p2-muted">الرفع غير متاح</div>';
        if (F) F.hydratePhotos(box);
        box.querySelectorAll("[data-act='doc-att-del']").forEach((b) => (b.onclick = (ev) => { ev.stopPropagation(); meta.attachments = meta.attachments.filter((p) => p !== b.dataset.path); draw(); }));
      };
      input.onchange = async (e) => { if (!F) return toast("الرفع غير متاح", "err"); const paths = await F.upload(e.target.files, "documents"); meta.attachments = meta.attachments.concat(paths); e.target.value = ""; draw(); };
      draw();
    })();
    if (isContract) {
      const F = FILES();
      const draw = (key, host) => { const h = $(host, ov); if (!F) { h.innerHTML = '<div class="p2-muted">الرفع غير متاح</div>'; return; } h.innerHTML = F.photos(meta[key], "ct-del:" + key); F.hydratePhotos(h); h.querySelectorAll("[data-act^='ct-del:']").forEach((b) => (b.onclick = (ev) => { ev.stopPropagation(); const k = b.dataset.act.split(":")[1]; meta[k] = meta[k].filter((p) => p !== b.dataset.path); draw(k, k === "design_images" ? "#ct-design-list" : "#ct-drawing-list"); })); };
      const hook = (inputId, key, host) => { $(inputId, ov).onchange = async (e) => { if (!F) return toast("الرفع غير متاح", "err"); const paths = await F.upload(e.target.files, "contracts"); meta[key] = meta[key].concat(paths); e.target.value = ""; draw(key, host); }; };
      hook("#ct-design", "design_images", "#ct-design-list"); hook("#ct-drawing", "drawing_images", "#ct-drawing-list");
      draw("design_images", "#ct-design-list"); draw("drawing_images", "#ct-drawing-list");
      $("[name=title]", ov).addEventListener("input", (e) => (e.target.dataset.touched = "1"));
      if (!isNew) $("[name=title]", ov).dataset.touched = "1";
    }
    if (kind === "quote") { $("#qt-disc", ov).addEventListener("input", sum); $("#qt-vat", ov).addEventListener("change", sum); }
    $("[name=customer_id]", ov).addEventListener("change", () => { os.innerHTML = orderOpts(); autoFill(); });
    os.addEventListener("change", autoFill);
    if (isNew && (isContract || kind === "invoice")) autoFill();
    $("#save", ov).onclick = async () => {
      const f = $("#mf", ov); if (!f.reportValidity()) return;
      const v = formData(f); if (!v.customer_id) return toast("اختر العميل أولاً", "err"); if (Number(v.amount || 0) < 0) return toast("المبلغ لا يكون بالسالب", "err"); v.kind = kind; v.order_id = v.order_id || null; v.scheduled_date = v.scheduled_date || null; v.amount = Number(v.amount || 0);
      if (withItems) {
        v.items = items.filter((i) => i.name).map((i) => ({ name: i.name, size: i.size || "", qty: Number(i.qty), price: Number(i.price), total_manual: (i.total_manual != null && i.total_manual !== "") ? Number(i.total_manual) : null, sale_type: (i.sale_type === "meter" || i.sale_type === "sqm") ? i.sale_type : "piece", inventory_item_id: i.inventory_item_id || null }));
        if (kind === "quote" && stk) { const short = v.items.filter((i) => i.inventory_item_id && Number(i.qty) > stk.avail(i.inventory_item_id)); if (short.length) toast("تنبيه: الكمية المطلوبة أكبر من المتاح بالمخزن في: " + short.map((i) => i.name).join("، "), "err"); }
      }
      if (kind === "receipt" && v.amount <= 0) return toast("أدخل المبلغ المستلم", "err");
      if (kind === "receipt" && v.order_id) {
        const oo = S.orders.find((y) => y.id === v.order_id);
        if (oo) {
          const tt = orderTotals(oo);
          const room = tt.due + (x && x.id ? Number(x.amount || 0) : 0);
          if (v.amount > room + 0.01) return toast(`المبلغ أكبر من المتبقي على الطلب — المتبقي ${money(room)} ر.س فقط (قيمة الطلب مع الضريبة ${money(tt.total)}، المدفوع ${money(tt.paid)})`, "err");
        }
      }
      if (kind === "invoice") {
        const oo = v.order_id ? S.orders.find((y) => y.id === v.order_id) : null;
        const itemsSum = (v.items || []).reduce((a, i) => a + Number(i.qty || 0) * Number(i.price || 0), 0);
        const base = itemsSum > 0 ? itemsSum : (oo ? Number(oo.total_value || 0) : Number(v.amount || 0));
        const vatOff = !!(x && x.meta && x.meta.vat === false);
        const vat = vatOff ? 0 : base * VAT_RATE;
        v.amount = Math.round((base + vat) * 100) / 100;
        v.meta = Object.assign({}, (x && x.meta) || {}, { vat_base: base, vat_amount: vat, totals: { sub: base, disc: 0, net: base, vat, total: Math.round((base + vat) * 100) / 100 } });
        if (v.amount <= 0) return toast("أضف بنود الفاتورة أو مبلغاً قبل الحفظ", "err");
      }
      if (isContract) {
        const fields = {}; ov.querySelectorAll("[data-cf]").forEach((e) => { if (e.value.trim()) fields[e.dataset.cf] = e.value.trim(); });
        const dep = $("#ct-dep", ov).value;
        v.meta = { design_images: meta.design_images, drawing_images: meta.drawing_images, fields, deposit: dep === "" ? null : Number(dep), payment_terms: $("#ct-pay", ov).value.trim() }; const csub = (v.items || []).reduce((a, i) => a + Number(i.qty || 0) * Number(i.price || 0), 0); v.meta.totals = { sub: csub, disc: 0, net: csub, vat: 0, total: Number(v.amount || csub) };
      }
      if (kind === "quote") { const disc = num($("#qt-disc", ov).value); const on = $("#qt-vat", ov).checked; const sub = (v.items || []).reduce((a, i) => a + (i.total_manual != null && i.total_manual !== "" ? num(i.total_manual) : num(i.qty) * num(i.price)), 0); const net = Math.max(0, sub - disc); const vat = on ? net * 0.15 : 0; v.meta = Object.assign({}, (x && x.meta) || {}, { discount: disc, offer_type: $("#qt-type", ov).value, vat: on, totals: { sub, disc, net, vat, total: Math.round((net + vat) * 100) / 100 } }); v.amount = Math.round((net + vat) * 100) / 100; }
      v.meta = Object.assign({}, (x && x.meta) || {}, v.meta || {}, { attachments: meta.attachments });
      const save = (val) => (x.id ? sb.from("documents").update(val).eq("id", x.id).select().single() : sb.from("documents").insert({ ...val, created_by: S.user.id }).select().single());
      const hasItems = Array.isArray(v.items);
      if (hasItems) v.meta = Object.assign({}, (x && x.meta) || {}, v.meta || {}, { items: v.items });
      let r = await save(v);
      if (r.error && hasItems && /items/.test(r.error.message || "")) { const { items: _it, ...noItems } = v; r = await save(noItems); }
      if (r.error && v.meta && /meta/.test(r.error.message || "")) {
        if (hasItems) return toast("لم يتم الحفظ: جدول المستندات لا يقبل البنود (لا يوجد عمود meta أو items)", "err");
        toast("شغّل ملف 0004 في Supabase لحفظ صور وبيانات العقد — تم الحفظ بدونها", "err"); const { meta: _m, ...rest } = v; r = await save(rest);
      }
      if (r.error) return toast(errMsg(r.error), "err");
      if (kind === "contract" && v.status === "approved" && v.order_id) { try { await sb.from("orders").update({ contract_approved: true }).eq("id", v.order_id); } catch (e) {} }
      closeModal(); toast("تم الحفظ", "ok"); await refresh(); location.hash = "#/doc/" + r.data.id;
    };
  }

  function quoteTotals(x) {
    /* v5.6.40: مصدر واحد للحقيقة — الطباعة تقرأ المبالغ المحفوظة في المستند ولا تعيد حسابها */
    const m = x.meta || {}; const items = Array.isArray(x.items) ? x.items : [];
    if (m.totals && m.totals.total != null) return { sub: Number(m.totals.sub || 0), disc: Number(m.totals.disc || 0), net: Number(m.totals.net || 0), vat: Number(m.totals.vat || 0), total: Number(m.totals.total || 0) };
    const stored = Number(x.amount || 0);
    const disc = Number(m.discount || 0);
    if (stored > 0) {
      const net = m.vat === false ? stored : Math.round((stored / 1.15) * 100) / 100;
      const vat = Math.round((stored - net) * 100) / 100;
      return { sub: Math.round((net + disc) * 100) / 100, disc, net, vat, total: stored };
    }
    const sub = items.reduce((a, i) => a + itemTotal(i), 0);
    const net = Math.max(0, sub - disc);
    const vat = m.vat === false ? 0 : net * 0.15;
    return { sub, disc, net, vat, total: net + vat };
  }
  function receiptLabelFor(o, amount) {
    if (!o) return "سند قبض";
    const tt = orderTotals(o);
    const paidAfter = Number(tt.paid || 0);
    const paidBefore = paidAfter - Number(amount || 0);
    if (paidBefore <= 0.01) return "دفعة مقدمة";
    if (Number(tt.due || 0) <= 0.01) return "سداد كامل";
    return "سداد المتبقي";
  }
  function receiptPrintTitle(x, o) {
    const stored = String((x && x.title) || "").trim();
    const AUTO = ["دفعة مقدمة", "سداد المتبقي", "سداد كامل", "سند قبض"];
    if (stored && AUTO.indexOf(stored) < 0) return stored; // عنوان اختاره المستخدم بنفسه — يُطبع كما هو
    return receiptLabelFor(o, x && x.amount) || stored;
  }
  function printDoc(x) {
    const c = cust(x.customer_id); const o = S.orders.find((y) => y.id === x.order_id);
    const items = Array.isArray(x.items) ? x.items : [];
    const w = window.open("", "_blank");
    if (x.kind === "quote") {
      const m = x.meta || {}; const t = quoteTotals(x);
      const invOf = (i) => (i.inventory_item_id && STOCK() ? STOCK().list().find((z) => z.id === i.inventory_item_id) : null);
      w.document.write(`<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>عرض سعر ${x.doc_no}</title><link href="https://homemarble.vercel.app/fonts/fonts.css" rel="stylesheet">
      <style>@page{size:A4 portrait;margin:10mm}body{font-family:Tajawal,sans-serif;color:#2a1a1b;margin:0;padding:6px;font-size:13px}
      header{display:block;text-align:center;border-bottom:2.5px solid #7e1416;padding-bottom:8px}
      .brand{text-align:center;color:#7e1416;font-size:13px;line-height:1.7}.brand svg{display:inline-block}
      .meta{display:flex;justify-content:center;gap:26px;font-size:12.5px;line-height:1.9;margin-top:6px}.contact{text-align:center;font-size:11.5px;color:#7b6b6c;margin-top:4px}
      h1{text-align:center;color:#7e1416;font-size:24px;margin:10px 0}
      .cf{display:grid;grid-template-columns:1fr 1fr;gap:4px 26px;background:#f6eceb;border-radius:10px;padding:10px 18px;margin:9px 0}.cf b{color:#4a1416}
      table{width:100%;border-collapse:collapse;margin-top:9px}th{background:#7e1416;color:#fff;padding:6px;text-align:right}td{border:1px solid #d9c9c8;padding:5px 7px}
      .tot{margin-top:10px;width:56%;margin-right:auto}.tot div{display:flex;justify-content:space-between;border:1px solid #7e1416;border-top:0;padding:5px 12px}.tot div:first-child{border-top:1px solid #7e1416}.tot b{color:#7e1416}
      .words{margin-top:10px;border:1.5px solid #7e1416;padding:7px 12px;font-weight:700}
      .sign{display:flex;justify-content:space-between;margin-top:34px}.sign div{border-top:1px solid #999;width:200px;text-align:center;padding-top:6px}
      footer{margin-top:18px;text-align:center;font-size:11.5px;color:#7b6b6c;border-top:1px solid #ece4e3;padding-top:5px}@media print{button{display:none}}</style></head><body>
      <header><div class="brand">${logoSVG(150)}<div><b>HOME MARBLE</b> · هوم ماربل</div><div>${esc(CO.addr)} · جوال: ${CO.phone}</div></div>
      <div class="meta"><div><b>رقم العرض:</b> ${x.doc_no}</div><div><b>التاريخ:</b> ${d(x.created_at)}</div></div>
      <div class="contact" dir="ltr">Tel: +966 55 166 6774 · Tax No. (TIN): ${CO.tax} · CRN: ${CO.cr}</div></header>
      <h1>عرض سعر</h1>
      <div class="cf"><div><b>اسم العميل:</b> ${esc(c.name)}</div><div><b>رقم الهاتف:</b> <span dir="ltr">${esc(c.phone || "—")}</span></div><div><b>الرقم الضريبي:</b> ${esc(c.tax_no || "—")}</div><div><b>العنوان:</b> ${esc(c.address || c.city || "—")}</div></div>
      <table><thead><tr><th style="width:38px;min-width:38px;white-space:nowrap">الرقم</th><th style="min-width:80px">رقم الصنف</th><th style="min-width:170px">اسم الصنف</th><th style="min-width:80px">الوحدة</th><th style="min-width:86px">المستودع</th><th style="min-width:60px">الكمية</th><th style="min-width:80px">السعر الفرعي</th><th style="min-width:88px">السعر الإجمالي</th></tr></thead><tbody>
      ${items.map((i, n) => { const inv = invOf(i); return `<tr><td style="white-space:nowrap">${n + 1}</td><td style="white-space:nowrap">${esc(inv && inv.sku || i.sku || "—")}</td><td style="white-space:normal;word-break:break-word">${esc(i.name)}</td><td style="white-space:nowrap">${esc(unitLbl(i) || "قطعة")}</td><td style="white-space:nowrap">${esc((inv && inv.location) || "—")}</td><td style="white-space:nowrap">${esc(i.qty)}</td><td style="white-space:nowrap">${money(i.price)}</td><td style="white-space:nowrap">${money(itemTotal(i))}</td></tr>`; }).join("")}</tbody></table>
      <div class="tot"><div><span>الإجمالي قبل الخصم</span><b>${money(t.sub)}</b></div><div><span>الخصم</span><b>${money(t.disc)}</b></div><div><span>الإجمالي غير شامل ضريبة القيمة المضافة</span><b>${money(t.net)}</b></div><div><span>ضريبة القيمة المضافة (15%)</span><b>${money(t.vat)}</b></div><div><span><b>الإجمالي شامل ضريبة القيمة المضافة</b></span><b>${money(t.total)}</b></div></div>
      <div class="words">المبلغ كتابةً: ${esc(tafqeet(t.total))}</div>
      ${x.details ? `<div style="white-space:pre-wrap;margin-top:14px;line-height:1.9">${esc(x.details)}</div>` : ""}
      <div class="sign"><div>توقيع العميل</div><div>ختم وتوقيع هوم ماربل</div></div>
      <footer>هوم ماربل · ${esc(CO.addr)} · جوال ${CO.phone} · 1/1</footer>
      <script>setTimeout(()=>window.print(),600)<\/script></body></html>`);
      w.document.close(); return;
    }
    w.document.write(`<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>${DOC[x.kind][0]} ${x.doc_no}</title><link href="https://homemarble.vercel.app/fonts/fonts.css" rel="stylesheet">
    <style>body{font-family:Tajawal,sans-serif;color:#2a1a1b;margin:0;padding:36px 44px}header{display:flex;justify-content:space-between;align-items:center;border-bottom:3px solid #2a1a1b;padding-bottom:14px}
    .brand{text-align:center;color:#7e1416;font-size:15px}h1{color:#7e1416;font-size:28px;margin:26px 0 4px}.meta{display:grid;grid-template-columns:1fr 1fr;gap:6px 30px;background:#f6eceb;padding:16px 20px;border-radius:10px;margin:18px 0}
    .meta b{color:#4a1416}table{width:100%;border-collapse:collapse;margin-top:14px}th{background:#7e1416;color:#fff;padding:9px;text-align:right}td{border-bottom:1px solid #ece4e3;padding:9px}
    .total{margin-top:16px;text-align:left;font-size:20px;font-weight:800;color:#7e1416}.details{white-space:pre-wrap;margin-top:18px;line-height:1.9}.sign{display:flex;justify-content:space-between;margin-top:70px}.sign div{border-top:1px solid #999;width:200px;text-align:center;padding-top:8px}
    footer{position:fixed;bottom:18px;left:44px;right:44px;text-align:center;font-size:12px;color:#7b6b6c;border-top:1px solid #ece4e3;padding-top:8px}@media print{button{display:none}}</style></head><body>
    <header><div class="brand">${logoSVG(170)}<div>Home Marble</div></div><div style="text-align:left"><div><b>رقم المستند:</b> ${x.doc_no}</div><div><b>التاريخ:</b> ${d(x.created_at)}</div>${o ? `<div><b>رقم الطلب:</b> ${o.order_no}</div>` : ""}</div></header>
    <h1>${DOC[x.kind][0]}</h1><div>${esc(x.kind === "receipt" ? receiptPrintTitle(x, o) : x.title)}</div>
    <div class="meta"><div><b>العميل:</b> ${esc(c.name)}</div><div><b>الجوال:</b> ${esc(c.phone || "—")}</div><div><b>المدينة:</b> ${esc(c.city || "—")}</div><div><b>الفرع:</b> ${esc(branchName(o ? o.branch_id : c.branch_id))}</div>${x.scheduled_date ? `<div><b>الموعد:</b> ${d(x.scheduled_date)}</div>` : ""}${o ? `<div><b>نوع العمل:</b> ${esc(o.work_type)}</div>` : ""}</div>
    ${items.length ? `<table><thead><tr><th>الرقم</th><th>رقم الصنف</th><th>اسم الصنف</th><th>الوحدة</th><th>المستودع</th><th>الكمية</th><th>السعر الفرعي</th><th>السعر الإجمالي</th></tr></thead><tbody>${items.map((i, n) => { const iv = i.inventory_item_id && STOCK() ? STOCK().list().find((z) => z.id === i.inventory_item_id) : null; return `<tr><td>${n + 1}</td><td style="white-space:nowrap">${esc((iv && iv.sku) || i.sku || "—")}</td><td>${esc(i.name)}</td><td style="white-space:nowrap">${esc(unitLbl(i) || "قطعة")}</td><td style="white-space:nowrap">${esc((iv && iv.location) || "—")}</td><td>${esc(i.qty)}</td><td style="white-space:nowrap">${money(i.price)}</td><td style="white-space:nowrap">${money(itemTotal(i))}</td></tr>`; }).join("")}</tbody></table>` : ""}
    ${x.kind === "invoice" && o ? (() => { const tt = orderTotals(o); const paid = tt.paid; const amt = Number(x.amount || 0); const mm = x.meta || {}; const base = mm.vat_base != null ? Number(mm.vat_base) : (mm.vat === false ? amt : Math.round((amt / 1.15) * 100) / 100); const vat = mm.vat_amount != null ? Number(mm.vat_amount) : Math.round((amt - base) * 100) / 100; const rem = Math.max(0, amt - paid); return `<table style="width:56%;margin-right:auto;margin-top:16px"><tbody><tr><td>قيمة الطلب (بدون ضريبة)</td><td style="text-align:left">${money(base)}</td></tr><tr><td>ضريبة القيمة المضافة 15%</td><td style="text-align:left">${money(vat)}</td></tr><tr><td><b>الإجمالي شامل الضريبة</b></td><td style="text-align:left"><b>${money(x.amount)}</b></td></tr><tr><td>المدفوع مقدماً</td><td style="text-align:left;color:#1a7f37">${money(paid)}</td></tr><tr><td><b>المتبقي</b></td><td style="text-align:left"><b style="color:#7e1416">${money(rem)}</b></td></tr></tbody></table>`; })() : (Number(x.amount) ? `<div class="total">${x.kind === "receipt" ? "المبلغ المستلم" : "الإجمالي"}: ${money(x.amount)} ريال سعودي</div>` : "")}
    ${x.details ? `<div class="details">${esc(x.details)}</div>` : ""}
    <div class="sign"><div>توقيع العميل</div><div>ختم وتوقيع هوم ماربل</div></div>
    <footer>هوم ماربل · الرياض – الخرج · نعزز جمال مساحتكم .. بالرخام والتصميم</footer>
    <script>setTimeout(()=>window.print(),600)<\/script></body></html>`);
    w.document.close();
  }

  // ---------- actions ----------
  async function refresh() { await loadAll(); render(true); }

  async function handleAction(el) {
    const a = el.dataset.act;
    if (window.HM_PERM && window.HM_PERM.blockAction(a, el)) return;
    if (X("action", a, el).some((v) => v === true)) return;
    if (a === "new-customer") return customerForm();
    if (a === "edit-customer") return customerForm(cust(el.dataset.id));
    if (a === "new-order") return orderForm(null, el.dataset.cust);
    if (a === "edit-order") return orderForm(S.orders.find((o) => o.id === el.dataset.id));
    if (a.startsWith("new-doc:")) return docForm(a.split(":")[1], null, el.dataset.cust, el.dataset.order);
    if (a.startsWith("go:")) return (location.hash = "#/" + a.slice(3));
    if (a === "edit-doc") return docForm(null, S.documents.find((x) => x.id === el.dataset.id));
    if (a === "print") { const dx = S.documents.find((x) => x.id === el.dataset.id); return dx.kind === "contract" ? printContract(dx) : printDoc(dx); }
    if (a === "open-att") { const p = el.dataset.path; try { const r = await sb.storage.from("hm-files").createSignedUrl(p, 3600); if (r.error || !r.data) return toast("تعذّر فتح المرفق", "err"); window.open(r.data.signedUrl, "_blank"); } catch (e) { toast("تعذّر فتح المرفق", "err"); } return; }
    if (a === "new-branch") {
      const ov = modal("فرع / معرض جديد", `<form id="mf"><div class="field"><label>اسم الفرع</label><input class="input" name="name" required placeholder="معرض ..."></div><div class="field"><label>المدينة</label><input class="input" name="city" required></div></form>`, `<button class="btn btn-primary" id="save">حفظ</button>`);
      $("#save", ov).onclick = async () => { const f = $("#mf", ov); if (!f.reportValidity()) return; const r = await sb.from("branches").insert(formData(f)); if (r.error) return toast(errMsg(r.error), "err"); closeModal(); refresh(); };
      return;
    }
    if (a === "del-user") {
      const p = S.profiles.find((x) => x.id === el.dataset.id); if (!p) return;
      if (p.id === S.user.id) return toast("لا يمكن حذف حسابك الحالي", "err");
      const rs = S.allRoles.filter((r) => r.user_id === p.id).map((r) => r.role);
      const otherAdmins = S.profiles.filter((x) => x.id !== p.id && S.allRoles.some((r) => r.user_id === x.id && (r.role === "admin" || r.role === "executive")));
      if ((rs.includes("admin") || rs.includes("executive")) && !otherAdmins.length) return toast("لا يمكن حذف آخر حساب إداري في النظام", "err");
      const okDel = await hmConfirm("تأكيد حذف الحساب",
        `سيُحذف حساب «${esc(p.full_name)}» (${esc(p.email)}) ووظائفه، ويُلغى تسجيل الدخول نهائياً، ويُحفظ في سلة المحذوفات.<br>إن تعذّر إلغاء تسجيل الدخول سيظهر تنبيه بذلك ولن يُقال إنه تم.`,
        "حذف الحساب");
      if (!okDel) return;
      return deleteAccount(p, rs);
    }
    if (a === "user-roles") { const p = S.profiles.find((x) => x.id === el.dataset.id); if (p) return userRolesForm(p); return; }
    if (a === "restore-user") return restoreAccount(el.dataset.id);
    if (a === "resend-confirm") {
      const em = el.dataset.email;
      el.disabled = true;
      const opts = location.protocol.startsWith("http") ? { emailRedirectTo: location.href.split("#")[0] } : undefined;
      const r = await sb.auth.resend({ type: "signup", email: em, options: opts });
      el.disabled = false;
      return toast(r.error ? errMsg(r.error) : "تم إرسال رابط التفعيل إلى " + em, r.error ? "err" : "ok");
    }
    const delMap = { "del-customer": ["customers", "#/customers"], "del-order": ["orders", "#/orders"], "del-doc": ["documents", "#/"] };
    const del = delMap[a];
    if (del) {
      const idv = el.dataset.id;
      let html = "", okText = "حذف";
      if (a === "del-doc") {
        const dx = S.documents.find((x) => x.id === idv) || {};
        html = `سيُحذف ${hmDocLabel(dx)} #${dx.doc_no || ""} — «${esc(dx.title || "")}».<br>يمكن الاستعادة من سلة المحذوفات.`;
        okText = "حذف المستند";
      } else if (a === "del-order") {
        const o = S.orders.find((x) => x.id === idv) || {};
        const docs = S.documents.filter((x) => x.order_id === idv);
        let jobs = 0;
        try { const jr = await sb.from("installation_jobs").select("id").eq("order_id", idv); jobs = (jr.data || []).length; } catch (e) {}
        const bits = [];
        const dp = hmDocsPhrase(docs); if (dp) bits.push("معه " + dp);
        if (jobs) bits.push(hmCount(jobs, "ومهمة تركيب واحدة", "ومهمتا تركيب", "ومهام تركيب"));
        html = `سيُحذف الطلب #${o.order_no || ""}${bits.length ? " " + bits.join(" ") : ""}.<br>يمكن الاستعادة من سلة المحذوفات.`;
        okText = "حذف الطلب";
      } else {
        const c = S.customers.find((x) => x.id === idv) || {};
        const ords = S.orders.filter((x) => x.customer_id === idv);
        const docs = S.documents.filter((x) => x.customer_id === idv || ords.some((o) => o.id === x.order_id));
        const bits = [];
        if (ords.length) bits.push(hmCount(ords.length, "طلب واحد", "طلبان", "طلبات"));
        const dp = hmDocsPhrase(docs); if (dp) bits.push(dp);
        html = `سيُحذف العميل «${esc(c.name || "")}»${bits.length ? " ومعه " + bits.join(" و") : ""}.<br>يمكن الاستعادة من سلة المحذوفات.`;
        okText = "حذف العميل";
      }
      if (!(await hmConfirm("تأكيد الحذف", html, okText))) return;
      if (a === "del-order" || a === "del-customer") {
        const orderIds = a === "del-order" ? [idv] : S.orders.filter((o) => o.customer_id === idv).map((o) => o.id);
        if (orderIds.length) {
          const rd = await sb.from("documents").delete().in("order_id", orderIds); if (rd.error) return toast(errMsg(rd.error), "err");
          let itemIds = [];
          try { const ri = await sb.from("order_items").select("id").in("order_id", orderIds); itemIds = (ri.data || []).map((x) => x.id); } catch (e) {}
          if (itemIds.length) { for (const t of ["quality_checks", "production_logs"]) { try { await sb.from(t).delete().in("item_id", itemIds); } catch (e) {} } }
          for (const t of ["order_items", "installation_jobs", "measurement_visits", "inventory_reservations"]) { try { await sb.from(t).delete().in("order_id", orderIds); } catch (e) {} }
        }
        if (a === "del-customer") {
          const rc = await sb.from("documents").delete().eq("customer_id", idv); if (rc.error) return toast(errMsg(rc.error), "err");
          const ro = await sb.from("orders").delete().eq("customer_id", idv); if (ro.error) return toast(errMsg(ro.error), "err");
        }
      }
      const r = await sb.from(del[0]).delete().eq("id", idv); if (r.error) return toast(errMsg(r.error), "err"); toast("تم الحذف", "ok");
      // إزالة فورية من الذاكرة وإعادة رسم الصفحة، ثم تحديث كامل في الخلفية (كان السجل يبقى ظاهراً ثوانٍ)
      if (a === "del-customer") { S.customers = S.customers.filter((x) => x.id !== idv); S.orders = S.orders.filter((o) => o.customer_id !== idv); S.documents = S.documents.filter((x) => x.customer_id !== idv); }
      else if (a === "del-order") { S.orders = S.orders.filter((x) => x.id !== idv); S.documents = S.documents.filter((x) => x.order_id !== idv); }
      else S.documents = S.documents.filter((x) => x.id !== idv);
      location.hash = del[1]; render(true);
      await refresh();
    }
  }

  // ---------- تأكيد داخل البرنامج بدل نافذة المتصفح ----------
  function hmConfirm(title, html, okText) {
    return new Promise((resolve) => {
      let settled = false;
      const finish = (v) => { if (settled) return; settled = true; closeModal(); resolve(v); };
      const ov = modal(title, `<div style="font-size:14px;line-height:2">${html}</div>`,
        `<button class="btn btn-danger" id="hmc-ok">${esc(okText || "حذف")}</button><button class="btn btn-line" data-close>إلغاء</button>`);
      const ok = ov.querySelector("#hmc-ok");
      if (ok) ok.onclick = () => finish(true);
      ov.addEventListener("click", (e) => { if (e.target === ov || (e.target.closest && e.target.closest("[data-close]"))) finish(false); }, true);
    });
  }
  function hmCount(n, one, few, many) { if (n === 1) return one; if (n === 2) return few; return `${n} ${many}`; }
  function hmDocLabel(x) {
    const nm = (DOC[x.kind] || ["مستند"])[0];
    if (x.kind === "contract" && x.status === "approved") return "عقد معتمد";
    if (x.kind === "contract") return "عقد";
    return nm;
  }
  function hmDocsPhrase(docs) {
    if (!docs.length) return "";
    const kinds = Array.from(new Set(docs.map(hmDocLabel)));
    return hmCount(docs.length, "مستند واحد", "مستندان", "مستندات") + " (" + kinds.join("، ") + ")";
  }

  function bindPage() {
    app.querySelectorAll("[data-href]").forEach((r) => (r.onclick = () => (location.hash = r.dataset.href)));
    app.querySelectorAll("[data-act]").forEach((b) => (b.onclick = (e) => { e.stopPropagation(); handleAction(b); }));
    app.querySelectorAll("[data-go]").forEach((x) => (x.onclick = () => { if (x.dataset.sig) alMark([x.dataset.sig]); location.hash = "#/" + x.dataset.go; }));
    const cq = $("#cq"); if (cq) cq.oninput = () => { S.cq = cq.value; render(true); const n = $("#cq"); n.focus(); n.setSelectionRange(n.value.length, n.value.length); };
    const of = $("#of"); if (of) of.onchange = () => { S.of = of.value; render(true); };
    const aq = $("#aq"); if (aq) aq.oninput = () => { S.aq = aq.value; render(true); const n = $("#aq"); n.focus(); n.setSelectionRange(n.value.length, n.value.length); };
    ["fb", "ff", "ft"].forEach((id) => { const e = $("#" + id); if (e) e.onchange = () => { S.filter = { branch: $("#fb").value, from: $("#ff").value, to: $("#ft").value }; render(true); }; });
    app.querySelectorAll("[data-ctab]").forEach((b) => (b.onclick = () => { S.ctab = b.dataset.ctab; render(true); }));
    const id = S.route.split("/")[1];
    app.querySelectorAll("[data-toggle]").forEach((b) => (b.onclick = async () => {
      const o = S.orders.find((x) => x.id === id); const k = b.dataset.toggle;
      const r = await sb.from("orders").update({ [k]: !o[k] }).eq("id", id); if (r.error) return toast(errMsg(r.error), "err");
      if (k === "contract_approved") { const cdoc = S.documents.filter((d) => d.kind === "contract" && d.order_id === id)[0]; if (cdoc) { try { await sb.from("documents").update({ status: o[k] ? "draft" : "approved" }).eq("id", cdoc.id); } catch (e) {} } }
      refresh();
    }));
    const sf = $("#send-factory"); if (sf) sf.onclick = async () => {
      const r = await sb.from("orders").update({ status: "manufacturing", sent_to_factory_at: new Date().toISOString() }).eq("id", id);
      if (r.error) return toast(errMsg(r.error), "err"); toast("تم إرسال الطلب للمصنع ✓", "ok");
      try { if (typeof window.HM_IMPORT_ITEMS === "function") await window.HM_IMPORT_ITEMS(id); } catch (er) {}
      refresh();
    };
    const ost = $("#ost"); if (ost) ost.onchange = async () => { const r = await sb.from("orders").update({ status: ost.value }).eq("id", id); if (r.error) { toast(errMsg(r.error), "err"); } refresh(); };
    app.querySelectorAll("[data-role]").forEach((cb) => (cb.onchange = async () => {
      const r = cb.checked ? await sb.from("user_roles").insert({ user_id: cb.dataset.uid, role: cb.dataset.role }) : await sb.from("user_roles").delete().eq("user_id", cb.dataset.uid).eq("role", cb.dataset.role);
      if (r.error) toast(errMsg(r.error), "err"); else toast("تم تحديث الصلاحيات", "ok"); refresh();
    }));
    app.querySelectorAll("[data-branch]").forEach((s) => (s.onchange = async () => { const r = await sb.from("profiles").update({ branch_id: s.value || null }).eq("id", s.dataset.branch); if (r.error) toast(errMsg(r.error), "err"); else toast("تم تحديث الفرع", "ok"); refresh(); }));
    X("bind", S.route);
  }

  function render(keepScroll) {
    if (!S.user) return;
    if (!S.roles.length) return renderPending();
    const y = window.scrollY;
    const [r, id] = S.route.split("/");
    let html;
    const xp = xPage(r);
    if (window.HM_PERM && !window.HM_PERM.routeOk(r, id)) html = '<div class="empty">لا تملك صلاحية لفتح هذه الصفحة — راجع مدير النظام</div>';
    else if (r === "") html = XS("home") || pageDashboard();
    else if (r === "customers") html = pageCustomers();
    else if (r === "customer") html = pageCustomer(id);
    else if (r === "orders") html = pageOrders();
    else if (r === "order") html = pageOrder(id);
    else if (r === "docs") html = pageDocs(id);
    else if (r === "doc") html = pageDoc(id);
    else if (r === "salesdash") html = pageSalesDash(id);
    else if (r === "users") html = pageUsers();
    else if (r === "audit") html = pageAudit();
    else if (xp) { try { html = xp.pages[r](id); } catch (er) { console.error(er); html = '<div class="empty">تعذّر عرض الصفحة</div>'; } }
    else html = '<div class="empty">الصفحة غير موجودة</div>';
    const gsv = $("#gs") ? $("#gs").value : "";
    app.innerHTML = shell(html);
    bindShell(); bindPage();
    if (gsv) $("#gs").value = gsv;
    if (keepScroll) window.scrollTo(0, y); else window.scrollTo(0, 0);
    setLive();
  }

  window.addEventListener("hashchange", () => {
    const h = location.hash.replace(/^#\/?/, "");
    if (h === "reset-password") return renderResetPassword();
    S.route = h; if (S.route.split("/")[0] !== "customer") S.ctab = "orders";
    render(false);
  });

  // شبكة أمان للبدء: لو التحقق من الجلسة علّق (جلسة ميتة أو تعذّر الوصول)، امسحها وارجع لشاشة الدخول
  let hmBootTimer = null;
  function hmBootDone() { if (hmBootTimer) { clearTimeout(hmBootTimer); hmBootTimer = null; } }
  const hmClearSession = async () => {
    try { await sb.auth.signOut({ scope: "local" }); } catch (e) {}
    try { Object.keys(localStorage).filter((k) => /-auth-token/.test(k)).forEach((k) => localStorage.removeItem(k)); } catch (e) {}
    S.session = null; S.user = null; S.roles = []; S._uid = null;
  };
  const hmArmBootWatch = () => {
    if (hmBootTimer) clearTimeout(hmBootTimer);
    hmBootTimer = setTimeout(async () => {
      hmBootTimer = null;
      if (S.user || S.session === null) return;
      await hmClearSession();
      renderAuth("in");
      toast("انتهت الجلسة أو تعذّر التحقق منها — سجّل الدخول من جديد", "err");
    }, 9000);
  };

  async function boot() {
    hmArmBootWatch();
    const { data } = await sb.auth.getSession();
    S.session = data.session;
    if (location.hash.includes("type=recovery") || location.hash === "#/reset-password") { if (S.session) return renderResetPassword(); }
    if (!S.session) return renderAuth("in");
    const u = await sb.auth.getUser();
    if (u.error || !u.data.user) { await sb.auth.signOut(); return renderAuth("in"); }
    S.user = u.data.user;
    if (S._uid !== S.user.id) { S._uid = S.user.id; S.cq = ""; S.ctab = "orders"; }
    S.route = location.hash.replace(/^#\/?/, "");
    await loadRoles();
    try {
      const dd = await sb.from("deleted_records").select("id").eq("record_id", S.user.id).eq("table_name", "profiles").is("restored_at", null).limit(1);
      if (dd.data && dd.data.length) { await loadAll(); return renderDeletedAccount(); }
    } catch (e) {}
    await loadAll(); subscribeRealtime(); render(false); hmBootDone();
  }

  // تمرير الأدوات المشتركة للإضافات (المرحلة الثانية)
  X("init", { sb, S, $, app, esc, money, d, has, isMgr, canSell, branchName, branchLabel, branchList, cityOf, cust, badge, dbadge, paidFor, toast, errMsg, modal, closeModal, formData, refresh, render, ordersTable, docsTable, STATUS, DOC, DOC_STATUS, ROLE_LABEL, icon: window.icon, logoSVG: window.logoSVG, hmConfirm, hmCount, hmDocLabel, hmDocsPhrase });

  // ---------- تحقق عربي موحّد لكل النماذج (بدل رسائل المتصفح الإنجليزية) ----------
  function hmFieldLabel(el) {
    const clean = (v) => String(v || "").replace(/\*/g, "").replace(/\s+/g, " ").trim();
    const wrap = el.closest("label");
    if (wrap) { const t0 = clean(wrap.textContent); if (t0) return t0; }
    const f = el.closest(".field") || el.parentElement;
    const lb = f ? f.querySelector("label") : null;
    let t = clean(lb ? lb.textContent : "");
    if (!t) t = clean(el.getAttribute("placeholder"));
    if (!t) t = clean(el.getAttribute("aria-label"));
    if (!t) t = clean(el.getAttribute("title"));
    return t || "هذا الحقل";
  }
  function hmFieldErr(el, msg) {
    const f = el.closest(".field") || el.parentElement;
    if (!f) return;
    let s = f.querySelector(".hm-err");
    if (!msg) { if (s) s.remove(); el.classList.remove("hm-invalid"); el.style.borderColor = ""; return; }
    if (!s) { s = document.createElement("div"); s.className = "hm-err"; s.style.cssText = "color:var(--red,#b3261e);font-size:12px;margin-top:4px;font-weight:700"; f.appendChild(s); }
    s.textContent = msg;
    el.classList.add("hm-invalid");
    el.style.borderColor = "var(--red,#b3261e)";
  }
  function hmValidate(form) {
    if (!form) return true;
    const els = Array.from(form.querySelectorAll("input,select,textarea")).filter((el) => el.type !== "hidden" && !el.disabled && el.type !== "file");
    let bad = null, n = 0;
    els.forEach((el) => {
      hmFieldErr(el, "");
      try { el.setCustomValidity(""); } catch (e) {}
      const isCheck = el.type === "checkbox" || el.type === "radio";
      if (el.required && (isCheck ? !el.checked : !String(el.value || "").trim())) {
        n++; hmFieldErr(el, isCheck ? "لازم تحديد هذا الخيار" : "لازم تعبئة " + hmFieldLabel(el));
        if (!bad) bad = el; return;
      }
      const val = String(el.value || "").trim();
      if (el.type === "number" && val !== "" && isNaN(Number(val))) { n++; hmFieldErr(el, "لازم رقم صحيح في " + hmFieldLabel(el)); if (!bad) bad = el; return; }
      if (el.type === "email" && val && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(val)) { n++; hmFieldErr(el, "البريد الإلكتروني غير صحيح"); if (!bad) bad = el; return; }
    });
    if (n) {
      toast("لازم تكمل " + n + " حقل — أولها: " + hmFieldLabel(bad), "err");
      if (bad) { try { bad.focus({ preventScroll: true }); } catch (e) {} bad.scrollIntoView({ block: "center", behavior: "smooth" }); }
      return false;
    }
    return true;
  }
  document.addEventListener("invalid", (e) => { e.preventDefault(); }, true);
  document.addEventListener("click", (e) => {
    const btn = e.target && e.target.closest ? e.target.closest("#modal-root #save, #modal-root .btn-primary") : null;
    if (!btn) return;
    const form = btn.closest("form") || document.querySelector("#modal-root form");
    if (!form) return;
    form.noValidate = true;
    if (!hmValidate(form)) { e.preventDefault(); e.stopPropagation(); }
  }, true);
  ["input", "change"].forEach((ev) => document.addEventListener(ev, (e) => {
    const el = e.target;
    if (el && el.setCustomValidity) { try { el.setCustomValidity(""); } catch (er) {} hmFieldErr(el, ""); }
  }, true));

  let lastUid = undefined;
  sb.auth.onAuthStateChange((ev, session) => {
    if (ev === "PASSWORD_RECOVERY") { hmBootDone(); return renderResetPassword(); }
    const uid = session && session.user.id;
    if (uid === lastUid && ev !== "SIGNED_OUT") return;
    lastUid = uid;
    if (!session) { S.user = null; S.roles = []; if (S.channel) sb.removeChannel(S.channel); return renderAuth("in"); }
    setTimeout(boot, 0);
  });
  hmArmBootWatch();
})();
