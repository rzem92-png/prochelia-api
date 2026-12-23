const freeze = (value) => { if (value && typeof value === "object" && !Object.isFrozen(value)) { Object.freeze(value); for (const child of Object.values(value)) freeze(child); } return value; };
const ID = /^[a-z0-9][a-z0-9._-]{1,63}$/;
const TEXT = (v, max=240) => typeof v === "string" && v.trim().length > 0 && v.length <= max;
const PILLARS = new Set(["BELYBUZ_SERVICES","BELYBUZ_LIVE"]);
const MODES = new Set(["CAMERA_REAL","SCENE_2D","SCENE_2_5D","SCENE_3D"]);
const CATEGORIES = new Set(["MUSIC","COOKING","ART","EDUCATION","GAMING","DISCUSSION","BEAUTY","SERVICES"]);
const LAYERS = new Set(["background","environment","subject","foreground","lighting","overlay","tool"]);
const INTERACTIONS = new Set(["select","move","resize","toggle","open_panel"]);
const TRANSITIONS = new Set(["crossfade","spatial_reveal","depth_shift","light_sweep","instant_safe"]);
const FALLBACKS = new Set(["CAMERA_REAL","SCENE_2D","SCENE_DISABLED"]);
const RIGHTS = new Set(["VERIFIED_LICENSE","USER_OWNED","GENERATED_REVIEW_REQUIRED","PLACEHOLDER"]);
const fail = (code,path=null) => Object.freeze({ok:false,code,path});
const plain = v => { if (!v || typeof v !== "object" || Array.isArray(v)) return false; const p=Object.getPrototypeOf(v); return p===Object.prototype || p===null; };
/** Validates an untrusted AURELIA scene proposal. It does not render media, load assets or authorize publication. */
export function validateAureliaScene(scene) {
 if (!plain(scene)) return fail("INVALID_SCENE_OBJECT");
 const keys=new Set(["scene_id","title","pillar","category","version","mode","layers","interactions","transition","fallback","assets","accessibility","performance","rights_review_required"]);
 if (Object.keys(scene).some(k=>!keys.has(k))) return fail("UNKNOWN_SCENE_FIELD");
 if (!ID.test(scene.scene_id||"")) return fail("INVALID_SCENE_ID","scene_id");
 if (!TEXT(scene.title,80)) return fail("INVALID_SCENE_TITLE","title");
 if (!PILLARS.has(scene.pillar)) return fail("INVALID_PILLAR","pillar");
 if (!CATEGORIES.has(scene.category)) return fail("INVALID_CATEGORY","category");
 if (!Number.isInteger(scene.version)||scene.version<1) return fail("INVALID_VERSION","version");
 if (!MODES.has(scene.mode)) return fail("INVALID_MODE","mode");
 if (!Array.isArray(scene.layers)||scene.layers.length<2||scene.layers.length>12) return fail("INVALID_LAYERS","layers");
 const ids=new Set(); for (const l of scene.layers) { if (!plain(l)||Object.keys(l).some(k=>!["id","kind","depth","required","asset_id"].includes(k))) return fail("INVALID_LAYER","layers"); if (!ID.test(l.id||"")||ids.has(l.id)) return fail("INVALID_LAYER_ID","layers"); if (!LAYERS.has(l.kind)) return fail("INVALID_LAYER_KIND","layers"); if (!Number.isFinite(l.depth)||l.depth < -10||l.depth>10) return fail("INVALID_LAYER_DEPTH","layers"); if (typeof l.required!=="boolean") return fail("INVALID_LAYER_REQUIRED","layers"); if (l.asset_id!==undefined&&!ID.test(l.asset_id)) return fail("INVALID_ASSET_ID","layers"); ids.add(l.id); }
 if (!Array.isArray(scene.interactions)||scene.interactions.length>12||!scene.interactions.every(x=>INTERACTIONS.has(x))) return fail("INVALID_INTERACTIONS","interactions");
 if (!TRANSITIONS.has(scene.transition)) return fail("INVALID_TRANSITION","transition"); if (!FALLBACKS.has(scene.fallback)) return fail("INVALID_FALLBACK","fallback");
 if (!Array.isArray(scene.assets)||scene.assets.length>30) return fail("INVALID_ASSETS","assets");
 const aids=new Set(); for (const a of scene.assets) { if (!plain(a)||Object.keys(a).some(k=>!["asset_id","kind","rights_status","source_ref"].includes(k))) return fail("INVALID_ASSET","assets"); if (!ID.test(a.asset_id||"")||aids.has(a.asset_id)) return fail("INVALID_ASSET_ID","assets"); if (!["image","video","model_3d","texture","audio","font"].includes(a.kind)) return fail("INVALID_ASSET_KIND","assets"); if (!RIGHTS.has(a.rights_status)) return fail("INVALID_ASSET_RIGHTS_STATUS","assets"); if (a.rights_status==="VERIFIED_LICENSE"&&!TEXT(a.source_ref,200)) return fail("ASSET_PROVENANCE_REQUIRED","assets"); aids.add(a.asset_id); }
 const ac=scene.accessibility; if (!plain(ac)||Object.keys(ac).some(k=>!["reduced_motion","captions_safe_area","minimum_contrast_reviewed","keyboard_alternative"].includes(k))||["reduced_motion","captions_safe_area","minimum_contrast_reviewed","keyboard_alternative"].some(k=>typeof ac[k]!=="boolean")) return fail("INVALID_ACCESSIBILITY","accessibility");
 const p=scene.performance; if (!plain(p)||Object.keys(p).some(k=>!["target_tier","degrade_on_overload","max_layers"].includes(k))||!["ENTRY","MID","HIGH"].includes(p.target_tier)||p.degrade_on_overload!==true||!Number.isInteger(p.max_layers)||p.max_layers<scene.layers.length||p.max_layers>12) return fail("INVALID_PERFORMANCE_POLICY","performance");
 if (scene.rights_review_required!==true) return fail("RIGHTS_REVIEW_MUST_BE_REQUIRED","rights_review_required");
 return Object.freeze({ok:true,code:"SCENE_CONTRACT_VALIDATED",scene:freeze(structuredClone(scene)),publication:Object.freeze({approved:false,requires_human_review:true,rendering_implemented:false,asset_rights_verified:false})});
}