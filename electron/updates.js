'use strict';

const REPOSITORY = 'HaserAi/Texas_Instruments_TI-nspire_CXII-T_CAS';
const RELEASES = `https://github.com/${REPOSITORY}/releases`;
const LATEST = `https://api.github.com/repos/${REPOSITORY}/releases/latest`;

function versionParts(version){
  const match = typeof version === 'string' && /^v?(\d+)\.(\d+)\.(\d+)$/.exec(version);
  const parts = match && match.slice(1).map(Number);
  if (!parts || !parts.every(Number.isSafeInteger)) throw new Error('Invalid version number.');
  return parts;
}

async function findUpdate(installed, request, platform = process.platform, arch = process.arch){
  const response = await request(LATEST, {
    headers: { Accept: 'application/vnd.github+json' },
    redirect: 'error',
    signal: AbortSignal.timeout(10000)
  });
  if (!response.ok) throw new Error(`GitHub HTTP ${response.status}`);

  const release = await response.json();
  if (!release || release.draft || release.prerelease) throw new Error('No stable release found.');
  const latest = versionParts(release.tag_name);
  const current = versionParts(installed);
  const different = latest.findIndex((part, i) => part !== current[i]);
  if (different < 0 || latest[different] < current[different]) return null;

  const version = latest.join('.');
  let suffix;
  if (platform === 'win32' && arch === 'x64') suffix = 'win-x64.exe';
  if (platform === 'darwin' && ['arm64', 'x64'].includes(arch)) suffix = `mac-${arch}.dmg`;
  const installer = suffix && `Nspire-Datei-Manager-${version}-${suffix}`;
  const hasInstaller = !!installer && Array.isArray(release.assets) && release.assets.some(asset => asset?.name === installer && asset.state === 'uploaded');
  const tag = release.tag_name;
  return {
    version,
    download: hasInstaller,
    url: hasInstaller ? `${RELEASES}/download/${tag}/${installer}` : `${RELEASES}/tag/${tag}`
  };
}

module.exports = { findUpdate };
