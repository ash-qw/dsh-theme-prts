import { corruptionDefs } from './signal-corruption.js'
import { signalFilters as eyeFilters } from './signal-glitch.js'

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
// full, round iris. The static fallback matches the open pose in scripts/signal-eye.mjs.
export function signalEye(relay, loss = false) {
  return `<svg data-prts-signal-eye viewBox="0 0 640 300" aria-hidden="true" focusable="false">
  <defs>
    ${eyeFilters('prts-signal')}
    ${corruptionDefs(relay, loss)}
    <!-- Cool skylight on the convex surface, warm light through the fibres. -->
    <linearGradient id="prts-crystal" gradientUnits="userSpaceOnUse" x1="261" y1="66" x2="289" y2="234">
      <stop stop-color="#171431" stop-opacity=".39"/><stop offset=".3" stop-color="#414a9f" stop-opacity=".18"/>
      <stop offset=".56" stop-color="#6532b2" stop-opacity=".19"/><stop offset=".76" stop-color="#d353a3" stop-opacity=".2"/>
      <stop offset="1" stop-color="#ffb588" stop-opacity=".11"/>
    </linearGradient>
    <radialGradient id="prts-limbus">
      <stop offset=".57" stop-color="#5a2382" stop-opacity="0"/>
      <stop offset=".80" stop-color="#432274" stop-opacity=".06"/>
      <stop offset=".93" stop-color="#1a0f44" stop-opacity=".49"/>
      <stop offset="1" stop-color="#130d32" stop-opacity=".92"/>
    </radialGradient>
    <linearGradient id="prts-rim-light" x1=".16" x2=".75" y1=".04" y2=".98">
      <stop stop-color="#84a0ff" stop-opacity="0"/><stop offset=".43" stop-color="#70d8ff" stop-opacity=".48"/>
      <stop offset=".79" stop-color="#ffc6ed" stop-opacity=".89"/><stop offset="1" stop-color="#ffce8d" stop-opacity=".56"/>
    </linearGradient>
    <linearGradient id="prts-bay" x1=".5" x2=".48" y1="0" y2="1">
      <stop stop-color="#a4baff" stop-opacity="0"/><stop offset=".29" stop-color="#c1dfff" stop-opacity=".47"/>
      <stop offset=".53" stop-color="#c0eeff" stop-opacity=".63"/><stop offset="1" stop-color="#9898f6" stop-opacity="0"/>
    </linearGradient>
    <radialGradient id="prts-opal">
      <stop stop-color="#fffbe5"/><stop offset=".2" stop-color="#ffdfbc" stop-opacity=".85"/>
      <stop offset=".55" stop-color="#ff91bf" stop-opacity=".39"/><stop offset="1" stop-color="#ed548c" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="prts-pool">
      <stop stop-color="#e9ecff" stop-opacity=".88"/><stop offset=".43" stop-color="#9fcaee" stop-opacity=".7"/>
      <stop offset="1" stop-color="#8e7ffa" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="prts-still-water">
      <stop stop-color="#100a23"/><stop offset=".78" stop-color="#181027" stop-opacity=".87"/>
      <stop offset="1" stop-color="#261235" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="prts-distant-light" cx=".46" cy=".44" r=".54">
      <stop stop-color="#f5eaff"/><stop offset=".49" stop-color="#c8baf9" stop-opacity=".71"/>
      <stop offset=".82" stop-color="#9970dc" stop-opacity=".37"/><stop offset="1" stop-color="#8655b9" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="prts-depth-veil" x1="0" x2=".4" y1="0" y2="1">
      <stop stop-color="#253159"/><stop offset=".59" stop-color="#27183f" stop-opacity=".92"/>
      <stop offset="1" stop-color="#622559" stop-opacity="0"/>
    </linearGradient>
    <linearGradient id="prts-wave-light" x1=".08" y1=".2" x2=".86" y2=".9">
      <stop stop-color="#82d8ff" stop-opacity=".07"/><stop offset=".26" stop-color="#a699ff" stop-opacity=".42"/>
      <stop offset=".6" stop-color="#ffd5ff"/><stop offset="1" stop-color="#fffbd5" stop-opacity=".4"/>
    </linearGradient>
    <linearGradient id="prts-haze" x1=".12" x2=".86" y1="0" y2="1">
      <stop stop-color="#919bff"/><stop offset=".31" stop-color="#fff3fb"/><stop offset=".48" stop-color="#ffdbe5"/>
      <stop offset=".74" stop-color="#dab7ff"/><stop offset="1" stop-color="#ffacb8"/>
    </linearGradient>
    <linearGradient id="prts-wet-edge" gradientUnits="userSpaceOnUse" x1="100" x2="505">
      <stop stop-color="#fac1b2" stop-opacity=".1"/><stop offset=".22" stop-color="#ffece6"/>
      <stop offset=".36" stop-color="#cdc0ff" stop-opacity=".25"/><stop offset=".56" stop-color="#ff96bf" stop-opacity=".62"/>
      <stop offset=".69" stop-color="#ffe3ae"/><stop offset=".75" stop-color="#d4eaff"/><stop offset="1" stop-color="#ff9ca5" stop-opacity=".14"/>
    </linearGradient>
    <clipPath id="prts-film-edge"><path data-prts-eye-mask/></clipPath>
    <radialGradient id="prts-film-ray">
      <stop stop-color="#fffdf3"/><stop offset=".24" stop-color="#fff1d3" stop-opacity=".94"/>
      <stop offset=".64" stop-color="#c0f6ff" stop-opacity=".56"/><stop offset="1" stop-color="#cbe1ff" stop-opacity="0"/>
    </radialGradient>
    <clipPath id="prts-iris-bound"><circle cx="276" cy="145" r="103.5"/></clipPath>
    <filter id="prts-focal-soft" x="-40%" y="-40%" width="180%" height="180%" color-interpolation-filters="sRGB">
      <feGaussianBlur stdDeviation=".50"/>
    </filter>
    <!-- Move the clear aperture with the live pupil, not the delayed copies. -->
    <clipPath id="prts-trail-rim">
      <path data-prts-trail-guard clip-rule="evenodd" d="M0 0H640V300H0Z M222 145a54 58 0 1 0 108 0a54 58 0 1 0 -108 0Z"/>
    </clipPath>
    <clipPath id="prts-eye-opening">
      <path data-prts-eye-opening d="M93 166.68 C168 37.12 358 44.49 520 129.32 C462 244.4 189 238.28 93 166.68Z"/>
    </clipPath>
    <linearGradient id="prts-inner-fade" gradientUnits="userSpaceOnUse" x1="94" y1="172" x2="162" y2="149">
      <stop stop-color="white" stop-opacity=".42"/><stop offset="1" stop-color="white"/>
    </linearGradient>
    <mask id="prts-sclera-edge" maskUnits="userSpaceOnUse" x="70" y="40" width="470" height="190">
      <rect x="70" y="40" width="470" height="190" fill="url(#prts-inner-fade)"/>
    </mask>
    <radialGradient id="prts-eye-white" cx=".49" cy=".88" r=".6" gradientTransform="translate(0 -.58) scale(1 1.68)">
      <stop stop-color="#fff6eb"/><stop offset=".49" stop-color="#fff3f4"/>
      <stop offset=".72" stop-color="#d6cce6"/><stop offset=".92" stop-color="#9b87ac"/>
      <stop offset="1" stop-color="#574c72"/>
    </radialGradient>
    <linearGradient id="prts-white-depth" x1=".54" y1=".96" x2=".46" y2=".02">
      <stop stop-color="#fbcadb" stop-opacity=".12"/><stop offset=".39" stop-color="#c3b5ef" stop-opacity=".08"/>
      <stop offset=".63" stop-color="#625686" stop-opacity=".62"/><stop offset=".91" stop-color="#302546"/>
    </linearGradient>
    <linearGradient id="prts-tear">
      <stop stop-color="#ffac89"/><stop offset=".19" stop-color="#ffd5de"/><stop offset=".38" stop-color="#ffdae6" stop-opacity=".3"/>
      <stop offset=".56" stop-color="#fdf2ff"/><stop offset=".75" stop-color="#fff9f1"/><stop offset="1" stop-color="#ff8e96"/>
    </linearGradient>
    <linearGradient id="prts-lash-silk" gradientUnits="userSpaceOnUse" x1="258" x2="518">
      <stop stop-color="#ec8582"/><stop offset=".26" stop-color="#99667c"/>
      <stop offset=".52" stop-color="#b28dc0"/><stop offset=".82" stop-color="#c27080"/>
      <stop offset="1" stop-color="#ff9077"/>
    </linearGradient>
    <radialGradient id="prts-canthus" cx=".5" cy=".5" r=".47">
      <stop stop-color="#ff837e"/><stop offset=".45" stop-color="#ee7d93" stop-opacity=".67"/>
      <stop offset="1" stop-color="#d28bad" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="prts-iris-haze">
      <stop stop-color="#fbaff5" stop-opacity=".36"/><stop offset=".65" stop-color="#e5a5f7" stop-opacity=".26"/>
      <stop offset="1" stop-color="#c689e8" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="prts-ink-flash" gradientUnits="userSpaceOnUse" x1="94" x2="524">
      <stop stop-color="#f1756d"/><stop offset=".28" stop-color="#ed7994"/><stop offset=".43" stop-color="#ff91b8" stop-opacity=".34"/>
      <stop offset=".61" stop-color="#9583d3"/><stop offset=".74" stop-color="#ffc1cf"/><stop offset="1" stop-color="#e05465"/>
    </linearGradient>
    <linearGradient id="prts-seam" gradientUnits="userSpaceOnUse" x1="94" x2="524">
      <stop stop-color="#d55b6b"/><stop offset=".3" stop-color="#33172e"/><stop offset=".57" stop-color="#6a374a"/>
      <stop offset=".82" stop-color="#7a405c"/><stop offset="1" stop-color="#c67070"/>
    </linearGradient>
    <filter id="prts-ink-soft" x="-20%" y="-100%" width="140%" height="300%" color-interpolation-filters="sRGB">
      <feGaussianBlur stdDeviation="3.2"/>
    </filter>
    <linearGradient id="prts-diamond-ink" x1=".35" y1="0" x2=".63" y2="1">
      <stop stop-color="#af95ec"/><stop offset=".28" stop-color="#fff6ff"/><stop offset=".6" stop-color="#fffafb"/>
      <stop offset=".93" stop-color="#ffbddf"/><stop offset="1" stop-color="#ff899f"/>
    </linearGradient>
    <radialGradient id="prts-glint-light">
      <stop stop-color="#ffffff"/><stop offset=".21" stop-color="#d3f5ff" stop-opacity=".68"/>
      <stop offset="1" stop-color="#9788ff" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="prts-eye-pupil" cy=".41" r=".57">
      <stop stop-color="#100b21"/><stop offset=".62" stop-color="#140f29" stop-opacity=".85"/>
      <stop offset="1" stop-color="#2d1745" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="prts-eye-flare" x2="0" y2="1">
      <stop stop-color="#8645ad" stop-opacity="0"/><stop offset=".58" stop-color="#c16bbd"/>
      <stop offset="1" stop-color="#ffc2da"/>
    </linearGradient>
    <linearGradient id="prts-eye-shadow" x1=".52" y1="0" x2=".48" y2="1">
      <stop stop-color="#1b173a" stop-opacity=".74"/><stop offset=".74" stop-color="#241937" stop-opacity=".32"/>
      <stop offset="1" stop-color="#302346" stop-opacity=".03"/>
    </linearGradient>
    <radialGradient id="prts-eye-halo">
      <stop stop-color="#ffbfdc" stop-opacity=".65"/><stop offset="1" stop-color="#ff86de" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="prts-feather" gradientUnits="userSpaceOnUse" x1="208" x2="563">
      <stop offset="0" stop-color="#6c2d48"/><stop offset="0.23" stop-color="#3b1c3d"/><stop offset="0.32" stop-color="#562445"/><stop offset="0.39" stop-color="#271633"/><stop offset="0.47" stop-color="#402342"/><stop offset="0.514" stop-color="#604169"/><stop offset="0.56" stop-color="#321b35"/><stop offset="0.63" stop-color="#27152b"/><stop offset="0.69" stop-color="#612a48"/><stop offset="0.79" stop-color="#8f405a"/><stop offset="0.84" stop-color="#52233e"/><stop offset="0.95" stop-color="#91334b"/><stop offset="1" stop-color="#d26b71"/>
    </linearGradient>
    <linearGradient id="prts-velvet" gradientUnits="userSpaceOnUse" x1="98" x2="552">
      <stop offset="0" stop-color="#ab474c"/><stop offset="0.16" stop-color="#693249"/><stop offset="0.39" stop-color="#2b1434"/><stop offset="0.64" stop-color="#542340"/><stop offset="0.8" stop-color="#86334c"/><stop offset="0.95" stop-color="#6a2338"/><stop offset="1" stop-color="#b9515e"/>
    </linearGradient>
    <linearGradient id="prts-amiya-ink" gradientUnits="userSpaceOnUse" x1="108" x2="523">
      <stop offset="0" stop-color="#dc796d"/><stop offset="0.12" stop-color="#944362"/><stop offset="0.26" stop-color="#442444"/><stop offset="0.53" stop-color="#201b3d"/><stop offset="0.66" stop-color="#423063"/><stop offset="0.73" stop-color="#2f1f46"/><stop offset="0.8" stop-color="#825284"/><stop offset="0.89" stop-color="#56294a"/><stop offset="1" stop-color="#9d4971"/>
    </linearGradient>
    <linearGradient id="prts-amiya-light" gradientUnits="userSpaceOnUse" x1="117" x2="529">
      <stop offset="0" stop-color="#fc827b"/><stop offset="0.19" stop-color="#ff9db7"/><stop offset="0.33" stop-color="#96669b"/><stop offset="0.55" stop-color="#938dd9"/><stop offset="0.7" stop-color="#9dc7ff"/><stop offset="0.86" stop-color="#a97aaf"/><stop offset="1" stop-color="#fc86aa"/>
    </linearGradient>
    <linearGradient id="prts-ribbon" gradientUnits="userSpaceOnUse" x1="98" x2="552">
      <stop offset="0" stop-color="#ff915f"/><stop offset="0.14" stop-color="#e45970"/><stop offset="0.26" stop-color="#b74369"/><stop offset="0.39" stop-color="#512848"/><stop offset="0.58" stop-color="#615690"/><stop offset="0.72" stop-color="#c57b9c"/><stop offset="0.91" stop-color="#ad3d5d"/><stop offset="1" stop-color="#ff7971"/>
    </linearGradient>
    <linearGradient id="prts-amiya-silk" gradientUnits="userSpaceOnUse" x1="185" x2="521">
      <stop offset="0" stop-color="#a95c72"/><stop offset="0.3" stop-color="#bf8fae"/><stop offset="0.56" stop-color="#8373ba"/><stop offset="0.81" stop-color="#a780b8"/><stop offset="1" stop-color="#ee8aa3"/>
    </linearGradient>
    <linearGradient id="prts-eye-lash" gradientUnits="userSpaceOnUse" x1="93" x2="550">
      <stop stop-color="#df7764"/><stop offset=".12" stop-color="#8b3347"/><stop offset=".29" stop-color="#38172c"/>
      <stop offset=".45" stop-color="#281329"/><stop offset=".63" stop-color="#161126"/>
      <stop offset=".77" stop-color="#2b192e"/><stop offset=".91" stop-color="#542039"/><stop offset="1" stop-color="#a14b5b"/>
    </linearGradient>
    <linearGradient id="prts-eye-red" gradientUnits="userSpaceOnUse" x1="94" x2="520">
      <stop stop-color="#ffae88"/><stop offset=".1" stop-color="#f66f71"/>
      <stop offset=".26" stop-color="#c95264"/><stop offset=".46" stop-color="#6b4462"/>
      <stop offset=".62" stop-color="#5b4a6d"/><stop offset=".76" stop-color="#9f6079"/>
      <stop offset=".97" stop-color="#ee616a"/>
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
  <g data-prts-eye-chroma>
  <g data-prts-eye-drift>
  <g data-prts-eye-feed>
  ${relay ? amiyaEye() + '<g data-prts-priestess-eye>' : ''}
  <path data-prts-cast-ink opacity=".47" fill="url(#prts-eye-lash)" filter="url(#prts-ink-soft)" transform="translate(-1 -3)"/>
  <path data-prts-eye-crease fill="url(#prts-eye-crease)" opacity=".63" d="M114.81 121.25 C153.79 40.85 243.5 22.57 309.73 31.73 C243.94 24.51 155.55 42.73 114.81 121.25ZM371.99 43.79 Q400.69 53.73 429.63 69.06 Q400.69 55.49 371.99 43.79Z"/>
  <path data-prts-eye-lashes fill="url(#prts-feather)" stroke="url(#prts-lash-silk)" stroke-width=".57" stroke-linejoin="round" d="M185.77 77.86 C188.75 75.29 193.55 69.6 194.9 63.06 C193.93 69.57 192.56 75.72 187.98 77.66ZM226.87 61.17 C232.2 57.73 240.94 50.2 243.35 41.73 C241.86 50.12 240.9 57.96 233.67 60.58ZM234.62 59.92 C238.33 57.28 244.33 52.88 246.01 44.92 C244.79 52.84 243.06 57.64 237.34 59.68ZM274.95 55.65 C281.87 52.08 292.99 45.63 296.12 35.8 C293.78 45.56 290.13 52.34 279.2 55.28ZM280.18 56.05 C291.95 50.89 311.45 39.79 316.75 27.85 C313.79 39.58 313.6 50.37 298.88 54.41ZM294.71 55.5 C304.73 51.33 320.78 41.86 325.32 32.83 C321.83 41.77 316 51.44 299.81 55.06ZM328.11 57.6 C340.72 52.86 360.83 45.21 366.55 32.23 C362.01 45.1 353.81 52.93 332.87 57.18ZM325.39 60.38 C348.08 53.28 385.56 41.13 395.79 23.22 C389.9 40.75 388.46 51.45 359.39 57.4ZM347.43 60.76 C367.14 54.91 398.71 40.72 407.65 30.49 C400.8 40.54 389.42 54.34 357.63 59.87ZM369.91 63.98 C384.39 59.74 407.42 50.31 413.99 42.12 C408.65 50.2 398.5 59.5 373.99 63.62ZM399.29 71.99 C420.32 66.68 453.98 55.84 463.51 45.37 C456.14 55.65 443.64 65.8 409.49 71.09ZM393.68 76.21 C423.68 68.96 473.02 56.89 486.56 40.08 C478.4 56.42 474.32 66.07 434.48 72.64ZM416.23 76.58 C441.29 71.58 481.21 61.39 492.58 52.9 C483.47 61.19 466.66 70.29 424.73 75.83ZM440.33 83.71 C460.51 80.62 492.52 75.61 501.68 70.34 C494.15 75.46 479.44 79.41 444.92 83.31ZM447.69 93.06 C478.37 89.22 528.35 82.66 542.22 77.79 C533.03 82.25 523.92 85.62 479.99 90.24ZM472.7 96.86 C498.16 94.3 538.63 89.92 550.18 88.08 C540.76 89.73 522.72 92.26 479.5 96.26Z"/>
  <g clip-path="url(#prts-eye-opening)">
    <g id="prts-sclera" mask="url(#prts-sclera-edge)">
      <path fill="url(#prts-eye-white)" d="M70 20H540V250H70Z"/>
      <path fill="url(#prts-white-depth)" d="M70 20H540V250H70Z"/>
      <ellipse cx="105" cy="169" rx="86" ry="56" fill="url(#prts-canthus)"/>
      <ellipse cx="494" cy="137" rx="104" ry="72" opacity=".7" fill="url(#prts-canthus)"/>
      <path fill="#b45972" opacity=".51" d="M86 163Q116 156 140 144Q127 151 118 161Q112 169 143 175L131 174Q145 184 162 190Q119 183 86 163Z M490 105Q512 135 460 164Q504 149 513 145L543 116Z"/>
      <path fill="#fff0df" opacity=".76" d="M116 166Q137 154 168 152Q137 157 116 166 M143 171Q163 176 185 168Q166 179 143 171M419 172Q466 159 477 142Q469 158 419 172Z"/>
      <ellipse cx="155" cy="169" rx="4.6" ry="1.9" fill="#ffedff" opacity=".9" transform="rotate(-12 155 169)"/>
      <path fill="#ffe5d9" opacity=".65" d="M111 163Q122 157 131 156Q119 163 111 163M136 174Q141 176 148 178Q139 177 136 174 M444 163Q458 158 465 151Q457 160 444 163"/>
      <path fill="#9c83bd" opacity=".4" d="M117 142Q177 66 255 84Q204 96 169 122L182 118Q154 129 117 142M366 83Q483 89 501 138Q476 117 426 118L439 113Q413 109 357 115Z"/>
      <ellipse cx="300" cy="205" rx="166" ry="55" fill="url(#prts-iris-haze)"/>
    </g>
    <g data-prts-eye-iris>
      <!-- Match the two iris diameters at about 184 drawing units. Scale
           around the gaze centre, including the lag and relay samples. -->
      <g id="prts-iris-art" transform="translate(276 145) scale(.875) translate(-276 -145)">
        <!-- Keep the painted fibres in the iris coordinate system, including
             its displaced, delayed copies. The corneal glints stay outside. -->
        <circle cx="276" cy="145" r="105" fill="#221932"/>
        <ellipse cx="276" cy="158" rx="141" ry="116" fill="url(#prts-iris-haze)" opacity=".89"/>
        <image x="171" y="40" width="210" height="210" href="${typeof __PRTS_IRIS_TEXTURE__ === 'string' ? __PRTS_IRIS_TEXTURE__ : ''}"/>
        <circle cx="276" cy="145" r="104" fill="url(#prts-crystal)"/>
        <circle cx="276" cy="145" r="104.5" fill="url(#prts-limbus)"/>
        <g clip-path="url(#prts-iris-bound)">
          <g data-prts-eye-depth>
            <ellipse cx="199" cy="140" rx="32" ry="67" fill="url(#prts-pool)" opacity=".46" transform="rotate(-13 199 140)"/>
            <ellipse cx="345" cy="163" rx="30" ry="53" fill="url(#prts-pool)" opacity=".52" transform="rotate(29 345 163)"/>
            <path fill="#34235f" opacity=".44" d="M180 131Q194 177 245 194L215 178Q230 193 256 199Q197 193 180 131M289 202Q329 199 353 174L336 197Q318 208 291 208L305 204Z M317 179L345 145L339 165L344 161Q334 178 286 194Z"/>
            <path fill="#4743ad" opacity=".53" d="M184 112Q187 151 203 173L199 155L218 176Q194 140 196 109ZM365 109Q364 139 335 175L349 159L345 170Q365 147 365 109"/>
            <path fill="#89bfff" opacity=".66" d="M183 117Q189 149 206 165L195 142L200 146Q189 129 191 107Z M208 110L211 139L217 149L215 135ZM338 164Q357 139 360 121Q361 139 345 161L346 155ZM351 170Q362 153 365 142L361 159Z"/>
            <path fill="#c3f7ff" opacity=".88" d="M182 122Q182 147 198 167Q188 148 189 139L188 143Z M199 144L204 158L208 159Z M357 147L367 119Q367 132 357 147M345 166L351 154L353 154Z"/>
            <path fill="#ff9ab3" opacity=".58" d="M195 173Q230 215 319 189L288 202L312 196Q235 229 195 173ZM294 214Q336 201 352 180Q337 206 294 214"/>
            <path fill="#ffe0c1" opacity=".83" d="M215 187Q248 205 273 199L264 202Q292 203 317 194Q258 222 215 187ZM331 191Q344 181 349 174L343 184Z"/>
            <path fill="#f4d0ff" opacity=".71" d="M207 164Q223 181 245 186Q217 183 207 164M307 186C320 177 325 169 329 159Q328 175 307 186M212 188Q199 185 186 157Q194 179 212 188"/>
            <path fill="none" stroke="#ffe7e9" stroke-width="1.15" opacity=".8" d="M197 168Q207 184 219 188M233 194Q257 203 269 201M288 203Q327 194 346 174"/>
            <path fill="#8359ae" opacity=".55" d="M184 158Q190 178 212 202L210 196L230 211Q214 205 207 200ZM308 226Q347 211 366 170L352 187L355 177Q340 211 308 226"/>
            <!-- The warm inner edge breaks into a few glints on either side. -->
            <path fill="#ffd6e5" opacity=".9" d="M200 174L207 178L215 188L207 182Z M216 188L227 192L234 199L226 197Z M237 198L253 202L258 207L248 204Z M288 205L302 196L314 194L308 200Z M333 185L340 174L345 173L342 179Z M352 163L361 152L357 161Z"/>
            <path fill="#8f679f" opacity=".65" d="M207 188L221 196L218 191L230 201L224 198L239 209Z M241 204L250 213L256 213L253 209L260 215Z M319 208L333 195L329 201L343 189Q334 203 319 208"/>
            <path fill="#fff9ed" opacity=".95" d="M201 172L210 179L211 182L205 179Z M214 187L224 191L228 195L219 193Z M227 195L237 198L238 200Z M299 204L315 195L309 201Z M318 198L328 190L324 195Z M338 180L345 172L343 176Z M216 147L220 151L218 155L216 151Z"/>
            <g fill="#fff8ea">
              <circle cx="219" cy="179" r="2.18"/><circle cx="223" cy="176" r=".93"/>
              <circle cx="247" cy="195" r="1.35"/><circle cx="256" cy="200" r=".83"/>
              <circle cx="303" cy="194" r="1.6"/><circle cx="334" cy="184" r="1.4"/>
              <circle cx="343" cy="155" r="1.4"/><circle cx="326" cy="177" r=".8"/>
            </g>
            <ellipse cx="274" cy="207" rx="52" ry="24" fill="url(#prts-opal)" opacity=".67"/>
            <path fill="#fff9da" opacity=".82" d="M238 203Q255 209 287 206Q265 214 238 203M294 204L306 201L300 204Z"/>
          </g>
        </g>
        <g fill="none" stroke="url(#prts-rim-light)">
          <path d="M180 115A100 100 0 0 0 244 240M301 242A100 100 0 0 0 373 120" stroke-width="1.6" opacity=".67"/>
          <path d="M191 109Q176 161 219 199M327 207Q375 170 361 111" stroke-width=".9" opacity=".82"/>
        </g>
        <g data-prts-eye-echo fill="none" stroke="url(#prts-wave-light)" opacity="0">
          <circle cx="276" cy="145" r="63" stroke-width="1.15"/>
          <circle cx="276" cy="145" r="58" stroke-width=".74" opacity=".39"/>
        </g>
        <!-- The pupil shares the shadow of the upper iris. Only the light moves. -->
        <g data-prts-eye-core>
          <ellipse cx="276" cy="145" rx="34" ry="44" fill="url(#prts-eye-pupil)"/>
          <ellipse data-prts-eye-pupil cx="276" cy="145" rx="30" ry="39" fill="url(#prts-still-water)"/>
          <path fill="#ae659c" opacity=".42" d="M246 135Q251 170 276 174Q301 168 306 138Q303 173 276 180Q248 172 246 135Z"/>
          <g data-prts-eye-glow>
            <ellipse cx="276" cy="167" rx="34" ry="26" fill="url(#prts-eye-halo)"/>
            <path fill="url(#prts-eye-flare)" d="M247 136Q254 154 276 157Q295 155 304 140Q299 163 276 173Q252 162 247 136Z"/>
          </g>
          <g data-prts-eye-star>
            <ellipse cx="276" cy="162" rx="16" ry="15" fill="url(#prts-opal)" opacity=".77"/>
            <path fill="#fff8de" d="M276 149Q277 161 286 162Q277 162 276 174Q275 162 267 162Q275 161 276 149Z"/>
            <circle cx="283" cy="157" r="1.3" fill="#ffecd8"/>
          </g>
        </g>
        <!-- Carry the glint along the two painted banks of the lower crescent. -->
        <g data-prts-eye-bloom opacity="0">
          <path fill="#ffb4e5" d="M198 140Q227 172 263 178L270 190Q217 182 198 140Z M283 181Q328 169 355 134Q339 180 282 193Z"/>
          <path fill="#fff4dc" d="M205 149L221 164 217 155 238 177 230 174 248 185Q217 174 205 149Z M302 184L328 161 323 172 348 148Q335 174 302 184Z"/>
        </g>
        <!-- A narrow, luminous bevel around the dark centre. -->
        <g data-prts-eye-diamond>
          <path d="M276 95L317 145L276 193L235 143Z" fill="none" stroke="#ff91cf" stroke-width="5" opacity=".46" filter="url(#prts-ink-soft)"/>
          <path fill="url(#prts-haze)" fill-rule="evenodd" opacity=".75"
            d="M276 93Q297 116 318 145Q298 171 276 195Q252 169 233 143Q251 120 276 93Z M276 99Q256 123 241 143L276 189Q297 164 314 145Q295 120 276 99Z"/>
          <path fill="#fff4ed" opacity=".94" d="M235 144Q250 122 274 97L263 114L264 110L241 142L262 170Q247 155 241 148Z M312 148Q299 167 276 191L282 182L280 183Z"/>
          <path fill="#ffb4db" opacity=".68" d="M276 93L302 125L295 120L276 98L264 109Z M233 143L241 143L254 163Z M276 189L299 164L276 195L263 181Z"/>
          <path fill="#fff8f2" opacity=".76" d="M276 90Q277 95 281 96Q277 97 276 103Q275 98 271 97Q275 96 276 90Z M315 138Q316 145 323 145Q316 146 315 152Q314 146 309 145Q314 144 315 138Z"/>
          <path data-prts-eye-trace d="M276 96L316 145L276 192L237 143Z" fill="none" pathLength="100" stroke="#fffada" stroke-width="3.6" stroke-linecap="round" stroke-dasharray="22 106" opacity="0"/>
          <path fill="#351e59" opacity=".5" d="M241 128L254 123L241 133L249 126Z M294 124L306 123L298 125Z M300 163L315 151L308 160Z M249 163L260 171L255 170Z"/>
          <path fill="#f8dcff" opacity=".69" d="M236 152L249 163L245 158Z M285 183L298 165L295 172Z M305 126L312 135L307 131Z"/>
        </g>
      </g>
    </g>
    <g data-prts-eye-lag opacity="0" clip-path="url(#prts-trail-rim)">
      <g data-prts-trail="long" clip-path="url(#prts-lag-0)">
        <use href="#prts-sclera"/>
        <use data-prts-eye-delayed href="#prts-iris-art"/>
      </g>
      <g data-prts-trail="short" clip-path="url(#prts-lag-1)">
        <use href="#prts-sclera"/>
        <use data-prts-eye-delayed href="#prts-iris-art"/>
      </g>
    </g>
    <path data-prts-cast-ink fill="#211533" transform="translate(0 9)" opacity=".69" filter="url(#prts-ink-soft)"/>
    <path data-prts-eye-shade d="M70 10 H550 L520 129.32 C358 88.49 168 85.12 93 166.68Z" fill="url(#prts-eye-shadow)"/>
    <!-- Reflection belongs to the cornea. At fixation it sits above the
         pupil within the diamond, independent of the texture underneath. -->
    <g data-prts-eye-reflection opacity="0">
      <g transform="translate(295.5 130) rotate(-2) scale(.88)" filter="url(#prts-focal-soft)">
        <ellipse cx="0" cy="1" rx="29" ry="25" fill="url(#prts-distant-light)"/>
        <path fill="#f5e8ff" opacity=".55" d="M-20 -7Q-8 -18 11 -14L14 -7Q-2 -11 -21 0Z M15 -12L19 -10L21 -4L17 -6Z"/>
        <!-- Just the outer contour of a visitor in a raised hood. -->
        <path fill="url(#prts-depth-veil)" d="M-25 19L-22 9L-10 4L-12 0L-9 -10L-6 -14L1 -17Q7 -15 9 -10L11 -1L9 4L21 9L25 19L15 23L-14 22Z"/>
        <path fill="#0d0b1b" d="M-8 -4L-6 -8L2 -11L8 -6L7 0L3 6L-3 5L-7 0Z"/>
        <path fill="#d8eaff" opacity=".95" d="M-10 1Q-10 -14 -2 -16L-7 -11Z M-9 -4L-6 -9L2 -11L6 -9L1 -10Z M-18 9L-10 5L-5 11L-11 7Z M9 -7L12 -1L10 5L15 7L9 5Z"/>
        <path fill="#9faed4" opacity=".54" d="M-8 -2L-3 5L3 6L7 1L5 8L0 12L-5 7Z M-6 -6L6 -6L5 -5L-5 -5Z M-20 11L-14 10L-15 12Z M11 7L18 10L15 12Z"/>
      </g>
    </g>
    <g id="prts-glint-art" data-prts-eye-glint>
      <g data-prts-eye-window>
        <!-- A bowed transom, split by the two mullions of a distant window. -->
        <path fill="url(#prts-bay)" opacity=".46" d="M180 137Q197 92 226 82L220 114Q195 122 180 137ZM230 81Q250 73 267 75L260 103Q245 104 224 113ZM272 76L285 78L284 101L264 102Z M329 84Q361 91 377 112L346 105Z M354 108Q382 112 394 129Q379 121 361 120Z"/>
        <path fill="#a1cffa" opacity=".23" d="M183 138Q205 114 220 116L219 122L194 134ZM226 117L257 108L256 112L223 123Z M264 106L282 105L281 109L263 111Z"/>
        <ellipse cx="222" cy="108" rx="47" ry="27" fill="url(#prts-glint-light)" opacity=".8"/>
        <path fill="#f8fbff" d="M198 118Q203 105 219 100L217 108L212 111L216 111Q209 118 198 118Z M224 99Q239 94 244 100Q240 106 222 111L222 106Z M185 127Q193 118 200 120Q194 125 185 127Z"/>
        <path fill="#e1faff" d="M245 103Q255 98 266 97L254 101Z M193 131Q203 122 217 120Q202 125 193 131Z M354 164Q365 154 384 151L369 159Z"/>
        <ellipse cx="360" cy="159" rx="29" ry="11" fill="url(#prts-glint-light)" transform="rotate(-22 360 159)" opacity=".7"/>
        <ellipse cx="247" cy="113" rx="3.7" ry="2.8" fill="#fff"/>
        <ellipse cx="253" cy="116" rx="1.5" ry="1.4" fill="#fff"/>
        <path fill="#fff6fb" d="M363 109Q364 115 371 115Q364 116 364 122Q363 116 357 116Q363 115 363 109Z"/>
        <circle cx="371" cy="139" r="2.6" fill="#ffe0fb"/>
        <circle cx="344" cy="171" r="2" fill="#f2ffff"/>
      </g>
    </g>
  </g>
  <g clip-path="url(#prts-eye-opening)">
    <g data-prts-eye-film>
      <path data-prts-eye-moisture d="M117.78 180.84 Q150.55 194.3 193.99 204.85 Q150.55 198.5 117.78 180.84ZM186.34 204.92 Q246.37 214.84 312.86 215.29 Q246.37 221.04 186.34 204.92ZM273.85 215.91 Q356.53 213.31 427.09 193.27 Q356.53 222.71 273.85 215.91ZM389.62 204.6 Q469.03 187.2 509.26 144.8 Q469.03 194.4 389.62 204.6ZM156.69 193.67 Q162.8 192.36 169.16 196.46 Q162.8 197.96 156.69 193.67ZM380.27 203.43 Q394.42 197.55 407.84 197.78 Q394.42 204.65 380.27 203.43ZM411.58 196.26 Q415.31 193.6 418.97 194.09 Q415.31 196.84 411.58 196.26ZM469.33 174.74 Q476.55 169.01 483.07 166.42 Q476.55 172.67 469.33 174.74Z" fill="url(#prts-wet-edge)"/>
      <g clip-path="url(#prts-film-edge)">
        <ellipse data-prts-eye-ripple cx="304" cy="205" rx="46" ry="46" fill="url(#prts-film-ray)"/>
      </g>
    </g>
    <path data-prts-eye-wet fill="url(#prts-tear)" opacity=".88" d="M107.33 175.14 Q127.22 184.88 152.78 193.98 Q127.22 187.22 107.33 175.14ZM123.69 183.23 Q146.02 191.56 173.27 198.51 Q146.02 193.26 123.69 183.23ZM157.56 195.95 Q186.91 203.38 220.62 209.57 Q186.91 206.34 157.56 195.95ZM255.52 215.21 Q284.05 216.11 312.86 215.69 Q284.05 217.99 255.52 215.21ZM341.63 212.61 Q366.09 208.21 389.13 204.2 Q366.09 211.21 341.63 212.61ZM399.3 202.44 Q409.84 197.62 419.88 196.81 Q409.84 202.22 399.3 202.44ZM427.09 195.47 Q456.31 183.25 478.99 168.3 Q456.31 186.05 427.09 195.47ZM454.68 185.27 Q478.49 172.64 495.96 158.81 Q478.49 176.12 454.68 185.27ZM498.84 156.45 Q506.63 148.5 512.7 141.4 Q506.63 150.42 498.84 156.45Z"/>
  </g>
  <path data-prts-eye-contour fill="url(#prts-seam)" opacity=".78" d="M108 177.03 Q138.31 193.36 180.22 205.43 Q138.31 195.96 108 177.03ZM141 196.12 Q174.05 206.66 214.11 212.52 Q174.05 207.86 141 196.12ZM325.99 221.74 Q382.17 216.43 429.76 200.55 Q382.17 219.19 325.99 221.74ZM404.06 214.26 Q454.26 198.25 488.3 170.41 Q454.26 200.49 404.06 214.26ZM468.96 187.66 Q491.94 171.47 507.32 151.74 Q491.94 173.13 468.96 187.66Z"/>
  <path data-prts-eye-lower fill="url(#prts-eye-lash)" stroke="url(#prts-eye-rim)" stroke-width=".8" d="M196.89 208.27 C316.43 233.27 477.08 214.48 520 129.32 C482.08 219.04 311.43 235.71 196.89 208.27Z"/>
  <path data-prts-eye-fold fill="none" stroke="url(#prts-eye-crease)" stroke-width="2" opacity="0" d="M325.99 232.74 Q464.45 209.23 510.9 150.13"/>
  <path data-prts-eye-corner fill="url(#prts-velvet)" d="M520 129.32 Q496.47 115.75 470.7 104.26 Q509.23 126.99 480.73 174.48 Q513.25 136.9 520 129.32ZM400.73 208.09 Q447.28 195.35 480.71 174.11 Q447.28 198.75 400.73 208.09ZM458.65 187.3 Q497.9 163.92 517.44 134.08 Q497.9 170.72 458.65 187.3ZM407.08 205.48 Q410.25 212.58 415.78 212.42 Q411.3 210.57 410.48 204.02ZM439.86 194.29 Q445.67 205 458.31 204.37 Q448.07 201.91 444.76 192.7ZM448.56 190.95 Q453.38 197.91 466.81 197.05 Q455.93 195.76 451.06 189.57ZM471.25 178.49 Q477.55 183.39 493.35 182.25 Q480.55 181.69 475.45 176.96ZM484.8 168.02 Q493.97 173.64 515.3 172.05 Q498.02 171.6 491.8 166.25ZM492.87 162.12 Q499.48 163.16 516.07 161.79 Q502.63 162.4 497.27 160.57Z"/>
  <path data-prts-eye-lash fill="url(#prts-eye-lash)" stroke="url(#prts-eye-rim)" stroke-width=".46" d="M93 166.68 C168 37.12 358 44.49 520 129.32 C536.02 127.92 554.71 119.16 570.73 88.39 Q559.16 102.76 542.25 106.01 Q552.93 102.41 558.27 91.26 C537.8 108.18 500.51 103.25 465.71 84.87 Q484.15 95.21 493.09 89.04 C465.22 89.09 436.66 69.78 397.49 56.47 C349.19 45.9 292.58 42.92 253.78 48.97 Q173.99 69.5 135.95 107.04 Q109.58 137.96 93 166.68Z"/>
  <path data-prts-eye-bristles fill="url(#prts-eye-lash)" opacity=".88" d="M111.76 135.81 Q141.03 93.7 182.22 71.73 Q141.03 96.98 111.76 135.81ZM147.56 99.01 Q182.66 67.89 226.89 54.58 Q182.66 70.79 147.56 99.01ZM220.9 58.93 Q255.52 45.79 294 43.23 Q255.52 47.75 220.9 58.93ZM355.61 50.78 Q388.59 52.45 422.09 63.66 Q388.59 57.05 355.61 50.78ZM390.47 58.91 Q432.19 69.47 473.69 89.5 Q432.19 71.67 390.47 58.91ZM464.22 99.62 Q531.57 129.2 563.61 116.61 Q533.35 134.38 464.22 99.62Z"/>
  <path data-prts-eye-highlight fill="url(#prts-ribbon)" opacity=".93" d="M97.16 159.27 Q123.52 114.55 163.8 91.84 Q123.52 117.95 97.16 159.27ZM122.33 124.22 Q157.37 82.88 205.82 68.04 Q157.37 89.28 122.33 124.22ZM174.19 81.42 Q198.06 66.99 225.17 60.95 Q198.06 69.79 174.19 81.42ZM242.61 59.71 Q270.8 55.84 301.13 59.37 Q270.8 58.04 242.61 59.71ZM316.48 52.14 Q335.8 52.31 355.61 59.78 Q335.8 57.71 316.48 52.14ZM366.02 61.63 Q378.2 64.33 390.47 70.91 Q378.2 67.53 366.02 61.63ZM420.58 75.19 Q466.01 90.48 510.25 119.32 Q466.01 95.88 420.58 75.19ZM255.13 51.07 Q275.01 47.3 295.9 51.25 Q275.01 52.54 255.13 51.07ZM366.52 57.72 Q387.17 61.8 408.03 73.5 Q387.17 67.5 366.52 57.72ZM411.54 68.5 Q428.13 73.18 444.69 82.22 Q428.13 76.38 411.54 68.5ZM121.73 127.82 Q132.39 114.7 144.52 107.19 Q132.39 118.3 121.73 127.82ZM485.62 104.67 Q544.92 118.24 561.83 100.74 Q546.7 121.65 485.62 104.67Z"/>
  <path data-prts-eye-sheen fill="url(#prts-ink-flash)" opacity=".97" d="M111.48 139.14 Q130.18 114.27 154.14 98.62 Q130.18 116.37 111.48 139.14ZM148.93 101.07 Q162.85 88.95 178.37 82.45 Q162.85 92.15 148.93 101.07ZM174.19 83.42 Q179.48 79.73 184.95 78.57 Q179.48 81.97 174.19 83.42ZM206.23 77.91 Q251.97 63.01 304.94 66.5 Q251.97 65.47 206.23 77.91ZM311.66 66.83 Q329.71 66.62 348.2 70.62 Q329.71 69.14 311.66 66.83ZM324.22 52.76 Q333.69 52.02 343.28 55.92 Q333.69 56.22 324.22 52.76ZM346.23 56.34 Q349.68 56.53 353.14 59.38 Q349.68 59.13 346.23 56.34ZM392.48 79.4 Q432.7 88.57 472.7 106.09 Q432.7 90.17 392.48 79.4ZM444.19 83.04 Q456.73 88.17 469.21 96.64 Q456.73 90.87 444.19 83.04ZM278.52 48.41 Q294.35 48.77 310.7 53.78 Q294.35 51.97 278.52 48.41ZM360.56 54.63 Q375.45 58.74 390.47 65.91 Q375.45 60.78 360.56 54.63ZM407.02 70.22 Q426.37 76.14 445.69 85.58 Q426.37 78.08 407.02 70.22ZM471.7 101.67 Q529.79 123.12 541.36 115.88 Q530.68 125.72 471.7 101.67Z"/>
  <path data-prts-eye-flicks fill="#1e0d22" opacity=".58" d="M113.41 133.86 Q128.05 113.22 145.87 100.21 Q128.05 116.58 113.41 133.86ZM149.28 96.83 Q164.94 87.32 182.61 82.56 Q164.94 89.02 149.28 96.83ZM191.64 73.89 Q210.16 63.12 230.35 57.87 Q210.16 65.64 191.64 73.89ZM219.62 61.24 Q239.18 57.39 260.11 58.57 Q239.18 59.59 219.62 61.24ZM308.3 55.65 Q340.99 52.99 374.98 59.41 Q340.99 56.59 308.3 55.65ZM341.81 65.73 Q368.87 65.33 396.49 70.41 Q368.87 67.33 341.81 65.73ZM401 73.58 Q437.48 80.17 473.69 94.5 Q437.48 82.41 401 73.58ZM437.66 83.75 Q472.4 97.25 506.33 118.38 Q472.4 100.13 437.66 83.75Z"/>
  ${relay ? '</g>' : ''}
  </g>
  </g>
  </g>
  ${relay ? '' : lashNoise}
</svg>`
}

// A few pixels detach from the outer lash as its colour settles.
const lashNoise = `<g data-prts-lash-noise opacity="0">
  <path fill="#8deeff" d="M462 79h3v1h-3Z M491 92h2v1h-2Z M512 101h5v1h-5Z M530 108h2v2h-2Z M550 96h3v1h-3Z M522 130h4v1h-4Z M498 152h2v1h-2Z"/>
  <path fill="#d3a3ff" d="M480 89h2v2h-2Z M510 97h3v1h-3Z M527 111h6v1h-6Z M546 104h2v1h-2Z M561 90h1v1h-1Z M518 137h2v2h-2Z M495 156h4v1h-4Z"/>
</g>`

// Keep a second aperture, shadow and lashes behind the torn foreground.
// Only the sclera and the reflected window are shared between the feeds.
function amiyaEye() {
  return `<g data-prts-amiya-eye visibility="hidden">
  <defs>
    <clipPath id="prts-amiya-bound"><circle cx="313" cy="130" r="118.3"/></clipPath>
    <linearGradient id="prts-amiya-iris" x2=".18" y2="1">
      <stop offset=".2" stop-color="#271831"/><stop offset=".43" stop-color="#793955"/>
      <stop offset=".61" stop-color="#696499"/><stop offset=".8" stop-color="#63cdef"/>
      <stop offset="1" stop-color="#bdebf7"/>
    </linearGradient>
    <radialGradient id="prts-amiya-pupil" cx=".49" cy=".2" r=".8">
      <stop stop-color="#2a142b"/><stop offset=".38" stop-color="#5a203c"/>
      <stop offset=".62" stop-color="#943750"/><stop offset=".85" stop-color="#70406c"/>
      <stop offset="1" stop-color="#3d4075"/>
    </radialGradient>
    <radialGradient id="prts-amiya-heart" cx=".48" cy=".41" r=".59">
      <stop stop-color="#110f21"/><stop offset=".58" stop-color="#240e28"/>
      <stop offset=".84" stop-color="#441932"/><stop offset="1" stop-color="#873354"/>
    </radialGradient>
    <linearGradient id="prts-amiya-fire" x1=".1" y1=".4" x2=".8" y2=".9">
      <stop stop-color="#ffb797"/><stop offset=".4" stop-color="#ff7894"/>
      <stop offset="1" stop-color="#e181dd" stop-opacity=".2"/>
    </linearGradient>
    <radialGradient id="prts-amiya-flare">
      <stop stop-color="#ffe3b7"/><stop offset=".22" stop-color="#ffb88c" stop-opacity=".85"/>
      <stop offset=".57" stop-color="#ff6c85" stop-opacity=".38"/><stop offset="1" stop-color="#ff82ad" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <clipPath id="prts-amiya-opening">
    <path data-prts-amiya-lid="opening" d="M106.79 163.27 C205 52 342 38 493.46 136.97 C396 246 216 247 106.79 163.27Z"/>
  </clipPath>
  <path data-prts-amiya-lid="crease" fill="url(#prts-eye-crease)" opacity=".63"/>
  <path data-prts-amiya-lid="lashes" fill="url(#prts-amiya-ink)" stroke="url(#prts-amiya-silk)" stroke-width=".51" stroke-linejoin="round" stroke-opacity=".51" opacity=".94"/>
  <g clip-path="url(#prts-amiya-opening)">
  <use href="#prts-sclera"/>
  <g data-prts-amiya-focus>
  <g data-prts-amiya-iris transform="translate(296 139) scale(.765) translate(-313 -130)">
    <circle cx="313" cy="130" r="120" fill="#2a1a39"/>
    <circle cx="313" cy="130" r="116" fill="url(#prts-amiya-iris)"/>
    <image x="193" y="10" width="240" height="240" clip-path="url(#prts-amiya-bound)" href="${typeof __PRTS_AMIYA_IRIS__ === 'string' ? __PRTS_AMIYA_IRIS__ : ''}"/>
    <path fill="#b7eaff" opacity=".58" d="M196 130Q199 191 252 228L241 222Q198 190 196 130Z M414 178Q430 146 429 124Q433 153 414 178Z"/>
    <g data-prts-amiya-pupil>
      <path fill="url(#prts-amiya-pupil)" opacity=".86" d="M259 121Q269 74 316 77Q360 78 370 124L362 116 365 138 355 132 350 151 345 145 329 168 331 161 316 174 304 171 288 157 289 165 271 144 274 148 264 126 268 133Z"/>
      <path fill="#fa98b4" opacity=".43" d="M261 126Q268 94 303 86L292 91 299 90 280 102 277 100Z M322 84Q352 88 366 115L352 104 352 110 338 96Z M281 143Q291 159 309 161L298 163Z"/>
      <path fill="url(#prts-amiya-fire)" d="M266 126Q271 95 306 90L289 101 293 100 276 114 275 110Z M332 92L352 102 365 122 349 108 350 114Z M295 148L308 157 302 156Z"/>
      <ellipse cx="313" cy="130" rx="34" ry="39" fill="url(#prts-amiya-heart)"/>
      <path fill="#200f26" d="M289 120Q292 98 315 103L310 106Q344 105 334 140L329 136Q325 155 314 158L314 154Q293 157 289 125L293 128Z"/>
      <ellipse cx="313" cy="129" rx="22" ry="26" fill="url(#prts-still-water)" opacity=".72"/>
      <path fill="#be556f" opacity=".4" d="M292 115Q306 97 329 112L322 111 331 118Q311 104 292 115Z M293 135L305 147 303 142 319 149 313 152Q299 150 293 135Z"/>
      <path fill="#ffcd9d" d="M276 109Q283 100 294 97L286 103 287 101Z M347 105L355 115 345 109Z M335 143L339 137 338 141Z"/>
      <path fill="#f790ad" opacity=".79" d="M271 134L279 145 275 143Z M281 121L288 115 283 122Z M342 121L354 128 346 126Z M317 159L331 151 326 157Z"/>
    </g>
    <g data-prts-amiya-light>
      <path fill="#b1c5ff" opacity=".19" d="M293 123Q306 114 320 116L318 122Q304 122 293 129Z M323 116L330 119 330 124 321 122Z"/>
      <path fill="#ffe4c3" opacity=".75" d="M296 126Q299 123 308 122Q303 125 296 126Z"/>
      <circle cx="309.7" cy="121.5" r="1.1" fill="#ffefe1" opacity=".9"/>
      <ellipse fill="url(#prts-amiya-flare)" cx="280" cy="108" rx="29" ry="24" opacity=".66"/>
      <ellipse fill="url(#prts-amiya-flare)" cx="367" cy="164" rx="16" ry="12" opacity=".8"/>
      <path fill="#fff2cd" d="M271 115Q274 107 283 104L280 110Z M363 165Q366 161 372 161Q369 165 363 165Z"/>
      <path fill="#e5ffff" d="M228 169L243 183 235 178Z M254 189L271 199 259 195Z M297 219Q327 223 346 214L337 220 324 222Z M375 195L392 177 387 187Z"/>
      <circle fill="#fff" cx="288" cy="108" r="1.65"/><circle fill="#dbffff" cx="339" cy="198" r="1.9"/>
      <path fill="#dcffff" d="M259 171Q260 177 265 178Q259 179 258 185Q258 179 252 178Q258 177 259 171Z"/>
    </g>
  </g>
  </g>
  <path data-prts-amiya-lid="lash" fill="#251930" transform="translate(0 8)" opacity=".63" filter="url(#prts-ink-soft)"/>
  <path data-prts-amiya-lid="shade" fill="url(#prts-eye-shadow)"/>
  <use href="#prts-glint-art"/>
  <path data-prts-amiya-lid="moisture" fill="url(#prts-tear)" opacity=".65"/>
  <path data-prts-amiya-lid="wet" fill="url(#prts-tear)" opacity=".88"/>
  </g>
  <path data-prts-amiya-lid="contour" fill="url(#prts-seam)" opacity=".78"/>
  <path data-prts-amiya-lid="lower" fill="url(#prts-amiya-ink)" stroke="url(#prts-eye-rim)" stroke-width=".8"/>
  <path data-prts-amiya-lid="corner" fill="url(#prts-amiya-ink)"/>
  <path data-prts-amiya-lid="lash" fill="url(#prts-amiya-ink)" stroke="url(#prts-eye-rim)" stroke-width=".46"/>
  <path data-prts-amiya-lid="bristles" fill="url(#prts-amiya-ink)" opacity=".88"/>
  <path data-prts-amiya-lid="highlight" fill="url(#prts-amiya-light)" opacity=".78"/>
  <path data-prts-amiya-lid="sheen" fill="url(#prts-amiya-light)" opacity=".83"/>
  <path data-prts-amiya-lid="flicks" fill="#190f2a" opacity=".58"/>
</g>`
}
