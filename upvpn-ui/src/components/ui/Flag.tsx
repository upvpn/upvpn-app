// Flags are part of the app: none is fetched when it is shown, which would
// fail while a VPN session is being set up or ended.
const urls = import.meta.glob<string>(
  "../../../node_modules/country-flag-icons/3x2/*.svg",
  { eager: true, query: "?url", import: "default" }
);

const urlOfCountry = new Map<string, string>(
  Object.entries(urls).map(([path, url]) => [
    path.slice(path.lastIndexOf("/") + 1, -".svg".length),
    url,
  ])
);

type Props = {
  countryCode: string;
  // in pixels and even, width follows: flags are 3 by 2
  height?: number;
};

// The box of a flag is 3 by 2 in whole pixels, set by style and not left to
// the image: WebKit draws an SVG image in a box of whole pixels, so in one a
// fraction of a pixel too flat (15 by 22, or the "height: auto" that Tailwind
// gives an image) the flag is drawn narrower than its box, with a margin on
// each side.
function Flag({ countryCode, height = 16 }: Props) {
  const width = (height * 3) / 2;
  const url = urlOfCountry.get(countryCode.toUpperCase());

  if (url === undefined) {
    // a country without a flag here keeps the place of one
    return (
      <span className="flag bg-track inline-block" style={{ width, height }} />
    );
  }

  return (
    <img
      className="flag"
      src={url}
      style={{ width, height }}
      alt=""
      draggable={false}
    />
  );
}

export default Flag;
