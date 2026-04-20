import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
function formatDuration(seconds) {
    if (!Number.isFinite(seconds) || seconds < 0) {
        return "--";
    }
    const rounded = Math.round(seconds);
    const minutes = Math.floor(rounded / 60);
    const remainingSeconds = rounded % 60;
    return `${minutes}m ${remainingSeconds.toString().padStart(2, "0")}s`;
}
function formatDistanceMeters(distanceMeters) {
    if (distanceMeters == null || !Number.isFinite(distanceMeters)) {
        return "--";
    }
    return `${Math.round(distanceMeters)} m`;
}
function getAngleDifficultyClass(angleDegrees) {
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
export function CoursePlanCard({ coursePlan }) {
    return (_jsxs("section", { className: "panel-card stack-gap course-plan-card", children: [_jsxs("div", { className: "panel-card__heading", children: [_jsx("p", { className: "label", children: "D\u00E9part de course" }), _jsx("h2", { children: "Plan caps et allures" })] }), _jsxs("p", { className: "import-status", children: ["Vent pris en compte: ", coursePlan?.windDirectionDegrees != null ? `${coursePlan.windDirectionDegrees.toFixed(1)}°` : "indisponible"] }), coursePlan ? (_jsxs("p", { className: "import-status", children: ["Angle mini polaire au pr\u00E8s:", " ", _jsx("strong", { className: getAngleDifficultyClass(coursePlan.minimumSailableAngleDegrees), children: coursePlan.minimumSailableAngleDegrees != null ? `${coursePlan.minimumSailableAngleDegrees.toFixed(1)}°` : "indisponible" })] })) : null, coursePlan ? (_jsxs("p", { className: "import-status", children: ["Routage: ", coursePlan.routingMode === "upwind" ? "Près" : coursePlan.routingMode === "downwind" ? "Vent arrière" : "Direct", ` | Bords optimisés: ${coursePlan.optimalBords}`, ` | Polaire conseillée: ${coursePlan.recommendedSailConfigName ?? "indisponible"}`] })) : null, coursePlan ? (_jsxs("p", { className: "import-status", children: ["Distance restante jusqu'\u00E0 la prochaine bou\u00E9e: ", formatDistanceMeters(coursePlan.remainingDistanceToNextTargetMeters)] })) : null, coursePlan?.legs.length ? (_jsx("div", { className: "buoy-table-shell", children: _jsxs("table", { className: "buoy-table race-plan-table", children: [_jsx("thead", { children: _jsxs("tr", { children: [_jsx("th", { children: "Jambe" }), _jsx("th", { children: "Bou\u00E9e cible" }), _jsx("th", { children: "Cap" }), _jsx("th", { children: "Allure" }), _jsx("th", { children: "Vitesse estim\u00E9e" }), _jsx("th", { children: "Distance jambe" }), _jsx("th", { children: "Distance restante" }), _jsx("th", { children: "Temps estim\u00E9" })] }) }), _jsx("tbody", { children: coursePlan.legs.map((leg) => {
                                const isActive = coursePlan.activeLegNumber === leg.legNumber;
                                return (_jsxs("tr", { className: isActive ? "race-plan-table__row--active" : undefined, children: [_jsx("td", { children: leg.legNumber }), _jsx("td", { children: leg.targetLabel }), _jsxs("td", { children: [leg.headingDegrees.toFixed(1), "\u00B0"] }), _jsx("td", { children: leg.pointOfSail }), _jsxs("td", { children: [leg.estimatedSpeedKnots.toFixed(1), " nd"] }), _jsx("td", { children: formatDistanceMeters(leg.distanceMeters) }), _jsx("td", { children: isActive ? formatDistanceMeters(coursePlan.remainingDistanceToNextTargetMeters) : "--" }), _jsx("td", { children: formatDuration(leg.estimatedDurationSeconds) })] }, leg.legNumber));
                            }) })] }) })) : (_jsx("p", { className: "import-status", children: "Positionnez les bou\u00E9es de parcours 1 \u00E0 3 pour g\u00E9n\u00E9rer le plan." }))] }));
}
