/**
 * Subtle pigment drifting across the existing printed landscape. The UVs span the
 * measured felt, so the spotlight and elliptical border track the actual table.
 */
const vertex = `
in vec2 aPosition;
out vec2 vFelt;
uniform vec4 uOutputFrame;
uniform vec4 uOutputTexture;
void main() {
  vec2 p = aPosition * uOutputFrame.zw + uOutputFrame.xy;
  gl_Position = vec4(2.0*p.x/uOutputTexture.x - 1.0,
    (2.0*p.y/uOutputTexture.y - 1.0)*uOutputTexture.z, 0.0, 1.0);
  vFelt = aPosition;
}
`
const fragment = `
in vec2 vFelt;
out vec4 finalColor;
uniform float uTime;
uniform vec2 uLight;
uniform float uAspect;
float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx)*0.1031);
  q += dot(q, q.yzx + 33.3);
  return fract((q.x + q.y)*q.z);
}
float noise(vec2 p) {
  vec2 i=floor(p), f=fract(p);
  f=f*f*(3.0-2.0*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),
             mix(hash(i+vec2(0,1)),hash(i+vec2(1)),f.x),f.y);
}
void main() {
  float radius=length((vFelt-.5)*2.0);
  float mask=1.0-smoothstep(.987,1.0,radius);
  vec2 p=vFelt*vec2(4.6,3.0)+vec2(uTime*.034,-uTime*.012);
  float folds=noise(p*1.4+noise(p*2.6)*.9)*.70 + noise(p*4.7)*.30;
  float mist=smoothstep(.27,.81,folds);
  float grain=hash(floor(vFelt*vec2(730,420)));
  vec2 d=(vFelt-uLight)*vec2(uAspect,1.);
  float light=exp(-dot(d,d)*17.);
  float bronze=exp(-abs(radius-.93)*110.)*.23;
  float alpha=(.055+mist*.16+light*.28+bronze)*mask;
  vec3 color=mix(vec3(.13,.24,.19),vec3(.64,.72,.58),mist);
  color=mix(color,vec3(.99,.74,.34),clamp(light*.86+bronze,0.,1.));
  finalColor=vec4((color+(grain-.5)*.055)*alpha,alpha);
}
`
export function createInkFelt(pixi: typeof import('pixi.js')) {
  const light = new Float32Array([.5,.45])
  const uniforms = new pixi.UniformGroup({
    uTime:{ value:0,type:'f32' }, uLight:{ value:light,type:'vec2<f32>' }, uAspect:{ value:1,type:'f32' },
  })
  const filter = new pixi.Filter({
    glProgram:pixi.GlProgram.from({vertex,fragment,name:'ink-felt'}),resources:{feltUniforms:uniforms},resolution:.5,
  })
  const sprite = new pixi.Sprite(pixi.Texture.WHITE)
  sprite.filters = [filter]
  let targetX=.5, targetY=.45
  return {
    sprite,
    resize(x:number,y:number,width:number,height:number) {
      sprite.position.set(x,y)
      sprite.width=Math.max(1,width)
      sprite.height=Math.max(1,height)
      uniforms.uniforms.uAspect=width / Math.max(1,height)
    },
    aim(x:number,y:number) {
      targetX=Math.max(.06,Math.min(.94,(x-sprite.x)/sprite.width))
      targetY=Math.max(.06,Math.min(.94,(y-sprite.y)/sprite.height))
    },
    tick(dt:number) {
      uniforms.uniforms.uTime = (uniforms.uniforms.uTime + dt / 1000) % 10000
      const fraction=1-Math.exp(-dt/300)
      light[0]+=(targetX-light[0])*fraction
      light[1]+=(targetY-light[1])*fraction
    },
    destroy() { sprite.filters=null; filter.destroy() },
  }
}
