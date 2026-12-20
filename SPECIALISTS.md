# Specialist answer updates

The weekly job reads only public catalogs. It publishes compressed, filtered name additions relative to the original offline index. The baseline contains truncated hashes of reference keys. No accounts or submitted answers are used.

- International Ornithologists Union (IOU) (2026). [IOC World Bird List](https://doi.org/10.48580/d4g8), via GBIF.org, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Adapted by selecting, normalizing, deduplicating and indexing bird names and translations.
- [USGS Geographic Names Information System](https://www.usgs.gov/us-board-on-geographic-names), [OurAirports](https://ourairports.com/data/) and [Integrated Taxonomic Information System](https://www.itis.gov/).

The Tuesday 09:07 UTC workflow also runs when its updater changes. Each source is checked separately against its expected size and prior published shards. A failed source retains its last good data while healthy sources can advance. The job reports incomplete coverage after saving successful updates. See [source health](work/discover/health.json) for UTC timestamps and consecutive failed checks. A successful check can produce zero new names.
