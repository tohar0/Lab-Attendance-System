import styles from './LabStandby.module.css';

const stars = [
  [615,123], [711,87], [884,92], [979,169], [808,148],
  [1147,198], [722,213], [868,198], [550,261], [1010,252],
];

// Two identical periods keep the trace continuous across the CRT.
const trace = 'h28 v-8 h8 v8 h12 v15 h8 v-54 h8 v71 h8 v-32 h15 v-12 h10 v12 h77';

export default function LabStandby({active=false}:{active?:boolean}) {
  return (
    <svg className={styles.scene} viewBox="0 0 1536 1024" role="img"
      aria-hidden={active} aria-label="起動待機中。星空の見える夜の研究室">
      <image href="/lab/night.webp" width="1536" height="1024" />
      <g fill="#e0ffff">
        {stars.map(([x,y],i) => (
          <g key={x} transform={`translate(${x} ${y})`}>
            <path className={styles.star} style={{animationDelay: `-${i*1.37}s`, animationDuration: `${4+i%4}s`}}
              d="M-24 0L-5-4L0-24L5-4L24 0L5 4L0 24L-5 4Z"/>
          </g>
        ))}
      </g>
      <svg x="164" y="420" width="174" height="132" overflow="hidden">
        <path d="M0 22H174M0 44H174M0 66H174M0 88H174M0 110H174M29 0V132M58 0V132M87 0V132M116 0V132M145 0V132"
          stroke="#165165" strokeWidth="2" fill="none"/>
        <path className={styles.trace} d={`M0 66${trace}${trace}`} fill="none" stroke="#6effec" strokeWidth="6"/>
      </svg>
      <g fill="none" stroke="#e7e1ff" strokeWidth="9" strokeLinecap="round">
        {[0,1,2].map(i => <path key={i} className={styles.steam}
          style={{animationDelay:`-${i*1.4}s`}} d="M460 583q-16 -12 0 -25t0 -24"/>)}
      </g>
      {[720,768,816].map((x,i) => <circle key={x} className={styles.led}
        style={{animationDelay:`-${(2-i)*0.35}s`}} cx={x} cy="876" r="26" fill="#062036"/>)}
      <rect className={styles.signal} x="1144" y="539" width="13" height="15" fill="#361e3a"/>
      {!active && <g transform="translate(38 38)">
        <rect width="340" height="72" rx="10" fill="#071329" opacity=".92" stroke="#518497" strokeWidth="3"/>
        <rect x="22" y="26" width="20" height="20" fill="#62ffcc"/>
        <text x="64" y="52" fontSize="46" fontFamily="monospace" fontWeight="bold" letterSpacing="5" fill="#baffef">STANDBY</text>
      </g>}
    </svg>
  );
}
