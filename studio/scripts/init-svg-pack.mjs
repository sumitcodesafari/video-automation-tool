import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT_DIR = path.resolve(__dirname, '..', '..', 'faceless-shorts', 'assets', 'svg');
fs.mkdirSync(OUT_DIR, { recursive: true });

const SVGS = {
  rabbit: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 420">
  <defs>
    <linearGradient id="rbFur" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#f6c79c"/><stop offset="100%" stop-color="#d98b52"/></linearGradient>
    <linearGradient id="rbCoat" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#e0523c"/><stop offset="100%" stop-color="#9b2c1d"/></linearGradient>
  </defs>
  <ellipse cx="160" cy="396" rx="76" ry="16" fill="rgba(62,44,30,0.24)"/>
  <!-- Fluffy tail -->
  <circle cx="96" cy="316" r="24" fill="#fff7ed" stroke="#8a5a36" stroke-width="4"/>
  <!-- Ears -->
  <ellipse cx="132" cy="86" rx="22" ry="74" transform="rotate(-10 132 86)" fill="url(#rbFur)" stroke="#6b4226" stroke-width="5"/>
  <ellipse cx="132" cy="88" rx="11" ry="52" transform="rotate(-10 132 88)" fill="#f9a8d4"/>
  <ellipse cx="192" cy="84" rx="22" ry="74" transform="rotate(10 192 84)" fill="url(#rbFur)" stroke="#6b4226" stroke-width="5"/>
  <ellipse cx="192" cy="86" rx="11" ry="52" transform="rotate(10 192 86)" fill="#f9a8d4"/>
  <!-- Legs & feet -->
  <path d="M126 334 Q112 372 96 386 Q128 394 148 380 L148 334 Z" fill="url(#rbFur)" stroke="#6b4226" stroke-width="5"/>
  <path d="M188 334 Q204 372 224 386 Q190 394 172 380 L172 334 Z" fill="url(#rbFur)" stroke="#6b4226" stroke-width="5"/>
  <!-- Tunic / Body -->
  <path d="M112 222 Q160 208 208 222 L222 336 Q160 352 98 336 Z" fill="url(#rbCoat)" stroke="#5c2018" stroke-width="5"/>
  <path d="M108 286 Q160 298 212 286" fill="none" stroke="#f59e0b" stroke-width="9" stroke-linecap="round"/>
  <!-- Arms -->
  <path d="M114 236 Q78 264 94 294" fill="none" stroke="#d98b52" stroke-width="22" stroke-linecap="round"/>
  <path d="M206 236 Q242 264 226 294" fill="none" stroke="#d98b52" stroke-width="22" stroke-linecap="round"/>
  <!-- Head -->
  <ellipse cx="162" cy="172" rx="56" ry="50" fill="url(#rbFur)" stroke="#6b4226" stroke-width="5"/>
  <ellipse cx="162" cy="186" rx="34" ry="24" fill="#fde6d2"/>
  <!-- Eyes & brows -->
  <ellipse cx="140" cy="164" rx="9" ry="12" fill="#fff" stroke="#3e2c1e" stroke-width="3"/>
  <circle cx="142" cy="164" r="5" fill="#1e293b"/><circle cx="144" cy="161" r="2" fill="#fff"/>
  <ellipse cx="184" cy="164" rx="9" ry="12" fill="#fff" stroke="#3e2c1e" stroke-width="3"/>
  <circle cx="182" cy="164" r="5" fill="#1e293b"/><circle cx="184" cy="161" r="2" fill="#fff"/>
  <path d="M126 148 Q140 142 150 148" fill="none" stroke="#5c361e" stroke-width="4" stroke-linecap="round"/>
  <path d="M174 148 Q184 142 198 148" fill="none" stroke="#5c361e" stroke-width="4" stroke-linecap="round"/>
  <!-- Nose & smile & whiskers -->
  <ellipse cx="162" cy="180" rx="8" ry="5" fill="#e11d48"/>
  <path d="M150 192 Q162 202 174 192" fill="none" stroke="#5c361e" stroke-width="4" stroke-linecap="round"/>
  <path d="M104 176 L132 180 M102 188 L132 186 M192 180 L220 176 M192 186 L222 188" stroke="#6b4226" stroke-width="2.5" stroke-linecap="round"/>
</svg>`,

  rabbit_sleeping: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 260">
  <ellipse cx="180" cy="232" rx="126" ry="18" fill="rgba(62,44,30,0.24)"/>
  <circle cx="82" cy="186" r="22" fill="#fff7ed" stroke="#6b4226" stroke-width="4"/>
  <ellipse cx="170" cy="182" rx="92" ry="52" fill="#e0523c" stroke="#5c2018" stroke-width="5"/>
  <ellipse cx="242" cy="164" rx="52" ry="44" fill="#f0b27a" stroke="#6b4226" stroke-width="5"/>
  <ellipse cx="192" cy="134" rx="54" ry="18" transform="rotate(-12 192 134)" fill="#f0b27a" stroke="#6b4226" stroke-width="5"/>
  <ellipse cx="194" cy="134" rx="36" ry="9" transform="rotate(-12 194 134)" fill="#f9a8d4"/>
  <path d="M224 158 Q234 166 244 158 M256 158 Q266 166 276 158" fill="none" stroke="#3e2c1e" stroke-width="4" stroke-linecap="round"/>
  <ellipse cx="268" cy="176" rx="7" ry="5" fill="#e11d48"/>
  <text x="275" y="96" font-family="Inter, sans-serif" font-weight="900" font-size="34" fill="#64748b">Z</text>
  <text x="302" y="68" font-family="Inter, sans-serif" font-weight="900" font-size="26" fill="#94a3b8">z</text>
</svg>`,

  turtle: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 340 260">
  <defs>
    <linearGradient id="tShell" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#4d7c4f"/><stop offset="100%" stop-color="#274e2a"/></linearGradient>
    <linearGradient id="tSkin" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#84a955"/><stop offset="100%" stop-color="#557532"/></linearGradient>
  </defs>
  <ellipse cx="165" cy="236" rx="115" ry="16" fill="rgba(62,44,30,0.24)"/>
  <!-- Tail -->
  <path d="M58 184 L32 192 L60 198 Z" fill="url(#tSkin)" stroke="#2d3e1e" stroke-width="4"/>
  <!-- Legs -->
  <path d="M88 186 Q78 220 96 226 L124 226 Q130 202 120 186 Z" fill="url(#tSkin)" stroke="#2d3e1e" stroke-width="5"/>
  <path d="M188 186 Q180 220 198 226 L226 226 Q232 202 220 186 Z" fill="url(#tSkin)" stroke="#2d3e1e" stroke-width="5"/>
  <!-- Neck & Wise Head -->
  <path d="M222 164 Q264 156 280 124" fill="none" stroke="url(#tSkin)" stroke-width="32" stroke-linecap="round"/>
  <ellipse cx="286" cy="118" rx="36" ry="28" fill="url(#tSkin)" stroke="#2d3e1e" stroke-width="5"/>
  <circle cx="296" cy="108" r="8" fill="#fff" stroke="#2d3e1e" stroke-width="2.5"/>
  <circle cx="298" cy="108" r="4" fill="#1e293b"/>
  <path d="M276 130 Q296 138 312 128" fill="none" stroke="#2d3e1e" stroke-width="4" stroke-linecap="round"/>
  <!-- Domed Shell -->
  <path d="M56 184 C56 76 244 76 244 184 Z" fill="url(#tShell)" stroke="#1e3a1e" stroke-width="6"/>
  <!-- Shell Pattern -->
  <polygon points="150,98 184,122 172,162 128,162 116,122" fill="#3a663d" stroke="#d9c38c" stroke-width="4"/>
  <path d="M72 176 L116 144 M228 176 L184 144 M150 98 L150 78" stroke="#d9c38c" stroke-width="4"/>
  <!-- Rim -->
  <path d="M48 184 Q150 198 252 184" fill="none" stroke="#d9c38c" stroke-width="14" stroke-linecap="round"/>
</svg>`,

  lion: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 360">
  <ellipse cx="180" cy="332" rx="95" ry="18" fill="rgba(62,44,30,0.25)"/>
  <path d="M90 250 Q42 220 56 176" fill="none" stroke="#d97706" stroke-width="10" stroke-linecap="round"/>
  <ellipse cx="56" cy="172" rx="14" ry="10" fill="#78350f"/>
  <rect x="114" y="246" width="32" height="80" rx="14" fill="#f59e0b" stroke="#78350f" stroke-width="5"/>
  <rect x="208" y="246" width="32" height="80" rx="14" fill="#f59e0b" stroke="#78350f" stroke-width="5"/>
  <ellipse cx="176" cy="236" rx="78" ry="52" fill="#f59e0b" stroke="#78350f" stroke-width="5"/>
  <!-- Mane -->
  <circle cx="216" cy="146" r="76" fill="#92400e" stroke="#451a03" stroke-width="6"/>
  <circle cx="216" cy="146" r="52" fill="#fbbf24" stroke="#78350f" stroke-width="5"/>
  <circle cx="196" cy="136" r="7" fill="#1e293b"/><circle cx="236" cy="136" r="7" fill="#1e293b"/>
  <polygon points="216,154 206,144 226,144" fill="#78350f"/>
  <path d="M198 166 Q216 176 234 166" fill="none" stroke="#78350f" stroke-width="4" stroke-linecap="round"/>
</svg>`,

  bird: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 200">
  <path d="M40 124 L12 104 L20 132 Z" fill="#0369a1" stroke="#0f172a" stroke-width="4"/>
  <path d="M110 86 Q60 18 28 54 Q66 96 106 108 Z" fill="#38bdf8" stroke="#0f172a" stroke-width="4"/>
  <ellipse cx="122" cy="112" rx="52" ry="36" fill="#0ea5e9" stroke="#0f172a" stroke-width="5"/>
  <ellipse cx="130" cy="122" rx="34" ry="20" fill="#bae6fd"/>
  <circle cx="164" cy="90" r="26" fill="#0ea5e9" stroke="#0f172a" stroke-width="5"/>
  <circle cx="174" cy="84" r="5" fill="#0f172a"/><circle cx="175" cy="82" r="2" fill="#fff"/>
  <polygon points="188,88 214,96 188,104" fill="#f59e0b" stroke="#0f172a" stroke-width="4"/>
</svg>`,

  hanuman: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 480">
  <defs>
    <linearGradient id="hnSkin" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#ea8c48"/><stop offset="100%" stop-color="#c25e21"/></linearGradient>
    <linearGradient id="hnGold" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#fde047"/><stop offset="100%" stop-color="#ca8a04"/></linearGradient>
  </defs>
  <ellipse cx="180" cy="454" rx="88" ry="18" fill="rgba(62,44,30,0.28)"/>
  <!-- Curved Tail -->
  <path d="M140 318 Q56 300 54 196 Q54 126 98 112" fill="none" stroke="#c25e21" stroke-width="18" stroke-linecap="round"/>
  <!-- Golden Mace (Gada) -->
  <rect x="266" y="138" width="14" height="190" rx="6" fill="url(#hnGold)" stroke="#713f12" stroke-width="4"/>
  <circle cx="273" cy="116" r="34" fill="url(#hnGold)" stroke="#713f12" stroke-width="5"/>
  <!-- Legs & Dhoti -->
  <rect x="136" y="328" width="32" height="114" rx="14" fill="url(#hnSkin)" stroke="#6b2f10" stroke-width="4"/>
  <rect x="192" y="328" width="32" height="114" rx="14" fill="url(#hnSkin)" stroke="#6b2f10" stroke-width="4"/>
  <path d="M126 270 L234 270 L246 378 Q180 396 114 378 Z" fill="#f97316" stroke="#7c2d12" stroke-width="5"/>
  <rect x="124" y="264" width="112" height="20" rx="8" fill="url(#hnGold)" stroke="#713f12" stroke-width="3"/>
  <!-- Muscular Torso & Glowing Ram Emblem -->
  <path d="M112 168 Q180 154 248 168 L234 270 L126 270 Z" fill="url(#hnSkin)" stroke="#6b2f10" stroke-width="5"/>
  <circle cx="180" cy="214" r="28" fill="rgba(254,240,138,0.45)"/>
  <text x="180" y="222" text-anchor="middle" font-family="Inter, sans-serif" font-weight="900" font-size="24" fill="#fef08a">राम</text>
  <!-- Arms -->
  <path d="M116 178 Q80 220 112 258" fill="none" stroke="url(#hnSkin)" stroke-width="26" stroke-linecap="round"/>
  <path d="M244 178 Q272 212 272 246" fill="none" stroke="url(#hnSkin)" stroke-width="26" stroke-linecap="round"/>
  <!-- Head & Crown -->
  <circle cx="180" cy="116" r="46" fill="url(#hnSkin)" stroke="#6b2f10" stroke-width="5"/>
  <ellipse cx="180" cy="132" rx="34" ry="22" fill="#fed7aa"/>
  <circle cx="164" cy="112" r="6" fill="#1e293b"/><circle cx="196" cy="112" r="6" fill="#1e293b"/>
  <path d="M166 140 Q180 148 194 140" fill="none" stroke="#6b2f10" stroke-width="4" stroke-linecap="round"/>
  <path d="M174 86 L180 100 L186 86" fill="none" stroke="#dc2626" stroke-width="4" stroke-linecap="round"/>
  <polygon points="142,86 154,44 180,26 206,44 218,86" fill="url(#hnGold)" stroke="#713f12" stroke-width="4"/>
</svg>`,

  krishna: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 340 480">
  <defs>
    <linearGradient id="krSkin" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#60a5fa"/><stop offset="100%" stop-color="#2563eb"/></linearGradient>
    <linearGradient id="krGold" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#fef08a"/><stop offset="100%" stop-color="#eab308"/></linearGradient>
  </defs>
  <ellipse cx="170" cy="454" rx="82" ry="18" fill="rgba(62,44,30,0.28)"/>
  <!-- Aura -->
  <circle cx="170" cy="126" r="78" fill="rgba(254,240,138,0.22)"/>
  <!-- Legs & Yellow Pitambara Dhoti -->
  <rect x="132" y="330" width="28" height="114" rx="12" fill="url(#krSkin)" stroke="#1e3a8a" stroke-width="4"/>
  <rect x="180" y="330" width="28" height="114" rx="12" fill="url(#krSkin)" stroke="#1e3a8a" stroke-width="4"/>
  <path d="M120 264 L220 264 L236 386 Q170 404 104 386 Z" fill="url(#krGold)" stroke="#854d0e" stroke-width="5"/>
  <!-- Torso & Garland -->
  <path d="M116 172 Q170 160 224 172 L216 264 L124 264 Z" fill="url(#krSkin)" stroke="#1e3a8a" stroke-width="5"/>
  <path d="M138 176 Q170 250 202 176" fill="none" stroke="#f43f5e" stroke-width="10" stroke-linecap="round"/>
  <!-- Arms & Flute -->
  <path d="M118 182 Q92 216 134 214" fill="none" stroke="url(#krSkin)" stroke-width="22" stroke-linecap="round"/>
  <path d="M222 182 Q248 216 206 214" fill="none" stroke="url(#krSkin)" stroke-width="22" stroke-linecap="round"/>
  <rect x="118" y="206" width="128" height="10" rx="5" fill="#fde047" stroke="#854d0e" stroke-width="3"/>
  <!-- Head & Peacock Crown -->
  <circle cx="170" cy="124" r="44" fill="url(#krSkin)" stroke="#1e3a8a" stroke-width="5"/>
  <circle cx="154" cy="120" r="5" fill="#0f172a"/><circle cx="186" cy="120" r="5" fill="#0f172a"/>
  <path d="M158 142 Q170 150 182 142" fill="none" stroke="#0f172a" stroke-width="4" stroke-linecap="round"/>
  <polygon points="134,92 146,52 170,36 194,52 206,92" fill="url(#krGold)" stroke="#854d0e" stroke-width="4"/>
  <!-- Peacock Feather -->
  <ellipse cx="188" cy="34" rx="16" ry="24" transform="rotate(18 188 34)" fill="#10b981" stroke="#065f46" stroke-width="3"/>
  <circle cx="188" cy="32" r="8" fill="#1d4ed8"/><circle cx="188" cy="32" r="4" fill="#fbbf24"/>
</svg>`,

  garuda: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 420 460">
  <ellipse cx="210" cy="436" rx="90" ry="18" fill="rgba(62,44,30,0.28)"/>
  <!-- Large Feathered Wings -->
  <path d="M168 190 Q52 80 22 178 Q72 220 156 236 Z" fill="#b45309" stroke="#451a03" stroke-width="5"/>
  <path d="M252 190 Q368 80 398 178 Q348 220 264 236 Z" fill="#b45309" stroke="#451a03" stroke-width="5"/>
  <path d="M164 202 Q82 128 56 184 Q102 212 158 224 Z" fill="#fbbf24"/>
  <path d="M256 202 Q338 128 364 184 Q318 212 262 224 Z" fill="#fbbf24"/>
  <!-- Body & Armor -->
  <path d="M164 268 L256 268 L266 376 L154 376 Z" fill="#dc2626" stroke="#7f1d1d" stroke-width="5"/>
  <path d="M158 172 L262 172 L252 268 L168 268 Z" fill="#f59e0b" stroke="#78350f" stroke-width="5"/>
  <rect x="174" y="376" width="24" height="54" rx="10" fill="#d97706" stroke="#78350f" stroke-width="4"/>
  <rect x="222" y="376" width="24" height="54" rx="10" fill="#d97706" stroke="#78350f" stroke-width="4"/>
  <!-- Eagle Head & Crown -->
  <circle cx="210" cy="122" r="42" fill="#fef3c7" stroke="#78350f" stroke-width="5"/>
  <polygon points="210,124 252,136 210,146" fill="#f59e0b" stroke="#78350f" stroke-width="4"/>
  <circle cx="196" cy="116" r="5" fill="#1e293b"/><circle cx="222" cy="116" r="5" fill="#1e293b"/>
  <polygon points="176,88 210,36 244,88" fill="#fde047" stroke="#854d0e" stroke-width="4"/>
</svg>`,

  mahadev_silhouette: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 440">
  <defs>
    <radialGradient id="aura" cx="0.5" cy="0.5" r="0.5"><stop offset="0%" stop-color="#7dd3fc" stop-opacity="0.75"/><stop offset="100%" stop-color="#3b82f6" stop-opacity="0"/></radialGradient>
  </defs>
  <circle cx="180" cy="210" r="175" fill="url(#aura)"/>
  <!-- Trishul -->
  <rect x="286" y="70" width="10" height="330" rx="5" fill="#38bdf8"/>
  <path d="M262 120 Q262 74 291 74 Q320 74 320 120 M291 42 L291 120" fill="none" stroke="#38bdf8" stroke-width="9" stroke-linecap="round"/>
  <!-- Meditating Silhouette -->
  <path d="M84 366 Q180 320 276 366 Q244 396 180 396 Q116 396 84 366 Z" fill="#1e3a8a"/>
  <path d="M126 350 Q138 220 180 210 Q222 220 234 350 Z" fill="#1e3a8a"/>
  <circle cx="180" cy="166" r="40" fill="#1e3a8a"/>
  <circle cx="180" cy="118" r="20" fill="#1e3a8a"/>
  <!-- Crescent Moon -->
  <path d="M196 112 A14 14 0 1 1 178 100 A10 10 0 1 0 196 112 Z" fill="#fef08a"/>
</svg>`,

  human_hero: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 280 460">
  <ellipse cx="140" cy="438" rx="68" ry="15" fill="rgba(62,44,30,0.24)"/>
  <path d="M96 186 L68 352 L140 342 Z" fill="#1d4ed8"/>
  <rect x="108" y="310" width="26" height="122" rx="12" fill="#334155" stroke="#0f172a" stroke-width="4"/>
  <rect x="146" y="310" width="26" height="122" rx="12" fill="#334155" stroke="#0f172a" stroke-width="4"/>
  <path d="M94 176 L186 176 L196 318 L84 318 Z" fill="#2563eb" stroke="#1e3a8a" stroke-width="5"/>
  <rect x="90" y="268" width="100" height="18" rx="6" fill="#eab308"/>
  <path d="M94 188 L64 268" fill="none" stroke="#f1c27d" stroke-width="20" stroke-linecap="round"/>
  <path d="M186 188 L216 268" fill="none" stroke="#f1c27d" stroke-width="20" stroke-linecap="round"/>
  <circle cx="140" cy="122" r="44" fill="#f1c27d" stroke="#5c361e" stroke-width="5"/>
  <path d="M98 112 Q140 62 182 112 Q160 88 140 94 Q120 88 98 112 Z" fill="#1e293b"/>
  <circle cx="124" cy="122" r="5" fill="#1e293b"/><circle cx="156" cy="122" r="5" fill="#1e293b"/>
  <path d="M126 144 Q140 154 154 144" fill="none" stroke="#5c361e" stroke-width="4" stroke-linecap="round"/>
</svg>`,

  human_king: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 480">
  <ellipse cx="150" cy="454" rx="80" ry="16" fill="rgba(62,44,30,0.26)"/>
  <path d="M84 180 L216 180 L238 430 Q150 448 62 430 Z" fill="#991b1b" stroke="#450a0a" stroke-width="5"/>
  <rect x="132" y="180" width="36" height="254" fill="#eab308"/>
  <circle cx="150" cy="124" r="46" fill="#e5b887" stroke="#5c361e" stroke-width="5"/>
  <path d="M112 134 Q150 184 188 134 L176 164 L124 164 Z" fill="#334155"/>
  <circle cx="134" cy="118" r="5" fill="#1e293b"/><circle cx="166" cy="118" r="5" fill="#1e293b"/>
  <polygon points="108,88 122,42 150,24 178,42 192,88" fill="#fbbf24" stroke="#854d0e" stroke-width="5"/>
</svg>`,

  human_sage: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 280 460">
  <ellipse cx="140" cy="438" rx="68" ry="15" fill="rgba(62,44,30,0.24)"/>
  <rect x="220" y="130" width="12" height="304" rx="6" fill="#78350f"/>
  <path d="M88 180 L192 180 L210 416 Q140 430 70 416 Z" fill="#ea580c" stroke="#7c2d12" stroke-width="5"/>
  <circle cx="140" cy="122" r="42" fill="#e5b887" stroke="#5c361e" stroke-width="5"/>
  <path d="M104 134 Q140 206 176 134 Z" fill="#f8fafc" stroke="#cbd5e1" stroke-width="3"/>
  <circle cx="126" cy="116" r="5" fill="#1e293b"/><circle cx="154" cy="116" r="5" fill="#1e293b"/>
</svg>`,

  tree_oak: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 420 560">
  <ellipse cx="210" cy="534" rx="126" ry="20" fill="rgba(62,44,30,0.22)"/>
  <path d="M174 530 Q186 380 176 260 L244 260 Q234 380 254 530 Q210 542 174 530 Z" fill="#784a2a" stroke="#3e2c1e" stroke-width="6"/>
  <path d="M196 310 L124 230 M224 290 L294 220" stroke="#784a2a" stroke-width="24" stroke-linecap="round"/>
  <circle cx="128" cy="210" r="88" fill="#3f6a34" stroke="#f7efdc" stroke-width="6"/>
  <circle cx="292" cy="206" r="92" fill="#3f6a34" stroke="#f7efdc" stroke-width="6"/>
  <circle cx="210" cy="142" r="112" fill="#4f8240" stroke="#f7efdc" stroke-width="6"/>
  <circle cx="176" cy="120" r="54" fill="#689f52" opacity="0.65"/>
</svg>`,

  palace_arch: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1080 1200">
  <rect x="0" y="0" width="1080" height="1200" fill="#d9b98b"/>
  <rect x="80" y="160" width="110" height="1040" fill="#c29b68" stroke="#8a6a48" stroke-width="6"/>
  <rect x="890" y="160" width="110" height="1040" fill="#c29b68" stroke="#8a6a48" stroke-width="6"/>
  <path d="M190 460 Q540 120 890 460 L890 160 L190 160 Z" fill="#b38854" stroke="#8a6a48" stroke-width="6"/>
  <path d="M160 160 L320 160 L260 640 L160 560 Z" fill="#a8322d" stroke="#f7efdc" stroke-width="5"/>
  <path d="M920 160 L760 160 L820 640 L920 560 Z" fill="#a8322d" stroke="#f7efdc" stroke-width="5"/>
  <circle cx="260" cy="480" r="24" fill="#fde047" opacity="0.8"/>
  <circle cx="820" cy="480" r="24" fill="#fde047" opacity="0.8"/>
</svg>`,

  temple_gate: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 560 560">
  <polygon points="280,30 160,210 400,210" fill="#d97706" stroke="#78350f" stroke-width="6"/>
  <rect x="130" y="210" width="300" height="290" fill="#e7c697" stroke="#78350f" stroke-width="6"/>
  <path d="M210 500 L210 340 A70 70 0 0 1 350 340 L350 500 Z" fill="#451a03"/>
  <rect x="100" y="500" width="360" height="36" rx="8" fill="#b45309" stroke="#78350f" stroke-width="5"/>
</svg>`,

  finish_banner: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 460 380">
  <rect x="44" y="40" width="18" height="330" rx="6" fill="#784a2a" stroke="#3e2c1e" stroke-width="4"/>
  <rect x="398" y="40" width="18" height="330" rx="6" fill="#784a2a" stroke="#3e2c1e" stroke-width="4"/>
  <path d="M56 76 Q230 98 404 76 L404 166 Q230 188 56 166 Z" fill="#dc2626" stroke="#f7efdc" stroke-width="6"/>
  <text x="230" y="136" text-anchor="middle" font-family="Inter, sans-serif" font-weight="900" font-size="46" fill="#fef08a" letter-spacing="6">FINISH</text>
</svg>`,
};

const manifest = Object.keys(SVGS).map((id) => ({
  id,
  file: `${id}.svg`,
  category: ['rabbit', 'rabbit_sleeping', 'turtle', 'lion', 'bird'].includes(id)
    ? 'animal'
    : ['hanuman', 'krishna', 'garuda', 'mahadev_silhouette'].includes(id)
      ? 'mythology'
      : id.startsWith('human_')
        ? 'human'
        : 'scenery_prop',
}));

for (const [id, content] of Object.entries(SVGS)) {
  fs.writeFileSync(path.join(OUT_DIR, `${id}.svg`), content, 'utf8');
}
fs.writeFileSync(path.join(OUT_DIR, 'manifest.json'), JSON.stringify({ assets: manifest }, null, 2), 'utf8');
console.log(`Wrote ${manifest.length} SVGs + manifest.json to ${OUT_DIR}`);
