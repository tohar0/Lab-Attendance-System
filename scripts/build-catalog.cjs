/* eslint-disable @typescript-eslint/no-require-imports */
// Render the app's own components without a browser or database.
const req=require('module').createRequire(process.cwd()+'/package.json'),ts=req('typescript'),fs=require('fs'),React=req('react'),{renderToStaticMarkup}=req('react-dom/server'),assert=require('node:assert');
require.extensions['.css']=m=>m.exports={};
require.extensions['.tsx']=(m,p)=>m._compile(ts.transpileModule(fs.readFileSync(p,'utf8'),{compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020,esModuleInterop:true}}).outputText,p);
require.extensions['.ts']=require.extensions['.tsx'];
const {Pixel,characters:c}=req('./app/Pixel.tsx'),ids=Object.keys(c).map(Number),sql=fs.readFileSync('database/v3/024_collection_titles.sql','utf8'),rank=fs.readFileSync('database/v3/019_title_history.sql','utf8');
const groups=['N','R','SR','SSR','UR'],colors=['#267653','#156caa','#8144b6','#a56207','#b63772'];
const esc=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;');
let assets='',cards='',aw=[];
const images=new Map(),sources=new Map();
for(const r of groups)for(const id of ids.filter(i=>c[i].rank===r)){
const x=c[id],svg=renderToStaticMarkup(React.createElement(Pixel,{id,size:115}),{identifierPrefix:'i'+id+'x'}).replace(/<image href="(\/lab\/[^"]+)"([^>]*)><\/image>/g,(_,url,attrs)=>{
const k='pic'+url.replace(/\W/g,'');
sources.set(k,url);
if(!images.has(k))images.set(k,'<image id="'+k+'" href="data:image/'+(url.endsWith('svg')?'svg+xml':url.split('.').pop())+';base64,'+fs.readFileSync('public'+url).toString('base64')+'"'+attrs.replace(/ (x|y)="[^"]*"/g,'')+'/>');
return '<use href="#'+k+'"'+attrs+'/>';
});
cards+='<article data-cat="'+r+'" style="--tone:'+colors[groups.indexOf(r)]+'"><header><b>'+r+'</b><small>ID '+String(id).padStart(3,'0')+'</small></header>'+svg+'<h3>'+esc(x.name)+'</h3><p>'+esc(x.description)+'</p></article>';
}
assert(images.size>=10);assets=[...images.values()].join('');
for(const m of sql.matchAll(/\('([^']+)','([^']+)',.*?,false,'([^']+)',(\d+)\)/g)){
let [,name,hint,cat,n]=m;
aw.push([cat,name,hint,+n]);
}
assert(aw.length>0);
aw.sort((a,b)=>['来室','在室','ガチャ','図鑑'].indexOf(a[0])-['来室','在室','ガチャ','図鑑'].indexOf(b[0])||a[3]-b[3]);
// Fixed ID sets retain their requirements when new characters are added.
const {titleGroup,titleCondition}=req('./app/v3/titleDisplay.ts');
const sets=new Set();
for(const [,name,hint,raw,cat,seq] of sql.matchAll(/\('([^']+)','([^']+)',array\[([\d,]+)\],'([^']+)',(\d+)\)/g)){
  const required=raw.split(',').map(Number);
  assert(required.length>=2 && required.every(id=>c[id]));
  assert.equal(new Set(required).size,required.length);
  assert.equal(+seq,sets.size+1);
  sets.add(raw);
  assert.equal(sets.size,+seq);
  assert(hint.includes('全'+required.length+'種'));
  assert.equal(titleGroup(cat),'ガチャ');
  aw.push([titleGroup(cat),name,titleCondition(hint)+' ─ '+required.map(id=>c[id].name).join('、')]);
}
let limited=[];
for(const [,n,name] of rank.matchAll(/\(([123]),'([^']+)'\)/g)){
if(limited.length<3)limited.push(['期間限定',name,'月間在室時間が'+n+'位。翌月の1か月間のみ装備可能']);
else aw.push(['ランキング',name,'月間在室時間が2か月連続で'+n+'位']);
}
aw.push(['ランキング','三強の一角','月間在室時間が2か月連続で3位以内'],['ランキング','常連研究員','月間在室時間が2か月連続で5位以内']);
const normalCount=aw.length;
for(const [,name,rule,num] of sql.matchAll(/\('([^']+)','[^']+',(.+),true,'隠し',(\d+)\)/g)){
const pair=rule.match(/@> array\[(\d+),(\d+)\]/),hours=rule.match(/earned>=(\d+)/);
const cond=pair?pair.slice(1).map(i=>'「'+c[i].name+'」').join('と')+'を両方集める':hours?'累計'+Number(hours[1])/2+'時間以上在室する':{'三が日の研究者':'1月1日〜3日のいずれか1日に入室する','またお前か':'同じキャラを累計5体以上獲得する（4凸以上）','主人公補正':'最初のガチャの1体目がUR','豪運の持ち主':'URを1体以上獲得する','庶民の味方':'初期のNキャラ45種（ID 119まで）をすべて集める'}[name];
assert(cond);aw.push(['隠し',name,cond,+num]);
}
for(const [,name,k,num] of sql.matchAll(/\('([^']+)','[^']+','((?:out)?\d\d-?\d\d)',(\d+)\)/g)){
const t=k.replace('out','');
aw.push(['隠し',name,t.includes('-')?+t.slice(0,2)+'月'+Number(t.slice(3))+'日に入室する':t.slice(0,2)+':'+t.slice(2)+'に'+(k.startsWith('out')?'退室':'入室')+'する',+num]);
}
const operations=fs.readFileSync('database/v3/025_operation_titles.sql','utf8');
for(const [,name,hint,num] of operations.matchAll(/\('[a-z_]+','([^']+)','([^']+)','(?:base|robot|command|master)',(\d+)\)/g)){
  aw.push(['隠し',name,hint,+num]);
}
const secrets=aw.splice(normalCount).sort((a,b)=>a[3]-b[3]);
secrets.forEach((a,i)=>assert.equal(a[3],i+1,'隠し称号の番号が不連続です'));
assert(secrets.length>0);
aw.push(...secrets,...limited);
assert.equal(new Set(aw.map(a=>a[1])).size,aw.length);
const {version}=req('./app/v3/version.ts');
assert.equal(version,req('./package-lock.json').packages[''].version);
const rows=aw.map(([cat,name,cond],i)=>{
  const number=i<normalCount?i+1:i<normalCount+secrets.length?i-normalCount+1:i-normalCount-secrets.length+1;
  return '<tr data-cat="'+cat+'"><td><b>No.'+number+'</b><br>'+cat+'</td><th>'+esc(name)+'</th><td>'+esc(cond)+'</td></tr>';
}).join('');
const chips=a=>['すべて',...new Set(a)].map((v,i)=>'<button aria-pressed="'+(!i)+'">'+v+'</button>').join('');
const html=`<!doctype html><html lang="ja"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>LAS｜相棒図鑑と称号一覧</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#f1f6f3;color:#143c35;font:15px/1.6 system-ui,sans-serif}main{max-width:1160px;margin:auto;padding:25px 4%}h1{margin:6px 0 16px;font-size:clamp(23px,4vw,34px)}small,p{color:#526963}small{letter-spacing:.07em}nav,header,.chips{display:flex;gap:7px;align-items:center;flex-wrap:wrap}header{justify-content:space-between}button,input{font:inherit;border:1px solid #cfddd6;border-radius:10px;padding:9px 15px;background:white;color:inherit}button{cursor:pointer;font-weight:650}button[aria-pressed=true]{background:#096451;color:white;border-color:#096451}input{flex:1;min-width:190px}.chips{margin:16px 0 10px}.chips button{font-size:13px;padding:5px 13px;border-radius:24px}.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,190px),1fr));gap:14px}article{padding:13px;background:white;border-radius:16px;border-top:3px solid var(--tone);box-shadow:0 3px 12px #133c3510}article b{color:var(--tone)}article svg{display:block;margin:6px auto}h3{font-size:16px;margin:4px 0;text-align:center}article p{font-size:13px;margin:6px 0}table{width:100%;border-collapse:collapse;text-align:left;background:white}td,th{border-bottom:1px solid #dce7e2;padding:12px}td b{font-size:12px;color:#176957;white-space:nowrap}thead{background:#163f38;color:white}tbody tr:nth-child(even){background:#f8fbfa}output{display:block;margin-bottom:12px;font-size:13px}tr,article{break-inside:avoid}[hidden]{display:none!important}@media(max-width:520px){.grid{grid-template-columns:1fr 1fr;gap:8px}article{padding:8px}td,th{font-size:13px;padding:8px 4px}h3{font-size:14px}}@media print{nav,.chips,output{display:none}section[hidden]{display:block!important}section+section{break-before:page}.grid{grid-template-columns:repeat(4,1fr)}}
</style><svg width="0" height="0" style="position:absolute"><defs>${assets}</defs></svg>
<main><header><small>LAS　 /　 Ver. ${version}</small><small>管理用・ネタバレあり</small></header><h1>相棒図鑑と称号一覧</h1>
<nav><button aria-pressed="true">相棒 ${ids.length}</button><button aria-pressed="false">称号 ${aw.length}</button><input type="search" placeholder="名前・説明・入手条件を検索" aria-label="表示中の一覧を検索"></nav>
<section><div class="chips">${chips(groups)}</div><output></output><div class="grid">${cards}</div></section>
<section><h2>称号の入手条件</h2><p>通常${normalCount}種（ランキング含む）・隠し${aw.length-normalCount-limited.length}種・期間限定${limited.length}種。来室日数は退室まで完了した入室日を1日1回カウント。在室時間も退室済みの記録を合計します。研究納め・研究初め・三が日の研究者は入室時に判定します。日付と時刻は日本時間で、時刻は分単位です。</p><p>月間順位は確定済みの結果を使用します。期間限定称号は期限後も獲得履歴が残ります。</p><div class="chips">${chips(aw.map(a=>a[0]))}</div><output></output><table><thead><tr><th>番号・分類</th><th>称号</th><th>入手条件</th></tr></thead><tbody>${rows}</tbody></table></section></main>
<script>
const tabs=document.querySelectorAll('nav button'),panels=document.querySelectorAll('section'),q=document.querySelector('input');
function filter(){for(const p of panels){const cat=p.querySelector('[aria-pressed=true]').textContent;let n=0;for(const el of p.querySelectorAll('[data-cat]')){el.hidden=(cat!=='すべて'&&cat!==el.dataset.cat)||!el.textContent.toLowerCase().includes(q.value.trim().toLowerCase());if(!el.hidden)n++}p.querySelector('output').textContent=n?n+'件を表示':'該当する項目はありません'}}
function tab(i){tabs.forEach((b,j)=>{b.setAttribute('aria-pressed',i===j);panels[j].hidden=i!==j});q.value='';filter()}
tabs.forEach((b,i)=>b.onclick=()=>tab(i));panels.forEach(p=>p.querySelectorAll('button').forEach(b=>b.onclick=()=>{p.querySelectorAll('button').forEach(t=>t.setAttribute('aria-pressed',t===b));filter()}));q.oninput=filter;tab(0)
</script></html>`;
assert(!html.includes('undefined'));new Function(html.split('<script>')[1].split('</script>')[0]);fs.mkdirSync('docs',{recursive:true});
fs.writeFileSync('docs/LAS_catalog.html',html);
const linked=html.replace(/<image id="([^"]+)" href="data:[^"]+"/g,(_,id)=>'<image id="'+id+'" href="../public'+sources.get(id)+'"');
assert(!linked.includes('data:image'));
fs.writeFileSync('docs/catalog.html',linked.replaceAll('<article ','\n<article ').replaceAll('<tr data','\n<tr data'));
console.log(ids.length,aw.length,images.size,html.length)
