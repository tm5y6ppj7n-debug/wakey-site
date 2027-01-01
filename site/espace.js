/* Wakey : l'espace.
 * - Accueil : un voyage. Le défilement fait avancer une caméra 3D dans le système Wakey ; chaque partie du site est une escale
 *   (<section data-stop="Nom" data-body="savoir">) devant un astre : planètes, station, soleil Wakey, nébuleuse, amas, trou noir.
 *   À l'ouverture, le décollage part tout seul (voir « Le décollage automatique ») : lever de soleil, compte à rebours, mise à
 *   feu, tunnel d'hyperespace, puis arrivée devant la première escale. Quand on défile vite, les étoiles s'étirent (warp).
 * - Toutes les autres pages : le même ciel étoilé, qui glisse doucement avec la lecture.
 * Rendu : l'image fait au moins 1920 pixels de long (Full HD), jusqu'à la 4K selon l'écran. Les étoiles, les traits de vitesse et
 * les effets sont toujours dessinés à cette taille ; seul le fond (ciel, astres) peut être calculé un peu plus petit puis
 * reprécisé, quand la carte graphique ne tient pas 60 images par seconde. Sans WebGL, le ciel de secours en CSS reste affiché. Effets coupés (bouton) : rien ne
 * bouge tout seul, la caméra suit seulement le défilement, sans warp. Le son est synthétisé (aucun fichier) et activé par défaut :
 * il part au premier geste, comme les navigateurs l'exigent, et un bouton le coupe pour de bon. */
/* ---------- Entrée et passage d'une page à l'autre ----------
 * Chaque page arrive en sortant de l'hyperespace : les étoiles freinent, le contenu se pose (CSS : html.arrive).
 * Un lien vers une autre page du site : le contenu file vers toi, les étoiles s'étirent, un éclair, et la page suivante
 * arrive à son tour en pleine vitesse (html.arrive.jump). Rien de tout ça quand les effets sont coupés. */
/* Les effets sont complets par défaut, sur tous les appareils. Si l'appareil demande de réduire les animations (Windows : effets
 * d'animation coupés, iPhone : réduire les animations), un bouton « Couper les effets » est montré en bas à gauche : le voyage
 * devient sobre sur ce navigateur (localStorage wakey-effets = 0), et le même bouton les remet. */
window.WAKEY_CALME = (function () {
  let reduced = false; try { reduced = localStorage.getItem("wakey-effets") === "0"; } catch (e) { /* stockage indisponible */ }
  const sys = matchMedia("(prefers-reduced-motion: reduce)").matches;
  document.documentElement.classList.add(reduced ? "calme" : "mouvement");
  return { sys, reduced };
})();
window.WAKEY_WARP = (function () {
  "use strict";
  const html = document.documentElement;
  const reduced = window.WAKEY_CALME.reduced;
  const api = { boost: null, out: false, jump: false, launch: "" };
  let jumped = false;
  try { jumped = sessionStorage.getItem("wakey-saut") === "1"; sessionStorage.removeItem("wakey-saut"); } catch (e) { /* stockage indisponible */ }
  api.jump = jumped;
  if (reduced) return api;
  const flash = document.createElement("div");
  flash.className = "warp-flash"; flash.setAttribute("aria-hidden", "true");
  document.body.append(flash);
  /* sur l'accueil, c'est le décollage qui fait l'entrée (« long », ou « court » en venant d'une autre page du site) ; il est décidé
   * tout en haut de index.html, avant le premier affichage, pour que la page ne se montre pas une fraction de seconde avant */
  api.launch = html.classList.contains("decollage") ? window.WAKEY_DECOLLAGE || "" : "";
  if (!api.launch) {
    html.classList.add("arrive"); if (jumped) html.classList.add("jump");
    setTimeout(() => html.classList.remove("arrive", "jump"), jumped ? 2200 : 1700);
  }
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
  const REDUCED = window.WAKEY_CALME.reduced;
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
  const cv = $("#sky");
  const sansVol = () => { document.documentElement.classList.remove("decollage"); };      // pas de 3D : la page s'affiche normalement
  if (!cv) { sansVol(); return; }
  let gl = null;
  const GLOPT = { alpha: false, antialias: false, depth: false, stencil: false, premultipliedAlpha: false, powerPreference: "high-performance" };
  try { gl = cv.getContext("webgl2", GLOPT) || cv.getContext("webgl", GLOPT); } catch (e) { gl = null; }
  if (!gl) { cv.remove(); sansVol(); return; }
  const hp = gl.getShaderPrecisionFormat && gl.getShaderPrecisionFormat(gl.FRAGMENT_SHADER, gl.HIGH_FLOAT).precision > 0 ? "highp" : "mediump";

  const BG = `precision ${hp} float;
uniform vec2 uRes;uniform float uTime,uWarp,uVeil,uVeilC,uVeilW,uTanF,uN;
uniform vec3 uCam,uRight,uUp,uFwd,uSun;
uniform vec4 uB[12];uniform vec4 uT[12];uniform vec3 uC1[12];uniform vec3 uC2[12];uniform samplerCube uSky;
float h1(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float n3(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);
  return mix(mix(mix(h1(i),h1(i+vec3(1.,0.,0.)),f.x),mix(h1(i+vec3(0.,1.,0.)),h1(i+vec3(1.,1.,0.)),f.x),f.y),
             mix(mix(h1(i+vec3(0.,0.,1.)),h1(i+vec3(1.,0.,1.)),f.x),mix(h1(i+vec3(0.,1.,1.)),h1(i+vec3(1.,1.,1.)),f.x),f.y),f.z);}
float fbm(vec3 p){float v=0.,a=.5;for(int i=0;i<4;i++){v+=a*n3(p);p=p*2.07+vec3(1.7,9.2,3.1);a*=.5;}return v;}
float fbm2(vec3 p){return .667*n3(p)+.333*n3(p*2.07+vec3(1.7,9.2,3.1));}
float ridge(vec3 p){return 1.-abs(fbm(p)*2.-1.);}
/* des étoiles fines, en grille sur la sphère du ciel (calculées à chaque pixel : nettes à toutes les tailles d'écran) */
vec3 dust(vec3 d,float sc,float th){vec3 s=d*sc;vec3 c=floor(s);float hs=h1(c);
  vec3 o=vec3(h1(c+3.1),h1(c+7.7),h1(c+1.3))-.5;float r=length(fract(s)-.5-o*.6);
  return mix(vec3(.72,.82,1.),vec3(1.,.86,.7),h1(c+9.))*step(th,hs)*smoothstep(.22,0.,r)*(.55+.45*sin(uTime*1.3+hs*90.));}
/* le ciel lointain (Voie lactée, nébuleuses, galaxie spirale) : précalculé dans le cubemap uSky (voir BAKE) */
vec3 space(vec3 d){
  float band=exp(-pow(dot(d,normalize(vec3(.32,1.,.25))),2.)*16.);
  return textureCube(uSky,d).rgb*2.+dust(d,300.,.985)*.9+dust(d,140.,.994)*1.1+dust(d,520.,.96)*band*.6+dust(d,900.,.975)*band*.35;}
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
            nc=mix(nc,vec3(1.,.93,.85),exp(-dot(q,q)*9.)*.4)*(1.-.75*lane);
            acc+=nc*den*tr*stp/b.w*1.9;tr*=1.-min(den*lane*stp/b.w*2.2,1.);}
          add+=acc*smoothstep(760.,240.,length(b.xyz-uCam));}}
      continue;}
    if(tc<=0.)continue;
    bool vis=tB>=tc-b.w*1.02;
    if(t.x>6.5){if(vis)add+=uC1[i]*(exp(-dist/(b.w*.16))*.9+exp(-dist/(b.w*.7))*.22);continue;}   /* amas d'étoiles : un cœur qui brille */
    if(t.x>1.5&&t.x<2.5){
      float pws=tc*2.*uTanF/uRes.y;
      if(vis)add+=uC1[i]*(exp(-max(dist-b.w,0.)/(b.w*.16))*1.5+exp(-max(dist-b.w,0.)/(b.w*1.1))*.28)*clamp((dist-b.w)/pws+.5,0.,1.);
      continue;}
    if(t.x<1.5||t.x>5.5){
      /* l'atmosphère : un liseré qui s'allume du côté du soleil (le lever de soleil du logo) */
      float pw=tc*2.*uTanF/uRes.y;
      if(dist>b.w-pw&&vis){float rim=pow(max(dot(-pc/dist,Ls),0.),3.)+1.6*pow(max(dot(d,Ls),0.),6.);
        /* le halo commence au bord exact de l'astre, lissé sur un pixel : pas d'escalier sur la courbe */
        add+=uC2[i]*exp(-max(dist-b.w,0.)/max(b.w*.05,pw*2.))*(.08+.9*rim)*clamp((dist-b.w)/pw+.5,0.,1.);}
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
      float lat=dot(n,ax);float ro=uTime*.012,cr=cos(ro),sr=sin(ro);
      vec3 m=n*cr+cross(ax,n)*sr+ax*lat*(1.-cr);                       /* l'astre tourne sur son axe */
      vec3 e1=(m-normalize(vec3(.30,-.34,.90)))*vec3(1.,2.1,1.);float eye=length(e1);
      float w=fbm(m*2.6+ax*lat*4.);
      float tu=fbm(m*3.4+ax*lat*17.+w*1.7);                     /* les vents : du bruit étiré le long des bandes */
      float fi=fbm(m*9.+ax*lat*42.+tu*2.6);
      float l2=lat+.045*(w-.5)+.055*(tu-.5);
      float bands=.5+.5*sin(l2*26.)*cos(l2*11.+1.3);
      vec3 base=mix(hC1,hC2,clamp(bands*.82+(tu-.5)*.75+.06,0.,1.));
      float sto=smoothstep(.34,.10,eye);                               /* une grande tempête ovale */
      base=mix(base,mix(hC2,vec3(1.),.35)*(.72+.4*sin(eye*46.-uTime*.25+tu*5.)*.5+.2),sto*.75);
      base*=.72+.56*fi;
      s=base*(.03+.97*lit);
    }
    if(!(hT.x>1.5&&hT.x<3.5)){
      s*=.6+.4*pow(mu,.5);
      s+=hC2*pow(1.-mu,3.)*(.25+1.4*smoothstep(-.1,.6,dot(n,Ls)))*.7;
    }
    col=mix(col,s,clamp((hB.w-hD)/(hTc*2.*uTanF/uRes.y)+.5,0.,1.));   /* bord des astres lissé sur un pixel */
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
  gl_FragColor=vec4(col,1.);}`;

  /* le ciel lointain, cuit une fois pour toutes dans un cubemap (6 faces) : il ne dépend que de la direction du regard */
  const BAKE = `precision ${hp} float;uniform float uFace,uSize;
float h1(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float n3(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);
  return mix(mix(mix(h1(i),h1(i+vec3(1.,0.,0.)),f.x),mix(h1(i+vec3(0.,1.,0.)),h1(i+vec3(1.,1.,0.)),f.x),f.y),
             mix(mix(h1(i+vec3(0.,0.,1.)),h1(i+vec3(1.,0.,1.)),f.x),mix(h1(i+vec3(0.,1.,1.)),h1(i+vec3(1.,1.,1.)),f.x),f.y),f.z);}
float fbm(vec3 p){float v=0.,a=.5;for(int i=0;i<4;i++){v+=a*n3(p);p=p*2.07+vec3(1.7,9.2,3.1);a*=.5;}return v;}
float fbm2(vec3 p){return .667*n3(p)+.333*n3(p*2.07+vec3(1.7,9.2,3.1));}
float ridge(vec3 p){return 1.-abs(fbm(p)*2.-1.);}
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
    float arms=pow(.5+.5*cos(2.*a-7.*log(r+.05)+0.),2.);
    col+=mix(vec3(1.,.85,.66),vec3(.6,.5,1.),smoothstep(.0,.7,r))*exp(-r*2.4)*(.3+1.2*arms*smoothstep(.0,.3,r))*1.2;}
  return col;}
void main(){vec2 st=gl_FragCoord.xy/uSize*2.-1.;float sc=st.x,tc=st.y;vec3 d;
  if(uFace<.5)d=vec3(1.,-tc,-sc);else if(uFace<1.5)d=vec3(-1.,-tc,sc);else if(uFace<2.5)d=vec3(sc,1.,tc);
  else if(uFace<3.5)d=vec3(sc,-1.,-tc);else if(uFace<4.5)d=vec3(sc,-tc,1.);else d=vec3(-sc,-tc,-1.);
  gl_FragColor=vec4(min(space(normalize(d))*.5,vec3(1.)),1.);}`;
  const VS_QUAD = "attribute vec2 p;varying vec2 v;void main(){v=p*.5+.5;gl_Position=vec4(p,0.,1.);}";
  /* halo des lumières (bloom) : les parties claires, réduites au quart, floutées, puis ajoutées à la scène */
  const FS_DOWN = `precision ${hp} float;varying vec2 v;uniform sampler2D t;uniform vec2 uPx;
void main(){vec3 c=(texture2D(t,v+uPx*vec2(-1.,-1.)).rgb+texture2D(t,v+uPx*vec2(1.,-1.)).rgb+texture2D(t,v+uPx*vec2(-1.,1.)).rgb+texture2D(t,v+uPx*vec2(1.,1.)).rgb)*.25;
  gl_FragColor=vec4(max(c-.6,0.)*1.6,1.);}`;
  const FS_BLUR = `precision ${hp} float;varying vec2 v;uniform sampler2D t;uniform vec2 uDir;
void main(){vec3 c=texture2D(t,v).rgb*.227027;
  c+=(texture2D(t,v+uDir*1.384615).rgb+texture2D(t,v-uDir*1.384615).rgb)*.316216;
  c+=(texture2D(t,v+uDir*3.230769).rgb+texture2D(t,v-uDir*3.230769).rgb)*.070270;
  gl_FragColor=vec4(c,1.);}`;
  const FS_COMP = `precision ${hp} float;varying vec2 v;uniform sampler2D t,uBloom,uRays;uniform float uGlow,uSeed,uRay;
float h(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233))+uSeed)*43758.5453);}
void main(){vec3 c=texture2D(t,v).rgb+texture2D(uBloom,v).rgb*uGlow;
  if(uRay>0.)c+=texture2D(uRays,v).rgb*uRay;
  c=c/(1.+max(c-1.,0.)*.5);
  gl_FragColor=vec4(c+(h(gl_FragCoord.xy)-.5)/255.,1.);}`;
  /* le fond (calculé à RS fois la définition) porté à la définition de l'image, et reprécisé s'il a été agrandi */
  const FS_UP = `precision ${hp} float;varying vec2 v;uniform sampler2D t;uniform vec2 uPx;uniform float uSharp;
void main(){vec3 c=texture2D(t,v).rgb;
  if(uSharp>0.){vec3 n=texture2D(t,v+vec2(uPx.x,0.)).rgb+texture2D(t,v-vec2(uPx.x,0.)).rgb+texture2D(t,v+vec2(0.,uPx.y)).rgb+texture2D(t,v-vec2(0.,uPx.y)).rgb;
    c=clamp(c+(c*4.-n)*uSharp,0.,1.);}
  gl_FragColor=vec4(c,1.);}`;
  /* rayons de soleil : la lumière du halo tirée depuis le soleil (il est caché par la planète, les rayons passent autour) */
  const FS_RAYS = `precision ${hp} float;varying vec2 v;uniform sampler2D t;uniform vec2 uSunP;uniform float uSeed;
float h(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233))+uSeed)*43758.5453);}
void main(){vec2 st=(uSunP-v)/26.*.92;vec2 p=v+st*h(gl_FragCoord.xy);vec3 c=vec3(0.);float w=1.;
  for(int i=0;i<26;i++){c+=texture2D(t,p).rgb*w;w*=.955;p+=st;}
  gl_FragColor=vec4(c*.075*vec3(1.,.8,.62),1.);}`;
  /* ---------- le décollage (accueil) ----------
   * la matière du plasma : un bruit qui se répète sans couture, cuit une fois dans une texture (nuages, vents, filaments, fibres).
   * Le tunnel n'a plus qu'à la lire : il reste fluide en pleine définition, même sur une petite carte graphique. */
  const FS_GRAIN = `precision ${hp} float;varying vec2 v;
float h(vec2 p,float s){p=fract(p*vec2(.1031,.1030)+s*.137);p+=dot(p,p.yx+33.33);return fract((p.x+p.y)*p.x*7.13+p.y*3.7);}
float n2(vec2 x,float P,float s){vec2 i=floor(x),f=fract(x);f=f*f*f*(f*(f*6.-15.)+10.);
  return mix(mix(h(mod(i,P),s),h(mod(i+vec2(1.,0.),P),s),f.x),mix(h(mod(i+vec2(0.,1.),P),s),h(mod(i+vec2(1.,1.),P),s),f.x),f.y);}
float fbm(vec2 u,float P,float s){float a=.5,r=0.;for(int i=0;i<5;i++){r+=a*n2(u*P,P,s+float(i));P*=2.;a*=.5;}return r/.969;}
void main(){float w=fbm(v,8.,3.);float n=fbm(v+vec2(w,fbm(v,8.,11.))*.12,8.,21.);
  float r=1.-abs(fbm(v+vec2(n,w)*.08,8.,31.)*2.-1.);
  gl_FragColor=vec4(w,n,r,n2(v*32.,32.,51.));}`;
  /* le tunnel d'hyperespace : un cylindre de plasma qui défile, des filaments, et la lumière de la sortie qui grandit au fond */
  const FS_TUN = `precision ${hp} float;uniform sampler2D uN;uniform vec2 uRes,uC;uniform float uDist,uTime,uRoll,uHue,uExit,uMix;
vec3 pal(float k){k=clamp(k,0.,1.);                       /* plasma, orbite, nébuleuse, soleil : les lumières du site */
  vec3 a=mix(vec3(.10,.55,1.),vec3(.40,.24,1.),smoothstep(0.,.4,k));
  a=mix(a,vec3(1.,.20,.74),smoothstep(.4,.72,k));return mix(a,vec3(1.,.60,.18),smoothstep(.72,1.,k));}
void main(){
  vec2 uv=(gl_FragCoord.xy-.5*uRes)/uRes.y-uC;
  float r=length(uv);float a=atan(uv.y,uv.x);
  float z=.42/(r+.055);
  float tw=a+uRoll+.22*sin(z*.55-uTime*1.1)+.10*z;
  float u=tw/6.2831853;                                  /* un tour = un nombre entier de répétitions : aucune couture */
  float q=z*1.35-uDist;
  float w=texture2D(uN,vec2(u,q*.055)).r;                /* le plasma : une couche emporte l'autre */
  float n=texture2D(uN,vec2(u*2.+w*.22,q*.085+w*.24)).g;
  float rid=texture2D(uN,vec2(u*2.+.37,q*.048+n*.12)).b;
  float det=texture2D(uN,vec2(u*5.+n*.3,q*.20)).r;
  float f1=texture2D(uN,vec2(u*5.,q*.0066)).a,f2=texture2D(uN,vec2(u*13.,q*.0095)).a;    /* les fibres, étirées dans le sens de la vitesse */
  float fil=pow(rid,11.);
  float cloud=smoothstep(.34,.74,n)*(.25+1.25*det);
  float fib=pow(f1,6.)*1.7+pow(f2,8.)*2.2;
  float k=uHue*.60-.06+n*.34+.20*sin(tw*2.+z*.35);
  vec3 c1=pal(k),c2=pal(k+.26);
  float wall=smoothstep(.02,.34,r);                       /* le fond du tunnel se perd dans la lumière, les parois sont nettes */
  vec3 col=c1*cloud*.62+c2*fil*.95+mix(c1,vec3(1.),.5)*fib*(.20+.6*cloud);
  col*=wall*(.55+.65*smoothstep(1.15,.25,r));
  col+=pal(uHue*.62+.05)*.05/(r+.10);
  /* la sortie : un point blanc, puis un soleil */
  float e=.006+uExit*.24*min(1.,uRes.x/uRes.y*1.1);
  col+=vec3(1.,.95,.88)*exp(-r*r/(e*e))*(.8+uExit*1.4)+pal(uHue*.62+.3)*exp(-r/(e*1.7+.02))*(.35+uExit);
  col=1.-exp(-col*1.3);
  gl_FragColor=vec4(col*uMix,uMix);}`;
  /* les traits de vitesse : de vrais rubans de lumière (deux triangles chacun), en perspective autour du point de fuite */
  const VS_TRAIT = `attribute vec4 a;attribute vec2 e;uniform float uDist,uLen,uF,uAsp,uHue,uThin,uRoll;uniform vec2 uC,uRes;varying vec2 vq;varying vec4 vc;
void main(){float L=46.;float z=mod(a.z*L-uDist*(5.+a.w*4.),L)+.35;float zt=z+uLen*(1.6+a.w*2.6);
  float an=a.x+uRoll;vec2 o=vec2(cos(an),sin(an))*a.y;
  vec2 h=o*uF/z,t=o*uF/zt;
  vec2 d=h-t;float dl=max(length(d),1e-5);vec2 n=vec2(-d.y,d.x)/dl;
  float w0=uThin*(1.5+a.w*2.4)*3.2/z;float wpx=clamp(w0,uThin*1.5,uThin*6.);
  vec2 p=mix(h+d/dl*wpx/uRes.y,t,e.y)+n*e.x*wpx/uRes.y*mix(1.,.35,e.y);
  gl_Position=vec4((p.x+uC.x*2.)/uAsp,p.y+uC.y*2.,0.,1.);
  float s=fract(a.w*9.7);
  vec3 base=mix(vec3(.55,.82,1.),vec3(.72,.58,1.),smoothstep(0.,.5,uHue+s*.4-.2));base=mix(base,vec3(1.,.55,.85),smoothstep(.45,.9,uHue+s*.4-.2));base=mix(base,vec3(1.,.93,.82),step(.72,s));
  vc=vec4(base,smoothstep(L,L*.62,z)*smoothstep(.35,1.3,z)*(.45+.75*a.w)*min(w0/wpx+.18,1.));vq=e;}`;
  const FS_TRAIT = `precision mediump float;varying vec2 vq;varying vec4 vc;uniform float uAlpha;
void main(){float x=1.-abs(vq.x);float a=x*x*(1.-vq.y)*(1.-vq.y);gl_FragColor=vec4((vc.rgb+vec3(.5)*x*x*(1.-vq.y))*a*vc.a*uAlpha,1.);}`;
  /* l'image finale pendant le décollage : onde de choc (elle tord l'image), flou de vitesse et dispersion des couleurs vers les
   * bords, traînée horizontale des lumières fortes, rayons, éclair, ouverture depuis le noir */
  const FS_POST = `precision ${hp} float;varying vec2 v;uniform sampler2D t,uBloom,uRays,uStr;uniform float uGlow,uSeed,uAsp,uAb,uZoom,uExpo,uFlash,uRay,uStrK;uniform vec3 uShock;uniform vec2 uC;
float h(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233))+uSeed)*43758.5453);}
void main(){
  vec2 c0=.5+uC/vec2(uAsp,1.);vec2 q=(v-c0)*vec2(uAsp,1.);float r=length(q);vec2 n=q/max(r,1e-4);
  float k=(r-uShock.x)/uShock.z;float ring=exp(-k*k);
  vec2 uv=v-n/vec2(uAsp,1.)*ring*uShock.y*(.35-k*.9);
  vec2 dc=uv-c0;float edge=smoothstep(.02,.75,r);
  float j=h(gl_FragCoord.xy);vec3 c=vec3(0.),ws=vec3(0.);
  for(int i=0;i<9;i++){float s=(float(i)+j)/9.;
    vec3 w=vec3(clamp(1.5-abs(s*4.-3.),0.,1.),clamp(1.5-abs(s*4.-2.),0.,1.),clamp(1.5-abs(s*4.-1.),0.,1.))+.12;
    c+=texture2D(t,c0+dc*(1.+(uAb*(s-.5)-uZoom*s)*edge)).rgb*w;ws+=w;}
  c/=ws;
  c+=texture2D(uBloom,uv).rgb*uGlow;
  if(uRay>0.)c+=texture2D(uRays,uv).rgb*uRay;
  if(uStrK>0.)c+=texture2D(uStr,uv).rgb*vec3(.45,.72,1.)*uStrK;
  c+=vec3(.62,.82,1.)*pow(ring,3.)*uShock.y*4.5;
  float fr=r/min(1.,uAsp*1.15);c+=mix(vec3(1.,.62,.28),vec3(1.,.95,.88),exp(-fr*fr*7.))*uFlash*(.10+1.2*exp(-fr*fr*5.5));
  c=c/(1.+max(c-1.,0.)*.5);
  c*=uExpo;
  gl_FragColor=vec4(c+(h(gl_FragCoord.xy+3.)-.5)/255.,1.);}`;
  /* les étoiles en 3D : des points (et, en vitesse, des traits) */
  const VS_STAR = `attribute vec4 a;attribute float e;uniform mat4 uVP;uniform vec3 uCamP,uStreak;uniform float uPx,uTime,uWarp;uniform vec4 uB[12];uniform vec4 uT[12];varying vec3 vc;varying float va;
void main(){vec3 p=a.xyz+uStreak*e;vec4 c=uVP*vec4(p,1.);gl_Position=c;
  float dist=max(length(a.xyz-uCamP),.5);float s=fract(a.w*7.13);
  gl_PointSize=clamp((1.2+2.6*s*s)*uPx*90./dist,1.,7.*uPx);
  vc=mix(vec3(.62,.75,1.),mix(vec3(1.,.95,.88),vec3(1.,.72,.5),step(.82,s)),step(.45,s));
  va=clamp(160./dist,.25,1.)*(.7+.3*sin(uTime*(1.+s*3.)+a.w*40.))*(1.-e*.85);
  /* cachée si un astre plein est devant elle */
  vec3 d=a.xyz-uCamP;float dl=length(d);d/=max(dl,1e-3);
  for(int i=0;i<12;i++){if(uB[i].w<=0.||uT[i].x>6.5||(uT[i].x>4.5&&uT[i].x<5.5))continue;
    vec3 v=uB[i].xyz-uCamP;float tc=dot(v,d);if(tc>0.&&tc<dl&&dot(v,v)-tc*tc<uB[i].w*uB[i].w)va=0.;}}`;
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
  const pBg = prog(VS_QUAD, BG), pStar = prog(VS_STAR, FS_STAR), pBake = prog(VS_QUAD, BAKE);
  const pDown = prog(VS_QUAD, FS_DOWN), pBlur = prog(VS_QUAD, FS_BLUR), pComp = prog(VS_QUAD, FS_COMP);
  const pUp = prog(VS_QUAD, FS_UP), pRays = HOME && !REDUCED ? prog(VS_QUAD, FS_RAYS) : null;
  if (!pBg || !pStar || !pBake || !pDown || !pBlur || !pComp || !pUp) { cv.remove(); sansVol(); return; }
  const FX = HOME && !REDUCED ? { tun: prog(VS_QUAD, FS_TUN), trait: prog(VS_TRAIT, FS_TRAIT), post: prog(VS_QUAD, FS_POST) } : null;
  const pGrain = FX ? prog(VS_QUAD, FS_GRAIN) : null;
  const fxOk = Boolean(FX && FX.tun && FX.trait && FX.post && pRays && pGrain);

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

  /* les traits de vitesse du décollage : angle, rayon, profondeur, hasard ; et le coin du ruban */
  const NTR = LOW ? 750 : 1500;
  let bTr = null;
  if (fxOk) {
    const d = new Float32Array(NTR * 36), C6 = [[-1, 0], [1, 0], [-1, 1], [-1, 1], [1, 0], [1, 1]];
    for (let i = 0; i < NTR; i++) {
      const v = [rnd() * 6.2832, 0.55 + Math.pow(rnd(), 0.8) * 7.5, rnd(), rnd()];
      C6.forEach((c, k) => d.set([v[0], v[1], v[2], v[3], c[0], c[1]], (i * 6 + k) * 6));
    }
    bTr = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, bTr); gl.bufferData(gl.ARRAY_BUFFER, d, gl.STATIC_DRAW);
  }

  /* Rendu en pleine définition : l'image a la taille réelle de l'écran, et au moins 1920 pixels de long (Full HD) même sur un
   * petit écran ; 4K au plus. RS (de 0,5 à 1) ne concerne que le fond (ciel, astres), le seul calcul lourd : il ne baisse que si
   * la carte graphique ne suit pas (voir la boucle), et remonte dès qu'elle peut. La dernière valeur est gardée pour la visite suivante. */
  const RSMIN = LOW ? 0.45 : 0.5;
  let W = 0, H = 0, px = 1, RS = clamp(parseFloat(store.get("wakey-rs")) || (LOW ? 0.7 : 1), RSMIN, 1), sw = 0, sh = 0, qw = 0, qh = 0;
  const T = {};                                                     // textures et framebuffers : scène, halo (x2)
  function target(name, w, h) {
    const o = T[name] || (T[name] = { tex: gl.createTexture(), fb: gl.createFramebuffer() });
    gl.bindTexture(gl.TEXTURE_2D, o.tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, o.fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, o.tex, 0);
    o.w = w; o.h = h;
  }
  function targets() {
    sw = Math.max(2, Math.round(W * RS)); sh = Math.max(2, Math.round(H * RS));
    if (!T.fond || T.fond.w !== sw || T.fond.h !== sh) target("fond", sw, sh);
    if (!T.scene || T.scene.w !== W || T.scene.h !== H) {
      qw = Math.max(2, Math.round(W / 4)); qh = Math.max(2, Math.round(H / 4));
      target("scene", W, H); target("halo", qw, qh); target("halo2", qw, qh);
      if (fxOk) { target("rayons", qw, qh); target("strie", qw >> 1, qh >> 1); target("strie2", qw >> 1, qh >> 1); }
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }
  function resize() {
    const dpr = devicePixelRatio || 1, fhd = 1920 / Math.max(innerWidth, innerHeight);
    px = Math.min(LOW ? Math.min(Math.max(dpr, 1), Math.max(1.5, fhd)) : Math.max(dpr, fhd), 2.5, Math.sqrt(8.3e6 / Math.max(1, innerWidth * innerHeight)));
    W = Math.max(2, Math.round(innerWidth * px)); H = Math.max(2, Math.round(Math.max(innerHeight, document.documentElement.clientHeight) * px));
    cv.width = W; cv.height = H;
    targets();
  }

  /* le cubemap du ciel lointain : 6 faces, cuites une seule fois (1024 px par face, 512 sur les petits appareils) */
  const SKY = gl.createTexture();
  (function bake() {
    const n = LOW ? 512 : 1024, fb = gl.createFramebuffer();
    gl.bindTexture(gl.TEXTURE_CUBE_MAP, SKY);
    for (let f = 0; f < 6; f++) gl.texImage2D(gl.TEXTURE_CUBE_MAP_POSITIVE_X + f, 0, gl.RGBA, n, n, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.viewport(0, 0, n, n); gl.disable(gl.BLEND);
    gl.useProgram(pBake.p); gl.uniform1f(pBake.u.uSize, n);
    const a = gl.getAttribLocation(pBake.p, "p");
    gl.bindBuffer(gl.ARRAY_BUFFER, quad); gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
    for (let f = 0; f < 6; f++) {
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_CUBE_MAP_POSITIVE_X + f, SKY, 0);
      gl.uniform1f(pBake.u.uFace, f); gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.deleteFramebuffer(fb);
    gl.bindTexture(gl.TEXTURE_CUBE_MAP, SKY);
    gl.generateMipmap(gl.TEXTURE_CUBE_MAP);
    gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  })();

  let GRAIN = null;
  if (fxOk) {
    const n = 512, fb = gl.createFramebuffer(); GRAIN = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, GRAIN); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, n, n, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, GRAIN, 0);
    gl.viewport(0, 0, n, n); gl.disable(gl.BLEND); gl.useProgram(pGrain.p);
    const a = gl.getAttribLocation(pGrain.p, "p"); gl.bindBuffer(gl.ARRAY_BUFFER, quad); gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.deleteFramebuffer(fb);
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
  const topOf = el => { let y = 0; for (; el; el = el.offsetParent) y += el.offsetTop; return y; };      // la place dans la page, sans les animations en cours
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
  const E = { s: 0, v: 0, charge: 0, boost: 0, t0: performance.now(), last: 0, lost: false, moved: true, on: false, fx: null, step: null };
  const bodyList = HOME ? Object.entries(BODIES).filter(([, b]) => b.type >= 0) : [];
  const uB = new Float32Array(48), uT = new Float32Array(48), uC1 = new Float32Array(36), uC2 = new Float32Array(36);
  function fillBodies(time) {
    bodyList.forEach(([k, b], i) => {
      let p = b.p;
      if (k === "navette") { const a = time * 0.35; p = add(BODIES.station.p, [Math.cos(a) * 19, 4 + Math.sin(a * 0.7) * 3, Math.sin(a) * 19]); }
      uB.set([p[0], p[1], p[2], b.r], i * 4); uT.set([b.type, b.a, b.f, 0], i * 4); uC1.set(b.c1, i * 3); uC2.set(b.c2, i * 3);
    });
  }

  const quadOn = pr => { const a = gl.getAttribLocation(pr.p, "p"); gl.bindBuffer(gl.ARRAY_BUFFER, quad); gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0); };
  const pass = (pr, dst, w, h) => { gl.bindFramebuffer(gl.FRAMEBUFFER, dst); gl.viewport(0, 0, w, h); gl.useProgram(pr.p); quadOn(pr); };
  const tex = (unit, t, loc) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(loc, unit); gl.activeTexture(gl.TEXTURE0); };
  const tri = () => gl.drawArrays(gl.TRIANGLES, 0, 3);

  function draw(now) {
    if (E.lost) return;
    const time = (now - E.t0) / 1000;
    const F = E.fx || null;                                        // le décollage en cours : ses effets à cet instant (voir plus bas)
    const cam = camAt(E.s);
    if (F && F.dy) cam.p = add(cam.p, [0, F.dy, 0]);
    let fwd = norm(sub(cam.l, cam.p));
    let yaw = wobble[0] * 0.05, pitch = -wobble[1] * 0.035;
    if (F && F.shake) {                                            // les vibrations du moteur : trois sinus qui ne se répètent pas
      const k = F.shake * 0.012;
      yaw += k * (Math.sin(time * 61) + 0.6 * Math.sin(time * 97 + 1)); pitch += k * (Math.sin(time * 73 + 2) + 0.6 * Math.sin(time * 113));
    }
    let right = norm(cross(fwd, [0, 1, 0]));
    fwd = norm(add(fwd, add(mul(right, yaw), [0, pitch, 0])));
    right = norm(cross(fwd, [0, 1, 0])); let up = cross(right, fwd);
    if (F && F.roll) { const c = Math.cos(F.roll), n = Math.sin(F.roll), r0 = right; right = add(mul(r0, c), mul(up, n)); up = add(mul(up, c), mul(r0, -n)); }
    const warp = REDUCED ? 0 : F ? F.warp : clamp(Math.abs(E.v) * 0.9 + E.charge * 0.55 + E.boost, 0, 1);
    const tanF = Math.tan(30 * Math.PI / 180) * (F ? F.fov : 1 + warp * 0.35);
    const tun = F ? F.tun : 0;
    const launchK = HOME ? clamp(1 - E.s * 1.6, 0, 1) : 0;              // au départ le texte est centré : on assombrit le centre, ensuite la gauche
    const veil = F ? F.veil : 1;
    /* 1. le fond (ciel, astres), à RS fois la définition de l'image */
    gl.disable(gl.BLEND);
    if (tun < 1) {
      pass(pBg, T.fond.fb, sw, sh); const u = pBg.u;
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_CUBE_MAP, SKY); gl.uniform1i(u.uSky, 1); gl.activeTexture(gl.TEXTURE0);
      gl.uniform2f(u.uRes, sw, sh); gl.uniform1f(u.uTime, time); gl.uniform1f(u.uWarp, F ? 0 : warp); gl.uniform1f(u.uTanF, tanF);
      gl.uniform1f(u.uVeil, (HOME ? (innerWidth > 900 ? 1 : 0.7) : 0.35) * (1 - launchK) * veil); gl.uniform1f(u.uVeilC, launchK * veil); gl.uniform1f(u.uVeilW, innerWidth > 900 ? 0.68 : 2.2);
      gl.uniform3fv(u.uCam, cam.p); gl.uniform3fv(u.uRight, right); gl.uniform3fv(u.uUp, up); gl.uniform3fv(u.uFwd, fwd); gl.uniform3fv(u.uSun, SUN);
      fillBodies(time);
      gl.uniform1f(u.uN, bodyList.length);
      if (bodyList.length) { gl.uniform4fv(u.uB, uB); gl.uniform4fv(u.uT, uT); gl.uniform3fv(u.uC1, uC1); gl.uniform3fv(u.uC2, uC2); }
      tri();
    }
    if (tun > 0) {                                                  // le tunnel d'hyperespace, par-dessus puis seul
      pass(FX.tun, T.fond.fb, sw, sh); const u = FX.tun.u;
      if (tun < 1) { gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); }
      tex(5, GRAIN, u.uN); gl.uniform2f(u.uRes, sw, sh); gl.uniform2f(u.uC, F.cx, F.cy); gl.uniform1f(u.uDist, F.dist); gl.uniform1f(u.uTime, time);
      gl.uniform1f(u.uRoll, F.spin); gl.uniform1f(u.uHue, F.hue); gl.uniform1f(u.uExit, F.exit); gl.uniform1f(u.uMix, tun);
      tri(); gl.disable(gl.BLEND);
    }
    pass(pUp, T.scene.fb, W, H);
    tex(0, T.fond.tex, pUp.u.t); gl.uniform2f(pUp.u.uPx, 1 / sw, 1 / sh); gl.uniform1f(pUp.u.uSharp, RS < 0.97 ? 0.16 : 0); tri();
    /* 2. les étoiles en 3D, toujours à pleine définition, ajoutées à la lumière de la scène */
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
    if (tun < 1) {
      gl.useProgram(pStar.p); const s = pStar.u;
      gl.uniformMatrix4fv(s.uVP, false, viewProj(cam.p, fwd, right, up, tanF, W / H));
      if (s.uB) { gl.uniform4fv(s.uB, uB); gl.uniform4fv(s.uT, uT); }
      gl.uniform3fv(s.uCamP, cam.p); gl.uniform1f(s.uPx, px * (1 - tun)); gl.uniform1f(s.uTime, time); gl.uniform1f(s.uWarp, warp);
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
      gl.disableVertexAttribArray(aA); gl.disableVertexAttribArray(aE);
    }
    if (F && F.trait > 0.004) {                                     // les traits de vitesse
      const p = FX.trait, s = p.u; gl.useProgram(p.p);
      const aA = gl.getAttribLocation(p.p, "a"), aE = gl.getAttribLocation(p.p, "e");
      gl.bindBuffer(gl.ARRAY_BUFFER, bTr);
      gl.enableVertexAttribArray(aA); gl.vertexAttribPointer(aA, 4, gl.FLOAT, false, 24, 0); gl.enableVertexAttribArray(aE); gl.vertexAttribPointer(aE, 2, gl.FLOAT, false, 24, 16);
      gl.uniform1f(s.uDist, F.dist); gl.uniform1f(s.uLen, F.len); gl.uniform1f(s.uF, 1 / tanF); gl.uniform1f(s.uAsp, W / H); gl.uniform2f(s.uRes, W, H);
      gl.uniform2f(s.uC, F.cx, F.cy); gl.uniform1f(s.uHue, F.hue); gl.uniform1f(s.uThin, Math.max(1, H / 1080)); gl.uniform1f(s.uRoll, F.spin * 0.6); gl.uniform1f(s.uAlpha, F.trait);
      gl.drawArrays(gl.TRIANGLES, 0, NTR * 6);
      gl.disableVertexAttribArray(aA); gl.disableVertexAttribArray(aE);
    }
    gl.disable(gl.BLEND);
    /* 3. le halo : les lumières au quart de la taille, floutées deux fois dans les deux sens */
    pass(pDown, T.halo.fb, qw, qh); tex(0, T.scene.tex, pDown.u.t); gl.uniform2f(pDown.u.uPx, 1 / W, 1 / H); tri();
    const blur = (dst, src, x, y, w, h) => { gl.bindFramebuffer(gl.FRAMEBUFFER, dst.fb); gl.viewport(0, 0, w, h); gl.bindTexture(gl.TEXTURE_2D, src.tex); gl.uniform2f(pBlur.u.uDir, x, y); tri(); };
    gl.useProgram(pBlur.p); gl.uniform1i(pBlur.u.t, 0); quadOn(pBlur);
    for (let k = 0; k < 2; k++) { blur(T.halo2, T.halo, (1 + k) / qw, 0, qw, qh); blur(T.halo, T.halo2, 0, (1 + k) / qh, qw, qh); }
    if (F && F.strie > 0) {                                         // les lumières fortes s'étalent à l'horizontale, comme dans un objectif de cinéma
      const w = qw >> 1, h = qh >> 1;
      blur(T.strie, T.halo, 1.5 / w, 0, w, h); blur(T.strie2, T.strie, 5 / w, 0, w, h); blur(T.strie, T.strie2, 14 / w, 0, w, h); blur(T.strie2, T.strie, 30 / w, 0, w, h);
    }
    /* les rayons du soleil, tant qu'on est au départ */
    let ray = 0;
    if (fxOk && tun < 1) {
      const d = sub(SUN, cam.p), z = dot(d, fwd), k = (F ? F.rays : 1) * clamp(1 - E.s * 2.2, 0, 1) * (1 - tun);
      if (z > 0 && k > 0.01) {
        const sx = 0.5 + 0.5 * dot(d, right) / (z * tanF * W / H), sy = 0.5 + 0.5 * dot(d, up) / (z * tanF);
        ray = k * smooth(clamp(1.5 - Math.hypot(sx - 0.5, sy - 0.5), 0, 1));
        if (ray > 0.01) { pass(pRays, T.rayons.fb, qw, qh); tex(0, T.halo.tex, pRays.u.t); gl.uniform2f(pRays.u.uSunP, sx, sy); gl.uniform1f(pRays.u.uSeed, time % 5); tri(); } else ray = 0;
      }
    }
    /* 4. à l'écran : la scène nette + le halo + un grain invisible (pas de bandes dans les dégradés sombres) */
    const out = F ? FX.post : pComp, o = out.u;
    pass(out, null, W, H);
    tex(0, T.scene.tex, o.t); tex(2, T.halo.tex, o.uBloom); tex(3, ray ? T.rayons.tex : T.halo.tex, o.uRays);
    gl.uniform1f(o.uGlow, F ? F.glow : 0.5 + warp * 0.5); gl.uniform1f(o.uSeed, time % 7); gl.uniform1f(o.uRay, ray * 0.9);
    if (F) {
      tex(4, F.strie > 0 ? T.strie2.tex : T.halo.tex, o.uStr); gl.uniform1f(o.uStrK, F.strie);
      gl.uniform1f(o.uAsp, W / H); gl.uniform1f(o.uAb, F.ab); gl.uniform1f(o.uZoom, F.zoom); gl.uniform1f(o.uExpo, F.expo); gl.uniform1f(o.uFlash, F.flash);
      gl.uniform3f(o.uShock, F.shR, F.shA, F.shW); gl.uniform2f(o.uC, F.cx, F.cy);
    }
    tri();
  }

  cv.addEventListener("webglcontextlost", e => { e.preventDefault(); E.lost = true; });
  cv.addEventListener("webglcontextrestored", () => location.reload());
  addEventListener("resize", () => { ASPECT = innerWidth / Math.max(1, innerHeight); frames = keys.map(viewOf); resize(); measure(); E.moved = true; });
  if ("ResizeObserver" in window) new ResizeObserver(() => { measure(); E.moved = true; }).observe(document.body);
  addEventListener("scroll", () => { E.moved = true; }, { passive: true });
  if (FINE && !REDUCED) addEventListener("pointermove", e => { E.mx = e.clientX / innerWidth * 2 - 1; E.my = e.clientY / innerHeight * 2 - 1; E.moved = true; }, { passive: true });
  resize(); measure(); E.s = targetS();
  if (!REDUCED && !WARP.launch) E.boost = WARP.jump ? 1.15 : 0.7;
  WARP.boost = out => { E.warpOut = out; E.moved = true; };
  if (!WARP.launch || !fxOk) draw(performance.now());
  document.documentElement.classList.add("has-sky");

  /* boucle : à la cadence de l'écran dès que quelque chose bouge ; au repos, la scène vit doucement ; sur les autres pages, on ne
   * dessine que pendant le défilement */
  let prev = performance.now();
  function frame(now) {
    requestAnimationFrame(frame);
    if (document.hidden || E.paused) { prev = now; Q.n = 0; return; }
    Q.raf += (clamp(now - (Q.last || now), 4, 40) - Q.raf) * 0.05; Q.last = now;
    if (now - E.last < (Q.half ? 13 : 4)) return;
    const dt = Math.min(0.1, (now - prev) / 1000);
    prev = now;
    const flying = E.step ? E.step(Math.min(0.25, dt)) : false;      // le décollage tient les commandes
    if (!flying) {
      const goal = targetS();
      const before = E.s;
      E.s = REDUCED ? goal : E.s + (goal - E.s) * (1 - Math.exp(-dt * 3.2));
      E.v = REDUCED ? 0 : E.v + ((E.s - before) / Math.max(dt, 1e-3) - E.v) * 0.25;
      E.boost = E.warpOut ? Math.min(1.2, E.boost + dt * 2.4) : Math.max(0, E.boost - dt * (WARP.jump ? 0.5 : 0.8));
      E.far = Math.abs(goal - E.s) > 1e-4 || Math.abs(E.v) > 1e-3;
    }
    wobble[0] += ((E.mx || 0) - wobble[0]) * 0.05; wobble[1] += ((E.my || 0) - wobble[1]) * 0.05;
    const busy = flying || E.far || E.boost > 0 || E.moved;
    if (!busy) {
      Q.n = 0;                                                     // au repos, l'écart entre deux images est voulu : il ne dit rien de la carte graphique
      if (!HOME || REDUCED) return;                                // pages de lecture : rien ne bouge seul
      if (now - E.last < (LOW ? 66 : 33)) return;
    }
    const gap = now - E.last;
    E.moved = false; E.last = now;
    draw(now);
    if (busy) adapt(gap, now);
    onTick.forEach(f => f(E));
  }
  const onTick = [];
  /* La définition du fond s'adapte, seulement pendant qu'on dessine en continu : si les images s'espacent, RS baisse ; si tout est
   * fluide, il remonte (jamais pendant le décollage : changer de taille se verrait). Si baisser ne change rien (écran ou économie
   * d'énergie limités à 30 images par seconde), on revient à la meilleure définition et on n'y touche plus. */
  const Q = { ema: 16.7, n: 0, since: 0, raf: 16.7, last: 0, half: false, was: 0, from: 1, fail: 0, lock: false, slow: 0 };
  function adapt(gap, now) {
    if (gap > 90 && ++Q.slow < 6) return;                         // une image isolée (chargement, onglet) ne mesure rien ; six de suite, si
    if (gap <= 90) Q.slow = 0;
    Q.ema = Q.n ? Q.ema + (gap - Q.ema) * 0.12 : gap; Q.n++;
    if (Q.lock || Q.n < (E.on ? 14 : 30) || now - Q.since < (E.on ? 350 : 1200)) return;
    let next = RS;
    if (Q.was && Q.ema > Q.was * 0.93 && Math.abs(Q.ema - 33.4) < 3) Q.fail++; else { Q.fail = 0; Q.from = RS; }
    if (Q.fail >= 2) { next = Q.from; Q.lock = true; }
    else {
      Q.was = 0;
      if (Q.ema > 21 && RS > RSMIN) { next = Math.max(RSMIN, RS * clamp(Math.sqrt(16.7 / Q.ema), 0.7, 0.9)); Q.was = Q.ema; }
      else if (Q.ema < 17.8 && RS < 1 && !E.on) next = Math.min(1, RS * 1.12);
      else if (Q.raf < 12 && Q.ema > Q.raf * 1.35) Q.half = true;  // écran 120 Hz et plus que la carte ne suit pas : 60 images régulières valent mieux que 90 en saccades
    }
    if (next !== RS) { RS = next; targets(); Q.n = 0; Q.since = now; E.moved = true; if (!Q.lock) store.set("wakey-rs", RS.toFixed(2)); }
  }
  requestAnimationFrame(frame);

  /* ---------- le son : un bourdonnement d'espace et le souffle de la vitesse (synthétisés, activés par défaut) ---------- */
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
    /* le décollage : un bip par seconde du compte à rebours, le grondement de la mise à feu, le choc sourd de l'arrivée */
    function bip(last) {
      if (!on || !ctx) return;
      const t = ctx.currentTime, o = ctx.createOscillator(), g = ctx.createGain(); o.type = "sine"; o.frequency.setValueAtTime(last ? 880 : 587, t);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.16, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.34);
      o.connect(g).connect(master); o.start(t); o.stop(t + 0.4);
    }
    function boum(k) {
      if (!on || !ctx) return;
      const t = ctx.currentTime, o = ctx.createOscillator(), g = ctx.createGain(); o.type = "sine"; o.frequency.setValueAtTime(130, t); o.frequency.exponentialRampToValueAtTime(28, t + 0.9);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.8 * k, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.5);
      o.connect(g).connect(master); o.start(t); o.stop(t + 1.6);
    }
    /* page cachée (autre onglet, téléphone verrouillé) : silence, et ça reprend au retour */
    document.addEventListener("visibilitychange", () => { if (!ctx) return; if (document.hidden) ctx.suspend(); else if (on) ctx.resume(); });
    return { set, speed, whoosh, bip, boum, get on() { return on; }, get live() { return Boolean(ctx) && ctx.state === "running"; } };
  })();
  onTick.push(e => Sound.speed(clamp(Math.abs(e.v) * 0.9 + e.charge * 0.6 + e.boost, 0, 1)));
  if (window.WAKEY_CALME.sys || REDUCED) {          // l'appareil demande moins d'animations : les effets se coupent d'un clic (et se remettent)
    const fx = document.createElement("button");
    fx.type = "button"; fx.className = "sound effets-btn"; fx.setAttribute("aria-pressed", String(!REDUCED));
    fx.innerHTML = '<span aria-hidden="true" class="fx-ico">✨</span><span class="fx-txt"></span>';
    fx.querySelector(".fx-txt").textContent = REDUCED ? "Activer les effets" : "Couper les effets";
    fx.title = REDUCED ? "Retrouver le voyage complet" : "Passer au voyage sobre, presque sans mouvement"; fx.setAttribute("aria-label", "Effets visuels complets");
    fx.addEventListener("click", () => { store.set("wakey-effets", REDUCED ? "1" : "0"); location.reload(); });
    document.body.append(fx);
  }
  const sndBtn = $("#sound");
  if (sndBtn) {
    const show = () => { sndBtn.setAttribute("aria-pressed", String(Sound.on)); sndBtn.querySelector("span").textContent = Sound.on ? "Son activé" : "Son coupé"; };
    sndBtn.hidden = false;
    sndBtn.addEventListener("click", () => { Sound.set(!Sound.on); store.set("wakey-son", Sound.on ? "1" : "0"); show(); });
    /* activé par défaut, sauf si tu l'as coupé (ou si les effets sont coupés). Les navigateurs ne le laissent partir qu'au premier
     * geste : on essaie à chaque clic, doigt levé ou touche jusqu'à ce qu'il parte. Le bouton du son, lui, ne fait que le couper. */
    const son = store.get("wakey-son");
    if (HOME && (son === "1" || (son !== "0" && !REDUCED)) && Sound.set(true)) {
      const GESTES = ["pointerdown", "pointerup", "touchend", "click", "keydown"], fini = () => { for (const g of GESTES) removeEventListener(g, geste, true); };
      const geste = e => { if (!Sound.on || Sound.live) { fini(); return; } if (e.target instanceof Node && sndBtn.contains(e.target)) return; Sound.set(true); };
      for (const g of GESTES) addEventListener(g, geste, { capture: true, passive: true });
    }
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

  /* ---------- Le décollage automatique ----------
   * À l'ouverture de l'accueil : le soleil se lève derrière la planète, le titre s'allume, 3, 2, 1, mise à feu, le tunnel
   * d'hyperespace, puis l'arrivée devant la première escale. Rien à toucher, et rien d'autre à faire pendant ces 7 secondes : la
   * page est masquée et le défilement tenu (seul le bouton du son répond). En venant d'une autre page du site, on arrive déjà en
   * hyperespace : 2,5 secondes. Pas de décollage pour un lien vers une partie de la page (/#jeux), un retour en arrière, ou
   * quand les effets sont coupés.
   * Une seule horloge (t) : la 3D (fx) et les textes (WAAPI, en pause, calés sur t) avancent ensemble, à toute cadence d'image. */
  const VOL = (() => {
    const K = { titre: 0.45, compte: 1.3, pas: 0.7, feu: 3.4, tunnel: 4.05, saut: 4.9, sortie: 5.75, fin: 7.5 };
    const seg = (t, a, b) => clamp((t - a) / (b - a), 0, 1);
    const out3 = x => 1 - Math.pow(1 - x, 3), outExpo = x => (x >= 1 ? 1 : 1 - Math.pow(2, -10 * x));
    const bump = (t, at, up, down) => (t < at ? smooth(seg(t, at - up, at)) : Math.exp(-(t - at) / down));
    const html = document.documentElement, sec = $(".launch"), count = $("#count"), hero = stops[0];
    let t = 0, seen = 0, run = false, wait = false, dist = 0, sLand = 1, landed = 0, anims = [], marks = [], lockY = 0, guard = 0, bars = null, words = null, title0 = "";

    /* tout ce que la 3D doit savoir à l'instant t */
    function fx(t) {
      const c = Math.pow(seg(t, K.compte + 0.5, K.feu), 2), after = t - K.feu, ex = t - K.sortie;
      const tun = smooth(seg(t, K.feu + 0.22, K.tunnel + 0.2)) * (1 - smooth(seg(t, K.sortie - 0.03, K.sortie + 0.3)));
      const go = Math.pow(seg(t, K.feu - 0.1, K.tunnel + 0.35), 2), brake = ex > 0 ? Math.exp(-ex * 4.4) : 1;
      const speed = (c * 0.05 + go) * brake;
      const flash = Math.max(bump(t, K.feu + 0.05, 0.09, 0.22) * 0.75, bump(t, K.sortie, 0.14, 0.22) * 0.28);
      const sh2 = ex > 0;
      return {
        speed, tun, dist,
        dy: -25 * (1 - out3(seg(t, 0.1, K.feu))), veil: 1 - smooth(seg(t, K.feu, K.feu + 0.5)) * (1 - smooth(seg(t, K.sortie + 0.5, K.fin))),
        shake: c * 0.3 + (after > 0 ? Math.exp(-after * 1.7) * 1.15 + 0.22 * go * brake : 0),
        fov: (1 - c * 0.12) * (1 + 0.75 * smooth(seg(t, K.feu, K.tunnel + 0.2)) * (ex > 0 ? 1 - outExpo(seg(ex, 0, 1.35)) : 1)),
        warp: clamp(c * 0.25 + go * brake, 0, 1), trait: clamp(c * 0.35 + go * 1.15, 0, 1.15) * (ex > 0 ? Math.exp(-ex * 3.2) : 1), len: 0.05 + 2.7 * go * brake + c * 0.25,
        hue: seg(t, K.tunnel - 0.3, K.sortie), exit: Math.pow(seg(t, K.tunnel + 0.45, K.sortie + 0.05), 3.2),
        spin: 0.55 * seg(t, K.feu, K.sortie) + 0.9 * Math.pow(seg(t, K.tunnel, K.sortie), 2), roll: Math.sin(Math.PI * seg(t, K.feu, K.sortie + 0.9)) * -0.16,
        cx: Math.sin(t * 1.7) * 0.05 * tun, cy: Math.cos(t * 1.3) * 0.035 * tun,
        zoom: c * 0.035 + bump(t, K.feu + 0.18, 0.2, 0.35) * 0.24 + 0.10 * tun + bump(t, K.sortie, 0.14, 0.22) * 0.30,
        ab: 0.004 + c * 0.016 + bump(t, K.feu + 0.1, 0.12, 0.5) * 0.05 + 0.030 * tun + bump(t, K.sortie, 0.1, 0.4) * 0.05,
        shR: sh2 ? out3(seg(ex, 0, 1.15)) * 1.5 : out3(seg(after, 0, 1)) * 1.35, shW: sh2 ? 0.10 + 0.10 * seg(ex, 0, 1) : 0.05 + 0.13 * seg(after, 0, 1),
        shA: sh2 ? 0.075 * (1 - seg(ex, 0, 1.15)) : after > 0 ? 0.13 * (1 - seg(after, 0, 1)) : 0,
        flash: K.court ? Math.max(flash, Math.exp(-seen * 5) * 0.8) : flash, expo: K.court ? 1 : smooth(seg(seen, 0, 1.1)), rays: 0.35 + 0.75 * out3(seg(t, 0.2, 2.6)) + c * 0.7,
        glow: 0.5 + c * 0.35 + 0.18 * tun + bump(t, K.sortie, 0.2, 0.6) * 0.35, strie: (0.55 * out3(seg(t, 0.2, 2)) + c * 0.5 + tun * 0.35) * (1 - smooth(seg(t, K.sortie + 0.5, K.fin))),
      };
    }
    /* où est la caméra sur le trajet : au départ, puis elle s'élance ; à la sortie elle fonce vers l'escale et freine */
    const place = t => (t < K.saut ? 0.44 * Math.pow(seg(t, K.feu - 0.05, K.tunnel + 0.3), 2.2) : sLand - (sLand - 0.52) * (1 - outExpo(seg(t, K.sortie - 0.12, K.fin))));

    /* l'arrivée : la première escale bien cadrée (son contenu à l'écran, l'astre à côté ou au-dessus) */
    function landY() {
      const tag = $(".stop", hero) || hero, box = $(".hero-text", hero) || hero, vh = innerHeight, nav = 76;
      const free = Math.max(0, vh - nav - box.offsetHeight);
      return Math.max(0, Math.round(topOf(tag) - (ASPECT < 0.95 ? vh * 0.36 : nav + Math.max(12, free * 0.45))));
    }

    /* ---- les textes ---- */
    const A = (el, kf, at, dur, easing, fill) => { if (!el || !el.animate) return; const a = el.animate(kf, { delay: at * 1000, duration: dur * 1000, easing: easing || "linear", fill: fill || "both" }); a.pause(); a.currentTime = 0; anims.push(a); };
    const SORT = "cubic-bezier(.6,0,.9,.35)";                      // les sorties ne s'appliquent qu'à partir de leur heure (fill forwards)
    function scene() {
      const h1 = $("h1", sec), logo = $(".launch-logo", sec), lead = $(".launch-lead", sec), port = ASPECT < 0.95;
      if (!K.court) {
        if (!words) {                                              // un mot = un bloc : l'approche des lettres reste celle de la police
          title0 = h1.innerHTML; h1.setAttribute("aria-label", h1.textContent);
          h1.innerHTML = h1.textContent.split(" ").map(w => `<span class="mot" aria-hidden="true">${w}</span>`).join(" ");
          words = $$(".mot", h1);
        }
        const cx = innerWidth / 2, cy = innerHeight * 0.5;
        A(logo, [{ opacity: 0, transform: "scale(.4)" }, { opacity: 1, transform: "none" }], 0.25, 1, "cubic-bezier(.2,1.3,.4,1)");
        words.forEach((w, i) => {
          A(w, [{ opacity: 0, transform: "translateY(.42em) scale(.94)", color: "#ff8a2a" }, { opacity: 1, transform: "none", color: "#ffc36b", offset: 0.55 }, { opacity: 1, transform: "none", color: "#ffffff" }], K.titre + i * 0.13, 1.15, "cubic-bezier(.16,.84,.28,1)");
          const b = w.getBoundingClientRect(), dx = b.left + b.width / 2 - cx, dy = b.top + b.height / 2 - cy, z = 3.4 + i * 0.35;       // à la mise à feu, chaque mot passe de part et d'autre du vaisseau
          A(w, [{ transform: "none", opacity: 1 }, { opacity: 1, offset: 0.3 }, { opacity: 0, offset: 0.82 }, { transform: `translate3d(${(dx * z).toFixed(0)}px,${(dy * z - 40).toFixed(0)}px,0) scale(${z})`, opacity: 0 }], K.feu + 0.02 + i * 0.02, 0.52, SORT, "forwards");
        });
        A(lead, [{ opacity: 0, transform: "translateY(18px)" }, { opacity: 1, transform: "none" }], K.titre + 0.55, 0.9, "cubic-bezier(.16,.84,.28,1)");
        A(lead, [{ opacity: 1, transform: "none" }, { opacity: 0, transform: "translateY(46vh) scale(2.6)" }], K.feu, 0.45, SORT, "forwards");
        A(logo, [{ opacity: 1, transform: "none" }, { opacity: 0, transform: "translateY(-60vh) scale(3.6)" }], K.feu, 0.5, SORT, "forwards");
        if (count) {
          A(count, [{ opacity: 0, transform: "scale(.7)" }, { opacity: 1, transform: "none" }], K.compte - 0.35, 0.5, "cubic-bezier(.2,1.3,.4,1)");
          A(count, [{ opacity: 1, transform: "none" }, { opacity: 0, transform: "scale(5)" }], K.feu, 0.5, "cubic-bezier(.3,.6,.4,1)", "forwards");
          A($(".p", count), [{ strokeDashoffset: 289.03 }, { strokeDashoffset: 0 }], K.compte, K.feu - K.compte, "cubic-bezier(.5,.1,.7,.9)");
          $$("b", count).forEach((b, i) => {
            const at = K.compte + i * K.pas;
            A(b, [{ opacity: 0, transform: "scale(2.1)" }, { opacity: 1, transform: "none", offset: 0.28 }, { opacity: 1, transform: "none", offset: 0.72 }, { opacity: 0, transform: "scale(.6)" }], at, K.pas, "cubic-bezier(.3,.1,.3,1)");
          });
          $$("i", count).forEach((o, i) => A(o, [{ opacity: 0.9, transform: "scale(1)" }, { opacity: 0, transform: "scale(1.95)" }], K.compte + i * K.pas, K.pas * 1.25, "cubic-bezier(.1,.6,.3,1)"));
        }
      }
      // l'arrivée : la première escale s'assemble devant soi, de gauche à droite, pendant que la planète freine
      const parts = [...$$(".hero-text > *", hero), $(".hero-visual", hero)].filter(Boolean);
      parts.forEach((el, i) => {
        const vis = el.classList.contains("hero-visual");
        A(el, [{ opacity: 0, transform: vis ? `perspective(1200px) translate3d(${port ? 0 : 90}px,30px,-420px) rotateY(${port ? 0 : -22}deg)` : "translateY(34px) scale(1.07)" }, { opacity: 1, offset: 0.6 }, { opacity: 1, transform: vis ? "perspective(1200px) translate3d(0,0,0) rotateY(0deg)" : "none" }],
          K.sortie + 0.34 + (vis ? 0.12 : i * 0.075), vis ? 1.25 : 0.85, "cubic-bezier(.16,.84,.28,1)");
      });
      A($("#nav"), [{ opacity: 0, transform: "translateY(-100%)" }, { opacity: 1, transform: "none" }], K.sortie + 0.75, 0.7, "cubic-bezier(.16,.84,.28,1)");
      // les bandes de cinéma se referment au lancement et s'ouvrent à l'arrivée
      if (bars) bars.forEach((b, i) => A(b, [{ transform: "none" }, { transform: `translateY(${i ? 100 : -100}%)` }], K.sortie + 0.25, 0.8, "cubic-bezier(.6,0,.2,1)"));
    }

    /* ---- la page est tenue pendant le vol ---- */
    const KEYS = new Set([" ", "ArrowDown", "ArrowUp", "ArrowLeft", "ArrowRight", "PageDown", "PageUp", "Home", "End"]);
    const stopEv = e => { if (!(e.target.closest && e.target.closest("#sound"))) { e.preventDefault(); e.stopPropagation(); } };
    const stopKey = e => {
      if (e.target.closest && e.target.closest("#sound") && (e.key === " " || e.key === "Enter")) return;
      e.stopImmediatePropagation(); if (KEYS.has(e.key) || (e.key.toLowerCase() === "k" && (e.ctrlKey || e.metaKey))) e.preventDefault();
    };
    const stopScroll = () => { if (Math.abs(scrollY - lockY) > 1) scrollTo({ top: lockY, behavior: "instant" }); };
    const OPT = { passive: false, capture: true };
    function hold(on) {
      const f = on ? addEventListener : removeEventListener;
      f("wheel", stopEv, OPT); f("touchmove", stopEv, OPT); f("click", stopEv, OPT); f("keydown", stopKey, true); f("scroll", stopScroll, { passive: true });
    }
    const jump = y => { lockY = y; scrollTo({ top: y, behavior: "instant" }); };

    function start(mode, now) {
      if (!fxOk || !sec || !hero || E.on) return false;
      K.court = mode === "court";
      window.WAKEY_VOL = true; html.classList.remove("arrive", "jump"); html.classList.add("decollage"); html.classList.remove("escale");
      if (!bars) { bars = ["haut", "bas"].map(c => { const d = document.createElement("div"); d.className = "vol-bande " + c; d.setAttribute("aria-hidden", "true"); document.body.append(d); return d; }); }
      hold(true); jump(0);
      E.on = true; run = false; wait = true; landed = 0; dist = 0; t = K.court ? K.tunnel + 0.2 : 0; seen = 0;
      marks = K.court ? [] : [[K.compte, () => Sound.bip()], [K.compte + K.pas, () => Sound.bip()], [K.compte + 2 * K.pas, () => Sound.bip(true)], [K.feu - 0.12, () => { Sound.boum(1); Sound.whoosh(); }]];
      marks.push([K.sortie - 0.02, () => Sound.boum(0.7)]);
      clearTimeout(guard); E.fx = fx(t);
      const go = () => { if (wait) { wait = false; anims.forEach(a => a.cancel()); anims = []; scene(); run = true; prev = performance.now(); } };
      if (now) { go(); return true; }
      // « quand la page est chargée » : polices et images là, la carte graphique prête ; au pire 2,5 secondes
      const loaded = document.readyState === "complete" ? Promise.resolve() : new Promise(r => addEventListener("load", r, { once: true }));
      Promise.race([Promise.all([loaded, document.fonts ? document.fonts.ready : 0]), new Promise(r => setTimeout(r, 2500))]).then(go);
      return true;
    }
    function land() {                                              // au cœur du tunnel, sans que rien ne se voie : la page passe à la première escale
      landed = 1; html.classList.add("escale"); measure(); jump(landY()); sLand = targetS();
    }
    function end() {
      if (!E.on) return;
      if (!landed) land();
      E.on = run = wait = false; E.fx = null; E.charge = 0; E.boost = 0; E.v = 0; E.s = targetS(); E.moved = true;
      hold(false); clearTimeout(guard);
      html.classList.remove("decollage", "escale"); anims.forEach(a => a.cancel()); anims = [];
      sec.style.translate = "";
      if (words) { const h1 = $("h1", sec); h1.innerHTML = title0; h1.removeAttribute("aria-label"); words = null; }
      window.WAKEY_VOL = false; dispatchEvent(new Event("wakey:pose"));
    }
    function step(dt) {
      if (!E.on) return false;
      seen += dt; if (run) t += dt;
      if (t >= K.fin) { end(); return false; }
      if (!landed && t >= K.saut) { land(); }
      while (marks.length && t >= marks[0][0]) marks.shift()[1]();
      E.fx = fx(t); dist += E.fx.speed * dt * 3.1; E.fx.dist = dist;
      E.s = place(t); E.v = 0; E.charge = E.fx.warp; E.boost = 0;
      anims.forEach(a => { a.currentTime = t * 1000; });
      const k = E.fx.shake * (t < K.saut ? 1 : 0) * 5; sec.style.translate = k > 0.05 ? `${(Math.sin(t * 83) * k).toFixed(2)}px ${(Math.sin(t * 97 + 1) * k).toFixed(2)}px` : "";
      if (run && !guard) guard = setTimeout(() => { if (!document.hidden) end(); }, 16000);      // garde-fou : un appareil à bout de souffle n'est jamais bloqué
      return true;
    }
    return { start, step, end, K, fx, get t() { return t; }, seek(x) { while (t < x - 1e-6 && E.on) step(Math.min(1 / 60, x - t)); }, get wait() { return wait; } };
  })();
  E.step = dt => VOL.step(dt);
  if (WARP.launch) {
    if ("scrollRestoration" in history) { history.scrollRestoration = "manual"; addEventListener("pagehide", () => { history.scrollRestoration = "auto"; }); }
    if (!VOL.start(WARP.launch)) { sansVol(); draw(performance.now()); }
  }
  /* « Revoir le décollage » ; quand les effets sont coupés, le même bouton remet le voyage complet sur ce navigateur */
  const again = $("#launch");
  if (again && HOME) {
    if (REDUCED) again.textContent = "✨ Lancer le voyage complet";
    if (REDUCED || fxOk) again.hidden = false;
    again.addEventListener("click", () => { if (REDUCED) { store.set("wakey-effets", "1"); scrollTo(0, 0); location.reload(); } else VOL.start("long", true); });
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
  if (/[?&]film\b/.test(location.search)) E.paused = true;
  if (E.paused) window.__espace = { E, draw, measure, targetS, VOL, taille: () => ({ W, H, px, RS, sw, sh }), marks: () => ({ arrive, leave, endY }), onTick };
})();

/* ---------- Le curseur, sur toutes les pages ----------
 * Un point de lumière pile sous la souris, un anneau qui le suit avec un peu d'inertie, une traînée de poussière d'étoiles
 * quand on bouge, une onde et une gerbe d'étincelles au clic. Sur un bouton ou un lien, l'anneau s'agrandit et se laisse
 * attirer vers son centre. Le vrai curseur revient dans les champs de texte. Seulement avec une souris (pas au doigt),
 * et rien du tout avec « réduire les animations » : le curseur du système reste alors. */
(function () {
  "use strict";
  if (window.WAKEY_CALME.reduced || !matchMedia("(hover: hover) and (pointer: fine)").matches) return;
  const html = document.documentElement;
  const dot = document.createElement("div"), ring = document.createElement("div"), cv = document.createElement("canvas");
  dot.className = "curseur-point"; ring.className = "curseur-anneau"; cv.className = "curseur-poussiere";
  for (const el of [cv, ring, dot]) { el.setAttribute("aria-hidden", "true"); document.body.append(el); }
  const g = cv.getContext("2d");
  let W = 0, H = 0, px = 1;
  const size = () => { px = Math.min(devicePixelRatio || 1, 2); W = innerWidth; H = innerHeight; cv.width = W * px; cv.height = H * px; };
  size(); addEventListener("resize", size);

  const P = { x: -100, y: -100 }, R = { x: -100, y: -100, s: 1 }, last = { x: 0, y: 0, t: 0 };
  let on = false, hover = null, down = false, running = false, carry = 0;
  const sparks = [], waves = [];
  const PLASMA = [98, 228, 255], NEBU = [255, 79, 216], SUN = [255, 200, 110];
  const mix = (a, b, k) => a.map((v, i) => Math.round(v + (b[i] - v) * k));
  const INTERACTIVE = "a[href],button,summary,label[for],select,[role=button],[role=tab],[data-palette],.game,.subject";
  const TEXT = "input:not([type=button]):not([type=submit]):not([type=checkbox]):not([type=radio]):not([type=range]),textarea,[contenteditable=''],[contenteditable=true]";

  function spark(x, y, vx, vy, life, big) {
    if (sparks.length > 180) sparks.shift();
    const k = Math.random();
    sparks.push({ x, y, vx, vy, life, t: 0, r: (big ? 1.6 : 0.8) + Math.random() * (big ? 1.8 : 1.3), c: k > 0.92 ? SUN : mix(PLASMA, NEBU, k) });
  }
  function wake() { if (!running) { running = true; requestAnimationFrame(loop); } }

  addEventListener("pointermove", e => {
    if (e.pointerType && e.pointerType !== "mouse") return;
    P.x = e.clientX; P.y = e.clientY;
    if (!on) { on = true; R.x = P.x; R.y = P.y; last.x = P.x; last.y = P.y; html.classList.add("curseur"); }
    const t = e.target;
    const field = t.closest && t.closest(TEXT);
    html.classList.toggle("curseur-texte", Boolean(field));
    hover = field ? null : (t.closest && t.closest(INTERACTIVE));
    ring.classList.toggle("vise", Boolean(hover));
    // la traînée : une étincelle tous les quelques pixels parcourus, qui part un peu à l'opposé du mouvement
    const dx = P.x - last.x, dy = P.y - last.y, d = Math.hypot(dx, dy);
    carry += d;
    let n = 0;
    while (carry > 7 && n < 4) {
      carry -= 7; n++;
      const k = Math.random();
      spark(last.x + dx * k, last.y + dy * k, -dx * 0.6 + (Math.random() - 0.5) * 40, -dy * 0.6 + (Math.random() - 0.5) * 40 + 12, 0.45 + Math.random() * 0.5, false);
    }
    last.x = P.x; last.y = P.y;
    wake();
  }, { passive: true });
  addEventListener("pointerdown", e => {
    if (!on || (e.pointerType && e.pointerType !== "mouse")) return;
    down = true; ring.classList.add("presse");
    waves.push({ x: e.clientX, y: e.clientY, t: 0 });
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2 + Math.random() * 0.3, v = 110 + Math.random() * 170;
      spark(e.clientX, e.clientY, Math.cos(a) * v, Math.sin(a) * v, 0.5 + Math.random() * 0.4, true);
    }
    wake();
  }, { passive: true });
  addEventListener("pointerup", () => { down = false; ring.classList.remove("presse"); wake(); }, { passive: true });
  // la souris sort de la fenêtre (ou passe dans une vidéo intégrée) : le curseur s'efface
  document.addEventListener("mouseout", e => { if (!e.relatedTarget) html.classList.add("curseur-dehors"); });
  document.addEventListener("mouseover", () => html.classList.remove("curseur-dehors"));
  addEventListener("blur", () => html.classList.add("curseur-dehors"));

  let prev = performance.now();
  function loop(now) {
    const dt = Math.min(0.05, (now - prev) / 1000); prev = now;
    // l'anneau suit le point ; sur un bouton, il est attiré vers son centre
    let tx = P.x, ty = P.y;
    if (hover && hover.isConnected) {
      const b = hover.getBoundingClientRect();
      if (b.width < 420 && b.height < 160) { tx += (b.left + b.width / 2 - P.x) * 0.35; ty += (b.top + b.height / 2 - P.y) * 0.35; }
    }
    const k = 1 - Math.exp(-dt * 16);
    R.x += (tx - R.x) * k; R.y += (ty - R.y) * k;
    dot.style.transform = `translate3d(${P.x}px,${P.y}px,0)`;
    ring.style.transform = `translate3d(${R.x}px,${R.y}px,0)`;
    // la poussière d'étoiles et les ondes
    g.setTransform(px, 0, 0, px, 0, 0);
    g.clearRect(0, 0, W, H);
    g.globalCompositeOperation = "lighter";
    for (let i = sparks.length - 1; i >= 0; i--) {
      const s = sparks[i];
      s.t += dt;
      if (s.t >= s.life) { sparks.splice(i, 1); continue; }
      s.vx *= 1 - dt * 2.6; s.vy *= 1 - dt * 2.6;
      s.x += s.vx * dt; s.y += s.vy * dt;
      const a = 1 - s.t / s.life, r = s.r * (0.5 + a * 0.5);
      g.fillStyle = `rgba(${s.c[0]},${s.c[1]},${s.c[2]},${(a * 0.18).toFixed(3)})`;
      g.beginPath(); g.arc(s.x, s.y, r * 3.2, 0, 6.2832); g.fill();
      g.fillStyle = `rgba(${Math.min(255, s.c[0] + 90)},${Math.min(255, s.c[1] + 90)},${Math.min(255, s.c[2] + 90)},${a.toFixed(3)})`;
      g.beginPath(); g.arc(s.x, s.y, r, 0, 6.2832); g.fill();
    }
    for (let i = waves.length - 1; i >= 0; i--) {
      const w = waves[i];
      w.t += dt;
      if (w.t > 0.6) { waves.splice(i, 1); continue; }
      const q = w.t / 0.6, e = 1 - Math.pow(1 - q, 3);
      g.strokeStyle = `rgba(150,235,255,${(0.7 * (1 - q)).toFixed(3)})`; g.lineWidth = 2 * (1 - q) + 0.5;
      g.beginPath(); g.arc(w.x, w.y, 6 + e * 58, 0, 6.2832); g.stroke();
    }
    g.globalCompositeOperation = "source-over";
    const settled = Math.abs(tx - R.x) < 0.3 && Math.abs(ty - R.y) < 0.3 && !sparks.length && !waves.length;
    if (settled) { running = false; return; }
    requestAnimationFrame(loop);
  }
})();
