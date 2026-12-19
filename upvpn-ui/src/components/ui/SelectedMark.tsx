type Props = {
  // in pixels
  size?: number;
};

// filled check: marks the card which is selected
function SelectedMark({ size = 20 }: Props) {
  return (
    <svg
      className="shrink-0"
      width={size}
      height={size}
      viewBox="0 0 20 20"
      role="img"
      aria-label="Selected"
    >
      <circle cx="10" cy="10" r="9" className="fill-ok" />
      <path
        d="M6.2 10.4l2.5 2.5 5.1-5.4"
        fill="none"
        stroke="#ffffff"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export default SelectedMark;
