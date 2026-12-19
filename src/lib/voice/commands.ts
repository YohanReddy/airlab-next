import { actions, respond } from "../actions";
import { useApp } from "../store";
import { speak, stopListening } from "./speech";

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
const has = (t: string, re: RegExp) => re.test(t);

const HELP =
  "Pinch to press or pick a part. Pinch and move to spin, and let go mid-swing to send it coasting. Pinch a part, hold a beat, then move to pull it out. " +
  "Make a fist to grab the hologram and move it, pull it closer, or throw it sideways for the next model. Pinch or grab with both hands to stretch and twist. " +
  "Pull two open palms apart to separate it. Show me your palm for the menu. Or just tell me what you want.";

/** Turn a spoken sentence into an action. Anything it doesn't recognise goes to the tutor. */
export function handleSpeech(raw: string, requireWake = false) {
  let t = norm(raw);
  const wakeRe = /^(hey |ok |okay )?(air ?lab|arc|a r c|ark|jarvis|friday|edith|edit)\b/;
  if (requireWake) {
    if (!wakeRe.test(t)) return;
    t = t.replace(wakeRe, "").trim();
  } else t = t.replace(wakeRe, "").trim();
  const s = useApp.getState();
  s.say("you", raw);
  if (!t) return respond("Yes?");

  if (has(t, /\b(stop listening|mute|go to sleep)\b/)) { stopListening(); return; }
  if (has(t, /\b(stop|quiet|silence|shut up|enough)\b/) && !has(t, /\bstop (spinning|rotating|quiz)\b/)) return actions.hush();
  if (has(t, /\b(help|what can (i|you) do|gestures|how do i)\b/)) { s.set({ guide: true }); return respond(HELP); }

  if (has(t, /\b(explode|pull apart|separate|take apart|disassemble|break (it )?down)\b/)) { actions.explode(1); return speak("Separating."); }
  if (has(t, /\b(assemble|put (it )?back|combine|collapse|reassemble|put together)\b/)) { actions.explode(0); return speak("Reassembling."); }
  if (has(t, /\b(cut ?away|cross section|x ray|slice|open (it )?up)\b/)) { actions.cutaway(true); return speak("Cutaway on."); }
  if (has(t, /\b(close (it )?up|solid|normal view|cutaway off)\b/)) { actions.cutaway(false); return speak("Cutaway off."); }
  if (has(t, /\b(hide|remove|turn off) (the )?labels?\b/)) { actions.labels(false); return speak("Labels hidden."); }
  if (has(t, /\b(show|turn on|add) (the )?labels?\b/)) { actions.labels(true); return speak("Labels on."); }
  // ---- archive ----
  const find = t.match(/\b(?:find|search(?: for)?|look for|look up|get me|download)\s+(?:me\s+)?(?:a |an |the |some )?(.+)$/);
  if (find) { s.set({ libraryQuery: find[1].replace(/\b(model|models|in the archive|please)\b/g, "").trim(), libraryOpen: true }); return speak(`Searching the archive for ${find[1]}.`); }
  if (has(t, /\b(open|show|close|hide)\b.*\b(archive|library|catalog|catalogue|models)\b/)) {
    const close = has(t, /\b(close|hide)\b/);
    actions.library(!close);
    if (!close) s.set({ libraryQuery: "" });
    return speak(close ? "Archive closed." : "Archive open.");
  }

  if (has(t, /\b(isolate|only this|just this|focus on (this|it|that))\b/)) { const p = actions.partFromText(t); if (p) actions.selectPart(p.id, false); return actions.isolate(true); }
  if (has(t, /\b(show (all|everything)|unisolate|all parts)\b/)) return actions.isolate(false);
  if (has(t, /\b(neural|natural) voice\b/)) { import("./neural").then((m) => m.toggleNeural(!has(t, /\b(off|disable|stop)\b/))); return; }
  if (has(t, /\b(camera|webcam|hands?|hand tracking) on\b|\b(start|enable) (the )?(camera|hand tracking|hands)\b/)) { actions.camera(true); return speak("Hand tracking online."); }

  if (has(t, /\b(reset|start over|clear)\b/)) { actions.reset(); return speak("Reset."); }
  if (has(t, /\bzoom in|closer|bigger|enlarge\b/)) { actions.zoom(1.35); return; }
  if (has(t, /\bzoom out|farther|further|smaller|back up\b/)) { actions.zoom(0.74); return; }
  if (has(t, /\b(stop spinning|stop rotating|hold still)\b/)) { actions.autoSpin(false); return; }
  if (has(t, /\b(spin|auto rotate|rotate it|turn it)\b/) && !has(t, /\b(left|right)\b/)) { actions.autoSpin(true); return; }
  if (has(t, /\brotate left|turn left|spin left\b/)) return actions.spin(-1);
  if (has(t, /\brotate right|turn right|spin right\b/)) return actions.spin(1);
  if (has(t, /\b(next|forward)\b/) && has(t, /\b(model|one|slide|page)?\b/)) return actions.next(1);
  if (has(t, /\b(previous|go back|last one|back)\b/)) return actions.next(-1);
  if (has(t, /\b(quiz|test) me|\bquiz\b/)) return actions.mode("quiz");
  if (has(t, /\b(write|draw|annotate|pen) ?(mode)?\b/)) return actions.mode("write");
  if (has(t, /\b(explore|normal|stop quiz|exit)\b/)) return actions.mode("explore");
  if (has(t, /\b(camera|webcam) off\b/)) { s.set({ camera: "off" }); return; }
  if (has(t, /\b(holographic|augmented|ar|passthrough|in my room)\b/)) { actions.passthrough(); return speak(useApp.getState().arMode ? "Passthrough on." : "Passthrough off."); }
  if (has(t, /\bwhat (is|are) (this|that|these)|\bexplain (this|that|it)|\btell me (more )?about (this|that|it)\b/)) return actions.explainSelected();

  // Open a different model by name.
  const wantsModel = has(t, /\b(show|open|load|switch to|go to|bring up|display)\b/);
  if (wantsModel) {
    const idx = s.models.findIndex((m) => norm(m.name).split(" ").every((w) => t.includes(w.replace(/s$/, ""))) || t.includes(norm(m.name)));
    if (idx >= 0) return actions.openModel(idx);
    // Not loaded yet: look it up in the archive.
    const what = t.replace(/\b(show|open|load|switch to|go to|bring up|display|me|a|an|the|model|of)\b/g, " ").replace(/\s+/g, " ").trim();
    if (what && !actions.partFromText(t)) { s.set({ libraryQuery: what, libraryOpen: true }); return speak(`Here is what the archive has on ${what}.`); }
  }
  // Select a part by name.
  const part = actions.partFromText(t);
  if (part && has(t, /\b(select|show|highlight|point|where|find|this is|that is|it is|the|is it)\b/) && !has(t, /\b(what|why|how|explain|tell|does|do)\b/)) {
    return actions.selectPart(part.id);
  }
  // Everything else is a question.
  actions.tutor(t);
}
