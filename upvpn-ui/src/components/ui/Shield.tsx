import { useId } from "react";

type Props = {
  // a checkmark in the shield when on, a slash across it when off
  on: boolean;
  // in pixels
  size?: number;
  className?: string;
};

// pointed at the top and at the bottom, straight sides
const OUTLINE =
  "M50 8 L81 19.7 Q84.5 21 84.5 24.8 L84.5 56 Q84.5 62 78.5 67.2 " +
  "L53 89.4 Q50 92 47 89.4 L21.5 67.2 Q15.5 62 15.5 56 L15.5 24.8 " +
  "Q15.5 21 19 19.7 Z";

const STROKE = 4.5;

// The state of the VPN as a shield, drawn as the other apps show it: an
// outline in the color of the text, with a checkmark while connected and
// struck through otherwise. Where the slash crosses the outline, the outline
// leaves room for it.
function Shield({ on, size = 96, className = "" }: Props) {
  const mask = useId();

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 100 100"
      fill="none"
      stroke="currentColor"
      strokeWidth={STROKE}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      {on ? (
        <>
          <path d={OUTLINE} />
          <path d="M32.5 50 L46 66 L67.5 31" />
        </>
      ) : (
        <>
          <mask id={mask} maskUnits="userSpaceOnUse" x="0" y="0" width="100" height="100">
            <rect width="100" height="100" fill="white" stroke="none" />
            <path d="M9 9 L89 89" stroke="black" strokeWidth={STROKE + 8} />
          </mask>
          <path d={OUTLINE} mask={`url(#${mask})`} />
          <path d="M9 9 L89 89" />
        </>
      )}
    </svg>
  );
}

export default Shield;
