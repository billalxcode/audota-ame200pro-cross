//! Model catalogs shared with the frontend.
//!
//! The JSON files under `src/catalogs` are the single source of truth; they
//! are embedded at compile time so the CLI needs no runtime files.

use std::collections::HashMap;
use std::sync::OnceLock;

use serde::Deserialize;

const EN_JSON: &str = include_str!("../../../src/catalogs/en.json");
const AMP_TYPES_JSON: &str = include_str!("../../../src/catalogs/AMP_TYPE_LIST.json");
const CAB_TYPES_JSON: &str = include_str!("../../../src/catalogs/CAB_TYPE.json");
const MIC_TYPES_JSON: &str = include_str!("../../../src/catalogs/MIC_TYPE.json");
const MANUAL_JSON: &str = include_str!("../../../src/catalogs/manual_tone_settings.json");
const EFFECT_LISTS: [&str; 10] = [
    include_str!("../../../src/catalogs/effect_amp_cab_list.json"),
    include_str!("../../../src/catalogs/effect_comp_list.json"),
    include_str!("../../../src/catalogs/effect_delay_list.json"),
    include_str!("../../../src/catalogs/effect_eq_list.json"),
    include_str!("../../../src/catalogs/effect_filter_list.json"),
    include_str!("../../../src/catalogs/effect_fx_list.json"),
    include_str!("../../../src/catalogs/effect_level_list.json"),
    include_str!("../../../src/catalogs/effect_ng_list.json"),
    include_str!("../../../src/catalogs/effect_od_list.json"),
    include_str!("../../../src/catalogs/effect_reverb_list.json"),
];

/// One parameter of an effect, as described by the vendor catalog.
#[derive(Debug, Clone, Deserialize)]
pub struct ParamDef {
    pub label: String,
    pub min: f32,
    pub max: f32,
    #[serde(default)]
    pub default: f32,
    #[serde(default)]
    pub unit: Option<String>,
    #[serde(rename = "enum", default)]
    pub enum_values: Option<Vec<String>>,
}

/// One effect model.
#[derive(Debug, Clone, Deserialize)]
pub struct EffectEntry {
    pub effect_index: u16,
    pub effect_name: String,
    pub effect_param_num: u8,
    pub effect_param_list: Vec<ParamDef>,
}

/// An amp model from the amp catalog.
#[derive(Debug, Clone, Deserialize)]
pub struct AmpType {
    pub name: String,
    #[serde(default)]
    pub gain: f32,
    #[serde(default)]
    pub bass: f32,
    #[serde(default)]
    pub middle: f32,
    #[serde(default)]
    pub treble: f32,
    #[serde(default)]
    pub presence: f32,
    #[serde(default)]
    pub vonlume: f32,
    #[serde(default)]
    pub cab_type: f32,
}

/// A named entry (cabinet, microphone).
#[derive(Debug, Clone, Deserialize)]
pub struct NamedType {
    pub name: String,
}

pub struct Catalog {
    names: HashMap<String, String>,
    effects: Vec<EffectEntry>,
    pub amps: Vec<AmpType>,
    pub cabs: Vec<NamedType>,
    pub mics: Vec<NamedType>,
}

impl Catalog {
    pub fn load() -> Self {
        let names: HashMap<String, String> =
            serde_json::from_str(EN_JSON).expect("en.json is valid");
        let mut effects: Vec<EffectEntry> = EFFECT_LISTS
            .iter()
            .flat_map(|raw| serde_json::from_str::<Vec<EffectEntry>>(raw).expect("effect list"))
            .collect();
        effects.sort_by_key(|effect| effect.effect_index);
        Self {
            names,
            effects,
            amps: serde_json::from_str(AMP_TYPES_JSON).expect("amp types"),
            cabs: serde_json::from_str(CAB_TYPES_JSON).expect("cab types"),
            mics: serde_json::from_str(MIC_TYPES_JSON).expect("mic types"),
        }
    }

    /// English display name for a catalog key, falling back to the key.
    pub fn label(&self, key: &str) -> String {
        self.names
            .get(key)
            .cloned()
            .unwrap_or_else(|| key.to_string())
    }

    pub fn effect(&self, index: u16) -> Option<&EffectEntry> {
        self.effects
            .iter()
            .find(|entry| entry.effect_index == index)
    }

    pub fn effect_model(&self, index: u16) -> Option<String> {
        self.effect(index)
            .map(|entry| self.label(&entry.effect_name))
    }

    /// Resolves an effect by display name, raw catalog name or numeric index.
    pub fn resolve_effect(&self, needle: &str) -> Option<&EffectEntry> {
        let query = needle.trim();
        if let Ok(index) = query.parse::<u16>()
            && let Some(entry) = self.effect(index)
        {
            return Some(entry);
        }
        let lower = query.to_lowercase();
        let normalized_query = normalize_model(query);
        let names_of = |entry: &EffectEntry| {
            let mut names = vec![
                self.label(&entry.effect_name).to_lowercase(),
                entry.effect_name.to_lowercase(),
            ];
            if let Some(based_on) = tone_based_on(entry.effect_index) {
                names.push(based_on.to_lowercase());
            }
            names
        };
        let exact = self
            .effects
            .iter()
            .find(|entry| names_of(entry).contains(&lower));
        exact.or_else(|| {
            self.effects.iter().find(|entry| {
                names_of(entry).iter().any(|name| {
                    name.contains(&lower)
                        || (!normalized_query.is_empty() && {
                            let normalized = normalize_model(name);
                            normalized.contains(&normalized_query)
                                || (normalized.len() >= 4 && normalized_query.contains(&normalized))
                        })
                })
            })
        })
    }

    /// Resolves an amp by name.
    pub fn resolve_amp(&self, needle: &str) -> Option<usize> {
        resolve_named(needle, self.amps.iter().map(|amp| amp.name.as_str()))
    }

    pub fn resolve_cab(&self, needle: &str) -> Option<usize> {
        resolve_named(needle, self.cabs.iter().map(|cab| cab.name.as_str()))
    }

    pub fn resolve_mic(&self, needle: &str) -> Option<usize> {
        resolve_named(needle, self.mics.iter().map(|mic| mic.name.as_str()))
    }
}

fn resolve_named<'a>(needle: &str, names: impl Iterator<Item = &'a str>) -> Option<usize> {
    let query = needle.trim().to_lowercase();
    let all: Vec<&str> = names.collect();
    if let Some(index) = all.iter().position(|name| name.to_lowercase() == query) {
        return Some(index);
    }
    all.iter()
        .position(|name| name.to_lowercase().contains(&query))
}

/// One row of the manual's Tone Settings tables.
#[derive(Debug, Clone, Default, Deserialize)]
pub struct ToneSetting {
    #[serde(rename = "basedOn", default)]
    pub based_on: Option<String>,
}

fn manual_effects() -> &'static HashMap<String, ToneSetting> {
    static MANUAL: OnceLock<HashMap<String, ToneSetting>> = OnceLock::new();
    MANUAL.get_or_init(|| {
        #[derive(Deserialize)]
        struct Manual {
            effects: HashMap<String, ToneSetting>,
        }
        serde_json::from_str::<Manual>(MANUAL_JSON)
            .map(|manual| manual.effects)
            .unwrap_or_default()
    })
}

/// Real-world gear an effect model is based on, from the manual.
pub fn tone_based_on(effect_index: u16) -> Option<String> {
    manual_effects()
        .get(&effect_index.to_string())
        .and_then(|tone| tone.based_on.clone())
}

/// Lowercase, punctuation-free model name without filler words, so
/// "Cry Baby Wah" matches "Dunlop Cry Baby".
fn normalize_model(name: &str) -> String {
    name.to_lowercase()
        .split(|c: char| !c.is_alphanumeric())
        .filter(|word| {
            !word.is_empty()
                && !matches!(
                    *word,
                    "wah"
                        | "pedal"
                        | "the"
                        | "model"
                        | "effect"
                        | "amp"
                        | "cab"
                        | "delay"
                        | "reverb"
                )
        })
        .collect::<Vec<_>>()
        .join(" ")
}
