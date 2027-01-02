// behavior_pack/scripts/startup.js
// Entry point. The dimension is defined by dimensions/ancient_abyss.json.
// Register custom commands during startup, then initialize the environment and gameplay modules.

import { system } from "@minecraft/server";
import { initAbyssEnvironment } from "./dimension.js";
import { registerTransitCommands, initTransit } from "./transit.js";
import { initVoidTether } from "./void_tether.js";
import { initRitual, registerRitualCommands } from "./ritual.js";
import { initAbyssalite, registerAbyssaliteCommands } from "./abyssalite.js";
import { initStrata } from "./strata.js";
import { initFog } from "./fog.js";
import { initEchoDweller, registerDwellerCommands } from "./echo_dweller.js";
import "./trade_handler.js";
import "./harmonic_pylon.js";
import { initResonantWarden } from "./resonant_warden.js";
import { initTectonicDuo } from "./tectonic_duo.js";
import { initCryoDuo } from "./cryo_duo.js";
import { initVoidDuo } from "./void_duo.js";
import { initBrokenSurvivor } from "./broken_survivor.js";
import { initHerobrine, registerHerobrineCommands } from "./herobrine.js";
import { initHerobrineWeather } from "./herobrine_weather.js";
import { initCameraSystem } from "./camera_system.js";
import { initAbyssStructures, registerStructureCommands } from "./structures/abyss_structures.js";
import { initStoryDirector, registerStoryCommands } from "./story_director.js";
import { initGuidebook, registerGuideCommands } from "./guidebook.js";
import { initPaddedTreads } from "./padded_treads.js";
import { registerGloomDoorComponent } from "./gloom_door.js";
import { initConvergence } from "./convergence.js";
import { initLivingAbyss } from "./living_abyss.js";
import { initCutscenes } from "./cutscenes.js";
import { initSovereignRealm } from "./sovereign_realm.js";
import { initHeavenLightingController } from "./heaven_lighting_controller.js";
import { initAbyssalAnchor } from "./abyssal_anchor.js";
import { initTrophyAuras } from "./trophy_auras.js";
import { initVfx, registerVfxCommands } from "./vfx.js";

// These modules register block/item event handlers or scheduled gameplay systems on import.
import "./abyssal_silt.js";
import "./sulfuric_basalt.js";
import "./gloomstone.js";
import "./resonance_cocoon.js";
import "./resonance_ward.js";
import "./void_lantern.js";
import "./hollow_receptacle.js";
import "./end_ship_injection.js";

system.beforeEvents.startup.subscribe((event) => {
  registerGloomDoorComponent(event.blockComponentRegistry);
  registerTransitCommands(event.customCommandRegistry);
  registerRitualCommands(event.customCommandRegistry);
  registerAbyssaliteCommands(event.customCommandRegistry);
  registerDwellerCommands(event.customCommandRegistry);
  registerHerobrineCommands(event.customCommandRegistry);
  registerStructureCommands(event.customCommandRegistry);
  registerStoryCommands(event.customCommandRegistry);
  registerGuideCommands(event.customCommandRegistry);
  registerVfxCommands(event.customCommandRegistry);
});

initVfx();
initAbyssEnvironment();
initTransit();
initVoidTether();
initRitual();
initAbyssalite();
initStrata();
initFog();
initEchoDweller();
initPaddedTreads();
initResonantWarden();
initTectonicDuo();
initCryoDuo();
initVoidDuo();
initBrokenSurvivor();
initHerobrine();
initHerobrineWeather();
initCameraSystem();
initAbyssStructures();
initStoryDirector();
initGuidebook();
initConvergence();
initLivingAbyss();
initCutscenes();
initSovereignRealm();
initHeavenLightingController();
initAbyssalAnchor();
initTrophyAuras();
