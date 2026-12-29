// Pure functions shared by the offline lesson and its checks.
function vocabulary(text) {
  const input = Array.from(text);
  const unique = [...new Set(input)];
  const sorted = [...unique].sort((a,b) => a.codePointAt(0)-b.codePointAt(0));
  return {input, unique, sorted, ids:input.map(c => sorted.indexOf(c))};
}

// Character-based teaching variant. Count overlapping pairs, then replace
// non-overlapping matches left to right. First encountered pair wins ties.
function trainPairs(text) {
  let tokens = Array.from(text);
  const history = [];
  while (true) {
    const counts = new Map();
    for (let i=1; i<tokens.length; i++) {
      const pair = tokens.slice(i-1,i+1);
      const key = JSON.stringify(pair);
      if (!counts.has(key)) counts.set(key,{pair,n:0});
      counts.get(key).n++;
    }
    const candidates = [...counts.values()].sort((a,b)=>b.n-a.n);
    const matches = [];
    history.push({tokens,candidates,matches});
    if (!candidates.length || candidates[0].n<2) return history;
    const [a,b] = candidates[0].pair;
    const next = [];
    for (let i=0; i<tokens.length; i++) {
      if (tokens[i]===a && tokens[i+1]===b) {
        matches.push(i++);
        next.push(a+b);
      } else next.push(tokens[i]);
    }
    tokens = next;
  }
}

// A latin-1 string serves as a lossless byte key, never as displayed text.
let ranks;
function gptTokens(text) {
  if (!ranks) ranks = new Map(data.ranks.map((key,id)=>[atob(key),id]));
  const pattern = /'(?:[sdmt]|ll|ve|re)| ?\p{L}+| ?\p{N}+| ?[^\p{White_Space}\p{L}\p{N}]+|\p{White_Space}+(?!\P{White_Space})|\p{White_Space}/gu;
  const encoder = new TextEncoder();
  return (text.match(pattern)||[]).flatMap(piece => {
    const units = Array.from(encoder.encode(piece),b=>String.fromCharCode(b));
    while (units.length>1) {
      let best=Infinity, index=-1;
      for (let i=1;i<units.length;i++) {
        const rank=ranks.get(units[i-1]+units[i]);
        if (rank<best) { best=rank; index=i-1; }
      }
      if (index<0) break;
      units.splice(index,2,units[index]+units[index+1]);
    }
    return units.map(key=>({id:ranks.get(key), bytes:Uint8Array.from(key,c=>c.charCodeAt(0))}));
  });
}
