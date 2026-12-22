/* HDR target with 4x MSAA -> soft bloom chain -> one tone map. Written small on purpose instead of pulling in the composer. */
import * as T from './lib/three.module.js';
const VS = 'varying vec2 q; void main(){ q=uv; gl_Position=vec4(position.xy,0.,1.); }';
export class Post {
  constructor(r) {
    this.r = r; const o = { type: T.HalfFloatType, depthBuffer: false }; this.main = new T.WebGLRenderTarget(4, 4, { type: T.HalfFloatType, samples: 4 }); this.mip = []; for (let i = 0; i < 5; i++) this.mip.push(new T.WebGLRenderTarget(4, 4, o));
    this.cam = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1); this.quad = new T.Mesh(new T.PlaneGeometry(2, 2)); this.quad.frustumCulled = false; this.sc = new T.Scene(); this.sc.add(this.quad);
    const sm = (f, u, e) => new T.ShaderMaterial(Object.assign({ vertexShader: VS, fragmentShader: f, uniforms: u, depthTest: false, depthWrite: false }, e));
    this.down = sm('varying vec2 q; uniform sampler2D a; uniform vec2 px; uniform float th; void main(){ vec3 c=(texture2D(a,q+px*vec2(-1,-1)).rgb+texture2D(a,q+px*vec2(1,-1)).rgb+texture2D(a,q+px*vec2(-1,1)).rgb+texture2D(a,q+px).rgb)*.25; c=min(max(c,0.),vec3(24.)); if(th>0.){ float l=max(c.r,max(c.g,c.b)); c*=smoothstep(th*.75,th*1.6,l); } gl_FragColor=vec4(c,1.); }', { a: { value: null }, px: { value: new T.Vector2() }, th: { value: 0 } });
    this.up = sm('varying vec2 q; uniform sampler2D a; uniform vec2 px; uniform float k; void main(){ vec3 c=texture2D(a,q).rgb*.25; c+=(texture2D(a,q+vec2(px.x,0)).rgb+texture2D(a,q-vec2(px.x,0)).rgb+texture2D(a,q+vec2(0,px.y)).rgb+texture2D(a,q-vec2(0,px.y)).rgb)*.125; c+=(texture2D(a,q+px).rgb+texture2D(a,q-px).rgb+texture2D(a,q+px*vec2(1,-1)).rgb+texture2D(a,q+px*vec2(-1,1)).rgb)*.0625; gl_FragColor=vec4(c*k,1.); }', { a: { value: null }, px: { value: new T.Vector2() }, k: { value: 1 } }, { blending: T.AdditiveBlending, transparent: true });
    this.out = sm(`varying vec2 q; uniform sampler2D a,b; uniform float ex,bl,sp,fl,vi,ca,alphaOut; uniform vec2 ce; uniform vec3 tint;
      vec3 aces(vec3 x){ x*=.95; const mat3 A=mat3(.59719,.076,.0284,.35458,.90834,.13383,.04823,.01566,.83777), B=mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602); x=A*x; x=(x*(x+.0245786)-.000090537)/(x*(.983729*x+.432951)+.238081); return clamp(B*x,0.,1.); }
      void main(){ vec4 s=texture2D(a,q); vec3 c=s.rgb; vec2 d=(q-ce);
       if(sp>.01){ float m=smoothstep(.16,.75,length(d*vec2(1.,.8)))*sp; float j=fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453); for(int i=0;i<9;i++) c+=texture2D(a,q-d*m*.0085*(float(i)+j)).rgb; c/=10.; }
       if(ca>.01){ c.r=mix(c.r,texture2D(a,q+d*.02*ca).r,.8); c.b=mix(c.b,texture2D(a,q-d*.02*ca).b,.8); }
       c+=texture2D(b,q).rgb*bl; c=max(c,0.)*ex*tint; c=aces(c); c=mix(vec3(dot(c,vec3(.2126,.7152,.0722))),c,1.12);
       c*=1.-vi*smoothstep(.35,.95,length((q-.5)*vec2(1.15,1.))); c=mix(c,vec3(1.,.97,.9),fl);
       c=mix(c*12.92,1.055*pow(max(c,1e-5),vec3(1./2.4))-.055,step(.0031308,c)); c+=(fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453)-.5)/255.; gl_FragColor=vec4(c,mix(1.,s.a,alphaOut)); }`,
      { a: { value: null }, b: { value: null }, ex: { value: 1 }, bl: { value: .5 }, sp: { value: 0 }, fl: { value: 0 }, vi: { value: .38 }, ca: { value: 0 }, ce: { value: new T.Vector2(.5, .5) }, tint: { value: new T.Vector3(1, 1, 1) }, alphaOut: { value: 0 } });
  }
  size(w, h) { this.main.setSize(w, h); this.mip.forEach((m, i) => m.setSize(Math.max(2, w >> (i + 1)), Math.max(2, h >> (i + 1)))); }
  pass(mat, to) { this.quad.material = mat; this.r.setRenderTarget(to); this.r.render(this.sc, this.cam); }
  render(scene, cam, to) {
    const r = this.r, ac = r.autoClear; r.setRenderTarget(this.main); r.clear(); r.render(scene, cam); r.shadowMap.autoUpdate = false; r.autoClear = false;
    let src = this.main; this.mip.forEach((m, i) => { this.down.uniforms.a.value = src.texture; this.down.uniforms.px.value.set(.5 / src.width * 1.6, .5 / src.height * 1.6); this.down.uniforms.th.value = i ? 0 : 1.05; this.pass(this.down, m); src = m; });
    for (let i = this.mip.length - 1; i > 0; i--) { const m = this.mip[i]; this.up.uniforms.a.value = m.texture; this.up.uniforms.px.value.set(1 / m.width, 1 / m.height); this.up.uniforms.k.value = .85; this.pass(this.up, this.mip[i - 1]); }
    this.out.uniforms.a.value = this.main.texture; this.out.uniforms.b.value = this.mip[0].texture; this.pass(this.out, to || null); r.autoClear = ac; r.shadowMap.autoUpdate = true; r.setRenderTarget(null);
  }
}
