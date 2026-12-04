/* Huginn and Muninn — kloden: Angrebs kort i 3D (WebGL, intet bibliotek, intet netværk). Samme data og samme klik som det flade kort (vg-tegn.js
   kort()): v = { lande: [{ kode, n }], colos: [{ kode, n }], buer: [{ land, colo, n }] } og opt = { titel, id, beskrivelse, tal, dyk }.
   - Andet end angreb (V-KLODE.2, Besøgende): opt.farve = mærkernes farve [r, g, b] (0–1) i stedet for koral, og opt.gaa = { land: kode => 'besoegende?…',
     label?: (kode, n) => aria-label } giver landemærket data-gaa i stedet for data-dyk (stadig role=link, aria-label og piletaster). opt.dyk har forrang.
     v.colos og v.buer må være tomme: så står kun landene og Cloudflares stille mint datacentre.
   - Mærkerne tegnes i WebGL, men det, man klikker på, er et SVG-element oven på lærredet (cirkel for land og datacenter, sti for en bue) med
     data-dyk, role=link og aria-label, så rammen (ramme.js) åbner det med mus, Enter og Mellemrum, og piletasterne går fra mærke til mærke. Tegningen
     er ét Tab-stop. Flytter fokus til et mærke på bagsiden, drejer kloden det frem; et mærke på bagsiden tager aldrig musen.
   - Kloden står altid i mint på sort, uanset tema: tætte mint landprikker, en mint glorie og alle Cloudflares datacentre som
     stille mint prikker. Angrebene står ovenpå i koral (landene og buerne) og hvidt (datacentrene, der stoppede dem), så de skiller sig ud fra
     det mint. Musen og fokus tegner en hvid ring om mærket.
   - Zoom: knapperne + og − øverst til højre (opt.zoomTekst = [ind, ud]), knib på pegefladen (Ctrl + rul) og tasterne + og − på et mærke.
     Zoom flytter kameraet tættere på (AFSTAND_MAKS … AFSTAND_MIN); niveauet huskes, mens programmet kører.
   - Reducér bevægelse: buerne står stille, og kloden springer i stedet for at glide. Kloden drejer aldrig af sig selv; man trækker den med musen.
   - Lærredet tegner kun, mens kloden er i syne og vinduet er fremme; fjernes kloden fra siden, slippes WebGL-konteksten.
   - Ingen innerHTML og ingen style-attributter: placeringer er SVG-attributter (cx, cy, d), størrelser er klasser i vagt.css.
   KLODE er klodens data: land er en bit pr. punkt i et Fibonacci-gitter med n punkter (y = 1 − 2(i + ½)/n, længde = i · den gyldne
   vinkel), 1 = land, ud fra Natural Earth 110m (public domain). colo er Cloudflares datacentre { IATA: [bredde, længde] } fra Cloudflares egen liste
   (kilde og hentet står i KLODE). Et datacenter, listen ikke har, får sin plads fra kortdata (verden.colo og verden.net), som det flade kort. */
(function () {
  'use strict';
  const KLODE = {"kilde":"Cloudflares egen offentlige liste over datacentre (se THIRD_PARTY_LICENSES.md)","hentet":"2026-12-02","land_kilde":"Natural Earth 110m (public domain)","n":18000,"land":"AAAAAAAAAAAAIASEhJCQEJJCVkLACgkJASEgJIQEhIATEnFABkLIABgIAAdgbIAMiJEjM3EADsTYkZg5MsNi7snMmolpc/Ftbv3Nprz3Fv/6Wtvf+ztff+/t//2Vt7329t722tv7/ytrf//t/e+Vt/P/dv7+ylv5+ytv5+2t7P29t/L2Vtbu31t5uytv5e+tjJ23tfJ3VkbO30k5OSsv5e6szJyb03J3VlbOzEmZOSMn5e6k7Jyb0zJzQl7O3EnZOSOnZ+aE/JyZ0zNzQm7PzIn5OTMn5+aE3J6b0/Nzam7Pzcm5OTen5+a03J6b0/Nzam7Pzcm5OTen5+b03Jybk3Nzak7Pzak5OTcn5+T03Jyb03Nyam7Pyek5OTWn5+TU3JyTU3Nyak7Pzak5OTen5uTUnJybUXNzakbPzak5OTen5ubUjJybU3NyYkbNzak5OTej5uTUjJqb0XNyZkbNyYkZPScj5/TUjJqTEXNqRkbPyYkZNSMj5tTcnJqTE3NqTk7M6Yk5NScn5tSMnJiTE3NqRk7MqAk5MScn5tSMmJxRE3JqRkzMqAkxMScn5tSMmJhRE3JiRkzMqSk5OSen5NSMmJoRE3JyRkzNiBkxNSMnZOSMmJpREzJ6Rk7J6BkxNSMm5PSMmJLREyJqRkzI6AkxNaMnZNSMmJJRE2JqRk3JqAkxJaMmZNScmJJRE2JKRk/JqCkxJaMm5NSUmpJTE2JKTk3JqTkxJaemxJScmpJTU2JKTk3JqTk1JaekxJSckpJTUmJKTkHJqTklJaekxJSckpJRUkpKTkGJKSklJaeglJSckhJRU0pKTkGJqSklJaeglJSckhJTUUpKTkGpKSklJaKglBScklJTcEoKTkEpKSglJaOklBScklJTUEoKTEkpKSglpaKklBSYklJScEoKTk0pKSAlpYKmlBSYklJSQEoKDUkpKSIlpYaClBQYklJSQGoKBUkpKTAlpaaC1BQYElJSQEoKBQEpqTIkpKSA1BQaklJSQEgKBQGpqTAkpKaAlFQKAlJTQEhKBQGpKTwEpKaAkBQKAlJTQAhKRQEpKSwEpKaAEBQKAlJTUAhKCQGhKSQEpKaAUBQCAkJTSAhICQGhKCQEpKaAEJQCAkJRWAhICQGhKCQEhKKQEJQSAkJRWAhIQQEhKCQEhKCQEJACAkJRWAgIAQEhKCUEhKSQEJACAkJRSAgICQUhIAUUhKCQEJASikJQSSgICQUhICUUhKKSEBASCkJASSgIAQWhICUVhIKSUBASCkJBSygIAWWhICUVhICSUBACikJASSgIAWWhICUUhICSUBACikJASSgIASWhIAQUhICSUBQCikJBSSoIACWhqAQUhICSUBQACkJBASoIACWpqAAUBICCUBAACkJRASoIAAWpoAAUBIICUBAACkJRASgIAAWpoAAUBKICVBAACkJRASgIRAWoIAAUhaICUBCACkBRASgIRAWoKAAUgKICUBSIClBBACgIRQWoIBAVgIICUBCIClBBASgCRQWoIBAVgYICUBCKilBRISgABQWooBAVgaICUACKClBBISoABUWogBAVgaIiUESKilBBISgABUWgiBAUgaJiUEAKilABMSgAR0WggBAUgIJiUEAKikABISggBcWggBgUgAJiUEAKilABMSggB8WggBQUgAJiUEAKilABISgABcWogBQUgQJiUEAKikABISgABYSogBQUgAJiUAAKikABKSgARYSggBQUgANiUACKCkEBKSgABYSgABQUgAJiUAAKCkEBKSgABYSgABQUgAJCUAAKCEEBKCgABYSgABQUgCJSUAAKCEERKCgCBYSgABQQgCJQUAAKCEEBKCgARaCgABQRgqJQUASKSEEBKCgARaGgABQRgiJQUASKSEEBKCIARaGgCBQRgiJQVASKQkEBKDIARaGgCBSVgiJQRASKQkEBKCIARaCICBSFgiJQRACKQgERKCoARaCICBSFgiJQRACKQBERKAoBRaCICBSFIiJQRACKQBEROApBRaCICBSBIiJQFICKQBEROApFRKCICBWBIiJQFICKQBERKgJFRKAoCBWBIiJQFIqKQBEQKgJFRKAoCBWBIiBQBIqIQBEQKgJFQKAoCBWBIiBUBIqIQFEQKgJFQKAIHBGBIiBUBIqAQBEQIgJFQKgIFBGBIiBUBIqAQBEwIgJFQKgIFAGBIiBEBIqAQBEwIgJFQKgIFAGBImBEBIqAQBEgAgJFQIgIFAGBImAEBIqAUBEoAgJFQIgIFAGBIkAEBIqAEBEoAgJFwAgIFAEBIkAEBAqAEBEoAgIFgAgIFAABIkAEBAqAERAoAAIEgAAIEAAhAFAABAAAARAgAAIAgAAIEAADAEAABAAAARAgAAIAgAAIEAACAEAABAAAgRAgAAYAgAAIEAACAEAABAAAgRAgAAQAgAAIAAACAEAAAAAAgQAAAAQAgAAAAAACAAAACAAAAQAAAAQCAAAIAAACAQAACAAAABAAAAQCAAAQAAACAAAACAQAABAAAAQAAAAQCAAAAAAACAAAAAAQAAQAAAAQAAAAAAAACAAAACAQAAAAAAAQAAAAQCAAAAAAACAAAAAAAAAQAAAAQAAAAAAAACAAAACAAAAQAAAAQAAAAAAAACAAAACAAAAAAAAAQAAAAAAAAAAAAACAAAAAAAAAQAAAAAAAAAAAAACAAAAAAAAAQAAAAAAAAAAAAACAAAAAAAAAQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAQAAAAAAAAAAAAAAAAAACAAAAAAACAAAAAABIREAJCQEgJCAEhJSCkBJSUkBJRUkJKTklJKSklpaO0tJae0tJbWlpLy2npPT2lp/f0tJ6f8vN6fs7P6/l9P6/n5/38vp/3+/t+Xu/P6/k9v7/39//+/v//////","colo":{"AAE":[36.82,7.81],"ABJ":[5.26,-3.93],"ABQ":[35.04,-106.61],"ACC":[5.61,-0.17],"ADB":[38.29,27.16],"ADD":[8.98,38.8],"ADL":[-34.95,138.53],"AGR":[27.16,77.96],"AIP":[31.43,75.76],"AKL":[-37.01,174.79],"AKX":[50.25,57.21],"ALA":[43.35,77.04],"ALG":[36.69,3.22],"AMD":[23.08,72.63],"AMM":[31.72,35.99],"AMS":[52.31,4.76],"ANC":[61.17,-150],"ARI":[-18.35,-70.34],"ARN":[59.65,17.92],"ARU":[-21.14,-50.42],"ASK":[6.9,-5.37],"ASU":[-25.24,-57.52],"ATH":[37.94,23.94],"ATL":[33.64,-84.43],"AUS":[30.19,-97.67],"BAH":[26.27,50.63],"BAQ":[10.89,-74.78],"BBI":[20.24,85.82],"BCN":[41.3,2.08],"BDQ":[22.34,73.23],"BEG":[44.82,20.31],"BEL":[-1.38,-48.48],"BEY":[33.82,35.49],"BGI":[13.07,-59.49],"BGR":[44.81,-68.83],"BGW":[33.26,44.23],"BKK":[13.68,100.75],"BLR":[13.2,77.71],"BNA":[36.12,-86.68],"BNE":[-27.38,153.12],"BOD":[44.83,-0.72],"BOG":[4.7,-74.15],"BOM":[19.09,72.87],"BOS":[42.36,-71.01],"BRU":[50.9,4.48],"BSB":[-15.87,-47.92],"BSR":[30.55,47.66],"BTS":[48.17,17.21],"BUD":[47.44,19.26],"BWN":[4.94,114.93],"CAI":[30.12,31.41],"CAW":[-21.7,-41.3],"CBR":[-35.31,149.2],"CCU":[22.65,88.45],"CDG":[49.01,2.55],"CEB":[10.31,123.98],"CFC":[-26.78,-51.01],"CGB":[-15.65,-56.12],"CGK":[-6.13,106.66],"CGP":[22.25,91.81],"CGY":[8.42,124.61],"CHC":[-43.49,172.53],"CJB":[11.03,77.04],"CLE":[41.41,-81.85],"CLO":[3.54,-76.38],"CLT":[35.21,-80.94],"CMB":[7.18,79.88],"CMH":[40,-82.89],"CNF":[-19.62,-43.97],"CNN":[11.92,75.55],"CNX":[18.77,98.96],"COK":[10.15,76.4],"COR":[-31.32,-64.21],"CPH":[55.62,12.66],"CPT":[-33.96,18.6],"CRK":[15.19,120.56],"CVG":[39.05,-84.67],"CWB":[-25.53,-49.18],"CZL":[36.28,6.62],"DAC":[23.84,90.4],"DAD":[16.04,108.2],"DAR":[-6.88,39.2],"DEL":[28.57,77.1],"DEN":[39.86,-104.67],"DFW":[32.9,-97.04],"DKR":[14.74,-17.49],"DLA":[4.01,9.72],"DME":[55.41,37.91],"DMM":[26.47,49.8],"DOH":[25.26,51.61],"DPS":[-8.75,115.17],"DTW":[42.21,-83.35],"DUB":[53.42,-6.27],"DUR":[-29.61,31.12],"DUS":[51.29,6.77],"DXB":[25.25,55.36],"DYU":[38.54,68.82],"EBB":[0.04,32.44],"EBL":[36.24,43.96],"EVN":[40.15,44.4],"EWR":[40.69,-74.17],"EZE":[-34.82,-58.54],"FCO":[41.8,12.25],"FIH":[-4.39,15.44],"FLN":[-27.67,-48.55],"FOR":[-3.78,-38.53],"FRA":[50.03,8.54],"FRU":[43.06,74.48],"FSD":[43.58,-96.74],"FUK":[33.59,130.45],"GBE":[-24.56,25.92],"GDL":[20.52,-103.31],"GEO":[6.5,-58.25],"GIG":[-22.81,-43.25],"GND":[12,-61.79],"GOT":[57.66,12.28],"GRU":[-23.44,-46.47],"GUA":[14.58,-90.53],"GUM":[13.48,144.8],"GVA":[46.24,6.11],"GYD":[40.47,50.05],"GYE":[-2.16,-79.88],"GYN":[-16.63,-49.22],"HAM":[53.63,9.99],"HAN":[21.22,105.81],"HBA":[-42.84,147.51],"HEL":[60.32,24.96],"HFA":[32.81,35.04],"HKG":[22.31,113.92],"HNL":[21.32,-157.92],"HRE":[-17.93,31.09],"HYD":[17.23,78.43],"IAD":[38.94,-77.46],"IAH":[29.98,-95.34],"ICN":[37.47,126.45],"IND":[39.72,-86.29],"ISB":[33.62,73.1],"IST":[41.26,28.73],"ISU":[35.56,45.32],"IXC":[30.67,76.79],"JAI":[26.82,75.81],"JAX":[30.49,-81.69],"JDO":[-7.22,-39.27],"JED":[21.68,39.16],"JHB":[1.64,103.67],"JIB":[11.55,43.16],"JNB":[-26.13,28.25],"JOG":[-7.79,110.43],"JOI":[-26.22,-48.8],"JRG":[21.91,84.05],"KBP":[50.35,30.89],"KCH":[1.48,110.35],"KEF":[63.99,-22.61],"KGL":[-1.97,30.14],"KHH":[22.58,120.35],"KHI":[24.91,67.16],"KIN":[17.94,-76.79],"KIX":[34.43,135.24],"KNU":[26.4,80.43],"KTM":[27.7,85.36],"KUL":[2.75,101.71],"KWI":[29.23,47.97],"LAD":[-8.86,13.23],"LAS":[36.08,-115.15],"LAX":[33.94,-118.41],"LCA":[34.88,33.62],"LED":[59.8,30.26],"LHE":[31.52,74.4],"LHR":[51.47,-0.46],"LIM":[-12.02,-77.11],"LIS":[38.78,-9.14],"LJU":[46.22,14.46],"LLK":[38.75,48.82],"LLW":[-13.79,33.78],"LOS":[6.58,3.32],"LPB":[-16.51,-68.19],"LUH":[30.85,75.95],"LUN":[-15.33,28.45],"LUX":[49.63,6.21],"LYS":[45.73,5.09],"MAA":[12.99,80.17],"MAD":[40.49,-3.57],"MAN":[53.35,-2.27],"MAO":[-3.04,-60.05],"MBA":[-4.03,39.59],"MCI":[39.3,-94.71],"MCT":[23.59,58.28],"MDE":[6.16,-75.42],"MEL":[-37.67,144.84],"MEM":[35.04,-89.98],"MEX":[19.44,-99.07],"MFM":[22.15,113.59],"MIA":[25.79,-80.29],"MLA":[35.86,14.48],"MLE":[4.19,73.53],"MLG":[-7.93,112.71],"MNL":[14.51,121.02],"MPM":[-25.92,32.57],"MRS":[43.44,5.22],"MRU":[-20.43,57.68],"MSP":[44.88,-93.22],"MSQ":[53.88,28.03],"MUC":[48.35,11.79],"MXP":[45.63,8.73],"NAG":[21.09,79.05],"NBO":[-1.32,36.93],"NJF":[31.99,44.4],"NOU":[-22.01,166.21],"NQN":[-38.95,-68.16],"NQZ":[51.02,71.47],"NRT":[35.76,140.39],"NVT":[-26.88,-48.65],"OKA":[26.2,127.65],"OKC":[35.39,-97.6],"OMA":[41.3,-95.89],"ORD":[41.98,-87.9],"ORF":[36.89,-76.2],"ORN":[35.62,-0.62],"OSL":[60.19,11.1],"OTP":[44.57,26.1],"OUA":[12.35,-1.51],"PAT":[25.59,85.09],"PBH":[27.4,89.42],"PBM":[5.45,-55.19],"PDX":[45.59,-122.6],"PER":[-31.94,115.97],"PHL":[39.87,-75.24],"PHX":[33.43,-112.01],"PIT":[40.49,-80.23],"PMO":[38.18,13.09],"PMW":[-10.29,-48.36],"PNH":[11.55,104.84],"PNQ":[18.58,73.92],"POA":[-29.99,-51.17],"POS":[10.6,-61.34],"PPT":[-17.55,-149.61],"PRG":[50.1,14.26],"PTY":[9.07,-79.38],"QRO":[20.62,-100.19],"QWJ":[-22.74,-47.33],"RAO":[-21.14,-47.78],"RDU":[35.88,-78.79],"REC":[-8.13,-34.92],"RIC":[37.51,-77.32],"RIX":[56.92,23.97],"RUH":[24.96,46.7],"RUN":[-20.89,55.51],"SAN":[32.73,-117.19],"SAP":[15.45,-87.92],"SAT":[29.53,-98.47],"SCL":[-33.39,-70.79],"SDQ":[18.43,-69.67],"SEA":[47.45,-122.31],"SFO":[37.62,-122.38],"SGN":[10.82,106.65],"SIN":[1.35,103.99],"SJC":[37.36,-121.93],"SJK":[-23.23,-45.86],"SJO":[9.99,-84.21],"SJP":[-20.82,-49.41],"SJU":[18.44,-66],"SKG":[40.52,22.97],"SKP":[41.96,21.62],"SLC":[40.79,-111.98],"SMF":[38.7,-121.59],"SOD":[-23.48,-47.49],"SOF":[42.7,23.41],"SSA":[-12.07,-45.71],"STI":[19.41,-70.6],"STL":[38.75,-90.37],"STR":[48.69,9.22],"SUV":[-18.04,178.56],"SYD":[-33.95,151.18],"TBS":[41.67,44.95],"TEZ":[26.71,92.78],"TGU":[14.06,-87.22],"TIA":[41.41,19.72],"TLH":[30.4,-84.35],"TLL":[59.41,24.83],"TLV":[32.01,34.89],"TNR":[-18.8,47.48],"TPA":[27.98,-82.53],"TPE":[25.08,121.23],"TUN":[36.85,10.23],"TXL":[52.56,13.29],"UDI":[-18.88,-48.23],"UDR":[24.62,73.9],"UIO":[-0.13,-78.36],"ULN":[47.84,106.77],"URT":[9.13,99.14],"VCP":[-23.01,-47.13],"VIE":[48.11,16.57],"VIX":[-20.26,-40.29],"VNO":[54.63,25.29],"VTE":[17.99,102.56],"WAW":[52.17,20.97],"WDH":[-22.48,17.47],"WLG":[-41.33,174.8],"WRO":[51.1,16.89],"XAP":[-27.13,-52.66],"XNH":[30.94,46.09],"YHZ":[44.88,-63.51],"YUL":[45.47,-73.74],"YVR":[49.19,-123.18],"YWG":[49.91,-97.24],"YXE":[52.17,-106.7],"YYC":[51.11,-114.02],"YYZ":[43.68,-79.63],"ZAG":[45.74,16.07],"ZDM":[32.27,35.02],"ZRH":[47.46,8.55]}};
  const R = window.hmRamme, S = window.hmSprog, T = S.T, V = window.hmTegn, { el, fmt } = R;
  const tal = S.tal;

  /* WebGL findes i WKWebView og WebView2, ikke i jsdom: uden den vises knappen ikke. */
  const kan = () => typeof window.WebGLRenderingContext === 'function';
  const stille = () => window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ── geometri ── */
  const RAD = Math.PI / 180;
  const tilXYZ = (lat, lon, r = 1) => [r * Math.cos(lat * RAD) * Math.sin(lon * RAD), r * Math.sin(lat * RAD), r * Math.cos(lat * RAD) * Math.cos(lon * RAD)];
  /* Kortdatas x, y (equirektangulær 1000 × 500, vg-tegn.js proj) → [bredde, længde]. */
  const fraXY = ([x, y]) => [(250 - y) * 360 / 1000, (x - 500) * 360 / 1000];
  const enhed = v => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
  const tilVinkler = v => { const u = enhed(v); return { yaw: -Math.atan2(u[0], u[2]), pitch: Math.max(-1.1, Math.min(1.1, Math.asin(u[1]))) }; };
  const mul = (a, b) => { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k]; o[c * 4 + r] = s; } return o; };
  const persp = (fov, asp, n, f) => { const t = 1 / Math.tan(fov / 2); return new Float32Array([t / asp, 0, 0, 0, 0, t, 0, 0, 0, 0, (f + n) / (n - f), -1, 0, 0, 2 * f * n / (n - f), 0]); };
  const flyt = z => new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, z, 1]);
  const rotX = a => { const c = Math.cos(a), s = Math.sin(a); return new Float32Array([1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1]); };
  const rotY = a => { const c = Math.cos(a), s = Math.sin(a); return new Float32Array([c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1]); };
  /* Buen fra a til c (enhedsvektorer) langs storcirklen, løftet over kloden midt på: TRIN punkter. */
  const BUE_TRIN = 40;
  function buePunkter(a, c) {
    const cos = Math.max(-1, Math.min(1, a[0] * c[0] + a[1] * c[1] + a[2] * c[2])), v = Math.acos(cos), s = Math.sin(v);
    if (v < 0.012 || s < 1e-6) return null; // samme sted: intet at tegne (det flade kort springer også over)
    const pkt = [];
    for (let i = 0; i < BUE_TRIN; i++) {
      const t = i / (BUE_TRIN - 1), w1 = Math.sin((1 - t) * v) / s, w2 = Math.sin(t * v) / s, h = 1.008 + Math.min(0.1, v * 0.16) * Math.sin(Math.PI * t);
      pkt.push([(w1 * a[0] + w2 * c[0]) * h, (w1 * a[1] + w2 * c[1]) * h, (w1 * a[2] + w2 * c[2]) * h]);
    }
    return pkt;
  }
  /* Landmasken som enhedsvektorer. */
  let landPunkter = null;
  function land() {
    if (landPunkter) return landPunkter;
    const bits = Uint8Array.from(atob(KLODE.land), c => c.charCodeAt(0)), N = KLODE.n, ga = Math.PI * (3 - Math.sqrt(5)), ud = [];
    for (let i = 0; i < N; i++) {
      if (!(bits[i >> 3] & (1 << (i & 7)))) continue;
      const y = 1 - 2 * (i + 0.5) / N, r = Math.sqrt(1 - y * y), lo = (i * ga) % (2 * Math.PI) - Math.PI;
      ud.push([r * Math.sin(lo), y, r * Math.cos(lo)]);
    }
    return (landPunkter = ud);
  }
  /* Hvor et land og et datacenter står: [bredde, længde] eller null. */
  function steder() {
    const verden = V.kortdata() || {}, L = verden.lande || {}, C = verden.colo || {}, N = verden.net || {};
    return {
      land: k => (L[k] ? fraXY(L[k]) : null),
      colo: k => (KLODE.colo[k] ? KLODE.colo[k] : C[k] ? fraXY(C[k]) : N[k] ? fraXY(N[k].slice(0, 2)) : null),
    };
  }

  /* ── farverne: faste (mint på sort), uanset tema. Lærredet maler selv sin sorte baggrund. ── */
  const FARVER = {
    land: [0.66, 0.78, 0.73], mint: [0.243, 0.91, 0.71], cf: [0.3, 0.95, 0.75], // landprikker, glorie og Cloudflares datacentre
    ring: [1, 0.478, 0.439], bue: [1, 0.478, 0.439], colo: [0.94, 1, 0.97], fremhaev: [1, 1, 1], flade: [0.012, 0.024, 0.02], // angrebene ovenpå
    /* Besøgendes blå (opt.farve): samme blå som fanens søjler i mørkt tema (kittets --info-mark), fordi kloden står på sort i begge temaer.
       8,2:1 mod klodens sorte flade og 3,2:1 mod den lyseste mint kant (krav 3:1). */
    besoeg: [0.435, 0.647, 1],
  };

  /* ── åbne klodet: de levende, så en klode, der er fjernet fra siden, slipper sin WebGL-kontekst ── */
  const levende = new Set();
  /* Zoom: kameraets afstand fra klodens midte (radius 1). Huskes mellem tegninger, mens programmet kører. */
  const AFSTAND_MAKS = 3.6, AFSTAND_MIN = 2.1, ZOOM_TRIN = 1.3;
  let huskAfstand = AFSTAND_MAKS;
  const ryd = () => { for (const k of levende) if (!k.boks.isConnected) k.luk(); };

  const NS = 'http://www.w3.org/2000/svg';
  const sv = (navn, attr, ...boern) => { const e = document.createElementNS(NS, navn); for (const [k, v] of Object.entries(attr || {})) if (v !== undefined && v !== null) e.setAttribute(k, v); e.append(...boern); return e; };
  const titel = t => sv('title', {}, t);

  /* Kloden, eller null, hvis WebGL ikke kan bruges her. reserve() kaldes, hvis tegningen går i stykker senere (mistet kontekst). */
  function klode(v, opt, reserve) {
    ryd();
    if (!kan() || !KLODE) return null;
    const sted = steder(), dyk = opt.dyk || null, gaa = dyk ? null : opt.gaa || null, link = Boolean(dyk || gaa), tekst = opt.tal || (n => fmt(T.nAfvist, { n: tal(n) }));
    const cv = document.createElement('canvas');
    cv.className = 'vg-klode-flade';
    cv.setAttribute('aria-hidden', 'true');
    let gl = null;
    try { gl = cv.getContext('webgl', { alpha: true, antialias: true, premultipliedAlpha: true, powerPreference: 'low-power' }); } catch (e) { gl = null; }
    if (!gl) return null;

    function program(vs, fs) {
      const sh = (t, s) => { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); return x; };
      const p = gl.createProgram(); gl.attachShader(p, sh(gl.VERTEX_SHADER, vs)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('shader');
      const u = {}, a = {};
      for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const n = gl.getActiveUniform(p, i).name; u[n] = gl.getUniformLocation(p, n); }
      for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_ATTRIBUTES); i++) { const n = gl.getActiveAttrib(p, i).name; a[n] = gl.getAttribLocation(p, n); }
      return { p, u, a };
    }
    let K, P, G;
    try {
      /* Kuglen: næsten sort med en mint kant mod rummet. */
      K = program(
        'attribute vec3 p;uniform mat4 mvp;uniform mat4 rot;varying float z;void main(){z=(rot*vec4(p,0.)).z;gl_Position=mvp*vec4(p,1.);}',
        'precision mediump float;varying float z;void main(){float f=1.-clamp(z,0.,1.);vec3 c=mix(vec3(.035,.06,.052),vec3(.09,.36,.28),pow(f,3.));gl_FragColor=vec4(c,1.);}');
      /* Glorien bag kloden (skærmrum). */
      G = program(
        'attribute vec2 q;varying vec2 v;void main(){v=q;gl_Position=vec4(q,0.,1.);}',
        'precision mediump float;varying vec2 v;uniform vec2 asp;uniform float rad;void main(){float d=length(v*asp)/rad;float a=d<1.?0.:pow(max(0.,1.-(d-1.)/.16),2.5)*.4;gl_FragColor=vec4(vec3(.243,.91,.71)*a,a);}');
      /* Alle prikker: [x y z  størrelse  r g b a  form]. form 0 = prik, 1 = ring med svag fyld (land), 2 = rude med kant (datacenter), 3 = ring alene (fremhævning). */
      P = program(
        'attribute vec3 p;attribute float s;attribute vec4 c;attribute float f;uniform mat4 mvp;uniform mat4 rot;uniform float px;varying vec4 vc;varying float vf;varying float vz;void main(){vec3 r=(rot*vec4(p,0.)).xyz;vz=r.z/length(r);gl_Position=mvp*vec4(p,1.);gl_PointSize=s*px;vc=c;vf=f;}',
        'precision mediump float;varying vec4 vc;varying float vf;varying float vz;uniform vec3 flade;void main(){vec2 d=gl_PointCoord-.5;float r=length(d);float a;vec3 col=vc.rgb;'
        + 'if(vf<.5){if(r>.5)discard;a=smoothstep(.5,.3,r);}'
        + 'else if(vf<1.5){if(r>.5)discard;a=max(smoothstep(.5,.44,r)*smoothstep(.3,.36,r),.2);}'
        + 'else if(vf<2.5){float m=abs(d.x)+abs(d.y);if(m>.5)discard;col=mix(col,flade,smoothstep(.34,.4,m));a=smoothstep(.5,.46,m);}'
        + 'else{if(r>.5)discard;a=smoothstep(.5,.45,r)*smoothstep(.34,.39,r);}'
        + 'a*=vc.a*smoothstep(-.02,.22,vz);gl_FragColor=vec4(col*a,a);}');
    } catch (e) { return null; }

    const boks = el('div', { className: 'vg-klode' });
    const s = sv('svg', { class: 'vg-klode-maerker', role: link ? 'group' : 'img', 'aria-label': opt.titel, 'aria-describedby': opt.beskrivelse ? opt.id : null });
    if (opt.beskrivelse) s.append(sv('desc', { id: opt.id }, opt.beskrivelse));
    boks.append(cv, s);
    /* + og −: almindelige knapper, ét Tab-stop hver, og deaktiveret ved grænsen. */
    const [tInd, tUd] = opt.zoomTekst || ['+', '−'];
    const zoomKnap = (tegn, tekst, ret) => { const b = el('button', { type: 'button', className: 'vg-klode-zoomknap', textContent: tegn }); b.setAttribute('aria-label', tekst); b.title = tekst; b.addEventListener('click', e => { e.stopPropagation(); zoom(ret); }); return b; };
    const kInd = zoomKnap('+', tInd, 1), kUd = zoomKnap('−', tUd, -1);
    const zoomBoks = el('div', { className: 'vg-klode-zoom' }, kInd, kUd);
    zoomBoks.setAttribute('role', 'group');
    zoomBoks.addEventListener('pointerdown', e => e.stopPropagation()); // et klik på en knap er aldrig et træk
    boks.append(zoomBoks);
    /* Programmets mærke, de to ravne (V-KLODE.3): ren pynt nederst til venstre i rammen (masken og farven står i vagt.css). Skjult for
       skærmlæsere, tager ikke musen og er ikke i Tab-rækken. Bygget her, så begge kloder (Angreb og Besøgende) har det, og kun kloden. */
    const ravne = el('span', { className: 'vg-klode-ravne' });
    ravne.setAttribute('aria-hidden', 'true');
    boks.append(ravne);

    /* ── mærkerne ── */
    const ml = Math.max(1, ...v.lande.map(l => l.n)), mc = Math.max(1, ...v.colos.map(c => c.n)), mb = Math.max(1, ...v.buer.map(b => b.n));
    const maerker = [];
    const lag = { buer: sv('g', {}), ringe: sv('g', {}) };
    s.append(lag.buer, lag.ringe);
    function nytMaerke(m, e, q, label, tt) {
      e.append(titel(tt));
      if (q) {
        if (dyk) e.setAttribute('data-dyk', q); else e.setAttribute('data-gaa', q);
        e.setAttribute('role', 'link');
        e.setAttribute('tabindex', '-1');
        e.setAttribute('aria-label', label);
        e.classList.add('dyk-maerke');
      }
      m.e = e;
      e.addEventListener('pointerenter', () => saetAktiv(m));
      e.addEventListener('pointerleave', () => saetAktiv(null));
      e.addEventListener('focus', () => { saetAktiv(m); drejTil(m); });
      e.addEventListener('blur', () => saetAktiv(null));
      maerker.push(m);
    }
    for (const l of v.lande) {
      const ll = sted.land(l.kode);
      if (!ll) continue;
      const m = { art: 'land', kode: l.kode, n: l.n, xyz: tilXYZ(ll[0], ll[1], 1.006), d: 9 + 25 * Math.sqrt(l.n / ml) };
      const label = gaa && gaa.label ? gaa.label(l.kode, l.n) : fmt(T.dykAabn, { navn: V.land(l.kode), n: tal(l.n) });
      nytMaerke(m, sv('circle', { class: 'vg-klode-land' }), dyk ? dyk.land(l.kode) : gaa ? gaa.land(l.kode) : null, label, `${V.land(l.kode)}: ${tekst(l.n)}`);
      lag.ringe.append(m.e);
    }
    for (const c of v.colos) {
      const ll = sted.colo(c.kode);
      if (!ll) continue;
      const m = { art: 'colo', kode: c.kode, n: c.n, xyz: tilXYZ(ll[0], ll[1], 1.008), d: 8 + 10 * Math.sqrt(c.n / mc) };
      nytMaerke(m, sv('circle', { class: 'vg-klode-colo' }), dyk && dyk.colo(c.kode), fmt(T.dykAabn, { navn: V.colo(c.kode), n: tal(c.n) }), `${V.colo(c.kode)}: ${tekst(c.n)}`);
      lag.ringe.append(m.e);
    }
    for (const b of v.buer) {
      const la = sted.land(b.land), lc = sted.colo(b.colo);
      if (!la || !lc) continue;
      const pkt = buePunkter(tilXYZ(la[0], la[1]), tilXYZ(lc[0], lc[1]));
      if (!pkt) continue;
      const m = { art: 'bue', land: b.land, colo: b.colo, n: b.n, pkt, xyz: pkt[BUE_TRIN >> 1], d: 2.4 + 3.2 * Math.sqrt(b.n / mb) };
      nytMaerke(m, sv('path', { class: 'vg-klode-bue', d: 'M0 0' }), dyk && dyk.bue(b.land, b.colo), fmt(T.dykBue, { a: V.land(b.land), b: V.colo(b.colo), n: tal(b.n) }), `${V.land(b.land)} → ${V.colo(b.colo)}: ${tekst(b.n)}`);
      lag.buer.append(m.e);
    }
    /* Rækkefølgen for piletasterne: landene først (de fleste leder efter et land), så datacentrene og til sidst buerne, som på det flade kort. */
    const orden = [...maerker.filter(m => m.art === 'land'), ...maerker.filter(m => m.art === 'colo'), ...maerker.filter(m => m.art === 'bue')];
    if (link && orden.length) orden[0].e.setAttribute('tabindex', '0');
    const buer = maerker.filter(m => m.art === 'bue'), punkter = maerker.filter(m => m.art !== 'bue');

    /* ── geometri i bufferne ── */
    const buffer = (data, dyn) => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, dyn ? gl.DYNAMIC_DRAW : gl.STATIC_DRAW); return b; };
    const kugle = [], idx = [], LA = 48, LO = 96;
    for (let i = 0; i <= LA; i++) for (let j = 0; j <= LO; j++) kugle.push(...tilXYZ(90 - 180 * i / LA, -180 + 360 * j / LO, 0.992));
    for (let i = 0; i < LA; i++) for (let j = 0; j < LO; j++) { const a = i * (LO + 1) + j, b = a + LO + 1; idx.push(a, b, a + 1, b, b + 1, a + 1); }
    const kB = buffer(new Float32Array(kugle)), kI = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, kI); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(idx), gl.STATIC_DRAW);
    const F = 9, lp = land();
    const lData = new Float32Array(lp.length * F), lB = buffer(lData, true);
    const mData = new Float32Array(Math.max(1, punkter.length + 1) * F), mB = buffer(mData, true);
    const bData = new Float32Array(Math.max(1, buer.length * BUE_TRIN) * F), bB = buffer(bData, true);
    /* Alle Cloudflares datacentre som stille mint prikker; dem, der stoppede angreb, står som hvide ruder ovenpå. */
    const angrebsColo = new Set(v.colos.map(c => c.kode)), cf = Object.entries(KLODE.colo).filter(([k]) => !angrebsColo.has(k));
    const cfData = new Float32Array(Math.max(1, cf.length) * F);
    cf.forEach(([, [la, lo]], i) => cfData.set([...tilXYZ(la, lo, 1.004), 3.4, ...FARVER.cf, 0.75, 0], i * F));
    const cfB = buffer(cfData), gB = buffer(new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]));
    const bind = b => {
      gl.bindBuffer(gl.ARRAY_BUFFER, b);
      gl.enableVertexAttribArray(P.a.p); gl.vertexAttribPointer(P.a.p, 3, gl.FLOAT, false, F * 4, 0);
      gl.enableVertexAttribArray(P.a.s); gl.vertexAttribPointer(P.a.s, 1, gl.FLOAT, false, F * 4, 12);
      gl.enableVertexAttribArray(P.a.c); gl.vertexAttribPointer(P.a.c, 4, gl.FLOAT, false, F * 4, 16);
      gl.enableVertexAttribArray(P.a.f); gl.vertexAttribPointer(P.a.f, 1, gl.FLOAT, false, F * 4, 32);
    };

    /* ── landprikkerne ── */
    lp.forEach((p, i) => lData.set([p[0], p[1], p[2], 2.3, ...FARVER.land, 0.62, 0], i * F));
    gl.bindBuffer(gl.ARRAY_BUFFER, lB); gl.bufferSubData(gl.ARRAY_BUFFER, 0, lData);

    /* ── kamera ── */
    const start = punkter.find(m => m.art === 'land') || punkter[0] || null;
    let { yaw, pitch } = start ? tilVinkler(start.xyz) : tilVinkler(tilXYZ(50, 10));
    let maal = null, vYaw = 0, vPitch = 0, traek = null, trukket = false, aktiv = null, beskidt = true;
    const FOV = 0.62;
    let afstand = huskAfstand, maalAfstand = null;
    const klemt = a => Math.max(AFSTAND_MIN, Math.min(AFSTAND_MAKS, a));
    function zoomKnapper() { const a = maalAfstand || afstand; kInd.disabled = a <= AFSTAND_MIN + 1e-3; kUd.disabled = a >= AFSTAND_MAKS - 1e-3; }
    /* ret 1 = ind (tættere på), −1 = ud. faktor bruges af knib (Ctrl + rul) til små trin. */
    function zoom(ret, faktor = ZOOM_TRIN) {
      const ny = klemt((maalAfstand || afstand) / Math.pow(faktor, ret));
      huskAfstand = ny;
      if (stille()) { afstand = ny; maalAfstand = null; beskidt = true; } else maalAfstand = ny;
      zoomKnapper(); vaek();
    }
    let W = 0, H = 0, bw = 0, bh = 0, dpr = 1, mvp = null, rot = null;
    /* Hvor meget et punkt vender mod os (1 = midt for, < 0 = bagsiden). */
    const vend = p => { const u = enhed(p), sy = Math.sin(yaw), cy = Math.cos(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch); return u[1] * sp + (-u[0] * sy + u[2] * cy) * cp; };
    function drejTil(m) {
      const t = tilVinkler(m.xyz);
      while (t.yaw - yaw > Math.PI) t.yaw -= 2 * Math.PI;
      while (t.yaw - yaw < -Math.PI) t.yaw += 2 * Math.PI;
      if (vend(m.xyz) > 0.75) return; // står allerede godt
      if (stille()) { yaw = t.yaw; pitch = t.pitch; beskidt = true; } else maal = t;
      vaek();
    }
    function saetAktiv(m) { if (aktiv !== m) { aktiv = m; vaek(); } }

    /* ── størrelse ── */
    function maalBoks() {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      bw = boks.clientWidth; bh = boks.clientHeight;
      W = Math.max(1, Math.round(bw * dpr)); H = Math.max(1, Math.round(bh * dpr));
      if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
      s.setAttribute('viewBox', `0 0 ${Math.max(1, bw)} ${Math.max(1, bh)}`);
      beskidt = true; vaek();
    }

    /* ── mus og finger: træk drejer; et træk er ikke et klik ── */
    boks.addEventListener('pointerdown', e => { if (e.button !== 0) return; traek = { x: e.clientX, y: e.clientY, id: e.pointerId }; trukket = false; vYaw = vPitch = 0; maal = null; });
    boks.addEventListener('pointermove', e => {
      if (!traek) return;
      const dx = e.clientX - traek.x, dy = e.clientY - traek.y;
      if (!trukket && Math.hypot(dx, dy) < 4) return;
      if (!trukket) { trukket = true; boks.classList.add('vg-traekker'); try { boks.setPointerCapture(traek.id); } catch (x) { } }
      const k = 0.0055 * ((afstand - 1) / 2.6);
      yaw += dx * k; pitch = Math.max(-1.2, Math.min(1.2, pitch + dy * k)); vYaw = dx * k; vPitch = dy * k;
      traek.x = e.clientX; traek.y = e.clientY; beskidt = true; vaek();
    });
    const slip = () => { traek = null; boks.classList.remove('vg-traekker'); if (stille()) { vYaw = vPitch = 0; } vaek(); };
    boks.addEventListener('pointerup', slip);
    boks.addEventListener('pointercancel', slip);
    /* Knib på pegefladen kommer som rul med Ctrl; almindelig rul ruller siden som før. */
    boks.addEventListener('wheel', e => { if (!e.ctrlKey) return; e.preventDefault(); zoom(e.deltaY < 0 ? 1 : -1, 1 + Math.min(0.25, Math.abs(e.deltaY) / 200)); }, { passive: false });
    s.addEventListener('keydown', e => { if (e.metaKey || e.ctrlKey || e.altKey) return; const r = e.key === '+' ? 1 : e.key === '-' || e.key === '−' ? -1 : 0; if (r) { e.preventDefault(); zoom(r); } });
    boks.addEventListener('click', e => { if (trukket) { e.stopPropagation(); e.preventDefault(); trukket = false; } }, true);

    /* ── tegning ── */
    function projicer(p) {
      const x = mvp, w = x[3] * p[0] + x[7] * p[1] + x[11] * p[2] + x[15];
      return [((x[0] * p[0] + x[4] * p[1] + x[8] * p[2] + x[12]) / w * 0.5 + 0.5) * bw, (1 - ((x[1] * p[0] + x[5] * p[1] + x[9] * p[2] + x[13]) / w * 0.5 + 0.5)) * bh];
    }
    /* SVG-mærkerne følger kloden; dem på bagsiden er usynlige og tager ikke musen, men kan stadig få fokus (så drejer kloden). */
    function placer() {
      for (const m of punkter) {
        const [x, y] = projicer(m.xyz), foran = vend(m.xyz) > Math.max(0.12, 1 / afstand + 0.02);
        m.e.setAttribute('cx', x.toFixed(1)); m.e.setAttribute('cy', y.toFixed(1)); m.e.setAttribute('r', Math.max(12, m.d / 2 + 3).toFixed(1));
        m.e.classList.toggle('vg-bag', !foran);
      }
      for (const m of buer) {
        let d = '', ny = true, synlig = 0;
        for (const p of m.pkt) {
          if (vend(p) < Math.max(0.05, 1 / afstand - 0.12)) { ny = true; continue; }
          const [x, y] = projicer(p);
          d += `${ny ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`; ny = false; synlig++;
        }
        m.e.setAttribute('d', d || 'M0 0');
        m.e.classList.toggle('vg-bag', synlig < 3);
      }
    }
    /* Mærkernes farve: koral for angreb, opt.farve for andet (fx Besøgendes blå). */
    const ringF = opt.farve || FARVER.ring, bueF = opt.farve || FARVER.bue;
    function fyldMaerker() {
      const f = FARVER;
      let i = 0;
      for (const m of punkter) {
        const c = m.art === 'land' ? ringF : f.colo;
        mData.set([...m.xyz, m.d, ...c, 1, m.art === 'land' ? 1 : 2], i++ * F);
      }
      if (aktiv && aktiv.art !== 'bue') mData.set([...aktiv.xyz, aktiv.d + 10, ...f.fremhaev, 1, 3], i++ * F);
      gl.bindBuffer(gl.ARRAY_BUFFER, mB); gl.bufferSubData(gl.ARRAY_BUFFER, 0, mData);
      return i;
    }
    function fyldBuer(nu) {
      const f = FARVER, ro = stille();
      buer.forEach((m, b) => {
        const fremhaev = aktiv === m;
        for (let j = 0; j < BUE_TRIN; j++) {
          const t = j / (BUE_TRIN - 1), fase = ro ? 0.5 : ((t * 2.5 - nu * 0.55) % 1 + 1) % 1;
          const a = fremhaev ? 1 : ro ? 0.8 : 0.35 + 0.65 * Math.pow(1 - fase, 2);
          bData.set([...m.pkt[j], m.d * (fremhaev ? 1.7 : 1), ...(fremhaev ? f.fremhaev : bueF), a, 0], (b * BUE_TRIN + j) * F);
        }
      });
      gl.bindBuffer(gl.ARRAY_BUFFER, bB); gl.bufferSubData(gl.ARRAY_BUFFER, 0, bData);
    }
    function tegn(nu) {
      const asp = W / H, prj = persp(FOV, asp, 0.1, 10);
      rot = mul(rotX(pitch), rotY(yaw));
      mvp = mul(prj, mul(flyt(-afstand), rot));
      const px = dpr * Math.max(0.75, Math.min(1.2, Math.min(bw, bh) / 380)) * Math.pow(AFSTAND_MAKS / afstand, 0.6); // tættere på: lidt større prikker, så landet ikke bliver tyndt
      gl.viewport(0, 0, W, H); gl.clearColor(...FARVER.flade, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.useProgram(G.p); gl.bindBuffer(gl.ARRAY_BUFFER, gB); gl.enableVertexAttribArray(G.a.q); gl.vertexAttribPointer(G.a.q, 2, gl.FLOAT, false, 0, 0);
      gl.uniform2f(G.u.asp, asp, 1); gl.uniform1f(G.u.rad, Math.tan(Math.asin(1 / afstand)) / Math.tan(FOV / 2)); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      gl.disableVertexAttribArray(G.a.q);
      gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.disable(gl.BLEND); gl.depthMask(true);
      gl.useProgram(K.p); gl.bindBuffer(gl.ARRAY_BUFFER, kB); gl.enableVertexAttribArray(K.a.p); gl.vertexAttribPointer(K.a.p, 3, gl.FLOAT, false, 0, 0);
      gl.uniformMatrix4fv(K.u.mvp, false, mvp); gl.uniformMatrix4fv(K.u.rot, false, rot);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, kI); gl.drawElements(gl.TRIANGLES, idx.length, gl.UNSIGNED_SHORT, 0);
      gl.disableVertexAttribArray(K.a.p);
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
      gl.useProgram(P.p); gl.uniformMatrix4fv(P.u.mvp, false, mvp); gl.uniformMatrix4fv(P.u.rot, false, rot); gl.uniform1f(P.u.px, px); gl.uniform3fv(P.u.flade, FARVER.flade);
      bind(lB); gl.drawArrays(gl.POINTS, 0, lp.length);
      if (cf.length) { bind(cfB); gl.drawArrays(gl.POINTS, 0, cf.length); }
      if (buer.length) { fyldBuer(nu); bind(bB); gl.drawArrays(gl.POINTS, 0, buer.length * BUE_TRIN); }
      const n = fyldMaerker(); if (n) { bind(mB); gl.drawArrays(gl.POINTS, 0, n); }
      [P.a.p, P.a.s, P.a.c, P.a.f].forEach(a => gl.disableVertexAttribArray(a));
      gl.depthMask(true);
      if (beskidt) { placer(); beskidt = false; }
    }

    /* ── løkken: kører kun, mens noget bevæger sig, og kun når kloden er i syne ── */
    let synligt = true, koerer = false, sidst = 0, lukket = false;
    const bevaeger = () => Boolean(traek || maal || maalAfstand || Math.abs(vYaw) > 1e-4 || Math.abs(vPitch) > 1e-4 || (!stille() && buer.length));
    function frame(ms) {
      if (lukket) return;
      if (!boks.isConnected) { luk(); return; }
      if (!synligt || document.hidden || !W) { koerer = false; return; }
      const nu = ms / 1000, dt = Math.min(0.05, sidst ? nu - sidst : 0);
      if (sidst && nu - sidst < 1 / 31 && !traek && !maal && !maalAfstand) { requestAnimationFrame(frame); return; } // 30 billeder i sekundet er nok
      sidst = nu;
      if (!traek) {
        if (maalAfstand) {
          afstand += (maalAfstand - afstand) * Math.min(1, dt * 6);
          if (Math.abs(maalAfstand - afstand) < 0.002) { afstand = maalAfstand; maalAfstand = null; }
          beskidt = true;
        }
        if (maal) {
          const k = Math.min(1, dt * 4);
          yaw += (maal.yaw - yaw) * k; pitch += (maal.pitch - pitch) * k;
          if (Math.abs(maal.yaw - yaw) < 0.002 && Math.abs(maal.pitch - pitch) < 0.002) { yaw = maal.yaw; pitch = maal.pitch; maal = null; }
          beskidt = true;
        } else if (Math.abs(vYaw) > 1e-4 || Math.abs(vPitch) > 1e-4) {
          yaw += vYaw; pitch = Math.max(-1.2, Math.min(1.2, pitch + vPitch)); vYaw *= 0.9; vPitch *= 0.9; beskidt = true;
        }
      }
      tegn(nu);
      if (bevaeger()) requestAnimationFrame(frame); else koerer = false;
    }
    function vaek() {
      if (lukket || koerer || !synligt || document.hidden) return;
      koerer = true; sidst = 0; requestAnimationFrame(frame);
    }
    const io = new IntersectionObserver(es => { if (!boks.isConnected) return luk(); synligt = es[es.length - 1].isIntersecting; vaek(); });
    const ro = new ResizeObserver(() => { if (!boks.isConnected) return; maalBoks(); });
    const synSkift = () => vaek();
    function luk() {
      if (lukket) return;
      lukket = true; levende.delete(K_);
      io.disconnect(); ro.disconnect();
      document.removeEventListener('visibilitychange', synSkift);
      const x = gl.getExtension('WEBGL_lose_context'); if (x) x.loseContext();
    }
    zoomKnapper();
    const K_ = { boks, luk };
    levende.add(K_);
    io.observe(boks); ro.observe(boks);
    document.addEventListener('visibilitychange', synSkift);
    cv.addEventListener('webglcontextlost', e => { e.preventDefault(); if (lukket) return; luk(); if (boks.isConnected && reserve) reserve(); });
    return boks;
  }

  window.hmKlode = { kan, klode, buePunkter, fraXY, tilXYZ, tilVinkler, data: () => KLODE, farver: { besoeg: FARVER.besoeg } };
})();
