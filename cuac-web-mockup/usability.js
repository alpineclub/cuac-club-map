
(() => {
  window.clubUndo = (undo) => {
    const bar=document.createElement('div'); bar.className='undo-bar'; bar.setAttribute('role','status');
    bar.append('삭제했습니다. ');
    const button=document.createElement('button'); button.type='button'; button.textContent='되돌리기';
    button.onclick=async()=>{button.disabled=true;try{await undo();bar.textContent='기록을 복구했습니다.';}catch(e){bar.textContent=e.message;}setTimeout(()=>bar.remove(),8000);};
    const close=document.createElement('button');close.type='button';close.textContent='닫기';close.onclick=()=>bar.remove();
    bar.append(button,close);document.body.append(bar);
  };
  const addEmptyActions=()=>{
    const targets=[['activity-feature','활동 추가','activity-add'],['photo-status','사진 올리기','gallery-manage'],...['schedule','equipment','school'].map(x=>[x+'-status',({schedule:'일정 추가',equipment:'장비 추가',school:'교육 추가'})[x],x])];
    for(const [id,label,target] of targets){const box=document.getElementById(id);if(!box)continue;
      const missing=box.textContent.includes('없습니다'); let button=document.querySelector('[data-empty-for="'+id+'"]');
      if(!missing){button?.remove();continue;} if(button)continue;
      button=document.createElement('button');button.type='button';button.className='club-button empty-action';button.dataset.emptyFor=id;button.textContent=label;
      button.onclick=()=>{const control=document.getElementById(target)||document.querySelector('[data-manage="'+target+'"]');control?.click();};box.after(button);
    }
  };
  new MutationObserver(addEmptyActions).observe(document.querySelector('main'),{childList:true,subtree:true,characterData:true});
  addEmptyActions();
  document.addEventListener('change',e=>{
    const input=e.target;
    if(!['photo','image'].includes(input.name)||!input.form)return;
    let preview=input.parentElement.querySelector('.photo-preview');
    if(!preview){preview=document.createElement('div');preview.className='photo-preview';input.after(preview);}
    if(preview.dataset.objectUrl)URL.revokeObjectURL(preview.dataset.objectUrl);
    preview.replaceChildren();
    const url=input.type==='file' ? input.files[0]&&URL.createObjectURL(input.files[0]) : input.value;
    if(!url)return;if(input.type==='file')preview.dataset.objectUrl=url;
    const img=document.createElement('img');img.alt='선택한 사진 미리보기';img.style.cssText='max-width:100%;max-height:180px;object-fit:contain';
    img.onerror=()=>{preview.textContent='사진을 열 수 없습니다. 파일이나 https 이미지 주소를 확인하세요.';};img.src=url;preview.append(img);
  });
  document.addEventListener('invalid' ,e=>{
    const input=e.target;if(!input.name)return;input.setAttribute('aria-invalid','true');
    const id=(input.form?.id||'form')+'-'+input.name+'-error';let error=document.getElementById(id);
    if(!error){error=document.createElement('small');error.id=id;error.className='field-error';input.after(error);}
    error.textContent=input.validationMessage;input.setAttribute('aria-describedby',id);
  },true);
  document.addEventListener('input',e=>{const input=e.target;if(input.validity?.valid){input.removeAttribute('aria-invalid');const error=document.getElementById(input.getAttribute('aria-describedby'));if(error?.className==='field-error')error.textContent='';}});
})();
