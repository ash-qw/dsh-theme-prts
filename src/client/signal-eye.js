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
    <linearGradient id="prts-eye-white" x2=".12" y2="1">
      <stop stop-color="#514566"/><stop offset=".5" stop-color="#b6b0d4"/>
      <stop offset=".81" stop-color="#f8eaf0"/><stop offset="1" stop-color="#fff4df"/>
    </linearGradient>
    <linearGradient id="prts-eye-iris" x2="0" y2="1">
      <stop offset=".21" stop-color="#17132f"/><stop offset=".45" stop-color="#39305c"/>
      <stop offset=".63" stop-color="#8865af"/><stop offset=".8" stop-color="#eba5ce"/>
      <stop offset="1" stop-color="#6c528e"/>
    </linearGradient>
    <radialGradient id="prts-eye-light" cx=".5" cy=".78" r=".6">
      <stop stop-color="#fff3bf"/><stop offset=".45" stop-color="#ffb1d9"/>
      <stop offset=".74" stop-color="#b68eee"/><stop offset="1" stop-color="#6e72bb"/>
    </radialGradient>
    <radialGradient id="prts-eye-pupil" cy=".41" r=".57">
      <stop stop-color="#130f29"/><stop offset=".62" stop-color="#1d1435" stop-opacity=".85"/>
      <stop offset="1" stop-color="#2d1745" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="prts-eye-flare" x2="0" y2="1">
      <stop stop-color="#8645ad" stop-opacity="0"/><stop offset=".58" stop-color="#c16bbd"/>
      <stop offset="1" stop-color="#ffc2da"/>
    </linearGradient>
    <linearGradient id="prts-eye-shadow">
      <stop stop-color="#311938" stop-opacity=".55"/><stop offset=".44" stop-color="#1b153e" stop-opacity=".23"/>
      <stop offset="1" stop-color="#241735" stop-opacity=".54"/>
    </linearGradient>
    <radialGradient id="prts-eye-halo">
      <stop stop-color="#ffbfdc" stop-opacity=".65"/><stop offset="1" stop-color="#ff86de" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="prts-eye-lash">
      <stop stop-color="#ac4660"/><stop offset=".18" stop-color="#341b34"/>
      <stop offset=".44" stop-color="#110f21"/><stop offset=".78" stop-color="#211729"/>
      <stop offset="1" stop-color="#713248"/>
    </linearGradient>
    <linearGradient id="prts-eye-red">
      <stop stop-color="#ee735d"/><stop offset=".25" stop-color="#88334c"/>
      <stop offset=".48" stop-color="#45324b"/><stop offset=".68" stop-color="#55405f"/>
      <stop offset="1" stop-color="#ce5364"/>
    </linearGradient>
    <linearGradient id="prts-eye-rim">
      <stop stop-color="#fb916e"/><stop offset=".26" stop-color="#f8b8d6"/>
      <stop offset=".55" stop-color="#afa6ec"/><stop offset="1" stop-color="#fa8496"/>
    </linearGradient>
    <linearGradient id="prts-eye-crease">
      <stop stop-color="currentColor" stop-opacity="0"/><stop offset=".24" stop-color="currentColor"/>
      <stop offset=".68" stop-color="currentColor" stop-opacity=".62"/><stop offset="1" stop-color="currentColor" stop-opacity="0"/>
    </linearGradient>
  </defs>
  <path data-prts-eye-lashes fill="url(#prts-eye-lash)" stroke="url(#prts-eye-rim)" stroke-width=".9" d="M406 89 Q436 85 465 71 Q442 89 425 96Z M463 113 Q493 114 526 102 Q506 114 475 121Z M506 140 Q534 151 553 149 Q542 154 514 150Z"/>
  <g clip-path="url(#prts-eye-opening)">
    <g id="prts-sclera">
      <path fill="url(#prts-eye-white)" d="M70 40H540V224H70Z"/>
      <path fill="#887da9" d="M91 161L164 78 221 52 191 132Q157 136 139 147L157 143 126 159 140 158 117 168Z M365 63L530 114 522 168 475 185 490 164 460 150 470 151Q449 141 411 139L430 145 371 138Z"/>
      <path fill="#f9e3ed" d="M135 169Q153 168 185 151L167 166 214 148 230 201Z M344 188Q417 159 467 164L445 170 481 167 437 209 332 209Z"/>
      <path fill="#e59ca6" d="M92 155L137 126 116 151 143 151 119 162 135 170 99 166Z M477 140L529 140 483 182 498 158Z"/>
    </g>
    <g data-prts-eye-iris>
      <g id="prts-iris-art">
        <!-- Ink rim, middle tone and the broken crescent of reflected light. -->
        <circle cx="276" cy="145" r="105" fill="#21182f"/>
        <circle cx="276" cy="145" r="98" fill="url(#prts-eye-iris)"/>
        <path fill="#231d3e" d="M178 144A98 98 0 0 1 374 145L363 128 366 149 350 129 354 143 332 125 339 149 310 132 246 142 215 126 207 146 202 127 187 149 190 130Z"/>
        <path fill="url(#prts-eye-light)" d="M181 136Q183 160 201 177L195 158 212 177 211 166 235 185 231 175 254 184 251 177Q275 194 301 176L298 184 328 163 320 179Q344 166 356 142L353 161 366 141 363 163 372 146Q366 232 280 240Q186 232 181 136Z"/>
        <path fill="#483862" d="M205 105Q194 156 228 188L218 171 242 190Q216 155 222 128L214 148Z M324 100Q343 139 314 179L328 166 320 184Q354 149 344 107L337 132Z"/>
        <path fill="#c78fe7" d="M183 117L187 153 192 143 195 158Q199 127 190 115Z M214 138L219 154 225 153 237 174 223 164Z M340 150L335 166 350 145 346 142 351 129Z M358 108Q374 133 355 167L361 145 355 151 362 128Z"/>
        <!-- Short strokes follow the curvature of the iris on the lit side. -->
        <path fill="#8275c0" d="M184 161Q197 192 225 204L206 184 223 192 201 167 205 183Z M232 188L249 204 248 197 267 207 258 193Z M305 200L342 178 333 191 361 163Q345 199 298 216L316 199Z"/>
        <path fill="#ffecd9" d="M191 165L204 182 197 177Z M208 172L216 182 214 175 231 192 221 188 224 193Z M228 177L248 190 241 190 253 196 243 195Z M254 183Q274 196 300 183L293 189 308 186Q277 204 254 183Z M310 187L333 172 325 182 332 180 309 194Z"/>
        <path fill="#a8efff" d="M183 126Q181 147 191 162L190 153 198 164 191 143 189 148Z M346 169L356 148 356 155 364 140Q360 162 336 180Z M339 187L356 174 348 184Z"/>
        <path fill="#ff96c1" d="M196 180L222 201 204 192Z M239 181L250 182 257 190Z M294 194L316 186 303 196Z M329 181L350 158 345 170Z"/>
        <path fill="#29183e" opacity=".8" d="M220 130Q222 87 269 80Q317 78 334 129L326 117 328 147 313 162 317 150 290 175 289 171 270 182 247 163 248 169 226 146 229 156Z"/>
        <path fill="#9086d3" opacity=".65" d="M176 142Q174 115 193 91L185 110 188 108Q180 122 176 142Z M200 116Q196 137 208 157L201 149 203 159Q194 139 200 116Z M219 111Q219 141 237 157L229 143 235 148Z M320 158L336 124 332 146Z M351 111Q359 131 345 154Q354 131 351 111Z M367 104Q381 140 362 181L367 164 363 169Q377 141 367 104Z"/>
        <path fill="#ffe1dd" opacity=".78" d="M181 152Q185 180 208 197L197 185 203 188Q189 174 181 152Z M209 160L216 171 212 169Z M222 171L234 183 227 179Z M242 176L253 182 247 181Z M290 182L308 171 301 178Z M331 179Q353 166 360 148L355 162Z M367 163Q363 184 339 203L350 190 344 193Z"/>
        <path fill="#ffe8ef" d="M208 155L212 151 214 158Z M227 162L230 161 231 164 228 165Z M319 125L322 121 324 126Z M329 157L332 154 331 159Z M349 176L352 171 353 174Z"/>
        <ellipse cx="277" cy="186" rx="86" ry="44" fill="url(#prts-eye-halo)"/>
        <!-- The pupil shares the shadow of the upper iris. Only the light moves. -->
        <g data-prts-eye-core>
          <ellipse cx="276" cy="145" rx="34" ry="44" fill="url(#prts-eye-pupil)"/>
          <path fill="#542b69" d="M245 138L256 152 255 144Q261 156 273 163L271 158 285 161 302 143 298 158 307 151 289 173 273 180 253 162Z"/>
          <g data-prts-eye-glow>
            <path fill="url(#prts-eye-flare)" d="M245 134Q253 148 269 156L267 150 278 155 290 146 287 155 305 136Q301 153 289 165L295 163 275 183 256 165 262 167Z"/>
            <ellipse cx="275" cy="160" rx="32" ry="25" fill="url(#prts-eye-halo)"/>
          </g>
          <path fill="#f6a9db" d="M251 153L267 168 261 166Z M284 170L299 152 295 161Z M264 168L275 174 282 170 274 179Z"/>
          <path fill="#fff3dd" d="M275 154L277 160 281 161 276 163 275 168 273 163 269 162 273 160Z"/>
        </g>
        <!-- Carry the glint along the two painted banks of the lower crescent. -->
        <g data-prts-eye-bloom opacity="0">
          <path fill="#ffb4e5" d="M198 140Q227 172 263 178L270 190Q217 182 198 140Z M283 181Q328 169 355 134Q339 180 282 193Z"/>
          <path fill="#fff4dc" d="M205 149L221 164 217 155 238 177 230 174 248 185Q217 174 205 149Z M302 184L328 161 323 172 348 148Q335 174 302 184Z"/>
        </g>
        <!-- Four tapered strokes meet at uneven angles, with a dry brush lift on the right. -->
        <g data-prts-eye-diamond fill="#fffef5" stroke="#7d3964" stroke-opacity=".42" stroke-width="1.5" paint-order="stroke">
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
    <path data-prts-eye-shade d="M70 20H540L520 152Q290 82 93 172Z" fill="url(#prts-eye-shadow)"/>
    <!-- Reflections on the cornea stay put during the saccades. -->
    <g data-prts-eye-glint>
      <path fill="#b7ceff" opacity=".66" d="M177 122Q200 91 259 95L238 104 244 104 214 115 198 115 189 125Z M327 111L352 107 374 121 353 117 356 121Z"/>
      <path fill="#fffdf8" d="M190 114Q202 97 224 99L219 102 231 102 214 115 201 118 205 114Z M183 120L193 117 188 124 179 126Z M231 108L241 104 236 111 229 112Z"/>
      <path fill="#f4ffff" d="M332 169Q347 152 366 152L357 158 362 158 337 169Z M323 174L330 170 328 175 322 177Z"/>
      <circle cx="241" cy="120" r="3" fill="white"/>
      <circle cx="354" cy="139" r="4" fill="#ffe3e8"/>
    </g>
    <path fill="#fffaf5" opacity=".83" d="M127 158L153 154 141 159Z M408 183Q449 181 475 168L457 180 461 179Q440 186 408 183Z M398 185L404 183 402 186Z"/>
  </g>
  <path data-prts-eye-lower fill="url(#prts-eye-lash)" stroke="url(#prts-eye-rim)" stroke-width="1.1"
    d="M93 154 C163 190 269 203 360 203 C429 203 471 192 520 152 C475 194 429 207 360 207 C265 208 157 190 93 154Z"/>
  <path data-prts-eye-fold fill="none" stroke="url(#prts-eye-crease)" stroke-width="2.5" opacity="0" d="M320 226 Q438 232 503 176"/>
  <path data-prts-eye-crease d="M110 115 C195 27 367 11 486 107" fill="none" stroke="url(#prts-eye-crease)" stroke-width="2.6" opacity=".58"/>
  <path data-prts-eye-lash fill="url(#prts-eye-lash)" stroke="url(#prts-eye-rim)" stroke-width=".75"
    d="M93 154 C185 64 353 54 520 152 L555 159 Q534 140 468 110 L490 95 Q464 99 433 90 C285 25 164 56 93 154Z"/>
  <path data-prts-eye-highlight fill="url(#prts-eye-red)"
    d="M99 147Q155 79 256 72L226 80 264 78Q166 86 99 147Z M340 77Q429 91 513 140L463 118 469 123Q419 94 340 77Z"/>
  <g data-prts-eye-corner>
    <path fill="#67253f" d="M472 130Q503 143 525 151L497 171 509 166 466 189Q487 173 495 155Z"/>
    <path fill="#ef786d" d="M485 139L505 151 493 165 497 154Z M477 179L493 169 483 178Z"/>
    <path fill="url(#prts-eye-lash)" stroke="url(#prts-eye-rim)" stroke-width=".65" d="M476 181Q493 175 517 178Q502 173 485 174Z M451 193L476 197 460 189Z"/>
  </g>
</svg>`
