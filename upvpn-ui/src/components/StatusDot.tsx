import { Location } from "../lib/types";

type Props = {
  location: Location;
};

// How soon a location connects: a server is there to connect to (warm), or
// one is first created (cold). Nothing when it is not known, as for a
// dedicated server.
function StatusDot({ location }: Props) {
  if (location.estimate === undefined) {
    return null;
  }

  const warm = location.estimate <= 10;

  return (
    <span
      className={`h-2.5 w-2.5 shrink-0 rounded-full ${
        warm ? "bg-warm" : "bg-cold"
      }`}
      title={
        warm
          ? "Connects quickly to an available server"
          : "Creates a new server and connects to it"
      }
    />
  );
}

export default StatusDot;
