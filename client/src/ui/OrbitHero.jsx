import { useMemo } from "react";
import "./orbit.css";
import "./orbit-light.css";

const MAX_STARS = { inner: 8, middle: 10, outer: 14 };
const RING_OFFSETS = { inner: 0, middle: 24, outer: 58 };

function orbitOf(note) {
  if (note.is_pinned) return "inner";
  if (note.is_shared) return "middle";
  return "outer";
}

function toneOf(note) {
  if (note.is_locked) return "locked";
  if (note.is_pinned) return "pinned";
  if (note.is_shared) return "shared";
  return "normal";
}

// Deterministic positions: React re-renders never reshuffle the background.
const SKY = Array.from({ length: 88 }, (_, i) => ({
  x: ((i * 73 + 17) % 997) / 9.97,
  y: ((i * 137 + 41) % 991) / 9.91,
  size: 1 + (i % 5 === 0 ? 1.8 : (i % 3) * 0.45),
  delay: -((i * 7) % 31) / 4,
  speed: 3 + (i % 7) * 0.75,
  bright: i % 9 === 0,
}));

export function OrbitStarfield() {
  return (
    <div className="orbit-starry-sky" aria-hidden="true">
      {SKY.map((star, i) => (
        <i
          key={i}
          className={star.bright ? "sky-star bright" : "sky-star"}
          style={{
            left: `${star.x}%`,
            top: `${star.y}%`,
            "--sky-size": `${star.size}px`,
            "--sky-delay": `${star.delay}s`,
            "--sky-speed": `${star.speed}s`,
          }}
        />
      ))}
    </div>
  );
}

export default function OrbitHero({
  notes = [],
  launchedId = null,
  onOpen,
  disabled = false,
  offline = false,
}) {
  const rings = useMemo(() => {
    const groups = { inner: [], middle: [], outer: [] };
    for (const note of notes) groups[orbitOf(note)].push(note);
    return Object.entries(groups).map(([ring, items]) => {
      // Stable order; keep a new note visible even if a ring is full.
      const ordered = [...items].sort((a, b) =>
        String(a.id).localeCompare(String(b.id), "en", { numeric: true }),
      );
      const visible = ordered.slice(0, MAX_STARS[ring]);
      const fresh = ordered.find((note) => note.id === launchedId);
      if (fresh && !visible.some((note) => note.id === fresh.id))
        visible[visible.length - 1] = fresh;
      return {
        ring,
        stars: visible.map((note, i) => ({
          note,
          angle: RING_OFFSETS[ring] + (i * 360) / visible.length,
          tone: toneOf(note),
        })),
      };
    });
  }, [notes, launchedId]);

  const count = notes.length;
  const shown = rings.reduce((sum, ring) => sum + ring.stars.length, 0);
  return (
    <div className="orbit-hero">
      <p className="orbit-kicker">
        {count === 0
          ? "No notes in orbit yet"
          : `${count} ${count === 1 ? "note" : "notes"} in orbit`}
      </p>
      <div className="orbit-system" role="group" aria-label="Notes in orbit">
        <div className="orbit-energy" aria-hidden="true">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <span
              key={i}
              className="orbit-ray"
              style={{
                "--ray-angle": `${i * 60 + 17}deg`,
                "--ray-delay": `${-i * 1.37}s`,
              }}
            >
              <i />
            </span>
          ))}
        </div>
        {rings.map(({ ring, stars }) => (
          <div key={ring} className={`orbit-ring orbit-${ring}`}>
            {stars.map(({ note, angle, tone }) => {
              const label = note.is_locked
                ? "Locked note"
                : note.title?.trim() || "Untitled note";
              const unavailable =
                disabled ||
                (offline && (note.is_locked || note.is_shared)) ||
                !onOpen;
              const isNew = note.id === launchedId;
              return (
                <div
                  key={note.id}
                  className={`orbit-node tone-${tone}${isNew ? " orbit-launch" : ""}`}
                  style={{ "--node-angle": `${angle}deg` }}
                >
                  <span className="orbit-flight" aria-hidden="true">
                    <i />
                    <i />
                    <i />
                  </span>
                  <button
                    type="button"
                    className="orbit-note-button"
                    title={label}
                    aria-label={`Open ${label}`}
                    disabled={unavailable}
                    onClick={() => onOpen?.(note)}
                  >
                    <span className="orbit-dot" aria-hidden="true" />
                    <span className="orbit-note-title" aria-hidden="true">
                      {label}
                    </span>
                  </button>
                </div>
              );
            })}
          </div>
        ))}
        <div className="orbit-planet" aria-hidden="true" />
        <div className="orbit-planet-ring" aria-hidden="true" />
      </div>
      {shown < count && (
        <small className="orbit-overflow">
          {shown} stars shown Â· all notes in grid/list
        </small>
      )}
    </div>
  );
}
