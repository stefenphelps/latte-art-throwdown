// Display shader only. The bar stays fixed while the camera and cup rotate.
export const CAFE_SCENE = `
const float WALL_Y = 1.70;
const vec3 BAG_BASE = vec3(-2.05,0.17,0.0);
vec3 barSpace(vec3 p) {
  return vec3(0.848048*p.x-0.529919*p.y,0.529919*p.x+0.848048*p.y,p.z);
}

vec4 landscape(vec2 xz, float layer) {
  vec2 uv = vec2((xz.x+5.0)/9.0,1.0-xz.y/4.5);
  uv = clamp(uv,0.002,0.998);
  return textureLod(uOutside,vec2(uv.x,(uv.y+layer)/3.0),0.0);
}

vec3 cafeWall(vec2 xz,vec3 ray) {
  vec4 frame = textureLod(uWall,vec2(0.5+xz.x/12.0,1.0-xz.y/4.5),0.0);
  if (frame.a >= 0.999) return frame.rgb;

  // Compare the current sight line through the pane with the original
  // viewpoint. More distant layers travel farther behind the fixed frame.
  vec2 reference = (xz-vec2(0.117,3.607))/4.71;
  vec2 view = clamp(ray.xz/ray.y-reference,vec2(-0.9,-0.4),vec2(0.9,0.4));
  vec2 lean = barSpace(uSpoutWorld).xy*vec2(0.15,0.08);
  vec3 sky = landscape(xz+view*1.45+lean*0.20,0.0).rgb;
  vec4 ridge = landscape(xz+view*0.78+lean*0.60,1.0);
  vec4 trees = landscape(xz+view*0.25+lean,2.0);
  vec3 hills = mix(sky,ridge.rgb,ridge.a);
  return mix(mix(hills,trees.rgb,trees.a),frame.rgb,frame.a);
}

float counterLight(vec2 xy) {
  vec2 dp = xy-BAG_BASE.xy;
  float contact = length(dp/vec2(0.59,0.41));
  float shadow = length((dp+vec2(0.14,0.28))/vec2(0.67,0.69));
  float light = 1.0-0.38*(1.0-smoothstep(0.78,1.28,contact))
                   -0.18*(1.0-smoothstep(0.68,1.17,shadow));
  float pane = xy.x+0.32*(WALL_Y-xy.y);
  float sun = smoothstep(-3.2,-2.85,pane)*(1.0-smoothstep(1.55,1.94,pane));
  sun *= smoothstep(0.01,0.19,abs(pane+0.64));
  return light*(0.89+sun*0.13)*(0.76+0.24*smoothstep(0.0,0.25,WALL_Y-xy.y));
}

// Rounded, filled pouch with inset side gussets and a pinched heat seal.
float pouch(vec3 p) {
  float z = clamp(p.z,0.0,1.84);
  float neck = smoothstep(1.06,1.67,z);
  float depth = mix(0.326+0.05*sin(z*2.35),0.025,neck);
  float width = 0.55+0.045*neck-0.048*(1.0-smoothstep(0.0,0.16,z));
  float fold = max(0.0,1.0-abs(p.y)/max(depth,0.05));
  width -= 0.092*fold*(1.0-neck)*smoothstep(0.02,0.33,z);
  depth -= (0.10*p.x*p.x+0.026*max(0.0,1.0-abs(z+abs(p.x)-0.58)*13.0))*(1.0-neck);
  float radius = mix(0.095,0.013,neck);
  vec3 q = abs(p-vec3(0.0,0.0,0.92))-vec3(width,depth,0.92)+radius;
  return length(max(q,0.0))+min(max(q.x,max(q.y,q.z)),0.0)-radius;
}

vec3 pouchColor(vec3 p,vec3 rd) {
  vec2 e = vec2(0.003,0.0);
  vec3 n = normalize(vec3(pouch(p+e.xyy)-pouch(p-e.xyy),
                          pouch(p+e.yxy)-pouch(p-e.yxy),
                          pouch(p+e.yyx)-pouch(p-e.yyx)));
  vec2 uv = vec2(0.5+p.x/1.10,1.0-(p.z-0.05)/1.48);
  vec3 paper = textureLod(uBag,p.y<0.0 ? uv : vec2(0.02),0.0).rgb;
  float light = dot(n,normalize(vec3(-0.45,-0.62,0.67)));
  vec3 color = paper*(0.63+0.38*smoothstep(-0.6,0.52,light));
  color += 0.14*max(0.0,n.z)+0.07*smoothstep(0.74,0.96,light);
  color *= 0.76+0.24*smoothstep(0.0,0.18,p.z);
  if (p.z>1.67) {
    color *= 0.84+0.08*sin(p.x*195.0);
    color += 0.15*smoothstep(1.8,1.82,p.z);
  }
  color *= 0.64+0.36*smoothstep(0.004,0.019,abs(p.z-1.67));
  return mix(INK,color,smoothstep(0.07,0.26,-dot(rd,n)));
}
`;
