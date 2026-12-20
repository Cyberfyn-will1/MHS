/* ------------------------------------------------------------------
 * Mengo Hub Construction System — public entry point
 *
 * Framework-agnostic: the engine only needs a DOM annotated with
 * data-mhs attributes. It can be mounted from React (as in this build)
 * or from a plain <script type="module"> in the Flask `public/` folder.
 *
 *   data-mhs="frame|panel|nav|text|button|icon|image|table|divider|input|chart"
 *   data-mhs-copy-from="#selector"   visually copy an existing component here
 *   data-mhs-field="title"           pair fields between source and copy
 *   data-mhs-edit='["A","B"]'        realistic backspace/retype of demo copy
 *   data-mhs-after="#selector"       wait for another element to finish
 *   data-mhs-section="Name"          navigator marks the section on arrival
 *   data-mhs-skip                    exclude text from glyph tracing
 * ------------------------------------------------------------------ */
import { layoutTextOutlines, glyphOutline } from "./glyphs.js";
export { ConstructionSystem } from "./manager.js";
export { defaultConfig, resolveConfig, loadUserSettings, saveUserSettings, prefersReducedMotion } from "./config.js";
import { ConstructionSystem } from "./manager.js";
let instance = null;
/** Create (or return) the singleton system. */
export function createConstructionSystem(config) {
    if (!instance)
        instance = new ConstructionSystem(config);
    return instance;
}
export function getConstructionSystem() {
    return instance;
}
if (typeof window !== "undefined") {
    window.__MHS = { layoutTextOutlines, glyphOutline, getConstructionSystem };
}
