import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ASSETS_DIR = path.resolve(__dirname, '..', 'test', 'assets');

const RELEASE_BASE_URL = 'https://github.com/Sandakan/Nora/releases/download/test-assets-v1';
const MAX_DOWNLOAD_ATTEMPTS = 3;
const RETRY_DELAY_MS = 1000;

const TEST_AUDIO_ASSETS = [
  {
    filename: 'sample.flac',
    url: `${RELEASE_BASE_URL}/sample.flac`,
    sha256: '9464208a7c8f67bf19eded4f0d7fa2cb11d7ad9199bdf55657e069800ea061c1'
  },
  {
    filename: 'sample.mp3',
    url: `${RELEASE_BASE_URL}/sample.mp3`,
    sha256: 'fb46084b93b73b171aac0120e1bbb4bd50f902a3fab699e2b9d476f71c9dc3a6'
  },
  {
    filename: 'sample.wav',
    url: `${RELEASE_BASE_URL}/sample.wav`,
    sha256: '0fd65d110825e51e0ceb4db3b9ecd59fd594c157b511e58c2b481ffedebefc58'
  },
  {
    filename: 'sample.ogg',
    url: `${RELEASE_BASE_URL}/sample.ogg`,
    sha256: '9e84e4290a0ba8bb322d237d3618725b062f44d79b6e157f9626b98221958472'
  },
  {
    filename: 'sample.m4a',
    url: `${RELEASE_BASE_URL}/sample.m4a`,
    sha256: 'f3290797cd055bc7417a4736e09b509abc9ba08d3558f1c48d9d348711512ec0'
  },
  {
    filename: 'sample.aac',
    url: `${RELEASE_BASE_URL}/sample.aac`,
    sha256: '298ef22b35ef24660629e86cfe50babbc6c4a10cfdca34b9d2634780456ce48b'
  },
  {
    filename: 'sample.opus',
    url: `${RELEASE_BASE_URL}/sample.opus`,
    sha256: 'de44bf1f653b76a8e8fedcd733be5ee15fbe4b46b37d9b1a7926d1a2cec79a48'
  }
];

function computeSha256(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

async function isCachedWithValidHash(filePath, expectedSha256) {
  try {
    const buffer = await fs.readFile(filePath);
    return buffer.length > 0 && computeSha256(buffer) === expectedSha256;
  } catch {
    return false;
  }
}

async function downloadFile(url, destPath, expectedSha256) {
  let lastError;

  for (let attempt = 1; attempt <= MAX_DOWNLOAD_ATTEMPTS; attempt += 1) {
    try {
      const response = await fetch(url, {
        redirect: 'follow',
        headers: { 'User-Agent': 'Nora-TestAssets/1.0' }
      });
      if (!response.ok) {
        throw new Error(
          `Failed to download ${url}: HTTP ${response.status} ${response.statusText}`
        );
      }
      const buffer = Buffer.from(await response.arrayBuffer());
      const actualSha256 = computeSha256(buffer);
      if (actualSha256 !== expectedSha256) {
        throw new Error(
          `SHA-256 mismatch for ${url}: expected ${expectedSha256}, got ${actualSha256}`
        );
      }
      await fs.writeFile(destPath, buffer);
      return buffer.length;
    } catch (error) {
      lastError = error;
      if (attempt < MAX_DOWNLOAD_ATTEMPTS) {
        console.warn(
          `Attempt ${attempt}/${MAX_DOWNLOAD_ATTEMPTS} failed for ${url}, retrying...`,
          error instanceof Error ? error.message : error
        );
        await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS * attempt));
      }
    }
  }

  throw lastError;
}

async function main() {
  await fs.mkdir(ASSETS_DIR, { recursive: true });

  for (const asset of TEST_AUDIO_ASSETS) {
    const destPath = path.join(ASSETS_DIR, asset.filename);
    if (await isCachedWithValidHash(destPath, asset.sha256)) {
      console.log(`Cached: ${asset.filename}`);
      continue;
    }

    console.log(`Downloading ${asset.filename} from ${asset.url}...`);
    const bytes = await downloadFile(asset.url, destPath, asset.sha256);
    console.log(`Downloaded ${asset.filename} (${bytes} bytes)`);
  }
}

await main();
