# ESSENCE33

Assistant de navigation pour optimiser les départs de régate sur un Essence 33.

## MVP inclus

- Carte interactive Leaflet avec fond OpenStreetMap
- Placement de 2 bouées comité (ligne de départ) et 3 bouées de parcours
- Placement de 2 bouées d'arrivée
- Bouées déplaçables à la souris directement sur la carte
- Bateau simulé en temps réel via WebSocket
- Compte à rebours de départ
- Pré-positionnement bateau à 2 / 5 / 10 minutes du départ
- Calcul de distance à la ligne, projection cible, temps vers la ligne, delta d'avance/retard
- Code couleur de timing et visualisation de la trajectoire directe
- Données vent, pression, houle et courant via Open-Meteo
- Couche météo cartographique (flèches vent/courant)
- Instruments régate dans l'interface (vitesse bateau + vent direction/vitesse)
- Bandeau pied de page avec copyright et version de l'application
- Distances temps réel entre le bateau et chaque bouée
- Import JSON des bouées avant la course (nom de régate = nom du fichier)
- Export JSON des bouées (format directement réimportable)

## Structure

- `frontend` : interface React + Zustand + Leaflet
- `backend` : API Express + Socket.IO + moteur de simulation
- `shared` : types et logique métier partagée
- `docs` : documentation utilisateur (PDF)

## Version

- Version actuelle : `0.1.1`
- La version affichée dans l'interface (pied de page) est lue depuis `frontend/package.json`.

## Lancement

### Prérequis

- Node.js 20+
- npm 10+

### Installer

```bash
npm install
```

### Démarrer en développement

```bash
npm run dev
```

Services démarrés :

- Frontend : `http://localhost:5173`
- Backend : `http://localhost:4000`

## Variables d'environnement backend

Copier `backend/.env.example` vers `backend/.env` si vous souhaitez surcharger le port backend.

Variables disponibles :

- `PORT` : port HTTP du backend, défaut `4000`

Les données météo et marines du MVP sont récupérées automatiquement via Open-Meteo, sans clé API.

## Utilisation rapide

1. Ouvrir l'application dans le navigateur
2. Positionner `Comité A`, `Comité B` et les `Parcours 1..3`
3. Ajuster les bouées ensuite par glisser-déposer sur la carte
4. Choisir le pré-positionnement `2 / 5 / 10 minutes`, puis cliquer sur `Appliquer le pré-départ`
5. Importer un fichier JSON pour charger toutes les bouées et le nom de régate
6. Exporter un fichier JSON des bouées pour réutilisation ultérieure
7. Activer `Suivre le bateau` sur la carte uniquement si souhaité
8. Régler l'heure de départ, la vitesse et le cap
9. Laisser tourner la simulation et suivre le delta d'avance ou de retard

## Import JSON des bouées

Le fichier JSON peut contenir une racine `startLine` (ou directement les propriétés) avec ce format :

```json
{
	"startLine": {
		"committeeBoatA": { "lat": 43.5826, "lon": 7.1277 },
		"committeeBoatB": { "lat": 43.5822, "lon": 7.1312 },
		"courseBuoys": [
			{ "lat": 43.5841, "lon": 7.1342 },
			{ "lat": 43.5862, "lon": 7.1388 },
			{ "lat": 43.5791, "lon": 7.1411 }
		],
		"finishBuoys": [
			{ "lat": 43.5816, "lon": 7.1268 },
			{ "lat": 43.5813, "lon": 7.1296 }
		]
	}
}
```

- Le nom de régate est automatiquement défini à partir du nom du fichier importé.
- Un exemple est fourni dans `docs/exemple_regate.json`.
- L'export JSON produit le même format (`startLine`) et peut être réimporté sans adaptation.

## Documentation PDF

Le document de fonctionnement est disponible ici :

- `docs/ESSENCE33_Fonctionnement.pdf`

## Extensions prévues dans l'architecture

- Time-to-burn
- Laylines
- Ghost boat
- Courant marin
- Polaires du bateau
- GRIB
