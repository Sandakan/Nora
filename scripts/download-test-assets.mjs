import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ASSETS_DIR = path.resolve(__dirname, '..', 'test', 'assets');

const TEST_AUDIO_ASSETS = [
  {
    filename: 'sample.flac',
    url: 'https://thetestdata.com/assets/audio/flac/thetestdata-sample-flac-1.flac'
  },
  {
    filename: 'sample.mp3',
    url: 'https://thetestdata.com/assets/audio/mp3/thetestdata-sample-mp3-1.mp3'
  },
  {
    filename: 'sample.wav',
    url: 'https://thetestdata.com/assets/audio/wav/thetestdata-sample-wav-1.wav'
  },
  {
    filename: 'sample.ogg',
    url: 'https://thetestdata.com/assets/audio/ogg/thetestdata-sample-ogg-1.ogg'
  },
  {
    filename: 'sample.m4a',
    url: 'https://thetestdata.com/assets/audio/m4a/thetestdata-sample-m4a-1.m4a'
  },
  {
    filename: 'sample.aac',
    url: 'https://raw.githubusercontent.com/projectivetech/media-samples/master/sample.aac'
  },
  {
    filename: 'sample.opus',
    url: 'https://raw.githubusercontent.com/schreibfaul1/ESP32-audioI2S/master/additional_info/Testfiles/sample.opus'
  }
];

async function fileExists(filePath) {
  try {
    const stat = await fs.stat(filePath);
    return stat.size > 0;
  } catch {
    return false;
  }
}

async function downloadFile(url, destPath) {
  const response = await fetch(url, {
    redirect: 'follow',
    headers: { 'User-Agent': 'Nora-TestAssets/1.0' }
  });
  if (!response.ok) {
    throw new Error(`Failed to download ${url}: HTTP ${response.status} ${response.statusText}`);
  }
  const buffer = Buffer.from(await response.arrayBuffer());
  await fs.writeFile(destPath, buffer);
  return buffer.length;
}

async function main() {
  await fs.mkdir(ASSETS_DIR, { recursive: true });

  for (const asset of TEST_AUDIO_ASSETS) {
    const destPath = path.join(ASSETS_DIR, asset.filename);
    if (await fileExists(destPath)) {
      console.log(`Cached: ${asset.filename}`);
      continue;
    }

    console.log(`Downloading ${asset.filename} from ${asset.url}...`);
    const bytes = await downloadFile(asset.url, destPath);
    console.log(`Downloaded ${asset.filename} (${bytes} bytes)`);
  }
}

await main();
