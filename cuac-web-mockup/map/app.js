const by = id => document.getElementById(id);
const svg = by("map");
const ns = "http://www.w3.org/2000/svg";
const titles = {peaks:"전라도 명산 100곳",weather:"기후 지도",gwangju:"광주 산악",climbing:"클라이밍"};
const mountainCredits={
  peaks:["에베레스트 북벽","Luca Galuzzi (www.galuzzi.it)","Everest_North_Face_toward_Base_Camp_Tibet_Luca_Galuzzi_2006.jpg","by-sa/2.5"],
  weather:["한반도 위성 영상 · 2019. 5. 21.","ESA / 수정된 Copernicus Sentinel 자료","Korean_Peninsula,_satellite_image_–_2019-05-21.jpg","by-sa/2.0"],
  gwangju:["무등산 주상절리대","Seong Ilhan","무등산_주상절리대.jpg","by-sa/4.0"],
  climbing:["클라이밍장","사용자 제공","",""]
};
const examples = [
  ...forestPeaks,
  ...regionalPeaks,
  ...gwangjuPlaces
].map(([id,mode,name,address,lon,lat,photo,source,kind])=>({id,mode,name,address,lon,lat,photo,source,kind,officialPeak:mode==="peaks"}));

const saved = (()=>{try {return JSON.parse(localStorage.getItem("cuac-hex-draft")) ?? {};}catch{return {};}})();
const records = saved.records ?? {};
const additions = saved.additions ?? [];
const sharedPlaceIds=new Set(examples.map(place=>place.id));
const sharedFeedback=new Map();
const sharedRows=new Map();
const pendingSubmissions=new Map();
const feedbackEndpoint=document.querySelector('meta[name="activity-store"]').content;

async function feedbackRequest(ids,payload){
  const data=await window.clubRequest(feedbackEndpoint,payload,"map-feedback",ids.join(","));
  if(!data.feedback || !ids.every(id=>Object.hasOwn(data.feedback,id))) throw Error("공유 기록을 확인하지 못했습니다.");
  return data.feedback;
}

function applyFeedback(id,feedback){
  const previous=sharedFeedback.get(id);
  if(previous && (previous.votes>feedback.votes || previous.notes.length>feedback.notes.length)) return;
  if(previous && JSON.stringify(previous)===JSON.stringify(feedback)) return;
  sharedFeedback.set(id,feedback);
  const view=sharedRows.get(id);
  if(view){
    updateVisitStats(view.stats,records[id],id);
    showNotes(view.notes,records[id],id);
    view.button.classList.toggle("has-note",Boolean(notesForPlace(records[id],id).length));
  }
  if(notePlace?.id===id && by("note-dialog").open) showNotes(by("dialog-notes"),records[id],id);
}

let feedbackReads=new Set();
async function refreshFeedback(){
  if(document.hidden) return;
  const ids=[...sharedRows.keys()].filter(id=>!feedbackReads.has(id));
  for(let offset=0;offset<ids.length;offset+=18){
    const chunk=ids.slice(offset,offset+18);
    for(const id of chunk) feedbackReads.add(id);
    try{
      const data=await feedbackRequest(chunk);
      for(const id of chunk) applyFeedback(id,data[id]);
    }catch{
      for(const id of chunk) if(!sharedFeedback.has(id)){
        const view=sharedRows.get(id);
        if(view) view.stats.textContent="공유 평점을 불러오지 못했습니다.";
      }
    }finally{for(const id of chunk) feedbackReads.delete(id);}
  }
}
window.setInterval(refreshFeedback,12000);
document.addEventListener("visibilitychange",refreshFeedback);
function save() {
  try {
    localStorage.setItem("cuac-hex-draft",JSON.stringify({records,additions}));
    return true;
  }catch{
    by("selection-status").textContent="브라우저 저장 공간이 부족하거나 사용할 수 없습니다.";
    return false;
  }
}
function visitCount(record){
  return Number.isSafeInteger(record?.visits)?Math.max(0,record.visits):Number(Boolean(record?.visited));
}
function updateVisitStats(copy,record,id){
  const count=visitCount(record);
  const shared=sharedFeedback.get(id);
  const {sum,votes}=sharedPlaceIds.has(id)?shared??{sum:0,votes:0}:ratingTotals(record);
  copy.textContent="누적 방문 "+count+"회 · "+(votes?
    (sum/votes).toLocaleString("ko-KR",{maximumFractionDigits:1})+"/5점 ("+votes+"건)":sharedPlaceIds.has(id)&&!shared?"공유 평점 불러오는 중":"평점 미등록");
}
function savePlaceRecord(id,changes){
  const previous=records[id];
  records[id]={...previous,...changes};
  if(save()) return true;
  if(previous) records[id]=previous;
  else delete records[id];
  return false;
}
async function readRecordPhoto(file){
  if(!file?.size) return "";
  const image=await createImageBitmap(file);
  try{
    const scale=Math.min(1,960/Math.max(image.width,image.height));
    const canvas=document.createElement("canvas");
    canvas.width=Math.max(1,Math.round(image.width*scale));
    canvas.height=Math.max(1,Math.round(image.height*scale));
    canvas.getContext("2d").drawImage(image,0,0,canvas.width,canvas.height);
    return canvas.toDataURL("image/webp",.78);
  }finally{image.close();}
}

let mode="peaks", selected=null, scale=1, offset={x:0,y:0}, notePlace=null;
let expanded=false;
let fitScale=1, fitCenter={x:350,y:270};
const pointers=new Map();
let moved=false, tapTarget=null, gestureStart=null, cameraFrame=0;
const radius=10;
const spacing=Math.sqrt(3)*radius;
function project(lon,lat){return {x:65+(lon-124.97)*205,y:442-(lat-33.83)*264};}
function insideRing(x,y,ring){
  let inside=false;
  for(let i=0,j=ring.length-1;i<ring.length;j=i++){
    const [a,b]=ring[i], [c,d]=ring[j];
    if((b>y)!==(d>y)&&x<(c-a)*(y-b)/(d-b)+a) inside=!inside;
  }
  return inside;
}
function projectBoundaries(source){
  return Object.fromEntries(Object.entries(source).map(([name,polygons])=>[
  name,polygons.map(poly=>poly.map(ring=>ring.map(([lon,lat])=>{
    const p=project(lon,lat);return [p.x,p.y];
  })))
  ]));
}
const regions=projectBoundaries(boundaries);
const cityDistricts=projectBoundaries(districts);
const nearbyRegions=projectBoundaries(surroundings);
function belongs(x,y,polys){
  return polys.some(([outer,...holes])=>insideRing(x,y,outer)&&!holes.some(ring=>insideRing(x,y,ring)));
}
function regionAt(x,y,areas){
  return Object.keys(areas).find(name=>belongs(x,y,areas[name]));
}
const provinceNames=[
  ["North Jeolla",/전라북도|전북/],
  ["South Jeolla",/전라남도|전남/],
  ["Gwangju",/광주/]
];
function placeRegion(place,x,y){
  if(place.mode==="peaks"){
    // Keep the shared Gwangju–Jeonnam peak visible on the Gwangju side of the hex map.
    if(place.id==="mud") return "Gwangju";
    const inAddress=provinceNames.filter(([,pattern])=>pattern.test(place.address)).map(([region])=>region);
    const atPoint=regionAt(x,y,regions);
    return inAddress.includes(atPoint)?atPoint:inAddress[0]??atPoint;
  }
  if(place.id==="peak-songs") return "서구";
  const inAddress=Object.keys(cityDistricts).filter(name=>place.address.includes(name));
  const atPoint=regionAt(x,y,cityDistricts);
  if(inAddress.includes(atPoint)||!inAddress.length) return atPoint;
  return inAddress.reduce((first,name)=>place.address.indexOf(name)<place.address.indexOf(first)?name:first);
}
const peakCells=new Map();
for(const place of examples.filter(place=>place.mode==="peaks")){
  const {x,y}=project(place.lon,place.lat);
  const row=Math.round((y-25)/(1.5*radius));
  const col=Math.round((x-17)/spacing-Math.abs(row%2)/2);
  peakCells.set(row+"-"+col,placeRegion(place,x,y));
}
const tiles=[];
const regionalPoints=Object.values(regions).flat(3);
const firstRow=Math.floor((Math.min(...regionalPoints.map(([,y])=>y))-25)/(1.5*radius));
const columnCount=Math.ceil((Math.max(...regionalPoints.map(([x])=>x))-17)/spacing)+1;
for(let row=firstRow;25+row*1.5*radius<510;row++){
  const y=25+row*1.5*radius;
  for(let col=0;col<columnCount;col++){
    const x=17+spacing*(col+Math.abs(row%2)/2);
    const region=regionAt(x,y,regions)??peakCells.get(row+"-"+col);
    if(region){
      tiles.push({id:"jeolla-"+row+"-"+col,x,y,region,gw:region==="Gwangju",row,col,radius});
    }
  }
}
const cityPoints=regions.Gwangju.flat(2);
const cityLeft=Math.min(...cityPoints.map(p=>p[0]));
const cityRight=Math.max(...cityPoints.map(p=>p[0]));
const cityTop=Math.min(...cityPoints.map(p=>p[1]));
const cityBottom=Math.max(...cityPoints.map(p=>p[1]));
function makeCityTiles(radius,prefix){
  const cells=[];
  const spacing=Math.sqrt(3)*radius;
  for(let row=0,y=cityTop;y<=cityBottom;row++,y+=radius*1.5){
    for(let col=0,x=cityLeft+spacing*(row%2)/2;x<=cityRight;col++,x+=spacing){
      if(belongs(x,y,regions.Gwangju)){
        const region=regionAt(x,y,cityDistricts);
        cells.push({id:prefix+row+"-"+col,x,y,region,gw:true,row,col,radius});
      }
    }
  }
  return cells;
}
const cityTiles=makeCityTiles(2.6,"district-");
const weatherRadius=23;
const weatherTiles=[];
for(let row=Math.floor(firstRow*radius/weatherRadius);25+row*1.5*weatherRadius<510;row++){
  const y=25+row*1.5*weatherRadius;
  for(let col=0;col<Math.ceil(columnCount*radius/weatherRadius);col++){
    const x=17+Math.sqrt(3)*weatherRadius*(col+Math.abs(row%2)/2);
    const region=regionAt(x,y,regions);
    if(region) weatherTiles.push({id:"weather-"+row+"-"+col,x,y,region,gw:region==="Gwangju",row,col,radius:weatherRadius});
  }
}
const weatherNames=new Map([["광산구","광주"],["전주시완산구","전주"],["군산시","군산"],["남원시","남원"],
  ["무주군","무주"],["목포시","목포"],["순천시","순천"],["여수시","여수"],["해남군","해남"],
  ["고흥군","고흥"],["담양군","담양"],["고창군","고창"],["완도군","완도"],["영광군","영광"]]);
function priorPosition(id){
  const oldCell=/^(gw-|gwangju-)?(-?\d+)-(\d+)$/.exec(id);
  if(!oldCell) return null;
  const [,prefix,rawRow,rawCol]=oldCell;
  const row=Number(rawRow),col=Number(rawCol);
  const radius=prefix==="gw-"?2.8:prefix?1.35:14;
  const origin=prefix?project(126.82288,35.25459):{x:17,y:25};
  const x=origin.x+Math.sqrt(3)*radius*(col+Math.abs(row%2)/2);
  const y=origin.y+row*radius*1.5;
  return {x,y,gw:!!prefix||belongs(x,y,regions.Gwangju)};
}
function nearest(x,y,options=tiles){
  let best=null,distance=Infinity;
  for(const cell of options){
    const d=(x-cell.x)**2+(y-cell.y)**2;
    if(d<distance){best=cell;distance=d;}
  }
  return best;
}
function cityMode(){return mode==="gwangju"||mode==="climbing";}
function eligible(){return mode==="weather"?weatherTiles:cityMode()?cityTiles:tiles;}
const mappedPlaces=new Map(examples.map(place=>{
  const {x,y}=project(place.lon,place.lat);
  const cells=place.mode==="peaks"?tiles:cityTiles;
  const region=placeRegion(place,x,y);
  const candidates=region?cells.filter(cell=>cell.region===region):cells;
  return [place,nearest(x,y,candidates)];
}));
function placeCells(visible){
  const groups=new Map();
  for(const p of [...examples,...additions]){
    if(p.mode!==mode) continue;
    const position=p.cell ? visible.find(t=>t.id===p.cell)??priorPosition(p.cell) : null;
    if(p.cell&&(!position||(cityMode()&&!position.gw))) continue;
    const {x,y}=position??project(p.lon,p.lat);
    const cell=mappedPlaces.has(p)?mappedPlaces.get(p):nearest(x,y,visible);
    if(!cell) continue;
    if(!groups.has(cell.id)) groups.set(cell.id,[]);
    groups.get(cell.id).push(p);
  }
  return groups;
}
function element(tag,attributes,text){
  const node=document.createElementNS(ns,tag);
  for(const [key,value] of Object.entries(attributes)) node.setAttribute(key,value);
  if(text!==undefined) node.textContent=text;
  return node;
}
const regionNames=[["전북",127.04,35.82],["전남",126.99,34.80],["광주",126.905,35.17]];
const districtNames=[["동구",126.96,35.127],["남구",126.87,35.087],["북구",126.91,35.213],["광산구",126.755,35.176],["서구",126.853,35.143]];
function tileVertices(cell){
  return Array.from({length:6},(_,i)=>{
    const angle=(60*i-30)*Math.PI/180;
    return [cell.x+cell.radius*Math.cos(angle),cell.y+cell.radius*Math.sin(angle)]
      .map(value=>value.toFixed(5)).join(",");
  });
}
function tileBorders(cells,sharesBorder){
  const grid=new Map(cells.map(cell=>[cell.row+","+cell.col,cell]));
  const borders=[];
  for(const cell of cells){
    if(!cell.region) continue;
    const vertices=tileVertices(cell);
    const right=Math.abs(cell.row%2);
    // Each shared side is visited once: east, southeast, then southwest.
    const neighbors=[[cell.row,cell.col+1],[cell.row+1,cell.col+right],[cell.row+1,cell.col+right-1]];
    for(const [side,[row,col]] of neighbors.entries()){
      const neighbor=grid.get(row+","+col);
      if(neighbor?.region&&neighbor.region!==cell.region&&sharesBorder(cell.region,neighbor.region)){
        borders.push("M"+vertices[side]+"L"+vertices[side+1]);
      }
    }
  }
  return borders.join("");
}
const regionalBorders=tileBorders(tiles,(a,b)=>a==="South Jeolla"||b==="South Jeolla");
const districtBorders=tileBorders(cityTiles,()=>true);
function contextGrid(polygons,cells,originX,originY,radius,padding){
  const spacing=Math.sqrt(3)*radius;
  const rowStep=radius*1.5;
  const occupied=new Set(cells.map(cell=>cell.row+","+cell.col));
  const left=Math.min(...cells.map(cell=>cell.x))-padding;
  const right=Math.max(...cells.map(cell=>cell.x))+padding;
  const top=Math.min(...cells.map(cell=>cell.y))-padding;
  const bottom=Math.max(...cells.map(cell=>cell.y))+padding;
  const shapes=[];
  for(let row=Math.ceil((top-originY)/rowStep);row<=Math.floor((bottom-originY)/rowStep);row++){
    const y=originY+row*rowStep;
    const start=originX+spacing*Math.abs(row%2)/2;
    for(const polygon of polygons){
      // Intersect each land outline with this row to skip sea and polygon holes.
      const crossings=[];
      for(const ring of polygon){
        for(let i=0,j=ring.length-1;i<ring.length;j=i++){
          const [a,b]=ring[i],[c,d]=ring[j];
          if((b>y)!==(d>y)) crossings.push(a+(c-a)*(y-b)/(d-b));
        }
      }
      crossings.sort((a,b)=>a-b);
      for(let i=0;i<crossings.length;i+=2){
        const first=Math.ceil((Math.max(left,crossings[i])-start)/spacing);
        const last=Math.floor((Math.min(right,crossings[i+1])-start)/spacing);
        for(let col=first;col<=last;col++){
          if(occupied.has(row+","+col)) continue;
          shapes.push("M"+tileVertices({x:start+col*spacing,y,radius}).join("L")+"Z");
        }
      }
    }
  }
  return shapes.join("");
}
const regionalBackdrop=contextGrid(Object.values(nearbyRegions).flat(),tiles,17,25,radius,420);
const weatherBackdrop=contextGrid(Object.values(nearbyRegions).flat(),weatherTiles,17,25,weatherRadius,420);
const weatherBorders=tileBorders(weatherTiles,()=>true);
const cityBackdrop=contextGrid(regions["South Jeolla"],cityTiles,cityLeft,cityTop,cityTiles[0].radius,38);
function showBoundaries(){
  const context=mode==="weather"?weatherBackdrop:cityMode()?cityBackdrop:regionalBackdrop;
  by("surroundings").replaceChildren(element("path",{d:context,class:"context-land"}));
  const border=element("path",{d:mode==="weather"?weatherBorders:cityMode()?districtBorders:regionalBorders,class:"admin-edge hex-border"});
  const names=(mode==="weather"?[]:cityMode()?districtNames:regionNames).map(([name,lon,lat])=>{
    const {x,y}=project(lon,lat);
    return element("text",{x,y,class:"admin-name"},name);
  });
  by("boundaries").replaceChildren(border,...names);
}
let weatherPeriod="am", weatherSnapshot=null, weatherRequest=null, weatherError=false;
let weatherCells=new Map(), weatherLabels=new Map(), weatherWarnings=new Map();
const koreaDate=new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Seoul",year:"numeric",month:"2-digit",day:"2-digit"});
const weatherTime=new Intl.DateTimeFormat("ko-KR",{timeZone:"Asia/Seoul",month:"numeric",day:"numeric",hour:"2-digit",minute:"2-digit",hour12:false});
function weather(cell){
  const station=weatherCells.get(cell.id);
  const forecast=station?.periods[weatherPeriod];
  if(!forecast||weatherSnapshot?.date!==koreaDate.format()) return null;
  return {...forecast,station,warning:weatherWarnings.get(cell.id)||weatherSnapshot.warnings?.[station.code]?.join(" · ")};
}
function weatherText(forecast){
  if(!forecast) return "이 시간대의 기상청 예보 없음";
  const {station,temperature,condition,precipitation,hour,warning}=forecast;
  const time=hour===null?(weatherPeriod==="pm"?"일 최고기온":"일 최저기온"):`${String(hour).padStart(2,"0")}:00 예보`;
  return `${station.name} ${station.station} · ${temperature}°C · ${condition} · ${time}`+
    (forecast.carried?" · 전날 발표 예보":"")+
    (precipitation&&precipitation!==condition?" · 시간대 강수 "+precipitation:"")+
    (warning?" · 수집 시점 특보 "+warning:"");
}
function updateWeatherDisplay(){
  if(mode!=="weather") return;
  const fresh=weatherSnapshot?.date===koreaDate.format();
  const temperatures=weatherTiles.map(cell=>weather(cell)?.temperature).filter(Number.isFinite);
  by("weather-key").hidden=!temperatures.length;
  by("weather-update").textContent=fresh
    ? "기상청 동네예보 · "+weatherTime.format(new Date(weatherSnapshot.updatedAt))+" 수집"+
      (weatherSnapshot.warnings===null?" · 특보 조회 실패":"")+(weatherSnapshot.failed.length?" · 일부 지역 미수신":"")
    : weatherSnapshot||weatherError?"오늘 기상청 예보를 가져오지 못했습니다.":"기상청 예보를 불러오는 중";
  renderMap();
  renderSelection();
}
function loadWeather(){
  if(weatherRequest) return weatherRequest;
  const cloudUrl=by("weather-update").dataset.forecastUrl;
  const sources=cloudUrl?[cloudUrl,"weather-data.json"]:["weather-data.json"];
  weatherRequest=(async()=>{
    for(const url of sources){
      try{
        const response=await fetch(url,{cache:"no-store",signal:AbortSignal.timeout(8000)});
        if(!response.ok) continue;
        const snapshot=await response.json();
        if(snapshot.date===koreaDate.format()&&Array.isArray(snapshot.stations)&&snapshot.stations.length) return snapshot;
      }catch{ /* Try the local forecast if the cloud service is unavailable. */ }
    }
    throw new Error("Forecast unavailable");
  })()
    .then(snapshot=>{
      const stations=snapshot.stations.map(station=>({...station,...project(station.lon,station.lat)}));
      const representatives=stations.filter(station=>weatherNames.has(station.name));
      const byRegion=new Map(Object.keys(regions).map(region=>{
        const regional=representatives.filter(station=>station.region===region);
        return [region,regional.length?regional:stations.filter(station=>station.region===region)];
      }));
      weatherCells=new Map(weatherTiles.map(cell=>[cell.id,nearest(cell.x,cell.y,byRegion.get(cell.region))??nearest(cell.x,cell.y,stations)]));
      weatherWarnings=new Map();
      for(const station of stations){
        const warnings=snapshot.warnings?.[station.code];
        if(!warnings?.length) continue;
        const related=weatherTiles.filter(cell=>cell.region===station.region);
        const cell=nearest(station.x,station.y,related.length?related:weatherTiles);
        const warning=station.name+" "+warnings.join(" · ");
        weatherWarnings.set(cell.id,[weatherWarnings.get(cell.id),warning].filter(Boolean).join(" · "));
      }
      const gwangju=representatives.find(station=>station.name==="광산구");
      if(gwangju&&!weatherTiles.some(cell=>weatherCells.get(cell.id)?.code===gwangju.code)){
        weatherCells.set(nearest(gwangju.x,gwangju.y,weatherTiles).id,gwangju);
      }
      weatherLabels=new Map();
      for(const station of [...representatives].sort((a,b)=>[...weatherNames.keys()].indexOf(a.name)-[...weatherNames.keys()].indexOf(b.name))){
        const cells=weatherTiles.filter(cell=>weatherCells.get(cell.id)?.code===station.code);
        const labelCell=nearest(station.x,station.y,cells.filter(cell=>!weatherTiles.some(other=>
          weatherLabels.has(other.id)&&Math.abs(other.x-cell.x)<88/fitScale&&Math.abs(other.y-cell.y)<26/fitScale)));
        if(labelCell) weatherLabels.set(labelCell.id,weatherNames.get(station.name));
      }
      weatherSnapshot=snapshot;
      if(mode==="weather"&&!selected){
        const initial=[...weatherLabels].find(([,name])=>name==="광주")??weatherLabels.entries().next().value;
        selected=weatherTiles.find(cell=>cell.id===initial?.[0])??null;
      }
      weatherError=false;
    }).catch(()=>{weatherError=true;})
    .finally(()=>{
      weatherRequest=null;
      updateWeatherDisplay();
    });
  return weatherRequest;
}
for(const button of by("weather-periods").querySelectorAll("button")){
  button.onclick=()=>{
    weatherPeriod=button.dataset.period;
    for(const option of by("weather-periods").querySelectorAll("button")){
      option.setAttribute("aria-pressed",String(option===button));
    }
    updateWeatherDisplay();
  };
}
setInterval(()=>{if(mode==="weather"&&!document.hidden) loadWeather();},60_000);
function renderMap(){
  const visible=eligible(), groups=placeCells(visible);
  const shapes=document.createDocumentFragment(), labels=document.createDocumentFragment();
  for(const cell of visible){
    const places=groups.get(cell.id)??[];
    const climate=mode==="weather"?weather(cell):null;
    const color=places.length ? "#85b899" : cell.gw ? "#a8c8b3" : (cell.col+cell.row)%3===0 ? "#c8dbcb" : "#b9d1be";
    const points=tileVertices(cell).join(" ");
    const tile=element("polygon",{points,fill:color,role:"button",
      "aria-label":places.length?places.map(p=>p.name).join(", "):mode==="weather"?weatherText(climate):"지도 구역",
      "aria-pressed":String(selected?.id===cell.id),tabindex:places.length||selected?.id===cell.id||mode==="weather"&&cell===visible[Math.floor(visible.length/2)]?0:-1,"data-cell":cell.id,
      class:"tile"+(places.length?" has-places":"")});
    shapes.append(tile);
    if(mode==="weather"){
      const name=weatherLabels.get(cell.id);
      if(name&&climate) labels.append(weatherBadge(cell,climate,name));
      else if(climate?.warning) labels.append(element("text",{x:cell.x,y:cell.y+5/fitScale,class:"hazard"},"×"));
    } else if(places.length){
      const count=mode==="peaks"?places.filter(place=>place.officialPeak).length:places.length;
      if(count) labels.append(element("text",{x:cell.x,y:cell.y+4/fitScale,class:"pin-label"},count));
    }
  }
  by("cells").replaceChildren(shapes);
  by("labels").replaceChildren(labels);
}
function weatherGlyph(forecast){
  if(forecast.warning) return "×";
  if(forecast.precipitation) return forecast.precipitation.includes("눈")&&!forecast.precipitation.includes("비")?"❄":"☂";
  return /맑음/.test(forecast.condition)?"☀︎":"☁︎";
}
function weatherBadge(cell,forecast,name){
  const compact=matchMedia("(max-width:720px)").matches;
  const boxSize=compact?16:15;
  const width=(boxSize*5.25)/fitScale, height=(boxSize*1.5)/fitScale;
  const textSize=(compact?12.8:12)/fitScale;
  const glyph=weatherGlyph(forecast);
  const group=element("g",{class:"weather-badge","data-weather-cell":cell.id,transform:`translate(${cell.x},${cell.y})`});
  const x=width/2,y=height/2,tip=7/fitScale;
  group.append(element("polygon",{points:`${-x},${-y} ${x-tip},${-y} ${x},0 ${x-tip},${y} ${-x},${y}`}));
  const text={y:0,"dominant-baseline":"central","text-anchor":"middle","font-size":textSize};
  const iconClass=forecast.warning?"weather-alert":glyph==="☀︎"?"weather-glyph weather-sun":"weather-glyph";
  group.append(
    element("text",{...text,x:-width*.34,"font-size":textSize*.9,class:iconClass},glyph),
    element("text",{...text,x:-width*.11,class:"weather-name"},name),
    element("line",{x1:width*.085,x2:width*.085,y1:-height*.19,y2:height*.19,class:"weather-divider"}),
    element("text",{...text,x:width*.35,"text-anchor":"end",class:"weather-degrees"},forecast.temperature+"°")
  );
  return group;
}
matchMedia("(max-width:720px)").addEventListener("change",()=>{if(mode==="weather")renderMap();});
function updateTransform(){
  by("world").setAttribute("transform","translate("+(350+offset.x)+" "+(270+offset.y)+") scale("+(scale*fitScale)+") translate("+(-fitCenter.x)+" "+(-fitCenter.y)+")");
  by("zoom-value").textContent=Math.round(scale*100)+"%";
  by("zoom-out").disabled=scale<=.5;
  by("zoom-in").disabled=scale>=5;
}
function resetCamera(){
  const westIslands=project(125.75,34.5).x;
  const frame=mode==="weather"?weatherTiles.filter(t=>t.x>=westIslands):eligible();
  const left=Math.min(...frame.map(t=>t.x-t.radius));
  const right=Math.max(...frame.map(t=>t.x+t.radius));
  const top=Math.min(...frame.map(t=>t.y-t.radius));
  const bottom=Math.max(...frame.map(t=>t.y+t.radius));
  fitCenter={x:(left+right)/2,y:(top+bottom)/2};
  fitScale=Math.min(662/(right-left),490/(bottom-top));
  svg.style.setProperty("--cell-label",12/fitScale+"px");
  svg.style.setProperty("--cell-hazard",21/fitScale+"px");
  svg.style.setProperty("--cell-rain",15/fitScale+"px");
  svg.style.setProperty("--admin-label",(cityMode()?18:19)/fitScale+"px");
  scale=1;
  offset={x:0,y:0};
  updateTransform();
  showBoundaries();
}
function zoom(next, point={x:350,y:270}){
  next=Math.min(5,Math.max(.5,next));
  const ratio=next/scale;
  offset={x:point.x-350-(point.x-350-offset.x)*ratio,y:point.y-270-(point.y-270-offset.y)*ratio};
  scale=next;
  updateTransform();
}
function point(event){
  return new DOMPoint(event.clientX,event.clientY).matrixTransform(svg.getScreenCTM().inverse());
}
function select(id){
  if(selected?.id!==id){
    expanded=false;
    by("add-place").reset();
  }
  selected=eligible().find(t=>t.id===id)??null;
  for(const shape of svg.querySelectorAll("[data-cell][aria-pressed=true]")) shape.setAttribute("aria-pressed","false");
  svg.querySelector('[data-cell="'+id+'"]')?.setAttribute("aria-pressed","true");
  if(mode==="weather") renderMap();
  renderSelection();
}
svg.addEventListener("click",event=>{
  const id=event.target.dataset.cell??event.target.closest("[data-weather-cell]")?.dataset.weatherCell??tapTarget;
  tapTarget=null;
  if(!moved&&id) select(id);
});
svg.addEventListener("keydown",e=>{
  if((e.key==="Enter"||e.key===" ")&&e.target.dataset.cell){e.preventDefault();select(e.target.dataset.cell);}
  const direction={ArrowUp:[0,-1],ArrowDown:[0,1],ArrowLeft:[-1,0],ArrowRight:[1,0]}[e.key];
  if(!direction||!e.target.dataset.cell) return;
  const cells=eligible(), current=cells.find(cell=>cell.id===e.target.dataset.cell);
  if(!current) return;
  const [dx,dy]=direction;
  const candidates=cells.filter(cell=>(cell.x-current.x)*dx+(cell.y-current.y)*dy>current.radius*.55);
  const next=nearest(current.x+dx*current.radius*1.7,current.y+dy*current.radius*1.7,candidates);
  if(!next) return;
  e.preventDefault();
  const target=svg.querySelector('[data-cell="'+next.id+'"]');
  if(mode==="weather") e.target.setAttribute("tabindex","-1");
  target.setAttribute("tabindex","0");
  const center=new DOMPoint(next.x,next.y).matrixTransform(by("world").transform.baseVal.consolidate().matrix);
  if(center.x<16||center.x>684||center.y<16||center.y>524){
    offset={x:offset.x+350-center.x,y:offset.y+270-center.y};
    updateTransform();
  }
  target.focus({preventScroll:true});
});
svg.addEventListener("wheel",event=>{
  if(!event.ctrlKey&&!svg.contains(document.activeElement)) return;
  event.preventDefault();
  zoom(scale*Math.exp(-event.deltaY*.0015),point(event));
},{passive:false});
function paintGesture(){
  if(!cameraFrame) cameraFrame=requestAnimationFrame(()=>{cameraFrame=0;updateTransform();});
}
svg.addEventListener("pointerdown",event=>{
  if(event.button!==0 || pointers.size>=2) return;
  if(pointers.size===0){
    moved=false;
    gestureStart={x:event.clientX,y:event.clientY};
    tapTarget=event.target.dataset.cell??event.target.closest("[data-weather-cell]")?.dataset.weatherCell??null;
  }else{moved=true;tapTarget=null;}
  pointers.set(event.pointerId,point(event));
  try{svg.setPointerCapture(event.pointerId);}catch(error){/* Capture may be unavailable on a cancelled pointer. */}
});
svg.addEventListener("pointermove",event=>{
  if(!pointers.has(event.pointerId)) return;
  const before=[...pointers.values()];
  if(!moved && before.length===1 && Math.hypot(event.clientX-gestureStart.x,event.clientY-gestureStart.y)<4) return;
  moved=true;
  svg.classList.add("dragging");
  pointers.set(event.pointerId,point(event));
  const camera=cuacGestureCamera({scale,offset},before,[...pointers.values()]);
  scale=camera.scale;offset=camera.offset;
  paintGesture();
});
function endGesture(event){
  if(!pointers.has(event.pointerId)) return;
  pointers.delete(event.pointerId);
  if(event.type!=="pointerup"){moved=true;tapTarget=null;}
  if(!pointers.size){
    svg.classList.remove("dragging");gestureStart=null;
    if(cameraFrame){cancelAnimationFrame(cameraFrame);cameraFrame=0;updateTransform();}
  }
}
for(const event of ["pointerup","pointercancel","lostpointercapture"]) svg.addEventListener(event,endGesture);
window.addEventListener("pointerup",endGesture);
window.addEventListener("blur",()=>{pointers.clear();tapTarget=null;gestureStart=null;svg.classList.remove("dragging");});
by("zoom-out").onclick=()=>zoom(scale/1.25);
by("zoom-in").onclick=()=>zoom(scale*1.25);

const regionalGroundPhotos={
  "regional-6358010359":{file:"regional-6358010359.webp",credit:"한국관광공사 김지호",license:1},
  "regional-7366020536":{file:"jujak-ground.webp",credit:"한국관광공사 포토코리아 김대영",license:1,source:"https://infotravelog.com/official-photos/awards/4185179?year=2026"},
  "regional-7366020279":{file:"byeongpung-ground.webp",credit:"한국관광공사",license:1,source:"https://daamkit.kr/places/kto-126252"},
  "regional-7366020576":{file:"cheomchal-ground.webp",credit:"한국관광공사 · 한국관광콘텐츠랩",license:1,source:"https://www.famtimes.co.kr/news/articleView.html?idxno=704773"},
  "regional-7366020554":{file:"cheondeung-ground.jpg",credit:"한국관광공사",license:3,source:"https://movetrip.co.kr/walk/namparang/c5186/"},
  "regional-7366020526":{file:"jeam-ground.jpg",credit:"보성군",license:4,source:"https://www.boseong.go.kr/tour/theme/mountaintour"},
  "regional-6358010447":{file:"pal-ground.jpg",credit:"장수군",license:4,source:"https://www.kogl.or.kr/recommend/recommendDivView.do?division=img&recommendIdx=176736"},
  "regional-7246010004":{file:"geum-ground.jpg",credit:"광주광역시 서구",license:4,source:"https://www.kogl.or.kr/recommend/recommendDivView.do?division=img&recommendIdx=145187"},
  "regional-7366020496":{file:"illim-ground.jpg",credit:"보성군",license:4,source:"https://www.boseong.go.kr/tour/tourist/9tour/ilrim_yongchoo"}
};
const cityGroundPhotos={
  mud:{file:"mud.webp",credit:"산림청 숲나들e"},
  geum:regionalGroundPhotos["regional-7246010004"],
  sae:{file:"city-sae.webp",credit:"한국관광공사"},
  "crag-saein":{file:"city-sae.webp",credit:"한국관광공사 · 새인봉 사진"}
};
function makePlace(place){
  const row=document.createElement("article");
  row.className="place";
  const photo=document.createElement(place.source?"a":"span");
  photo.className="thumb";
  if(place.source){
    photo.href=place.source;
    photo.target="_blank";
    photo.rel="noreferrer";
    photo.setAttribute("aria-label",place.name+" 원본 지도 또는 안내 보기");
  }
  const record=records[place.id];
  const gym=place.mode==="climbing"&&climbingDetails[place.id];
  const officialPhoto=place.photo?.startsWith("https://")?place.photo:"";
  const regionalPhoto=place.mode==="peaks"&&place.id.startsWith("regional-");
  const cityPhoto=place.mode==="gwangju"&&mappedPlaces.has(place);
  const groundPhoto=cityPhoto?cityGroundPhotos[place.id]:regionalGroundPhotos[place.id];
  const satellite=(regionalPhoto||cityPhoto)&&!groundPhoto;
  const localPhoto=groundPhoto?.file||(cityPhoto?"city-":"")+encodeURIComponent(place.id)+".webp";
  const photoUrl=record?.photo||(gym?"place-photos/"+(gym.photoFile||"gym-"+place.id+".webp"):cityPhoto||place.mode==="peaks"&&(officialPhoto||regionalPhoto)?"place-photos/"+localPhoto:officialPhoto);
  if(photoUrl){
    const img=document.createElement("img");
    img.src=photoUrl;
    const locationPhoto=!record?.photo&&(satellite||gym&&!gym.photoFile);
    img.alt=place.name+(locationPhoto?" 주변 위성사진":" 사진");
    img.loading="lazy";
    img.referrerPolicy="no-referrer";
    if(!record?.photo&&groundPhoto?.license>1) img.classList.add("full-photo");
    img.addEventListener("error",()=>{
      if(officialPhoto&&img.getAttribute("src")!==officialPhoto){
        img.src=officialPhoto;
        return;
      }
      photo.classList.add("unavailable");
      if(place.source){
        photo.classList.add("map-link");
        photo.textContent="원본";
      }else{
        photo.textContent="사진 불러오기 실패";
      }
    });
    photo.classList.add("official");
    photo.append(img);
  }else{
    photo.classList.add("map-link");
    photo.textContent=place.source?"원본":"사진 없음";
  }
  const copy=document.createElement("span");
  const name=document.createElement("strong");
  name.textContent=place.name;
  const address=document.createElement("small");
  address.className="address";
  address.textContent=place.address;
  copy.append(name,address);
  if((regionalPhoto||cityPhoto)&&!record?.photo){
    const credit=document.createElement("a");
    credit.className="place-source";
    credit.target="_blank";
    credit.rel="noreferrer";
    credit.href=satellite?"https://new.eox.at/2025/03/sentinel-2-cloudless-2024":groundPhoto.source||(cityPhoto?officialPhoto:"")||place.source;
    credit.textContent=satellite?"위성사진 · EOX / Sentinel-2":"사진 · "+groundPhoto.credit;
    credit.title=satellite?"Sentinel-2 cloudless – EOX IT Services GmbH (Contains modified Copernicus Sentinel data 2024) · CC BY-NC-SA 4.0 · 장소 좌표 중심으로 자름":groundPhoto.license?"공공누리 제"+groundPhoto.license+"유형":"";
    copy.append(credit);
  }
  if(!cityPhoto&&place.photo?.includes("tong.visitkorea.or.kr")){
    const credit=document.createElement("small");
    credit.className="address";
    credit.textContent="새인봉 사진 · 한국관광공사";
    copy.append(credit);
  }
  if(place.kind){
    const type=document.createElement("small");
    type.className="address";
    type.textContent=place.kind;
    copy.append(type);
  }
  if(gym){
    const hours=document.createElement("small");
    hours.className="address gym-hours";
    const label=document.createElement("b");
    label.textContent="운영시간 ";
    hours.append(label,gym.hours||"공개 정보 미확인 · 방문 전 문의");
    copy.append(hours);
    const links=document.createElement("span");
    links.className="gym-links";
    const addLink=(text,url,title)=>{
      const link=document.createElement("a");
      link.className="place-source";
      link.target="_blank";
      link.rel="noreferrer";
      link.href=url;
      link.textContent=text;
      link.title=title||"";
      links.append(link);
    };
    addLink(gym.hours?"시간 출처":"시설 정보",gym.source||place.source);
    if(!record?.photo&&!gym.photoFile){
      addLink("위성사진 · EOX","https://new.eox.at/2025/03/sentinel-2-cloudless-2024",
        "수정된 Copernicus Sentinel 자료 2024 · 장소 좌표 중심으로 자름 · CC BY-NC-SA 4.0");
    }
    if(gym.photoPage) addLink(gym.photoLabel||"현장 사진 보기",gym.photoPage,
      gym.photoFile?"위키미디어 공용 원본과 라이선스 · 크기 조정":"원문에서 보기");
    copy.append(links);
  }
  const stats=document.createElement("small");
  stats.className="place-stats";
  updateVisitStats(stats,record,place.id);
  copy.append(stats);
  if(place.source){
    const map=document.createElement("a");
    map.className="place-source";
    map.href=place.mode==="climbing"
      ? "https://map.naver.com/p/search/"+encodeURIComponent(place.name+" "+place.address)
      : place.source;
    map.target="_blank";
    map.rel="noreferrer";
    map.textContent=place.mode==="climbing"?"네이버 지도":place.mode==="peaks"?"전국등산지도":"지도·출처";
    copy.append(map);
  }else if(place.mode==="peaks"){
    const source=document.createElement("a");
    const query=new URLSearchParams({mn:"AR02_02_05_01",searchCnd:"1",searchMnt:place.name.split("(")[0]});
    source.className="place-source";
    source.href="https://www.forest.go.kr/kfsweb/kfi/kfs/foreston/main/contents/FmmntSrch/selectFmmntSrchList.do?"+query;
    source.target="_blank";
    source.rel="noreferrer";
    source.textContent="산림청";
    copy.append(source);
  }
  const tools=document.createElement("div");
  tools.className="place-tools";
  const label=document.createElement("label");
  label.className="visit-label";
  const check=document.createElement("input");
  check.type="checkbox";
  check.setAttribute("aria-label",place.name+" 방문 체크");
  check.checked=visitCount(record)>0;
  if(visitCount(record)>1){
    check.disabled=true;
    label.title="누적 방문 횟수는 기록 버튼에서 수정할 수 있습니다.";
  }
  check.onchange=()=>{
    const visits=check.checked?Math.max(1,visitCount(records[place.id])):0;
    if(!savePlaceRecord(place.id,{visited:check.checked,visits})){
      check.checked=visitCount(records[place.id])>0;
      return;
    }
    updateVisitStats(stats,records[place.id],place.id);
  };
  const memo=document.createElement("button");
  memo.type="button";
  memo.textContent="기록";
  memo.setAttribute("aria-label",place.name+" 방문·평점·메모 기록");
  memo.classList.toggle("has-note",Boolean(notesForPlace(record,place.id).length));
  memo.onclick=()=>{
    if(expanded){
      const editor=row.querySelector(".place-editor");
      editor.hidden=!editor.hidden;
      memo.setAttribute("aria-expanded",String(!editor.hidden));
      if(!editor.hidden) editor.elements.note.focus();
      return;
    }
    notePlace=place;
    by("note-title").textContent=place.name+" 기록";
    fillRecordFields(by("note-form"),records[place.id]);
    describeStorage(by("note-form"),place);
    showNotes(by("dialog-notes"),records[place.id],place.id);
    by("note-status").textContent="";
    by("note-dialog").showModal();
  };
  label.append(check,"방문");
  tools.append(label,memo);
  row.append(photo,copy,tools);
  const notes=document.createElement("section");
  notes.className="place-notes";
  showNotes(notes,record,place.id);
  if(sharedPlaceIds.has(place.id)) sharedRows.set(place.id,{stats,notes,button:memo});
  row.append(notes);
  if(expanded){
    const editor=buildPlaceEditor(place);
    memo.setAttribute("aria-expanded","false");
    memo.setAttribute("aria-controls",editor.id);
    row.append(editor);
  }
  return row;
}
const recordMetrics='<div class="record-metrics">'+
  '<p class="storage-scope">이 기기에만 저장: 방문 횟수·사진. 모두에게 공개: 평점·새 메모.</p><label>누적 방문 횟수<input name="visits" type="number" min="0" max="9999" step="1" required></label>'+
  '<label>평점<select name="rating"><option value="">이번엔 평가 안 함</option>'+
  [1,2,3,4,5].map(score=>'<option value="'+score+'">'+score+'점</option>').join("")+
  '</select></label></div>';
function ratingTotals(record){
  return record?.ratingCount > 0 ? {sum:record.ratingSum,votes:record.ratingCount} :
    record?.rating ? {sum:Number(record.rating),votes:1} : {sum:0,votes:0};
}
function noteHistory(record){
  return record?.notes ?? (record?.note ? [{text:record.note}] : []);
}
const noteDate=new Intl.DateTimeFormat("sv-SE",{timeZone:"Asia/Seoul",dateStyle:"short",timeStyle:"short"});
function notesForPlace(record,id){
  const local=noteHistory(record);
  if(!sharedPlaceIds.has(id)) return local;
  return [...(sharedFeedback.get(id)?.notes??[]),...local.map(note=>({...note,local:true}))];
}
function showNotes(container,record,id){
  const heading=document.createElement("h3");
  heading.textContent="메모";
  const list=document.createElement("ul");
  for(const entry of notesForPlace(record,id)){
    const item=document.createElement("li");
    if(entry.at){
      const time=document.createElement("time");
      time.dateTime=entry.at;
      time.textContent=noteDate.format(new Date(entry.at)).replace(/-/g,". ")+" ";
      item.append(time);
    }
    item.append(entry.local?"[이전 개인 메모] "+entry.text:entry.text);
    list.append(item);
  }
  container.replaceChildren(heading,list);
}
function fillRecordFields(form,record){
  form.elements.visits.value=visitCount(record);
  form.elements.rating.value="";
  form.elements.note.value="";
}
function recordFields(form,record){
  const visits=form.elements.visits.valueAsNumber;
  const rating=Number(form.elements.rating.value);
  const note=form.elements.note.value.trim();
  const {sum,votes}=ratingTotals(record);
  const notes=noteHistory(record);
  return {visits,visited:visits>0,ratingSum:sum+rating,ratingCount:votes+Number(rating>0),
    notes:note ? [...notes,{text:note,at:new Date().toISOString()}] : notes};
}
async function saveFeedbackForm(form,place,picture){
  const record=records[place.id];
  if(!sharedPlaceIds.has(place.id)){
    if(!savePlaceRecord(place.id,{...recordFields(form,record),photo:picture||record?.photo})) throw Error("이 브라우저에 저장하지 못했습니다.");
    return;
  }
  const rating=Number(form.elements.rating.value);
  const note=form.elements.note.value.trim();
  if(rating||note){
    const fingerprint=JSON.stringify([rating,note]);
    const pending=pendingSubmissions.get(place.id);
    const submission=pending?.fingerprint===fingerprint?pending.submission:crypto.randomUUID();
    pendingSubmissions.set(place.id,{fingerprint,submission});
    const result=await feedbackRequest([place.id],{section:"map-feedback",place:place.id,rating,note,submission});
    pendingSubmissions.delete(place.id);
    applyFeedback(place.id,result[place.id]);
    form.elements.rating.value="";
    form.elements.note.value="";
  }
  const visits=form.elements.visits.valueAsNumber;
  if((picture||visits!==visitCount(record)) &&
      !savePlaceRecord(place.id,{visits,visited:visits>0,photo:picture||record?.photo})) throw Error("방문 횟수나 사진을 이 브라우저에 저장하지 못했습니다.");
}
function buildPlaceEditor(place){
  const form=document.createElement("form");
  form.id="edit-"+place.id;
  form.className="place-editor";
  form.hidden=true;
  form.innerHTML=recordMetrics+'<label>사진<input name="photo" type="file" accept="image/jpeg,image/png,image/webp"></label>'+
    '<label>새 메모<textarea name="note" rows="3" maxlength="1000"></textarea></label>'+
    '<p class="record-status" role="status"></p><button type="submit">기록 저장</button>';
  fillRecordFields(form,records[place.id]);
  describeStorage(form,place);
  form.onsubmit=async event=>{
    event.preventDefault();
    const button=form.querySelector('button[type="submit"]'),status=form.querySelector(".record-status");
    if(button.disabled)return;
    button.disabled=true;
    try{
      const picture=await readRecordPhoto(form.elements.photo.files[0]);
      await saveFeedbackForm(form,place,picture);
      renderSelection();
      by(form.id)?.parentElement.querySelector(".place-tools button").focus();
    }catch(error){
      status.textContent=error.message || "기록을 저장하지 못했습니다.";
    }finally{button.disabled=false;}
  };
  return form;
}
function renderSelection(){
  const list=selected ? placeCells(eligible()).get(selected.id)??[] : [];
  by("more").hidden=!selected||mode==="weather";
  by("more").textContent=expanded?"접기":"더보기";
  by("more").setAttribute("aria-expanded",String(expanded));
  by("expanded-actions").hidden=!expanded;
  const regionNames={Gwangju:"광주","South Jeolla":"전남","North Jeolla":"전북"};
  const area=selected&&(regionNames[selected.region]??selected.region);
  by("selection-heading").textContent=selected&&area?area+" · "+titles[mode]:titles[mode];
  if(mode==="weather"){
    const c=selected&&weather(selected);
    by("selection-status").textContent=selected?weatherText(c):"지도에서 구역을 선택하면 동네예보가 나옵니다.";
    const result=by("weather-result");
    result.replaceChildren();
    if(selected){
      if(c){
        const summary=document.createElement("div");
        summary.className="weather-reading";
        const temp=document.createElement("strong");
        temp.textContent=c.temperature+"°";
        const icon=document.createElement("span");
        icon.className="weather-reading-icon";
        icon.setAttribute("aria-hidden","true");
        icon.textContent=weatherGlyph(c);
        summary.append(temp,icon);
        const locality=document.createElement("strong");
        locality.className="weather-reading-place";
        locality.textContent=(weatherNames.get(c.station.name)??c.station.name)+" · "+c.condition;
        const details=document.createElement("small");
        details.textContent=[c.station.station+" 기준",c.hour===null?"일 최저·최고 예보":String(c.hour).padStart(2,"0")+":00 예보",
          c.carried?"전날 발표":null,c.precipitation&&c.precipitation!==c.condition?c.precipitation:null,c.warning].filter(Boolean).join(" · ");
        result.append(summary,locality,details);
      }else result.textContent=by("selection-status").textContent;
    }else result.textContent=weatherError?"오늘 기상청 예보를 가져오지 못했습니다.":"지역을 선택하면 예보가 표시됩니다.";
  }else{
    by("selection-status").textContent=selected ? list.length?(list.length+"곳"+(!expanded&&list.length>3?" 중 3곳 표시":"")):"등록된 장소가 없습니다." : "표시가 있는 육각형을 누르면 장소를 볼 수 있습니다.";
  }
  sharedRows.clear();
  by("place-list").replaceChildren(...(expanded?list:list.slice(0,3)).map(makePlace));
  refreshFeedback();
}
let expansionMotion;
by("more").onclick=()=>{
  const panel=by("more").closest("aside");
  const before=panel.getBoundingClientRect().height;
  expansionMotion?.cancel();
  expanded=!expanded;
  renderSelection();
  if(matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const after=panel.getBoundingClientRect().height;
  expansionMotion=panel.animate([{height:before+"px",overflow:"hidden"},{height:after+"px",overflow:"hidden"}],
    {duration:260,easing:"ease-in-out"});
};
by("add-place").onsubmit=async event=>{
  event.preventDefault();
  if(!selected||mode==="weather") return;
  const form=event.currentTarget,fields=new FormData(form);
  const name=fields.get("name").trim(), address=fields.get("address").trim();
  if(!name||!address) return;
  const currentMode=mode,cell=selected.id,status=by("add-place-status"),button=form.querySelector("button");
  status.textContent="";
  button.disabled=true;
  try{
    const photo=await readRecordPhoto(fields.get("photo"));
    if(mode!==currentMode||selected?.id!==cell) return;
    const id=crypto.randomUUID();
    additions.push({id,mode:currentMode,name,address,cell});
    const note=fields.get("note").trim();
    records[id]={visited:true,visits:1,notes:note?[{text:note,at:new Date().toISOString()}]:[],photo};
    if(!save()){
      additions.pop();
      delete records[id];
      status.textContent="저장하지 못했습니다. 브라우저 저장 공간을 확인하세요.";
      return;
    }
    form.reset();
    renderMap();
    renderSelection();
    renderDirectory();
  }catch{
    status.textContent="사진을 읽을 수 없습니다. JPG, PNG 또는 WebP 파일을 선택하세요.";
  }finally{button.disabled=false;}
};
by("note-cancel").onclick=()=>by("note-dialog").close();
by("note-input").closest("label").insertAdjacentHTML("beforebegin",recordMetrics);
by("note-form").onsubmit=async event=>{
  event.preventDefault();
  const form=event.currentTarget;
  const buttons=[...form.querySelectorAll("button")];
  for(const button of buttons) button.disabled=true;
  try{
    await saveFeedbackForm(form,notePlace);
    by("note-dialog").close();
    renderSelection();
  }catch(error){
    by("note-status").textContent=error.message || "기록을 저장하지 못했습니다.";
  }finally{for(const button of buttons) button.disabled=false;}
};
by("note-dialog").addEventListener("cancel",event=>{
  if(by("note-cancel").disabled) event.preventDefault();
});
function switchMode(next){
  mode=next;
  expanded=false;
  by("add-place").reset();
  document.body.dataset.mapMode=mode;
  const [mountain,author,file,license]=mountainCredits[mode];
  by("mountain-credit").textContent="배경 · "+mountain+" / "+author+" · 화면에 맞춰 자름";
  by("mountain-credit").href=file?"https://commons.wikimedia.org/wiki/File:"+file:"backgrounds/climbing-user.png";
  by("mountain-license").hidden=!license;
  if(license){
    by("mountain-license").textContent="CC "+license.replace("/"," ").toUpperCase();
    by("mountain-license").href="https://creativecommons.org/licenses/"+license+"/";
  }
  selected=null;
  by("official-count").hidden=mode!=="peaks";
  by("official-count").textContent="총 "+namedPeaks.length+"곳 · 산림청 선정 "+forestPeaks.length+"곳 · 지역 산행 자료 "+regionalPeaks.length+"곳";
  for(const button of document.querySelectorAll("[data-mode]")) button.setAttribute("aria-pressed",String(next===button.dataset.mode));
  by("weather-key").hidden=true;
  by("weather-panel").hidden=mode!=="weather";
  by("weather-update").hidden=mode!=="weather";
  by("weather-source").hidden=mode!=="weather";
  resetCamera();
  renderMap();
  renderSelection();
  by("peak-directory").open=false;
  renderDirectory();
  if(mode==="weather"){
    updateWeatherDisplay();
    loadWeather();
  }
}
const namedPeaks=examples.filter(place=>place.mode==="peaks").sort((a,b)=>a.name.localeCompare(b.name,"ko"));
const directoryTitles={peaks:"명산 전체 목록",gwangju:"광주 산악",climbing:"광주 클라이밍장"};
function renderDirectory(){
  const name=directoryTitles[mode];
  by("peak-directory").hidden=!name;
  if(!name) return;
  const entries=[...placeCells(eligible())].flatMap(([id,places])=>places
    .filter(place=>mode!=="peaks"||place.officialPeak)
    .map(place=>({id,place})));
  entries.sort((a,b)=>a.place.name.localeCompare(b.place.name,"ko"));
  by("directory-title").textContent=name;
  by("peak-total").textContent=entries.length+"곳";
  by("peak-links").replaceChildren(...entries.map(({id,place})=>{
    const item=document.createElement("li"),button=document.createElement("button");
    button.type="button";
    button.textContent=place.name;
    button.onclick=()=>{
      select(id);
      expanded=true;
      renderSelection();
      const row=[...by("place-list").children].find(card=>card.querySelector("strong")?.textContent===place.name);
      (row??by("place-list")).scrollIntoView({block:"nearest"});
    };
    item.append(button);
    return item;
  }));
}
for(const button of document.querySelectorAll("[data-mode]")) button.onclick=()=>switchMode(button.dataset.mode);
switchMode("peaks");

function describeStorage(form,place){
 const scope=form.querySelector('.storage-scope');
 scope.textContent=sharedPlaceIds.has(place.id)?'이 기기에만 저장: 방문 횟수·사진. 모두에게 공개: 평점·새 메모.':'직접 추가한 장소의 방문·사진·평점·메모는 모두 이 기기에만 저장됩니다.';
 if(!form.querySelector('.visit-increment')){const button=document.createElement('button');button.type='button';button.className='visit-increment';button.textContent='방문 +1';button.onclick=()=>{form.elements.visits.value=Math.min(9999,(Number(form.elements.visits.value)||0)+1);};form.elements.visits.after(button);}
}
