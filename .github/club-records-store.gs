const CLUB_FIELDS = {
  schedule: {date:10,title:100,place:130,note:600},
  equipment: {title:100,category:60,spec:100,status:20,available:4,total:4,returnDate:10},
  school: {school:100,class:60,date:10,title:100,enrollStart:10,enrollEnd:10}
};

function clubRecords(store) {
  const records = {schedule:[],equipment:[],school:[]};
  for (const [key,value] of Object.entries(store.getProperties())) {
    const [prefix,section] = key.split(':');
    if (prefix === 'club' && Object.hasOwn(records,section)) {
      const row = JSON.parse(value);
      if (!row.deleted) records[section].push(row);
    }
  }
  return records;
}

function clubWrite(q) {
  const lock = LockService.getScriptLock();
  try {
    if (!Object.hasOwn(CLUB_FIELDS,q.section) || !['create','update','delete'].includes(q.action)) throw Error('잘못된 요청입니다.');
    const creating = q.action === 'create';
    if (!creating && !/^[a-f0-9-]{36}$/.test(q.id)) throw Error('잘못된 기록입니다.');
    lock.waitLock(5000);
    const store = PropertiesService.getScriptProperties();
    const id = creating ? Utilities.getUuid() : q.id;
    const prefix = 'club:' + q.section + ':';
    const key = prefix + id;
    const old = JSON.parse(store.getProperty(key) || 'null');
    if (!creating && (!old || old.deleted || old.version !== q.version)) throw Error('다른 사람이 이 기록을 수정했습니다. 목록을 다시 확인해 주세요.');
    if (q.action === 'delete') {
      store.setProperty(key, JSON.stringify({...old, version:old.version+1, deleted:true}));
      return reply({ok:true, records:clubRecords(store)});
    }
    if (creating && store.getKeys().filter(key => key.startsWith(prefix)).length >= 120) throw Error('저장 한도에 도달했습니다.');
    const row = {id,version:(old?.version || 0)+1};
    for (const [field,limit] of Object.entries(CLUB_FIELDS[q.section])) {
      const value = field === "note" && q[field] === undefined ? (old?.note ?? "") : q[field];
      if (typeof value !== 'string' || value.length > limit) throw Error('입력값을 확인하세요.');
      row[field] = value.trim();
    }
    for (const field of ['date','enrollStart','enrollEnd','returnDate']) {
      const value = row[field];
      if (value && (!/^\d{4}-\d{2}-\d{2}$/.test(value) || isNaN(Date.parse(value)) ||
          new Date(value).toISOString().slice(0,10) !== value)) throw Error('날짜를 확인하세요.');
    }
    if (!row.title || (q.section !== 'equipment' && !row.date) ||
        (q.section === 'school' && (!row.school || !row.class))) throw Error('필수 항목을 입력하세요.');
    if (row.enrollStart && row.enrollEnd && row.enrollStart > row.enrollEnd) throw Error('신청 시작일이 마감일보다 늦습니다.');
    if (q.section === 'equipment' && (!['대여 가능','대여 중','점검 중'].includes(row.status) ||
        ['available','total'].some(field => row[field] && !/^\d+$/.test(row[field])) ||
        (row.available !== '' && row.total !== '' && Number(row.available) > Number(row.total)))) throw Error('대여 상태와 수량을 확인하세요.');
    store.setProperty(key,JSON.stringify(row));
    return reply({ok:true, records:clubRecords(store)});
  } catch (error) {
    return reply({error:error.message});
  } finally {
    if (lock.hasLock()) lock.releaseLock();
  }
}
