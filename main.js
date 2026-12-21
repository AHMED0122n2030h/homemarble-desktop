// هوم ماربل — غلاف سطح المكتب (Electron 22 — يدعم Windows 7/8/8.1/10/11)
// القوائم كما في البرنامج الأصلي: الملف (إعدادات الاتصال، تحديث، خروج) / عرض (تكبير، تصغير، الحجم الطبيعي، ملء الشاشة) / مساعدة (حول البرنامج، أدوات المطور)
const { app, BrowserWindow, Menu, ipcMain, dialog, shell, session } = require("electron");
const { autoUpdater } = require("electron-updater");
const path = require("path");
const fs = require("fs");

const DEFAULT_CONN = {
  url: "https://bcplizqpkvvbtbjmkmit.supabase.co",
  key: "sb_publishable_mWkGfmfFokEdZK_AU6IbCQ_27obJwwL",
};
const VERSION = require("./package.json").version;
let win = null, settingsWin = null;

const connFile = () => path.join(app.getPath("userData"), "connection.json");
function readConn() {
  try {
    const o = JSON.parse(fs.readFileSync(connFile(), "utf8"));
    if (o && o.url && o.key) return { url: String(o.url).trim().replace(/\/+$/, ""), key: String(o.key).trim() };
  } catch (e) {}
  return Object.assign({}, DEFAULT_CONN);
}
function writeConn(o) { fs.mkdirSync(path.dirname(connFile()), { recursive: true }); fs.writeFileSync(connFile(), JSON.stringify(o, null, 2)); }

ipcMain.on("hm:getConnection", (e) => { e.returnValue = readConn(); });
ipcMain.handle("hm:getSettings", () => ({ current: readConn(), defaults: DEFAULT_CONN, version: VERSION }));
ipcMain.handle("hm:saveSettings", (e, o) => {
  const url = String((o && o.url) || "").trim().replace(/\/+$/, ""), key = String((o && o.key) || "").trim();
  if (!/^https?:\/\/.+/i.test(url)) return { ok: false, error: "رابط الخادم غير صحيح" };
  if (!key) return { ok: false, error: "أدخل مفتاح الاتصال" };
  writeConn({ url, key });
  return { ok: true };
});
ipcMain.handle("hm:resetSettings", () => { try { fs.unlinkSync(connFile()); } catch (e) {} return { ok: true, defaults: DEFAULT_CONN }; });
ipcMain.handle("hm:testConnection", async (e, o) => {
  try {
    const url = String(o.url || "").trim().replace(/\/+$/, "");
    const r = await fetch(url + "/rest/v1/", { headers: { apikey: o.key, Authorization: "Bearer " + o.key } });
    if (r.status === 401 || r.status === 403) return { ok: false, error: "المفتاح مرفوض من الخادم (" + r.status + ")" };
    return { ok: r.status < 500, status: r.status, error: r.status >= 500 ? "الخادم رد بخطأ " + r.status : "" };
  } catch (er) { return { ok: false, error: "تعذّر الوصول للخادم: " + (er && er.message) }; }
});
ipcMain.on("hm:closeSettings", (e, reload) => { if (settingsWin) settingsWin.close(); if (reload && win) win.webContents.reloadIgnoringCache(); });

function openSettings() {
  if (settingsWin) return settingsWin.focus();
  settingsWin = new BrowserWindow({
    width: 560, height: 520, parent: win || undefined, modal: !!win, resizable: false, minimizable: false, maximizable: false,
    title: "إعدادات الاتصال", autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, "preload.js"), contextIsolation: true, nodeIntegration: false },
  });
  settingsWin.setMenu(null);
  settingsWin.loadFile(path.join(__dirname, "settings.html"));
  settingsWin.on("closed", () => (settingsWin = null));
}

async function doUpdate() {
  // «تحديث»: مسح الذاكرة المؤقتة وإعادة تحميل البرنامج والبيانات من الخادم
  try { await session.defaultSession.clearCache(); } catch (e) {}
  if (win) win.webContents.reloadIgnoringCache();
}


// ---------- التحديث التلقائي ----------
// يفحص إصدارات GitHub عند كل تشغيل، وينزّل الجديد في الخلفية، ويثبّته عند إعادة التشغيل.
autoUpdater.autoDownload = true;
autoUpdater.autoInstallOnAppQuit = true;
let updState = { checking: false, ready: false, version: "" };

function initUpdater() {
  autoUpdater.on("error", () => {});
  autoUpdater.on("update-available", (info) => {
    updState.checking = true;
    if (win && !updState.ready) win.setTitle("هوم ماربل — نظام الإدارة (تنزيل تحديث " + info.version + "…)");
  });
  autoUpdater.on("update-not-available", () => { updState.checking = false; });
  autoUpdater.on("update-downloaded", (info) => {
    updState.ready = true; updState.checking = false; updState.version = info.version;
    if (win) win.setTitle("هوم ماربل — نظام الإدارة");
    dialog.showMessageBox(win, {
      type: "info", title: "تحديث جاهز", message: "تم تنزيل الإصدار " + info.version,
      detail: "يعيد البرنامج التشغيل الآن لتثبيت التحديث. عملك المحفوظ في الخادم لن يتأثر.",
      buttons: ["تثبيت الآن", "لاحقاً"], defaultId: 0, cancelId: 1,
    }).then((r) => { if (r.response === 0) autoUpdater.quitAndInstall(); });
  });
  setTimeout(() => { try { autoUpdater.checkForUpdates(); } catch (e) {} }, 5000);
}

function checkUpdatesManual() {
  if (updState.ready) return autoUpdater.quitAndInstall();
  try {
    autoUpdater.checkForUpdates().then((r) => {
      if (r && r.updateInfo && r.updateInfo.version === VERSION) {
        dialog.showMessageBox(win, { type: "info", title: "التحديثات", message: "أنت على أحدث إصدار (" + VERSION + ")", buttons: ["حسناً"] });
      }
    }).catch((e) => {
      dialog.showMessageBox(win, { type: "warning", title: "التحديثات", message: "تعذّر التحقق من التحديثات", detail: String((e && e.message) || e), buttons: ["حسناً"] });
    });
  } catch (e) {}
}

function zoom(delta) { if (!win) return; const wc = win.webContents; wc.setZoomLevel(delta === 0 ? 0 : Math.max(-3, Math.min(5, wc.getZoomLevel() + delta))); }

function buildMenu() {
  const t = [
    { label: "الملف", submenu: [
      { label: "إعدادات الاتصال", accelerator: "CmdOrCtrl+,", click: openSettings },
      { label: "تحديث", accelerator: "F5", click: doUpdate },
      { label: "التحقق من التحديثات", click: checkUpdatesManual },
      { type: "separator" },
      { label: "خروج", accelerator: "Alt+F4", click: () => app.quit() },
    ] },
    { label: "عرض", submenu: [
      { label: "تكبير", accelerator: "CmdOrCtrl+=", click: () => zoom(0.5) },
      { label: "تصغير", accelerator: "CmdOrCtrl+-", click: () => zoom(-0.5) },
      { label: "الحجم الطبيعي", accelerator: "CmdOrCtrl+0", click: () => zoom(0) },
      { type: "separator" },
      { label: "ملء الشاشة", accelerator: "F11", click: () => win && win.setFullScreen(!win.isFullScreen()) },
    ] },
    { label: "مساعدة", submenu: [
      { label: "حول البرنامج", click: () => dialog.showMessageBox(win, { type: "info", title: "حول البرنامج", message: "هوم ماربل — نظام الإدارة", detail: `الإصدار ${VERSION}\nالخادم: ${readConn().url}\nElectron ${process.versions.electron}`, buttons: ["حسناً"] }) },
      { label: "أدوات المطور", accelerator: "F12", click: () => win && win.webContents.toggleDevTools() },
    ] },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(t));
}

function createWindow() {
  win = new BrowserWindow({
    width: 1366, height: 820, minWidth: 980, minHeight: 600, title: "هوم ماربل — نظام الإدارة", backgroundColor: "#faf5f4",
    icon: path.join(__dirname, "build", "icon.png"),
    webPreferences: { preload: path.join(__dirname, "preload.js"), contextIsolation: true, nodeIntegration: false, sandbox: false },
  });
  win.loadFile(path.join(__dirname, "app", "index.html"));
  // الروابط الخارجية (واتساب، خرائط…) تُفتح في المتصفح الافتراضي. النوافذ الفارغة (الطباعة) تبقى داخل البرنامج.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/i.test(url)) { shell.openExternal(url); return { action: "deny" }; }
    return { action: "allow", overrideBrowserWindowOptions: { autoHideMenuBar: true, webPreferences: { contextIsolation: true } } };
  });
  win.on("closed", () => (win = null));
}

const lock = app.requestSingleInstanceLock();
if (!lock) app.quit();
else {
  app.on("second-instance", () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
  app.whenReady().then(() => { buildMenu(); createWindow(); initUpdater(); });
  app.on("window-all-closed", () => app.quit());
}
