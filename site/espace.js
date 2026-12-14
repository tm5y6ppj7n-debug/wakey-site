/* Wakey : l'espace.
 * - Accueil : un voyage. Le défilement fait avancer une caméra 3D dans le système Wakey ; chaque partie du site est une escale
 *   (<section data-stop="Nom" data-body="savoir">) devant un astre : planètes, station, soleil Wakey, nébuleuse, amas, trou noir.
 *   « Maintenir pour décoller » lance le saut en hyperespace. Quand on défile vite, les étoiles s'étirent (warp).
 * - Toutes les autres pages : le même ciel étoilé, qui glisse doucement avec la lecture.
 * Rendu : le fond (galaxie, nébuleuses, astres, trou noir) en demi-résolution dans une texture, puis les étoiles en vraie 3D
 * par-dessus, à pleine résolution. Sans WebGL, le ciel de secours en CSS reste affiché. « Réduire les animations » : rien ne
 * bouge tout seul, la caméra suit seulement le défilement, sans warp. Le son est synthétisé (aucun fichier) et coupé par défaut. */
/* ---------- Entrée et passage d'une page à l'autre ----------
 * Chaque page arrive en sortant de l'hyperespace : les étoiles freinent, le contenu se pose (CSS : html.arrive).
 * Un lien vers une autre page du site : le contenu file vers toi, les étoiles s'étirent, un éclair, et la page suivante
 * arrive à son tour en pleine vitesse (html.arrive.jump). Rien de tout ça avec « réduire les animations ». */
window.WAKEY_WARP = (function () {
  "use strict";
  const html = document.documentElement;
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const api = { boost: null, out: false, jump: false };
  let jumped = false;
  try { jumped = sessionStorage.getItem("wakey-saut") === "1"; sessionStorage.removeItem("wakey-saut"); } catch (e) { /* stockage indisponible */ }
  api.jump = jumped;
  if (reduced) return api;
  const flash = document.createElement("div");
  flash.className = "warp-flash"; flash.setAttribute("aria-hidden", "true");
  document.body.append(flash);
  html.classList.add("arrive"); if (jumped) html.classList.add("jump");
  setTimeout(() => html.classList.remove("arrive", "jump"), jumped ? 2200 : 1700);
  const FILE = /\.(exe|apk|ipa|jar|mcpack|zip|pdf|png|jpe?g|webp|svg|txt|json|xml|mp4|woff2?)$/i;
  function internal(a, e) {
    if (!a || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return null;
    if ((a.target && a.target !== "_self") || a.hasAttribute("download") || a.hasAttribute("data-invite")) return null;
    let u; try { u = new URL(a.href, location.href); } catch (err) { return null; }
    if (u.origin !== location.origin || !/^https?:$/.test(u.protocol) || FILE.test(u.pathname)) return null;
    if (u.pathname === location.pathname && u.search === location.search) return null;   // une ancre de la même page
    return u;
  }
  document.addEventListener("click", e => {
    const a = e.target.closest && e.target.closest("a[href]");
    const u = internal(a, e); if (!u || api.out) return;
    e.preventDefault();
    api.out = true; html.classList.remove("arrive", "jump"); html.classList.add("leaving");
    if (api.boost) api.boost(true);
    try { sessionStorage.setItem("wakey-saut", "1"); } catch (err) { /* tant pis : arrivée normale */ }
    setTimeout(() => { location.href = u.href; }, 720);
  });
  // la page suivante se charge pendant qu'on survole le lien
  const seen = new Set();
  document.addEventListener("pointerover", e => {
    const a = e.target.closest && e.target.closest("a[href]"); if (!a) return;
    const u = internal(a, { button: 0 }); if (!u) return;
    const k = u.origin + u.pathname; if (seen.has(k) || seen.size > 20) return; seen.add(k);
    const l = document.createElement("link"); l.rel = "prefetch"; l.href = k; document.head.append(l);
  }, { passive: true });
  // retour arrière depuis le cache : la page doit réapparaître telle quelle
  addEventListener("pageshow", e => { if (e.persisted) { api.out = false; html.classList.remove("leaving"); if (api.boost) api.boost(false); } });
  return api;
})();

(function () {
  "use strict";
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const REDUCED = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const FINE = matchMedia("(hover: hover) and (pointer: fine)").matches;
  const HOME = document.body.classList.contains("home");
  const LOW = innerWidth < 760 || (navigator.hardwareConcurrency || 8) <= 4;
  const WARP = window.WAKEY_WARP || { jump: false };
  const store = { get: k => { try { return localStorage.getItem(k); } catch (e) { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* stockage indisponible */ } } };

  /* ---------- petits calculs 3D ---------- */
  const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const norm = a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const smooth = t => t * t * (3 - 2 * t);
  /* Catmull-Rom : un trajet sans à-coups entre les escales */
  const cr = (p0, p1, p2, p3, t) => { const t2 = t * t, t3 = t2 * t; return p1.map((_, i) => 0.5 * (2 * p1[i] + (-p0[i] + p2[i]) * t + (2 * p0[i] - 5 * p1[i] + 4 * p2[i] - p3[i]) * t2 + (-p0[i] + 3 * p1[i] - 3 * p2[i] + p3[i]) * t3)); };

  /* ---------- le système Wakey : les astres (position, rayon, type, couleurs) ----------
   * types : 0 géante gazeuse, 1 planète à anneaux, 2 étoile, 3 trou noir, 4 lune de glace, 5 nébuleuse, 6 lune rocheuse */
  const C = h => [parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255];
  const SUN = [260, 60, -980];                                     // le soleil Wakey éclaire tout le système
  /* f : la lumière d'appoint (une lumière de face, pour que chaque escale montre son astre éclairé) */
  const BODIES = {
    berceau: { p: [42.9, -59.7, -44.7], r: 70, type: 6, c1: C("#6a3cff"), c2: C("#ff6fb5"), a: 0, f: 0 },     // la planète de départ : le soleil se lève derrière elle, comme sur le logo
    relais: { p: [-40, 6, -110], r: 14, type: 0, c1: C("#2f5bff"), c2: C("#a8e2ff"), a: 0.35, f: 1 },
    satellites: { p: [30, 16, -205], r: 6, type: 6, c1: C("#59c8ff"), c2: C("#e8f6ff"), a: 0, f: 1 },
    savoir: { p: [40, -8, -330], r: 17, type: 1, c1: C("#ffb07a"), c2: C("#ff5a7a"), a: 0.42, f: 1 },
    station: { p: [-34, 14, -470], r: 10, type: 6, c1: C("#7c5cff"), c2: C("#d8c8ff"), a: 0, f: 0.7 },
    navette: { p: [-34, 14, -470], r: 2.2, type: 4, c1: C("#ffd58a"), c2: C("#ffffff"), a: 0, f: 1 },   // tourne autour de la station
    soleil: { p: SUN, r: 70, type: 2, c1: C("#ffb224"), c2: C("#ff6a1a"), a: 0, f: 0 },
    lune: { p: [-38, 10, -770], r: 7, type: 6, c1: C("#4fb0ff"), c2: C("#f0f8ff"), a: 0, f: 1 },
    nebuleuse: { p: [0, 0, -930], r: 90, type: 5, c1: C("#ff3dcb"), c2: C("#3de0ff"), a: 0, f: 0 },
    amas: { p: [-40, -20, -1080], r: 26, type: 7, c1: C("#ffe2b8"), c2: C("#ffffff"), a: 0, f: 0 },
    coffre: { p: [34, 6, -1190], r: 9, type: 4, c1: C("#bfe8ff"), c2: C("#ffffff"), a: 0, f: 1 },
    horizon: { p: [0, 0, -1400], r: 16, type: 3, c1: C("#ffc94a"), c2: C("#c62bff"), a: 0.22, f: 0 },
  };

  /* où se place la caméra devant chaque astre : l'astre à droite de l'écran, le texte à gauche */
  /* en portrait (téléphone), le texte prend toute la largeur : l'astre passe au centre, dans la moitié haute, et un peu plus loin */
  let ASPECT = innerWidth / Math.max(1, innerHeight);
  function viewOf(key) {
    const v = viewLand(key);
    if (ASPECT >= 0.95 || !key) return v;
    const c = key === "anneau" ? BODIES.savoir.p : key === "fond" ? BODIES.horizon.p : BODIES[key].p;
    const d = Math.hypot(...sub(v.p, c));
    const l = add(add(v.l, mul(sub(c, v.l), 0.85)), [0, -d * 0.2, 0]);
    return { p: add(c, mul(sub(v.p, c), 1.3)), l };
  }
  function viewLand(key) {
    const b = BODIES[key];
    if (key === "anneau") { const v = BODIES.savoir; return { p: add(v.p, [-52, 7, 26]), l: add(v.p, [-14, -3, 0]) }; }
    if (key === "fond") { const h = BODIES.horizon.p; return { p: add(h, [-34, 9, 62]), l: add(h, [-30, -2, 0]) }; }
    if (!b) return { p: [0, 4, 140], l: [-404, 272, -998] };           // le départ : au-dessus de l'horizon, face au soleil Wakey
    if (key === "nebuleuse") return { p: add(b.p, [0, 6, 70]), l: add(b.p, [-30, 0, -40]) };
    if (key === "amas") return { p: add(b.p, [10, 6, 60]), l: add(b.p, [-12, 0, 0]) };
    if (key === "soleil") return { p: add(b.p, [-260, -40, 330]), l: add(b.p, [-150, -30, 0]) };
    if (key === "horizon") return { p: add(b.p, [-14, 10, 95]), l: add(b.p, [-16, 0, 0]) };
    const r = b.r;
    return { p: add(b.p, [-r * 1.5, r * 0.35, r * 3.3]), l: add(b.p, [-r * 1.3, 0, 0]) };
  }

  /* ---------- WebGL ---------- */
  const cv = $("#sky"); if (!cv) return;
  let gl = null;
  try { gl = cv.getContext("webgl", { alpha: false, antialias: false, depth: false, stencil: false, premultipliedAlpha: false, powerPreference: HOME ? "high-performance" : "low-power" }); } catch (e) { gl = null; }
  if (!gl) { cv.remove(); return; }
  const hp = gl.getShaderPrecisionFormat && gl.getShaderPrecisionFormat(gl.FRAGMENT_SHADER, gl.HIGH_FLOAT).precision > 0 ? "highp" : "mediump";

  const BG = `precision ${hp} float;
uniform vec2 uRes;uniform float uTime,uWarp,uVeil,uVeilC,uVeilW,uTanF,uN;
uniform vec3 uCam,uRight,uUp,uFwd,uSun;
uniform vec4 uB[12];uniform vec4 uT[12];uniform vec3 uC1[12];uniform vec3 uC2[12];
float h1(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float n3(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);
  return mix(mix(mix(h1(i),h1(i+vec3(1.,0.,0.)),f.x),mix(h1(i+vec3(0.,1.,0.)),h1(i+vec3(1.,1.,0.)),f.x),f.y),
             mix(mix(h1(i+vec3(0.,0.,1.)),h1(i+vec3(1.,0.,1.)),f.x),mix(h1(i+vec3(0.,1.,1.)),h1(i+vec3(1.,1.,1.)),f.x),f.y),f.z);}
float fbm(vec3 p){float v=0.,a=.5;for(int i=0;i<4;i++){v+=a*n3(p);p=p*2.07+vec3(1.7,9.2,3.1);a*=.5;}return v;}
float fbm2(vec3 p){return .667*n3(p)+.333*n3(p*2.07+vec3(1.7,9.2,3.1));}
float ridge(vec3 p){return 1.-abs(fbm(p)*2.-1.);}
/* des étoiles fines, en grille sur la sphère du ciel */
vec3 dust(vec3 d,float sc,float th){vec3 s=d*sc;vec3 c=floor(s);float hs=h1(c);
  vec3 o=vec3(h1(c+3.1),h1(c+7.7),h1(c+1.3))-.5;float r=length(fract(s)-.5-o*.6);
  return mix(vec3(.72,.82,1.),vec3(1.,.86,.7),h1(c+9.))*step(th,hs)*smoothstep(.22,0.,r)*(.55+.45*sin(uTime*1.3+hs*90.));}
/* le ciel lointain : la Voie lactée et ses nuages sombres, des filaments de nébuleuse, une galaxie spirale */
vec3 space(vec3 d){
  vec3 N=normalize(vec3(.32,1.,.25));
  float lat=dot(d,N);
  float band=exp(-lat*lat*16.);
  float lane=smoothstep(.45,.7,fbm(d*4.3+2.))*exp(-lat*lat*60.);
  vec3 col=vec3(.004,.003,.014);
  col+=mix(vec3(.16,.09,.34),vec3(.55,.34,.3),fbm2(d*6.))*band*(.18+.25*fbm(d*7.))*(1.-.85*lane);
  float m=smoothstep(.42,.78,fbm(d*1.6+7.3));
  float f=pow(ridge(d*2.4+1.3),7.);
  col+=mix(vec3(.75,.12,.62),vec3(.15,.55,.95),smoothstep(.3,.7,fbm2(d*1.2-4.)))*(f*.9+.12*fbm(d*3.1))*m*.65;
  vec3 g=normalize(vec3(.62,.24,-1.));float gd=dot(d,g);
  if(gd>.96){vec3 gx=normalize(cross(g,vec3(0.,1.,0.)));vec3 gy=cross(gx,g);
    vec2 q=vec2(dot(d,gx),dot(d,gy))/.075;q=mat2(.86,.5,-.5,.86)*q;q.y*=2.1;float r=length(q),a=atan(q.y,q.x);
    float arms=pow(.5+.5*cos(2.*a-7.*log(r+.05)+uTime*.02),2.);
    col+=mix(vec3(1.,.85,.66),vec3(.6,.5,1.),smoothstep(.0,.7,r))*exp(-r*2.4)*(.3+1.2*arms*smoothstep(.0,.3,r))*1.2;}
  col+=dust(d,300.,.985)*.9+dust(d,140.,.994)*1.1+dust(d,520.,.96)*band*.6;
  return col;}
float sph(vec3 ro,vec3 rd,vec3 c,float r){vec3 oc=ro-c;float b=dot(oc,rd);float h=b*b-dot(oc,oc)+r*r;if(h<0.)return -1.;return -b-sqrt(h);}
void main(){
  vec2 uv=(gl_FragCoord.xy-.5*uRes)/uRes.y;
  vec3 d=normalize(uFwd+(uRight*uv.x+uUp*uv.y)*2.*uTanF);
  /* 1. le corps le plus proche que le regard touche (planètes, lunes, étoile, horizon du trou noir) */
  float tB=1e9,hD=0.,hTc=1.;vec4 hB=vec4(0.);vec4 hT=vec4(-1.);vec3 hC1=vec3(0.),hC2=vec3(0.);
  for(int i=0;i<12;i++){if(float(i)>=uN)break;
    vec4 t=uT[i];if(t.x>4.5&&t.x<5.5||t.x>6.5)continue;
    float tt=sph(uCam,d,uB[i].xyz,uB[i].w);
    if(tt>0.&&tt<tB){tB=tt;hB=uB[i];hT=t;hC1=uC1[i];hC2=uC2[i];vec3 v=uB[i].xyz-uCam;hTc=dot(v,d);hD=length(v-d*hTc);}}
  /* 2. ce qui se voit autour : halos, couronne, anneaux, nébuleuse, disque d'accrétion, et la lumière tordue par le trou noir */
  vec3 dl=d;vec3 add=vec3(0.);vec4 front=vec4(0.);float frontT=1e9;
  for(int i=0;i<12;i++){if(float(i)>=uN)break;
    vec4 b=uB[i];vec4 t=uT[i];vec3 v=b.xyz-uCam;float tc=dot(v,d);vec3 pc=v-d*tc;float dist=length(pc);
    vec3 Ls=normalize(uSun-b.xyz);
    if(t.x>2.5&&t.x<3.5){
      float far=smoothstep(560.,220.,tc);
      if(tc>0.&&tB>=tc-b.w*1.1){
        vec3 perp=pc/max(dist,1e-4);
        dl=normalize(d+perp*min(b.w*b.w*2.2/(dist*dist+.01),1.2)*step(b.w,dist)*far);
        add+=vec3(1.,.8,.55)*(exp(-abs(dist-b.w*1.5)/(b.w*.06))*.6+exp(-max(dist-b.w,0.)/(b.w*.05))*.45)*step(b.w,dist)*far;
      }
      vec3 nd=normalize(vec3(.12,1.,t.y));vec3 ax=normalize(cross(nd,vec3(0.,0.,1.)));vec3 ay=cross(nd,ax);
      for(int k=0;k<2;k++){
        vec3 rd=k==0?d:dl;vec3 ro=k==0?uCam:uCam+d*max(tc,0.);
        float den=dot(rd,nd);if(abs(den)<1e-4)continue;
        float tt=dot(b.xyz-ro,nd)/den;if(tt<=0.)continue;
        if(k==0&&tt>tB)continue;
        vec3 p=ro+rd*tt-b.xyz;float r=length(p)/b.w;
        if(r>1.6&&r<5.4){
          float x=(r-1.6)/3.8;float ang=atan(dot(p,ay),dot(p,ax));
          float sw=fbm2(vec3(r*2.2,ang*2.-uTime*1.4/r,0.))*.7+.3;
          float dop=1.+.7*sin(ang+.5);
          vec3 dc=mix(mix(vec3(1.,.96,.85),uC1[i],smoothstep(.0,.3,x)),uC2[i],smoothstep(.35,1.,x));
          float a=(1.-smoothstep(.6,1.,x))*smoothstep(.0,.03,x)*sw*(k==0?1.:.6);
          if(k==0&&tt<frontT){frontT=tt;}
          add+=dc*a*dop*1.3*far;
        }}
      continue;}
    if(t.x>4.5&&t.x<5.5){
      float c0=dot(uCam-b.xyz,uCam-b.xyz)-b.w*b.w;float bb=dot(uCam-b.xyz,d);float hh=bb*bb-c0;
      if(hh>0.){float t0=max(-bb-sqrt(hh),0.),t1=min(-bb+sqrt(hh),tB);
        if(t1>t0){float stp=(t1-t0)/10.;float tr=1.;vec3 acc=vec3(0.);
          for(int k=0;k<10;k++){vec3 q=(uCam+d*(t0+stp*(float(k)+.5))-b.xyz)/b.w;
            float fall=1.-smoothstep(.3,1.,length(q));
            float den=(smoothstep(.42,.8,fbm(q*2.2+vec3(0.,uTime*.008,0.)))*.8+pow(ridge(q*3.+4.),6.)*.9)*fall;
            float lane=smoothstep(.55,.75,fbm2(q*4.6+1.));
            vec3 nc=mix(uC1[i],uC2[i],smoothstep(.35,.65,fbm2(q*2.6+5.)));
            nc=mix(nc,vec3(1.,.93,.85),exp(-dot(q,q)*9.)*.8)*(1.-.75*lane);
            acc+=nc*den*tr*stp/b.w*3.;tr*=1.-min(den*lane*stp/b.w*2.2,1.);}
          add+=acc*smoothstep(760.,240.,length(b.xyz-uCam));}}
      continue;}
    if(tc<=0.)continue;
    bool vis=tB>=tc-b.w*1.02;
    if(t.x>6.5){if(vis)add+=uC1[i]*(exp(-dist/(b.w*.16))*.9+exp(-dist/(b.w*.7))*.22);continue;}   /* amas d'étoiles : un cœur qui brille */
    if(t.x>1.5&&t.x<2.5){
      if(vis)add+=uC1[i]*(exp(-max(dist-b.w,0.)/(b.w*.16))*1.5+exp(-max(dist-b.w,0.)/(b.w*1.1))*.28)*step(b.w*.999,dist);
      continue;}
    if(t.x<1.5||t.x>5.5){
      /* l'atmosphère : un liseré qui s'allume du côté du soleil (le lever de soleil du logo) */
      if(dist>b.w&&vis){float rim=pow(max(dot(-pc/dist,Ls),0.),3.)+1.6*pow(max(dot(d,Ls),0.),6.);
        float pw=tc*2.*uTanF/uRes.y;
        add+=uC2[i]*exp(-(dist-b.w)/max(b.w*.05,pw*2.))*(.08+.9*rim);}
    }
    if(t.x>.5&&t.x<1.5){
      vec3 nr=normalize(vec3(sin(t.y)*.55,1.,.32));
      float den=dot(d,nr);
      if(abs(den)>1e-4){float tt=dot(b.xyz-uCam,nr)/den;
        if(tt>0.&&tt<frontT&&tt<tB){vec3 p=uCam+d*tt-b.xyz;float r=length(p)/b.w;
          if(r>1.35&&r<2.5){
            float bands=.55+.45*sin(r*48.)*sin(r*17.+1.);
            float a=smoothstep(1.35,1.42,r)*(1.-smoothstep(2.35,2.5,r))*(.3+.7*bands)*(1.-.8*smoothstep(1.86,1.9,r)*(1.-smoothstep(1.96,2.,r)));
            float sh=sph(b.xyz+p,Ls,b.xyz,b.w)>0.?.25:1.;
            vec3 rc=mix(uC2[i],uC1[i]*1.2,smoothstep(1.4,2.4,r))*(.45+.55*abs(dot(Ls,nr)))*sh;
            front=vec4(rc,a*.92);frontT=tt;}}}}
  }
  vec3 col=space(dl);
  if(hT.x>-.5){
    vec3 p=uCam+d*tB;vec3 n=normalize(p-hB.xyz);vec3 Ls=normalize(uSun-hB.xyz);
    vec3 L=normalize(Ls+hT.z*vec3(.5,.55,1.6));
    float mu=max(dot(n,-d),0.);
    float lit=smoothstep(-.08,.6,dot(n,L));
    vec3 s;
    if(hT.x>1.5&&hT.x<2.5){
      float g=fbm(n*14.+vec3(uTime*.05));float g2=fbm2(n*46.-uTime*.08);
      s=mix(hC2,mix(hC1,vec3(1.,.93,.75),.45),smoothstep(.2,.7,g*.7+g2*.3))*1.7*(.5+.5*pow(mu,.35))+vec3(1.,.95,.82)*pow(mu,3.)*.8;
    }else if(hT.x>2.5&&hT.x<3.5){s=vec3(0.);
    }else if(hT.x>3.5&&hT.x<4.5){
      float cr=abs(fbm(n*5.)*2.-1.);float cr2=abs(fbm2(n*14.+3.)*2.-1.);
      s=mix(hC1*.7,hC2,smoothstep(.07,.0,cr)*.8+smoothstep(.04,.0,cr2)*.5)*(.06+.94*lit)+vec3(.75,.92,1.)*pow(max(dot(reflect(-L,n),-d),0.),30.)*lit*.8;
    }else if(hT.x>5.5){
      float g=fbm(n*3.6+2.);float mare=smoothstep(.5,.68,fbm(n*2.2+7.));float fine=fbm2(n*16.);
      s=mix(hC1*.35,hC2*.78,g*.7+fine*.3)*(1.-mare*.45)*(.04+.96*lit);
      float city=pow(fbm2(vec3(n.x*38.,n.y*70.,n.z*38.)),4.)*smoothstep(.5,.0,abs(n.y))*smoothstep(.6,.85,fbm(n*4.));
      s+=vec3(1.,.72,.4)*city*(1.-smoothstep(-.2,.15,dot(n,L)))*3.;
    }else{
      vec3 ax=normalize(vec3(sin(hT.y),cos(hT.y),.15));
      float lat=dot(n,ax);
      float w=fbm(vec3(n*3.)+vec3(0.,0.,uTime*.01));
      float l2=lat+.07*(w-.5)+.025*sin(lat*40.+w*8.);
      float bands=.5+.5*sin(l2*26.)*cos(l2*11.+1.3);
      vec3 base=mix(hC1,hC2,bands);
      base=mix(base,hC1*.55,smoothstep(.55,.85,fbm2(n*7.+w))*.5);
      s=base*(.035+.965*lit);
    }
    if(!(hT.x>1.5&&hT.x<3.5)){
      s*=.6+.4*pow(mu,.5);
      s+=hC2*pow(1.-mu,3.)*(.25+1.4*smoothstep(-.1,.6,dot(n,Ls)))*.7;
    }
    col=mix(col,s,clamp((hB.w-hD)/(hTc*2.*uTanF/uRes.y)+.5,0.,1.));   /* bord adouci (le fond est en basse résolution) */
  }
  if(front.w>0.)col=mix(col,front.rgb,front.w);
  col+=add;
  /* saut en hyperespace : un tunnel de lumière */
  float rr=length(uv);float an=atan(uv.y,uv.x);
  float tun=pow(.5+.5*sin(an*70.+h1(vec3(floor(an*11.),0.,0.))*40.-uTime*30.),22.)*smoothstep(.06,.9,rr);
  col+=mix(vec3(.5,.75,1.),vec3(1.,.55,.95),rr)*tun*uWarp*uWarp*1.3+vec3(.6,.8,1.)*exp(-rr*rr*10.)*uWarp*uWarp*.7;
  vec2 sc=gl_FragCoord.xy/uRes;
  col*=1.-uVeil*.55*smoothstep(uVeilW,0.,sc.x);
  col*=1.-uVeilC*.45*exp(-pow((sc.x-.5)*2.6,2.)-pow((sc.y-.45)*2.,2.));
  col*=.75+.25*smoothstep(1.3,.25,length(sc-.5));
  col=1.-exp(-col*1.5);
  col=pow(col,vec3(.96,1.,1.03));
  col+=(h1(vec3(gl_FragCoord.xy,fract(uTime)))-.5)/200.;
  gl_FragColor=vec4(col,1.);}`;

  const VS_QUAD = "attribute vec2 p;varying vec2 v;void main(){v=p*.5+.5;gl_Position=vec4(p,0.,1.);}";
  /* agrandissement bicubique (B-spline en 4 lectures bilinéaires) : pas d'escaliers sur le bord des planètes */
  const FS_BLIT = `precision mediump float;varying vec2 v;uniform sampler2D t;uniform vec2 uTex;
void main(){vec2 st=v*uTex-.5;vec2 i=floor(st),f=st-i;
  vec2 w0=(1.-f)*(1.-f)*(1.-f)/6.,w1=(4.-6.*f*f+3.*f*f*f)/6.,w2=(1.+3.*f+3.*f*f-3.*f*f*f)/6.,w3=f*f*f/6.;
  vec2 g0=w0+w1,g1=w2+w3,h0=(w1/g0-1.+i+.5)/uTex,h1=(w3/g1+1.+i+.5)/uTex;
  gl_FragColor=g0.y*(g0.x*texture2D(t,vec2(h0.x,h0.y))+g1.x*texture2D(t,vec2(h1.x,h0.y)))+g1.y*(g0.x*texture2D(t,vec2(h0.x,h1.y))+g1.x*texture2D(t,vec2(h1.x,h1.y)));}`;
  /* les étoiles en 3D : des points (et, en vitesse, des traits) */
  const VS_STAR = `attribute vec4 a;attribute float e;uniform mat4 uVP;uniform vec3 uCamP,uStreak;uniform float uPx,uTime,uWarp;varying vec3 vc;varying float va;
void main(){vec3 p=a.xyz+uStreak*e;vec4 c=uVP*vec4(p,1.);gl_Position=c;
  float dist=max(length(a.xyz-uCamP),.5);float s=fract(a.w*7.13);
  gl_PointSize=clamp((1.2+2.6*s*s)*uPx*90./dist,1.,7.*uPx);
  vc=mix(vec3(.62,.75,1.),mix(vec3(1.,.95,.88),vec3(1.,.72,.5),step(.82,s)),step(.45,s));
  va=clamp(160./dist,.25,1.)*(.7+.3*sin(uTime*(1.+s*3.)+a.w*40.))*(1.-e*.85);}`;
  const FS_STAR = `precision mediump float;varying vec3 vc;varying float va;uniform float uLine;
void main(){float a=va;if(uLine<.5){vec2 q=gl_PointCoord-.5;float d=length(q);a*=smoothstep(.5,.0,d);a+=smoothstep(.12,.0,d)*va*.6;}
  gl_FragColor=vec4(vc*a,a);}`;

  function prog(vs, fs) {
    const mk = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { console.warn("[espace]", gl.getShaderInfoLog(s)); return null; } return s; };
    const v = mk(gl.VERTEX_SHADER, vs), f = mk(gl.FRAGMENT_SHADER, fs); if (!v || !f) return null;
    const p = gl.createProgram(); gl.attachShader(p, v); gl.attachShader(p, f); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) { console.warn("[espace]", gl.getProgramInfoLog(p)); return null; }
    const u = {}; const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) { const info = gl.getActiveUniform(p, i); const name = info.name.replace(/\[0\]$/, ""); u[name] = gl.getUniformLocation(p, info.name); }
    return { p, u };
  }
  const pBg = prog(VS_QUAD, BG), pBlit = prog(VS_QUAD, FS_BLIT), pStar = prog(VS_STAR, FS_STAR);
  if (!pBg || !pBlit || !pStar) { cv.remove(); return; }

  const quad = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, quad); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  /* étoiles : réparties le long du voyage (et un amas serré à l'escale des commandes) */
  const NSTAR = HOME ? (LOW ? 3200 : 7000) : (LOW ? 1400 : 2600);
  const rnd = (seed => () => { seed = seed + 0x6D2B79F5 | 0; let x = Math.imul(seed ^ seed >>> 15, 1 | seed); x = x + Math.imul(x ^ x >>> 7, 61 | x) ^ x; return ((x ^ x >>> 14) >>> 0) / 4294967296; })(20261213);
  const stars = new Float32Array(NSTAR * 4);
  const am = BODIES.amas.p;
  for (let i = 0; i < NSTAR; i++) {
    let x, y, z;
    if (HOME && i % 4 === 0) { const r = 30 * Math.pow(rnd(), 1.6), th = rnd() * 6.283, ph = Math.acos(2 * rnd() - 1); x = am[0] + r * Math.sin(ph) * Math.cos(th); y = am[1] + r * Math.cos(ph); z = am[2] + r * Math.sin(ph) * Math.sin(th); }
    else { x = (rnd() - 0.5) * 520; y = (rnd() - 0.5) * 340; z = 220 - rnd() * 1800; }
    stars.set([x, y, z, rnd()], i * 4);
  }
  const pts = new Float32Array(NSTAR * 5), lines = new Float32Array(NSTAR * 10);
  for (let i = 0; i < NSTAR; i++) {
    pts.set([stars[i * 4], stars[i * 4 + 1], stars[i * 4 + 2], stars[i * 4 + 3], 0], i * 5);
    lines.set([stars[i * 4], stars[i * 4 + 1], stars[i * 4 + 2], stars[i * 4 + 3], 0, stars[i * 4], stars[i * 4 + 1], stars[i * 4 + 2], stars[i * 4 + 3], 1], i * 10);
  }
  const bPts = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, bPts); gl.bufferData(gl.ARRAY_BUFFER, pts, gl.STATIC_DRAW);
  const bLines = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, bLines); gl.bufferData(gl.ARRAY_BUFFER, lines, gl.STATIC_DRAW);

  /* le fond se dessine dans une texture en basse résolution, puis s'étire sur l'écran */
  let fbo = null, tex = null, W = 0, H = 0, bw = 0, bh = 0, px = 1;
  function resize() {
    px = Math.min(devicePixelRatio || 1, LOW ? 1.25 : 1.75);
    W = Math.max(2, Math.round(innerWidth * px)); H = Math.max(2, Math.round(Math.max(innerHeight, document.documentElement.clientHeight) * px));
    cv.width = W; cv.height = H;
    const sc = HOME ? (LOW ? 0.42 : 0.66) : 0.45;
    bw = Math.max(2, Math.round(W * sc / px)); bh = Math.max(2, Math.round(H * sc / px));
    if (tex) gl.deleteTexture(tex); if (fbo) gl.deleteFramebuffer(fbo);
    tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, bw, bh, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    fbo = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  /* ---------- le trajet : une escale par section [data-stop] ----------
   * s = 0 : le départ ; s = i : devant l'astre de l'escale i ; s = n + 1 : au bord du trou noir (le support, la FAQ).
   * Chaque escale commence par un grand vide : la caméra voyage pendant qu'il défile (de « on quitte » à « on arrive »),
   * puis elle reste presque immobile devant l'astre tant qu'on lit la section. */
  const HOLD = 0.12;
  const stops = HOME ? $$("[data-stop]") : [];
  const keys = [null, ...stops.map(s => s.dataset.body), "fond"];
  let frames = keys.map(viewOf);
  const wobble = [0, 0];                                            // la souris fait légèrement pivoter la caméra
  let arrive = [], leave = [], endY = 1;
  const topOf = el => el.getBoundingClientRect().top + scrollY;
  function measure() {
    const vh = innerHeight;
    arrive = stops.map(el => { const tag = $(".stop", el) || el; return Math.max(1, topOf(tag) - vh * 0.62); });
    leave = stops.map((el, i) => Math.max(arrive[i] + 1, topOf(el) + el.offsetHeight - vh * 0.55));
    for (let i = 1; i < stops.length; i++) { arrive[i] = Math.max(arrive[i], leave[i - 1] + 1); leave[i] = Math.max(leave[i], arrive[i] + 1); }
    endY = Math.max((leave[stops.length - 1] || 0) + 1, document.documentElement.scrollHeight - vh);
  }
  function targetS() {
    if (!HOME || !stops.length) return 0;
    const y = scrollY, n = stops.length;
    if (y <= arrive[0]) return clamp(y / arrive[0], 0, 1);
    for (let i = 0; i < n; i++) {
      if (y <= leave[i]) return i + 1 + HOLD * (y - arrive[i]) / (leave[i] - arrive[i]);
      const next = i + 1 < n ? arrive[i + 1] : endY;
      if (y <= next) return i + 1 + HOLD + (1 - HOLD) * (y - leave[i]) / (next - leave[i]);
    }
    return n + 1;
  }
  function camAt(s) {
    if (!HOME) {                                                   // les autres pages : on glisse lentement dans le ciel en lisant
      const k = scrollY / Math.max(1, document.documentElement.scrollHeight - innerHeight);
      return { p: [0, 2, 120 - k * 160], l: [8, -2, -200 - k * 160] };
    }
    const n = frames.length - 1, i = clamp(Math.floor(s), 0, n), t = smooth(clamp(s - i, 0, 1));
    const f = j => frames[clamp(j, 0, n)];
    return { p: cr(f(i - 1).p, f(i).p, f(i + 1).p, f(i + 2).p, t), l: cr(f(i - 1).l, f(i).l, f(i + 1).l, f(i + 2).l, t) };
  }

  /* ---------- matrices ---------- */
  function viewProj(eye, fwd, right, up, tanF, aspect) {
    const f = 1 / tanF, nr = 0.5, fr = 3000;
    const P = [f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (fr + nr) / (nr - fr), -1, 0, 0, 2 * fr * nr / (nr - fr), 0];
    const Vm = [right[0], up[0], -fwd[0], 0, right[1], up[1], -fwd[1], 0, right[2], up[2], -fwd[2], 0, -dot(right, eye), -dot(up, eye), dot(fwd, eye), 1];
    const o = new Float32Array(16);
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let v = 0; for (let k = 0; k < 4; k++) v += P[k * 4 + r] * Vm[c * 4 + k]; o[c * 4 + r] = v; }
    return o;
  }

  /* ---------- état du voyage ---------- */
  const E = { s: 0, v: 0, charge: 0, boost: 0, t0: performance.now(), last: 0, lost: false, moved: true };
  const bodyList = HOME ? Object.entries(BODIES).filter(([, b]) => b.type >= 0) : [];
  const uB = new Float32Array(48), uT = new Float32Array(48), uC1 = new Float32Array(36), uC2 = new Float32Array(36);
  function fillBodies(time) {
    bodyList.forEach(([k, b], i) => {
      let p = b.p;
      if (k === "navette") { const a = time * 0.35; p = add(BODIES.station.p, [Math.cos(a) * 19, 4 + Math.sin(a * 0.7) * 3, Math.sin(a) * 19]); }
      uB.set([p[0], p[1], p[2], b.r], i * 4); uT.set([b.type, b.a, b.f, 0], i * 4); uC1.set(b.c1, i * 3); uC2.set(b.c2, i * 3);
    });
  }

  function draw(now) {
    if (E.lost) return;
    const time = (now - E.t0) / 1000;
    const cam = camAt(E.s);
    let fwd = norm(sub(cam.l, cam.p));
    const yaw = wobble[0] * 0.05, pitch = -wobble[1] * 0.035;
    let right = norm(cross(fwd, [0, 1, 0]));
    fwd = norm(add(fwd, add(mul(right, yaw), [0, pitch, 0])));
    right = norm(cross(fwd, [0, 1, 0])); const up = cross(right, fwd);
    const warp = REDUCED ? 0 : clamp(Math.abs(E.v) * 0.9 + E.charge * 0.55 + E.boost, 0, 1);
    const tanF = Math.tan(30 * Math.PI / 180) * (1 + warp * 0.35);
    /* 1. le fond, en basse résolution */
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.viewport(0, 0, bw, bh); gl.disable(gl.BLEND);
    gl.useProgram(pBg.p); const u = pBg.u;
    gl.uniform2f(u.uRes, bw, bh); gl.uniform1f(u.uTime, time); gl.uniform1f(u.uWarp, warp); gl.uniform1f(u.uTanF, tanF);
    const launchK = HOME ? clamp(1 - E.s * 1.6, 0, 1) : 0;              // au départ le texte est centré : on assombrit le centre, ensuite la gauche
    gl.uniform1f(u.uVeil, (HOME ? (innerWidth > 900 ? 1 : 0.7) : 0.35) * (1 - launchK)); gl.uniform1f(u.uVeilC, launchK); gl.uniform1f(u.uVeilW, innerWidth > 900 ? 0.68 : 2.2);
    gl.uniform3fv(u.uCam, cam.p); gl.uniform3fv(u.uRight, right); gl.uniform3fv(u.uUp, up); gl.uniform3fv(u.uFwd, fwd); gl.uniform3fv(u.uSun, SUN);
    fillBodies(time);
    gl.uniform1f(u.uN, bodyList.length);
    if (bodyList.length) { gl.uniform4fv(u.uB, uB); gl.uniform4fv(u.uT, uT); gl.uniform3fv(u.uC1, uC1); gl.uniform3fv(u.uC2, uC2); }
    const aQ = gl.getAttribLocation(pBg.p, "p");
    gl.bindBuffer(gl.ARRAY_BUFFER, quad); gl.enableVertexAttribArray(aQ); gl.vertexAttribPointer(aQ, 2, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    /* 2. le fond sur l'écran */
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, W, H);
    gl.useProgram(pBlit.p); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex); gl.uniform1i(pBlit.u.t, 0); gl.uniform2f(pBlit.u.uTex, bw, bh);
    const aB = gl.getAttribLocation(pBlit.p, "p"); gl.enableVertexAttribArray(aB); gl.vertexAttribPointer(aB, 2, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    /* 3. les étoiles en 3D, ajoutées à la lumière du fond */
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
    gl.useProgram(pStar.p); const s = pStar.u;
    gl.uniformMatrix4fv(s.uVP, false, viewProj(cam.p, fwd, right, up, tanF, W / H));
    gl.uniform3fv(s.uCamP, cam.p); gl.uniform1f(s.uPx, px); gl.uniform1f(s.uTime, time); gl.uniform1f(s.uWarp, warp);
    const aA = gl.getAttribLocation(pStar.p, "a"), aE = gl.getAttribLocation(pStar.p, "e");
    gl.bindBuffer(gl.ARRAY_BUFFER, bPts); gl.enableVertexAttribArray(aA); gl.vertexAttribPointer(aA, 4, gl.FLOAT, false, 20, 0);
    gl.enableVertexAttribArray(aE); gl.vertexAttribPointer(aE, 1, gl.FLOAT, false, 20, 16);
    gl.uniform3f(s.uStreak, 0, 0, 0); gl.uniform1f(s.uLine, 0);
    gl.drawArrays(gl.POINTS, 0, NSTAR);
    if (warp > 0.03) {
      gl.bindBuffer(gl.ARRAY_BUFFER, bLines); gl.vertexAttribPointer(aA, 4, gl.FLOAT, false, 20, 0); gl.vertexAttribPointer(aE, 1, gl.FLOAT, false, 20, 16);
      gl.uniform3fv(s.uStreak, mul(fwd, -(4 + warp * 70) * Math.sign(E.v || 1))); gl.uniform1f(s.uLine, 1);
      gl.drawArrays(gl.LINES, 0, NSTAR * 2);
    }
    gl.disableVertexAttribArray(aE);
  }

  cv.addEventListener("webglcontextlost", e => { e.preventDefault(); E.lost = true; });
  cv.addEventListener("webglcontextrestored", () => location.reload());
  addEventListener("resize", () => { resize(); ASPECT = innerWidth / Math.max(1, innerHeight); frames = keys.map(viewOf); measure(); E.moved = true; });
  if ("ResizeObserver" in window) new ResizeObserver(() => { measure(); E.moved = true; }).observe(document.body);
  addEventListener("scroll", () => { E.moved = true; }, { passive: true });
  if (FINE && !REDUCED) addEventListener("pointermove", e => { E.mx = e.clientX / innerWidth * 2 - 1; E.my = e.clientY / innerHeight * 2 - 1; E.moved = true; }, { passive: true });
  resize(); measure(); E.s = targetS();
  if (!REDUCED) E.boost = WARP.jump ? 1.15 : 0.7;
  WARP.boost = out => { E.warpOut = out; E.moved = true; };
  draw(performance.now());
  document.documentElement.classList.add("has-sky");

  /* boucle : 60 images/s pendant le voyage (30 sur les petits appareils) ; sur les autres pages, seulement quand on fait défiler */
  let prev = performance.now();
  function frame(now) {
    requestAnimationFrame(frame);
    if (document.hidden || E.paused) { prev = now; return; }
    const dt = Math.min(0.1, (now - prev) / 1000);
    const minStep = LOW ? 32 : 15;
    if (now - E.last < minStep) return;
    prev = now;
    const goal = targetS();
    const before = E.s;
    E.s = REDUCED ? goal : E.s + (goal - E.s) * (1 - Math.exp(-dt * 3.2));
    E.v = REDUCED ? 0 : E.v + ((E.s - before) / Math.max(dt, 1e-3) - E.v) * 0.25;
    if (E.holding) E.charge = Math.min(1, E.charge + dt / 1.25); else E.charge = Math.max(0, E.charge - dt * 2.5);
    E.boost = E.warpOut ? Math.min(1.2, E.boost + dt * 2.4) : Math.max(0, E.boost - dt * (WARP.jump ? 0.5 : 0.8));
    wobble[0] += ((E.mx || 0) - wobble[0]) * 0.05; wobble[1] += ((E.my || 0) - wobble[1]) * 0.05;
    const busy = Math.abs(goal - E.s) > 1e-4 || Math.abs(E.v) > 1e-3 || E.charge > 0 || E.boost > 0 || E.moved;
    if (!HOME && !busy) return;                                    // pages de lecture : rien ne bouge seul
    if (HOME && REDUCED && !busy) return;
    if (HOME && !busy && now - E.last < (LOW ? 80 : 50)) return;    // au repos : la scène vit doucement (lunes, scintillement), sans user la batterie
    E.moved = false; E.last = now;
    draw(now);
    onTick.forEach(f => f(E));
  }
  const onTick = [];
  requestAnimationFrame(frame);

  /* ---------- le son : un bourdonnement d'espace et le souffle de la vitesse (synthétisés, coupés par défaut) ---------- */
  const Sound = (() => {
    let ctx = null, master = null, wind = null, windF = null, on = false;
    function build() {
      const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return false;
      ctx = new AC(); master = ctx.createGain(); master.gain.value = 0; master.connect(ctx.destination);
      const lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 320; lp.Q.value = 6; lp.connect(master);
      [55, 82.4, 110.3].forEach((f, i) => { const o = ctx.createOscillator(); o.type = i === 2 ? "triangle" : "sine"; o.frequency.value = f; o.detune.value = i * 4; const g = ctx.createGain(); g.gain.value = [0.06, 0.04, 0.012][i]; o.connect(g).connect(lp); o.start(); });
      const lfo = ctx.createOscillator(); lfo.frequency.value = 0.07; const lg = ctx.createGain(); lg.gain.value = 140; lfo.connect(lg).connect(lp.frequency); lfo.start();
      const buf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate); const ch = buf.getChannelData(0); for (let i = 0; i < ch.length; i++) ch[i] = Math.random() * 2 - 1;
      const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
      windF = ctx.createBiquadFilter(); windF.type = "bandpass"; windF.frequency.value = 300; windF.Q.value = 0.8;
      wind = ctx.createGain(); wind.gain.value = 0; src.connect(windF).connect(wind).connect(master); src.start();
      return true;
    }
    function set(v) {
      if (v && !ctx && !build()) return false;
      on = v; if (!ctx) return false;
      if (v && ctx.state === "suspended") ctx.resume();
      master.gain.setTargetAtTime(v ? 0.9 : 0, ctx.currentTime, 0.4);
      return v;
    }
    function speed(w) { if (!on || !ctx) return; wind.gain.setTargetAtTime(Math.min(0.22, w * 0.25), ctx.currentTime, 0.15); windF.frequency.setTargetAtTime(260 + w * 2600, ctx.currentTime, 0.2); }
    function whoosh() {
      if (!on || !ctx) return;
      const t = ctx.currentTime, buf = ctx.createBuffer(1, ctx.sampleRate * 2.4, ctx.sampleRate), ch = buf.getChannelData(0);
      for (let i = 0; i < ch.length; i++) ch[i] = Math.random() * 2 - 1;
      const src = ctx.createBufferSource(); src.buffer = buf;
      const f = ctx.createBiquadFilter(); f.type = "bandpass"; f.Q.value = 1.2; f.frequency.setValueAtTime(140, t); f.frequency.exponentialRampToValueAtTime(3800, t + 1.1); f.frequency.exponentialRampToValueAtTime(180, t + 2.3);
      const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.5, t + 0.9); g.gain.exponentialRampToValueAtTime(0.0001, t + 2.3);
      const o = ctx.createOscillator(); o.type = "sawtooth"; o.frequency.setValueAtTime(40, t); o.frequency.exponentialRampToValueAtTime(320, t + 1.2); const og = ctx.createGain(); og.gain.setValueAtTime(0.0001, t); og.gain.exponentialRampToValueAtTime(0.06, t + 1); og.gain.exponentialRampToValueAtTime(0.0001, t + 2);
      src.connect(f).connect(g).connect(master); o.connect(og).connect(master); src.start(t); o.start(t); o.stop(t + 2.4);
    }
    return { set, speed, whoosh, get on() { return on; } };
  })();
  onTick.push(e => Sound.speed(clamp(Math.abs(e.v) * 0.9 + e.charge * 0.6 + e.boost, 0, 1)));
  const sndBtn = $("#sound");
  if (sndBtn) {
    const show = () => { sndBtn.setAttribute("aria-pressed", String(Sound.on)); sndBtn.querySelector("span").textContent = Sound.on ? "Son activé" : "Son coupé"; };
    sndBtn.hidden = false;
    sndBtn.addEventListener("click", () => { Sound.set(!Sound.on); store.set("wakey-son", Sound.on ? "1" : "0"); show(); });
    show();
  }

  /* ---------- défilement doux vers une escale (le saut, les liens du trajet) ---------- */
  function flyTo(y, ms) {
    if (REDUCED) { scrollTo(0, y); return; }
    const y0 = scrollY, t0 = performance.now(), html = document.documentElement, old = html.style.scrollBehavior;
    html.style.scrollBehavior = "auto";
    (function step(now) {
      const t = clamp((now - t0) / ms, 0, 1), k = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
      scrollTo(0, y0 + (y - y0) * k);
      if (t < 1) requestAnimationFrame(step); else html.style.scrollBehavior = old;
    })(t0);
  }
  const stopY = el => { const i = stops.indexOf(el); return i >= 0 ? arrive[i] + (leave[i] - arrive[i]) * 0.02 : 0; };

  /* ---------- « Maintenir pour décoller » ---------- */
  const hold = $("#launch");
  if (hold && HOME) {
    let timer = 0;
    const done = () => {
      E.holding = false; E.charge = 0; E.boost = 1; Sound.whoosh();
      hold.classList.remove("charging"); hold.style.setProperty("--p", "0");
      document.body.classList.add("launched"); setTimeout(() => document.body.classList.remove("launched"), 2400);
      if (stops[0]) flyTo(stopY(stops[0]), 2200);
    };
    const start = e => {
      if (e && e.button > 0) return;
      if (REDUCED) { done(); return; }
      E.holding = true; hold.classList.add("charging");
      const t0 = performance.now();
      cancelAnimationFrame(timer);
      (function tick(now) { const p = clamp((now - t0) / 1250, 0, 1); hold.style.setProperty("--p", p.toFixed(3)); if (!E.holding) return; if (p >= 1) done(); else timer = requestAnimationFrame(tick); })(t0);
    };
    const stop = () => { if (!E.holding) return; E.holding = false; hold.classList.remove("charging"); hold.style.setProperty("--p", "0"); };
    hold.addEventListener("pointerdown", e => { hold.setPointerCapture && hold.setPointerCapture(e.pointerId); start(e); });
    hold.addEventListener("pointerup", stop); hold.addEventListener("pointercancel", stop); hold.addEventListener("lostpointercapture", stop);
    hold.addEventListener("keydown", e => { if ((e.key === " " || e.key === "Enter") && !e.repeat) { e.preventDefault(); start(); } });
    hold.addEventListener("keyup", e => { if (e.key === " " || e.key === "Enter") stop(); });
    hold.addEventListener("contextmenu", e => e.preventDefault());
  }

  /* ---------- le trajet (à droite) : toutes les escales, la position du vaisseau ---------- */
  const route = $("#route");
  if (route && HOME && stops.length) {
    const list = $("ol", route), cur = $(".route-now", route);
    const items = stops.map((el, i) => {
      const a = document.createElement("a"); a.href = el.id ? `#${el.id}` : "#top";
      a.innerHTML = `<span></span><i></i>`; a.querySelector("span").textContent = el.dataset.stop;
      a.addEventListener("click", e => { e.preventDefault(); flyTo(stopY(el), 1400); history.replaceState(null, "", a.getAttribute("href")); });
      const li = document.createElement("li"); li.append(a); list.append(li); return a;
    });
    let last = -2;
    onTick.push(e => {
      const i = clamp(Math.round(e.s - 0.3), 1, stops.length) - 1;
      route.style.setProperty("--k", (clamp(e.s, 0, stops.length) / stops.length).toFixed(4));
      route.classList.toggle("off", e.s < 0.5);
      if (cur) cur.style.setProperty("--k", (clamp(e.s, 0, stops.length) / stops.length).toFixed(4));
      if (i !== last) {
        last = i; items.forEach((a, j) => (j === i ? a.setAttribute("aria-current", "step") : a.removeAttribute("aria-current")));
        if (cur) cur.textContent = i >= 0 && stops[i] ? `${String(i + 1).padStart(2, "0")} / ${String(stops.length).padStart(2, "0")}  ${stops[i].dataset.stop}` : "Départ";
      }
    });
  }

  /* pour filmer ou tester la page (?film) : arrêter la boucle et dessiner une position précise du voyage */
  if (/[?&]film\b/.test(location.search)) window.__espace = { E, draw, measure, targetS, marks: () => ({ arrive, leave, endY }), onTick };

  /* ---------- le réticule qui suit la souris ---------- */
  const ret = $("#reticle");
  if (ret && FINE && !REDUCED) {
    let x = innerWidth / 2, y = innerHeight / 2, tx = x, ty = y;
    ret.hidden = false; ret.classList.add("away");
    let seen = false;
    addEventListener("pointermove", e => { if (!seen) { seen = true; x = e.clientX; y = e.clientY; ret.classList.remove("away"); } tx = e.clientX; ty = e.clientY; const t = e.target.closest && e.target.closest("a,button,summary,input,[role=button]"); ret.classList.toggle("on", Boolean(t)); }, { passive: true });
    document.addEventListener("pointerleave", () => ret.classList.add("away")); document.addEventListener("pointerenter", () => ret.classList.remove("away"));
    (function loop() { x += (tx - x) * 0.22; y += (ty - y) * 0.22; ret.style.transform = `translate(${x}px,${y}px)`; requestAnimationFrame(loop); })();
  }
})();
