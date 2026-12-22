// An eye, a permission change and the settings panel can coexist.
export function signalFilters(prefix) {
  return `
    <!-- Displace uneven bands and separate red from the other channels. -->
    <filter id="${prefix}-shift" primitiveUnits="objectBoundingBox" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB">
      <feOffset in="SourceGraphic" dx=".006" y=".04" height=".09" result="top"/>
      <feOffset in="SourceGraphic" dx="-.009" y=".31" height=".04" result="middle"/>
      <feOffset in="SourceGraphic" dx=".011" y=".47" height=".052" result="iris"/>
      <feOffset in="SourceGraphic" dx="-.007" y=".56" height=".024" result="rim"/>
      <feOffset in="SourceGraphic" dx=".004" y=".68" height=".13" result="bottom"/>
      <feMerge>
        <feMergeNode in="SourceGraphic"/><feMergeNode in="top"/><feMergeNode in="middle"/>
        <feMergeNode in="iris"/><feMergeNode in="rim"/><feMergeNode in="bottom"/>
      </feMerge>
    </filter>
    <filter id="${prefix}-fringe" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB">
      <feOffset in="SourceGraphic" dx="2"/>
      <feMerge><feMergeNode in="SourceGraphic"/><feMergeNode/></feMerge>
      <feColorMatrix values="1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0" result="red"/>
      <feColorMatrix in="SourceGraphic" values="0 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 1 0"/>
      <feBlend in2="red" mode="screen"/>
    </filter>
    <!-- Start each merge with the full sample so the first small fragment does not clip the rest. -->
    <filter id="${prefix}-tear" primitiveUnits="objectBoundingBox" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB">
      <feOffset in="SourceGraphic" x=".17" y=".29" width=".59" height=".07" dx=".03" result="lip"/>
      <feOffset in="SourceGraphic" x=".06" y=".36" width=".81" height=".24" dx="-.08" result="slice"/>
      <feOffset in="SourceGraphic" x=".23" y=".6" width=".57" height=".05" dx="-.05" result="edge"/>
      <feOffset in="SourceGraphic" x=".34" y=".68" width=".3" height=".04" dx=".025" result="tail"/>
      <feMerge>
        <feMergeNode in="SourceGraphic"/>
        <feMergeNode in="lip"/><feMergeNode in="slice"/><feMergeNode in="edge"/><feMergeNode in="tail"/>
      </feMerge>
    </filter>
    <filter id="${prefix}-blocks" primitiveUnits="objectBoundingBox" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB">
      <feComponentTransfer in="SourceGraphic" result="reduced">
        <feFuncR type="discrete" tableValues=".04 .14 .28 .43 .57 .71 .86 1"/>
        <feFuncG type="discrete" tableValues=".04 .14 .28 .43 .57 .71 .86 1"/>
        <feFuncB type="discrete" tableValues=".04 .14 .28 .43 .57 .71 .86 1"/>
      </feComponentTransfer>
      <feOffset in="reduced" x=".32" y=".4" width=".09" height=".2" dx=".035" dy="-.06" result="a"/>
      <feOffset in="reduced" x=".41" y=".2" width=".13" height=".4" dx="-.03" result="b"/>
      <feOffset in="reduced" x=".54" y=".2" width=".045" height=".2" dx=".02" dy=".08" result="c"/>
      <feOffset in="reduced" x=".45" y=".6" width=".13" height=".2" dx=".035" dy="-.08" result="d"/>
      <feOffset in="reduced" x=".58" y=".4" width=".09" height=".2" dx="-.04" result="e"/>
      <feOffset in="reduced" x=".62" y=".2" width=".05" height=".2" dx=".04" dy=".04" result="f"/>
      <feMerge>
        <feMergeNode in="SourceGraphic"/>
        <feMergeNode in="a"/><feMergeNode in="b"/><feMergeNode in="c"/>
        <feMergeNode in="d"/><feMergeNode in="e"/><feMergeNode in="f"/>
      </feMerge>
    </filter>`
}

// Isolate the eye on the viewer's right in 60_i25. The moving lid masks a
// full, round iris. All coordinates, including the eyelid poses, use this viewBox.
export const signalEye = `<svg data-prts-signal-eye viewBox="0 0 640 300" aria-hidden="true" focusable="false">
  <defs>
    ${signalFilters('prts-signal')}
    <!-- Convert the 640 x 300 drawing coordinates to fractions of the frame. -->
    <clipPath id="prts-drop-mask" clipPathUnits="objectBoundingBox">
      <path data-prts-drop-mask transform="scale(.0015625 .0033333333)" clip-rule="evenodd" d="M0 0H640V300H0Z"/>
    </clipPath>
    <clipPath id="prts-lag-patch">
      <path d="M170 139H205V130H272V139H353V165H311V175H193V165H170Z"/>
    </clipPath>
    <clipPath id="prts-eye-opening">
      <path data-prts-eye-opening d="M93 154 C185 64 353 54 520 152 C471 192 429 203 360 203 C269 203 163 190 93 154Z"/>
    </clipPath>
    <linearGradient id="prts-eye-white" x2="0" y2="1">
      <stop stop-color="#50516d"/><stop offset=".54" stop-color="#a6adce"/><stop offset="1" stop-color="#eff5ff"/>
    </linearGradient>
    <linearGradient id="prts-eye-iris" x2="0" y2="1">
      <stop stop-color="#303440"/><stop offset=".3" stop-color="#626878"/>
      <stop offset=".53" stop-color="#a6a7b3"/><stop offset=".77" stop-color="#d2d1da"/>
      <stop offset="1" stop-color="#8a8c9b"/>
    </linearGradient>
    <radialGradient id="prts-eye-pupil" cx=".51" cy=".55" r=".54">
      <stop stop-color="#e5c2ff"/><stop offset=".56" stop-color="#d0a3f5"/>
      <stop offset=".85" stop-color="#a477d6"/><stop offset="1" stop-color="#734d9a"/>
    </radialGradient>
    <radialGradient id="prts-eye-flare">
      <stop stop-color="#fff5ff" stop-opacity=".74"/>
      <stop offset=".55" stop-color="#eecfff" stop-opacity=".44"/>
      <stop offset="1" stop-color="#dfbaff" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="prts-eye-reflection">
      <stop stop-color="#ebccff" stop-opacity=".48"/>
      <stop offset=".62" stop-color="#fff3df" stop-opacity=".22"/>
      <stop offset="1" stop-color="#fff9f1" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="prts-eye-lash">
      <stop stop-color="#9e455e"/><stop offset=".22" stop-color="#272538"/>
      <stop offset=".78" stop-color="#15192e"/><stop offset="1" stop-color="#5e374c"/>
    </linearGradient>
    <linearGradient id="prts-eye-red">
      <stop stop-color="#b0465c"/><stop offset=".38" stop-color="#702e46"/>
      <stop offset=".74" stop-color="#973b4c"/><stop offset="1" stop-color="#582d42" stop-opacity="0"/>
    </linearGradient>
    <linearGradient id="prts-eye-rim">
      <stop stop-color="#f6d0ed" stop-opacity="0"/><stop offset=".32" stop-color="#eef0ff"/>
      <stop offset=".71" stop-color="#c2caff"/><stop offset="1" stop-color="#ae98de" stop-opacity="0"/>
    </linearGradient>
  </defs>
  <path data-prts-eye-lashes fill="currentColor" d="M406 89 Q436 85 465 71 Q442 89 425 96Z M463 113 Q493 114 526 102 Q506 114 475 121Z M506 140 Q534 151 553 149 Q542 154 514 150Z"/>
  <g clip-path="url(#prts-eye-opening)">
    <path id="prts-sclera" fill="url(#prts-eye-white)" d="M70 68H540V224H70Z"/>
    <g data-prts-eye-iris>
      <g id="prts-iris-art">
        <circle cx="276" cy="145" r="103" fill="url(#prts-eye-iris)" stroke="#30313e" stroke-width="6"/>
        <g fill="#373844" opacity=".65">
          <path d="M239 87C204 113 208 159 223 184L218 180Q211 169 210 158L209 161C202 130 215 101 239 87Z"/>
          <path d="M315 91C350 113 343 162 322 191L328 178 323 184C340 149 344 124 315 91Z"/>
          <path d="M331 95Q359 137 332 177Q354 132 331 95M187 102Q172 138 187 176Q167 145 187 102Z"/>
        </g>
        <g fill="#f3f5ff" opacity=".46">
          <path d="M191 108Q178 142 199 179L190 168 193 179Q176 149 191 108M197 123Q191 140 198 162Q188 142 197 123Z"/>
          <path d="M350 117Q365 148 334 186L342 170 336 175Q352 153 350 117M358 136Q360 155 344 175Q355 155 358 136Z"/>
          <path d="M217 173Q233 192 257 194L241 195 247 198Q226 192 217 173Z"/>
        </g>
        <ellipse cx="276" cy="145" rx="63" ry="72" fill="url(#prts-eye-reflection)"/>
        <!-- A soft, filled flash expands behind the original brush marks. -->
        <path data-prts-eye-bloom opacity="0" fill="#fff9f5" d="M276 94Q294 123 321 148Q294 167 273 194Q258 166 231 141Z"/>
        <g data-prts-eye-core>
          <ellipse cx="276" cy="145" rx="22" ry="32" fill="url(#prts-eye-pupil)"/>
          <ellipse data-prts-eye-glow cx="276" cy="145" rx="21" ry="30" fill="url(#prts-eye-flare)"/>
          <path fill="#f9e4ff" opacity=".55" d="M258 145Q260 128 268 126L264 134 268 131 264 141Z"/>
        </g>
        <!-- Four tapered strokes meet at uneven angles, with a dry brush lift on the right. -->
        <g data-prts-eye-diamond fill="#fffef5">
          <path d="M232 144L238 134 240 134Q251 119 262 110L276 94 279 96 275 103 274 101Q264 115 251 128L251 126 238 143Z"/>
          <path d="M273 96L277 92 284 98 283 99Q302 120 316 143L314 142 320 156 311 146 312 150Q304 134 293 123L294 122Z"/>
          <path d="M314 148L310 158 305 161Q296 175 280 186L272 195 274 187 270 190Q287 169 302 157L300 161Z"/>
          <path d="M235 135L242 139 241 141Q250 151 256 162L262 166 273 187 266 181 268 186Q251 168 239 150L240 154 232 141Z"/>
          <path opacity=".58" d="M237 133L258 111 243 130Z M289 103L303 119 311 135Z M295 174L283 187 286 181Z M242 160L248 166 259 181Z"/>
        </g>
      </g>
    </g>
    <g data-prts-eye-lag opacity="0" clip-path="url(#prts-lag-patch)">
      <use href="#prts-sclera"/>
      <use data-prts-eye-delayed href="#prts-iris-art"/>
    </g>
    <path data-prts-eye-shade d="M93 154Q264 27 520 152Q290 82 93 172Z" fill="#171933" opacity=".24"/>
    <!-- Corneal reflections stay with the light source as the iris moves. -->
    <g data-prts-eye-glint fill="#f6fbff">
      <path d="M218 114Q227 104 243 105L235 112Q226 117 218 114Z M212 118L216 116 214 121 210 122Z"/>
      <path opacity=".62" d="M327 173Q341 167 348 158Q344 169 334 173L330 172Z"/>
    </g>
  </g>
  <path data-prts-eye-lower fill="currentColor" opacity=".76" stroke="url(#prts-eye-rim)" stroke-width="1"
    d="M93 154 C163 190 269 203 360 203 C429 203 471 192 520 152 C475 194 429 207 360 207 C265 208 157 190 93 154Z"/>
  <path data-prts-eye-fold fill="none" stroke="currentColor" stroke-width="2.5" opacity="0" d="M320 226 Q438 232 503 176"/>
  <path data-prts-eye-crease d="M110 115 C195 27 367 11 486 107" fill="none" stroke="currentColor" stroke-width="3" opacity=".58"/>
  <path data-prts-eye-lash fill="url(#prts-eye-lash)" stroke="url(#prts-eye-rim)" stroke-width="1.5"
    d="M93 154 C185 64 353 54 520 152 L555 159 Q534 140 468 110 L490 95 Q464 99 433 90 C285 25 164 56 93 154Z"/>
  <path data-prts-eye-highlight fill="none" stroke="url(#prts-eye-red)" stroke-linecap="round" stroke-width="3.5"
    d="M102 141 C202 47 359 50 517 139"/>
  <path data-prts-eye-corner fill="#813849" d="M485 137 Q503 143 523 152 L478 179 Q491 167 496 153Z"/>
</svg>`
