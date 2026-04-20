import type { CoursePlan } from "@essence33/shared";

type CoursePlanCardProps = {
  coursePlan: CoursePlan;
};

function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) {
    return "--";
  }

  const rounded = Math.round(seconds);
  const minutes = Math.floor(rounded / 60);
  const remainingSeconds = rounded % 60;
  return `${minutes}m ${remainingSeconds.toString().padStart(2, "0")}s`;
}

function formatDistanceMeters(distanceMeters: number | null | undefined): string {
  if (distanceMeters == null || !Number.isFinite(distanceMeters)) {
    return "--";
  }

  return `${Math.round(distanceMeters)} m`;
}

function getAngleDifficultyClass(angleDegrees: number | null | undefined): string {
  if (angleDegrees == null || !Number.isFinite(angleDegrees)) {
    return "course-plan-angle--unknown";
  }

  if (angleDegrees <= 42) {
    return "course-plan-angle--easy";
  }

  if (angleDegrees <= 48) {
    return "course-plan-angle--medium";
  }

  return "course-plan-angle--hard";
}

export function CoursePlanCard({ coursePlan }: CoursePlanCardProps) {
  return (
    <section className="panel-card stack-gap course-plan-card">
      <div className="panel-card__heading">
        <p className="label">Départ de course</p>
        <h2>Plan caps et allures</h2>
      </div>
      <p className="import-status">
        Vent pris en compte: {coursePlan?.windDirectionDegrees != null ? `${coursePlan.windDirectionDegrees.toFixed(1)}°` : "indisponible"}
      </p>
      {coursePlan ? (
        <p className="import-status">
          Angle mini polaire au près:{" "}
          <strong className={getAngleDifficultyClass(coursePlan.minimumSailableAngleDegrees)}>
            {coursePlan.minimumSailableAngleDegrees != null ? `${coursePlan.minimumSailableAngleDegrees.toFixed(1)}°` : "indisponible"}
          </strong>
        </p>
      ) : null}
      {coursePlan ? (
        <p className="import-status">
          Routage: {coursePlan.routingMode === "upwind" ? "Près" : coursePlan.routingMode === "downwind" ? "Vent arrière" : "Direct"}
          {` | Bords optimisés: ${coursePlan.optimalBords}`}
          {` | Polaire conseillée: ${coursePlan.recommendedSailConfigName ?? "indisponible"}`}
        </p>
      ) : null}
      {coursePlan ? (
        <p className="import-status">
          Distance restante jusqu'à la prochaine bouée: {formatDistanceMeters(coursePlan.remainingDistanceToNextTargetMeters)}
        </p>
      ) : null}
      {coursePlan?.legs.length ? (
        <div className="buoy-table-shell">
          <table className="buoy-table race-plan-table">
            <thead>
              <tr>
                <th>Jambe</th>
                <th>Bouée cible</th>
                <th>Cap</th>
                <th>Allure</th>
                <th>Vitesse estimée</th>
                <th>Distance jambe</th>
                <th>Distance restante</th>
                <th>Temps estimé</th>
              </tr>
            </thead>
            <tbody>
              {coursePlan.legs.map((leg) => {
                const isActive = coursePlan.activeLegNumber === leg.legNumber;

                return (
                <tr key={leg.legNumber} className={isActive ? "race-plan-table__row--active" : undefined}>
                  <td>{leg.legNumber}</td>
                  <td>{leg.targetLabel}</td>
                  <td>{leg.headingDegrees.toFixed(1)}°</td>
                  <td>{leg.pointOfSail}</td>
                  <td>{leg.estimatedSpeedKnots.toFixed(1)} nd</td>
                  <td>{formatDistanceMeters(leg.distanceMeters)}</td>
                  <td>{isActive ? formatDistanceMeters(coursePlan.remainingDistanceToNextTargetMeters) : "--"}</td>
                  <td>{formatDuration(leg.estimatedDurationSeconds)}</td>
                </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="import-status">Positionnez les bouées de parcours 1 à 3 pour générer le plan.</p>
      )}
    </section>
  );
}
