/**
 * El brillo de la funda de plástico, pintado con WebGL como un objeto 3D: la funda son dos láminas soldadas por el borde que se abomban
 * (almohada), con ondulaciones suaves, un par de pliegues y piel de naranja. De ese relieve salen las normales, y con ellas se refleja
 * un estudio de luz (ventanas grandes y suaves) que se mueve al inclinar la funda. Así los reflejos siguen las curvas del plástico
 * en vez de ser bandas rectas. Un solo contexto WebGL para todas las fundas; cada una copia el resultado a su <canvas>.
 */

const VERT = `attribute vec2 a; void main() { gl_Position = vec4(a, 0.0, 1.0); }`

const FRAG = `precision highp float;
uniform vec2 uRes;      // tamaño en píxeles de pantalla (CSS)
uniform float uDpr;
uniform vec2 uTilt;     // -1..1
uniform float uSeed;
uniform float uRadius;
uniform float uSeam;

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7)) + uSeed * 17.13) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}
float fbm(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 3; i++) { s += a * noise(p); p = p * 2.03 + 7.1; a *= 0.5; } return s; }

// distancia hacia dentro desde el canto (rectángulo redondeado); negativa fuera
float inside(vec2 p) {
  vec2 h = uRes * 0.5;
  vec2 q = abs(p - h) - (h - vec2(uRadius));
  return -(length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - uRadius);
}

float crease(vec2 p, vec2 o, vec2 dir, float w) {
  vec2 n = normalize(vec2(-dir.y, dir.x));
  float along = dot(p - o, normalize(dir));
  return exp(-pow(dot(p - o, n) / w, 2.0)) * smoothstep(-260.0, 0.0, along) * smoothstep(260.0, 0.0, along);
}

// relieve en "píxeles de altura"
float height(vec2 p) {
  float d = inside(p);
  // por encima de la costura térmica el plástico es plano (solo la ranura); la bolsa empieza debajo
  float weld = smoothstep(6.0, 9.0, d) * smoothstep(uSeam + 2.0, uSeam + 26.0, p.y);
  float pillow = smoothstep(4.0, 120.0, min(d, p.y - uSeam) + (noise(p / 140.0 + uSeed * 5.0) - 0.5) * 60.0); // la almohada sube desde el canto, irregular
  float h = pillow * 14.0 * weld;
  h += (fbm(p / 300.0 + uSeed) - 0.5) * 11.0 * weld;           // ondulaciones grandes: dan los reflejos anchos
  vec2 o1 = uRes * vec2(0.3 + 0.4 * hash(vec2(3.0, 1.0)), 0.55 + 0.3 * hash(vec2(5.0, 2.0)));
  vec2 o2 = uRes * vec2(0.2 + 0.6 * hash(vec2(7.0, 4.0)), 0.25 + 0.3 * hash(vec2(9.0, 6.0)));
  h -= crease(p, o1, vec2(1.0, -0.35 + 0.7 * hash(vec2(1.0, 8.0))), 18.0) * 2.2 * weld;  // pliegues suaves
  h -= crease(p, o2, vec2(0.6, 1.0), 24.0) * 1.6 * weld;
  h += (noise(p / 5.0) - 0.5) * 0.04 * weld;                    // piel de naranja (apenas)
  return h;
}

// el estudio: ventanas de luz suaves que se desplazan al inclinar la funda
float softbox(vec2 r, vec2 c, vec2 size, float blur) {
  vec2 q = abs(r - c) - size;
  return 1.0 - smoothstep(0.0, blur, max(q.x, q.y));
}

void main() {
  vec2 p = vec2(gl_FragCoord.x, uRes.y * uDpr - gl_FragCoord.y) / uDpr;
  float d = inside(p);
  if (d < 0.0) { gl_FragColor = vec4(0.0); return; }
  float e = 1.0;
  float h = height(p);
  vec3 n = normalize(vec3(-(height(p + vec2(e, 0.0)) - h) * 1.6, -(height(p + vec2(0.0, e)) - h) * 1.6, 1.0));
  vec2 r = n.xy * 2.0 + vec2(uTilt.x, uTilt.y) * 0.5;            // dirección reflejada (pendiente) + giro de la funda
  float env = softbox(r, vec2(-0.26, -0.3), vec2(0.2, 0.1), 0.26) * 1.0       // ventana grande arriba a la izquierda
            + softbox(r, vec2(0.34, -0.1), vec2(0.04, 0.24), 0.12) * 0.55     // tira vertical a la derecha
            + softbox(r, vec2(0.0, 0.45), vec2(0.5, 0.06), 0.3) * 0.15;       // rebote del suelo
  float fres = 0.05 + 0.95 * pow(1.0 - n.z, 3.0);
  vec3 l = normalize(vec3(-0.35 - uTilt.x * 0.6, -0.45 - uTilt.y * 0.5, 1.0));
  float spec = pow(max(dot(n, normalize(l + vec3(0.0, 0.0, 1.0))), 0.0), 90.0) * 0.55;   // brillo puntual de la lámpara
  float rim = (1.0 - smoothstep(0.0, 1.6, d)) * 0.5 + (1.0 - smoothstep(5.0, 7.5, d)) * smoothstep(4.0, 6.0, d) * 0.35; // filo y línea de la soldadura
  float weldBand = (1.0 - smoothstep(6.0, 9.0, d)) * 0.08;      // la soldadura es algo más blanca (esmerilada)
  float light = env * env * (0.42 + fres) + spec + rim + weldBand + 0.03;
  float shade = clamp((1.0 - n.z) * 3.5, 0.0, 0.16);            // las pendientes que no reflejan nada se ven algo más oscuras
  light = clamp(light, 0.0, 0.95) * (0.55 + 0.45 * (1.0 - smoothstep(14.0, 40.0, d))); // sobre el cartel, sin tapar del todo lo que pone
  gl_FragColor = vec4(vec3(light), clamp(light + shade * (1.0 - light), 0.0, 1.0)); // premultiplicado: luz blanca y algo de sombra
}`

let gl: WebGLRenderingContext | null | undefined
let glCanvas: HTMLCanvasElement
let program: WebGLProgram
const uni: Record<string, WebGLUniformLocation | null> = {}

function setup(): WebGLRenderingContext | null {
  if (gl !== undefined) return gl
  glCanvas = document.createElement('canvas')
  gl = glCanvas.getContext('webgl', { premultipliedAlpha: true, preserveDrawingBuffer: true, antialias: false })
  if (!gl) return null
  const shader = (type: number, src: string) => {
    const s = gl!.createShader(type)!
    gl!.shaderSource(s, src)
    gl!.compileShader(s)
    return s
  }
  program = gl.createProgram()!
  gl.attachShader(program, shader(gl.VERTEX_SHADER, VERT))
  gl.attachShader(program, shader(gl.FRAGMENT_SHADER, FRAG))
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return (gl = null)
  gl.useProgram(program)
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW)
  const a = gl.getAttribLocation(program, 'a')
  gl.enableVertexAttribArray(a)
  gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0)
  for (const u of ['uRes', 'uDpr', 'uTilt', 'uSeed', 'uRadius', 'uSeam']) uni[u] = gl.getUniformLocation(program, u)
  return gl
}

/** Pinta el brillo de una funda en su canvas. Devuelve false si no hay WebGL (entonces se queda el brillo de CSS). */
export function paintGloss(target: HTMLCanvasElement, o: { tx: number; ty: number; seed: number; seam: number; radius: number }): boolean {
  const g = setup()
  if (!g) return false
  const w = target.clientWidth
  const h = target.clientHeight
  if (!w || !h) return true
  const dpr = Math.min(devicePixelRatio || 1, 2)
  const W = Math.round(w * dpr)
  const H = Math.round(h * dpr)
  if (glCanvas.width !== W || glCanvas.height !== H) {
    glCanvas.width = W
    glCanvas.height = H
  }
  if (target.width !== W || target.height !== H) {
    target.width = W
    target.height = H
  }
  g.viewport(0, 0, W, H)
  g.uniform2f(uni.uRes, w, h)
  g.uniform1f(uni.uDpr, dpr)
  g.uniform2f(uni.uTilt, o.tx, o.ty)
  g.uniform1f(uni.uSeed, o.seed)
  g.uniform1f(uni.uRadius, o.radius)
  g.uniform1f(uni.uSeam, o.seam)
  g.drawArrays(g.TRIANGLE_STRIP, 0, 4)
  const ctx = target.getContext('2d')
  if (!ctx) return false
  ctx.clearRect(0, 0, W, H)
  ctx.drawImage(glCanvas, 0, 0)
  return true
}
