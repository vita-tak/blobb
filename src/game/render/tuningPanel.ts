import GUI from "lil-gui";
import { DEFAULT_TUNING, type Tuning } from "./tuning";

// Tuned values survive a page reload while playtesting.
const STORAGE_KEY = "blobb.tuning";

/** A panel for changing `tuning` live. Development only. Returns a function that closes it. */
export function openTuningPanel(tuning: Tuning): () => void {
  Object.assign(tuning, loadSaved());

  const gui = new GUI({ title: "Tuning (development only)" });

  const rolling = gui.addFolder("Rolling");
  rolling.add(tuning, "topSpeed", 0.5, 30, 0.1).name("Top speed (tiles/s)");
  rolling.add(tuning, "acceleration", 1, 500, 0.5).name("Acceleration");
  rolling.add(tuning, "braking", 1, 500, 0.5).name("Braking");
  rolling.add(tuning, "holdTime", 0, 0.5, 0.01).name("W hold time (s)");

  const turning = gui.addFolder("Turning");
  turning.add(tuning, "turnDuration", 0.05, 1, 0.01).name("Duration (s)");
  turning.add(tuning, "turnSoftness", 0, 1, 0.05).name("Softness");

  const camera = gui.addFolder("Camera");
  camera.add(tuning, "cameraDistance", 0, 10, 0.1).name("Distance behind");
  camera.add(tuning, "cameraHeight", 0, 10, 0.1).name("Height above");
  camera.add(tuning, "cameraLookAhead", -2, 5, 0.1).name("Look ahead");
  camera.add(tuning, "cameraFollow", 1, 40, 0.5).name("Follow tightness");

  gui.onChange(() => localStorage.setItem(STORAGE_KEY, JSON.stringify(tuning)));

  const actions = {
    copyValues() {
      void navigator.clipboard.writeText(JSON.stringify(tuning, null, 2));
    },
    reset() {
      Object.assign(tuning, DEFAULT_TUNING);
      localStorage.removeItem(STORAGE_KEY);
      for (const controller of gui.controllersRecursive()) {
        controller.updateDisplay();
      }
    },
  };
  gui.add(actions, "copyValues").name("Copy values");
  gui.add(actions, "reset").name("Reset to defaults");

  return () => gui.destroy();
}

// Only known numeric settings are taken, so an old or broken entry cannot break the game.
function loadSaved(): Partial<Tuning> {
  try {
    const saved: unknown = JSON.parse(
      localStorage.getItem(STORAGE_KEY) ?? "{}",
    );
    if (typeof saved !== "object" || saved === null) return {};
    return Object.fromEntries(
      Object.entries(saved).filter(
        ([key, value]) => key in DEFAULT_TUNING && typeof value === "number",
      ),
    );
  } catch {
    return {};
  }
}
