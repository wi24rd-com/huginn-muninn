//! Søg efter opdatering (V-OPDAT.1): ét kald til GitHub, kun når brugeren trykker på »Søg efter opdatering« under Om. Intet ved start,
//! i baggrunden, i den daglige kørsel eller fra menulinjen: den eneste vej hertil er kommandoen `opdatering_soeg` (testes nedenfor).
//! Kaldet har sin egen klient, bygget uden noget fra `cf`: ingen Authorization-header (API Tokenet findes slet ikke her), ingen
//! cookies (reqwest er bygget uden `cookies`), ingen omdirigeringer, kun HTTPS, kort tidsgrænse og loft over svarets størrelse.
//! User-Agent er programmets navn uden version. Adressen er én konstant; intet fra brugeren eller fra svaret indgår i en adresse.
//! Af svaret læses kun versionsnummeret (`tag_name`), og det skal passe `^v?[0-9]+\.[0-9]+\.[0-9]+$`; alt andet er "kunne ikke tjekke".
//! Programmet henter og installerer intet.
//!
//! GitHubs "Get the latest release" (docs.github.com/en/rest/releases/releases#get-the-latest-release): `GET /repos/{owner}/{repo}/releases/latest`
//! giver "the most recent non-prerelease, non-draft release"; svaret har `tag_name`, `draft` og `prerelease`. Anonyme kald: 60 i timen
//! pr. IP-adresse; er grænsen nået, svarer GitHub 403 eller 429 (docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api).
use std::sync::LazyLock;
use std::time::Duration;

use regex::Regex;
use serde::Serialize;
use serde_json::Value;

/// GitHubs API for den nyeste udgivelse. Den eneste adresse, programmet selv kalder uden for Cloudflare.
pub const ADRESSE: &str = "https://api.github.com/repos/wi24rd-com/huginn-muninn/releases/latest";
/// Udgivelsessiden, som »Åbn udgivelsen« åbner i brugerens browser. Altid denne; aldrig en adresse fra svaret.
pub const UDGIVELSEN: &str = "https://github.com/wi24rd-com/huginn-muninn/releases/latest";
/// User-Agent: programmets navn uden version (det mest konservative; GitHub får ikke at vide, hvilken udgave der spørger).
const NAVN: &str = "huginn-muninn";
const TIDSGRAENSE: Duration = Duration::from_secs(10);
const FORBINDELSE: Duration = Duration::from_secs(5);
/// Svaret om én udgivelse er nogle få KB (plus udgivelsesteksten); et større svar læses ikke.
const MAKS_BYTES: usize = 256 * 1024;
/// Programmets egen version (samme som `tauri.conf.json`, som Om viser).
pub const EGEN: &str = env!("CARGO_PKG_VERSION");

#[derive(Serialize, Debug, Clone, Copy, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum Tilstand {
    /// Programmet er den nyeste udgave, eller nyere end udgivelsen (en udviklingsudgave).
    Nyeste,
    Ny,
    /// Ingen forbindelse, grænsen nået, eller et svar, der ikke er et gyldigt versionsnummer.
    KunneIkke,
}

/// Svaret til webvisningen. `ny` står kun ved `Ny` og er altid tre tal adskilt af punktum (aldrig tekst fra svaret som sådan).
#[derive(Serialize, Debug, Clone, PartialEq, Eq)]
pub struct Udfald {
    pub tilstand: Tilstand,
    pub ny: Option<String>,
    pub egen: &'static str,
}

/// `[major, minor, patch]` fra fx `v1.10.0`. Kun ASCII-cifre; et tal, der ikke kan være en u64, er ingen version. Ren funktion.
pub fn version(s: &str) -> Option<[u64; 3]> {
    static FORM: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"^v?([0-9]+)\.([0-9]+)\.([0-9]+)$").expect("fast mønster"));
    let m = FORM.captures(s)?;
    Some([m[1].parse().ok()?, m[2].parse().ok()?, m[3].parse().ok()?])
}

/// Den nyeste udgaves version fra svarets krop. Kladder og forhåndsudgaver tæller ikke (GitHub giver dem ikke her; kommer de alligevel,
/// er svaret uventet). Ren funktion.
pub fn tolk(krop: &[u8]) -> Option<[u64; 3]> {
    let j: Value = serde_json::from_slice(krop).ok()?;
    let o = j.as_object()?;
    if o.get("draft").and_then(Value::as_bool) != Some(false) || o.get("prerelease").and_then(Value::as_bool) != Some(false) {
        return None;
    }
    version(o.get("tag_name")?.as_str()?)
}

/// Sammenligningen som tal (1.10.0 > 1.9.0). Kan programmets egen version ikke læses, kan intet siges. Ren funktion.
pub fn udfald(nyeste: Option<[u64; 3]>, egen: &'static str) -> Udfald {
    let kunne_ikke = Udfald {
        tilstand: Tilstand::KunneIkke,
        ny: None,
        egen,
    };
    let (Some(n), Some(e)) = (nyeste, version(egen)) else {
        return kunne_ikke;
    };
    if n > e {
        Udfald {
            tilstand: Tilstand::Ny,
            ny: Some(format!("{}.{}.{}", n[0], n[1], n[2])),
            egen,
        }
    } else {
        Udfald {
            tilstand: Tilstand::Nyeste,
            ny: None,
            egen,
        }
    }
}

/// Alt ved klienten undtagen "kun HTTPS" (som `klient` lægger på), så testene kan prøve den mod en lokal server uden TLS.
fn bygger() -> reqwest::ClientBuilder {
    reqwest::Client::builder()
        .redirect(reqwest::redirect::Policy::none())
        .referer(false)
        .timeout(TIDSGRAENSE)
        .connect_timeout(FORBINDELSE)
        .user_agent(NAVN)
}

fn klient() -> reqwest::Result<reqwest::Client> {
    bygger().https_only(true).build()
}

/// Ét GET. Alt andet end 200 med en krop under loftet og et gyldigt versionsnummer er `None`.
async fn hent(klient: &reqwest::Client, adresse: &'static str) -> Option<[u64; 3]> {
    let mut r = klient
        .get(adresse)
        .header(reqwest::header::ACCEPT, "application/vnd.github+json")
        .send()
        .await
        .ok()?;
    if r.status().as_u16() != 200 || r.content_length().is_some_and(|n| n > MAKS_BYTES as u64) {
        return None;
    }
    let mut krop = Vec::new();
    while let Some(stykke) = r.chunk().await.ok()? {
        if krop.len() + stykke.len() > MAKS_BYTES {
            return None;
        }
        krop.extend_from_slice(&stykke);
    }
    tolk(&krop)
}

/// Tjekket bag knappen. Kaldes kun fra kommandoen `opdatering_soeg` i lib.rs.
pub async fn soeg() -> Udfald {
    let nyeste = match klient() {
        Ok(k) => hent(&k, ADRESSE).await,
        Err(_) => None,
    };
    udfald(nyeste, EGEN)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::{Read, Write};
    use std::net::TcpListener;
    use std::sync::{Arc, Mutex};

    #[test]
    fn versionen_skal_passe_formen() {
        assert_eq!(version("1.2.0"), Some([1, 2, 0]));
        assert_eq!(version("v1.10.0"), Some([1, 10, 0]));
        assert_eq!(version("v0.0.1"), Some([0, 0, 1]));
        for skaev in [
            "",
            "v",
            "1.2",
            "1.2.0.1",
            "V1.2.0",
            "vv1.2.0",
            " 1.2.0",
            "1.2.0 ",
            "1.2.0-beta",
            "1.2.0\n",
            "1.-2.0",
            "1.2.x",
            "١.٢.٠",
            "1.2.99999999999999999999999",
            "https://github.com/x/1.2.0",
        ] {
            assert_eq!(version(skaev), None, "{skaev:?}");
        }
    }

    #[test]
    fn versionerne_sammenlignes_som_tal() {
        let ny = |n: &str, e: &'static str| udfald(version(n), e);
        assert_eq!(ny("1.10.0", "1.9.0").tilstand, Tilstand::Ny);
        assert_eq!(ny("1.10.0", "1.9.0").ny.as_deref(), Some("1.10.0"));
        assert_eq!(ny("v2.0.0", "1.99.99").ny.as_deref(), Some("2.0.0"));
        assert_eq!(ny("1.2.1", "1.2.0").tilstand, Tilstand::Ny);
        assert_eq!(ny("1.9.0", "1.10.0").tilstand, Tilstand::Nyeste);
        assert_eq!(ny("v1.2.0", "1.2.0").tilstand, Tilstand::Nyeste);
        // Programmet er nyere end udgivelsen (1.2.0 mod den udgivne 1.1.0): en udviklingsudgave, behandles som nyeste.
        assert_eq!(
            ny("v1.1.0", "1.2.0"),
            Udfald {
                tilstand: Tilstand::Nyeste,
                ny: None,
                egen: "1.2.0"
            }
        );
        // Ingen version fra GitHub, eller en egen version, der ikke kan læses.
        assert_eq!(udfald(None, "1.2.0").tilstand, Tilstand::KunneIkke);
        assert_eq!(udfald(Some([9, 9, 9]), "dev").tilstand, Tilstand::KunneIkke);
        assert!(version(EGEN).is_some(), "Cargo.toml har en version på formen x.y.z");
    }

    #[test]
    fn kun_versionsnummeret_laeses_af_svaret() {
        let ok = br#"{"tag_name":"v1.1.0","name":"<b>Ny!</b>","html_url":"https://github.com/andet/sted","draft":false,"prerelease":false,"body":"klik her"}"#;
        assert_eq!(tolk(ok), Some([1, 1, 0]));
        for skaev in [
            &br#"{"tag_name":"v1.1.0","draft":true,"prerelease":false}"#[..],
            br#"{"tag_name":"v1.1.0","draft":false,"prerelease":true}"#,
            br#"{"tag_name":"v1.1.0"}"#,
            br#"{"tag_name":"v1.1.0-rc.1","draft":false,"prerelease":false}"#,
            br#"{"tag_name":1,"draft":false,"prerelease":false}"#,
            br#"{"message":"API rate limit exceeded"}"#,
            br#"[{"tag_name":"v1.1.0","draft":false,"prerelease":false}]"#,
            b"<html>",
            b"",
        ] {
            assert_eq!(tolk(skaev), None, "{}", String::from_utf8_lossy(skaev));
        }
    }

    #[test]
    fn adressen_er_den_faste() {
        assert_eq!(ADRESSE, "https://api.github.com/repos/wi24rd-com/huginn-muninn/releases/latest");
        assert_eq!(UDGIVELSEN, "https://github.com/wi24rd-com/huginn-muninn/releases/latest");
        // Uden for testene står ingen anden adresse i filen, og kun `soeg` kalder `hent`, med konstanten.
        let kode = include_str!("opdatering.rs").split("#[cfg(test)]").next().unwrap();
        let adresser: Vec<_> = kode.match_indices("https://").map(|(i, _)| &kode[i..i + 30]).collect();
        assert_eq!(adresser.len(), 2, "{adresser:?}"); // de to konstanter
        assert_eq!(kode.matches("hent(&").count(), 1);
        assert!(kode.contains("hent(&k, ADRESSE)"));
        assert_eq!(
            kode.matches(".get(").count() - kode.matches("o.get(").count(),
            1,
            "ét GET (resten er `o.get` i tolk)"
        );
        assert!(kode.contains(".get(adresse)"));
        // Intet fra Cloudflare-klienten eller tokenet.
        for ord in [
            "cf::",
            "Hemmelig",
            "bearer_auth",
            "basic_auth",
            "Klient",
            "token::",
            "AUTHORIZATION",
            "cookie_store",
        ] {
            assert!(!kode.contains(ord), "{ord}");
        }
    }

    /// Den eneste vej til tjekket er kommandoen bag knappen: `opdatering::soeg` kaldes ét sted i hele src/, inde i `opdatering_soeg`,
    /// og kommandoen nævnes kun der og i `generate_handler!` (ikke i setup, agenten, den daglige kørsel eller menulinjen).
    #[test]
    fn kun_kommandoen_bag_knappen_kalder_tjekket() {
        fn filer(d: &std::path::Path, ud: &mut Vec<std::path::PathBuf>) {
            for e in std::fs::read_dir(d).unwrap() {
                let p = e.unwrap().path();
                if p.is_dir() {
                    filer(&p, ud);
                } else if p.extension().is_some_and(|x| x == "rs") {
                    ud.push(p);
                }
            }
        }
        let src = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("src");
        let mut alle = Vec::new();
        filer(&src, &mut alle);
        assert!(alle.len() > 20);
        let mut kald = Vec::new();
        for f in &alle {
            let k = std::fs::read_to_string(f).unwrap();
            let navn = f.strip_prefix(&src).unwrap().to_string_lossy().into_owned();
            if navn == "opdatering.rs" {
                continue;
            }
            for (i, _) in k.match_indices("opdatering::soeg") {
                kald.push((navn.clone(), i));
            }
            if navn != "lib.rs" {
                assert!(
                    !k.contains("opdatering::") && !k.contains("opdatering_soeg"),
                    "{navn} rører tjekket"
                );
            }
        }
        assert_eq!(kald.len(), 1, "{kald:?}");
        let lib = std::fs::read_to_string(src.join("lib.rs")).unwrap();
        let (_, i) = kald[0];
        let fn_start = lib.find("async fn opdatering_soeg()").expect("kommandoen findes");
        let fn_slut = fn_start + lib[fn_start..].find("\n}\n").unwrap();
        assert!(fn_start < i && i < fn_slut, "kaldet står inde i kommandoen");
        assert_eq!(lib.matches("opdatering_soeg").count(), 2, "definitionen og generate_handler!");
        let handler = &lib[lib.find("generate_handler![").unwrap()..];
        assert!(handler[..handler.find("])").unwrap()].contains("opdatering_soeg"));
        let build = std::fs::read_to_string(std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("build.rs")).unwrap();
        assert!(build.contains("\"opdatering_soeg\""));
    }

    /// En lokal server, der svarer `svar` på hver forespørgsel og husker forespørgslerne (rå tekst).
    fn server(svar: Vec<u8>) -> (&'static str, Arc<Mutex<Vec<String>>>) {
        let l = TcpListener::bind("127.0.0.1:0").unwrap();
        let adr: &'static str = Box::leak(format!("http://{}/repos/x/y/releases/latest", l.local_addr().unwrap()).into_boxed_str());
        let set = Arc::new(Mutex::new(Vec::new()));
        let s2 = set.clone();
        std::thread::spawn(move || {
            for c in l.incoming() {
                let mut c = c.unwrap();
                let mut buf = Vec::new();
                let mut b = [0u8; 1024];
                while !buf.windows(4).any(|w| w == b"\r\n\r\n") {
                    let n = c.read(&mut b).unwrap();
                    if n == 0 {
                        break;
                    }
                    buf.extend_from_slice(&b[..n]);
                }
                s2.lock().unwrap().push(String::from_utf8_lossy(&buf).into_owned());
                let _ = c.write_all(&svar);
            }
        });
        (adr, set)
    }

    fn http(status: &str, ekstra: &str, krop: &[u8]) -> Vec<u8> {
        let mut v = format!(
            "HTTP/1.1 {status}\r\nConnection: close\r\nContent-Length: {}\r\n{ekstra}\r\n",
            krop.len()
        )
        .into_bytes();
        v.extend_from_slice(krop);
        v
    }

    #[tokio::test]
    async fn klienten_sender_intet_token_og_kun_navnet() {
        let (adr, set) = server(http("200 OK", "", br#"{"tag_name":"v1.1.0","draft":false,"prerelease":false}"#));
        assert_eq!(hent(&bygger().build().unwrap(), adr).await, Some([1, 1, 0]));
        let set = set.lock().unwrap();
        assert_eq!(set.len(), 1);
        let f = set[0].to_ascii_lowercase();
        assert!(f.starts_with("get /repos/x/y/releases/latest http/1.1\r\n"), "{f}");
        assert!(!f.contains("authorization"), "{f}");
        assert!(!f.contains("cookie"), "{f}");
        assert!(!f.contains("referer"), "{f}");
        assert!(f.contains("\r\nuser-agent: huginn-muninn\r\n"), "{f}");
        assert!(f.contains("\r\naccept: application/vnd.github+json\r\n"), "{f}");
        assert!(!f.contains(EGEN), "versionen står ikke i forespørgslen: {f}");
    }

    #[tokio::test]
    async fn klienten_foelger_ikke_omdirigeringer() {
        let (andet, andet_set) = server(http("200 OK", "", br#"{"tag_name":"v9.9.9","draft":false,"prerelease":false}"#));
        let (adr, set) = server(http("302 Found", &format!("Location: {andet}\r\n"), b""));
        assert_eq!(hent(&bygger().build().unwrap(), adr).await, None);
        assert_eq!(set.lock().unwrap().len(), 1);
        assert_eq!(andet_set.lock().unwrap().len(), 0, "omdirigeringen blev ikke fulgt");
    }

    #[tokio::test]
    async fn graensen_og_skaeve_svar_er_kunne_ikke() {
        let ok = br#"{"tag_name":"v1.1.0","draft":false,"prerelease":false}"#;
        for svar in [
            http(
                "403 Forbidden",
                "x-ratelimit-remaining: 0\r\n",
                br#"{"message":"API rate limit exceeded"}"#,
            ),
            http("429 Too Many Requests", "retry-after: 60\r\n", ok),
            http("404 Not Found", "", br#"{"message":"Not Found"}"#),
            http("500 Internal Server Error", "", ok),
            http("200 OK", "", &vec![b' '; MAKS_BYTES + 1]),
        ] {
            let (adr, _) = server(svar);
            assert_eq!(hent(&bygger().build().unwrap(), adr).await, None);
        }
        // Uden Content-Length (strømmet krop over loftet) læses heller ikke mere end loftet.
        let mut stor = b"HTTP/1.1 200 OK\r\nConnection: close\r\n\r\n".to_vec();
        stor.extend(std::iter::repeat_n(b' ', MAKS_BYTES + 10));
        let (adr, _) = server(stor);
        assert_eq!(hent(&bygger().build().unwrap(), adr).await, None);
    }

    #[tokio::test]
    async fn den_rigtige_klient_vil_kun_https() {
        let (adr, set) = server(http("200 OK", "", br#"{"tag_name":"v1.1.0","draft":false,"prerelease":false}"#));
        assert_eq!(hent(&klient().unwrap(), adr).await, None);
        assert_eq!(set.lock().unwrap().len(), 0, "intet kald over http");
    }

    #[test]
    fn udfaldet_til_webvisningen() {
        let j = serde_json::to_value(udfald(Some([1, 10, 0]), "1.9.0")).unwrap();
        assert_eq!(j, serde_json::json!({"tilstand": "ny", "ny": "1.10.0", "egen": "1.9.0"}));
        let j = serde_json::to_value(udfald(None, "1.9.0")).unwrap();
        assert_eq!(j, serde_json::json!({"tilstand": "kunne_ikke", "ny": null, "egen": "1.9.0"}));
    }

    /// Live mod GitHub: kun med HM_LIVE_OPDAT=1 (ikke i den almindelige kørsel). Skriver kun statuskoden og versionsnummeret.
    #[tokio::test]
    async fn live_mod_github() {
        if std::env::var("HM_LIVE_OPDAT").as_deref() != Ok("1") {
            return;
        }
        let r = klient()
            .unwrap()
            .get(ADRESSE)
            .header(reqwest::header::ACCEPT, "application/vnd.github+json")
            .send()
            .await
            .unwrap();
        let status = r.status().as_u16();
        let v = tolk(&r.bytes().await.unwrap());
        println!("LIVE status={status} version={v:?}");
        println!("LIVE soeg={:?}", soeg().await);
    }
}
