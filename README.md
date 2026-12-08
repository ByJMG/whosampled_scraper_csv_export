# WhoSampled Scraper & Deezer Export (Tune My Music)

An automated Node.js and Playwright tool designed to extract discographies, covers (`Covered in`), original tracks (`Is a cover of`), albums, and cover art from WhoSampled, and export them into CSV files ready for **Tune My Music / Deezer**.

## Project Structure

```text
scraper-whosampled/
├── artistes.json          # List of artists or single tracks to scrape
├── export_config.json     # File list and filters for selective CSV export
├── package.json           # Project commands and dependencies
├── scraper_multi.js       # Main scraping script
├── utils.js               # Extraction, pagination, and caching functions
├── download_covers.js     # Local cover art downloader
├── merge_json.js          # Merges all individual JSONs into a global catalog
├── export_csv.js          # Generates CSV files formatted for Tune My Music
├── json/                  # Individual JSON files per artist/track + catalogue_global.json
├── images/                # Locally downloaded cover art
└── csv/                   # Ready-to-import CSV files for Tune My Music
```

## Input File Configuration

### 1. `artistes.json` (Scraping Source)

This file accepts **two types of URLs** within the same array:

* **A full artist page** (e.g., `https://whosampled.com`).
* **A single track page or its `/covered/` page** (e.g., `https://whosampled.com`).

```json
[
  {
    "artiste": "Cortex",
    "url": "https://whosampled.com"
  },
  {
    "artiste": "Feeling Good - Nina Simone",
    "url": "https://whosampled.com"
  }
]
```

### 2. `export_config.json` (Selective CSV Export)

Allows you to select specific JSON files to convert to CSV and apply custom filters:

* **`file`**: Filename inside `json/` (with or without the `.json` extension).
* **`year_max`**: Maximum release year included (e.g., `1990`), or `null` to keep all years.
* **`split`** *(optional)*: `true` to split into chunks of 500 tracks, or `false` (default).

```json
[
  {
    "file": "labi_siffre_whosampled.json",
    "year_max": 1990,
    "split": false
  },
  {
    "file": "feeling_good_nina_simone_whosampled",
    "year_max": null,
    "split": true
  }
]
```

## Available Commands

### Full Pipeline

* **`npm start`**: Automatically runs the full workflow in sequence:
  1. Scrapes entries from `artistes.json` (`scraper_multi.js`)
  2. Downloads missing cover art (`download_covers.js`)
  3. Updates the global catalog (`merge_json.js`)

### Individual Commands

* **`npm run scrape`**: Runs only the scraping process for `artistes.json` and saves results to `json/`.
* **`npm run images`**: Scans all `*_whosampled.json` files, downloads cover art to `images/`, and adds the `localCoverImage` property while preserving the remote `coverImage` URL.
* **`npm run merge`**: Merges all individual `*_whosampled.json` files into `json/catalogue_global.json` (with deduplication and alphabetical sorting), while keeping all separate JSON files intact.

### CSV Export (for Tune My Music / Deezer)

* **`npm run createCSV`**: Exports only the files listed in `export_config.json` with their respective filters (`year_max` and `split`).
* **`npm run createCSV -- full`**: Exports **all** `*_whosampled.json` files found in `json/` without any year filter.
* **`npm run createCSV -- split`**: Exports the files listed in `export_config.json` and automatically splits any file exceeding **500 tracks** into numbered parts (`_part1.csv`, `_part2.csv`, etc.).
* **`npm run createCSV -- full split`**: Exports all JSON files and splits any file over 500 tracks into separate chunks.

## Good to Know

* **Automatic Skip on Re-runs:** If `json/artist_name_whosampled.json` already exists, `npm run scrape` will automatically skip it. To re-scrape an artist, simply delete their `.json` file from the `json/` folder.
* **Dual Intermediate Save & Crash Recovery:**
  * In artist mode, progress is saved every **10 tracks** into a `.tmp.json` file.
  * For heavily covered tracks, cover details are saved every **20 covers** into a `.covers.tmp.json` file.
  * If your internet connection drops or you stop the script (`Ctrl + C`), running `npm start` again will resume right where it left off and clean up `.tmp.json` files once finished.
* **Visible Browser Window (`headless: false`):** A Chrome window opens during scraping. Do not close it manually, as it is required to bypass WhoSampled's Cloudflare protection. If a captcha appears, simply solve it in the open window so the script can continue.
* **Importing into Tune My Music:**
  1. Go to [tunemymusic.com](https://tunemymusic.com).
  2. Select **Upload file** as the source and pick your generated file from the `csv/` folder.
  3. Select **Deezer** as the destination. Column headers (`Track Name`, `Artist Name`, `Album Name`) and artist names are pre-cleaned to maximize automatic track matching.

## Credits

Built with AI(Google Chrome-AI Mode) assistance (architecture, Playwright scraping logic, and CSV formatting).
