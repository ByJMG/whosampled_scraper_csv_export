const fs = require('fs');
const path = require('path');

const DOSSIER_JSON = path.join(__dirname, 'json');
const FREQUENCE_SAVE_COVERS = 20;
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function formaterNomFichier(nom) {
  return nom
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

function supprimerDoublonsBase(morceaux) {
  const vus = new Set();
  return morceaux.filter((item) => {
    const cle = `${item.track.toLowerCase()}|||${item.title.toLowerCase()}`;
    if (vus.has(cle)) return false;
    vus.add(cle);
    return true;
  });
}

function sauvegarderArtiste(nomArtiste, morceauxFinaux) {
  const nomBase = `${formaterNomFichier(nomArtiste)}_whosampled`;
  const cheminJson = path.join(DOSSIER_JSON, `${nomBase}.json`);
  fs.writeFileSync(cheminJson, JSON.stringify(morceauxFinaux, null, 2), 'utf-8');
  console.log(`  [Saved] json/${nomBase}.json (${morceauxFinaux.length} tracks)`);
}

async function scraperBaseArtiste(page, urlDepart) {
  let urlCourante = urlDepart;
  let numeroPage = 1;
  const cacheBase = [];

  console.log(`  -> Step 1: Base tracklist (${urlDepart})`);

  while (urlCourante) {
    console.log(`     Page ${numeroPage}: ${urlCourante}`);
    await page.goto(urlCourante, { waitUntil: 'domcontentloaded', timeout: 45000 });

    try {
      await page.waitForSelector('.trackList > section.trackItem', { timeout: 25000 });
    } catch (e) {
      console.warn('     [Warning] Timeout exceeded. Waiting 15s...');
      await pause(15000);
      const existe = await page.$('.trackList > section.trackItem');
      if (!existe) break;
    }

    const resultatPage = await page.evaluate(() => {
      const divSampled = document.querySelector("div.media-metainfo");
      const artistNameEl = document.querySelector("h1.artistName");
      const artistName = artistNameEl ? artistNameEl.textContent.trim() : null;

      if (!divSampled || !artistName) return { items: [], nextUrl: null };

      const trackItems = document.querySelectorAll(".trackList > section.trackItem");
      const array = [];

      trackItems.forEach((item) => {
        const header = item.querySelector("header");
        if (!header) return;

        let artist = artistName;
        const trackName = header.querySelector("h3.trackName");
        if (!trackName) return;

        const lienMorceau = trackName.querySelector("a");
        if (!lienMorceau) return;

        const titleTrack = lienMorceau.textContent.trim();
        const trackUrl = lienMorceau.href;

        const yearEl = header.querySelector(".trackYear, span.year");
        let year = "";
        if (yearEl) {
          const matchAnnee = yearEl.textContent.match(/\b(19|20)\d{2}\b/);
          year = matchAnnee ? matchAnnee[0] : yearEl.textContent.replace(/[()]/g, '').trim();
        }

        if (trackName.querySelector(".trackArtistName")) {
          const trackArtistName = trackName.querySelector(".trackArtistName");
          if (trackArtistName.querySelector("strong")) {
            const firstName = trackArtistName.querySelector("strong").textContent.trim();
            const secondName = trackArtistName.querySelector("a").textContent.trim();
            artist = `${firstName} & ${secondName}`;
          } else if (trackArtistName.querySelector("a")) {
            artist = trackArtistName.querySelector("a").textContent.trim();
          }
        }

        array.push({ track: titleTrack, title: artist, trackUrl, year });
      });

      const nextButton = document.querySelector('.pagination .next a, a[rel="next"]');
      return { items: array, nextUrl: nextButton ? nextButton.href : null };
    });

    cacheBase.push(...resultatPage.items);
    console.log(`       +${resultatPage.items.length} tracks`);
    urlCourante = resultatPage.nextUrl;
    numeroPage++;

    if (urlCourante) await pause(Math.floor(Math.random() * 2000) + 4000);
  }

  return supprimerDoublonsBase(cacheBase);
}

async function scraperPageComplete(page, urlComplete) {
  let urlCourante = urlComplete;
  let pageCover = 1;
  const tousLesResultats = [];

  while (urlCourante) {
    if (pageCover > 1) console.log(`         Covers page ${pageCover}: ${urlCourante}`);
    await page.goto(urlCourante, { waitUntil: 'domcontentloaded', timeout: 45000 });

    try {
      await page.waitForSelector('table.table > tbody > tr', { timeout: 20000 });
      await page.waitForTimeout(1000);
    } catch (e) {
      await pause(15000);
      const existe = await page.$('table.table > tbody > tr');
      if (!existe) break;
    }

    const pageData = await page.evaluate(() => {
      const rows = document.querySelectorAll('table.table > tbody > tr');
      const resultats = [];

      rows.forEach((tr) => {
        const cols = tr.querySelectorAll('td');
        if (cols.length >= 4) {
          const lienEl = cols[1].querySelector('a');
          const titleCover = cols[1].textContent.trim().replace(/\s+/g, ' ');
          if (titleCover) {
            resultats.push({
              urlCover: lienEl ? lienEl.href : '',
              titleCover,
              artistCover: cols[2].textContent.trim().replace(/\s+/g, ' '),
              year: cols[3].textContent.replace(/[()]/g, '').trim()
            });
          }
        }
      });

      const nextButton = document.querySelector('.pagination .next a, a[rel="next"]');
      return { items: resultats, nextUrl: nextButton ? nextButton.href : null };
    });

    tousLesResultats.push(...pageData.items);
    urlCourante = pageData.nextUrl;
    pageCover++;

    if (urlCourante) await pause(Math.floor(Math.random() * 1500) + 2000);
  }

  return tousLesResultats.length > 0 ? tousLesResultats : null;
}

async function enrichirListeCovers(page, listeCovers, typeCover, nomCache = 'default') {
  if (!listeCovers || listeCovers.length === 0) return null;

  const cheminCacheCovers = path.join(DOSSIER_JSON, `${formaterNomFichier(nomCache)}_${typeCover}.covers.tmp.json`);
  const mapDejaEnrichis = new Map();

  if (fs.existsSync(cheminCacheCovers)) {
    const cacheExistant = JSON.parse(fs.readFileSync(cheminCacheCovers, 'utf-8'));
    cacheExistant.forEach((item) => mapDejaEnrichis.set(item.urlCover, item));
    console.log(`       [Resume covers] ${mapDejaEnrichis.size}/${listeCovers.length} cover(s) already cached.`);
  }

  console.log(`       -> Enriching ${listeCovers.length} item(s) (${typeCover})...`);
  let nouveauxTraites = 0;

  for (let k = 0; k < listeCovers.length; k++) {
    const itemCover = listeCovers[k];

    if (itemCover.urlCover && mapDejaEnrichis.has(itemCover.urlCover)) {
      Object.assign(itemCover, mapDejaEnrichis.get(itemCover.urlCover));
      continue;
    }

    if (!itemCover.urlCover) {
      itemCover.album = null;
      itemCover.albumUrl = null;
      itemCover.coverImage = null;
      continue;
    }

    try {
      await page.goto(itemCover.urlCover, { waitUntil: 'domcontentloaded', timeout: 45000 });
      await page.waitForSelector('h1', { timeout: 15000 });
      await page.waitForTimeout(1000);

      const infosCover = await page.evaluate((type) => {
        // Index 0 = left column (derived/cover track for cover_in)
        // Index 1 = right column (original track for cover_of)
        const indexCible = (type === 'cover_of') ? 1 : 0;
        const conteneurs = document.querySelectorAll('.sample-details, .track-details, .sampleTrackDetails');
        let blocCible = conteneurs[indexCible] || null;

        const imagesTracks = document.querySelectorAll('img[src*="track_images"], .trackImage img, .media-object img');
        const imgEl = imagesTracks[indexCible] || null;

        let album = null;
        let albumUrl = null;

        if (blocCible) {
          const albumEl = blocCible.querySelector('.release-name > a');
          album = albumEl ? albumEl.textContent.trim() : null;
          albumUrl = albumEl ? albumEl.href : null;
        } else {
          // Fallback: match each .release-name to its closest parent container
          const toutesReleases = document.querySelectorAll('.release-name > a');
          if (toutesReleases.length >= 2) {
            const albumEl = toutesReleases[indexCible];
            album = albumEl ? albumEl.textContent.trim() : null;
            albumUrl = albumEl ? albumEl.href : null;
          } else if (toutesReleases.length === 1 && indexCible === 0) {
            const parentText = toutesReleases[0].closest('div, section')?.textContent || '';
            const titreGauche = document.querySelector('h1')?.textContent.split('cover of')[0] || '';
            if (titreGauche && parentText.includes(titreGauche.trim().slice(0, 15))) {
              album = toutesReleases[0].textContent.trim();
              albumUrl = toutesReleases[0].href;
            }
          }
        }

        return {
          album,
          albumUrl,
          coverImage: imgEl ? imgEl.src : null
        };
      }, typeCover);

      itemCover.album = infosCover.album;
      itemCover.albumUrl = infosCover.albumUrl;
      itemCover.coverImage = infosCover.coverImage;

    } catch (err) {
      console.warn(`          [Warn] Failed to fetch cover details (${itemCover.titleCover}): ${err.message}`);
      itemCover.album = null;
      itemCover.albumUrl = null;
      itemCover.coverImage = null;
    }

    mapDejaEnrichis.set(itemCover.urlCover, { ...itemCover });
    nouveauxTraites++;

    if (nouveauxTraites % FREQUENCE_SAVE_COVERS === 0) {
      fs.writeFileSync(cheminCacheCovers, JSON.stringify(Array.from(mapDejaEnrichis.values()), null, 2), 'utf-8');
      console.log(`       [Intermediate save covers] ${mapDejaEnrichis.size}/${listeCovers.length} saved.`);
    }

    if (k < listeCovers.length - 1) {
      await pause(Math.floor(Math.random() * 1500) + 1500);
    }
  }

  if (fs.existsSync(cheminCacheCovers)) {
fs.unlinkSync(cheminCacheCovers);
}
return listeCovers;
}
async function scraperDetailsMorceau(page, trackUrl, nomCache = 'default') {
await page.goto(trackUrl, { waitUntil: 'domcontentloaded', timeout: 45000 });
try {
await page.waitForSelector('h1', { timeout: 20000 });
await page.waitForTimeout(1500);
} catch (e) {
await pause(15000);
}
const analyse = await page.evaluate(() => {
function extraireLignes(rows) {
const res = [];
rows.forEach((tr) => {
const cols = tr.querySelectorAll('td');
if (cols.length >= 4) {
const lienEl = cols[1].querySelector('a');
const titleCover = cols[1].textContent.trim().replace(/\s+/g, ' ');
if (titleCover) {
res.push({
urlCover: lienEl ? lienEl.href : '',
titleCover,
artistCover: cols[2].textContent.trim().replace(/\s+/g, ' '),
year: cols[3].textContent.replace(/[()]/g, '').trim()
});
}
}
});
return res;
}
function analyserSection(titreRecherche) {
let sectionTrouvee = null;
document.querySelectorAll('section.subsection').forEach((sec) => {
const h3 = sec.querySelector('header > h3.section-header-title');
if (h3 && h3.textContent.trim().toLowerCase().includes(titreRecherche.toLowerCase())) {
sectionTrouvee = sec;
}
});
if (!sectionTrouvee) return { statut: 'absent', donnees: null, urlComplete: null };
const rows = sectionTrouvee.querySelectorAll('table.table.tdata > tbody > tr');
const btnToutVoir = sectionTrouvee.querySelector('div.btn-wrapper.centered > a');
if ((rows.length > 3 || btnToutVoir) && btnToutVoir) {
return { statut: 'redirection', donnees: null, urlComplete: btnToutVoir.href };
}
const donnees = extraireLignes(rows);
return { statut: 'direct', donnees: donnees.length > 0 ? donnees : null, urlComplete: null };
}
const albumEl = document.querySelector('.trackReleaseDetails .release-name > a');
const album = albumEl ? albumEl.textContent.trim() : null;
const albumUrl = albumEl ? albumEl.href : null;
const imgEl = document.querySelector('.trackImage img, .trackArtwork img, .media-object img');
const ogImgEl = document.querySelector('meta[property="og:image"]');
const coverImage = imgEl ? imgEl.src : (ogImgEl ? ogImgEl.content : null);
const headerInfos = document.querySelector('.trackReleaseDetails, .trackInfo');
let yearFallback = '';
if (headerInfos) {
const matchAnnee = headerInfos.textContent.match(/\b(19|20)\d{2}\b/);
if (matchAnnee) yearFallback = matchAnnee[0];
}
return {
album,
albumUrl,
coverImage,
yearFallback,
coverOf: analyserSection('Is a cover of'),
coverIn: analyserSection('Covered in')
};
});
let resultCoverOf = analyse.coverOf.donnees;
if (analyse.coverOf.statut === 'redirection' && analyse.coverOf.urlComplete) {
console.log(`-> Opening full "Is a cover of" list...`);
await pause(2500);
resultCoverOf = await scraperPageComplete(page, analyse.coverOf.urlComplete);
}
let resultCoverIn = analyse.coverIn.donnees;
if (analyse.coverIn.statut === 'redirection' && analyse.coverIn.urlComplete) {
console.log(`-> Opening full "Covered in" list...`);
await pause(2500);
resultCoverIn = await scraperPageComplete(page, analyse.coverIn.urlComplete);
}
if (resultCoverOf && resultCoverOf.length > 0) {
await pause(1500);
resultCoverOf = await enrichirListeCovers(page, resultCoverOf, 'cover_of', nomCache);
}
if (resultCoverIn && resultCoverIn.length > 0) {
await pause(1500);
resultCoverIn = await enrichirListeCovers(page, resultCoverIn, 'cover_in', nomCache);
}
return {
album: analyse.album,
albumUrl: analyse.albumUrl,
coverImage: analyse.coverImage,
yearFallback: analyse.yearFallback,
url_cover_in: resultCoverIn,
url_cover_of: resultCoverOf
};
}
async function scraperMorceauUnique(page, urlEntree, nomArtisteFallback) {
// If user directly passes a "/covered/" URL, normalize it back to the main track URL
const urlMorceau = urlEntree.replace(/\/(covered|covers|sampled|samples)\/?$/i, '/');
console.log(`-> Single track mode: ${urlMorceau}`);
await page.goto(urlMorceau, { waitUntil: 'domcontentloaded', timeout: 45000 });
try {
await page.waitForSelector('h1', { timeout: 20000 });
await page.waitForTimeout(1000);
} catch (e) {
await pause(15000);
}
const infosBase = await page.evaluate((fallback) => {
const h1 = document.querySelector('h1');
let track = '';
let title = fallback;
if (h1) {
const texteH1 = h1.textContent.trim().replace(/\s+/g, ' ');
const indexBy = texteH1.lastIndexOf(' by ');
if (indexBy !== -1) {
track = texteH1.slice(0, indexBy).trim();
title = texteH1.slice(indexBy + 4).trim();
} else {
track = texteH1;
}
}
const headerInfos = document.querySelector('.trackReleaseDetails, .trackInfo');
let year = null;
if (headerInfos) {
const matchAnnee = headerInfos.textContent.match(/\b(19|20)\d{2}\b/);
if (matchAnnee) year = matchAnnee[0];
}
return { track, title, year };
}, nomArtisteFallback);
const nomCache = `${nomArtisteFallback}_${infosBase.track || 'track'}`;
const detailsCovers = await scraperDetailsMorceau(page, urlMorceau, nomCache);
return [
{
track: infosBase.track || nomArtisteFallback,
title: infosBase.title,
album: detailsCovers.album || null,
albumUrl: detailsCovers.albumUrl || null,
coverImage: detailsCovers.coverImage || null,
url: urlMorceau,
year: infosBase.year || detailsCovers.yearFallback || null,
url_cover_in: detailsCovers.url_cover_in,
url_cover_of: detailsCovers.url_cover_of
}
];
}
module.exports = {
DOSSIER_JSON,
pause,
formaterNomFichier,
sauvegarderArtiste,
scraperBaseArtiste,
scraperDetailsMorceau,
scraperMorceauUnique
};