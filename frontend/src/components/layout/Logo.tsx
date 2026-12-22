/** Logotype AQUA : capitales italiques et vague effilée (tracé identique au marquage des produits). */
export function Logo({ className = "h-8", light = false }: { className?: string; light?: boolean }) {
  return (
    <svg viewBox="0 0 118 44" className={className} role="img" aria-label="AQUA">
      <text x="3" y="28" fontFamily="'Manrope Variable', Manrope, sans-serif" fontWeight="800" fontStyle="italic" fontSize="31" fill={light ? "#ffffff" : "#071B41"} letterSpacing="-0.2">
        AQUA
      </text>
      <path d="M13 37.6c9.5-5 19.4-4.6 30.2-1.6 14 3.9 27.300 3.400 45.800-4.200-15.600 10.700-32.200 12.800-46.900 8.500C31.700 37.300 22.700 35.700 13 37.600z" fill="#00B8C4" />
    </svg>
  );
}
