// Animaciones de la pagina y cambio de version (No verificados / Verificados).
// Los datos en vivo (precios, descargas, novedades, contacto) van en app.js.
{
const BN=[["El Analista", "Lee el mercado", "Mira los precios de USDT en bolívares en vivo y te muestra cuánto deja cada estrategia.", ""], ["El Posicionador", "Cuida tu puesto", "Cambia el precio de tu anuncio en la página de Binance, desde una ventana de Chrome con tu sesión.", ""], ["El Vigilante", "Atiende la puerta", "Entra a cada orden de compra en la página de Binance y copia el banco, la cuenta y la cédula.", ""], ["El Pagador", "Hace la transferencia", "Paga tus compras por Banesco o Mercantil con el monto exacto y guarda el comprobante.", ""], ["El Mensajero", "Cierra la orden", "Sube el comprobante al chat y marca la orden como pagada.", ""], ["El Asistente", "Te mantiene al tanto", "Te manda por Telegram el comprobante de cada pago, y desde ahí también puedes ordenar uno.", ""]],BV=[["El Analista", "Lee el mercado", "Mira los precios de USDT en bolívares en vivo y te muestra cuánto deja cada estrategia.", ""], ["El Posicionador", "Cuida tu puesto", "Cambia el precio de tu anuncio por conexión directa con Binance, sin abrir la página.", ""], ["El Vigilante", "Atiende la puerta", "Recibe cada compra directo de Binance. Si al vendedor le faltan datos, se los pide por el chat.", ""], ["El Pagador", "Hace la transferencia", "Paga tus compras por Banesco o Mercantil con el monto exacto y guarda el comprobante.", ""], ["El Mensajero", "Atiende el chat", "Sube el comprobante, marca la orden como pagada y responde con los textos que tú configuras.", ""], ["El Asistente", "Atiende tus ventas", "Busca el pago del comprador en tu Banesco, te avisa por Telegram y desde ahí liberas.", ""], ["El Contador", "Lleva tus finanzas", "Cuenta cada ciclo, tu ganancia neta, tu spread y tu ROI, y te lo da en Excel.", "Solo en Verificados."]];let B=BN,i=3,N=6;
const quieto=matchMedia('(prefers-reduced-motion:reduce)').matches;
{const cv=document.getElementById('gui'),g=cv.getContext('2d');let W=0,H=0,vis=false,ult=0;
const pinta=t=>{t/=1000;const ac=getComputedStyle(document.documentElement).getPropertyValue('--ac');g.clearRect(0,0,W,H);g.lineWidth=.9;for(let k=0;k<22;k++){g.strokeStyle=k%2?'rgba(16,24,32,.2)':ac;g.beginPath();for(let x=0;x<W+10;x+=10){const y=H*.48+Math.sin(x*.0075+k*.29+t*.22)*H*.3*Math.cos(k*.143+t*.09)+Math.sin(x*.018-t*.15)*24;x?g.lineTo(x,y):g.moveTo(x,y)}g.stroke()}};
new ResizeObserver(()=>{const d=Math.min(devicePixelRatio||1,2);W=cv.clientWidth;H=cv.clientHeight;cv.width=W*d;cv.height=H*d;g.setTransform(d,0,0,d,0,0);pinta(performance.now())}).observe(cv);
let r=0;const v=t=>{if(!vis){r=0;return}if(t-ult>32){ult=t;pinta(t)}r=requestAnimationFrame(v)};
new IntersectionObserver(e=>{vis=e[0].isIntersecting;if(vis&&!r&&!quieto)r=requestAnimationFrame(v)}).observe(cv);
if(quieto)new MutationObserver(()=>pinta(0)).observe(document.documentElement,{attributeFilter:['data-ed']})}
const NS='http://www.w3.org/2000/svg',P=[[6,2,.24],[8,3,.2],[5,5,.26],[12,4,.17],[9,1,.24],[7,6,.21],[10,5,.2]];
document.querySelectorAll('.sel').forEach((s,j)=>{const i=j<6?j:j-6,v=s.querySelector('svg'),[n,m,q]=P[i];for(let k=0;k<14;k++){let d='';for(let a=0;a<=240;a++){const h=a/240*Math.PI*2,r=92*(.98-q+q*Math.sin(h*n+k*Math.PI/7)*Math.cos(h*m))*(k<4?.45:1);d+=(a?'L':'M')+(Math.cos(h)*r).toFixed(1)+' '+(Math.sin(h)*r).toFixed(1)}const p=document.createElementNS(NS,'path');p.setAttribute('d',d);p.setAttribute('pathLength',1);p.style.setProperty('--k',k);if(k<4)p.setAttribute('class','o');v.append(p)}});
const is=new IntersectionObserver(es=>{for(const e of es)if(e.isIntersecting){e.target.classList.add('dib');is.unobserve(e.target)}},{threshold:.25});if(!quieto)document.querySelectorAll('.sel').forEach(s=>is.observe(s));

let auto=!quieto;
const cs=[...document.querySelectorAll('.cuarto')].sort((a,b)=>a.dataset.i-b.dataset.i),fn=document.getElementById('fn'),fd=document.getElementById('fd');
function ver(k){i=(k+N)%N;cs.forEach((c,j)=>c.classList.toggle('on',j===i));fn.textContent=B[i][0];const b=document.createElement('b');b.textContent=B[i][1]+'. ';fd.replaceChildren(b,B[i][2])}
cs.forEach(c=>c.addEventListener('click',()=>{auto=false;if(+c.dataset.i===6&&N===6)ed(true);ver(+c.dataset.i,1)}));
document.getElementById('ant').onclick=()=>{auto=false;ver(i-1)};document.getElementById('sig').onclick=()=>{auto=false;ver(i+1)};
setInterval(()=>{if(auto&&!document.hidden)ver(i+1)},4500);
if(quieto)document.querySelector('.edif').pauseAnimations();
const d=document.getElementById('dia'),t=document.getElementById('inter');let tocado=false;function luz(v){d.classList.toggle('noche',v);t.setAttribute('aria-pressed',v);t.lastElementChild.textContent=v?'Bots trabajando':'Enciende los bots'}
t.onclick=()=>{tocado=true;luz(!d.classList.contains('noche'))};
const iod=new IntersectionObserver(e=>{if(e[0].isIntersecting){iod.disconnect();setTimeout(()=>{if(!tocado)luz(true)},1800)}},{threshold:.6});iod.observe(d);

const c=document.getElementById('cta');if(!quieto)document.querySelector('.pis').addEventListener('animationiteration',()=>{c.textContent=+c.textContent>=99?46:+c.textContent+1});
{const L=Object.fromEntries(['cn','cv','vn','vv'].map(x=>[x,document.getElementById('l'+x)])),T={c:document.getElementById('bc'),v:document.getElementById('bv')},H=document.querySelector('.hist');let k='c',e='n',p=0,solo=!quieto,vis=false,t;
const pon=(nk,np)=>{k=nk;p=np;const a=L[k+e],bs=a.querySelectorAll('.pasos button');for(const x in L)L[x].hidden=L[x]!==a;for(const x in T)T[x].setAttribute('aria-pressed',x===k);a.querySelector('.escena').dataset.p=p;bs.forEach((b,n)=>{b.classList.toggle('on',n===p);b.setAttribute('aria-current',n===p?'step':'false')});clearTimeout(t);H.classList.toggle('auto',solo&&vis);if(solo&&vis)t=setTimeout(()=>p<bs.length-1?pon(k,p+1):pon(k==='c'?'v':'c',0),3600)};
for(const x in T)T[x].onclick=()=>pon(x,0);for(const x in L)L[x].querySelectorAll('.pasos button').forEach((b,n)=>b.onclick=()=>{solo=false;pon(k,n)});
document.addEventListener('edicion',x=>{e=x.detail;pon(k,0)});
new IntersectionObserver(e=>{vis=e[0].isIntersecting;pon(k,p)},{threshold:.35}).observe(H);pon('c',0)}
{const F=document.getElementById('conf'),ol=document.getElementById('filas'),est=document.getElementById('est'),cap=document.getElementById('cap'),num=(n,d)=>n.toLocaleString('es-VE',{minimumFractionDigits:d,maximumFractionDigits:d,useGrouping:'always'});
const riv=[['cambios_ccs',1013.40],['rapidos24',1013.60],['usdt_zulia',1013.85],['ventas_ya',1014.10]].map(([n,p])=>({n,p,b:p})),yo={n:'Tu anuncio',p:0,yo:true},todos=[...riv,yo];
for(const a of todos){a.el=document.createElement('li');a.el.append(...['b','span','span'].map(x=>document.createElement(x)));if(a.yo)a.el.className='yo';ol.append(a.el)}
let g=-1;const pinta=()=>[...todos].sort((a,b)=>g*(b.p-a.p)).forEach((a,n)=>{a.el.style.transform=`translateY(${n*43}px)`;const[x,y,z]=a.el.children;x.textContent=n+1;y.textContent=a.n;z.textContent='Bs '+num(a.p,2)});
let meta=0,f=0,vis=false,t;const rep=()=>{riv.forEach((r,n)=>r.p=g<0?r.b:[1005.45,1005.25,1005,1004.75][n]);yo.p=riv[meta].p+g*.05;est.textContent='En su puesto';est.className='';pinta()};
const paso=()=>{clearTimeout(t);if(quieto||!vis)return;if(f===0){rep()}else if(f===1){riv[meta].p=yo.p+g*.05;est.textContent='Te bajaron del puesto';est.className='mal';pinta()}else{yo.p=riv[meta].p+g*.05;est.textContent='Recuperó su puesto';est.className='';pinta()}t=setTimeout(paso,[2200,1300,2600][f]);f=(f+1)%3};
const W={b:'busca lo que más deja sumando todos tus ciclos',r:'busca cerrar más ciclos, aunque cada uno deje un poco menos',g:'busca lo máximo en cada ciclo, aunque cierres menos'},Q={c:'entre el 2.º y el 4.º puesto',e:'entre el 1.º y el 3.º puesto',a:'en el 1.º puesto, o en el 2.º si el 1.º no conviene',x:'en el puesto que más conviene en cada lectura'},M={d:'Compra y vende a la vez',u:'Compra con todo tu capital y luego lo vende todo',c:'Solo compra',v:'Solo vende'},S={p:'pequeñas',m:'medianas',g:'grandes'};
const act=()=>{const d=Object.fromEntries(new FormData(F));meta={c:1,e:1,a:0,x:0}[d.pos];if(d.pos==='c')meta=2;g=d.modo==='c'?1:-1;document.getElementById('cual').textContent='Tu anuncio de '+(g>0?'compra':'venta');f=0;rep();
const o=[d.modo!=='v'&&'compras '+S[d.tc],d.modo!=='c'&&'ventas '+S[d.tv]].filter(Boolean).join(' y ');
document.getElementById('asi').textContent=`${M[d.modo]}, con ${o}, ${Q[d.pos]}. Tu estrategia ${W[d.ciclo]}. Si el mercado deja menos de ${num(+d.sp,1)} %, apaga el anuncio y lo enciende cuando mejora.`;
document.getElementById('capn').textContent=num(+cap.value,0)+' USDT';const u=cap.value*d.sp/100;document.getElementById('gn').textContent=num(u,u%1?1:0)+' USDT';paso()};
F.oninput=act;cap.oninput=act;F.onsubmit=e=>e.preventDefault();act();new IntersectionObserver(e=>{vis=e[0].isIntersecting;vis?paso():clearTimeout(t)},{threshold:.3}).observe(ol)}

const $=q=>document.getElementById(q);
function ed(v){document.documentElement.dataset.ed=v?'v':'n';B=v?BV:BN;N=v?7:6;document.querySelectorAll('[data-v]').forEach(b=>b.setAttribute('aria-pressed',(b.dataset.v==='1')===v));document.dispatchEvent(new CustomEvent('edicion',{detail:v?'v':'n'}));
$('t1').textContent=(v?'Siete':'Seis')+' bots atienden tu P2P';
$('t2').textContent=v?'Los bots de P2P AutoPay se conectan directo con Binance: pagan tus compras, buscan en Banesco el pago de tus ventas y llevan tus finanzas.':'Los bots de P2P AutoPay pagan tus compras de Binance P2P por Banesco o Mercantil, cuidan tus anuncios y te avisan por Telegram.';
document.getElementById('solicitud-plan').value=v?'verificados':'ilimitada';ver(v?6:3)}
document.querySelectorAll('button[data-v]').forEach(b=>b.onclick=()=>ed(b.dataset.v==='1'));
{const f=document.querySelector('.flota'),ve=new Set();const o=new IntersectionObserver(es=>{for(const e of es)e.isIntersecting?ve.add(e.target):ve.delete(e.target);f.classList.toggle('oculta',ve.size>0)});for(const q of ['#servicio','#licencias','footer'])o.observe(document.querySelector(q))}
if(location.hash==='#verificados')ed(true);
}
