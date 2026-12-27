import { memo, useId } from "react";
import { seasonsFor } from "@/lib/sky-calendar";

const stars = Array.from({ length: 34 }, (_, i) => [
  (i * 37 + 3) % 103,
  (i * i * 13 + 17 * i + 6) % 59,
  i % 7 === 0 ? 1.05 : 0.54,
]);
const colors = [
  ["#342453", "#915c93", "#ffc0bb", "#5b3e73", "#211735"],
  ["#081d4c", "#146989", "#80ebce", "#145570", "#091d32"],
  ["#432343", "#b76562", "#ffc47f", "#853e46", "#301d32"],
  ["#11224e", "#3e75bb", "#cedaff", "#517db2", "#132544"],
];

const Vignette = memo(function Vignette({ season: i }: { season: number }) {
  const id = useId().replace(/[^a-z0-9]/gi, "");
  const [top, mid, edge, ridge, base] = colors[i];
  return (
    <svg viewBox="0 0 104 77" preserveAspectRatio="none" aria-hidden="true" className="vignette">
      <defs>
        <linearGradient id={id} x1=".25" y1=".1" x2=".55" y2=".93">
          <stop stopColor={top} />
          <stop offset=".54" stopColor={mid} />
          <stop offset=".9" stopColor={edge} />
        </linearGradient>
        <radialGradient id={id + "glow"}>
          <stop stopColor="white" stopOpacity=".5" />
          <stop offset="1" stopColor="white" stopOpacity="0" />
        </radialGradient>
      </defs>
      <path fill={"url(#" + id + ")"} d="M0 0h104v77H0Z" />
      {stars.map(([x, y, r], j) => (
        <circle key={j} cx={x} cy={y} r={r} fill="#fff" opacity={j % 3 === 0 ? 0.93 : 0.52} />
      ))}
      {i === 0 && (
        <g fill="#fbd7f6">
          <path d="M109 11Q76 5 57 32Q70 13 77 12Q63 15 57 13Q73 12 84 6L109 2" fill="#331631" opacity=".47" />
          {Array.from({ length: 32 }, (_, j) => (
            <ellipse
              key={j}
              cx={60 + ((j * 13) % 46)}
              cy={25 - ((j * 13) % 46) * 0.48 + 6 * Math.sin(j * 5)}
              rx={(j % 3) + 1.35}
              ry={1 + (j % 3) * 0.65}
              opacity={0.24 + (j % 6) * 0.1}
              transform={
                "rotate(" +
                j * 36 +
                " " +
                (60 + ((j * 13) % 46)) +
                " " +
                (25 - ((j * 13) % 46) * 0.48 + 6 * Math.sin(j * 5)) +
                ")"
              }
            />
          ))}
          <path d="M68 36q5 0 4-4q-4 0-4 4m23-6q4 2 5-2q-4-2-5 2m-13 13q-1 4 4 4q0-4-4-4" />
        </g>
      )}
      {i === 1 && (
        <g>
          {Array.from({ length: 45 }, (_, j) => (
            <circle
              key={j}
              cx={55 + ((j * 37) % 49)}
              cy={48 - ((j * 37) % 49) * 1.04 + Math.sin(j * 31) * 7}
              r={j % 5 === 0 ? 3.6 : 0.7}
              fill="#c4eaff"
              opacity={j % 5 === 0 ? 0.075 : 0.6}
            />
          ))}
          <path
            d="M52 25L78 9 65 31Z"
            stroke="#edffff"
            strokeWidth=".62"
            opacity=".64"
            strokeDasharray="2 2"
            fill="none"
          />
          {[
            [52, 25],
            [78, 9],
            [65, 31],
          ].map(([x, y]) => (
            <g key={x}>
              <circle cx={x} cy={y} r="6.5" fill={"url(#" + id + "glow)"} />
              <circle cx={x} cy={y} r="1.48" fill="#fff" />
            </g>
          ))}
        </g>
      )}
      {i === 2 && (
        <g>
          <circle cx="80" cy="24" r="21" fill={"url(#" + id + "glow)"} />
          <circle cx="80" cy="24" r="8.2" fill="#fff3d4" />
          <path d="M3 42Q36 35 64 40L32 41L47 43ZM69 34L99 31L104 32V35Z" fill="#ffe0b2" opacity=".35" />
        </g>
      )}
      {i === 3 && (
        <g>
          <path d="M85 8q-8 16 10 14q-10 9-16-1q-4-9 6-13" fill="#fffcef" />
          <path
            d="M59 29l-1 4l-4 1l4 1l1 4l1-4l4-1l-4-1ZM78 39l.8 2l2 .8l-2 .6l-.8 1.9l-.8-1.9l-2-.6l2-.8Z"
            fill="white"
          />
        </g>
      )}
      <path
        d={
          i === 3
            ? "M0 49L18 52L31 43L58 57L78 38L89 49L94 47L104 53V77H0Z"
            : "M0 52L14 46L34 52L45 51L62 57L77 52L86 54L99 47L104 48V77H0Z"
        }
        fill={ridge}
      />
      {i === 3 && <path d="M59 56L78 38L89 49L81 46L84 51L76 45L73 50L73 46Z" fill="#d1e9ff" opacity=".92" />}
      <path d="M0 55L14 59L26 57L40 61L54 62L78 57L95 59L104 54V77H0Z" fill={base} opacity=".68" />
      <path d="M0 59L23 65L46 63L56 66L77 63L104 56V77H0Z" fill={base} />
      {i !== 0 &&
        Array.from({ length: 7 }, (_, j) => (
          <path
            key={j}
            fill={base}
            transform={"translate(" + (69 + j * 6) + " " + (64 - j) + ") scale(" + ((j % 3) * 0.32 + 0.63) + ")"}
            d="M0-14L-2-8L-1-8L-4-2L-2-3L-5 3H5L2-3L4-2L1-8L2-8Z"
          />
        ))}
    </svg>
  );
});

type Props = {
  date: string;
  south: boolean;
  onPick: (date: string) => void;
  year?: number;
};

export default function SeasonShortcuts({ date, south, onPick, year = Number(date.slice(0, 4)) }: Props) {
  return (
    <div className="seasons" role="group" aria-label="계절별 하늘">
      {seasonsFor(year, south).map((season, index) => (
        <button
          type="button"
          key={season.name}
          aria-label={season.name + " · " + season.month + "월 15일"}
          aria-pressed={date === season.date}
          onClick={() => onPick(season.date)}
        >
          <Vignette season={index} />
          <b>{season.name}</b>
          <span>{season.month}월</span>
        </button>
      ))}
    </div>
  );
}
