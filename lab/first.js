const examples=['banana banana','Hello World','First Citizen:\n','你好，世界','aaaaa'];
const lessons=['建立詞彙表','逐輪合併 BPE','對照 GPT-2'];
let draft=examples[0], lesson=0, cursor=Array.from(draft).length, round=0, selected='a';
const visible=s=>esc(s).replaceAll(' ','␣').replaceAll('\n','↵').replaceAll('\t','⇥');
function firstLesson(){
  return `
  <div class="entry">
    <div class="row"><label for="text">實驗文字</label><small id="length"></small></div>
    <textarea id="text" rows="1" maxlength="96" spellcheck="false"></textarea>
    <div class="choices">${examples.map((v,i)=>`<button onclick="example(${i})">${esc(v.trim())}</button>`).join('')}</div>
  </div>
  <div class="tabs">${lessons.map((v,i)=>`<button onclick="choose(${i})"><em>0${i+1}</em>${v}</button>`).join('')}</div>
  <div id="work"></div>
  <details class="reference"><summary>Tiny Shakespeare 原始詞表 · ${chars.length} 個字元</summary>
  <p>下方是整份劇本建立的固定 ID。用自己的短文建表時，同一個字元可能分到不同 ID。後續課程沿用劇本的詞表。</p>
  <div class="tiles">${chars.map((c,i)=>tile(c,i)).join('')}</div></details>`;
}
function mountFirst(){
  $('text').value=draft;
  $('text').oninput=encode;
  choose(lesson);
}
function example(i){ $('text').value=examples[i]; encode(); }
function encode(){
  draft=$('text').value;
  cursor=Array.from(draft).length;
  round=0;
  selected=Array.from(draft)[0];
  draw();
}
function choose(n){
  lesson=n;
  document.querySelectorAll('.tabs button').forEach((b,i)=>b.setAttribute('aria-pressed',i===n));
  draw();
}
function tile(s,id='',kind=''){
  return `<span class="tile ${kind}"><b>${visible(s)}</b>${id!==''?`<small>${id}</small>`:''}</span>`;
}
function stripRow(title,code,tiles){
  return `<div class="strip"><div><b>${title}</b><small>${code}</small></div><div class="tiles">${tiles.join('')}</div></div>`;
}
function draw(){
  const all=Array.from(draft);
  $('length').textContent=all.length+' 字元　·　␣ 空格　↵ 換行';
  document.querySelectorAll('.choices button').forEach((b,i)=>b.setAttribute('aria-pressed',draft===examples[i]));
  if (!all.length) { $('work').innerHTML=hint('請輸入一段文字，或選擇上方的範例。'); return; }
  $('work').innerHTML=[vocabView,pairView,compareView][lesson](); if(lesson===0) scan();
}
function seek(n){
  cursor=n;
  selected=Array.from(draft)[n-1];
  scan();
}
function vocabView(){
  return `<div class="row"><h2>讀一個字，記一次</h2><div class="controls">
    <button onclick="seek(0)">重來</button><button id="backChar" onclick="seek(cursor-1)">← 前一字</button>
    <button class="on" id="addChar" onclick="seek(cursor+1)">讀下一字 →</button></div></div>
    <div class="ruler"><input aria-label="已讀字元" type="range" min="0" max="${Array.from(draft).length}" value="${cursor}" id="scan" oninput="seek(+this.value)"><output id="progress"></output></div>
    <div id="trace"></div>`;
}
function scan(){
  const all=Array.from(draft);
  const {input,unique,sorted,ids}=vocabulary(all.slice(0,cursor).join(''));
  $('scan').value=cursor;
  $('backChar').disabled=!cursor;
  $('addChar').disabled=cursor===all.length;
  $('progress').textContent=cursor+' / '+all.length;
  const hit=c=>c===selected?'hit':'';
  const word=visible(selected||'');
  const count=input.filter(c=>c===selected).length;
  const note=count?`「${word}」出現 ${count} 次，詞表只收一次。此刻 stoi[「${word}」] = ${sorted.indexOf(selected)}。`:'按「讀下一字」，觀察每多讀一字，詞表會不會變大。';
  $('trace').innerHTML=
    stripRow('原文 · '+input.length+' tokens','點字元追蹤',all.map((c,i)=>`<button class="tile ${i>=cursor?'ghost':hit(c)} ${i===cursor-1?'here':''}" onclick="track(${i})" aria-label="第 ${i+1} 字 ${visible(c)}">${visible(c)}</button>`))+
    stripRow('去重 · '+unique.length+' 種','set(data)',unique.map(c=>tile(c,'',hit(c))))+
    stripRow('排序、編號','sorted → enumerate',sorted.map((c,i)=>tile(c,i,hit(c))))+
    stripRow('逐字查表','encode(data)',ids.map((id,i)=>tile(String(id),'',hit(input[i]))))+
    hint(note)+
    `<div class="row"><div><b>解碼</b>　<code>${visible(ids.map(i=>sorted[i]).join(''))}</code></div>
    <button onclick="choose(1)">試試合併 →</button></div>
    <p class="note">去重列依首次出現展示。真正的 Python set 不保證順序。每次以已讀片段重建詞表，按 Unicode 碼位排序後才從 0 編號。試著從 b 讀到 ba，看看 b 的 ID。</p>`;
}
function track(i){
  if (i>=cursor) seek(i+1);
  else {selected=Array.from(draft)[i];scan();}
}
function changeRound(n){round=n;draw();}
function pairView(){
  const steps=trainPairs(draft), last=steps.length-1;
  const {tokens,candidates,matches}=steps[round];
  const win=candidates[0], base=new Set(draft).size;
  const merged=steps.slice(0,round).map(step=>step.candidates[0].pair.join(''));
  const paired=new Set(matches.flatMap(i=>[i,i+1]));
  return `<div class="row"><h2>第 ${round} / ${last} 輪</h2><div class="controls">
    <button onclick="changeRound(0)">重來</button>
    <button onclick="changeRound(round-1)" ${round?'':'disabled'}>← 上一輪</button>
    <button id="merge" class="on" onclick="changeRound(round+1)" ${round<last?'':'disabled'}>合併一輪 →</button></div></div>
    <p>教學版 BPE 從字元開始。每輪統計相鄰配對，挑最常見的一對，將它加入詞表，再用它替換原來的兩格。</p>
    ${stripRow('序列 · '+tokens.length+' tokens','原有 '+Array.from(draft).length+' 格',tokens.map((s,i)=>tile(s,'',paired.has(i)?(matches.includes(i)?'pair left':'pair right'):'')))}
    ${stripRow('配對次數','最多顯示 5 組',candidates.slice(0,5).map(({pair,n},i)=>tile(pair.join(' + '),n+' 次',i===0&&matches.length?'hit':'')))}
    ${hint(matches.length?`「${visible(win.pair.join(' + '))}」出現 ${win.n} 次。紅底標記 ${matches.length} 組可替換的位置，合併後剩 ${tokens.length-matches.length} 格。`:'沒有重複的相鄰配對，示範在這裡停止。')}
    ${stripRow('詞表 · '+(base+round)+' 種','原有 '+base+' 種字元',[...new Set(draft)].map(c=>tile(c)).concat(merged.map(c=>tile(c,'新增','hit'))))}
    <p class="note">同票時選最早出現的一對。計數允許重疊，替換由左至右且不重疊。試試 aaaaa。這裡允許跨空格合併，停止門檻為 2 次。GPT-2 使用已訓練的位元組規則。</p>
    <button onclick="choose(2)">比較實際分詞 →</button>`;
}
function compareView(){
  const {input,ids,sorted}=vocabulary(draft);
  const gpt=gptTokens(draft), missing=input.find(c=>!chars.includes(c));
  const decoder=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true});
  const bytes=gpt.flatMap(t=>Array.from(t.bytes));
  const pieces=gpt.map(t=>{
    try{return tile(decoder.decode(t.bytes),t.id,'hit');}
    catch{return tile(Array.from(t.bytes,n=>n.toString(16).padStart(2,'0')).join(' '),t.id,'partial');}
  });
  return `<h2>相同文字，兩種切法</h2>
    <p>每格是一個 token，下方是各自詞表中的 ID。比較格數，再看空格跟哪個字一起編碼。</p>
    ${stripRow('字元級 · '+ids.length+' tokens','短文詞表 '+sorted.length+' 種',input.map((c,i)=>tile(c,ids[i])))}
    ${stripRow('GPT-2 · '+gpt.length+' tokens','固定詞表 50,257 種',pieces)}
    ${hint('GPT-2 '+(ids.length===gpt.length?'和字元級一樣長':(gpt.length<ids.length?'少':'多')+Math.abs(ids.length-gpt.length)+' 格')+'。兩列都能還原原文。')}
    <div id="encoded"><b>GPT-2 解碼</b>　<code>${visible(decoder.decode(Uint8Array.from(bytes)))}</code></div>
    <p>GPT-2 先切分文字區段，再把 UTF-8 位元組按既有優先順序合併。遇到中文時，一個字可能跨好幾格。虛線格顯示無法單獨解碼的十六進位位元組。</p>
    <div class="note">字元級使用你在第一頁建立的短文詞表。Tiny Shakespeare ${missing!==undefined?'詞表沒有「'+visible(missing)+'」，無法直接編碼這段文字。':'原始 ID 為 '+input.map(c=>chars.indexOf(c)).join('、')+'。'} GPT-2 使用 tiktoken 的 50,256 個一般 token，另有一個特殊 token。</div>`;
}
