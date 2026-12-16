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
  // in pixels, height follows: flags are 3 by 2
  width?: number;
};

function Flag({ countryCode, width = 22 }: Props) {
  const height = Math.round((width * 2) / 3);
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
      width={width}
      height={height}
      alt=""
      draggable={false}
    />
  );
}

export default Flag;
