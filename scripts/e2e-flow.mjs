import puppeteer from 'puppeteer-core';
import http from 'node:http'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
// E2E del flujo completo: Chrome headless con la extensión de dist/, oferta servida en localhost
// y respuestas de la API de Claude simuladas. `node scripts/e2e-flow.mjs real` llama a la API de verdad
// con una key falsa (debe mostrar el error de API key). Perfil de Chrome, descargas y capturas van a un
// directorio temporal nuevo en cada ejecución.
const P=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const D=fs.mkdtempSync(path.join(os.tmpdir(),'cv-tailor-e2e-')); fs.mkdirSync(D+'/dl');
const CHROME=process.env.CHROME_PATH??'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
fs.mkdirSync(D+'/chrome/Default',{recursive:true});
fs.writeFileSync(D+'/chrome/Default/Preferences',JSON.stringify({download:{default_directory:D+'/dl',prompt_for_download:false}}));
console.log('artefactos en',D);
const html=`<!doctype html><title>Senior Mobile Engineer</title><nav>Menu Careers</nav><main><h1>Senior Mobile Engineer</h1><p>Globant Labs is looking for a mobile engineer to build our booking apps with a small team of experienced people.</p><h2>Requirements</h2><ul><li>React-Native</li><li>TS</li><li>Redux Toolkit</li><li>Kotlin</li></ul><h2>Nice to have</h2><ul><li>Docker</li><li>GraphQL</li></ul></main><footer>Cookies</footer>`;
const srv=http.createServer((q,r)=>{r.setHeader('content-type','text/html');r.end(html)}).listen(0); const port=srv.address().port;
const reply=(o)=>({id:'msg_1',type:'message',role:'assistant',model:'claude-opus-5-5',stop_reason:'end_turn',stop_sequence:null,usage:{input_tokens:1,output_tokens:1},content:[{type:'text',text:JSON.stringify(o)}]});
const posting={title:'Senior Mobile Engineer',company:'Globant Labs',seniority:null,language:'en',remote:null,requirements:[['React-Native','must'],['TS','must'],['Redux Toolkit','must'],['Kotlin','must'],['Docker','nice'],['GraphQL','nice']].map(([term,priority])=>({term,priority}))};
const draft={headline:'Senior React-Native Developer',summary:'Frontend developer focused on React and React-Native. I aim for simple, well-tested code.',experiences:[{experienceId:'acme',bullets:[{sourceId:'acme-1',text:'Built booking flows in React and TS'},{sourceId:'acme-2',text:'Automated CI/CD with GitHub Actions and Kotlin'}]},{experienceId:'globex',bullets:[{sourceId:'globex-1',text:'Developed React-Native apps with Redux Toolkit (RTK)'}]}]};
const b=await puppeteer.launch({executablePath:CHROME,headless:true,pipe:true,enableExtensions:[P+'/dist'],userDataDir:D+'/chrome',args:['--no-first-run']});
const real=process.argv[2]==='real';
try{
  const tab=await b.newPage(); await tab.goto(`http://127.0.0.1:${port}/job`);
  let ext; for(let i=0;i<50&&!ext;i++){ext=[...(await b.extensions()).values()][0]; await new Promise(r=>setTimeout(r,100));}
  await ext.triggerAction(tab);
  const t=await b.waitForTarget(t=>t.url().includes('sidepanel/index.html'),{timeout:10000}); console.log('panel abierto por el icono; tipo',t.type());
  const p=await t.asPage();
  p.on('console',m=>console.log('console:',m.type(),m.text())); p.on('pageerror',e=>console.log('pageerror:',e.message));
  const cdp=await p.createCDPSession(); await cdp.send('Emulation.setDeviceMetricsOverride',{width:380,height:700,deviceScaleFactor:1,mobile:false});
  const text=()=>p.evaluate(()=>document.body.innerText.replace(/\n+/g,' | '));
  const click=n=>p.evaluate(n=>{const x=[...document.querySelectorAll('button')].find(x=>(x.ariaLabel??x.innerText)===n); if(!x) throw Error('no button '+n); x.click()},n);
  const wait=s=>p.waitForFunction(s=>document.body.innerText.includes(s),{timeout:30000},s);
  await p.evaluate(async prof=>chrome.storage.local.set({profile:prof,apiKey:'sk-ant-fake',llmEngine:'api'}),JSON.parse(fs.readFileSync(P+'/profile.example.json')));
  let n=0;
  if(!real){ await p.setRequestInterception(true); p.on('request',r=>{ if(!r.url().startsWith('https://api.anthropic.com')) return r.continue();
    const cors={'access-control-allow-origin':'*','access-control-allow-headers':'*'};
    if(r.method()==='OPTIONS') return r.respond({status:204,headers:cors});
    const body=r.postData()??''; n++; console.log('LLM',n,'texto de la oferta:',body.includes('booking apps'),'nav:',body.includes('Menu Careers'),'email:',body.includes('ada@example.com'));
    r.respond({status:200,headers:cors,contentType:'application/json',body:JSON.stringify(reply(body.includes('experienceId')?draft:posting))}); }); }
  await p.waitForSelector('button.primary'); await p.screenshot({path:D+'/f0.png'});
  await click('Analizar oferta');
  if(real){ await p.waitForSelector('[role=alert]',{timeout:60000}); console.log(await text()); }
  else {
    await wait('Generar CV'); console.log('1',await text()); await p.screenshot({path:D+'/f1.png',fullPage:true});
    await click('Generar CV'); await wait('Score ATS'); console.log('2',await text());
    await p.focus('#cv-headline'); await p.keyboard.press('End'); await p.keyboard.type(' Editado'); await wait('anterior a tus cambios');
    const h=await p.evaluate(()=>document.documentElement.scrollHeight); await cdp.send('Emulation.setDeviceMetricsOverride',{width:380,height:h,deviceScaleFactor:1,mobile:false}); await p.screenshot({path:D+'/f2.png'});
    await click('Descargar PDF'); await wait('CV descargado'); await new Promise(r=>setTimeout(r,1500));
    console.log('3',(await text()).slice(-250)); const dl=fs.readdirSync(D+'/dl'); console.log('descargas',dl); if(!dl.some(f=>f.endsWith('.pdf'))) throw Error('no se descargó el PDF en '+D+'/dl');
    console.log('historial',await p.evaluate(async()=>Object.entries(await chrome.storage.local.get(null)).filter(([k])=>k.startsWith('application')).map(([k,v])=>k+' '+v.cv.headline)));
  }
} catch(e){console.log('FALLO',e.message); process.exitCode=1} finally {await b.close(); srv.close();}
