// Paint a single reusable iris plate offline. The pupil, iris refraction
// and corneal glints remain separate SVG layers in the live signal.
import sharp from 'sharp'
import { fileURLToPath } from 'node:url'
let seed = 314159
const random = () => (seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296
const between = (a,b) => a + random() * (b-a)
const choose = palette => palette[Math.floor(random()*palette.length)]
const pt = (a,r) => [120+r*Math.cos(a),120+r*Math.sin(a)].map(v=>v.toFixed(2)).join(' ')
const rays = []
const path = (d,color,alpha) => rays.push(`<path d="${d}" fill="${color}" opacity="${alpha.toFixed(3)}"/>`)
const gradient = (name,attrs,colors,type='linear') =>
  `<${type}Gradient id="${name}" ${attrs}>${colors.map(([at,c,op=1])=>`<stop offset="${at}" stop-color="#${c}" stop-opacity="${op}"/>`).join('')}</${type}Gradient>`
const defs = [
  gradient('body','x1=".55" y1="0" x2=".47" y2="1"',[[.03,'120e28'],[.31,'321e43'],[.48,'4e4078'],[.58,'6768ac'],[.70,'357fbf'],[.82,'44cce9'],[.92,'b2f7ff'],[1,'4ea0e1']]),
  gradient('lagoon','cx=".53" cy=".88" r=".51"',[[0,'e7ffff'],[.21,'88fbff',.97],[.42,'4ae6fa',.74],[.75,'247bdf',.22],[1,'7046bb',0]],'radial'),
  gradient('collar','cx=".50" cy=".48" r=".50"',[[0,'200f27'],[.47,'622043'],[.68,'853d67'],[.77,'532a5b'],[.88,'322455',.8],[1,'142763',0]],'radial'),
  gradient('shade','x1=".44" x2=".54" y1="0" y2="1"',[[.27,'130e26',.98],[.43,'251632',.73],[.56,'352452',.16],[.69,'6c8af0',0]]),
  gradient('rim','',[[.59,'231748',0],[.79,'282657',.09],[.89,'223375',.38],[.95,'161d45',.76],[1,'130e24',1]],'radial'),
  gradient('pink','',[[0,'ff9c72',.75],[.38,'e84d71',.48],[1,'dc385b',0]],'radial'),
  gradient('aqua','',[[0,'d4ffff'],[.23,'89ffff',.78],[1,'4ae9ff',0]],'radial'),
].join('')
const disk = (color,r=119) => rays.push(`<circle cx="120" cy="120" r="${r}" fill="url(#${color})"/>`)
disk('body')
disk('lagoon')
function fibre(a, r, end, w, skew, color, alpha) {
  const mid = (r+end)*.5
  path(`M${pt(a,r)} Q${pt(a+skew*.32-w,mid)} ${pt(a+skew,end)} Q${pt(a+skew*.32+w,mid)} ${pt(a,r)}Z`,color,alpha)
}
const cool=['#9affff','#8dafff','#e2faff','#1b3175','#343778','#37f3ff','#427fe3']
const warm=['#f8bada','#f37294','#753268','#453077','#302044','#ffb787']
for(let i=0;i<145;i++){
  const a=between(0,Math.PI*2), r=between(48,86), end=between(96,120), bend=between(-.11,.11)
  const hue=Math.sin(a)>.03?cool:warm
  fibre(a,r,end,between(.02,.078),bend,choose(hue),between(.08,.38))
  for(let k=0;k<6;k++){
    const t=a+between(-.035,.035)
    fibre(t,r+between(-13,12),end+between(-17,4),between(.002,.016),bend+between(-.024,.024),choose(hue),between(.12,.6))
  }
}
disk('collar',74)
// Break the collarette into clumps. Short flecks overlap the blue below.
for(let i=0;i<290;i++){
  const a=between(0,Math.PI*2), base=50+Math.sin(a*7)*2.7+Math.sin(a*16)*2
  fibre(a,base-between(0,15),base+between(6,29),between(.004,.05),between(-.087,.087),
    choose(['#271c51','#49346f','#302454','#9b80ca','#d07199','#9977a6']),between(.16,.59))
}
path('M14 120Q41 169 68 175L60 161 80 177 77 167 108 190 134 188 160 173 151 188 186 158 181 170 216 128Q197 216 122 228Q40 222 14 120Z','#60edff',.24)
path('M22 141Q50 187 90 198L73 186 113 200 102 199 139 204 178 184 166 197 199 173Q169 219 110 218Q56 211 22 141Z','#c6ffff',.39)
for(let i=0;i<155;i++){
  const a=between(.12,3.12)
  const r=between(69,110)
  fibre(a,r,r+between(5,23),between(.004,.024),between(-.15,.11),choose(cool),between(.16,.7))
}
for(let i=0;i<68;i++){
  const a=between(.08,3.1), r=between(72,111), b=a+between(.02,.21)
  path(`M${pt(a,r)} Q${pt((a+b)/2,r+between(-4,4))} ${pt(b,r-1)} L${pt(a+.012,r+between(.25,1.4))}Z`,choose(cool),between(.18,.65))
}
disk('shade')
disk('rim')
rays.push('<ellipse cx="126" cy="209" rx="67" ry="23" fill="url(#aqua)" opacity=".69"/><ellipse cx="62" cy="113" rx="45" ry="34" fill="url(#pink)" opacity=".45"/>')
path('M40 168Q78 222 139 208L128 212Q157 210 179 195Q160 214 122 216Q71 218 40 168Z M162 208Q189 194 201 171L193 190Z','#edffff',.74)
path('M31 138Q33 161 54 179L49 164 65 187Q42 176 31 138Z M153 195L181 175 170 188Z M78 187L113 199 92 197Z','#daffff',.76)
path('M14 161Q38 219 105 231L88 229Q55 224 34 196L39 207Z M150 227Q196 210 222 163Q207 205 160 226Z','#66b9f5',.73)
for(let i=0;i<62;i++){
  const a=between(.16,3.09),r=between(66,108),size=between(.22,1.14)
  const [x,y]=pt(a,r).split(' ')
  rays.push(`<circle cx="${x}" cy="${y}" r="${size.toFixed(1)}" fill="${choose(['#e5ffff','#b4eefe','#ebc7ff'])}" opacity="${between(.3,.92).toFixed(2)}"/>`)
}
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1440" height="1440" viewBox="0 0 240 240"><defs>${defs}</defs><rect width="240" height="240" fill="#191329"/>${rays.join('')}</svg>`
await sharp(Buffer.from(svg)).resize(768).webp({quality:94,effort:6}).toFile(fileURLToPath(new URL('../src/assets/signals/amiya-iris.webp', import.meta.url)))
