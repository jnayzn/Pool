#!/bin/sh
# Toutes les photos des lunettes et bonnets du catalogue. Usage : PY=<python avec bpy> sh catalogue.sh [pack|worn|articles|accueil]
cd "$(dirname "$0")" || exit 1
PY=${PY:-python3}
veut() { [ -z "$SEUL" ] || [ "$SEUL" = "$1" ]; }  # sans argument : tout
SEUL=$1
! veut pack || N=${N:-40} $PY render_products.py \
  pack:goggles:aero:#00B8C4:aq-gog-aero-tur pack:goggles:aero:#1b1f24:aq-gog-aero-noi pack:goggles:aero:#f2f5f7:aq-gog-aero-bla \
  pack:goggles:classic:#22262b:lg-gog-visi-noi pack:goggles:classic:#14306b:lg-gog-visi-mar \
  pack:goggles:racer:#ff7a1a:aq-gog-race-ora pack:goggles:racer:#00B8C4:aq-gog-race-tur \
  pack:cap:hydro:#0f2557:aq-cap-hydr-mar pack:cap:hydro:#eef2f5:aq-cap-hydr-bla pack:cap:hydro:#00B8C4:aq-cap-hydr-tur pack:cap:hydro:#16191d:aq-cap-hydr-noi \
  pack:cap:dome:#f4f6f8:aq-cap-dome-bla pack:cap:dome:#121417:aq-cap-dome-noi pack:cap:lycra:#11b5c2:cr-cap-lycr-tur pack:cap:lycra:#172b5e:cr-cap-lycr-mar
! veut worn || W=${W:-900} N=${NW:-28} $PY render_products.py \
  worn:aero:#00B8C4:hydro:#0f2557:35:aq-gog-aero-tur-porte worn:aero:#1b1f24:hydro:#eef2f5:-32:aq-gog-aero-noi-porte worn:aero:#f2f5f7:hydro:#16191d:28:aq-gog-aero-bla-porte \
  worn:classic:#22262b:lycra:#172b5e:-38:lg-gog-visi-noi-porte worn:classic:#14306b:lycra:#11b5c2:30:lg-gog-visi-mar-porte \
  worn:racer:#ff7a1a:dome:#121417:40:aq-gog-race-ora-porte worn:racer:#00B8C4:dome:#f4f6f8:-35:aq-gog-race-tur-porte \
  worn:none:-:hydro:#0f2557:72:aq-cap-hydr-mar-porte worn:none:-:hydro:#eef2f5:60:aq-cap-hydr-bla-porte worn:none:-:hydro:#00B8C4:-65:aq-cap-hydr-tur-porte worn:none:-:hydro:#16191d:78:aq-cap-hydr-noi-porte \
  worn:racer:#00B8C4:dome:#f4f6f8:75:aq-cap-dome-bla-porte worn:racer:#ff7a1a:dome:#121417:-70:aq-cap-dome-noi-porte \
  worn:none:-:lycra:#11b5c2:58:cr-cap-lycr-tur-porte worn:none:-:lycra:#172b5e:-62:cr-cap-lycr-mar-porte
! veut articles || N=${N:-48} $PY render_products.py \
  article:planche-natation article:pince-nez-bouchons article:tuba-frontal article:palmes-courtes-training article:maillot-homme-jammer article:maillot-femme-une-piece article:sac-piscine-mesh
! veut accueil || OUT=${OUT:-../frontend/public/images/accueil} N=${NH:-36} $PY render_products.py accueil:large:accueil accueil:haut:accueil-mobile
