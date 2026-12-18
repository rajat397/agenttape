// agenttape preview: actions files can target a deployed preview or a local
// server with {{PREVIEW_URL}} instead of a hard-coded address.
const PLACEHOLDER = /\{\{PREVIEW_URL\}\}/g;

export function substitutePreview(json, previewUrl) {
  if (!previewUrl) {
    if (json.includes('{{PREVIEW_URL}}'))
      throw new Error('the actions file uses {{PREVIEW_URL}} but no preview URL was given');
    return json;
  }
  return json.replace(PLACEHOLDER, previewUrl);
}
