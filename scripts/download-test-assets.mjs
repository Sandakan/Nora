import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ASSETS_DIR = path.resolve(__dirname, '..', 'test', 'assets');

const TEST_AUDIO_ASSETS = [
  {
    filename: 'sample.flac',
    url: 'https://filesamples.com/samples/audio/flac/sample1.flac'
  },
  {
    filename: 'sample.mp3',
    url: 'https://filesamples.com/samples/audio/mp3/sample1.mp3'
  },
  {
    filename: 'sample.wav',
    url: 'https://filesamples.com/samples/audio/wav/sample1.wav'
  },
  {
    filename: 'sample.ogg',
    url: 'https://filesamples.com/samples/audio/ogg/sample1.ogg'
  },
  {
    filename: 'sample.m4a',
    url: 'https://filesamples.com/samples/audio/m4a/sample1.m4a'
  },
  {
    filename: 'sample.aac',
    url: 'https://filesamples.com/samples/audio/aac/sample1.aac'
  },
  {
    filename: 'sample.opus',
    url: 'https://filesamples.com/samples/audio/opus/sample1.opus'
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
    headers: {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      Accept: '*/*',
      Referer: 'https://filesamples.com/'
    }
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
