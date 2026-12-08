const fs = require('fs');
const path = require('path');

const DOSSIER_JSON = path.join(__dirname, 'json');
const DOSSIER_CSV = path.join(__dirname, 'csv');
const FICHIER_CONFIG = path.join(__dirname, 'export_config.json');
const LIMITE_LIGNES_SPLIT = 500;

// Properly escapes CSV values using double quotes
function echapperCsv(valeur) {
  if (valeur === null || valeur === undefined) return '""';
  const texte = String(valeur).replace(/\r?\n|\r/g, ' ').trim();
  return `"${texte.replace(/"/g, '""')}"`;
}

// Strips WhoSampled parenthetical notes to improve matching on Deezer / Tune My Music
// e.g., "Soul Supreme (Netherlands Producer)" -> "Soul Supreme"
function nettoyerNomArtiste(artiste) {
  if (!artiste) return '';
  return artiste.replace(/\s*\([^)]*\)\s*/g, ' ').replace(/\s+/g, ' ').trim();
}

// Checks whether the track meets the maximum release year filter
function respecteAnneeMax(yearStr, yearMax) {
  if (!yearMax) return true;
  if (!yearStr) return false;
  const annee = parseInt(String(yearStr).match(/\d{4}/)?.[0], 10);
  if (isNaN(annee)) return false;
  return annee <= Number(yearMax);
}

// Normalizes the filename to accept entries with or without ".json"
function normaliserNomJson(nomFichier) {
  const propre = nomFichier.trim();
  return propre.endsWith('.json') ? propre : `${propre}.json`;
}

// Flattens and exports a single JSON file into CSV format
function convertirFichierEnCsv(nomFichierJson, yearMax = null, activerSplit = false) {
  const cheminJson = path.join(DOSSIER_JSON, nomFichierJson);

  if (!fs.existsSync(cheminJson)) {
    console.warn(`  [Skipped] File not found: json/${nomFichierJson}`);
    return;
  }

  const donnees = JSON.parse(fs.readFileSync(cheminJson, 'utf-8'));
  if (!Array.isArray(donnees)) {
    console.warn(`  [Skipped] Invalid format in: json/${nomFichierJson}`);
    return;
  }

  const lignesDonnees = [];
  const clesDejaVues = new Set();

  // Comma separator + standard headers automatically recognized by Tune My Music
  const SEPARATEUR = ',';
  const entetes = ['Track Name', 'Artist Name', 'Album Name', 'Year', 'Type'];
  const ligneEntete = entetes.map(echapperCsv).join(SEPARATEUR);

  function ajouterLigne(item, typeRelation) {
    if (!respecteAnneeMax(item.year, yearMax)) return;

    const artistePropre = nettoyerNomArtiste(item.artist);
    const titrePropre = (item.track || '').trim();

    if (!titrePropre || !artistePropre) return;

    const cleUnique = `${titrePropre}|||${artistePropre}`.toLowerCase();
    if (clesDejaVues.has(cleUnique)) return;
    clesDejaVues.add(cleUnique);

    const ligne = [
      titrePropre,
      artistePropre,
      item.album || '',
      item.year || '',
      typeRelation
    ];
    lignesDonnees.push(ligne.map(echapperCsv).join(SEPARATEUR));
  }

  // Flatten all tracks (base, cover_in, cover_of) sequentially
  for (const morceau of donnees) {
    ajouterLigne(
      {
        track: morceau.track,
        artist: morceau.title,
        album: morceau.album,
        year: morceau.year
      },
      'base'
    );

    if (Array.isArray(morceau.url_cover_in)) {
      for (const cover of morceau.url_cover_in) {
        ajouterLigne(
          {
            track: cover.titleCover,
            artist: cover.artistCover,
            album: cover.album,
            year: cover.year
          },
          'cover_in'
        );
      }
    }

    if (Array.isArray(morceau.url_cover_of)) {
      for (const cover of morceau.url_cover_of) {
        ajouterLigne(
          {
            track: cover.titleCover,
            artist: cover.artistCover,
            album: cover.album,
            year: cover.year
          },
          'cover_of'
        );
      }
    }
  }

  const nbMorceaux = lignesDonnees.length;
  const infoFiltre = yearMax ? ` (filter <= ${yearMax})` : ' (no year filter)';
  const nomBaseCsv = nomFichierJson.replace(/\.json$/i, '');

  // Split into 500-row chunks only when the split option is enabled and required
  if (activerSplit && nbMorceaux > LIMITE_LIGNES_SPLIT) {
    const nbParties = Math.ceil(nbMorceaux / LIMITE_LIGNES_SPLIT);
    for (let p = 0; p < nbParties; p++) {
      const debut = p * LIMITE_LIGNES_SPLIT;
      const fin = debut + LIMITE_LIGNES_SPLIT;
      const tranche = lignesDonnees.slice(debut, fin);

      const nomPart = `${nomBaseCsv}_part${p + 1}.csv`;
      const cheminPart = path.join(DOSSIER_CSV, nomPart);
      fs.writeFileSync(cheminPart, [ligneEntete, ...tranche].join('\n'), 'utf-8');
    }
    console.log(`  [Exported in ${nbParties} parts] csv/${nomBaseCsv}_part1..${nbParties}.csv -> ${nbMorceaux} track(s)${infoFiltre}`);
  } else {
    const nomFichierCsv = `${nomBaseCsv}.csv`;
    const cheminCsv = path.join(DOSSIER_CSV, nomFichierCsv);
    fs.writeFileSync(cheminCsv, [ligneEntete, ...lignesDonnees].join('\n'), 'utf-8');
    console.log(`  [Exported] csv/${nomFichierCsv} -> ${nbMorceaux} track(s)${infoFiltre}`);
  }
}

function executerExport() {
  if (!fs.existsSync(DOSSIER_JSON)) {
    console.error('Error: Folder json/ not found.');
    return;
  }

  fs.mkdirSync(DOSSIER_CSV, { recursive: true });

  const args = process.argv.slice(2).map((a) => a.toLowerCase());
  const modeFull = args.includes('full');
  const splitGlobal = args.includes('split');

  if (modeFull) {
    console.log(`=== FULL MODE${splitGlobal ? ' + SPLIT (500)' : ''}: Exporting all individual files ===\n`);
    const fichiers = fs.readdirSync(DOSSIER_JSON).filter(
      (f) => f.endsWith('_whosampled.json') && !f.endsWith('.tmp.json')
    );

    if (fichiers.length === 0) {
      console.log('No *_whosampled.json files found in json/.');
      return;
    }

    for (const fichier of fichiers) {
      convertirFichierEnCsv(fichier, null, splitGlobal);
    }
  } else {
    console.log(`=== SELECTIVE MODE${splitGlobal ? ' + SPLIT (500)' : ''}: Exporting from export_config.json ===\n`);
    if (!fs.existsSync(FICHIER_CONFIG)) {
      console.error('Error: File export_config.json not found.');
      console.log('Tip: Create export_config.json or run "npm run createCSV -- full".');
      return;
    }

    const listeExport = JSON.parse(fs.readFileSync(FICHIER_CONFIG, 'utf-8'));
    if (!Array.isArray(listeExport) || listeExport.length === 0) {
      console.log('File export_config.json is empty.');
      return;
    }

    for (const entree of listeExport) {
      if (!entree.file) continue;
      const nomFichier = normaliserNomJson(entree.file);
      const yearMax = entree.year_max !== undefined ? entree.year_max : null;
      // Enable split if passed via CLI OR set on this specific JSON entry
      const splitEntree = splitGlobal || Boolean(entree.split);
      convertirFichierEnCsv(nomFichier, yearMax, splitEntree);
    }
  }

  console.log('\nCSV export completed!');
}

executerExport();
