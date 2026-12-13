# HomeMarble Desktop 5.6.0 (reconstructed project)

IMPORTANT: this is NOT the original source project. It was reconstructed from the installed
HomeMarble-Setup-5.6.0.exe (resources/app.asar), with the documents-save fix (meta.items) applied
to app/js/app.js, version bumped to 5.6.0. The original package.json, lockfile, build config and
installer script were not available, so those were rewritten (listed below).

Kept byte-identical from the installed app: main.js, preload.js, settings.html, app/ (except app/js/app.js),
build/icon.png. Supabase url/key unchanged (main.js DEFAULT_CONN and app/js/config.js).

Rewritten / added: package.json (electron 22.3.27, electron-builder 24.13.3, resedit), package-lock.json,
build/icon.ico (made from icon.png), seticon.mjs, installer.nsi.

## Build (Linux, Node 18+; NSIS 3.x makensis available; used the one shipped with electron-builder)
npm install
npx electron-builder --win dir --x64 --ia32        # -> dist/win-unpacked (x64), dist/win-ia32-unpacked
node seticon.mjs dist/win-unpacked/HomeMarble.exe build/icon.ico
node seticon.mjs dist/win-ia32-unpacked/HomeMarble.exe build/icon.ico
# NSIS target of electron-builder needs wine on Linux, so use the custom script instead:
export NSISDIR=<path to nsis-3.0.4.1 folder>
makensis -DARCH=x64  -DSRC=dist/win-unpacked       -DOUT=dist/HomeMarble-Setup-5.6.0-x64.exe  -DVER=5.6.0 installer.nsi
makensis -DARCH=ia32 -DSRC=dist/win-ia32-unpacked  -DOUT=dist/HomeMarble-Setup-5.6.0-ia32.exe -DVER=5.6.0 installer.nsi
(On Windows, `npx electron-builder --win nsis --x64 --ia32` should also work with the build config in package.json.)

Installers were not tested on a real Windows machine and are unsigned.
