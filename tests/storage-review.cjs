const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
let values={};let id=0;
const store={getProperties:()=>({...values}),getProperty:k=>values[k]||null,getKeys:()=>Object.keys(values),setProperty:(k,v)=>values[k]=v,setProperties:o=>Object.assign(values,o),deleteProperty:k=>delete values[k]};
const context=vm.createContext({console,PropertiesService:{getScriptProperties:()=>store},Utilities:{getUuid:()=>`00000000-0000-0000-0000-${String(++id).padStart(12,'0')}`,newBlob:s=>({getBytes:()=>Buffer.from(s)})},LockService:{getScriptLock:()=>({waitLock(){},hasLock:()=>true,releaseLock(){}})},ContentService:{MimeType:{JSON:'json'},createTextOutput:s=>({setMimeType:()=>JSON.parse(s)})}});
for(const file of ['activity-store','club-records-store','gallery-store','map-feedback-store']) vm.runInContext(fs.readFileSync(`.github/${file}.gs`,'utf8'),context);
const post=q=>context.doPost({postData:{contents:JSON.stringify(q)}});
for(const section of [undefined,'schedule','equipment','school','gallery']){
 const row={section,action:'create',title:'test',date:'2026-12-20',type:'산행',place:'광주',photo:'',note:'',school:'학교',class:'기초',enrollStart:'',enrollEnd:'',category:'로프',spec:'',status:'대여 가능',available:'1',total:'1',returnDate:'',image:'/9j/AAAA'};
 assert.equal(post(row).ok,true,section);
 const key=Object.keys(values).find(k=>JSON.parse(values[k]).title==='test'&&!JSON.parse(values[k]).deleted);
 const saved=JSON.parse(values[key]);
 assert.equal(post({section,action:'delete',id:saved.id,version:1}).ok,true);
 assert.equal(post({section,action:'restore',id:saved.id,version:2}).ok,true);
 assert.ok(post({section,action:'restore',id:saved.id,version:2}).error);
 values={};
}
assert.ok(post({action:'create',title:'bad',date:'2026-02-30',type:'산행',place:'광주',photo:'',note:''}).error);
values={padding:'x'.repeat(420000)};
assert.ok(post({section:'map-feedback',place:'mountain',submission:'00000000-0000-0000-0000-000000000001',rating:5,note:''}).error);
assert.equal(Object.keys(values).length,1);
console.log('PASS: five record types delete/restore/conflict; invalid date; quota preserves data');
