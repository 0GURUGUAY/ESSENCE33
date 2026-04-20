import type { BoatState, WindState } from "@essence33/shared";

type RegattaInstrumentsProps = {
  boatState: BoatState | null;
  wind: WindState;
};

function normalizeDegrees(value: number): number {
  const normalized = value % 360;
  return normalized < 0 ? normalized + 360 : normalized;
}

function windSectorLabel(degrees: number): string {
  const sectors = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"];
  const index = Math.round(normalizeDegrees(degrees) / 22.5) % sectors.length;
  return sectors[index];
}

function toKnots(speedMetersPerSecond: number): number {
  return speedMetersPerSecond / 0.514444;
}

function smallestAngleDegrees(a: number, b: number): number {
  const diff = Math.abs(normalizeDegrees(a) - normalizeDegrees(b));
  return diff > 180 ? 360 - diff : diff;
}

function clampPercent(value: number, min: number, max: number): number {
  if (max <= min) {
    return 0;
  }

  const ratio = (value - min) / (max - min);
  return Math.max(0, Math.min(1, ratio)) * 100;
}

export function RegattaInstruments({ boatState, wind }: RegattaInstrumentsProps) {
  const boatSpeed = boatState?.speed ?? 0;
  const boatSpeedPercent = clampPercent(boatSpeed, 0, 12);
  const windSpeedKnots = wind ? toKnots(wind.speed) : 0;
  const windSpeedPercent = clampPercent(windSpeedKnots, 0, 30);
  const windDirection = wind ? Math.round(normalizeDegrees(wind.direction)) : null;
  const boatHeading = boatState ? Math.round(normalizeDegrees(boatState.heading)) : null;
  const windBoatAngle =
    windDirection != null && boatHeading != null ? Math.round(smallestAngleDegrees(windDirection, boatHeading)) : null;

  return (
    <section className="panel-card stack-gap instrument-card">
      <div className="panel-card__heading">
        <p className="label">Mode régate</p>
        <h2>Instruments tactiques</h2>
      </div>

      <div className="instrument-grid">
        <article className="instrument-gauge">
          <p className="instrument-gauge__title">Vitesse bateau</p>
          <div className="instrument-gauge__track" aria-hidden="true">
            <div className="instrument-gauge__fill" style={{ width: `${boatSpeedPercent}%` }} />
          </div>
          <div className="instrument-gauge__values">
            <strong>{boatSpeed.toFixed(1)} nd</strong>
            <small>0-12 nd</small>
          </div>
        </article>

        <article className="instrument-gauge">
          <p className="instrument-gauge__title">Vent réel</p>
          <div className="instrument-gauge__track instrument-gauge__track--wind" aria-hidden="true">
            <div className="instrument-gauge__fill instrument-gauge__fill--wind" style={{ width: `${windSpeedPercent}%` }} />
          </div>
          <div className="instrument-gauge__values">
            <strong>{wind ? `${windSpeedKnots.toFixed(1)} nd` : "--"}</strong>
            <small>{wind ? `${wind.speed.toFixed(1)} m/s` : "non chargé"}</small>
          </div>
        </article>
      </div>

      <div className="wind-rose" aria-label="Direction du vent">
        <div className="wind-rose__dial">
          <div
            className="wind-rose__speed-ring"
            style={{
              background: `conic-gradient(rgba(123, 228, 255, 0.95) 0deg ${(boatSpeedPercent * 3.6).toFixed(1)}deg, rgba(255, 255, 255, 0.12) ${(boatSpeedPercent * 3.6).toFixed(1)}deg 360deg)`,
            }}
          />
          <div className="wind-rose__ring" />
          <div className="wind-rose__axis wind-rose__axis--vertical" />
          <div className="wind-rose__axis wind-rose__axis--horizontal" />
          <div className="wind-rose__card wind-rose__card--n">N</div>
          <div className="wind-rose__card wind-rose__card--e">E</div>
          <div className="wind-rose__card wind-rose__card--s">S</div>
          <div className="wind-rose__card wind-rose__card--w">W</div>
          <div
            className="wind-rose__arrow wind-rose__arrow--wind"
            style={{ transform: `translate(-50%, -100%) rotate(${windDirection ?? 0}deg)` }}
            aria-hidden="true"
          >
            <span className="wind-rose__arrow-shaft" />
            <span className="wind-rose__arrow-head" />
          </div>
          <div
            className="wind-rose__arrow wind-rose__arrow--boat"
            style={{ transform: `translate(-50%, -100%) rotate(${boatHeading ?? 0}deg)` }}
            aria-hidden="true"
          >
            <span className="wind-rose__arrow-shaft" />
            <span className="wind-rose__arrow-head" />
          </div>
          <div className="wind-rose__speed-chip">{boatSpeed.toFixed(1)} nd</div>
          <div className="wind-rose__center" />
        </div>
        <div className="wind-rose__legend">
          <p>Direction vent</p>
          <strong>{windDirection != null ? `${windDirection}° ${windSectorLabel(windDirection)}` : "--"}</strong>
          <p>Cap bateau</p>
          <strong>{boatHeading != null ? `${boatHeading}° ${windSectorLabel(boatHeading)}` : "--"}</strong>
          <p>Angle vent / bateau</p>
          <strong>{windBoatAngle != null ? `${windBoatAngle}°` : "--"}</strong>
        </div>
      </div>
    </section>
  );
}
