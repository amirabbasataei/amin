/** تصویرهای سه‌بعدی برداری: همه با گرادیان ساخته شده‌اند و فایل خارجی ندارند */
export function GoldBars({ size = 120 }: { size?: number }) {
  const Bar = ({ x, y }: { x: number; y: number }) => (
    <g transform={`translate(${x} ${y})`}>
      <path d="M0 34 22 8h66l22 26-20 22H20z" fill="url(#au-top)" />
      <path d="M0 34 20 56v18L0 52z" fill="url(#au-side)" />
      <path d="M20 56h70v18H20z" fill="url(#au-front)" />
      <path d="M90 56l20-22v18L90 74z" fill="#8a5a08" />
      <path d="M24 12h62l14 16H30z" fill="#fff" opacity=".26" />
      <text
        x="56"
        y="39"
        textAnchor="middle"
        fontSize="11"
        fontWeight="800"
        fill="#8a5a08"
        opacity=".8"
      >
        ۹۹۹٫۹
      </text>
    </g>
  );
  return (
    <svg width={size} height={size * 0.8} viewBox="0 0 200 160" aria-hidden>
      <defs>
        <linearGradient id="au-top" x1="0" y1="0" x2="1" y2="1">
          <stop stopColor="#ffe9a3" />
          <stop offset=".55" stopColor="#f2bd3c" />
          <stop offset="1" stopColor="#c98a12" />
        </linearGradient>
        <linearGradient id="au-front" x1="0" y1="0" x2="1" y2="0">
          <stop stopColor="#e8a926" />
          <stop offset=".5" stopColor="#ffd76e" />
          <stop offset="1" stopColor="#b97a0c" />
        </linearGradient>
        <linearGradient id="au-side" x1="0" y1="0" x2="0" y2="1">
          <stop stopColor="#a56c0a" />
          <stop offset="1" stopColor="#7a4f06" />
        </linearGradient>
      </defs>
      <ellipse cx="100" cy="146" rx="88" ry="10" fill="#000" opacity=".28" />
      <Bar x={8} y={68} />
      <Bar x={84} y={68} />
      <Bar x={46} y={20} />
    </svg>
  );
}

export function Banknotes({ size = 120 }: { size?: number }) {
  const Note = ({ t, a, b }: { t: string; a: string; b: string }) => (
    <g transform={t}>
      <path d="M22 62 150 22l34 62-128 40z" fill={b} />
      <path d="M22 54 150 14l34 62-128 40z" fill={a} />
      <path
        d="M34 56 146 21l26 50-112 35z"
        fill="none"
        stroke="#fff"
        strokeOpacity=".45"
        strokeWidth="2"
      />
      <ellipse
        cx="103"
        cy="65"
        rx="26"
        ry="19"
        transform="rotate(-17 103 65)"
        fill="#fff"
        fillOpacity=".24"
      />
      <text
        x="103"
        y="75"
        textAnchor="middle"
        fontSize="30"
        fontWeight="900"
        fill="#fff"
        transform="rotate(-17 103 65)"
      >
        $
      </text>
    </g>
  );
  return (
    <svg width={size} height={size * 0.8} viewBox="0 0 200 160" aria-hidden>
      <defs>
        <linearGradient id="us-a" x1="0" y1="0" x2="1" y2="1">
          <stop stopColor="#62cf94" />
          <stop offset="1" stopColor="#17794b" />
        </linearGradient>
      </defs>
      <ellipse cx="102" cy="146" rx="84" ry="10" fill="#000" opacity=".28" />
      <Note t="translate(0 38)" a="#2a9a63" b="#125c39" />
      <Note t="translate(0 20)" a="#38ae74" b="#17693f" />
      <Note t="translate(0 0)" a="url(#us-a)" b="#1a7247" />
    </svg>
  );
}

export function CoinStack({ size = 120, symbol = "ر" }: { size?: number; symbol?: string }) {
  const layers = [112, 96, 80, 64];
  return (
    <svg width={size} height={size * 0.8} viewBox="0 0 200 160" aria-hidden>
      <defs>
        <linearGradient id="ri-e" x1="0" y1="0" x2="1" y2="0">
          <stop stopColor="#8fa3f5" />
          <stop offset=".5" stopColor="#eef2ff" />
          <stop offset="1" stopColor="#6b81e0" />
        </linearGradient>
        <radialGradient id="ri-t" cx=".35" cy=".3" r=".9">
          <stop stopColor="#ffffff" />
          <stop offset=".6" stopColor="#c7d2fb" />
          <stop offset="1" stopColor="#8ea2ee" />
        </radialGradient>
      </defs>
      <ellipse cx="100" cy="142" rx="78" ry="12" fill="#000" opacity=".28" />
      {layers.map((y) => (
        <g key={y}>
          <path d={`M36 ${y}v16a64 24 0 0 0 128 0v-16z`} fill="url(#ri-e)" />
          <ellipse cx="100" cy={y} rx="64" ry="24" fill="#b6c3f6" />
        </g>
      ))}
      <ellipse cx="100" cy="64" rx="64" ry="24" fill="url(#ri-t)" />
      <ellipse cx="100" cy="64" rx="50" ry="18" fill="none" stroke="#6b81e0" strokeWidth="2.5" />
      <text x="100" y="74" textAnchor="middle" fontSize="28" fontWeight="900" fill="#2b3fa8">
        {symbol}
      </text>
    </svg>
  );
}

export function TokenGem({ size = 120 }: { size?: number }) {
  return (
    <svg width={size} height={size * 0.8} viewBox="0 0 200 160" aria-hidden>
      <defs>
        <linearGradient id="tk-a" x1="0" y1="0" x2="1" y2="1">
          <stop stopColor="#f0d9ff" />
          <stop offset="1" stopColor="#a56cf0" />
        </linearGradient>
        <linearGradient id="tk-b" x1="0" y1="0" x2="0" y2="1">
          <stop stopColor="#8a4fe0" />
          <stop offset="1" stopColor="#4a2199" />
        </linearGradient>
        <linearGradient id="tk-c" x1="0" y1="0" x2="0" y2="1">
          <stop stopColor="#b389f5" />
          <stop offset="1" stopColor="#6a35c2" />
        </linearGradient>
      </defs>
      <ellipse cx="100" cy="146" rx="62" ry="9" fill="#000" opacity=".3" />
      <path d="M100 8 162 42 100 76 38 42z" fill="url(#tk-a)" />
      <path d="M38 42 100 76v62L38 104z" fill="url(#tk-b)" />
      <path d="M162 42 100 76v62l62-34z" fill="url(#tk-c)" />
      <g transform="translate(100 42) scale(1 .55)" fill="#fff" opacity=".9">
        <rect x="-20" y="-20" width="40" height="40" rx="2" />
        <rect x="-20" y="-20" width="40" height="40" rx="2" transform="rotate(45)" />
      </g>
      <circle cx="100" cy="42" r="7" fill="#7b45d6" />
    </svg>
  );
}

export function Heart3D({ size = 120 }: { size?: number }) {
  return (
    <svg width={size} height={size * 0.8} viewBox="0 0 200 160" aria-hidden>
      <defs>
        <radialGradient id="ht" cx=".35" cy=".25" r=".95">
          <stop stopColor="#ffb3c7" />
          <stop offset=".5" stopColor="#ea4771" />
          <stop offset="1" stopColor="#99163c" />
        </radialGradient>
      </defs>
      <ellipse cx="100" cy="146" rx="56" ry="8" fill="#000" opacity=".28" />
      <path
        d="M100 138C40 98 28 70 28 50a36 36 0 0 1 72-10 36 36 0 0 1 72 10c0 20-12 48-72 88z"
        fill="url(#ht)"
      />
      <ellipse
        cx="62"
        cy="42"
        rx="16"
        ry="10"
        fill="#fff"
        opacity=".45"
        transform="rotate(-30 62 42)"
      />
    </svg>
  );
}

export function Chip() {
  return (
    <svg width="38" height="28" viewBox="0 0 38 28" aria-hidden>
      <defs>
        <linearGradient id="chip" x1="0" y1="0" x2="1" y2="1">
          <stop stopColor="#fbe6a6" />
          <stop offset=".5" stopColor="#e0b04a" />
          <stop offset="1" stopColor="#b78524" />
        </linearGradient>
      </defs>
      <rect
        x=".5"
        y=".5"
        width="37"
        height="27"
        rx="6"
        fill="url(#chip)"
        stroke="#8a6212"
        strokeOpacity=".5"
      />
      <path
        d="M0 9h12M0 19h12M26 9h12M26 19h12M12 0v28M26 0v28"
        stroke="#8a6212"
        strokeOpacity=".55"
        fill="none"
      />
    </svg>
  );
}

/** نشان کریمان به‌صورت سه‌بعدی: شمسه‌ی هشت‌پر فیروزه‌ای با هسته‌ی کهربایی */
export function KarimanMark3D({ size = 120 }: { size?: number }) {
  const star = (fill: string, dy = 0) => (
    <g fill={fill} transform={`translate(0 ${dy})`}>
      <rect x="62" y="22" width="76" height="76" rx="6" />
      <rect x="62" y="22" width="76" height="76" rx="6" transform="rotate(45 100 60)" />
    </g>
  );
  return (
    <svg width={size} height={size * 0.8} viewBox="0 0 200 160" aria-hidden>
      <defs>
        <linearGradient id="km-top" x1="0" y1="0" x2="1" y2="1">
          <stop stopColor="#7fd6e6" />
          <stop offset=".5" stopColor="#1596b3" />
          <stop offset="1" stopColor="#0b5c70" />
        </linearGradient>
        <radialGradient id="km-core" cx=".35" cy=".3" r=".9">
          <stop stopColor="#fde68a" />
          <stop offset=".55" stopColor="#f59e0b" />
          <stop offset="1" stopColor="#b45309" />
        </radialGradient>
        <radialGradient id="km-hole" cx=".5" cy=".35" r=".7">
          <stop stopColor="#053340" />
          <stop offset="1" stopColor="#0b4f61" />
        </radialGradient>
      </defs>
      <ellipse cx="100" cy="146" rx="70" ry="9" fill="#000" opacity=".3" />
      {star("#063846", 14)}
      {star("#0a4a5c", 7)}
      {star("url(#km-top)")}
      <path
        d="M62 34 L100 6 L138 34"
        fill="none"
        stroke="#fff"
        strokeOpacity=".45"
        strokeWidth="2.5"
        strokeLinecap="round"
      />
      <circle cx="100" cy="60" r="23" fill="url(#km-hole)" />
      <circle cx="100" cy="64" r="13" fill="#7a3a06" />
      <circle cx="100" cy="60" r="13" fill="url(#km-core)" />
      <ellipse cx="95" cy="54" rx="5" ry="3" fill="#fff" opacity=".6" />
    </svg>
  );
}

export function Bond3D({ size = 120 }: { size?: number }) {
  return (
    <svg width={size} height={size * 0.8} viewBox="0 0 200 160" aria-hidden>
      <defs>
        <linearGradient id="bd-p" x1="0" y1="0" x2="1" y2="1">
          <stop stopColor="#ffffff" />
          <stop offset="1" stopColor="#d8efe2" />
        </linearGradient>
        <radialGradient id="bd-s" cx=".35" cy=".3" r=".9">
          <stop stopColor="#bdf0cf" />
          <stop offset=".6" stopColor="#2f9a5e" />
          <stop offset="1" stopColor="#17603a" />
        </radialGradient>
      </defs>
      <ellipse cx="100" cy="146" rx="70" ry="9" fill="#000" opacity=".28" />
      <path d="M52 30 148 18l8 108-96 12z" fill="#9fcdb3" />
      <path d="M44 22 140 10l8 108-96 12z" fill="url(#bd-p)" />
      <path
        d="M60 38l64-8M62 52l64-8M63 66l40-5"
        stroke="#5fae84"
        strokeWidth="5"
        strokeLinecap="round"
      />
      <circle cx="118" cy="98" r="24" fill="#17603a" />
      <circle cx="118" cy="94" r="24" fill="url(#bd-s)" />
      <text x="118" y="103" textAnchor="middle" fontSize="24" fontWeight="900" fill="#fff">
        ٪
      </text>
    </svg>
  );
}

export function Shield3D({ size = 120 }: { size?: number }) {
  return (
    <svg width={size} height={size * 0.8} viewBox="0 0 200 160" aria-hidden>
      <defs>
        <linearGradient id="sh-l" x1="0" y1="0" x2="0" y2="1">
          <stop stopColor="#ffd2c4" />
          <stop offset="1" stopColor="#e2553a" />
        </linearGradient>
        <linearGradient id="sh-r" x1="0" y1="0" x2="0" y2="1">
          <stop stopColor="#e65a3e" />
          <stop offset="1" stopColor="#9a1f1f" />
        </linearGradient>
      </defs>
      <ellipse cx="100" cy="148" rx="56" ry="8" fill="#000" opacity=".3" />
      <path d="M100 8 152 26v42c0 34-22 60-52 74z" fill="url(#sh-r)" />
      <path d="M100 8 48 26v42c0 34 22 60 52 74z" fill="url(#sh-l)" />
      <path
        d="M100 98V50M80 68l20-20 20 20"
        fill="none"
        stroke="#fff"
        strokeWidth="11"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function Calendar3D({ size = 120 }: { size?: number }) {
  return (
    <svg width={size} height={size * 0.8} viewBox="0 0 200 160" aria-hidden>
      <defs>
        <linearGradient id="cl-h" x1="0" y1="0" x2="1" y2="0">
          <stop stopColor="#22b7c4" />
          <stop offset="1" stopColor="#0a6f7a" />
        </linearGradient>
      </defs>
      <ellipse cx="100" cy="148" rx="64" ry="8" fill="#000" opacity=".28" />
      <rect x="46" y="30" width="116" height="112" rx="14" fill="#c9e7ea" />
      <rect x="38" y="22" width="116" height="112" rx="14" fill="#fff" />
      <path d="M38 36a14 14 0 0 1 14-14h88a14 14 0 0 1 14 14v18H38z" fill="url(#cl-h)" />
      {[0, 1, 2].map((r) =>
        [0, 1, 2, 3].map((c) => (
          <rect
            key={`${r}${c}`}
            x={52 + c * 23}
            y={66 + r * 20}
            width="14"
            height="12"
            rx="3"
            fill={r === 1 && c === 2 ? "#0e8a96" : "#d7eef0"}
          />
        )),
      )}
      <rect x="66" y="10" width="10" height="26" rx="5" fill="#46557a" />
      <rect x="116" y="10" width="10" height="26" rx="5" fill="#46557a" />
    </svg>
  );
}

export function Umbrella3D({ size = 120 }: { size?: number }) {
  return (
    <svg width={size} height={size * 0.8} viewBox="0 0 200 160" aria-hidden>
      <defs>
        <linearGradient id="um-a" x1="0" y1="0" x2="0" y2="1">
          <stop stopColor="#a9b8e0" />
          <stop offset="1" stopColor="#5b6c9e" />
        </linearGradient>
        <linearGradient id="um-b" x1="0" y1="0" x2="0" y2="1">
          <stop stopColor="#e3e9f8" />
          <stop offset="1" stopColor="#9aa9d4" />
        </linearGradient>
      </defs>
      <ellipse cx="100" cy="148" rx="58" ry="8" fill="#000" opacity=".28" />
      <path
        d="M100 74v52a12 12 0 0 1-24 0"
        fill="none"
        stroke="#2b3550"
        strokeWidth="7"
        strokeLinecap="round"
      />
      <path
        d="M22 76a78 62 0 0 1 156 0c-9-8-18-8-26 0-9-8-18-8-26 0-9-8-17-8-26 0-9-8-17-8-26 0-9-8-17-8-26 0-9-8-17-8-26 0z"
        fill="url(#um-a)"
      />
      <path
        d="M100 14c-24 14-30 40-26 62 9-8 17-8 26 0 9-8 17-8 26 0 4-22-2-48-26-62z"
        fill="url(#um-b)"
      />
      <circle cx="100" cy="12" r="5" fill="#2b3550" />
      <path
        d="M150 22l-6 14M164 44l-6 12M38 30l-5 12"
        stroke="#7fd6e6"
        strokeWidth="4"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function CryptoCoins({ size = 120 }: { size?: number }) {
  const coin = (
    cx: number,
    cy: number,
    r: number,
    a: string,
    b: string,
    edge: string,
    sym: string,
  ) => (
    <g>
      <ellipse cx={cx} cy={cy + 7} rx={r} ry={r * 0.92} fill={edge} />
      <ellipse cx={cx} cy={cy} rx={r} ry={r * 0.92} fill={`url(#${a})`} />
      <ellipse
        cx={cx}
        cy={cy}
        rx={r * 0.78}
        ry={r * 0.72}
        fill="none"
        stroke="#fff"
        strokeOpacity=".5"
        strokeWidth="2"
      />
      <text x={cx} y={cy + r * 0.34} textAnchor="middle" fontSize={r} fontWeight="900" fill={b}>
        {sym}
      </text>
    </g>
  );
  return (
    <svg width={size} height={size * 0.8} viewBox="0 0 200 160" aria-hidden>
      <defs>
        <radialGradient id="cr-b" cx=".35" cy=".3" r=".9">
          <stop stopColor="#ffd59e" />
          <stop offset=".55" stopColor="#f7931a" />
          <stop offset="1" stopColor="#b8650a" />
        </radialGradient>
        <radialGradient id="cr-e" cx=".35" cy=".3" r=".9">
          <stop stopColor="#d6dcff" />
          <stop offset=".55" stopColor="#7a86e8" />
          <stop offset="1" stopColor="#3c47a8" />
        </radialGradient>
        <radialGradient id="cr-t" cx=".35" cy=".3" r=".9">
          <stop stopColor="#b6f5e2" />
          <stop offset=".55" stopColor="#26a17b" />
          <stop offset="1" stopColor="#13684e" />
        </radialGradient>
      </defs>
      <ellipse cx="100" cy="148" rx="74" ry="8" fill="#000" opacity=".28" />
      {coin(140, 64, 32, "cr-e", "#fff", "#2b347e", "Ξ")}
      {coin(64, 76, 30, "cr-t", "#fff", "#0d4a37", "₮")}
      {coin(102, 98, 40, "cr-b", "#fff", "#8a4b06", "₿")}
    </svg>
  );
}
