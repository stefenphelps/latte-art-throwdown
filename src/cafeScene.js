// Display shader only. The bar stays fixed while the camera and cup rotate.
export const CAFE_SCENE = `
const float WALL_Y = 6.10;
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
  vec2 reference = (xz*vec2(1.55,1.43)-vec2(0.117,3.507))/9.11;
  vec2 view = clamp(ray.xz/ray.y-reference,vec2(-0.9,-0.4),vec2(0.9,0.4));
  vec3 sky = landscape(xz+view*1.45,0.0).rgb;
  vec4 ridge = landscape(xz+view*0.78,1.0);
  vec4 trees = landscape(xz+view*0.25,2.0);
  vec3 hills = mix(sky,ridge.rgb,ridge.a);
  return mix(mix(hills,trees.rgb,trees.a),frame.rgb,frame.a);
}

// Rectangular joinery. Use the face normal for light and a dark stroke
// along the two edges of each visible face.
void timber(vec3 eye, vec3 inv, vec3 center, vec3 size, vec3 stain, inout vec4 hit) {
  vec3 v = (center-eye)*inv;
  vec3 h = abs(inv)*size;
  vec3 a = v-h, b = v+h;
  float t = max(a.x,max(a.y,a.z));
  if (t<=0.0 || t>=hit.w || t>min(b.x,min(b.y,b.z))) return;
  vec3 d = size-abs(eye-center+t/inv);
  float edge = max(min(d.x,d.y),min(max(d.x,d.y),d.z));
  float shade = t==a.z ? 1.12 : t==a.y ? 0.86 : 0.67;
  hit = vec4(mix(INK*0.72,stain*shade,smoothstep(0.005,0.025,edge)),t);
}

vec2 chairCenter(int i) {
  return vec2((float(i)-1.5)*2.65,3.95);
}

vec3 cafeRoom(vec3 eye,vec3 ray) {
  vec3 inv = 1.0/(ray+vec3(0.000001));
  vec4 hit = vec4(uShopColor*0.68,1e4);
  vec3 oak = uGothic ? vec3(0.31,0.23,0.33) : vec3(0.84,0.52,0.29);
  vec3 walnut = uGothic ? vec3(0.19,0.15,0.23) : vec3(0.52,0.29,0.21);
  vec3 cushion = mix(uShopColor,PAPER,0.15);
  float back = (WALL_Y-eye.y)*inv.y;
  if (back>0.0 && ray.y>0.0) {
    vec3 w = eye+back*ray;
    if (w.z>=0.10) {
      hit.rgb = cafeWall(vec2(w.x/1.55,(w.z-0.10)/1.43),ray);
    } else {
      float panel = smoothstep(0.02,0.055,abs(fract(w.x*2.0)-0.5));
      hit.rgb = mix(walnut,oak,0.24*panel)*(0.65-0.17*w.z);
      if (w.z < -1.78) hit.rgb = walnut*0.65;
    }
    hit.w = back;
  }
  float floorT = (-2.0-eye.z)*inv.z;
  if (floorT>0.0 && floorT<hit.w) {
    vec2 f = eye.xy+floorT*ray.xy;
    vec2 tile = f*1.25;
    vec2 seam = abs(fract(tile)-0.5);
    float grout = smoothstep(0.475,0.499,max(seam.x,seam.y));
    float check = mod(floor(tile.x)+floor(tile.y),2.0);
    vec3 stone = uGothic ? vec3(0.36,0.30,0.41) : vec3(0.96,0.83,0.66);
    vec3 floorColor = mix(stone*(1.0-0.13*check),walnut,grout*0.5);
    floorColor *= 1.0-0.42*smoothstep(4.35,5.6,f.y);
    floorColor *= 0.6+0.4*smoothstep(0.0,0.66,length(max(abs(f+vec2(0,0.32))-vec2(3.1,1.85),0.0)));
    for (int i=0;i<4;i++) {
      vec2 q = f-chairCenter(i);
      floorColor *= 0.66+0.34*smoothstep(0.38,0.88,length(q));
      floorColor *= 0.63+0.37*smoothstep(0.02,0.17,length(abs(q)-vec2(0.42,0.38)));
    }
    hit = vec4(floorColor,floorT);
  }

  // Paneled base and overhanging lip of the barista counter.
  timber(eye,inv,vec3(0,-0.32,-1.10),vec3(3.10,1.85,0.90),walnut,hit);
  timber(eye,inv,vec3(0,-0.32,-0.12),vec3(3.30,2.00,0.12),oak,hit);
  timber(eye,inv,vec3(0,-0.32,-0.31),vec3(3.13,1.88,0.05),oak*0.8,hit);
  timber(eye,inv,vec3(0,-0.32,-1.85),vec3(3.15,1.90,0.10),walnut*0.65,hit);

  if (eye.y < -2.17) {
    for (int i=0;i<4;i++) {
      float x = (float(i)-1.5)*1.52;
      timber(eye,inv,vec3(x,-2.18,-1.06),vec3(0.70,0.025,0.63),walnut*1.18,hit);
      timber(eye,inv,vec3(x,-2.21,-1.06),vec3(0.61,0.015,0.52),walnut,hit);
      timber(eye,inv,vec3(x,-2.24,-0.66),vec3(0.16,0.04,0.035),vec3(0.96,0.74,0.35),hit);
    }
  }

  // Window ledge, apron and foot rail.
  timber(eye,inv,vec3(0,5.45,-0.02),vec3(7.10,0.67,0.12),oak,hit);
  timber(eye,inv,vec3(0,5.03,-0.23),vec3(6.96,0.13,0.10),walnut,hit);
  timber(eye,inv,vec3(0,5.05,-1.50),vec3(6.96,0.045,0.045),vec3(0.94,0.69,0.33),hit);
  for (int i=0;i<4;i++) {
    float support = (float(i)-1.5)*4.3;
    timber(eye,inv,vec3(support,5.05,-1.06),vec3(0.075,0.08,0.94),walnut,hit);
    vec3 local = eye-vec3(chairCenter(i),0);
    // Skip the chair when the ray misses its footprint.
    float t = -local.y*inv.y;
    if (t<0.0 || abs(local.x+t*ray.x)>0.65+0.60*abs(ray.x*inv.y)) continue;
    for(int side=-1;side<=1;side+=2) {
      float x = float(side)*0.42;
      timber(local,inv,vec3(x,-0.38,-0.72),vec3(0.056,0.055,1.28),walnut,hit);
      timber(local,inv,vec3(x,0.38,-1.32),vec3(0.056,0.055,0.68),walnut,hit);
      timber(local,inv,vec3(x,0,-1.45),vec3(0.038,0.38,0.04),oak,hit);
    }
    timber(local,inv,vec3(0,-0.38,-1.40),vec3(0.42,0.04,0.04),oak,hit);
    timber(local,inv,vec3(0,0,-0.67),vec3(0.56,0.50,0.075),walnut,hit);
    timber(local,inv,vec3(0,0.055,-0.54),vec3(0.54,0.43,0.07),cushion,hit);
    timber(local,inv,vec3(0,-0.39,0.40),vec3(0.56,0.085,0.20),oak,hit);
    timber(local,inv,vec3(0,-0.39,0.04),vec3(0.42,0.05,0.055),oak,hit);
  }
  return hit.rgb;
}

float counterLight(vec2 xy) {
  vec2 dp = xy-BAG_BASE.xy;
  float contact = length(dp/vec2(0.59,0.41));
  float shadow = length((dp+vec2(0.14,0.28))/vec2(0.67,0.69));
  float light = 1.0-0.38*(1.0-smoothstep(0.78,1.28,contact))
                   -0.18*(1.0-smoothstep(0.68,1.17,shadow));
  float pane = xy.x+0.32*(1.68-xy.y)+sin(uTime*0.35)*0.03;
  float sun = smoothstep(-3.2,-2.85,pane)*(1.0-smoothstep(1.55,1.94,pane));
  sun *= smoothstep(0.01,0.19,abs(pane+0.64));
  return light*(0.89+sun*0.145)*(0.76+0.24*smoothstep(0.0,0.25,1.68-xy.y));
}

// Rounded, filled pouch with inset side gussets and a pinched heat seal.
float pouch(vec3 p) {
  float z = clamp(p.z,0.0,1.84);
  float neck = smoothstep(1.06,1.67,z);
  float depth = mix(0.326+0.05*sin(z*2.35),0.025,neck);
  float width = 0.55+0.045*neck-0.048*(1.0-smoothstep(0.0,0.16,z));
  float fold = max(0.0,1.0-abs(p.y)/max(depth,0.05));
  width -= 0.088*fold*(1.0-neck)*smoothstep(0.02,0.33,z);
  depth -= (0.075*p.x*p.x+0.011*max(0.0,1.0-abs(z+abs(p.x)-0.42)*12.0))*(1.0-neck);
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
