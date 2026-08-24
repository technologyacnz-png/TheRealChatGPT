export default function Logo({
  size = 24,
  className = "",
}: {
  size?: number;
  className?: string;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <g stroke="currentColor" strokeWidth="1.55">
        <ellipse cx="12" cy="12" rx="8.2" ry="4.5" />
        <ellipse cx="12" cy="12" rx="8.2" ry="4.5" transform="rotate(60 12 12)" />
        <ellipse cx="12" cy="12" rx="8.2" ry="4.5" transform="rotate(120 12 12)" />
      </g>
    </svg>
  );
}
