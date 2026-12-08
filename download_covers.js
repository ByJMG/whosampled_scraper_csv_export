const fs = require('fs');
const path = require('path');

const DOSSIER_JSON = path.join(__dirname, 'json');
const DOSSIER_IMAGES = path.join(__dirname, 'images');

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Extracts the original filename from the URL (e.g., mr3_20081224_23924262221.jpg)
function extraireNomImageDepuisUrl(imageUrl) {
  try {
    const urlObj = new URL(imageUrl);
    return path.basename(urlObj.pathname);
  } catch (e) {
    return null;
  }
}

// Downloads an image if it does not already exist locally
async function telechargerImage(imageUrl) {
  if (!imageUrl) return null;

  const nomFichier = extraireNomImageDepuisUrl(imageUrl);
  if (!nomFichier) return null;

  const cheminLocal = path.join(DOSSIER_IMAGES, nomFichier);
  const cheminRelatifJson = `images/${nomFichier}`;

  // Avoids re-downloading an existing cover (e.g., same album across multiple tracks)
  if (fs.existsSync(cheminLocal)) {
    return cheminRelatifJson;
  }

  try {
    const reponse = await fetch(imageUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        'Referer': 'https://whosampled.com'
      }
    });

    if (!reponse.ok) {
      throw new Error(`HTTP ${reponse.status}`);
    }

    const buffer = Buffer.from(await reponse.arrayBuffer());
    fs.writeFileSync(cheminLocal, buffer);
    console.log(`  [Downloaded] ${cheminRelatifJson}`);

    await pause(200); // Short courtesy delay (0.2s)
    return cheminRelatifJson;
  } catch (err) {
    console.warn(`  [Image error] ${imageUrl}: ${err.message}`);
    return null;
  }
}

async function traiterTousLesJson() {
  if (!fs.existsSync(DOSSIER_JSON)) {
    console.error('Error: Folder json/ not found.');
    return;
  }

  fs.mkdirSync(DOSSIER_IMAGES, { recursive: true });

  // Lists only finalized JSON files (ignores .tmp.json)
  const fichiersJson = fs.readdirSync(DOSSIER_JSON).filter(
    (f) => f.endsWith('_whosampled.json') && !f.endsWith('.tmp.json')
  );

  console.log(`${fichiersJson.length} JSON file(s) found.\n`);

  for (const fichier of fichiersJson) {
    const cheminJson = path.join(DOSSIER_JSON, fichier);
    console.log(`=== Processing ${fichier} ===`);

    const morceaux = JSON.parse(fs.readFileSync(cheminJson, 'utf-8'));
    let modifications = false;

    for (const morceau of morceaux) {
      // 1. Main track cover art
      if (morceau.coverImage) {
        const localPath = await telechargerImage(morceau.coverImage);
        if (localPath && morceau.localCoverImage !== localPath) {
          morceau.localCoverImage = localPath;
          modifications = true;
        }
      } else if (morceau.localCoverImage === undefined) {
        morceau.localCoverImage = null;
        modifications = true;
      }

      // 2. Cover art inside url_cover_in
      if (Array.isArray(morceau.url_cover_in)) {
        for (const cover of morceau.url_cover_in) {
          if (cover.coverImage) {
            const localPath = await telechargerImage(cover.coverImage);
            if (localPath && cover.localCoverImage !== localPath) {
              cover.localCoverImage = localPath;
              modifications = true;
            }
          } else if (cover.localCoverImage === undefined) {
            cover.localCoverImage = null;
            modifications = true;
          }
        }
      }

      // 3. Cover art inside url_cover_of
      if (Array.isArray(morceau.url_cover_of)) {
        for (const cover of morceau.url_cover_of) {
          if (cover.coverImage) {
            const localPath = await telechargerImage(cover.coverImage);
            if (localPath && cover.localCoverImage !== localPath) {
              cover.localCoverImage = localPath;
              modifications = true;
            }
          } else if (cover.localCoverImage === undefined) {
            cover.localCoverImage = null;
            modifications = true;
          }
        }
      }
    }

    // Updates the JSON file with local image paths
    if (modifications) {
      fs.writeFileSync(cheminJson, JSON.stringify(morceaux, null, 2), 'utf-8');
      console.log(`  [JSON updated] ${fichier}\n`);
    } else {
      console.log(`  [No changes] All images were already up to date.\n`);
    }
  }

  console.log('Cover art download completed!');
}

traiterTousLesJson();
