function galleryRead(store) {
  const properties = store.getProperties();
  const rows = Object.keys(properties).filter(key => /^gallery:[^:]+$/.test(key)).filter(key => !JSON.parse(properties[key]).deleted).map(key => {
    const row = JSON.parse(properties[key]);
    row.photo = 'data:image/jpeg;base64,' + Array.from({length:row.parts}, (_,i) => properties[key + ':' + i]).join('');
    return row;
  });
  return reply({rows});
}

function galleryWrite(q) {
  const lock = LockService.getScriptLock();
  try {
    if (!['create','update','delete'].includes(q.action)) throw Error('잘못된 요청입니다.');
    const creating = q.action === 'create';
    if (!creating && !/^[a-f0-9-]{36}$/.test(q.id)) throw Error('잘못된 기록입니다.');
    lock.waitLock(5000);
    const store = PropertiesService.getScriptProperties();
    const id = creating ? Utilities.getUuid() : q.id;
    const key = 'gallery:' + id;
    const old = JSON.parse(store.getProperty(key) || 'null');
    if (!creating && (!old || old.version !== q.version)) throw Error('사진 기록이 변경되었습니다. 목록을 다시 열어 주세요.');
    if (q.action === 'delete') {
      safeSet_(store,key,JSON.stringify({...old,deleted:true,version:old.version+1}));
      return reply({ok:true});
    }
    const title = typeof q.title === 'string' && q.title.trim();
    if (!title || title.length > 100 || typeof q.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(q.date) ||
        isNaN(Date.parse(q.date)) || new Date(q.date).toISOString().slice(0,10) !== q.date ||
        !['산행','클라이밍','암벽등반','행사·대회','기타'].includes(q.type)) throw Error('제목, 날짜와 유형을 확인하세요.');
    const image = q.image || '';
    if ((creating || image) && (typeof image !== 'string' || image.length > 48000 || !/^\/9j\/[A-Za-z0-9+/]+={0,2}$/.test(image))) throw Error('지원되는 JPEG 사진을 올려 주세요.');
    const parts = image ? image.match(/.{1,7000}/g) : [];
    if (image) {
      const properties = store.getProperties();
      const size = Object.entries(properties).filter(([k]) => k.startsWith('gallery:') && k !== key && !k.startsWith(key + ':'))
        .reduce((sum,[k,v]) => sum+k.length+v.length,0);
      if (size + image.length > 300000) throw Error('공유 사진 저장 공간이 가득 찼습니다.');
    }
    const update = {[key]:JSON.stringify({id,title,date:q.date,type:q.type,version:(old?.version || 0)+1,parts:image ? parts.length : old.parts})};
    parts.forEach((part,i) => { update[key + ':' + i] = part; });
    store.setProperties(update);
    if (image && old) for (let i=parts.length; i<old.parts; i++) store.deleteProperty(key + ':' + i);
    return reply({ok:true});
  } catch (error) { return reply({error:error.message}); }
  finally { if (lock.hasLock()) lock.releaseLock(); }
}
