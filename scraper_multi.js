const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const {
  DOSSIER_JSON,
  pause,
  formaterNomFichier,
  sauvegarderArtiste,
  scraperBaseArtiste,
  scraperDetailsMorceau,
  scraperMorceauUnique
} = require('./utils');

const FICHIER_ENTREE = 'artistes.json';
const FREQUENCE_SAUVEGARDE = 10;

// Checks if the URL points to a specific track rather than an artist page
function estUrlMorceau(url) {
  try {
    const segments = new URL(url).pathname.split('/').filter(Boolean);
    return segments.length >= 2;
  } catch (e) {
    return false;
  }
}

async function scraperListeArtistes() {
  if (!fs.existsSync(FICHIER_ENTREE)) {
    console.error(`Error: File ${FICHIER_ENTREE} not found.`);
    return;
  }

  fs.mkdirSync(DOSSIER_JSON, { recursive: true });
  const listeArtistes = JSON.parse(fs.readFileSync(FICHIER_ENTREE, 'utf-8'));
  console.log(`${listeArtistes.length} entry(ies) loaded from ${FICHIER_ENTREE}.\n`);

  const browser = await chromium.launch({
    headless: false,
    args: ['--disable-blink-features=AutomationControlled']
  });

  const context = await browser.newContext({
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
    viewport: { width: 1280, height: 800 },
    locale: 'en-US'
  });

  await context.addInitScript(() => {
    Object.defineProperty(navigator, 'webdriver', { get: () => undefined });
  });

  const page = await context.newPage();

  try {
    for (let i = 0; i < listeArtistes.length; i++) {
      const entree = listeArtistes[i];
      const nomBase = `${formaterNomFichier(entree.artiste)}_whosampled`;
      const cheminJsonExistant = path.join(DOSSIER_JSON, `${nomBase}.json`);
      const cheminTemp = path.join(DOSSIER_JSON, `${nomBase}.tmp.json`);

      console.log(`=== [${i + 1}/${listeArtistes.length}] Entry: ${entree.artiste} ===`);

      if (fs.existsSync(cheminJsonExistant)) {
        console.log(`  [Skipped] File json/${nomBase}.json already exists.\n`);
        continue;
      }

      try {
        const urlCible = entree.url || (entree.url_base && entree.url_base.url);

        // CASE 1: Single track URL (e.g., .../Bridge-Over-Troubled-Water/covered/)
        if (estUrlMorceau(urlCible)) {
          const resultatMorceauUnique = await scraperMorceauUnique(page, urlCible, entree.artiste);
          if (resultatMorceauUnique.length > 0) {
            sauvegarderArtiste(entree.artiste, resultatMorceauUnique);
          }
        } else {
          // CASE 2: Full artist page URL
          const listeMorceauxBase = await scraperBaseArtiste(page, urlCible);
          console.log(`  -> Total unique tracks: ${listeMorceauxBase.length}\n`);

          let morceauxFinaux = [];
          const urlsDejaTraitees = new Set();

          if (fs.existsSync(cheminTemp)) {
            morceauxFinaux = JSON.parse(fs.readFileSync(cheminTemp, 'utf-8'));
            morceauxFinaux.forEach((m) => urlsDejaTraitees.add(m.url));
            console.log(`  [Resume] ${morceauxFinaux.length} track(s) already cached in ${nomBase}.tmp.json.\n`);
          }

          for (let j = 0; j < listeMorceauxBase.length; j++) {
            const morceau = listeMorceauxBase[j];

            if (urlsDejaTraitees.has(morceau.trackUrl)) {
              continue;
            }

            console.log(`  [${j + 1}/${listeMorceauxBase.length}] "${morceau.track}" (${morceau.title})`);

            try {
              const nomCache = `${entree.artiste}_${morceau.track}`;
              const detailsCovers = await scraperDetailsMorceau(page, morceau.trackUrl, nomCache);
              morceauxFinaux.push({
                track: morceau.track,
                title: morceau.title,
                album: detailsCovers.album || null,
                albumUrl: detailsCovers.albumUrl || null,
                coverImage: detailsCovers.coverImage || null,
                url: morceau.trackUrl,
                year: morceau.year || detailsCovers.yearFallback || null,
                url_cover_in: detailsCovers.url_cover_in,
                url_cover_of: detailsCovers.url_cover_of
              });
            } catch (errMorceau) {
              console.error(`     [Track error] ${morceau.track}:`, errMorceau.message);
              morceauxFinaux.push({
                track: morceau.track,
                title: morceau.title,
                album: null,
                albumUrl: null,
                coverImage: null,
                url: morceau.trackUrl,
                year: morceau.year || null,
                url_cover_in: null,
                url_cover_of: null
              });
            }

            if (morceauxFinaux.length % FREQUENCE_SAUVEGARDE === 0) {
              fs.writeFileSync(cheminTemp, JSON.stringify(morceauxFinaux, null, 2), 'utf-8');
              console.log(`  [Intermediate save] ${morceauxFinaux.length}/${listeMorceauxBase.length} tracks saved.`);
            }

            if (j < listeMorceauxBase.length - 1) {
              await pause(Math.floor(Math.random() * 2000) + 3000);
            }
          }

          if (morceauxFinaux.length > 0) {
            sauvegarderArtiste(entree.artiste, morceauxFinaux);
            if (fs.existsSync(cheminTemp)) {
              fs.unlinkSync(cheminTemp);
            }
          }
        }
      } catch (erreurArtiste) {
        console.error(`  [Error] Interruption for ${entree.artiste}:`, erreurArtiste.message);
      }

      console.log('');
      if (i < listeArtistes.length - 1) {
        await pause(Math.floor(Math.random() * 3000) + 5000);
      }
    }

    console.log('Scraping completed!');
  } finally {
    await browser.close();
  }
}

scraperListeArtistes();