# Quran data sources and licenses

## Arabic text (bundled, full corpus)

- File: `quran-uthmani.txt`, byte-for-byte as downloaded from Tanzil in 2026, never edited.
- Source: Tanzil Quran Text (Uthmani, Version 1.1), https://tanzil.net
- Download URL: `https://tanzil.net/pub/download/index.php?quranType=uthmani&outType=txt-2&agree=true&marks=true&sajdah=true&rub=false&tatweel=true`
- SHA-256: `7f30c647331a61100ebf24a80507dc0fcdd9f2df97f1312b5b2dfcb982a7f326` (checked by `load_index()`)
- Content: 114 surahs and 6,236 ayahs (Hafs), validated against per-surah ayah counts. Ayah 1 of surahs 2 to 114 (except 9) begins with the basmala in this edition.
- License (from the notice block in the file, kept intact): Creative Commons Attribution 3.0. Verbatim copies may be distributed. Changing the text is not allowed. Apps must clearly name Tanzil Project as the source and link to tanzil.net. The notice must be kept in all verbatim copies.
- Updates: http://tanzil.net/updates/

The normalized search index is built in memory by `quran_corpus.QuranIndex` and is never written back or shown to users.

## English translation (not bundled in full)

- Edition: Pickthall, "The Meaning of the Glorious Koran" (1930), Tanzil ID `en.pickthall`, last updated by Tanzil on September 4, 2010.
- Translator: Mohammed Marmaduke William Pickthall (died 1936).
- Download URL: `https://tanzil.net/trans/?transID=en.pickthall&type=txt-2`
- License status: **uncertain for redistribution.** The 1930 translation is likely in the public domain (author died 1936; US publication more than 95 years ago). However, the Tanzil translations page states: "The translations provided at this page are for non-commercial purposes only. If used otherwise, you need to obtain necessary permission from the translator or the publisher." Get confirmation before committing the full file or using it commercially.
- Setup: `cd backend && python3 -m noor_recognition.fetch_corpus` downloads the full file into `data/local/` (git-ignored), validates all 6,236 verses and writes `manifest.json` with SHA-256 hashes. `load_index()` prefers `data/local/en.pickthall.txt` when present.

## Limited test fixture

`../fixtures/en.pickthall.fixture.txt` contains only 40 verses (1:1-7, 9:72, 29:45, 55:1-16, 112, 113, 114) copied verbatim with the Tanzil header, for tests and demos. Without the full local file, `quran.translation` is emitted only for these verses. It is not a production translation dataset.
