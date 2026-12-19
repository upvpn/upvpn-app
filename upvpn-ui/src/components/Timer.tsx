import { useEffect, useState } from "react";
import { DateTime } from "luxon";

type Props = {
  connectedTime: DateTime;
};

const elapsed = (connectedTime: DateTime) =>
  DateTime.now().diff(connectedTime, ["days", "hours", "minutes", "seconds"]);

const twoDigits = (value: number): string =>
  Math.max(0, Math.floor(value)).toString().padStart(2, "0");

// time connected, counting up
const Timer = ({ connectedTime }: Props) => {
  const [diff, setDiff] = useState(elapsed(connectedTime));

  useEffect(() => {
    setDiff(elapsed(connectedTime));
    const interval = setInterval(() => {
      setDiff(elapsed(connectedTime));
    }, 1000);
    return () => clearInterval(interval);
  }, [connectedTime.toMillis()]);

  const parts = [diff.hours, diff.minutes, diff.seconds];
  if (diff.days > 0) {
    parts.unshift(diff.days);
  }

  return (
    <span className="tabular text-sm font-semibold text-fg-2" role="timer">
      {parts.map(twoDigits).join(":")}
    </span>
  );
};

export default Timer;
