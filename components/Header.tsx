import Link from "next/link";
export function Logo() {
  return (
    <Link href="/" className="logo">
      <svg width="36" height="36" viewBox="0 0 48 48" aria-hidden>
        <rect width="48" height="48" rx="13" fill="#2fd07a" />
        <path
          d="M34.2 14.8A13 13 0 1 0 37 23H26.5"
          fill="none"
          stroke="#06210f"
          strokeWidth="6.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M11.2 28.5 9.3 39.6a1.3 1.3 0 0 0 1.8 1.4L22 36.5Z"
          fill="#06210f"
        />
      </svg>
      Gossip
    </Link>
  );
}
export function Header() {
  return (
    <header className="shell py-5">
      <Logo />
    </header>
  );
}
