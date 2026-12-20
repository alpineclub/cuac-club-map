function galleryFolder_(){const store=PropertiesService.getScriptProperties();const id=store.getProperty('galleryFolderId');if(!id)throw Error('사진 저장소 초기화가 필요합니다.');return DriveApp.getFolderById(id);}
function initGalleryStorage(){
 const lock=LockService.getScriptLock();lock.waitLock(10000);
 try{const store=PropertiesService.getScriptProperties();if(!store.getProperty('galleryFolderId'))store.setProperty('galleryFolderId',DriveApp.createFolder('C.U.A.C 공유 사진').getId());
 const folder=galleryFolder_(), properties=store.getProperties();let migrated=0;
 for(const key of Object.keys(properties).filter(key=>/^gallery:[^:]+$/.test(key))){const row=JSON.parse(properties[key]);if(row.fileId)continue;
 const image=Array.from({length:row.parts},(_,i)=>properties[key+':'+i]||'').join('');if(!image)throw Error('이전 사진 조각을 확인하세요.');
 const file=folder.createFile(Utilities.newBlob(Utilities.base64Decode(image),'image/jpeg',row.id+'.jpg'));
 safeSet_(store,key,JSON.stringify({...row,fileId:file.getId(),parts:0}));
 for(let i=0;i<row.parts;i++)store.deleteProperty(key+':'+i);migrated++;}
 console.log('사진 저장소 준비 완료. 이전 사진 이관 '+migrated+'건');
 }finally{lock.releaseLock();}
}
function galleryRead(store){const properties=store.getProperties();return reply({rows:Object.keys(properties).filter(key=>/^gallery:[^:]+$/.test(key)).map(key=>{const row=JSON.parse(properties[key]);return {...row,photo:row.fileId?'cuac-photo:'+row.id:'data:image/jpeg;base64,'+Array.from({length:row.parts},(_,i)=>properties[key+':'+i]).join('')};}).filter(row=>!row.deleted).map(({fileId,parts,...row})=>row)});}
function galleryPhoto_(store,id){
 if(typeof id!=='string'||!/^[a-f0-9-]{36}$/.test(id))return reply({error:'사진을 확인하세요.'});
 const row=JSON.parse(store.getProperty('gallery:'+id)||'null');if(!row||row.deleted||!row.fileId)return reply({error:'사진이 없거나 삭제되었습니다.'});
 try{const file=DriveApp.getFileById(row.fileId);return reply({image:Utilities.base64Encode(file.getBlob().getBytes())});}catch(error){return reply({error:'사진 파일을 불러오지 못했습니다.'});}
}
function galleryWrite(q){const lock=LockService.getScriptLock();try{
 if(!['create','update','delete'].includes(q.action))throw Error('잘못된 요청입니다.');const creating=q.action==='create';if(!creating&&!/^[a-f0-9-]{36}$/.test(q.id))throw Error('잘못된 기록입니다.');
 lock.waitLock(5000);const store=PropertiesService.getScriptProperties(), id=creating?Utilities.getUuid():q.id,key='gallery:'+id,old=JSON.parse(store.getProperty(key)||'null');
 if(!creating&&(!old||old.deleted||old.version!==q.version))throw Error('사진 기록이 변경되었습니다. 목록을 다시 열어 주세요.');
 if(q.action==='delete'){safeSet_(store,key,JSON.stringify({...old,deleted:true,version:old.version+1}));return reply({ok:true});}
 const title=typeof q.title==='string'&&q.title.trim();if(!title||title.length>100||typeof q.date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(q.date)||isNaN(Date.parse(q.date))||new Date(q.date).toISOString().slice(0,10)!==q.date||!['산행','클라이밍','암벽등반','행사·대회','기타'].includes(q.type))throw Error('제목, 날짜와 유형을 확인하세요.');
 const image=q.image||'';if((creating||image)&&(typeof image!=='string'||image.length>1000000||!/^\/9j\/[A-Za-z0-9+/]+={0,2}$/.test(image)))throw Error('지원되는 JPEG 사진을 올려 주세요.');
 const row={id,title,date:q.date,type:q.type,version:(old?.version||0)+1,fileId:old?.fileId};
 if(image){const folder=galleryFolder_();row.fileId=folder.createFile(Utilities.newBlob(Utilities.base64Decode(image),'image/jpeg',id+'.jpg')).getId();}
 safeSet_(store,key,JSON.stringify(row));return reply({ok:true});
 }catch(error){return reply({error:error.message});}finally{if(lock.hasLock())lock.releaseLock();}}
