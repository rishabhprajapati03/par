import type { ReactNode } from "react";

// Solid shapes, which stay clear on a small round button over video.
function Icon({ off, children }: { off?: boolean; children: ReactNode }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={24}
      height={24}
      fill="currentColor"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      {children}
      {off && (
        <>
          {/* The wider line separates the slash from the shape behind it. */}
          <path d="M4 4l16 16" stroke="var(--disc)" strokeWidth={6} />
          <path d="M4 4l16 16" />
        </>
      )}
    </svg>
  );
}
export const MicIcon = ({ off }: { off?: boolean }) => (
  <Icon off={off}>
    <rect x="9" y="2.5" width="6" height="11.5" rx="3" stroke="none" />
    <path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3.5" fill="none" />
  </Icon>
);
export const CameraIcon = ({ off }: { off?: boolean }) => (
  <Icon off={off}>
    <rect x="2" y="5.5" width="13.5" height="13" rx="3.5" stroke="none" />
    <path d="M18 11l3.2-2.3v6.6L18 13z" />
  </Icon>
);
export const MoreIcon = () => (
  <Icon>
    {[5, 12, 19].map((x) => (
      <circle key={x} cx={x} cy="12" r="1.2" />
    ))}
  </Icon>
);
// A handset lying down, as on every phone.
export const HangUpIcon = () => (
  <Icon>
    <path
      d="M12 8.2c-3.7 0-7 1.2-9.5 3.3-.9.8-1 2.1-.2 3l1.3 1.5c.6.7 1.6.8 2.4.3l1.9-1.2c.6-.4.9-1 .9-1.7v-1.3a13 13 0 0 1 6.4 0v1.3c0 .7.3 1.3.9 1.7l1.9 1.2c.8.5 1.8.4 2.4-.3l1.3-1.5c.8-.9.7-2.2-.2-3C19 9.4 15.7 8.2 12 8.2z"
      stroke="none"
    />
  </Icon>
);
