const { contextBridge, ipcRenderer } = require("electron");
let cached = null;
contextBridge.exposeInMainWorld("hmDesktop", {
  getConnection: () => { if (!cached) cached = ipcRenderer.sendSync("hm:getConnection"); return cached; },
  getSettings: () => ipcRenderer.invoke("hm:getSettings"),
  saveSettings: (o) => ipcRenderer.invoke("hm:saveSettings", o),
  resetSettings: () => ipcRenderer.invoke("hm:resetSettings"),
  testConnection: (o) => ipcRenderer.invoke("hm:testConnection", o),
  closeSettings: (reload) => ipcRenderer.send("hm:closeSettings", !!reload),
});
