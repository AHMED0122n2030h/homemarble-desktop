import * as ResEdit from 'resedit';
import fs from 'fs';
const [,, exe, ico] = process.argv;
const data = fs.readFileSync(exe);
const e = ResEdit.NtExecutable.from(data);
const res = ResEdit.NtExecutableResource.from(e);
const iconFile = ResEdit.Data.IconFile.from(fs.readFileSync(ico));
const groups = ResEdit.Resource.IconGroupEntry.fromEntries(res.entries);
console.log('existing icon groups', groups.map(g=>g.id+'/'+g.lang));
const g = groups[0];
ResEdit.Resource.IconGroupEntry.replaceIconsForResource(res.entries, g.id, g.lang, iconFile.icons.map(i=>i.data));
// version info
const vi = ResEdit.Resource.VersionInfo.fromEntries(res.entries)[0];
if (vi) { const lang = vi.getAllLanguagesForStringValues()[0]; vi.setStringValues(lang, {ProductName:'Home Marble', FileDescription:'Home Marble ERP', CompanyName:'Home Marble', LegalCopyright:'Home Marble', OriginalFilename:'HomeMarble.exe', InternalName:'HomeMarble'}); vi.outputToResourceEntries(res.entries); }
res.outputResource(e);
fs.writeFileSync(exe, Buffer.from(e.generate()));
console.log('icon set on', exe);
