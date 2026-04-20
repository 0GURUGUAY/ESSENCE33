import { useEffect, useMemo, useState } from "react";
import type { BoatPolarData } from "@essence33/shared";

type PolarTabProps = {
  boatPolarData: BoatPolarData | null;
  onSailConfigChange?: (index: number) => void;
  onPolarDataUpdate?: (polarTable: Record<number, Record<number, number>>) => void;
  onFullBoatPolarDataUpdate?: (boatPolarData: BoatPolarData) => void;
  currentBoatSpeed?: number | null;
  currentWindSpeed?: number | null;
  currentTrueWindAngle?: number | null;
};

function deepCopyPolarTable(table: Record<number, Record<number, number>>): Record<number, Record<number, number>> {
  const copy: Record<number, Record<number, number>> = {};
  for (const tws in table) {
    copy[Number(tws)] = { ...table[Number(tws)] };
  }
  return copy;
}

function nearestValue(values: number[], target: number): number {
  return values.reduce((best, current) =>
    Math.abs(current - target) < Math.abs(best - target) ? current : best,
  );
}

function makeNewPolarName(existingNames: string[]): string {
  const base = "Nouvelle polaire";
  if (!existingNames.includes(base)) {
    return base;
  }

  let index = 2;
  while (existingNames.includes(`${base} ${index}`)) {
    index += 1;
  }

  return `${base} ${index}`;
}

export function PolarTab({
  boatPolarData,
  onSailConfigChange,
  onPolarDataUpdate,
  onFullBoatPolarDataUpdate,
  currentBoatSpeed,
  currentWindSpeed,
  currentTrueWindAngle,
}: PolarTabProps) {
  const [editablePolarTable, setEditablePolarTable] = useState<Record<number, Record<number, number>> | null>(null);
  const [pendingFullImport, setPendingFullImport] = useState<BoatPolarData | null>(null);
  const [editableSailName, setEditableSailName] = useState<string>("");
  const [infoMessage, setInfoMessage] = useState<string | null>(null);

  if (!boatPolarData) {
    return (
      <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: "100%", padding: "2rem" }}>
        <div style={{ textAlign: "center" }}>
          <h3>Polaire du bateau</h3>
          <p>Donnees polaires non disponibles</p>
        </div>
      </div>
    );
  }

  const activeSailConfig = boatPolarData.sailConfigs[boatPolarData.activeSailConfigIndex];
  const currentPolarTable = editablePolarTable || activeSailConfig?.polarTable || {};

  useEffect(() => {
    setEditableSailName(activeSailConfig?.name ?? "");
  }, [boatPolarData.activeSailConfigIndex, activeSailConfig?.name]);

  const gridKeys = useMemo(() => {
    const twsValues = Object.keys(currentPolarTable)
      .map(Number)
      .sort((a, b) => a - b);

    const twaValues = Array.from(
      new Set(twsValues.flatMap((tws) => Object.keys(currentPolarTable[tws] || {}).map(Number))),
    ).sort((a, b) => a - b);

    return { twsValues, twaValues };
  }, [currentPolarTable]);

  const handleCellChange = (tws: number, twa: number, value: string) => {
    const numValue = Number.parseFloat(value);
    const safeValue = Number.isFinite(numValue) ? numValue : 0;

    setEditablePolarTable((prev) => {
      const base = prev || deepCopyPolarTable(activeSailConfig.polarTable);
      return {
        ...base,
        [tws]: {
          ...base[tws],
          [twa]: safeValue,
        },
      };
    });
    setInfoMessage(null);
  };

  const handleMeasuredUpdate = () => {
    if (currentBoatSpeed == null || currentWindSpeed == null || currentTrueWindAngle == null) {
      setInfoMessage("Mesure impossible: vitesse bateau/vent indisponible.");
      return;
    }

    if (gridKeys.twsValues.length === 0 || gridKeys.twaValues.length === 0) {
      setInfoMessage("Mesure impossible: grille polaire vide.");
      return;
    }

    const targetTws = nearestValue(gridKeys.twsValues, currentWindSpeed);
    const targetTwa = nearestValue(gridKeys.twaValues, currentTrueWindAngle);

    setEditablePolarTable((prev) => {
      const base = prev || deepCopyPolarTable(activeSailConfig.polarTable);
      return {
        ...base,
        [targetTws]: {
          ...base[targetTws],
          [targetTwa]: Number(currentBoatSpeed.toFixed(2)),
        },
      };
    });

    setInfoMessage(
      `Mesure appliquee: TWS ${targetTws} kt, TWA ${targetTwa} deg, vitesse ${currentBoatSpeed.toFixed(2)} kt. Pensez a enregistrer.`,
    );
  };

  const handleSave = async () => {
    if (pendingFullImport && onFullBoatPolarDataUpdate) {
      await onFullBoatPolarDataUpdate(pendingFullImport);
      setPendingFullImport(null);
      setEditablePolarTable(null);
      setInfoMessage("Import complet enregistre.");
      return;
    }

    const normalizedName = editableSailName.trim();
    const safeName = normalizedName.length > 0 ? normalizedName : activeSailConfig.name;
    const isNameModified = safeName !== activeSailConfig.name;

    if ((editablePolarTable || isNameModified) && onFullBoatPolarDataUpdate) {
      const nextBoatPolarData: BoatPolarData = {
        sailConfigs: boatPolarData.sailConfigs.map((config, index) => {
          if (index !== boatPolarData.activeSailConfigIndex) {
            return config;
          }

          return {
            ...config,
            name: safeName,
            polarTable: editablePolarTable ?? config.polarTable,
          };
        }),
        activeSailConfigIndex: boatPolarData.activeSailConfigIndex,
      };

      await onFullBoatPolarDataUpdate(nextBoatPolarData);
      setEditablePolarTable(null);
      setEditableSailName(safeName);
      setInfoMessage("Polaire enregistree.");
      return;
    }

    if (editablePolarTable && onPolarDataUpdate) {
      await onPolarDataUpdate(editablePolarTable);
      setEditablePolarTable(null);
      setInfoMessage("Polaire enregistree.");
    }
  };

  const handleReset = () => {
    setEditablePolarTable(null);
    setPendingFullImport(null);
    setEditableSailName(activeSailConfig?.name ?? "");
    setInfoMessage(null);
  };

  const handleExport = () => {
    const exportData = {
      sailConfigs: boatPolarData.sailConfigs,
      activeSailConfigIndex: boatPolarData.activeSailConfigIndex,
      exportedAt: new Date().toISOString(),
    };

    const blob = new Blob([JSON.stringify(exportData, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `polaires_bateau_${new Date().toISOString().split("T")[0]}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleImport = () => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".json";

    input.onchange = (e) => {
      const file = (e.target as HTMLInputElement).files?.[0];
      if (!file) {
        return;
      }

      const reader = new FileReader();
      reader.onload = (event) => {
        try {
          const content = String(event.target?.result ?? "");
          const data = JSON.parse(content);

          if (Array.isArray(data.sailConfigs)) {
            const nextData: BoatPolarData = {
              sailConfigs: data.sailConfigs,
              activeSailConfigIndex: Number.isFinite(data.activeSailConfigIndex)
                ? data.activeSailConfigIndex
                : 0,
            };

            setPendingFullImport(nextData);
            setEditablePolarTable(null);
            setInfoMessage(
              `Import detecte: ${nextData.sailConfigs.length} configurations. Cliquez sur Enregistrer pour appliquer.`,
            );
            return;
          }

          if (data.polarTable && typeof data.polarTable === "object") {
            setEditablePolarTable(data.polarTable as Record<number, Record<number, number>>);
            setPendingFullImport(null);
            setInfoMessage("Import de la polaire active charge. Cliquez sur Enregistrer pour appliquer.");
            return;
          }

          setInfoMessage("Format JSON invalide: attendu sailConfigs ou polarTable.");
        } catch {
          setInfoMessage("Erreur de lecture du fichier JSON.");
        }
      };

      reader.readAsText(file);
    };

    input.click();
  };

  const handleAddPolar = async () => {
    if (!onFullBoatPolarDataUpdate) {
      return;
    }

    if (isModified && !window.confirm("Des modifications non enregistrees seront perdues. Continuer ?")) {
      return;
    }

    const existingNames = boatPolarData.sailConfigs.map((config) => config.name);
    const nextName = makeNewPolarName(existingNames);
    const nextData: BoatPolarData = {
      sailConfigs: [
        ...boatPolarData.sailConfigs,
        {
          name: nextName,
          polarTable: deepCopyPolarTable(activeSailConfig.polarTable),
        },
      ],
      activeSailConfigIndex: boatPolarData.sailConfigs.length,
    };

    await onFullBoatPolarDataUpdate(nextData);
    setEditablePolarTable(null);
    setPendingFullImport(null);
    setEditableSailName(nextName);
    setInfoMessage(`Polaire ajoutee: ${nextName}.`);
  };

  const handleDeletePolar = async () => {
    if (!onFullBoatPolarDataUpdate) {
      return;
    }

    if (boatPolarData.sailConfigs.length <= 1) {
      setInfoMessage("Suppression impossible: au moins une polaire est requise.");
      return;
    }

    const confirmDelete = window.confirm(`Supprimer la polaire \"${activeSailConfig.name}\" ?`);
    if (!confirmDelete) {
      return;
    }

    const nextSailConfigs = boatPolarData.sailConfigs.filter(
      (_config, index) => index !== boatPolarData.activeSailConfigIndex,
    );
    const nextActiveIndex = Math.min(boatPolarData.activeSailConfigIndex, nextSailConfigs.length - 1);
    const nextData: BoatPolarData = {
      sailConfigs: nextSailConfigs,
      activeSailConfigIndex: nextActiveIndex,
    };

    await onFullBoatPolarDataUpdate(nextData);
    setEditablePolarTable(null);
    setPendingFullImport(null);
    setEditableSailName(nextSailConfigs[nextActiveIndex]?.name ?? "");
    setInfoMessage("Polaire supprimee.");
  };

  const normalizedName = editableSailName.trim();
  const isNameModified =
    activeSailConfig != null &&
    normalizedName.length > 0 &&
    normalizedName !== activeSailConfig.name;
  const isModified = editablePolarTable !== null || pendingFullImport !== null || isNameModified;

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        height: "100%",
        padding: "1.5rem",
        gap: "1rem",
        backgroundColor: "#fff",
      }}
    >
      <div>
        <h2 style={{ margin: "0 0 1rem 0", fontSize: "1.5rem" }}>Polaire du bateau</h2>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "0.8rem",
            marginBottom: "1rem",
            flexWrap: "wrap",
          }}
        >
          {boatPolarData.sailConfigs.length > 1 ? (
            <label style={{ display: "flex", alignItems: "center", gap: "0.8rem" }}>
              <span style={{ fontWeight: "600", minWidth: "140px" }}>Configuration:</span>
              <select
                value={boatPolarData.activeSailConfigIndex}
                onChange={(e) => {
                  const index = Number(e.target.value);
                  setEditablePolarTable(null);
                  setPendingFullImport(null);
                  setInfoMessage(null);
                  onSailConfigChange?.(index);
                }}
                style={{
                  padding: "0.5rem 0.8rem",
                  borderRadius: "4px",
                  border: "1px solid #bbb",
                  fontSize: "0.95rem",
                  cursor: "pointer",
                }}
              >
                {boatPolarData.sailConfigs.map((config, index) => (
                  <option key={index} value={index}>
                    {config.name}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <div />
          )}

          <div style={{ display: "flex", gap: "0.8rem", flexWrap: "wrap" }}>
            <button
              onClick={handleAddPolar}
              style={{
                padding: "0.5rem 0.9rem",
                borderRadius: "4px",
                border: "1px solid #1d4ed8",
                backgroundColor: "#2563eb",
                color: "#fff",
                cursor: "pointer",
                fontSize: "0.9rem",
                fontWeight: "500",
              }}
            >
              Ajouter polaire
            </button>
            <button
              onClick={handleDeletePolar}
              style={{
                padding: "0.5rem 0.9rem",
                borderRadius: "4px",
                border: "1px solid #b91c1c",
                backgroundColor: "#ef4444",
                color: "#fff",
                cursor: "pointer",
                fontSize: "0.9rem",
                fontWeight: "500",
              }}
            >
              Supprimer polaire
            </button>
            <button
              onClick={handleExport}
              style={{
                padding: "0.5rem 0.9rem",
                borderRadius: "4px",
                border: "1px solid #666",
                backgroundColor: "#f5f5f5",
                cursor: "pointer",
                fontSize: "0.9rem",
                fontWeight: "500",
              }}
            >
              Export JSON
            </button>
            <button
              onClick={handleImport}
              style={{
                padding: "0.5rem 0.9rem",
                borderRadius: "4px",
                border: "1px solid #666",
                backgroundColor: "#f5f5f5",
                cursor: "pointer",
                fontSize: "0.9rem",
                fontWeight: "500",
              }}
            >
              Import JSON
            </button>
            <button
              onClick={handleMeasuredUpdate}
              style={{
                padding: "0.5rem 0.9rem",
                borderRadius: "4px",
                border: "1px solid #b91c1c",
                backgroundColor: "#dc2626",
                color: "#fff",
                cursor: "pointer",
                fontSize: "0.9rem",
                fontWeight: "600",
              }}
            >
              Mettre a jour depuis mesure
            </button>
          </div>
        </div>

        {activeSailConfig && (
          <div style={{ display: "flex", alignItems: "center", gap: "0.8rem", margin: "0.5rem 0 1rem 0" }}>
            <span style={{ fontWeight: 600, color: "#555" }}>Nom de la polaire:</span>
            <input
              type="text"
              value={editableSailName}
              onChange={(e) => {
                setEditableSailName(e.target.value);
                setInfoMessage(null);
              }}
              style={{
                minWidth: "280px",
                maxWidth: "420px",
                width: "100%",
                padding: "0.45rem 0.6rem",
                borderRadius: "4px",
                border: isNameModified ? "1px solid #2563eb" : "1px solid #bbb",
                fontSize: "0.95rem",
              }}
              placeholder="Nom de la configuration"
            />
          </div>
        )}

        {infoMessage ? <p style={{ margin: 0, fontSize: "0.9rem", color: "#374151" }}>{infoMessage}</p> : null}
      </div>

      {activeSailConfig && (
        <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: "1rem" }}>
          <div style={{ flex: 1, overflowY: "auto", borderRadius: "6px", border: "1px solid #ddd" }}>
            <PolarTableEditor polarTable={currentPolarTable} onCellChange={handleCellChange} isEditing={isModified} />
          </div>

          {isModified && (
            <div style={{ display: "flex", gap: "0.8rem", justifyContent: "flex-end" }}>
              <button
                onClick={handleReset}
                style={{
                  padding: "0.6rem 1.2rem",
                  borderRadius: "4px",
                  border: "1px solid #999",
                  backgroundColor: "#f5f5f5",
                  cursor: "pointer",
                  fontSize: "0.95rem",
                  fontWeight: "500",
                }}
              >
                Annuler
              </button>
              <button
                onClick={handleSave}
                style={{
                  padding: "0.6rem 1.2rem",
                  borderRadius: "4px",
                  border: "none",
                  backgroundColor: "#2563eb",
                  color: "#fff",
                  cursor: "pointer",
                  fontSize: "0.95rem",
                  fontWeight: "500",
                }}
              >
                Enregistrer
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function PolarTableEditor({
  polarTable,
  onCellChange,
  isEditing,
}: {
  polarTable: Record<number, Record<number, number>>;
  onCellChange: (tws: number, twa: number, value: string) => void;
  isEditing: boolean;
}) {
  const twsValues = Object.keys(polarTable)
    .map(Number)
    .sort((a, b) => a - b);

  if (twsValues.length === 0) {
    return <p style={{ padding: "2rem", textAlign: "center" }}>Aucune donnee de polaire disponible</p>;
  }

  const twaValues = Array.from(
    new Set(twsValues.flatMap((tws) => Object.keys(polarTable[tws] || {}).map(Number))),
  ).sort((a, b) => a - b);

  return (
    <div style={{ overflowX: "auto", overflowY: "auto", height: "100%" }}>
      <table
        style={{
          fontSize: "0.9rem",
          borderCollapse: "collapse",
          width: "100%",
          minWidth: "fit-content",
        }}
      >
        <thead style={{ position: "sticky", top: 0, backgroundColor: "#f5f5f5", zIndex: 10 }}>
          <tr style={{ borderBottom: "2px solid #999" }}>
            <th style={{ padding: "0.6rem 0.8rem", textAlign: "left", fontWeight: "700", backgroundColor: "#f0f0f0" }}>
              TWS / TWA
            </th>
            {twaValues.map((twa) => (
              <th
                key={twa}
                style={{
                  padding: "0.6rem 0.5rem",
                  textAlign: "center",
                  fontWeight: "700",
                  backgroundColor: "#f0f0f0",
                  minWidth: "60px",
                }}
              >
                {twa} deg
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {twsValues.map((tws, rowIndex) => (
            <tr key={tws} style={{ borderBottom: "1px solid #e5e5e5" }}>
              <td
                style={{
                  padding: "0.5rem 0.8rem",
                  fontWeight: "600",
                  backgroundColor: rowIndex % 2 === 0 ? "#fafafa" : "#fff",
                  position: "sticky",
                  left: 0,
                  zIndex: 5,
                }}
              >
                {tws} kt
              </td>
              {twaValues.map((twa) => {
                const value = polarTable[tws]?.[twa] ?? 0;
                return (
                  <td
                    key={`${tws}-${twa}`}
                    style={{
                      padding: "0.4rem 0.3rem",
                      textAlign: "center",
                      backgroundColor: rowIndex % 2 === 0 ? "#fafafa" : "#fff",
                      minWidth: "60px",
                    }}
                  >
                    <input
                      type="number"
                      step="0.1"
                      value={value}
                      onChange={(e) => onCellChange(tws, twa, e.target.value)}
                      style={{
                        width: "100%",
                        padding: "0.4rem",
                        border: isEditing ? "1px solid #2563eb" : "1px solid #ddd",
                        borderRadius: "3px",
                        textAlign: "center",
                        fontFamily: "monospace",
                        fontSize: "0.9rem",
                        backgroundColor: isEditing ? "#eff6ff" : "#fff",
                      }}
                    />
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
