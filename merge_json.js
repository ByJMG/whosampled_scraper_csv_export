const fs = require('fs');
const path = require('path');

const DOSSIER_JSON = path.join(__dirname, 'json');
const FICHIER_SORTIE = path.join(DOSSIER_JSON, 'catalogue_global.json');

function fusionnerTousLesJson() {
  if (!fs.existsSync(DOSSIER_JSON)) {
    console.error('Error: Folder json/ not found.');
    return;
  }

  // Reads only finalized individual files (ignores .tmp.json and the global catalog itself)
  const fichiers = fs.readdirSync(DOSSIER_JSON).filter(
    (f) => f.endsWith('_whosampled.json') && !f.endsWith('.tmp.json')
  );

  if (fichiers.length === 0) {
    console.log('No *_whosampled.json files found to merge.');
    return;
  }

  console.log(`${fichiers.length} individual file(s) found in json/.\n`);

  const catalogueGlobal = [];
  const urlsDejaVues = new Set();
  let doublonsIgnores = 0;

  for (const fichier of fichiers) {
    const cheminFichier = path.join(DOSSIER_JSON, fichier);

    try {
      const contenu = JSON.parse(fs.readFileSync(cheminFichier, 'utf-8'));

      if (!Array.isArray(contenu)) {
        console.warn(`  [Skipped] ${fichier} does not contain a valid array.`);
        continue;
      }

      let ajoutsFichier = 0;

      for (const morceau of contenu) {
        // Deduplicates by track URL (useful if a track was scraped in both artist mode and single track mode)
        const cleUnique = morceau.url || `${morceau.track}|||${morceau.title}`;

        if (urlsDejaVues.has(cleUnique)) {
          doublonsIgnores++;
          continue;
        }

        urlsDejaVues.add(cleUnique);
        catalogueGlobal.push(morceau);
        ajoutsFichier++;
      }

      console.log(`  + ${fichier}: ${ajoutsFichier} track(s) added`);
    } catch (err) {
      console.error(`  [Read error] ${fichier}: ${err.message}`);
    }
  }

  // Alphabetical sorting by artist then by track title
  catalogueGlobal.sort((a, b) => {
    const compArtiste = (a.title || '').localeCompare(b.title || '', 'en', { sensitivity: 'base' });
    if (compArtiste !== 0) return compArtiste;
    return (a.track || '').localeCompare(b.track || '', 'en', { sensitivity: 'base' });
  });

  fs.writeFileSync(FICHIER_SORTIE, JSON.stringify(catalogueGlobal, null, 2), 'utf-8');

  console.log('\n=== MERGE COMPLETED ===');
  console.log(`Individual files preserved: ${fichiers.length}`);
  console.log(`Duplicates skipped: ${doublonsIgnores}`);
  console.log(`Total unique tracks in json/catalogue_global.json: ${catalogueGlobal.length}`);
}

fusionnerTousLesJson();
