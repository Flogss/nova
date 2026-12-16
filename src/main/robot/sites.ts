import type { CountryCode } from '../../shared/types'

// Sites populaires, sûrs et consultables sans compte : actualités, météo, encyclopédies, recettes, sport, enseignes, services publics.
// Exclus : adultes, jeux d'argent, piratage, cryptomonnaies, raccourcisseurs d'URL.
export const SITES: Record<CountryCode, string[]> = {
  FR: [
    'lemonde.fr', 'lefigaro.fr', 'francetvinfo.fr', '20minutes.fr', 'leparisien.fr', 'ouest-france.fr', 'liberation.fr', 'lequipe.fr',
    'meteofrance.com', 'marmiton.org', 'allocine.fr', 'fr.wikipedia.org', 'cdiscount.com', 'fnac.com', 'darty.com', 'boulanger.com',
    'carrefour.fr', 'leroymerlin.fr', 'decathlon.fr', 'sncf-connect.com', 'pagesjaunes.fr', 'seloger.com', 'doctissimo.fr', '01net.com',
    'numerama.com', 'jeuxvideo.com', 'lesechos.fr', 'bfmtv.com', 'rtl.fr', 'france24.com', 'linternaute.com', 'larousse.fr',
    'service-public.fr', 'laposte.fr', 'journaldesfemmes.fr', '750g.com', 'programme-tv.net', 'ladepeche.fr', 'sudouest.fr', 'la-croix.com',
  ],
  DE: [
    'spiegel.de', 'zeit.de', 'faz.net', 'sueddeutsche.de', 'welt.de', 'tagesschau.de', 'n-tv.de', 'focus.de', 'stern.de', 'handelsblatt.com',
    'wetter.com', 'wetteronline.de', 'de.wikipedia.org', 'chefkoch.de', 'kicker.de', 'sport1.de', 'otto.de', 'mediamarkt.de', 'saturn.de',
    'lidl.de', 'rewe.de', 'dm.de', 'obi.de', 'hornbach.de', 'bahn.de', 'idealo.de', 'chip.de', 'heise.de', 'golem.de', 't-online.de',
    'web.de', 'merkur.de', 'rp-online.de', 'ndr.de', 'wdr.de', 'br.de', 'zdf.de', 'deutschepost.de', 'kaufland.de', 'thalia.de',
  ],
  GB: [
    'bbc.co.uk', 'theguardian.com', 'telegraph.co.uk', 'independent.co.uk', 'dailymail.co.uk', 'thetimes.co.uk', 'news.sky.com',
    'metoffice.gov.uk', 'en.wikipedia.org', 'bbcgoodfood.com', 'skysports.com', 'argos.co.uk', 'tesco.com', 'sainsburys.co.uk', 'asda.com',
    'johnlewis.com', 'marksandspencer.com', 'currys.co.uk', 'boots.com', 'next.co.uk', 'rightmove.co.uk', 'autotrader.co.uk',
    'nationalrail.co.uk', 'gov.uk', 'nhs.uk', 'royalmail.com', 'which.co.uk', 'radiotimes.com', 'mirror.co.uk', 'express.co.uk',
    'standard.co.uk', 'manchestereveningnews.co.uk', 'wickes.co.uk', 'screwfix.com', 'halfords.com', 'ao.com', 'very.co.uk', 'ocado.com',
    'waitrose.com', 'jamieoliver.com',
  ],
  US: [
    'nytimes.com', 'washingtonpost.com', 'cnn.com', 'foxnews.com', 'nbcnews.com', 'usatoday.com', 'npr.org', 'apnews.com', 'reuters.com',
    'weather.com', 'accuweather.com', 'en.wikipedia.org', 'allrecipes.com', 'foodnetwork.com', 'espn.com', 'cbssports.com', 'walmart.com',
    'target.com', 'bestbuy.com', 'homedepot.com', 'lowes.com', 'costco.com', 'macys.com', 'kohls.com', 'cvs.com', 'walgreens.com',
    'zillow.com', 'realtor.com', 'imdb.com', 'rottentomatoes.com', 'usps.com', 'weather.gov', 'cnet.com', 'theverge.com', 'wired.com',
    'people.com', 'forbes.com', 'latimes.com', 'nationalgeographic.com', 'webmd.com', 'mayoclinic.org', 'epicurious.com', 'cbsnews.com',
  ],
  IT: [
    'corriere.it', 'repubblica.it', 'lastampa.it', 'ilsole24ore.com', 'ilfattoquotidiano.it', 'ilgiornale.it', 'ansa.it', 'rainews.it',
    'tg24.sky.it', 'ilmeteo.it', '3bmeteo.com', 'meteo.it', 'it.wikipedia.org', 'giallozafferano.it', 'cucchiaio.it', 'gazzetta.it',
    'corrieredellosport.it', 'tuttosport.com', 'mediaworld.it', 'unieuro.it', 'esselunga.it', 'conad.it', 'carrefour.it', 'leroymerlin.it',
    'decathlon.it', 'trenitalia.com', 'italotreno.com', 'paginegialle.it', 'immobiliare.it', 'idealista.it', 'subito.it', 'libero.it',
    'hdblog.it', 'everyeye.it', 'mymovies.it', 'comingsoon.it', 'treccani.it', 'poste.it', 'ilpost.it', 'ilmessaggero.it', 'fanpage.it',
  ],
  ES: [
    'elpais.com', 'elmundo.es', 'abc.es', 'lavanguardia.com', 'elconfidencial.com', '20minutos.es', 'eldiario.es', 'larazon.es', 'rtve.es',
    'antena3.com', 'telecinco.es', 'lasexta.com', 'aemet.es', 'eltiempo.es', 'es.wikipedia.org', 'recetasgratis.net', 'directoalpaladar.com',
    'marca.com', 'as.com', 'mundodeportivo.com', 'sport.es', 'elcorteingles.es', 'mediamarkt.es', 'pccomponentes.com', 'carrefour.es',
    'mercadona.es', 'lidl.es', 'leroymerlin.es', 'decathlon.es', 'renfe.com', 'idealista.com', 'fotocasa.es', 'paginasamarillas.es',
    'xataka.com', 'genbeta.com', 'sensacine.com', 'rae.es', 'correos.es', 'elperiodico.com', 'publico.es', 'cadenaser.com', 'cope.es',
  ],
  CA: [
    'cbc.ca', 'ctvnews.ca', 'globalnews.ca', 'theglobeandmail.com', 'thestar.com', 'nationalpost.com', 'cp24.com', 'theweathernetwork.com',
    'weather.gc.ca', 'canada.ca', 'en.wikipedia.org', 'ricardocuisine.com', 'tsn.ca', 'sportsnet.ca', 'canadiantire.ca', 'bestbuy.ca',
    'walmart.ca', 'costco.ca', 'homedepot.ca', 'shoppersdrugmart.ca', 'realtor.ca', 'kijiji.ca', 'lapresse.ca', 'ledevoir.com',
    'radio-canada.ca', 'journaldemontreal.com', 'meteomedia.com', 'macleans.ca',
  ],
  CH: [
    'nzz.ch', 'tagesanzeiger.ch', '20min.ch', 'blick.ch', 'srf.ch', 'watson.ch', 'letemps.ch', 'rts.ch', '24heures.ch', 'tdg.ch', 'lematin.ch',
    'meteoswiss.admin.ch', 'meteonews.ch', 'de.wikipedia.org', 'fr.wikipedia.org', 'bettybossi.ch', 'migros.ch', 'coop.ch', 'digitec.ch',
    'galaxus.ch', 'manor.ch', 'interdiscount.ch', 'sbb.ch', 'local.ch', 'homegate.ch', 'post.ch', 'ch.ch', 'swissinfo.ch', 'tutti.ch',
  ],
  BE: [
    'lesoir.be', 'lalibre.be', 'dhnet.be', 'rtbf.be', 'rtl.be', '7sur7.be', 'sudinfo.be', 'lavenir.net', 'hln.be', 'nieuwsblad.be',
    'standaard.be', 'demorgen.be', 'vrt.be', 'meteo.be', 'fr.wikipedia.org', 'nl.wikipedia.org', 'colruyt.be', 'delhaize.be', 'krefel.be',
    'vandenborre.be', 'mediamarkt.be', 'belgiantrain.be', 'immoweb.be', 'bpost.be', 'belgium.be', '2dehands.be', 'sporza.be',
  ],
  NL: [
    'nu.nl', 'nos.nl', 'telegraaf.nl', 'ad.nl', 'volkskrant.nl', 'nrc.nl', 'trouw.nl', 'parool.nl', 'rtlnieuws.nl', 'buienradar.nl',
    'weeronline.nl', 'knmi.nl', 'nl.wikipedia.org', 'ah.nl', 'jumbo.com', 'bol.com', 'coolblue.nl', 'mediamarkt.nl', 'hema.nl', 'praxis.nl',
    'gamma.nl', 'ns.nl', 'funda.nl', 'marktplaats.nl', 'postnl.nl', 'rijksoverheid.nl', 'tweakers.net', 'vi.nl',
  ],
  PT: [
    'publico.pt', 'expresso.pt', 'observador.pt', 'jn.pt', 'dn.pt', 'cmjornal.pt', 'rtp.pt', 'sicnoticias.pt', 'ipma.pt', 'pt.wikipedia.org',
    'record.pt', 'ojogo.pt', 'abola.pt', 'continente.pt', 'worten.pt', 'fnac.pt', 'pingodoce.pt', 'cp.pt', 'idealista.pt', 'olx.pt', 'ctt.pt',
    'sapo.pt', '24kitchen.pt',
  ],
  PL: [
    'onet.pl', 'wp.pl', 'interia.pl', 'gazeta.pl', 'tvn24.pl', 'rp.pl', 'polsatnews.pl', 'pap.pl', 'twojapogoda.pl', 'pl.wikipedia.org',
    'kwestiasmaku.com', 'sport.pl', 'allegro.pl', 'ceneo.pl', 'mediaexpert.pl', 'euro.com.pl', 'empik.com', 'castorama.pl', 'intercity.pl',
    'otodom.pl', 'olx.pl', 'gov.pl', 'filmweb.pl',
  ],
  AT: [
    'derstandard.at', 'diepresse.com', 'krone.at', 'kurier.at', 'orf.at', 'heute.at', 'oe24.at', 'kleinezeitung.at', 'wetter.at',
    'de.wikipedia.org', 'ichkoche.at', 'gutekueche.at', 'laola1.at', 'billa.at', 'spar.at', 'hofer.at', 'mediamarkt.at', 'oebb.at',
    'willhaben.at', 'post.at', 'oesterreich.gv.at', 'geizhals.at',
  ],
  IE: [
    'rte.ie', 'irishtimes.com', 'independent.ie', 'thejournal.ie', 'irishexaminer.com', 'breakingnews.ie', 'met.ie', 'en.wikipedia.org',
    'tesco.ie', 'dunnesstores.com', 'supervalu.ie', 'harveynorman.ie', 'currys.ie', 'irishrail.ie', 'daft.ie', 'donedeal.ie', 'anpost.ie',
    'gov.ie', 'citizensinformation.ie', 'the42.ie',
  ],
  SE: [
    'aftonbladet.se', 'expressen.se', 'dn.se', 'svd.se', 'svt.se', 'sverigesradio.se', 'gp.se', 'smhi.se', 'klart.se', 'sv.wikipedia.org',
    'ica.se', 'coop.se', 'elgiganten.se', 'netonnet.se', 'clasohlson.com', 'sj.se', 'hemnet.se', 'blocket.se', 'postnord.se', '1177.se',
    'prisjakt.nu', 'sweclockers.com',
  ],
}

// shortcut: heuristique sans la liste des suffixes publics (PSL) — suffisante pour compter les domaines visités, passer à tldts si besoin de précision.
/** Domaine « enregistrable » d'un hôte : m.lemonde.fr → lemonde.fr, news.bbc.co.uk → bbc.co.uk. */
export function baseDomain(host: string): string {
  const h = host.toLowerCase().replace(/\.$/, '').replace(/^www\./, '')
  if (/^[\d.]+$/.test(h) || h.includes(':')) return h
  const labels = h.split('.')
  const keep = labels.length > 2 && /^(co|com|org|net|gov|ac|edu|gv|or)\.[a-z]{2}$/.test(labels.slice(-2).join('.')) ? 3 : 2
  return labels.slice(-keep).join('.')
}
