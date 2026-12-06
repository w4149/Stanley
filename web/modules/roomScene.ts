/**
 * 共用的房间场景组件。
 * 房间本体、墙上的消防栓箱/皮衣/海报/平板、墙脚长桌、地上的土埋 RTX 与斑马线，
 * 以及中央的 1984 Mac 外壳与木方，全部只在这里维护一份。
 * 各扩展模块页面只写自己的 HUD 与 Mac 屏幕里的内容，启动时调用 mountRoomScene() 注入。
 * 屏幕内容由调用方以 HTML 字符串传入（放到 .mac-screen 插槽里）。
 */

const ROOM_HTML = `  <!-- 房间本体：只有后墙 / 地板 / 天花板（左右无墙） -->
  <div class="ceiling"><div class="ceil-light"></div><div class="ceil-vent"></div></div>
  <div class="back-wall"></div>
  <div class="baseboard"></div>
  <div class="floor"></div>
  <div class="vignette"></div>

  <!-- 陈设：墙上的消防栓箱与皮衣、墙脚长桌、落在地板上的土埋显卡 -->
  <div class="hydrant" id="fireBox" title="墙上的消防栓箱（点击开门）">
    <div class="firebox-case">
      <div class="firebox-interior">
        <svg viewBox="0 0 120 150" aria-hidden="true">
          <rect x="2" y="2" width="116" height="146" fill="#2e3236" stroke="#1b1e20" stroke-width="2"/>
          <circle cx="60" cy="60" r="36" fill="#a83333" stroke="#7c2020" stroke-width="3"/>
          <circle cx="60" cy="60" r="22" fill="#8d2727" stroke="#6d1b1b" stroke-width="2"/>
          <circle cx="60" cy="60" r="9" fill="#cfcfca"/>
          <path d="M26 118 q10-18 26-8 M94 118 q-10-18-26-8" stroke="#7a1f1f" stroke-width="6" fill="none"/>
          <circle cx="34" cy="122" r="9" fill="#c0392b" stroke="#7a1f1f" stroke-width="2"/>
          <circle cx="86" cy="122" r="9" fill="#c0392b" stroke="#7a1f1f" stroke-width="2"/>
        </svg>
      </div>
      <div class="firebox-door" id="fireBoxDoor">
        <div class="firebox-face firebox-face-front">
          <svg viewBox="0 0 120 150" aria-hidden="true">
            <rect x="2" y="2" width="116" height="146" fill="#c0392b" stroke="#8b1f1f" stroke-width="3"/>
            <image href="/modules/firebox-lingtang.jpg" x="6" y="8" width="108" height="134" preserveAspectRatio="xMidYMid slice"/>
            <rect x="6" y="8" width="108" height="134" fill="none" stroke="#8b1f1f" stroke-width="1"/>
          </svg>
        </div>
        <div class="firebox-face firebox-face-back">
          <svg viewBox="0 0 120 150" aria-hidden="true">
            <rect x="2" y="2" width="116" height="146" fill="#c0392b" stroke="#8b1f1f" stroke-width="3"/>
            <image href="/modules/firebox-xiaolu.jpg" x="6" y="8" width="108" height="134" preserveAspectRatio="xMidYMid slice"/>
            <rect x="6" y="8" width="108" height="134" fill="none" stroke="#8b1f1f" stroke-width="1"/>
          </svg>
        </div>
      </div>
    </div>
  </div>

  <!-- RTX 土堆正上方的后墙：按用户参考图重绘的素面翻领皮衣，敞开挂 -->
  <div class="leather-jacket" title="素面翻领皮衣（黄仁勋同款，敞开挂）" aria-label="敞开挂着的素面翻领皮衣">
    <svg viewBox="0 0 180 220" aria-hidden="true">
      <defs>
        <linearGradient id="jacketSheen" x1="0" y1="0" x2="0.85" y2="1">
          <stop offset="0" stop-color="#77685b"/>
          <stop offset=".2" stop-color="#4a4038"/>
          <stop offset=".6" stop-color="#28231f"/>
          <stop offset="1" stop-color="#100e0d"/>
        </linearGradient>
        <linearGradient id="sleeveSheen" x1="0" y1="0" x2="1" y2="0.5">
          <stop offset="0" stop-color="#6b5c50"/>
          <stop offset=".5" stop-color="#342e29"/>
          <stop offset="1" stop-color="#161412"/>
        </linearGradient>
        <!-- 内里报纸严格裁切在敞开处（黑色 T 恤区），不贴到棕色外表面 -->
        <clipPath id="jacketInnerClip"><path d="M70 58 L110 58 L108 200 L72 200 Z"/></clipPath>
      </defs>
      <circle cx="90" cy="8" r="3" fill="#8d8d88"/>
      <path d="M90 11 v7 M90 18 L68 36 M90 18 L112 36 M68 36 Q90 44 112 36" fill="none" stroke="#777770" stroke-width="2"/>
      <!-- 黑色圆领 T 恤 -->
      <path d="M66 54 Q90 62 114 54 L116 202 L64 202 Z" fill="#0e0e10"/>
      <path d="M76 55 Q90 65 104 55" fill="none" stroke="#26262a" stroke-width="2"/>
      <!-- 领座 -->
      <path d="M70 42 Q90 34 110 42 L108 48 Q90 42 72 48 Z" fill="#24211e" stroke="#08080a" stroke-width="2"/>
      <!-- 长袖 -->
      <path d="M52 48 Q28 62 22 90 L18 186 Q30 192 42 194 L56 108 Z" fill="url(#jacketSheen)" stroke="#08080a" stroke-width="1.5"/>
      <path d="M128 48 Q152 62 158 90 L162 186 Q150 192 138 194 L124 108 Z" fill="url(#jacketSheen)" stroke="#08080a" stroke-width="1.5"/>
      <!-- 前片：上方 V 形敞口，向下收窄 -->
      <path d="M52 46 L36 80 L36 190 L72 200 Q78 130 68 60 Z" fill="url(#jacketSheen)" stroke="#08080a" stroke-width="2"/>
      <path d="M128 46 L144 80 L144 190 L108 200 Q102 130 112 60 Z" fill="url(#jacketSheen)" stroke="#08080a" stroke-width="2"/>
      <!-- 小尖领：领尖朝下外侧，带按扣 -->
      <path d="M68 42 L48 68 L66 74 L82 54 Z" fill="#36332f" stroke="#08080a" stroke-width="2"/>
      <path d="M112 42 L132 68 L114 74 L98 54 Z" fill="#302d2a" stroke="#08080a" stroke-width="2"/>
      <circle cx="50" cy="67" r="2" fill="#a8a39b"/>
      <circle cx="130" cy="67" r="2" fill="#a8a39b"/>
      <!-- 左前襟拉链、右前襟明线（与参考图一致的不对称门襟） -->
      <path d="M66 62 Q76 130 70 198" fill="none" stroke="#a9a49c" stroke-width="1.4" stroke-dasharray="2 2"/>
      <path d="M114 62 Q104 130 110 198" fill="none" stroke="#4a4038" stroke-width="1.5"/>
      <rect x="67" y="118" width="5" height="11" rx="1" fill="#b0aba2"/>
      <!-- 斜插袋、袖口 -->
      <path d="M44 150 Q56 156 68 150 M136 150 Q124 156 112 150" fill="none" stroke="#57534e" stroke-width="2" opacity=".8"/>
      <path d="M20 184 L42 192 M160 184 L138 192" fill="none" stroke="#5a5652" stroke-width="2"/>
      <!-- 肩部高光与皮革褶皱 -->
      <path d="M52 52 Q68 46 80 56 M128 52 Q112 46 100 56" fill="none" stroke="#b0a79c" stroke-width="3" opacity=".45"/>
      <path d="M50 74 Q46 124 50 172 M130 74 Q134 124 130 172" fill="none" stroke="#9a928a" stroke-width="2" opacity=".22"/>
      <path d="M26 96 Q34 106 30 134 M22 142 Q30 152 26 170 M154 96 Q146 106 150 134 M158 142 Q150 152 154 170" fill="none" stroke="#8a837c" stroke-width="2" opacity=".2"/>
      <path d="M46 92 Q54 106 48 130 M134 92 Q126 106 132 130 M44 136 Q52 152 46 176 M136 136 Q128 152 134 176" fill="none" stroke="#8a837c" stroke-width="2" opacity=".16"/>
      <!-- 内里贴满大张新闻报道：三张报纸层叠铺满，压暗一档像在阴影里 -->
      <g clip-path="url(#jacketInnerClip)">
      <g transform="rotate(-2 89 83)"><rect x="63" y="51.4" width="54" height="66" fill="#000" opacity=".28"/><rect x="62" y="50" width="54" height="66" fill="#ddd3b8" stroke="#9d9278" stroke-width=".45"/><rect x="64.16" y="51.65" width="49.68" height="7.59" fill="#26221b"/><rect x="65.78" y="53.30" width="33.48" height="0.92" fill="#d9cfb4" opacity=".9"/><rect x="65.78" y="55.15" width="28.62" height="0.92" fill="#d9cfb4" opacity=".9"/><rect x="65.78" y="57.00" width="23.76" height="0.92" fill="#d9cfb4" opacity=".9"/><rect x="64.16" y="61.22" width="22.68" height="13.20" fill="#5d574a"/><rect x="65.24" y="62.54" width="20.52" height="10.56" fill="#827b69" opacity=".8"/><rect x="89.00" y="61.88" width="22.68" height="2.31" fill="#332f27"/><rect x="89.00" y="65.51" width="17.28" height="1.65" fill="#443f34"/><rect x="89.00" y="69.14" width="21.60" height="1.65" fill="#443f34"/><rect x="65.78" y="76.40" width="47.72" height="0.66" fill="#4c463b" opacity=".82"/><rect x="65.78" y="78.71" width="39.72" height="0.66" fill="#4c463b" opacity=".82"/><rect x="65.78" y="81.02" width="46.72" height="0.66" fill="#4c463b" opacity=".82"/><rect x="65.78" y="83.33" width="38.72" height="0.66" fill="#4c463b" opacity=".82"/><rect x="65.78" y="85.64" width="45.72" height="0.66" fill="#4c463b" opacity=".82"/><rect x="65.78" y="87.95" width="37.72" height="0.66" fill="#4c463b" opacity=".82"/><rect x="65.78" y="90.26" width="44.72" height="0.66" fill="#4c463b" opacity=".82"/><rect x="65.78" y="92.57" width="36.72" height="0.66" fill="#4c463b" opacity=".82"/><rect x="65.78" y="94.88" width="43.72" height="0.66" fill="#4c463b" opacity=".82"/><rect x="65.78" y="97.19" width="50.72" height="0.66" fill="#4c463b" opacity=".82"/><rect x="65.78" y="99.50" width="42.72" height="0.66" fill="#4c463b" opacity=".82"/><rect x="65.78" y="101.81" width="49.72" height="0.66" fill="#4c463b" opacity=".82"/><rect x="65.78" y="104.12" width="41.72" height="0.66" fill="#4c463b" opacity=".82"/><rect x="65.78" y="106.43" width="48.72" height="0.66" fill="#4c463b" opacity=".82"/><rect x="65.78" y="108.74" width="40.72" height="0.66" fill="#4c463b" opacity=".82"/><rect x="65.78" y="111.05" width="47.72" height="0.66" fill="#4c463b" opacity=".82"/></g>
      <g transform="rotate(1.5 89 141)"><rect x="63" y="109.4" width="54" height="66" fill="#000" opacity=".28"/><rect x="62" y="108" width="54" height="66" fill="#ddd3b8" stroke="#9d9278" stroke-width=".45"/><rect x="64.16" y="109.65" width="49.68" height="7.59" fill="#26221b"/><rect x="65.78" y="111.30" width="33.48" height="0.92" fill="#d9cfb4" opacity=".9"/><rect x="65.78" y="113.15" width="28.62" height="0.92" fill="#d9cfb4" opacity=".9"/><rect x="65.78" y="115.00" width="23.76" height="0.92" fill="#d9cfb4" opacity=".9"/><rect x="64.16" y="119.22" width="22.68" height="13.20" fill="#5d574a"/><rect x="65.24" y="120.54" width="20.52" height="10.56" fill="#827b69" opacity=".8"/><rect x="89.00" y="119.88" width="22.68" height="2.31" fill="#332f27"/><rect x="89.00" y="123.51" width="17.28" height="1.65" fill="#443f34"/><rect x="89.00" y="127.14" width="21.60" height="1.65" fill="#443f34"/><rect x="65.78" y="134.40" width="43.72" height="0.66" fill="#4c463b" opacity=".82"/><rect x="65.78" y="136.71" width="50.72" height="0.66" fill="#4c463b" opacity=".82"/><rect x="65.78" y="139.02" width="42.72" height="0.66" fill="#4c463b" opacity=".82"/><rect x="65.78" y="141.33" width="49.72" height="0.66" fill="#4c463b" opacity=".82"/><rect x="65.78" y="143.64" width="41.72" height="0.66" fill="#4c463b" opacity=".82"/><rect x="65.78" y="145.95" width="48.72" height="0.66" fill="#4c463b" opacity=".82"/><rect x="65.78" y="148.26" width="40.72" height="0.66" fill="#4c463b" opacity=".82"/><rect x="65.78" y="150.57" width="47.72" height="0.66" fill="#4c463b" opacity=".82"/><rect x="65.78" y="152.88" width="39.72" height="0.66" fill="#4c463b" opacity=".82"/><rect x="65.78" y="155.19" width="46.72" height="0.66" fill="#4c463b" opacity=".82"/><rect x="65.78" y="157.50" width="38.72" height="0.66" fill="#4c463b" opacity=".82"/><rect x="65.78" y="159.81" width="45.72" height="0.66" fill="#4c463b" opacity=".82"/><rect x="65.78" y="162.12" width="37.72" height="0.66" fill="#4c463b" opacity=".82"/><rect x="65.78" y="164.43" width="44.72" height="0.66" fill="#4c463b" opacity=".82"/><rect x="65.78" y="166.74" width="36.72" height="0.66" fill="#4c463b" opacity=".82"/><rect x="65.78" y="169.05" width="43.72" height="0.66" fill="#4c463b" opacity=".82"/></g>
      <g transform="rotate(-1 89 192)"><rect x="63" y="167.4" width="54" height="52" fill="#000" opacity=".28"/><rect x="62" y="166" width="54" height="52" fill="#ddd3b8" stroke="#9d9278" stroke-width=".45"/><rect x="64.16" y="167.30" width="49.68" height="5.98" fill="#26221b"/><rect x="65.78" y="168.60" width="33.48" height="0.73" fill="#d9cfb4" opacity=".9"/><rect x="65.78" y="170.06" width="28.62" height="0.73" fill="#d9cfb4" opacity=".9"/><rect x="65.78" y="171.51" width="23.76" height="0.73" fill="#d9cfb4" opacity=".9"/><rect x="64.16" y="174.84" width="22.68" height="10.40" fill="#5d574a"/><rect x="65.24" y="175.88" width="20.52" height="8.32" fill="#827b69" opacity=".8"/><rect x="89.00" y="175.36" width="22.68" height="1.82" fill="#332f27"/><rect x="89.00" y="178.22" width="17.28" height="1.30" fill="#443f34"/><rect x="89.00" y="181.08" width="21.60" height="1.30" fill="#443f34"/><rect x="65.78" y="186.80" width="39.72" height="0.52" fill="#4c463b" opacity=".82"/><rect x="65.78" y="188.62" width="46.72" height="0.52" fill="#4c463b" opacity=".82"/><rect x="65.78" y="190.44" width="38.72" height="0.52" fill="#4c463b" opacity=".82"/><rect x="65.78" y="192.26" width="45.72" height="0.52" fill="#4c463b" opacity=".82"/><rect x="65.78" y="194.08" width="37.72" height="0.52" fill="#4c463b" opacity=".82"/><rect x="65.78" y="195.90" width="44.72" height="0.52" fill="#4c463b" opacity=".82"/><rect x="65.78" y="197.72" width="36.72" height="0.52" fill="#4c463b" opacity=".82"/><rect x="65.78" y="199.54" width="43.72" height="0.52" fill="#4c463b" opacity=".82"/><rect x="65.78" y="201.36" width="50.72" height="0.52" fill="#4c463b" opacity=".82"/><rect x="65.78" y="203.18" width="42.72" height="0.52" fill="#4c463b" opacity=".82"/><rect x="65.78" y="205.00" width="49.72" height="0.52" fill="#4c463b" opacity=".82"/><rect x="65.78" y="206.82" width="41.72" height="0.52" fill="#4c463b" opacity=".82"/><rect x="65.78" y="208.64" width="48.72" height="0.52" fill="#4c463b" opacity=".82"/><rect x="65.78" y="210.46" width="40.72" height="0.52" fill="#4c463b" opacity=".82"/><rect x="65.78" y="212.28" width="47.72" height="0.52" fill="#4c463b" opacity=".82"/><rect x="65.78" y="214.10" width="39.72" height="0.52" fill="#4c463b" opacity=".82"/></g>
      <rect x="68" y="56" width="46" height="148" fill="#000" opacity=".12"/>
      </g>
    </svg>
  </div>

  <!-- 最右侧墙：披头士 Abbey Road 斑马线海报 -->
  <div class="abbey-poster" title="The Beatles · Abbey Road 斑马线海报">
    <img src="/modules/abbey-road.jpg" alt="The Beatles Abbey Road 斑马线海报">
  </div>

  <!-- 海报下方一点：墙上的 10.5 寸平板 -->
  <div class="wall-tablet" title="墙上的 10.5 寸平板 · Abbey Road 斑马线街景">
    <div class="tablet-screen">
      <img src="/modules/abbey-road-street.jpg" alt="Abbey Road 斑马线街景">
    </div>
  </div>

  <!-- 四块浅灰蓝石板：按 75 度斜向平躺、半埋在深褐松散泥土里 -->
  <div class="floor-zebra" title="平躺在地上、斜向墙边的四块石板斑马线" aria-hidden="true">
    <svg viewBox="0 0 260 160">
      <defs>
        <linearGradient id="zebraMud" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="#8a5e3a"/><stop offset=".4" stop-color="#6b4528"/>
          <stop offset=".75" stop-color="#4d3019"/><stop offset="1" stop-color="#35200f"/>
        </linearGradient>
        <linearGradient id="slabFace" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="#c4cccd"/><stop offset="1" stop-color="#9aa5a7"/>
        </linearGradient>
        <filter id="mudGrain" x="-5%" y="-5%" width="110%" height="110%">
          <feTurbulence type="fractalNoise" baseFrequency="0.8" numOctaves="4" seed="11" result="n"/>
          <feColorMatrix in="n" type="matrix" values="0 0 0 0 0.18  0 0 0 0 0.10  0 0 0 0 0.04  0 0 0 0.75 -0.25"/>
          <feComposite in2="SourceGraphic" operator="in"/>
        </filter>
      </defs>
      <ellipse cx="13.6" cy="144.9" rx="20.5" ry="2.9" fill="rgba(0,0,0,0.09)"/><ellipse cx="35.0" cy="140.7" rx="28.2" ry="2.7" fill="rgba(0,0,0,0.04)"/><ellipse cx="79.4" cy="144.2" rx="20.9" ry="2.4" fill="rgba(0,0,0,0.05)"/><ellipse cx="95.1" cy="143.2" rx="27.9" ry="2.7" fill="rgba(0,0,0,0.04)"/><ellipse cx="133.0" cy="140.3" rx="24.9" ry="1.6" fill="rgba(0,0,0,0.09)"/><ellipse cx="165.3" cy="143.5" rx="21.4" ry="1.6" fill="rgba(0,0,0,0.05)"/><ellipse cx="196.1" cy="144.2" rx="23.3" ry="2.1" fill="rgba(0,0,0,0.03)"/><ellipse cx="219.4" cy="143.2" rx="28.9" ry="2.2" fill="rgba(0,0,0,0.05)"/><ellipse cx="247.6" cy="143.7" rx="29.9" ry="2.8" fill="rgba(0,0,0,0.08)"/>
      <path d="M8 112 Q22 96 42 92 Q60 86 78 90 Q98 84 118 88 Q140 84 160 90 Q182 86 202 92 Q228 96 246 108 C254 116 258 128 258 140 Q244 144 228 140 Q208 146 188 140 Q166 145 146 140 Q124 146 104 140 Q82 145 62 140 Q40 145 22 140 Q10 138 6 130 Q4 120 8 112 Z" fill="url(#zebraMud)"/>
      <path d="M8 112 Q22 96 42 92 Q60 86 78 90 Q98 84 118 88 Q140 84 160 90 Q182 86 202 92 Q228 96 246 108 C254 116 258 128 258 140 Q244 144 228 140 Q208 146 188 140 Q166 145 146 140 Q124 146 104 140 Q82 145 62 140 Q40 145 22 140 Q10 138 6 130 Q4 120 8 112 Z" fill="#000" filter="url(#mudGrain)" opacity=".65"/>
      <g><polygon points="145.8,118.0 145.3,118.3 142.9,118.2 143.1,117.6 145.9,117.0" fill="#8a5d38" opacity="0.62"/><polygon points="129.9,131.2 129.5,131.5 127.7,131.3 127.5,130.2 128.6,130.2" fill="#5c3c22" opacity="0.64"/><polygon points="132.4,96.2 131.9,96.5 130.5,96.7 130.4,96.0 131.6,95.8" fill="#5c3c22" opacity="0.69"/><polygon points="223.0,137.0 222.1,137.7 221.8,136.8" fill="#8a5d38" opacity="0.47"/><polygon points="83.2,101.9 81.7,102.5 81.5,101.1" fill="#321e0e" opacity="0.48"/><polygon points="60.2,135.2 58.8,135.9 56.8,135.4 57.5,134.9 60.5,134.3" fill="#7a5333" opacity="0.30"/><polygon points="183.4,126.8 182.3,127.6 182.0,126.4" fill="#744b2d" opacity="0.59"/><polygon points="108.4,131.8 105.2,132.7 105.9,131.0" fill="#744b2d" opacity="0.55"/><polygon points="198.0,109.6 197.4,110.0 195.9,109.8 196.5,109.3 197.2,109.2" fill="#744b2d" opacity="0.42"/><polygon points="99.7,110.6 98.5,111.0 96.9,110.5 98.3,109.2" fill="#5c3c22" opacity="0.34"/><polygon points="68.2,113.9 66.3,114.9 64.3,113.9 66.5,113.1" fill="#5c3c22" opacity="0.31"/><polygon points="212.7,131.7 211.5,132.8 209.1,132.2 208.4,131.1 210.3,130.8" fill="#422914" opacity="0.39"/><polygon points="42.5,123.5 39.8,124.1 40.6,122.7" fill="#744b2d" opacity="0.44"/><polygon points="191.1,135.7 190.2,136.1 190.0,135.6" fill="#744b2d" opacity="0.60"/><polygon points="254.6,136.8 251.8,137.5 250.7,135.8" fill="#321e0e" opacity="0.38"/><polygon points="230.2,124.5 229.5,125.3 228.2,124.8 228.3,123.8" fill="#422914" opacity="0.55"/><polygon points="138.0,103.9 137.1,104.8 136.8,103.7" fill="#8a5d38" opacity="0.57"/><polygon points="245.7,138.7 244.0,140.3 242.4,139.3 244.7,138.2" fill="#8a5d38" opacity="0.48"/><polygon points="16.5,138.9 14.8,139.6 13.4,138.9 13.2,138.4 16.0,137.7" fill="#321e0e" opacity="0.57"/><polygon points="187.6,105.3 186.4,105.3 186.3,104.6" fill="#422914" opacity="0.63"/><polygon points="62.9,112.8 62.4,113.4 61.5,112.7 62.2,112.6" fill="#7a5333" opacity="0.69"/><polygon points="208.4,113.2 208.0,113.4 207.7,113.3 207.7,112.9 207.9,112.8" fill="#7a5333" opacity="0.60"/><polygon points="183.6,114.1 183.0,114.4 181.1,113.8 180.9,113.1 183.2,113.1" fill="#5c3c22" opacity="0.64"/><polygon points="153.8,111.9 153.9,112.3 152.7,112.3 152.3,111.8 153.3,111.5" fill="#8a5d38" opacity="0.71"/><polygon points="32.2,135.9 30.1,136.9 29.9,135.3" fill="#321e0e" opacity="0.63"/><polygon points="79.8,137.3 77.5,138.1 77.4,136.8" fill="#7a5333" opacity="0.63"/><polygon points="162.9,114.8 162.2,115.2 160.9,115.4 160.1,114.1 162.4,113.9" fill="#8a5d38" opacity="0.32"/><polygon points="164.7,99.0 160.6,100.0 161.9,98.2" fill="#5c3c22" opacity="0.49"/><polygon points="152.6,108.1 150.9,108.5 149.5,107.5 151.3,107.0" fill="#6b4528" opacity="0.52"/><polygon points="172.0,111.4 170.8,112.4 168.0,112.4 167.1,110.7 171.3,110.4" fill="#543520" opacity="0.46"/><polygon points="51.6,133.4 50.3,134.6 49.3,132.8" fill="#543520" opacity="0.36"/><polygon points="58.7,134.1 56.8,135.3 54.0,134.5 55.2,133.5 56.9,133.2" fill="#321e0e" opacity="0.29"/><polygon points="56.7,131.0 55.8,131.4 56.1,130.7" fill="#543520" opacity="0.31"/><polygon points="132.2,98.6 129.1,99.4 129.0,98.3" fill="#543520" opacity="0.33"/><polygon points="38.3,128.4 37.3,128.8 35.8,128.3 36.0,127.5 38.0,127.4" fill="#543520" opacity="0.45"/><polygon points="55.9,124.3 53.6,125.1 53.5,123.3" fill="#5c3c22" opacity="0.61"/><polygon points="213.4,120.4 211.0,120.9 210.0,120.5 209.6,119.4 212.2,119.0" fill="#422914" opacity="0.51"/><polygon points="99.3,134.8 97.9,135.1 97.6,134.3" fill="#422914" opacity="0.70"/><polygon points="61.5,124.4 61.4,124.7 60.5,124.6 60.4,124.1 61.2,124.0" fill="#6b4528" opacity="0.56"/><polygon points="142.0,118.9 139.6,119.8 139.9,117.7" fill="#422914" opacity="0.71"/><polygon points="120.6,137.5 120.4,137.8 117.9,137.4 118.7,136.7 120.0,136.6" fill="#321e0e" opacity="0.68"/><polygon points="176.1,133.2 175.3,133.6 174.1,133.3 174.2,132.9 175.4,132.8" fill="#321e0e" opacity="0.63"/><polygon points="179.7,109.6 179.4,109.7 178.9,109.8 179.0,109.4 179.5,109.2" fill="#5c3c22" opacity="0.46"/><polygon points="87.7,111.1 85.9,112.5 84.2,112.0 84.4,110.9 86.0,110.0" fill="#7a5333" opacity="0.67"/><polygon points="214.5,133.5 213.6,134.4 212.8,133.6 214.2,133.3" fill="#6b4528" opacity="0.56"/><polygon points="167.1,112.6 165.6,113.4 163.3,113.1 164.2,111.7 165.7,111.0" fill="#7a5333" opacity="0.69"/><polygon points="73.8,118.2 71.8,118.9 70.8,118.0 72.2,117.1" fill="#321e0e" opacity="0.58"/><polygon points="126.9,125.0 125.4,125.6 125.3,124.2" fill="#8a5d38" opacity="0.34"/><polygon points="203.6,139.6 202.3,140.4 201.4,140.2 201.7,139.1" fill="#8a5d38" opacity="0.36"/><polygon points="120.5,91.4 118.9,91.9 118.2,91.5 119.7,90.6" fill="#6b4528" opacity="0.62"/><polygon points="231.2,138.0 229.3,139.1 228.3,138.4 230.2,137.5" fill="#543520" opacity="0.47"/><polygon points="240.9,136.6 240.5,137.1 239.6,136.5 240.5,136.3" fill="#321e0e" opacity="0.69"/><polygon points="19.1,133.0 18.4,133.4 18.3,132.8" fill="#8a5d38" opacity="0.71"/><polygon points="39.7,137.7 37.4,138.5 37.1,137.6 37.6,137.1" fill="#5c3c22" opacity="0.29"/><polygon points="215.1,122.6 212.8,123.4 213.1,121.9" fill="#6b4528" opacity="0.38"/><polygon points="102.9,133.8 102.1,134.3 102.0,133.7" fill="#6b4528" opacity="0.38"/><polygon points="222.4,137.6 221.4,138.2 221.1,137.1" fill="#7a5333" opacity="0.29"/><polygon points="147.7,130.8 147.4,131.5 145.5,131.2 146.0,130.4 147.2,130.5" fill="#7a5333" opacity="0.47"/><polygon points="250.5,134.8 248.9,135.2 249.2,133.8" fill="#7a5333" opacity="0.62"/><polygon points="159.1,127.1 157.9,127.8 156.5,127.2 158.0,126.1" fill="#321e0e" opacity="0.44"/><polygon points="28.6,138.1 26.2,138.8 27.2,137.6" fill="#5c3c22" opacity="0.67"/><polygon points="108.6,91.4 107.2,92.1 105.7,91.7 105.5,90.4 107.8,90.4" fill="#7a5333" opacity="0.36"/><polygon points="67.8,133.5 65.4,134.4 65.5,132.7" fill="#8a5d38" opacity="0.42"/><polygon points="229.1,139.8 227.8,140.5 227.2,139.6" fill="#7a5333" opacity="0.50"/><polygon points="63.6,112.1 62.9,112.9 61.1,112.9 61.1,112.1 61.9,111.6" fill="#5c3c22" opacity="0.43"/><polygon points="65.6,126.1 64.4,127.2 62.3,126.4 62.7,125.4 64.3,125.2" fill="#5c3c22" opacity="0.55"/><polygon points="23.5,133.3 22.8,133.9 21.6,133.6 21.8,133.1 23.1,133.1" fill="#543520" opacity="0.72"/><polygon points="187.0,106.3 185.8,106.9 185.6,106.4 186.0,105.7" fill="#6b4528" opacity="0.54"/><polygon points="83.0,136.7 81.1,137.2 81.4,136.3" fill="#422914" opacity="0.63"/><polygon points="11.9,134.3 9.5,135.3 8.9,133.9" fill="#321e0e" opacity="0.58"/><polygon points="63.6,132.4 62.4,132.8 62.1,132.0" fill="#7a5333" opacity="0.70"/><polygon points="105.9,129.9 104.4,130.0 104.0,129.3" fill="#7a5333" opacity="0.52"/><polygon points="122.8,135.4 121.3,136.4 119.6,134.6" fill="#422914" opacity="0.44"/><polygon points="121.0,121.7 119.3,122.9 118.0,121.0" fill="#422914" opacity="0.31"/><polygon points="84.8,127.7 83.5,128.3 81.5,127.4 83.9,126.5" fill="#321e0e" opacity="0.64"/><polygon points="22.7,140.0 19.2,140.7 20.2,139.4" fill="#5c3c22" opacity="0.54"/><polygon points="245.0,135.5 242.3,136.1 241.4,133.9" fill="#321e0e" opacity="0.56"/><polygon points="80.6,104.6 79.8,104.9 79.5,104.7 79.8,104.1" fill="#422914" opacity="0.69"/><polygon points="96.2,129.1 92.9,129.9 93.7,127.7" fill="#543520" opacity="0.49"/><polygon points="102.7,97.7 101.6,98.0 100.7,97.9 100.7,97.4 101.8,97.0" fill="#321e0e" opacity="0.29"/><polygon points="131.6,95.9 129.6,96.7 129.3,95.5" fill="#8a5d38" opacity="0.50"/><polygon points="97.1,130.4 96.9,130.6 95.2,130.7 95.5,129.8 96.1,129.8" fill="#744b2d" opacity="0.65"/><polygon points="188.6,127.6 185.9,128.2 185.9,127.0" fill="#321e0e" opacity="0.65"/><polygon points="177.7,102.2 176.4,103.1 175.5,102.6 175.4,102.3 176.6,102.1" fill="#321e0e" opacity="0.68"/><polygon points="165.6,140.1 161.3,141.6 161.3,139.8" fill="#744b2d" opacity="0.47"/><polygon points="158.3,103.2 156.7,104.8 155.5,104.7 155.2,103.3 157.8,102.6" fill="#744b2d" opacity="0.48"/><polygon points="229.8,130.8 228.4,131.8 226.6,131.4 226.1,130.4 229.1,130.1" fill="#8a5d38" opacity="0.56"/><polygon points="159.4,127.4 157.4,128.1 155.9,127.4 156.5,126.6 158.0,126.4" fill="#543520" opacity="0.48"/><polygon points="235.5,127.1 235.1,127.6 233.9,127.0 234.4,126.7" fill="#6b4528" opacity="0.66"/><polygon points="60.3,112.5 59.4,114.0 56.7,113.1 58.8,112.1" fill="#6b4528" opacity="0.59"/><polygon points="68.7,109.3 66.4,110.1 66.9,108.0" fill="#422914" opacity="0.54"/><polygon points="29.7,128.5 29.2,129.6 26.8,129.0 28.0,127.8 28.5,127.5" fill="#7a5333" opacity="0.46"/><polygon points="205.2,123.0 203.8,123.8 203.1,121.9" fill="#744b2d" opacity="0.33"/><polygon points="235.3,137.7 234.9,138.1 233.3,138.1 233.3,137.1 234.6,137.1" fill="#8a5d38" opacity="0.32"/><polygon points="222.7,119.4 222.0,120.2 220.3,119.7 221.7,119.0" fill="#8a5d38" opacity="0.71"/><polygon points="98.6,102.8 97.6,103.8 94.0,103.2 94.1,102.5 96.0,102.3" fill="#8a5d38" opacity="0.37"/><polygon points="9.2,139.6 8.6,140.0 7.7,139.7 7.5,139.0 8.4,139.0" fill="#744b2d" opacity="0.49"/><polygon points="160.7,103.1 158.9,103.6 158.9,102.0" fill="#543520" opacity="0.39"/><polygon points="104.0,119.5 101.7,120.6 99.7,119.9 102.1,118.7" fill="#5c3c22" opacity="0.61"/><polygon points="198.1,110.9 195.8,111.2 194.0,110.5 196.7,109.2" fill="#422914" opacity="0.48"/><polygon points="199.7,135.1 198.6,136.3 196.3,135.5 198.9,134.4" fill="#422914" opacity="0.51"/><polygon points="158.0,109.1 157.1,109.6 155.7,109.2 155.7,108.7 157.5,108.0" fill="#321e0e" opacity="0.71"/><polygon points="219.2,123.6 217.9,124.3 217.9,123.0" fill="#5c3c22" opacity="0.45"/><polygon points="46.6,116.3 45.1,116.9 44.3,116.2 45.6,115.8" fill="#7a5333" opacity="0.60"/><polygon points="58.5,129.5 56.6,130.4 56.2,128.8" fill="#744b2d" opacity="0.29"/><polygon points="59.2,108.4 58.2,109.0 57.0,108.2 58.2,108.0" fill="#321e0e" opacity="0.42"/><polygon points="249.0,133.9 246.8,134.4 246.7,132.7" fill="#5c3c22" opacity="0.47"/><polygon points="188.5,103.6 187.9,104.2 185.8,103.6 187.4,102.8" fill="#321e0e" opacity="0.66"/><polygon points="175.0,127.1 174.4,127.5 173.8,127.2 174.7,127.0" fill="#321e0e" opacity="0.41"/><polygon points="202.2,136.1 199.9,136.8 200.4,135.8" fill="#744b2d" opacity="0.62"/><polygon points="61.0,127.4 58.1,128.7 57.5,127.0" fill="#8a5d38" opacity="0.30"/><polygon points="210.6,111.8 208.3,112.9 208.3,111.6" fill="#6b4528" opacity="0.30"/><polygon points="54.6,118.2 54.0,118.6 53.3,118.3 53.8,117.7" fill="#7a5333" opacity="0.42"/><polygon points="157.5,92.8 157.3,92.8 156.3,93.0 156.5,92.3 157.1,92.3" fill="#6b4528" opacity="0.67"/><polygon points="33.3,125.8 32.1,126.6 31.3,125.3" fill="#543520" opacity="0.42"/><polygon points="201.6,116.2 200.4,116.4 199.9,116.0 201.3,115.4" fill="#744b2d" opacity="0.38"/><polygon points="26.2,138.2 25.9,138.4 25.1,138.1 25.5,137.8" fill="#6b4528" opacity="0.59"/><polygon points="157.9,113.3 157.4,114.2 155.0,113.7 154.7,113.1 156.3,112.6" fill="#744b2d" opacity="0.30"/><polygon points="143.9,90.6 142.0,90.8 142.4,89.5" fill="#8a5d38" opacity="0.42"/><polygon points="163.7,116.7 162.5,117.6 161.8,117.0 163.4,116.4" fill="#543520" opacity="0.59"/><polygon points="237.7,126.2 236.8,126.8 235.3,126.5 236.6,125.8" fill="#321e0e" opacity="0.38"/><polygon points="14.0,139.7 13.4,140.1 11.8,139.7 11.7,139.1 13.2,138.8" fill="#8a5d38" opacity="0.35"/><polygon points="223.2,121.4 222.4,121.8 221.1,121.1 222.5,120.6" fill="#8a5d38" opacity="0.49"/><polygon points="12.6,136.3 12.3,136.7 11.5,136.5 11.4,136.1 11.9,135.7" fill="#321e0e" opacity="0.51"/><polygon points="244.4,138.1 242.5,138.8 240.9,137.8 241.6,136.5" fill="#321e0e" opacity="0.69"/><polygon points="252.0,139.5 251.2,140.0 250.6,139.5 251.4,139.1" fill="#744b2d" opacity="0.40"/><polygon points="123.3,133.9 121.0,135.2 119.2,133.8 121.8,132.7" fill="#7a5333" opacity="0.29"/><polygon points="220.3,121.8 219.2,122.3 217.3,121.9 218.8,120.6" fill="#6b4528" opacity="0.52"/><polygon points="166.3,136.4 166.3,137.1 164.9,137.2 165.0,136.1 165.7,136.0" fill="#8a5d38" opacity="0.52"/><polygon points="145.0,106.1 143.3,107.6 143.3,105.7" fill="#744b2d" opacity="0.35"/><polygon points="101.0,100.5 100.0,100.9 100.0,100.0" fill="#7a5333" opacity="0.61"/><polygon points="176.2,132.5 172.9,133.4 173.1,131.5" fill="#8a5d38" opacity="0.59"/><polygon points="160.6,137.0 158.9,138.5 156.3,137.5 156.3,137.2 159.0,136.0" fill="#543520" opacity="0.59"/><polygon points="209.1,130.9 208.5,131.1 208.6,130.6" fill="#5c3c22" opacity="0.48"/><polygon points="217.8,121.4 217.2,121.8 216.8,121.5 217.3,121.0" fill="#5c3c22" opacity="0.59"/><polygon points="95.3,127.9 94.5,128.5 93.7,127.9 94.5,127.3" fill="#543520" opacity="0.65"/><polygon points="105.0,102.9 103.7,103.4 102.4,103.0 103.6,102.1" fill="#7a5333" opacity="0.63"/><polygon points="137.5,132.0 136.7,132.5 136.3,132.1 136.5,131.8" fill="#744b2d" opacity="0.42"/><polygon points="172.1,119.6 169.6,119.7 170.7,118.5" fill="#422914" opacity="0.41"/><polygon points="25.3,133.7 23.9,134.2 24.0,133.4" fill="#744b2d" opacity="0.71"/></g>
      <g><ellipse cx="39" cy="139" rx="30" ry="3" fill="rgba(0,0,0,.24)"/><ellipse cx="91" cy="137" rx="30" ry="3" fill="rgba(0,0,0,.24)"/><ellipse cx="143" cy="140" rx="30" ry="3" fill="rgba(0,0,0,.24)"/><ellipse cx="195" cy="136" rx="30" ry="3" fill="rgba(0,0,0,.24)"/></g>
      
      <g>
        <path d="M62 136 L57 96 L62 101 L67 141 Z" fill="#5d6769" stroke="#4b5557" stroke-width=".8"/>
        <path d="M16 136 L62 136 L57 96 L27 96 Z" fill="url(#slabFace)" stroke="#5c6668" stroke-width="1.4"/>
        <path d="M16 136 L62 136 L62 139 L16 139 Z" fill="#5f696b"/>
        <path d="M17.5 134 L28.5 98" stroke="#cbd3d4" stroke-width="1.4" opacity=".5"/>
        <path d="M60.5 134 L55.5 98" stroke="#687274" stroke-width="1" opacity=".55"/>
      </g>
      <g>
        <path d="M114 134 L109 92 L114 97 L119 139 Z" fill="#5d6769" stroke="#4b5557" stroke-width=".8"/>
        <path d="M68 134 L114 134 L109 92 L79 92 Z" fill="url(#slabFace)" stroke="#5c6668" stroke-width="1.4"/>
        <path d="M68 134 L114 134 L114 137 L68 137 Z" fill="#5f696b"/>
        <path d="M69.5 132 L80.5 94" stroke="#cbd3d4" stroke-width="1.4" opacity=".5"/>
        <path d="M112.5 132 L107.5 94" stroke="#687274" stroke-width="1" opacity=".55"/>
      </g>
      <g>
        <path d="M166 137 L161 98 L166 103 L171 142 Z" fill="#5d6769" stroke="#4b5557" stroke-width=".8"/>
        <path d="M120 137 L166 137 L161 98 L131 98 Z" fill="url(#slabFace)" stroke="#5c6668" stroke-width="1.4"/>
        <path d="M120 137 L166 137 L166 140 L120 140 Z" fill="#5f696b"/>
        <path d="M121.5 135 L132.5 100" stroke="#cbd3d4" stroke-width="1.4" opacity=".5"/>
        <path d="M164.5 135 L159.5 100" stroke="#687274" stroke-width="1" opacity=".55"/>
      </g>
      <g>
        <path d="M218 133 L213 94 L218 99 L223 138 Z" fill="#5d6769" stroke="#4b5557" stroke-width=".8"/>
        <path d="M172 133 L218 133 L213 94 L183 94 Z" fill="url(#slabFace)" stroke="#5c6668" stroke-width="1.4"/>
        <path d="M172 133 L218 133 L218 136 L172 136 Z" fill="#5f696b"/>
        <path d="M173.5 131 L184.5 96" stroke="#cbd3d4" stroke-width="1.4" opacity=".5"/>
        <path d="M216.5 131 L211.5 96" stroke="#687274" stroke-width="1" opacity=".55"/>
      </g>
      <g><circle cx="32.5" cy="116.1" r="1.5" fill="#c6cecf" opacity="0.55"/><circle cx="24.1" cy="127.2" r="1.4" fill="#eef2f1" opacity="0.68"/><circle cx="41.6" cy="132.3" r="0.6" fill="#c6cecf" opacity="0.41"/><circle cx="51.1" cy="108.8" r="1.2" fill="#9aa5a7" opacity="0.47"/><circle cx="41.4" cy="113.1" r="0.7" fill="#dfe6e6" opacity="0.82"/><circle cx="46.2" cy="109.3" r="0.9" fill="#c6cecf" opacity="0.73"/><circle cx="44.6" cy="114.4" r="0.9" fill="#c6cecf" opacity="0.43"/><circle cx="55.0" cy="108.0" r="1.3" fill="#dfe6e6" opacity="0.62"/><circle cx="37.6" cy="111.9" r="0.8" fill="#9aa5a7" opacity="0.61"/><circle cx="43.1" cy="105.2" r="0.7" fill="#eef2f1" opacity="0.64"/><circle cx="28.6" cy="121.0" r="0.8" fill="#9aa5a7" opacity="0.60"/><circle cx="41.9" cy="130.0" r="1.5" fill="#eef2f1" opacity="0.43"/><circle cx="49.1" cy="106.7" r="0.9" fill="#dfe6e6" opacity="0.44"/><circle cx="21.0" cy="126.1" r="0.9" fill="#798486" opacity="0.61"/><circle cx="49.3" cy="116.0" r="0.8" fill="#eef2f1" opacity="0.61"/><circle cx="24.4" cy="114.7" r="1.0" fill="#dfe6e6" opacity="0.49"/><circle cx="38.7" cy="106.6" r="0.6" fill="#eef2f1" opacity="0.61"/><circle cx="23.7" cy="127.4" r="0.6" fill="#eef2f1" opacity="0.52"/><circle cx="31.2" cy="109.8" r="0.7" fill="#c6cecf" opacity="0.61"/><circle cx="22.2" cy="132.7" r="0.7" fill="#eef2f1" opacity="0.80"/><circle cx="83.7" cy="103.3" r="0.7" fill="#dfe6e6" opacity="0.63"/><circle cx="89.4" cy="118.8" r="1.0" fill="#798486" opacity="0.60"/><circle cx="107.8" cy="120.3" r="0.5" fill="#798486" opacity="0.54"/><circle cx="105.4" cy="116.6" r="0.5" fill="#c6cecf" opacity="0.77"/><circle cx="81.2" cy="106.3" r="1.3" fill="#eef2f1" opacity="0.74"/><circle cx="93.4" cy="100.6" r="0.9" fill="#9aa5a7" opacity="0.81"/><circle cx="83.8" cy="104.9" r="0.9" fill="#eef2f1" opacity="0.55"/><circle cx="89.2" cy="99.4" r="0.5" fill="#c6cecf" opacity="0.85"/><circle cx="76.2" cy="117.4" r="1.0" fill="#798486" opacity="0.65"/><circle cx="81.3" cy="119.3" r="0.8" fill="#798486" opacity="0.58"/><circle cx="81.9" cy="112.2" r="0.8" fill="#dfe6e6" opacity="0.66"/><circle cx="94.7" cy="106.2" r="0.5" fill="#eef2f1" opacity="0.45"/><circle cx="98.8" cy="128.5" r="0.6" fill="#798486" opacity="0.50"/><circle cx="103.7" cy="123.3" r="0.9" fill="#eef2f1" opacity="0.74"/><circle cx="89.9" cy="103.4" r="0.7" fill="#798486" opacity="0.45"/><circle cx="101.0" cy="113.7" r="0.6" fill="#798486" opacity="0.84"/><circle cx="108.4" cy="115.0" r="0.5" fill="#eef2f1" opacity="0.54"/><circle cx="78.6" cy="111.1" r="1.2" fill="#798486" opacity="0.61"/><circle cx="82.9" cy="103.9" r="0.6" fill="#9aa5a7" opacity="0.58"/><circle cx="91.2" cy="128.1" r="0.8" fill="#c6cecf" opacity="0.82"/><circle cx="155.8" cy="100.9" r="1.1" fill="#c6cecf" opacity="0.44"/><circle cx="159.4" cy="104.9" r="0.9" fill="#9aa5a7" opacity="0.81"/><circle cx="150.4" cy="128.9" r="1.3" fill="#9aa5a7" opacity="0.72"/><circle cx="134.7" cy="104.2" r="0.7" fill="#c6cecf" opacity="0.43"/><circle cx="142.2" cy="105.8" r="1.3" fill="#dfe6e6" opacity="0.58"/><circle cx="144.1" cy="119.1" r="1.0" fill="#c6cecf" opacity="0.76"/><circle cx="138.1" cy="103.4" r="1.0" fill="#798486" opacity="0.61"/><circle cx="139.8" cy="122.1" r="0.6" fill="#c6cecf" opacity="0.54"/><circle cx="140.3" cy="110.4" r="0.6" fill="#9aa5a7" opacity="0.44"/><circle cx="135.1" cy="106.0" r="1.2" fill="#9aa5a7" opacity="0.82"/><circle cx="137.7" cy="111.0" r="1.1" fill="#eef2f1" opacity="0.59"/><circle cx="139.9" cy="126.0" r="0.6" fill="#9aa5a7" opacity="0.84"/><circle cx="150.1" cy="119.3" r="0.9" fill="#c6cecf" opacity="0.60"/><circle cx="147.4" cy="101.6" r="0.9" fill="#dfe6e6" opacity="0.73"/><circle cx="160.5" cy="134.4" r="1.0" fill="#9aa5a7" opacity="0.67"/><circle cx="133.6" cy="102.4" r="0.5" fill="#eef2f1" opacity="0.80"/><circle cx="159.6" cy="125.8" r="1.3" fill="#9aa5a7" opacity="0.64"/><circle cx="136.4" cy="130.2" r="0.6" fill="#9aa5a7" opacity="0.45"/><circle cx="148.9" cy="130.9" r="1.1" fill="#dfe6e6" opacity="0.70"/><circle cx="156.4" cy="102.3" r="0.8" fill="#9aa5a7" opacity="0.84"/><circle cx="205.7" cy="96.3" r="1.1" fill="#eef2f1" opacity="0.59"/><circle cx="187.5" cy="103.0" r="1.2" fill="#eef2f1" opacity="0.77"/><circle cx="204.0" cy="96.8" r="1.1" fill="#eef2f1" opacity="0.54"/><circle cx="194.8" cy="106.9" r="0.8" fill="#c6cecf" opacity="0.61"/><circle cx="200.7" cy="129.6" r="0.7" fill="#c6cecf" opacity="0.69"/><circle cx="205.6" cy="115.3" r="1.3" fill="#c6cecf" opacity="0.65"/><circle cx="187.4" cy="126.1" r="1.3" fill="#eef2f1" opacity="0.41"/><circle cx="203.0" cy="107.7" r="0.7" fill="#798486" opacity="0.51"/><circle cx="201.5" cy="118.4" r="0.8" fill="#c6cecf" opacity="0.57"/><circle cx="183.1" cy="101.3" r="1.4" fill="#c6cecf" opacity="0.67"/><circle cx="190.3" cy="119.0" r="1.2" fill="#9aa5a7" opacity="0.59"/><circle cx="191.5" cy="127.0" r="1.5" fill="#dfe6e6" opacity="0.55"/><circle cx="197.4" cy="103.4" r="0.8" fill="#c6cecf" opacity="0.58"/><circle cx="186.9" cy="113.4" r="0.6" fill="#9aa5a7" opacity="0.83"/><circle cx="179.9" cy="124.3" r="1.5" fill="#9aa5a7" opacity="0.66"/><circle cx="191.7" cy="119.7" r="1.2" fill="#798486" opacity="0.73"/><circle cx="188.2" cy="108.9" r="0.9" fill="#798486" opacity="0.67"/><circle cx="199.6" cy="121.0" r="0.7" fill="#c6cecf" opacity="0.66"/><circle cx="211.5" cy="109.6" r="0.8" fill="#c6cecf" opacity="0.45"/><circle cx="181.3" cy="116.8" r="0.6" fill="#798486" opacity="0.55"/></g>
      <path d="M12 141 C34 137 54 139 74 136 C96 134 114 139 134 135 C156 133 176 138 196 134 C220 132 240 137 258 141 Z" fill="#3d2714" opacity=".75"/>
      <g><circle cx="26.4" cy="103.4" r="2.2" fill="#6b4528" opacity="0.79"/><circle cx="57.9" cy="111.3" r="2.4" fill="#6b4528" opacity="0.69"/><circle cx="19.6" cy="121.6" r="1.9" fill="#543520" opacity="0.90"/><circle cx="24.0" cy="108.8" r="1.6" fill="#6b4528" opacity="0.71"/><circle cx="25.1" cy="107.1" r="1.5" fill="#422914" opacity="0.77"/><circle cx="58.7" cy="108.1" r="1.0" fill="#543520" opacity="0.70"/><circle cx="21.1" cy="116.4" r="1.0" fill="#321e0e" opacity="0.65"/><circle cx="57.2" cy="98.1" r="2.2" fill="#5c3c22" opacity="0.87"/><circle cx="25.0" cy="105.1" r="1.5" fill="#422914" opacity="0.89"/><circle cx="16.3" cy="134.3" r="2.0" fill="#8a5d38" opacity="0.90"/><circle cx="59.3" cy="120.0" r="1.9" fill="#744b2d" opacity="0.81"/><circle cx="59.8" cy="117.1" r="2.3" fill="#6b4528" opacity="0.77"/><circle cx="78.3" cy="95.1" r="1.9" fill="#5c3c22" opacity="0.85"/><circle cx="76.5" cy="101.2" r="2.4" fill="#6b4528" opacity="0.90"/><circle cx="70.6" cy="128.8" r="1.7" fill="#5c3c22" opacity="0.90"/><circle cx="69.6" cy="131.2" r="1.8" fill="#321e0e" opacity="0.90"/><circle cx="72.5" cy="116.7" r="1.0" fill="#7a5333" opacity="0.74"/><circle cx="112.3" cy="115.8" r="1.2" fill="#6b4528" opacity="0.88"/><circle cx="76.3" cy="103.1" r="2.1" fill="#5c3c22" opacity="0.80"/><circle cx="71.4" cy="122.0" r="1.6" fill="#5c3c22" opacity="0.95"/><circle cx="111.8" cy="115.1" r="1.0" fill="#321e0e" opacity="0.78"/><circle cx="112.6" cy="129.9" r="1.4" fill="#7a5333" opacity="0.89"/><circle cx="72.7" cy="121.3" r="1.9" fill="#422914" opacity="0.84"/><circle cx="111.5" cy="108.4" r="1.3" fill="#8a5d38" opacity="0.74"/><circle cx="164.4" cy="128.6" r="2.2" fill="#7a5333" opacity="0.79"/><circle cx="163.8" cy="112.3" r="1.1" fill="#5c3c22" opacity="0.82"/><circle cx="124.9" cy="119.3" r="1.6" fill="#7a5333" opacity="0.66"/><circle cx="129.5" cy="101.2" r="2.1" fill="#6b4528" opacity="0.82"/><circle cx="119.6" cy="135.2" r="1.1" fill="#6b4528" opacity="0.91"/><circle cx="165.3" cy="131.9" r="1.7" fill="#7a5333" opacity="0.78"/><circle cx="163.7" cy="122.2" r="1.9" fill="#5c3c22" opacity="0.94"/><circle cx="164.1" cy="128.8" r="1.3" fill="#744b2d" opacity="0.90"/><circle cx="125.7" cy="116.9" r="1.8" fill="#8a5d38" opacity="0.90"/><circle cx="163.0" cy="120.9" r="1.8" fill="#7a5333" opacity="0.84"/><circle cx="160.8" cy="106.4" r="1.9" fill="#7a5333" opacity="0.86"/><circle cx="160.9" cy="100.8" r="1.1" fill="#321e0e" opacity="0.70"/><circle cx="214.8" cy="113.9" r="2.4" fill="#6b4528" opacity="0.93"/><circle cx="178.2" cy="108.6" r="2.4" fill="#5c3c22" opacity="0.81"/><circle cx="215.6" cy="115.2" r="1.5" fill="#8a5d38" opacity="0.89"/><circle cx="216.6" cy="119.7" r="1.9" fill="#5c3c22" opacity="0.82"/><circle cx="215.6" cy="124.8" r="1.5" fill="#7a5333" opacity="0.68"/><circle cx="180.0" cy="104.0" r="1.2" fill="#321e0e" opacity="0.80"/><circle cx="172.2" cy="132.1" r="1.3" fill="#6b4528" opacity="0.66"/><circle cx="214.4" cy="109.4" r="1.5" fill="#543520" opacity="0.77"/><circle cx="172.9" cy="129.5" r="2.4" fill="#8a5d38" opacity="0.67"/><circle cx="178.9" cy="106.5" r="2.1" fill="#321e0e" opacity="0.79"/><circle cx="215.3" cy="123.5" r="2.4" fill="#744b2d" opacity="0.94"/><circle cx="215.3" cy="113.4" r="2.2" fill="#6b4528" opacity="0.78"/></g>
      <g><polygon points="177.8,139.2 176.0,140.2 175.1,139.7 177.0,138.9" fill="#543520" opacity="0.65"/><polygon points="162.2,142.0 161.3,143.2 159.7,142.5 160.0,141.7 161.7,141.7" fill="#422914" opacity="0.42"/><polygon points="36.7,140.4 36.2,140.6 35.6,140.6 35.4,139.7 36.8,139.7" fill="#8a5d38" opacity="0.74"/><polygon points="77.2,133.3 74.6,133.3 75.3,132.5" fill="#744b2d" opacity="0.76"/><polygon points="149.2,134.3 149.0,134.4 148.3,134.4 148.3,134.1 148.9,133.9" fill="#5c3c22" opacity="0.71"/><polygon points="52.1,133.1 51.3,133.4 51.4,132.6" fill="#6b4528" opacity="0.64"/><polygon points="184.4,134.1 182.4,135.1 181.8,134.0 182.6,133.6" fill="#543520" opacity="0.46"/><polygon points="225.4,134.6 225.3,134.9 224.4,134.8 224.2,134.5 225.2,134.2" fill="#543520" opacity="0.63"/><polygon points="161.8,140.2 161.1,140.5 160.5,140.4 160.6,140.0 161.2,139.8" fill="#7a5333" opacity="0.63"/><polygon points="185.6,138.0 183.4,138.3 182.9,137.5 183.6,137.0" fill="#543520" opacity="0.69"/><polygon points="211.3,142.1 210.4,142.7 209.8,142.4 210.5,141.9" fill="#321e0e" opacity="0.63"/><polygon points="35.5,141.7 33.9,142.5 33.7,141.5" fill="#6b4528" opacity="0.48"/><polygon points="14.9,140.4 13.8,140.9 13.4,140.2" fill="#6b4528" opacity="0.79"/><polygon points="27.4,132.1 26.5,132.6 25.7,132.4 26.4,131.7" fill="#6b4528" opacity="0.58"/><polygon points="140.2,142.6 138.1,143.1 138.2,142.2" fill="#8a5d38" opacity="0.72"/><polygon points="102.2,136.6 101.4,136.7 101.6,136.4" fill="#6b4528" opacity="0.39"/><polygon points="203.1,133.5 201.3,134.4 200.4,132.5" fill="#8a5d38" opacity="0.77"/><polygon points="172.6,141.3 172.3,142.0 170.9,141.6 171.6,140.8" fill="#8a5d38" opacity="0.65"/><polygon points="155.4,140.4 154.7,140.6 154.3,140.3 154.7,140.1" fill="#744b2d" opacity="0.73"/><polygon points="154.2,133.6 152.7,134.0 151.4,134.0 151.4,133.1 153.1,132.5" fill="#7a5333" opacity="0.64"/><polygon points="94.3,134.0 93.8,134.3 93.3,133.8 94.1,133.6" fill="#744b2d" opacity="0.79"/><polygon points="110.6,142.0 108.5,142.7 107.7,142.1 107.5,141.5 109.8,141.1" fill="#321e0e" opacity="0.49"/><polygon points="212.6,132.4 209.7,132.7 209.5,131.7" fill="#8a5d38" opacity="0.44"/><polygon points="242.7,136.0 242.3,136.8 240.9,136.6 240.7,135.6 241.4,135.6" fill="#5c3c22" opacity="0.38"/><polygon points="158.2,139.8 157.9,140.2 156.7,140.0 156.3,139.8 157.8,139.3" fill="#543520" opacity="0.42"/><polygon points="217.0,140.1 216.0,140.7 214.7,140.0 215.0,139.2 216.2,139.4" fill="#5c3c22" opacity="0.77"/><polygon points="84.9,132.3 83.0,133.6 82.1,133.1 81.8,132.1 83.9,132.0" fill="#7a5333" opacity="0.67"/><polygon points="131.4,139.7 130.3,140.0 130.4,139.1" fill="#422914" opacity="0.75"/><polygon points="11.4,142.1 10.8,142.3 10.4,142.2 11.0,141.9" fill="#6b4528" opacity="0.50"/><polygon points="77.8,141.3 75.2,142.5 74.4,141.6 76.2,140.6" fill="#422914" opacity="0.56"/><polygon points="184.9,141.8 182.9,142.7 181.8,141.9 182.8,140.9" fill="#321e0e" opacity="0.52"/><polygon points="99.2,143.1 97.1,143.4 96.9,142.1" fill="#6b4528" opacity="0.49"/><polygon points="248.1,133.6 247.5,134.2 246.6,133.9 247.1,133.3" fill="#7a5333" opacity="0.70"/><polygon points="128.7,136.0 127.7,136.3 127.4,135.6" fill="#422914" opacity="0.77"/><polygon points="93.0,141.6 92.2,142.2 91.6,142.2 90.7,141.4 92.7,141.3" fill="#422914" opacity="0.38"/><polygon points="33.1,141.0 31.2,142.0 30.4,141.3 31.2,140.4" fill="#5c3c22" opacity="0.52"/><polygon points="234.4,134.6 233.7,135.0 233.5,134.4" fill="#321e0e" opacity="0.63"/><polygon points="126.5,137.3 125.5,137.7 125.4,137.2" fill="#744b2d" opacity="0.75"/><polygon points="108.4,138.4 107.7,139.0 106.4,138.6 107.9,138.1" fill="#321e0e" opacity="0.80"/><polygon points="198.6,142.2 197.5,142.7 195.9,142.7 195.6,141.7 197.7,141.2" fill="#6b4528" opacity="0.63"/><polygon points="242.4,135.6 241.6,135.7 241.3,135.2" fill="#8a5d38" opacity="0.79"/><polygon points="234.1,132.5 232.0,133.2 232.1,131.8" fill="#5c3c22" opacity="0.60"/><polygon points="44.0,133.3 42.9,133.9 42.6,133.3 43.3,132.8" fill="#7a5333" opacity="0.42"/><polygon points="39.9,141.4 39.1,141.8 37.8,141.7 37.5,140.7 39.6,140.4" fill="#744b2d" opacity="0.52"/><polygon points="44.5,134.3 44.7,134.9 42.8,134.5 42.6,134.0 44.6,133.6" fill="#744b2d" opacity="0.68"/><polygon points="219.5,133.5 218.1,133.7 218.6,133.1" fill="#543520" opacity="0.64"/><polygon points="203.0,137.1 202.6,137.5 201.8,137.3 201.8,137.1 202.6,137.0" fill="#543520" opacity="0.67"/><polygon points="178.2,137.7 176.7,138.5 175.3,138.5 174.9,137.6 177.0,137.1" fill="#422914" opacity="0.55"/><polygon points="16.0,141.0 13.8,141.6 12.0,141.0 14.0,140.0" fill="#321e0e" opacity="0.63"/><polygon points="217.7,138.9 216.1,139.8 216.3,138.7" fill="#7a5333" opacity="0.49"/><polygon points="71.6,135.2 70.3,135.6 69.5,134.6" fill="#7a5333" opacity="0.65"/><polygon points="137.7,134.0 137.1,134.3 137.1,133.7" fill="#422914" opacity="0.71"/><polygon points="49.1,142.2 48.5,142.8 47.6,142.3 48.2,141.9" fill="#8a5d38" opacity="0.64"/><polygon points="237.3,137.7 237.3,138.3 236.0,138.1 235.4,137.1 237.2,136.8" fill="#7a5333" opacity="0.35"/><polygon points="117.2,136.5 116.4,136.9 115.8,136.0" fill="#744b2d" opacity="0.65"/><polygon points="221.6,136.5 221.0,136.7 220.4,136.6 221.3,136.2" fill="#543520" opacity="0.63"/><polygon points="18.5,142.9 17.9,143.5 16.1,142.5 17.6,142.0" fill="#5c3c22" opacity="0.75"/><polygon points="74.5,137.2 73.1,137.9 71.5,137.4 72.0,136.8 72.8,136.3" fill="#422914" opacity="0.44"/><polygon points="186.0,134.9 184.6,135.3 184.1,134.8 185.2,134.4" fill="#8a5d38" opacity="0.47"/><polygon points="146.8,136.1 146.0,136.3 145.6,136.1 146.1,135.6" fill="#7a5333" opacity="0.43"/><polygon points="63.4,142.9 62.4,143.9 61.1,143.5 61.5,142.0 62.9,142.2" fill="#321e0e" opacity="0.64"/><polygon points="146.1,136.8 145.6,137.0 144.9,136.7 145.2,136.5 145.5,136.4" fill="#8a5d38" opacity="0.51"/><polygon points="157.2,139.6 155.2,140.3 155.3,138.7" fill="#8a5d38" opacity="0.55"/><polygon points="205.0,134.8 202.5,135.2 202.2,134.3" fill="#422914" opacity="0.42"/><polygon points="49.3,141.1 48.4,141.4 48.3,140.9" fill="#7a5333" opacity="0.37"/><polygon points="146.8,141.1 146.2,141.2 145.6,141.0 146.1,140.6" fill="#5c3c22" opacity="0.43"/><polygon points="234.1,137.0 232.9,137.3 232.4,137.1 232.1,136.4 233.0,136.5" fill="#5c3c22" opacity="0.59"/><polygon points="128.0,141.0 127.9,141.2 127.0,140.9 127.0,140.8 127.5,140.6" fill="#7a5333" opacity="0.51"/><polygon points="140.9,138.6 139.8,139.1 140.0,138.5" fill="#7a5333" opacity="0.75"/><polygon points="71.4,142.2 70.9,142.7 69.6,142.3 70.7,141.8" fill="#422914" opacity="0.63"/></g>
      <g><circle cx="10.0" cy="137.8" r="1.0" fill="#6b4528" opacity="0.24"/><circle cx="57.5" cy="142.1" r="0.5" fill="#744b2d" opacity="0.39"/><circle cx="62.5" cy="144.2" r="1.0" fill="#6b4528" opacity="0.19"/><circle cx="12.8" cy="137.9" r="0.8" fill="#6b4528" opacity="0.22"/><circle cx="128.0" cy="144.6" r="0.6" fill="#6b4528" opacity="0.34"/><circle cx="33.5" cy="131.6" r="0.8" fill="#6b4528" opacity="0.13"/><circle cx="185.3" cy="131.1" r="0.8" fill="#422914" opacity="0.05"/><circle cx="100.8" cy="133.1" r="1.1" fill="#8a5d38" opacity="0.14"/><circle cx="114.9" cy="133.7" r="0.6" fill="#5c3c22" opacity="0.12"/><circle cx="195.9" cy="131.4" r="0.7" fill="#5c3c22" opacity="0.08"/><circle cx="70.8" cy="146.4" r="1.0" fill="#5c3c22" opacity="0.29"/><circle cx="178.9" cy="139.0" r="0.9" fill="#543520" opacity="0.23"/><circle cx="127.8" cy="146.6" r="0.8" fill="#8a5d38" opacity="0.25"/><circle cx="53.1" cy="132.4" r="1.1" fill="#8a5d38" opacity="0.08"/><circle cx="161.2" cy="141.6" r="1.0" fill="#744b2d" opacity="0.42"/><circle cx="149.2" cy="130.5" r="0.7" fill="#744b2d" opacity="0.14"/><circle cx="97.7" cy="151.2" r="0.9" fill="#6b4528" opacity="0.10"/><circle cx="248.3" cy="136.2" r="0.6" fill="#8a5d38" opacity="0.30"/><circle cx="153.7" cy="130.4" r="0.6" fill="#5c3c22" opacity="0.09"/><circle cx="11.0" cy="144.8" r="1.0" fill="#744b2d" opacity="0.15"/><circle cx="229.5" cy="140.8" r="0.5" fill="#5c3c22" opacity="0.18"/><circle cx="50.9" cy="136.1" r="0.8" fill="#744b2d" opacity="0.19"/><circle cx="216.9" cy="140.5" r="0.8" fill="#422914" opacity="0.35"/><circle cx="88.4" cy="156.7" r="0.7" fill="#543520" opacity="0.01"/><circle cx="28.1" cy="142.1" r="0.4" fill="#5c3c22" opacity="0.28"/><circle cx="56.9" cy="136.3" r="1.1" fill="#543520" opacity="0.29"/><circle cx="90.6" cy="141.6" r="1.0" fill="#8a5d38" opacity="0.43"/><circle cx="25.5" cy="142.6" r="0.9" fill="#321e0e" opacity="0.23"/><circle cx="118.0" cy="132.3" r="0.8" fill="#543520" opacity="0.16"/><circle cx="178.0" cy="141.8" r="0.9" fill="#6b4528" opacity="0.32"/><circle cx="34.4" cy="154.4" r="1.0" fill="#6b4528" opacity="0.08"/><circle cx="73.4" cy="139.3" r="1.1" fill="#5c3c22" opacity="0.22"/><circle cx="250.6" cy="153.2" r="0.4" fill="#321e0e" opacity="0.09"/><circle cx="250.5" cy="152.9" r="1.0" fill="#7a5333" opacity="0.10"/><circle cx="241.5" cy="138.1" r="0.6" fill="#744b2d" opacity="0.12"/><circle cx="251.9" cy="133.9" r="0.7" fill="#6b4528" opacity="0.11"/><circle cx="62.0" cy="137.2" r="0.5" fill="#7a5333" opacity="0.26"/><circle cx="190.1" cy="142.2" r="0.6" fill="#543520" opacity="0.15"/><circle cx="110.2" cy="142.2" r="1.0" fill="#5c3c22" opacity="0.38"/><circle cx="4.6" cy="144.0" r="0.7" fill="#5c3c22" opacity="0.20"/><circle cx="20.1" cy="144.5" r="0.4" fill="#7a5333" opacity="0.20"/><circle cx="102.9" cy="140.3" r="0.4" fill="#7a5333" opacity="0.38"/><circle cx="29.7" cy="139.9" r="0.8" fill="#7a5333" opacity="0.30"/><circle cx="2.7" cy="133.2" r="0.9" fill="#422914" opacity="0.10"/><circle cx="175.2" cy="146.6" r="0.5" fill="#7a5333" opacity="0.16"/><circle cx="200.2" cy="135.4" r="1.1" fill="#744b2d" opacity="0.22"/><circle cx="218.2" cy="130.3" r="1.1" fill="#321e0e" opacity="0.09"/><circle cx="3.2" cy="147.5" r="0.7" fill="#5c3c22" opacity="0.24"/><circle cx="159.4" cy="152.2" r="0.8" fill="#543520" opacity="0.13"/><circle cx="172.9" cy="137.9" r="0.7" fill="#543520" opacity="0.12"/><circle cx="145.7" cy="147.0" r="0.6" fill="#543520" opacity="0.14"/><circle cx="223.6" cy="143.3" r="0.8" fill="#6b4528" opacity="0.19"/><circle cx="245.3" cy="132.9" r="0.7" fill="#744b2d" opacity="0.20"/><circle cx="55.5" cy="138.8" r="0.6" fill="#321e0e" opacity="0.16"/><circle cx="201.5" cy="137.2" r="0.6" fill="#5c3c22" opacity="0.29"/><circle cx="211.5" cy="145.7" r="1.0" fill="#7a5333" opacity="0.26"/><circle cx="96.6" cy="143.9" r="0.4" fill="#321e0e" opacity="0.31"/><circle cx="11.1" cy="142.4" r="0.5" fill="#744b2d" opacity="0.18"/><circle cx="236.9" cy="156.5" r="0.7" fill="#543520" opacity="0.04"/><circle cx="26.4" cy="135.3" r="0.8" fill="#744b2d" opacity="0.28"/><circle cx="38.8" cy="134.0" r="0.5" fill="#7a5333" opacity="0.20"/><circle cx="138.1" cy="150.0" r="0.4" fill="#744b2d" opacity="0.24"/><circle cx="198.5" cy="144.7" r="0.5" fill="#8a5d38" opacity="0.16"/><circle cx="77.2" cy="143.1" r="0.9" fill="#7a5333" opacity="0.24"/><circle cx="222.1" cy="137.0" r="0.8" fill="#7a5333" opacity="0.16"/><circle cx="187.6" cy="139.7" r="0.5" fill="#422914" opacity="0.24"/><circle cx="19.5" cy="148.0" r="1.0" fill="#5c3c22" opacity="0.29"/><circle cx="217.8" cy="150.3" r="0.5" fill="#7a5333" opacity="0.13"/><circle cx="252.3" cy="156.1" r="1.1" fill="#422914" opacity="0.03"/><circle cx="248.7" cy="140.9" r="0.8" fill="#543520" opacity="0.27"/><circle cx="242.1" cy="141.3" r="0.8" fill="#8a5d38" opacity="0.33"/><circle cx="143.6" cy="137.0" r="1.0" fill="#543520" opacity="0.20"/><circle cx="59.1" cy="142.3" r="0.9" fill="#543520" opacity="0.16"/><circle cx="74.6" cy="127.3" r="0.5" fill="#543520" opacity="0.04"/><circle cx="35.2" cy="140.7" r="0.8" fill="#6b4528" opacity="0.22"/><circle cx="253.8" cy="131.9" r="0.9" fill="#744b2d" opacity="0.12"/><circle cx="224.4" cy="136.6" r="0.8" fill="#6b4528" opacity="0.14"/><circle cx="35.1" cy="139.0" r="0.6" fill="#543520" opacity="0.37"/><circle cx="211.1" cy="142.4" r="0.5" fill="#744b2d" opacity="0.19"/><circle cx="252.8" cy="138.0" r="0.8" fill="#6b4528" opacity="0.17"/><circle cx="183.8" cy="141.1" r="0.9" fill="#5c3c22" opacity="0.16"/><circle cx="179.2" cy="143.9" r="0.9" fill="#321e0e" opacity="0.18"/><circle cx="97.9" cy="134.8" r="1.1" fill="#422914" opacity="0.24"/><circle cx="62.8" cy="128.4" r="0.7" fill="#7a5333" opacity="0.07"/><circle cx="124.4" cy="134.0" r="1.0" fill="#321e0e" opacity="0.18"/><circle cx="216.8" cy="145.2" r="0.4" fill="#422914" opacity="0.31"/><circle cx="110.6" cy="144.8" r="1.1" fill="#7a5333" opacity="0.35"/><circle cx="233.8" cy="154.5" r="0.9" fill="#5c3c22" opacity="0.04"/><circle cx="133.8" cy="147.0" r="0.6" fill="#744b2d" opacity="0.12"/><circle cx="171.2" cy="148.3" r="0.5" fill="#744b2d" opacity="0.15"/><circle cx="67.9" cy="146.5" r="0.6" fill="#7a5333" opacity="0.21"/><circle cx="94.8" cy="131.4" r="0.6" fill="#6b4528" opacity="0.13"/><circle cx="22.9" cy="131.5" r="0.8" fill="#422914" opacity="0.09"/><circle cx="112.4" cy="134.7" r="0.6" fill="#6b4528" opacity="0.13"/><circle cx="70.3" cy="137.5" r="0.5" fill="#8a5d38" opacity="0.14"/><circle cx="5.8" cy="138.4" r="0.4" fill="#7a5333" opacity="0.16"/><circle cx="2.2" cy="149.7" r="0.9" fill="#321e0e" opacity="0.22"/><circle cx="103.4" cy="138.5" r="0.4" fill="#5c3c22" opacity="0.32"/><circle cx="25.1" cy="142.2" r="0.9" fill="#744b2d" opacity="0.25"/><circle cx="156.2" cy="143.6" r="0.6" fill="#543520" opacity="0.21"/><circle cx="89.8" cy="141.7" r="0.4" fill="#422914" opacity="0.43"/><circle cx="64.1" cy="154.7" r="0.8" fill="#321e0e" opacity="0.06"/><circle cx="219.6" cy="139.5" r="0.8" fill="#7a5333" opacity="0.25"/><circle cx="107.3" cy="141.9" r="0.6" fill="#7a5333" opacity="0.27"/><circle cx="231.6" cy="142.0" r="0.4" fill="#6b4528" opacity="0.16"/><circle cx="244.0" cy="142.0" r="0.5" fill="#5c3c22" opacity="0.34"/><circle cx="255.4" cy="152.3" r="0.7" fill="#5c3c22" opacity="0.08"/><circle cx="120.1" cy="145.4" r="0.4" fill="#744b2d" opacity="0.39"/><circle cx="95.7" cy="133.2" r="0.6" fill="#6b4528" opacity="0.17"/><circle cx="213.5" cy="153.9" r="0.7" fill="#5c3c22" opacity="0.05"/><circle cx="106.5" cy="135.7" r="0.4" fill="#321e0e" opacity="0.29"/><circle cx="1.0" cy="141.0" r="0.5" fill="#7a5333" opacity="0.44"/><circle cx="65.6" cy="135.6" r="1.0" fill="#321e0e" opacity="0.13"/><circle cx="28.7" cy="141.3" r="0.9" fill="#321e0e" opacity="0.35"/><circle cx="246.1" cy="143.0" r="0.9" fill="#422914" opacity="0.15"/><circle cx="215.6" cy="140.0" r="0.7" fill="#744b2d" opacity="0.43"/><circle cx="5.1" cy="149.5" r="1.0" fill="#5c3c22" opacity="0.17"/><circle cx="66.4" cy="149.5" r="1.0" fill="#6b4528" opacity="0.26"/><circle cx="153.4" cy="138.6" r="0.8" fill="#543520" opacity="0.35"/><circle cx="204.2" cy="135.4" r="0.8" fill="#744b2d" opacity="0.17"/><circle cx="120.1" cy="140.3" r="0.4" fill="#6b4528" opacity="0.36"/><circle cx="29.1" cy="144.6" r="0.7" fill="#321e0e" opacity="0.35"/><circle cx="227.8" cy="132.2" r="0.6" fill="#422914" opacity="0.07"/><circle cx="190.1" cy="146.0" r="0.8" fill="#422914" opacity="0.34"/><circle cx="91.7" cy="154.2" r="0.9" fill="#422914" opacity="0.11"/><circle cx="42.3" cy="135.9" r="0.9" fill="#6b4528" opacity="0.25"/><circle cx="49.0" cy="150.3" r="0.6" fill="#7a5333" opacity="0.23"/><circle cx="100.2" cy="135.0" r="0.6" fill="#8a5d38" opacity="0.25"/><circle cx="160.5" cy="139.6" r="1.0" fill="#5c3c22" opacity="0.41"/><circle cx="71.6" cy="153.7" r="1.0" fill="#8a5d38" opacity="0.08"/><circle cx="145.2" cy="137.3" r="0.4" fill="#321e0e" opacity="0.34"/><circle cx="190.4" cy="149.9" r="0.5" fill="#6b4528" opacity="0.15"/><circle cx="218.9" cy="144.4" r="0.9" fill="#6b4528" opacity="0.22"/><circle cx="199.9" cy="135.1" r="0.6" fill="#422914" opacity="0.11"/><circle cx="239.0" cy="147.6" r="0.5" fill="#744b2d" opacity="0.28"/><circle cx="74.1" cy="137.9" r="1.0" fill="#543520" opacity="0.16"/><circle cx="136.3" cy="142.5" r="1.1" fill="#543520" opacity="0.28"/><circle cx="126.4" cy="145.4" r="0.6" fill="#321e0e" opacity="0.34"/><circle cx="47.5" cy="139.1" r="0.9" fill="#543520" opacity="0.28"/><circle cx="113.6" cy="136.3" r="1.0" fill="#543520" opacity="0.22"/><circle cx="197.3" cy="141.9" r="0.7" fill="#8a5d38" opacity="0.49"/><circle cx="119.4" cy="149.7" r="0.7" fill="#7a5333" opacity="0.13"/></g>
    </svg>
  </div>

  <div class="long-table" title="长桌上的小屏幕与旋钮">
    <svg viewBox="0 0 420 250" aria-hidden="true">
      <defs>
        <g id="deskGauge">
          <rect x="-9" y="-9" width="18" height="18" fill="#0e6f8c" stroke="#69c9d6" stroke-width=".6"/>
          <circle cx="0" cy="0" r="6.5" fill="#d7f2ee"/>
          <path d="M0 -4 V4 M-4 0 H4" stroke="#6b9fa8" stroke-width=".5"/>
          <path d="M0 0 L2.4 -4" stroke="#d33b3b" stroke-width="1"/>
          <rect x="-4" y="9" width="8" height="2" fill="#e8c94a"/>
        </g>
        <g id="deskWorker">
          <rect x="1" y="0" width="4" height="4" fill="#f2d75c"/>
          <rect x="0" y="5" width="6" height="9" fill="#e8c94a"/>
          <path d="M1 7 L-8 3 M5 7 L14 3" stroke="#e9e7df" stroke-width="1"/>
          <path d="M1 14 L-2 19 M5 14 L8 19" stroke="#e8c94a" stroke-width="2"/>
        </g>
        <g id="deskKnob">
          <rect x="-6" y="9" width="12" height="7" rx="1" fill="#2f7d4f"/>
          <circle cx="0" cy="0" r="6.5" fill="#0d0d0f" stroke="#5a5a60" stroke-width="1"/>
          <path d="M0 -3 V2" stroke="#b9b9b4" stroke-width="1"/>
        </g>
      </defs>
      <!-- 长桌：1.5 倍长度的厚实棕色桌面 + 黑色桌腿（近矩形弱透视） -->
      <path d="M8 158 L412 158 L412 184 L8 184 Z" fill="#8a6440"/>
      <path d="M8 184 L412 184 L412 198 L8 198 Z" fill="#5e4028"/>
      <rect x="30" y="198" width="18" height="46" fill="#141416"/>
      <rect x="372" y="198" width="18" height="46" fill="#141416"/>
      <path d="M8 158 L412 158 L412 164 L8 164 Z" fill="#a67c52"/>
      <!-- 小屏幕支架 -->
      <g transform="translate(242.5,115.5) scale(0.25)">
      <rect x="200" y="146" width="20" height="14" fill="#2b2b2e"/>
      <rect x="176" y="160" width="68" height="4" fill="#2b2b2e"/>
      <!-- 小屏幕外壳 -->
      <rect x="58" y="18" width="304" height="128" rx="5" fill="#0b0b0d" stroke="#252527" stroke-width="2"/>
      <rect x="64" y="24" width="292" height="116" fill="#0b2a63"/>
      <path d="M64 46 H356 M64 58 H356 M64 70 H356 M64 82 H356 M64 94 H356 M64 106 H356 M64 118 H356 M64 130 H356" stroke="#dbe9ff" stroke-width=".5" opacity=".07"/>
      <path d="M76 46 h4 v4 h-4 Z M112 44 h3 v3 h-3 Z M244 44 h5 v5 h-5 Z M276 48 h3 v3 h-3 Z" fill="none" stroke="#7cc9e0" stroke-width=".6" opacity=".5"/>
      <!-- 顶部标题栏 -->
      <path d="M64 38 H356" stroke="#ffd45c" stroke-width="1"/>
      <text x="70" y="35" fill="#ffd45c" font-size="11" font-weight="bold" font-family="sans-serif">时钟技术</text>
      <text x="132" y="34" fill="#b9d6f2" font-size="6" font-family="sans-serif">CLOCK TECHNOLOGY · PIXEL SKIN</text>
      <!-- 右侧：资本增值 -->
      <rect x="290" y="38" width="66" height="94" fill="#0a1738"/>
      <path d="M290 38 V132" stroke="#ffd45c" stroke-width=".8"/>
      <text x="294" y="48" fill="#ffd45c" font-size="8" font-weight="bold" font-family="sans-serif">资本增值</text>
      <text x="294" y="55" fill="#9ec6e8" font-size="4.5" font-family="sans-serif">CAPITAL APPRECIATION</text>
      <path d="M292 59 V138" stroke="#ffd45c" stroke-width="1" opacity=".75"/>
      <circle cx="292" cy="66" r="2.5" fill="#ffd45c"/>
      <text x="298" y="64" fill="#f3f4f2" font-size="4.5" font-family="sans-serif">GPU 问世 1995</text>
      <text x="298" y="73" fill="#9ec6e8" font-size="4" font-family="sans-serif">1999 定义GPU · 上市</text>
      <text x="298" y="82" fill="#9ec6e8" font-size="4" font-family="sans-serif">2006 收购3dfx资产</text>
      <text x="298" y="91" fill="#9ec6e8" font-size="4" font-family="sans-serif">2006 CUDA发布</text>
      <text x="298" y="100" fill="#9ec6e8" font-size="4" font-family="sans-serif">2012 AlexNet · 深度学习</text>
      <text x="298" y="109" fill="#9ec6e8" font-size="4" font-family="sans-serif">2016 Pascal数据中心</text>
      <text x="298" y="118" fill="#9ec6e8" font-size="4" font-family="sans-serif">2022-23 生成式AI浪潮</text>
      <text x="298" y="127" fill="#9ec6e8" font-size="4" font-family="sans-serif">2025.10 市值破5万亿</text>
      <text x="298" y="136" fill="#ffd45c" font-size="3.8" font-family="sans-serif">已成功同步 1/9</text>
      <!-- 主区域：十个圆形仪表 -->
      <use href="#deskGauge" x="74" y="52"/>
      <use href="#deskGauge" x="95" y="52"/>
      <use href="#deskGauge" x="116" y="52"/>
      <use href="#deskGauge" x="137" y="52"/>
      <use href="#deskGauge" x="158" y="52"/>
      <use href="#deskGauge" x="179" y="52"/>
      <use href="#deskGauge" x="200" y="52"/>
      <use href="#deskGauge" x="221" y="52"/>
      <use href="#deskGauge" x="242" y="52"/>
      <use href="#deskGauge" x="263" y="52"/>
      <!-- 十个小人向中心汇聚 -->
      <path d="M78 95 L180 112 M99 95 L181 112 M120 95 L182 112 M141 95 L183 112 M162 95 L184 112 M183 95 L185 112 M204 95 L186 112 M225 95 L187 112 M246 95 L188 112 M267 95 L189 112" fill="none" stroke="#e9e7df" stroke-width=".8"/>
      <!-- 绿色地面：十个小人站在上面 -->
      <rect x="64" y="112" width="226" height="20" fill="#4f9a62"/>
      <path d="M64 118 H290 M64 124 H290" stroke="#b6d9a8" stroke-width=".5" opacity=".25"/>
      <!-- 十个小人 -->
      <use href="#deskWorker" x="72" y="88"/>
      <use href="#deskWorker" x="93" y="88"/>
      <use href="#deskWorker" x="114" y="88"/>
      <use href="#deskWorker" x="135" y="88"/>
      <use href="#deskWorker" x="156" y="88"/>
      <use href="#deskWorker" x="177" y="88"/>
      <use href="#deskWorker" x="198" y="88"/>
      <use href="#deskWorker" x="219" y="88"/>
      <use href="#deskWorker" x="240" y="88"/>
      <use href="#deskWorker" x="261" y="88"/>
      <!-- GPU 盒子：缩小后放在小人脚下，不与人重叠 -->
      <rect x="164" y="112" width="48" height="12" rx="1" fill="#9aa0a8" stroke="#4d535b" stroke-width="1"/>
      <text x="188" y="119" text-anchor="middle" fill="#f3f4f2" font-size="5" font-family="sans-serif">GPU问世</text>
      <!-- 底部状态条 -->
      <rect x="64" y="132" width="226" height="8" fill="#08173b"/>
      <text x="68" y="138" fill="#ffd45c" font-size="5" font-family="sans-serif">同步发力 · 重物已拉起</text>
      <text x="132" y="138" fill="#9ec6e8" font-size="3.8" font-family="sans-serif">传送带 10/10 · 稳定 0/500 ms · EPS 0.040</text>
      <rect x="220" y="134" width="52" height="3" fill="#0b3d6e"/>
      <rect x="220" y="134" width="44" height="3" fill="#39b7e8"/>
      </g>
      <!-- 桌面左侧：极小横屏（浅蓝/深蓝双圆点）+ 杜邦线 + 黑色小方块扬声器，整体再缩 1/2 -->
      <g transform="translate(100,154) scale(0.5) translate(-100,-145)">
        <rect x="26" y="142" width="40" height="12" rx="1.5" fill="#101014" stroke="#3a3a40" stroke-width=".8"/>
        <rect x="28" y="144" width="36" height="8" fill="#07160f"/>
        <circle cx="36" cy="148" r="4.2" fill="#66c8ff" opacity=".28"/>
        <circle cx="36" cy="148" r="2.6" fill="#7fd4ff"/>
        <circle cx="56" cy="148" r="2.6" fill="#16346b" stroke="#2d5594" stroke-width=".5"/>
        <path d="M66 145 C92 140 118 138 148 138" stroke="#c0392b" stroke-width="1.5" fill="none" stroke-linecap="round"/>
        <path d="M66 148 C92 146 118 144 148 144" stroke="#d4b524" stroke-width="1.5" fill="none" stroke-linecap="round"/>
        <path d="M66 151 C92 152 118 150 148 150" stroke="#222226" stroke-width="1.5" fill="none" stroke-linecap="round"/>
        <rect x="148" y="132" width="26" height="26" rx="2" fill="#0c0c0f" stroke="#34343a" stroke-width="1"/>
        <circle cx="161" cy="145" r="8.5" fill="#1a1a1e" stroke="#3c3c42" stroke-width=".8"/>
        <circle cx="161" cy="145" r="3.5" fill="#08080a"/>
        <g fill="#44444a">
          <circle cx="161" cy="138.5" r=".7"/><circle cx="167.5" cy="145" r=".7"/>
          <circle cx="161" cy="151.5" r=".7"/><circle cx="154.5" cy="145" r=".7"/>
          <circle cx="156.4" cy="140.4" r=".7"/><circle cx="165.6" cy="149.6" r=".7"/>
          <circle cx="165.6" cy="140.4" r=".7"/><circle cx="156.4" cy="149.6" r=".7"/>
        </g>
      </g>
      <!-- 按钮面板：紧贴屏幕下方、落在桌面上，不挂在桌沿下面 -->
      <g transform="translate(242.5,103) scale(0.25)">
        <rect x="66" y="196" width="288" height="24" rx="3" fill="#1c1c1f" stroke="#3a3a3e" stroke-width="1"/>
        <path d="M70 199 H350" stroke="#4a4a50" stroke-width=".8"/>
        <use href="#deskKnob" x="82" y="202"/>
        <use href="#deskKnob" x="110" y="202"/>
        <use href="#deskKnob" x="138" y="202"/>
        <use href="#deskKnob" x="166" y="202"/>
        <use href="#deskKnob" x="194" y="202"/>
        <use href="#deskKnob" x="222" y="202"/>
        <use href="#deskKnob" x="250" y="202"/>
        <use href="#deskKnob" x="278" y="202"/>
        <use href="#deskKnob" x="306" y="202"/>
        <use href="#deskKnob" x="334" y="202"/>
      </g>
    </svg>
  </div>

  <div class="buried-gpu" title="一堆土埋着一个 RTX 4090">
    <svg viewBox="0 0 240 120" aria-hidden="true">
      <ellipse cx="120" cy="112" rx="110" ry="6" fill="rgba(0,0,0,.22)"/>
      <g transform="translate(56,24) rotate(-9)">
        <rect x="0" y="0" width="126" height="46" rx="4" fill="#27272c"/>
        <rect x="0" y="0" width="126" height="6" fill="#3a3a42"/>
        <circle cx="27" cy="24" r="16" fill="#151518" stroke="#4a4a52" stroke-width="2"/>
        <circle cx="63" cy="24" r="16" fill="#151518" stroke="#4a4a52" stroke-width="2"/>
        <circle cx="99" cy="24" r="16" fill="#151518" stroke="#4a4a52" stroke-width="2"/>
        <path d="M27 10 v28 M11 24 h32 M63 10 v28 M47 24 h32 M99 10 v28 M83 24 h32" stroke="#303038" stroke-width="2"/>
        <rect x="4" y="46" width="78" height="7" fill="#b89236"/>
      </g>
      <path d="M4 108 Q38 44 84 62 Q120 30 158 58 Q202 36 236 108 Z" fill="#4a3d31"/>
      <path d="M4 108 Q38 44 84 62 Q120 30 158 58 Q202 36 236 108 Z" fill="none" stroke="#5b4c3d" stroke-width="2"/>
      <path d="M18 98 q26-30 52-26 M148 94 q26-24 56-18" stroke="#6a5846" stroke-width="3" fill="none" opacity=".7"/>
    </svg>
  </div>

  <!-- 中央：第一代 Macintosh（兼作拍击台） -->
  <div class="mac" id="mac">
    <div class="mac-rig">
      <div class="mac-body">
        <div class="mac-front">
          <div class="mac-screen">
            <!--MAC_SCREEN-->
          </div>
          <div class="mac-chin">
            <span class="floppy"></span>
          </div>
        </div>
      </div>
    </div>
    <!-- 房间中央落地的黑色木方：Mac 放在它上面 -->
    <div class="mac-pedestal">
      <div class="mac-desk"></div>
    </div>
    <!-- 木方落在地面上的接触阴影 -->
    <div class="mac-ground-shadow" aria-hidden="true"></div>
  </div>

`;

/** 把共用房间注入到 #roomMount；screenHTML 为 Mac 屏幕里的模块内容。 */
export function mountRoomScene(screenHTML: string): void {
  const mount = document.getElementById('roomMount');
  if (!mount) throw new Error('missing element #roomMount');
  mount.innerHTML = ROOM_HTML.replace('<!--MAC_SCREEN-->', screenHTML);
}
