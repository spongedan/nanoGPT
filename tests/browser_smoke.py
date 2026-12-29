"""Optional offline DOM check with a locally installed Chromium browser."""
import json
import tiktoken
import subprocess
import sys
import tempfile
from pathlib import Path

page = Path(__file__).resolve().parents[1] / "lab/index.html"
check = """
<script>
function verify(ok) { if(!ok) throw Error('stage '+stage) }
function click(selector,n) { document.querySelectorAll(selector)[n].click() }
function fits() { verify(document.documentElement.scrollWidth <= innerWidth) }
try {
 fits()
 verify($('trace').textContent.includes('去重 · 4 種'))
 click('#backChar',0);verify(cursor===12)
 seek(1);verify($('trace').textContent.includes('= 0'))
 click('#addChar',0);track(0);verify($('trace').textContent.includes('= 1'))
 click('.tabs button',1);fits()
 click('#merge',0);verify(round===1 && trainPairs(draft)[1].tokens.length===9)
 click('.choices button',4);click('#merge',0);verify(trainPairs(draft)[1].tokens.length===3)
 click('.tabs button',2);fits()
 for (const [s,ids] of CASES) {
   $('text').value=s;encode()
   verify(JSON.stringify(gptTokens(s).map(t=>t.id))===JSON.stringify(ids))
   for(let i=0;i<3;i++){choose(i);fits()}
 }
 $('text').value='';encode();verify($('work').textContent.includes('請輸入'))
 $('text').value='你好'; encode(); verify($('work').textContent.includes('詞表沒有'))
 $('text').value='Hello'; encode(); verify($('encoded').textContent.includes('Hello'))
 for(let i=1;i<=7;i++){
   $('next').click()
   verify(stage===i && $('heading').textContent===titles[i])
   click('#settings button',1)
   if(i>=2 && i<=6) click('#settings button',5)
   if(i<=6) click('#panel .grid button',7)
   if(i===3) {click('#panel p button',1);verify(headIndex===1)}
   verify(batch===1 && (i===7 || pos===7) && (i<2 || frame===3))
   fits()
 }
 click('#panel button',2); click('#panel button',5); click('#panel button',6)
 verify(+temp===1.5 && topK===65 && document.querySelector('mark').textContent.length===2)
 click('#panel button',7)
 verify(document.querySelector('mark').textContent.length===0)
 $('next').click();verify(stage===0)
 document.body.removeAttribute('class'); document.body.textContent='LAB_OK'
} catch(e) {document.body.textContent='LAB_ERROR '+e.stack}
</script>
"""
enc = tiktoken.get_encoding("gpt2")
cases = ["Hello World", "banana banana", "你好，世界", "First Citizen:\n",
         "I'm ready!  123  ", "a   b", "👩🏽‍💻", "<script>&", "a"*96,
         "aaaaa", "é é", "a\t\n b", "🎵中文 ABC", "一二三四五六七八九十"]
check = check.replace("CASES", json.dumps([[s, enc.encode_ordinary(s)] for s in cases]).replace("<", r"\u003c"))
with tempfile.TemporaryDirectory() as tmp:
    test = Path(tmp) / 'check.html'
    test.write_text(page.read_text().replace('</html>', check + '</html>'))
    for width in (1200, 390):
        result = subprocess.run([sys.argv[1], '--headless', '--disable-background-networking',
                                 '--disable-sync', '--no-first-run', '--no-default-browser-check',
                                 '--user-data-dir=' + tmp + '/profile', f'--window-size={width},850',
                                 '--dump-dom', test.as_uri()], capture_output=True, text=True, timeout=25)
        if result.returncode or result.stdout.partition('<body>')[2].partition('</body>')[0].strip() != 'LAB_OK':
            sys.exit(result.stdout[-400:] + result.stderr[-350:])
        print(width, 'LAB_OK')
