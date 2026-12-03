import churchOff from "@/assets/rdr2-church-off.jpg";
import churchOn from "@/assets/rdr2-church-on.jpg";
import stationOff from "@/assets/rdr2-station-off.jpg";
import stationOn from "@/assets/rdr2-station-on.jpg";
import streetOff from "@/assets/rdr2-street-off.jpg";
import streetOn from "@/assets/rdr2-street-on.jpg";

/** One view of Red Dead Redemption 2 in its photo mode, the camera held still: `off` is the game's
 * own picture, `on` is the same view with DLSS 5 switched on. `about` says what to look for. */
export interface Scene {
  id: string;
  name: string;
  off: string;
  on: string;
  about: string;
}

/** The three views the welcome page shows, the first one first: it is the one the page opens on.
 * Each picture is a screenshot cut to the wide shape of the picture on the page and saved as a
 * JPEG. Nothing else was done to it, so the difference is the game's and DLSS 5's, not ours.
 *
 * Red Dead Redemption 2 is a game by Rockstar Games, and its art belongs to Rockstar Games. See
 * `THIRD_PARTY_NOTICES.md`. */
export const SCENES: readonly Scene[] = [
  {
    id: "church",
    name: "Church",
    off: churchOff,
    on: churchOn,
    about:
      "The church on the hill, with a wagon and two horses in front of it and the saloon beside it. The same view twice: without DLSS 5 the horses, the wagon and the old wood look flat and soft; with DLSS 5 they have detail and colour, the branches of the bare tree stand apart, and the sky is deeper.",
  },
  {
    id: "station",
    name: "Station",
    off: stationOff,
    on: stationOn,
    about:
      "Valentine station. The same view twice: without DLSS 5 the man's face and jacket and the wooden wall look flat and soft; with DLSS 5 they have skin, leather and grain, and the mountain ridge behind has detail.",
  },
  {
    id: "street",
    name: "Main street",
    off: streetOff,
    on: streetOn,
    about:
      "The main street. The same view twice: without DLSS 5 the wagon, the horses and the wooden fronts look flat and soft; with DLSS 5 the cover of the wagon, the coats of the horses and the old wood have detail, and the sky is deeper.",
  },
];
