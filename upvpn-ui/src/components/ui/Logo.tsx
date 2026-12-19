import { CSSProperties } from "react";
import logo from "../../assets/logo.png";
import logo2x from "../../assets/logo@2x.png";
import logo3x from "../../assets/logo@3x.png";

type Props = {
  // in pixels
  size?: number;
  // the soft halo the other apps draw around the logo; it is drawn outside of
  // the logo's box and takes no room in the layout
  glow?: boolean;
  // black fills what a circle leaves of the rounded tile, as for the account
  round?: boolean;
  className?: string;
};

// The app's logo: the same image as on iOS and macOS, a white mark on a black
// rounded tile whatever the theme.
const Logo = ({ size = 88, glow = false, round = false, className = "" }: Props) => {
  const image = (
    <img
      src={logo}
      srcSet={`${logo} 1x, ${logo2x} 2x, ${logo3x} 3x`}
      width={size}
      height={size}
      alt=""
      aria-hidden="true"
      draggable={false}
      className={`logo ${round ? "logo-round" : ""} ${glow ? "" : className}`}
    />
  );

  if (!glow) {
    return image;
  }

  return (
    <span
      className={`logo-glow ${className}`}
      style={{ "--logo-size": `${size}px` } as CSSProperties}
    >
      {image}
    </span>
  );
};

export default Logo;
