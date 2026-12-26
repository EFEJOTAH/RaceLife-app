// La lámina holográfica. Cada pegatina es un dibujo a tinta sobre una lámina que devuelve todo el arcoíris: en el dibujo el blanco es lámina
// a la vista, el negro tinta y lo azulado el borde plateado del troquel. Aquí se calcula el color que da la luz. Un solo contexto WebGL pinta todas.
const FRAG = `#version 300 es
precision highp float;
in vec2 v; out vec4 o;
uniform sampler2D art; uniform vec2 L, C; uniform int kind;
float h1(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
vec2 h2(vec2 p){ float n=h1(p); return vec2(n,h1(p+n+7.7)); }
float noise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h1(i),h1(i+vec2(1,0)),f.x),mix(h1(i+vec2(0,1)),h1(i+1.),f.x),f.y); }
vec2 dir(float a){ return vec2(cos(a),sin(a)); }
// el arcoíris de una red de difracción: violeta, azul, cian, verde, amarillo, naranja y magenta, y vuelta a empezar
vec3 rainbow(float t){
  t=fract(t)*7.; const vec3 c[8]=vec3[8](vec3(.36,.2,.96),vec3(.06,.42,1.),vec3(.0,.86,.98),vec3(.16,.95,.42),vec3(.98,.94,.12),vec3(1.,.5,.1),vec3(1.,.16,.56),vec3(.36,.2,.96));
  int i=int(t); return mix(c[i],c[i+1],smoothstep(0.,1.,t-float(i)));
}
void main(){
  vec4 a=texture(art,v); if(a.a<.004){ o=vec4(0); return; }
  // en pequeño, las líneas finas se juntan en gris: ahí se aclaran las medias tintas, como una plantilla más sencilla, y se quita el grano
  float far=smoothstep(1.6,4.5,fwidth(v.x)*900.);
  vec3 k=a.rgb/a.a; float lum=mix(k.g,smoothstep(.22,.74,k.g),far), pale=smoothstep(.12,.3,k.b-k.r), e=1.3/760.;
  vec2 p=v-.5, q=v-C; float ph=0., edge=0.; vec2 D=dir(.9);
  if(kind==0){ // rayos que salen de un punto
    float s=60., r=atan(q.y,q.x)/6.28318*s, n=floor(r); D=dir(n*.7); ph=h1(vec2(n,3.))*.12; edge=smoothstep(.05,.0,min(fract(r),1.-fract(r))*length(q)*4.);
  } else if(kind==1){ // hielo roto
    vec2 u=v*8., i=floor(u), f=fract(u); float d1=9., d2=9.; vec2 id=i;
    for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ vec2 c=vec2(x,y), w=c+h2(i+c)-f; float d=dot(w,w); if(d<d1){ d2=d1; d1=d; id=i+c; } else if(d<d2) d2=d; }
    D=dir(h1(id)*6.283); ph=h1(id+4.)*.14; edge=smoothstep(.08,.0,sqrt(d2)-sqrt(d1));
  } else if(kind==2){ // prismas
    vec2 u=mat2(.7071,-.7071,.7071,.7071)*v*20., i=floor(u), f=fract(u)-.5; float n=abs(f.x)>abs(f.y)?(f.x>0.?0.:1.):(f.y>0.?2.:3.);
    D=dir(n*1.5708+.5); ph=n*.045+h1(i)*.05;
  } else if(kind==3){ // surcos de disco
    float r=length(q); D=normalize(q+1e-4); ph=r*1.1; edge=pow(abs(dot(D,normalize(L+vec2(.12,-.3)))),16.);
  } else { // lisa, con aguas
    ph=noise(v*3.)*.5;
  }
  if(kind==1||kind==2){ ph*=.4; edge*=.6; D*=.35; } // los trozos se insinúan: mandan la foto y el nombre
  // el color corre en bandas anchas por toda la pegatina y se desplaza al inclinarla
  float t=dot(p,vec2(.62,.78))*1.05+dot(L,vec2(.75,.62))*.85+dot(L,D)*.22+ph*.55+noise(p*2.4+L*.6)*.32+.55;
  float lit=.5+.5*cos(6.28318*(dot(p,vec2(-.5,.86))*.75+dot(L,vec2(.9,-.7))*.55+dot(L,D)*.3+ph*.5));
  vec3 foil=mix(rainbow(t),vec3(.86,.93,1.),.16+.1*lit)*(.84+.3*lit);
  // donde la luz da de lleno la lámina se va a plata; donde no, se apaga
  float s=dot(p,normalize(vec2(.8,.6)))-L.x*.6-L.y*.42, sh=exp(-s*s*34.);
  foil=mix(foil,vec3(.93,.97,1.),sh*.6+edge*.2*lit);
  foil*=1.-.07*(1.-far)+.07*(1.-far)*sin(dot(p,vec2(.3,1.))*1500.); // el rayado finísimo de la red
  vec2 g=vec2(texture(art,v+vec2(e,0)).g-texture(art,v-vec2(e,0)).g,texture(art,v+vec2(0,e)).g-texture(art,v-vec2(0,e)).g);
  float gl=0.; for(int n=0;n<2;n++){ float z=n==0?110.:190.; vec2 u=v*z+float(n)*17., i=floor(u), r=h2(i); gl+=pow(max(0.,1.-length(r*2.-1.-L*1.3)*.95),8.)*smoothstep(.3,.05,length(fract(u)-.25-.5*r)); }
  vec3 silver=mix(vec3(.74,.79,.86),rainbow(t*1.6+.2),.3)*(.78+.34*lit)+sh*.25;
  vec3 ink=vec3(.012,.012,.02)+rainbow(t)*.035+sh*.075; // la tinta es negra y con brillo: algo de lámina se le nota
  vec3 col=mix(mix(ink,foil+gl*.9*(1.-far),lum),silver,pale);
  col+=dot(g,vec2(.5,.75))*.12*(1.-far); // un hilo de relieve en el borde de la tinta
  o=vec4(clamp(col,0.,1.)*a.a,a.a);
}`
const VERT = '#version 300 es\nout vec2 v;void main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);v=vec2(p.x,1.-p.y);gl_Position=vec4(p*2.-1.,0,1);}'

type Source = HTMLImageElement | HTMLCanvasElement
interface Lab { gl: WebGL2RenderingContext; at: Record<string, WebGLUniformLocation | null>; tex: Map<Source, WebGLTexture> }
let lab: Lab | null | undefined

function open(): Lab | null {
  const gl = document.createElement('canvas').getContext('webgl2', { premultipliedAlpha: true, antialias: false, preserveDrawingBuffer: true })
  if (!gl) return null
  const prog = gl.createProgram()
  for (const [type, src] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]] as const) {
    const s = gl.createShader(type)!
    gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(prog, s)
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(s))
  }
  gl.linkProgram(prog)
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null
  gl.useProgram(prog)
  gl.canvas.addEventListener('webglcontextlost', () => { lab = undefined })
  return { gl, at: Object.fromEntries(['art', 'L', 'C', 'kind'].map((n) => [n, gl.getUniformLocation(prog, n)])), tex: new Map() }
}

function bind({ gl, tex }: Lab, img: Source) {
  let t = tex.get(img)
  if (t) { gl.bindTexture(gl.TEXTURE_2D, t); tex.delete(img); tex.set(img, t); return }
  t = gl.createTexture()
  gl.bindTexture(gl.TEXTURE_2D, t)
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true)
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img)
  gl.generateMipmap(gl.TEXTURE_2D)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
  for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, p, gl.CLAMP_TO_EDGE)
  tex.set(img, t)
  // solo las de las páginas a la vista; el resto se sueltan
  if (tex.size > 28) { const [old, dead] = tex.entries().next().value!; gl.deleteTexture(dead); tex.delete(old) }
}

export interface Foil { kind: number; from: readonly [number, number] }
/** Pinta la pegatina en su lienzo con la luz en `light` (de −1 a 1 en cada eje). Devuelve si ha podido. */
export function shine(to: HTMLCanvasElement, art: Source, foil: Foil, light: readonly [number, number]): boolean {
  lab ??= open()
  if (!lab) return false
  const { gl, at } = lab, n = to.width
  if (gl.canvas.width !== n) { gl.canvas.width = gl.canvas.height = n; gl.viewport(0, 0, n, n) }
  bind(lab, art)
  gl.uniform2f(at.L, light[0], light[1]); gl.uniform2f(at.C, foil.from[0], foil.from[1]); gl.uniform1i(at.kind, foil.kind)
  gl.drawArrays(gl.TRIANGLES, 0, 3)
  const x = to.getContext('2d')!
  x.clearRect(0, 0, n, n); x.drawImage(gl.canvas, 0, 0)
  return true
}
