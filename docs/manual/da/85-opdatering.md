# Opdatering

> **Status i dag:** Programmet kan søge efter en ny udgave, når du trykker **Søg efter opdatering** under **i** (Om). Det spørger GitHub, hvilken udgave der er den nyeste. Det sker kun, når du trykker, og dit API Token sendes ikke. Programmet henter og installerer ikke selv noget, og det leder aldrig selv efter nye udgaver. Automatisk opdatering er ikke planlagt.

## Sådan opdaterer du nu

1. Tryk på **i** øverst til højre (Om), og vælg **Søg efter opdatering**. Står der "Version … er ude", så vælg **Åbn udgivelsen**: udgivelsessiden åbner i din browser.
2. Hent `Huginn-Muninn-<version>.zip` fra udgivelsessiden, og åbn den.
3. Luk programmet helt: vælg **Afslut** i menuen ved ravne-ikonet (eller ⌘Q).
4. Træk **Huginn and Muninn** til Programmer, og vælg **Erstat**.
5. Åbn programmet igen.

Den gamle udgave bliver erstattet. Din historik, dine indstillinger og dit API Token bliver, hvor de er. Selve udskiftningen rører hverken databasen eller nøgleringen.

Står der "Du har den nyeste udgave", er der intet at gøre. Står der "Kunne ikke søge efter opdateringer lige nu", var der ingen forbindelse, eller GitHub har fået for mange spørgsmål fra din adresse den seneste time. Prøv igen senere, eller vælg **Åbn udgivelsen** og se selv.

## Databasen opgraderes ved første start

Version 1.1.0 opgraderer den lokale database af sig selv, første gang den starter. Intet går tabt: dit API Token bliver forbindelse 1 med alle dine valg.

Tallene pr. subdomæne i Besøgende og Angreb og fejl og cache i Drift kommer i løbet af den første tid efter opdateringen: de hentes i det langsomme tempo efter de andre tal, ca. 30 dage tilbage. Indtil da står **–**, som betyder "ikke hentet endnu", ikke 0.

Bagefter kan version 1.0.0 ikke åbne databasen. Den siger "Den lokale database er fra en nyere version af programmet (skema 21)." og lader filen være.

**Vil du måske tilbage til 1.0.0?** Så tag en kopi af databasefilen `huginn-muninn.sqlite`, før du åbner den nye udgave første gang. Programmet skal være lukket, mens du kopierer. Hvor filen ligger, står i [Data og historik](70-data.md).

Version 1.2.0 ændrer ikke databasen: den bruger samme skema (21) som 1.1.0.

## Hvis databasen er nyere end programmet

Åbner du en ældre udgave af programmet efter at have kørt en nyere, siger programmet "Den lokale database er fra en nyere version af programmet". Så skal du tilbage til den nyere udgave; filen røres ikke.

## Hvilken udgave har jeg?

Knappen **i** øverst til højre (**Om Huginn and Muninn**) viser versionen. Den står også nederst til højre i vinduet. Udgivelser står i `CHANGELOG.md` i kildekoden.
