/** A catalog card with its tab up, and a C where the drawer's rod goes through. */
export function Logo({ className = "size-7" }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true" className={`shrink-0 ${className}`}>
      <path d="M2 11.500 3.900 5.200Q4.500 3 6.800 3H14.200Q16.500 3 17.100 5.200L18.600 10H30V29H2Z" fill="var(--tab)" />
      <path className="logo-c" pathLength={1} d="M20.600 15.800A6 6 0 1 0 20.600 23.200" fill="none" stroke="#1b2420" strokeWidth="3.400" />
    </svg>
  );
}
