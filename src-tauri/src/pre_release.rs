// Checks one published pre-release for an update. The updater's own check reads the latest full release only, which
// GitHub never points at a pre-release. The found update goes in the webview's resource table as the plugin's own
// does, so its download and install commands take it. The installer's signature is checked there, as for any update.

use serde::Serialize;
use tauri::{Manager, ResourceId, Url, Webview};
use tauri_plugin_updater::UpdaterExt;

const RELEASE_DOWNLOADS: &str = "https://github.com/Altervayne/documinter-native/releases/download";

/// What the plugin's `Update` class is built from.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FoundUpdate {
  rid: ResourceId,
  current_version: String,
  version: String,
  body: Option<String>,
  raw_json: serde_json::Value,
}

/// The manifest of the release tagged `tag`, or nothing for a tag that is not a plain version tag.
fn manifest_url(tag: &str) -> Option<Url> {
  let is_plain = !tag.is_empty() && !tag.contains("..") && tag.chars().all(|character| character.is_ascii_alphanumeric() || character == '.' || character == '-');
  if !is_plain {
    return None;
  }
  Url::parse(&format!("{RELEASE_DOWNLOADS}/{tag}/latest.json")).ok()
}

/// The update the release tagged `tag` holds, or nothing when this build is as recent.
#[tauri::command]
pub async fn check_release_update(webview: Webview, tag: String) -> Result<Option<FoundUpdate>, String> {
  let url = manifest_url(&tag).ok_or_else(|| format!("Not a release tag: {tag}"))?;
  let updater = webview
    .updater_builder()
    .endpoints(vec![url])
    .and_then(|builder| builder.build())
    .map_err(|error| error.to_string())?;
  let update = updater.check().await.map_err(|error| error.to_string())?;
  Ok(update.map(|update| FoundUpdate {
    current_version: update.current_version.clone(),
    version: update.version.clone(),
    body: update.body.clone(),
    raw_json: update.raw_json.clone(),
    rid: webview.resources_table().add(update),
  }))
}

#[cfg(test)]
#[path = "pre_release_tests.rs"]
mod tests;
