export function Logo({ className = "h-8", light = false }: { className?: string; light?: boolean }) {
  const ink = light ? "#ffffff" : "#071B41";
  return (
    <svg viewBox="0 0 120 40" className={className} role="img" aria-label="AQUA">
      <text x="2" y="27" fontFamily="'Manrope Variable', Manrope, sans-serif" fontWeight="800" fontStyle="italic" fontSize="28" fill={ink} letterSpacing="1">AQUA</text>
      <path d="M6 34c14-6 26 3 40-1s26-5 36 0" stroke="#00B8C4" strokeWidth="3.2" fill="none" strokeLinecap="round" />
    </svg>
  );
}
