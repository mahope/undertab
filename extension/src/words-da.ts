/** Every text the user reads, in Danish. The keys are those of `words-en.ts`. */
import type { Asked } from "./status.js"
import type { Words } from "./words-en.js"

const many = (n: number, one: string, more: string) => (n === 1 ? `1 ${one}` : `${n.toLocaleString("da")} ${more}`)
const times = (n: number) => (n === 1 ? "én gang" : `${n} gange`)
/** "a, b og c" */
const list = (all: string[]) => new Intl.ListFormat("da").format(all)

export const da: Words = {
  language: "da",
  name: "Undertab",
  badge: { stopped: "fra", title: "Undertab", titleWorking: "Undertab: der er agenter i gang", titleStopped: "Undertab: alle agenter er stoppet", titleWaiting: (n) => `Undertab: ${n === 1 ? "1 ting venter" : `${n} ting venter`} på dig` },
  notice: {
    ask: (agent, site) => `${agent} beder om lov på ${site}`,
    askBody: (action, text) => `${{ Click: "Klik", Check: "Ændring", Submit: "Send formularen", Upload: "Upload af filer", Download: "Download af en fil" }[action]}${text ? `: »${text}«` : ""}. Åbn Undertab for at svare.`,
    user: (agent, site) => `${agent} har brug for dig${site ? ` på ${site}` : ""}`,
    userBody: (agent, message) => `${agent} skriver: »${message}«`,
  },
  broken: "Det kunne Undertab ikke gøre. Prøv igen, eller luk vinduet og åbn det på ny. Browseren skriver:",
  silent: "Undertab svarer ikke. Luk vinduet, og åbn det igen.",
  loading: "Henter, hvad dine agenter laver",
  hidden: "Der var skjulte tegn i teksten. De er fjernet.",
  copy: "Kopiér", copied: "Kopieret",
  quote: ["»", "«"],
  stop: {
    button: "Stop alle agenter", hint: (key) => (key ? `Eller tryk ${key}` : "Du kan give den en tast i browserens indstillinger for udvidelsesgenveje"),
    stopped: "Alle agenter er stoppet", stoppedText: "De kan ikke gøre noget, før du lader dem fortsætte. Det gælder også efter en genstart.", resume: "Lad agenterne fortsætte",
  },
  pause: { button: "Pause", of: (agent) => `Sæt ${agent} på pause`, resume: "Fortsæt", resumeOf: (agent) => `Fortsæt ${agent}` },
  panel: {
    settings: "Indstillinger", history: "Historik",
    waits: (n) => (n === 1 ? "1 ting venter på dig" : `${n} ting venter på dig`),
    working: (n) => (n === 1 ? "1 agent er i gang" : `${n} agenter er i gang`),
    quiet: "Her er roligt", quietText: "Ingen agenter er i gang. Når en af dem har brug for dig, får ikonet et mærke.",
    noAgents: "Ingen agenter endnu", noAgentsText: "Giv din første agent et navn og en nøgle. Så kan den arbejde i faner under dine.", addAgent: "Tilføj en agent",
    agents: "Agenter", see: (agent) => `Vis fanen, som ${agent} har`,
    offline: "Agenterne kan ikke nå browseren", offlineText: "Undertab-programmet kører ikke. Skriv dette én gang på denne computer, og genstart så browseren:", offlineWhy: "Browserens egen besked",
    more: (n) => `${many(n, "spørgsmål mere venter", "spørgsmål mere venter")} bag dette`,
    choose: "Vælg, hvad nye agenter må", chooseText: "Indtil da spørger de, før de køber, sender, sletter eller offentliggør noget.", chooseButton: "Vælg nu",
  },
  doing: {
    open: "Åbner {site}", close: "Lukker en fane", read: "Læser {site}", wait: "Venter på, at {site} er klar", screenshot: "Tager et billede af {site}", fill: "Udfylder en formular på {site}", select: "Vælger i en liste på {site}",
    check: "Ændrer et kryds på {site}", click: "Klikker på {site}", submit: "Sender en formular på {site}", upload: "Uploader til {site}", download: "Downloader fra {site}", script: "Kører kode på {site}",
  },
  state: {
    some: "Arbejder på {site}", none: "Arbejder", yours: "Venter, mens du har fanen", asks: "Venter på dit svar", refused: "Blev afvist på {site}: {why}", idle: (when) => `Sidst i gang ${when}`, never: "Har ikke været her endnu", stopped: "Stoppet", paused: "Sat på pause af dig",
  },
  span: { now: "under 1 min.", minutes: (n) => `${n} min.`, hours: (h, m) => (m ? `${h} t. ${m} min.` : `${h} t.`), days: (n) => many(n, "dag", "dage") },
  ask: {
    title: (agent, action: Asked["action"]) => ({ Click: `${agent} vil klikke på`, Check: `${agent} vil ændre`, Submit: `${agent} vil sende en formular`, Upload: `${agent} vil uploade`, Download: `${agent} vil downloade` })[action],
    noText: "en knap uden navn", form: "formularen på siden",
    also: "Hedder også", frame: "I en ramme fra", context: "I boksen omkring står der", leads: { link: "Fører til", form: "Sender til" }, files: "Filer", tab: "Se fanen", elsewhere: { link: "Det fører til et andet websted: {site}", form: "Det bliver sendt til et andet websted: {site}" },
    details: "Detaljer",
    yes: "Tillad én gang", no: "Tillad ikke", wait: "Du kan tillade om et øjeblik", left: (minutes) => (minutes < 1 ? "Under et minut tilbage" : `${many(minutes, "minut", "minutter")} tilbage`),
    gone: "Spørgsmålet er væk. Intet blev tilladt.",
    reasons: {
      always_asks: "Det bliver der altid spurgt om.", final_word: "Teksten tyder på, at den køber, sender, sletter eller offentliggør noget.", final_target: "Adressen tyder på, at den køber, sender, sletter eller offentliggør noget.",
      final_context: "Boksen omkring den handler om noget, der ikke kan fortrydes.", changed_form: "Den sender en formular, der er udfyldt eller ændret.", no_label: "Den har ingen tekst, der siger, hvad den gør.",
      unplaced: "Undertab kan ikke se, hvad den gør.", unnamed_image: "Den viser et billede uden navn.", loose_changes: "Der er ændret felter på siden, og den kan sende dem.",
    },
  },
  handover: {
    title: (agent) => `${agent} har brug for dig`, says: (agent) => `Besked fra ${agent}`, visit: "Gå til fanen", continue: "Fortsæt", keep: "Behold fanen",
    text: "Agenten kan ikke se fanen, mens du har den. Fortsæt giver den tilbage. Behold fanen gør den til din.",
    here: "Du er i fanen nu. Tryk Fortsæt, når du er færdig.",
    gone: "Fanen er allerede givet tilbage, beholdt eller lukket.",
  },
  finals: {
    OnItsOwn: { title: "Spørg aldrig", text: "Klarer hele opgaven selv, også når den køber, sender, sletter eller offentliggør. Du hører kun fra den, når den ikke kan komme videre uden dig." },
    AskFirst: { title: "Spørg først", text: "Venter på dit ja, før den køber, sender, sletter eller offentliggør noget." },
  },
  settings: {
    title: "Indstillinger", agents: "Agenter", agentsText: "Vælg for hver agent, om den må gøre ting færdige uden dig.", sites: "Websteder", clicks: "Rigtige klik", history: "Historik", language: "Sprog",
    add: "Tilføj en agent", id: "Navn", idHint: "Små bogstaver, tal og bindestreg, fx mail-hjaelper", idBad: "Brug 1 til 64 små bogstaver fra a til z, tal og bindestreger, og begynd med et bogstav eller et tal.", idTaken: "Der er allerede en agent med det navn.",
    newAgents: "Nye agenter", newAgentsText: "Det, en agent får, når du tilføjer den. Dem, du allerede har, bliver, som de er.", newAgentsNow: (finals) => `Begynder med »${finals}«`, newAgentsNone: "Ikke valgt endnu, så de spørger først",
    secret: (id) => `Forbind ${id}`, secretText: "Der vises intet, når du indsætter den. Tryk bare Enter. Nøglen vises kun denne ene gang. Undertab kan ikke vise den igen, men du kan altid lave en ny.",
    stepRun: "Start kommandoen, der gemmer nøglen", stepKey: "Kopiér nøglen, og indsæt den, når kommandoen spørger", stepTry: "Prøv den", platform: "Agenten kører på",
    platforms: { mac: "Mac", windows: "Windows", linux: "Linux", server: "En server, over ssh" },
    runMac: "Skriv dette i Terminal. Så spørger den efter nøglen.", runWindows: "Skriv dette i PowerShell. Så spørger den efter nøglen.", runLinux: "Skriv dette i en terminal på denne computer. Så spørger den efter nøglen.", runServer: "Skriv dette på denne computer, altså den med browseren. Så spørger den efter nøglen. README fortæller, hvordan serveren så forbinder over ssh.",
    tryText: "Skriv dette, eller lad agenten gå i gang.", copyKey: "Kopiér nøglen", copyCommand: "Kopiér kommandoen",
    waitingFor: (id) => `Venter på at høre fra ${id}`, connected: (id) => `${id} er forbundet`, connectedText: "Den kan gå i gang. Du kan se, hvad den laver, under ikonet.", secretDone: "Færdig",
    none: "Ingen agenter endnu", noneText: "Giv en agent et navn ovenfor, så får den sin egen nøgle.",
    rights: "Rettigheder", rightsOf: (id) => `Rettigheder for ${id}`, level: "Hvad den må", readWrite: "Læse og ændre sider", readOnly: "Kun læse sider", scope: "På hvilke websteder", everywhere: "Alle websteder, der ikke er lukkede", only: "Kun disse websteder", onlyHint: "Ét websted på hver linje, fx butik.example. Alt under det tæller med.",
    until: "Adgangen slutter", forever: "Aldrig", at: "På en dato", ends: (date) => `Slutter ${date}`, script: "Må køre sin egen kode på", scriptHint: "Ét websted på hver linje. Tomt betyder ingen steder. Kode kan gøre alt på en side, også det, du ellers ville blive spurgt om.", scriptBuild: "Denne udgave kan ikke køre kode endnu. Retten bliver gemt til en, der kan.",
    save: "Gem", saved: "Gemt", unsaved: "Ikke gemt endnu", bad: "Et af webstederne kan ikke læses, så intet er ændret. Skriv dem som butik.example, ét på hver linje.", moved: "Agenten er ændret i et andet vindue, så intet er gemt. Genindlæs siden, og prøv igen.", noDate: "Vælg den sidste dag, den må have adgang.",
    ended: "Adgangen er slut", newKey: "Ny nøgle", newKeyAsk: "Den gamle nøgle holder op med at virke med det samme.", remove: "Fjern", removeAsk: (id) => `Fjern ${id}? Nøglen holder op med at virke med det samme, og fanerne bliver dine.`, removeYes: "Fjern agenten", newKeyYes: "Lav en ny nøgle", cancel: "Annuller",
    finals: "Endelige handlinger",
    sitesText: "Ingen agent kan åbne, læse eller gøre noget på et lukket websted, uanset hvad den ellers må. Browserens egne sider og udvidelsers sider er altid lukkede.",
    find: "Er et websted åbent eller lukket?", findHint: "Skriv et websted, fx bank.example", findBad: "Det er ikke et websted. Skriv det som butik.example.", isClosed: "{site} er lukket for alle agenter.", isOpen: "{site} er åbent for agenter.",
    from: { user: "Det har du selv bestemt.", under: (site) => `Det har du bestemt for ${site}.`, group: (title) => `Det er i gruppen »${title}«.`, none: "Det er ikke på nogen liste." }, close: "Luk det", open: "Åbn det", openAt: (site) => `Åbn ${site}`, forget: "Fortryd mit valg",
    groups: "Grupper af websteder", groupClosed: "Lukket", groupOpen: "Åben", openGroup: "Åbn", closeGroup: "Luk", count: (n) => many(n, "websted", "websteder"), groupsNow: (closed, open) => `${closed} lukkede, ${open} åbne`, yours: "Dine egne valg",
    clicksText: "Nogle sider reagerer ikke på et klik fra en udvidelse. Et klik gennem browseren selv virker dér, men det kan tage tastaturet fra dig, mens du skriver. Derfor er det slået fra, til du slår det til for et websted. Uden det giver agenten dig fanen.",
    asksWhere: "Agenter kan ikke hente filer", asksWhereText: "Browseren spørger, hvor hver fil skal gemmes, og den boks ville åbne oven på det, du laver. Slå først spørgsmålet fra i browserens egne indstillinger for downloads.", tryDownloads: "Lad agenter hente filer igen",
    clicksAdd: "Slå til for et websted", clicksNone: "Slået fra alle steder", clicksOn: (sites) => `Slået til for ${list(sites)}`, turnOn: "Slå til", turnOff: "Slå fra",
    languages: { auto: "Samme som browseren", en: "English", da: "Dansk" }, intro: "Se introduktionen igen", more: "Sjældent nødvendigt",
  },
  groups: {
    "banks-dk": "Danske banker", "banks-international": "Udenlandske banker og netbanker", payment: "Betalingstjenester og kortsider", "brokers-crypto": "Værdipapirer og krypto", passwords: "Adgangskodeprogrammer",
    identity: "MitID og andre landes eID", "extension-stores": "Butikker med browserudvidelser", webmail: "Webmail", public: "Offentlig selvbetjening", health: "Sundhed",
  },
  history: {
    title: "Historik", text: "Tekst, som agenter har skrevet, gemmes kun som en længde. Det hele bliver i denne browser.", export: "Gem som fil",
    none: "Der er ikke sket noget endnu", noneText: "Når en agent har gjort noget, kan du her se, hvad det var, hvor, og hvad du svarede.",
    search: "Søg", searchHint: "Agent, websted eller knap", agent: "Agent", site: "Websted", anyAgent: "Alle agenter", anySite: "Alle websteder",
    kinds: "Vis", kind: { all: "Alt", final: "Endelige handlinger", refused: "Afvist", unknown: "Ukendt" },
    noMatch: "Intet passer", noMatchText: "Ingen opgave har det hele på én gang.", clear: "Vis alt", found: (n) => many(n, "opgave", "opgaver"), older: "Vis ældre",
    today: "I dag", yesterday: "I går", steps: (n) => many(n, "trin", "trin"), on: "på {site}", more: (n) => `og ${many(n, "websted mere", "websteder mere")}`, all: "alle agenter", moreMarks: (n) => `${n} mere blandt trinene`,
    characters: (n) => many(n, "tegn", "tegn"), unknown: "Browseren eller udvidelsen stoppede imens", underWay: "Stadig i gang", final: "Endeligt", refused: "Afvist",
    allowed: "Du tillod det", denied: "Du sagde nej",
    sum: { open: (n) => `åbnede ${many(n, "side", "sider")}`, read: (n) => `læste ${times(n)}`, fill: (n) => `udfyldte ${many(n, "felt", "felter")}`, click: (n) => `klikkede ${times(n)}`, submit: (n) => `sendte ${many(n, "formular", "formularer")}`, handoff: (n) => `havde brug for dig ${times(n)}`, refused: (n) => `blev afvist ${times(n)}`, other: (n) => `tog ${many(n, "trin", "trin")}` },
    and: list,
    actions: {
      open: "Åbnede en side", list: "Så sine faner igennem", close: "Lukkede fanen", handoff: "Gav dig fanen", read: "Læste siden", wait: "Ventede på siden", screenshot: "Tog et billede", fill: "Skrev", select: "Valgte i en liste", check: "Ændrede et kryds", click: "Klikkede på", submit: "Sendte en formular",
      upload: "Uploadede", download: "Downloadede", script: "Kørte kode",
    },
    tried: {
      open: "Prøvede at åbne en side", list: "Prøvede at se sine faner", close: "Prøvede at lukke fanen", handoff: "Prøvede at give dig fanen", read: "Prøvede at læse siden", wait: "Ventede på siden", screenshot: "Prøvede at tage et billede", fill: "Prøvede at skrive", select: "Prøvede at vælge i en liste", check: "Prøvede at ændre et kryds", click: "Prøvede at klikke på", submit: "Prøvede at sende en formular",
      upload: "Prøvede at uploade", download: "Prøvede at downloade", script: "Prøvede at køre kode",
    },
    did: {
      approve: (agent) => `Du gav ${agent} lov`, deny: (agent) => `Du gav ikke ${agent} lov`, continue: (agent) => `Du gav fanen tilbage til ${agent}`, keep: (agent) => `Du beholdt fanen fra ${agent}`, stop: () => "Du stoppede alle agenter", resume: () => "Du lod agenterne fortsætte", pause: (agent) => `Du satte ${agent} på pause`, unpause: (agent) => `Du lod ${agent} fortsætte`,
    },
    results: {
      ok: "Gjort", denied: "Du sagde nej", ask_expired: "Ingen svarede", approval_void: "Ændret imens, ikke gjort", blocked_site: "Lukket websted", outside_sites: "Uden for dens websteder", read_only: "Må kun læse", stopped: "Stoppet", agent_paused: "På pause", timeout: "Tiden løb ud", cancelled: "Afbrudt",
      with_user: "Du havde fanen", foreign_tab: "Ikke dens fane", not_found: "Ikke fundet på siden", not_supported: "Kunne ikke lade sig gøre", not_web: "Ikke en webside", page_gone: "Siden forsvandt", agent_expired: "Adgangen var slut", real_click_off: "Rigtige klik er slået fra",
      too_many_asks: "For mange spørgsmål på én gang", script_off: "Må ikke køre kode her", frame_gone: "Siden forsvandt", failed: "Noget gik galt", malformed: "Ikke en rigtig adresse", unknown_agent: "Agenten var fjernet", not_signed_in: "Nøglen var skiftet", use_download: "Skal være en download",
    },
  },
  welcome: {
    steps: ["Dit valg", "Websteder", "Første agent"], step: (n, of) => `Trin ${n} af ${of}`,
    title: "Må agenter gøre ting færdige uden dig?", lead: "Agenter bruger denne browser med dine logins, i deres egne faner under dine. Køb, afsendelse, sletning og offentliggørelse kan ikke fortrydes.",
    finals: {
      OnItsOwn: "Den gør hele opgaven færdig og giver dig kun en fane, når den ikke kan komme videre uden dig, for eksempel ved et login. Men hvis en side narrer den, kan den købe, sende eller slette på alle websteder, der er åbne for den, og du ser det først bagefter.",
      AskFirst: "Den venter hver gang, til du har sagt ja, så en fejl kan stoppes, før den sker. Men arbejdet står stille, til du svarer, og den spørger ikke om det, der ser harmløst ud.",
    },
    finalsNone: "Hvis du ikke vælger, spørger agenter først. Du kan ændre det for hver agent senere.",
    sites: "Hvilke websteder vil du have for dig selv?", openText: "Agenter kan bruge disse med dit login, medmindre du lukker dem.", closedNow: "Lukket fra start", closedText: "Ingen agent kan åbne dem, før du siger til i Indstillinger.",
    may: "Alle andre websteder er åbne. Agenter ser aldrig dine egne faner eller det, der står i felter til adgangskoder, og de kan ikke ændre de valg, du træffer her.",
    agent: "Tilføj nu din første agent", agentText: "Den får et navn og sin egen nøgle, så du kan se, hvad den har gjort, og fjerne den alene.",
    stopText: "Du kan altid stoppe alle agenter fra Undertab-ikonet.", stopKey: "Eller tryk {key}.",
    next: "Næste", back: "Tilbage", add: "Tilføj en agent", skip: "Spring introduktionen over", later: "Du finder den igen under Indstillinger.",
  },
}
