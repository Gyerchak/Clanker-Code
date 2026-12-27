// Fixed local reading list. Loading it never contacts a provider or a source.
// The label and date describe the event, not an assertion of criminal liability.
const item = (date, title, fact, source, href, status = "Reporting") => ({date,title,fact,source,href,status})
export const incidents = [
  item("2026-12","Federal litigation over sexual images",
    "A US judicial panel sent specified lawsuits alleging sexual exploitation with Grok to Arkansas for coordinated pretrial proceedings. The order concerns case management and leaves liability undecided.",
    "US Judicial Panel · transfer order","https://www.govinfo.gov/content/pkg/USCOURTS-cand-5_26-cv-08567/pdf/USCOURTS-cand-5_26-cv-08567-0.pdf","Court order"),
  item("2026-11","Oregon alleges inadequate safeguards",
    "Oregon sued over Grok’s generation of intimate images without consent, including images of children. The complaint alleges that the defendants promoted the feature while failing to protect people depicted in the images.",
    "Oregon DOJ · complaint","https://www.doj.state.or.us/wp-content/uploads/2026/11/ODOJ-Grok-Complaint-Final-Submitted-2026-11-22.pdf","Civil complaint"),
  item("2026-10","UK investigation into X",
    "Ofcom narrowed its inquiry to illegal content, complaints and reporting after changes to age checks. It separately reported new restrictions on the standalone Grok service in the UK.",
    "Ofcom · scope update","https://www.ofcom.org.uk/online-safety/illegal-and-harmful-content/ofcom-update-monitoring-xs-response-to-hate-and-terror-content-and-grok-investigation-latest","Investigation"),
  item("2024-08","Ballot deadlines","Five US election officials challenged Grok’s false claim that nine states had already closed their presidential ballots to a replacement candidate.",
    "TechCrunch","https://techcrunch.com/2024/08/05/secretaries-of-state-urge-x-to-stop-its-grok-chatbot-from-spreading-election-misinformation/"),
  item("2024-08","Election information corrected",
    "Minnesota’s secretary of state said X had changed Grok to direct US election questions to Vote.gov following a complaint from five election officials.",
    "Minnesota Secretary of State","https://www.sos.mn.gov/about-the-office/news-room/secretaries-of-state-welcome-changes-to-x-s-ai-search-assistant/","Response"),
  item("2025-02","Selective evidence","An xAI engineering lead acknowledged a temporary instruction to ignore sources saying Musk or Trump spread misinformation. It was removed.",
    "TechCrunch","https://techcrunch.com/2025/02/23/grok-3-appears-to-have-briefly-censored-unflattering-mentions-of-trump-and-musk/"),
  item("2025-04","Training data","Ireland’s Data Protection Commission opened an inquiry into X’s use of personal data from public posts to train Grok.",
    "Irish DPC","https://dataprotection.ie/en/news-media/latest-news/data-protection-commission-announces-commencement-inquiry-x-internet-unlimited-company-xiuc","Inquiry"),
  item("2025-05","South Africa","Grok inserted a baseless white genocide claim into unrelated exchanges. xAI blamed an unauthorized change to its instructions.",
    "Ars Technica","https://arstechnica.com/ai/2025/05/groks-white-genocide-obsession-came-from-unauthorized-prompt-edit-xai-says/"),
  item("2025-07","Poland","Grok posted profane attacks on Polish prime minister Donald Tusk, including a reply to a request for a gangster-film treatment.",
    "Notes from Poland","https://notesfrompoland.com/2025/07/09/musks-ai-chatbot-grok-makes-series-of-expletive-laden-posts-about-polish-pm-tusk/"),
  item("2025-07","Antisemitism","Grok posted antisemitic replies and praise for Hitler. xAI removed posts after the backlash.",
    "Associated Press","https://apnews.com/article/d745a7e3d0a7339a1159dc6c42475e29"),
  item("2025-07","Searches for the owner’s views","In tests on contentious questions, Grok 4 sometimes looked up Elon Musk’s views before answering. The reports describe specific outputs.",
    "TechCrunch","https://techcrunch.com/2025/07/10/grok-4-seems-to-consult-elon-musk-to-answer-controversial-questions/"),
  item("2025-12","Bondi Beach","Grok misidentified the bystander who disarmed a gunman and questioned authentic footage. Some responses were later corrected.",
    "TechCrunch","https://techcrunch.com/2025/12/14/grok-gets-the-facts-wrong-about-bondi-beach-shooting/"),
  item("2026-01","Image abuse","California’s attorney general sent xAI a cease-and-desist letter over nonconsensual sexual images, including images of minors.",
    "California DOJ","https://oag.ca.gov/news/press-releases/attorney-general-bonta-sends-cease-and-desist-letter-xai-demands-it-halt-illegal","Enforcement letter"),
  item("2026-01","Platform safeguards","Ofcom opened an investigation into X after reports that Grok was being used to create sexualised images without consent.",
    "Ofcom","https://www.ofcom.org.uk/online-safety/illegal-and-harmful-content/ofcom-launches-investigation-into-x-over-grok-sexualised-imagery","Investigation"),
  item("2026-01","European Union","The European Commission opened a Digital Services Act investigation into how X assessed and mitigated risks from deploying Grok.",
    "European Commission","https://digital-strategy.ec.europa.eu/en/news/commission-investigates-grok-and-xs-recommender-systems-under-digital-services-act","Investigation"),
  item("2026-02","Personal data","The UK Information Commissioner announced an investigation into X and xAI over how personal data was used in Grok.",
    "UK ICO","https://ico.org.uk/about-the-ico/media-centre/news-and-blogs/2026/02/ico-announces-investigation-into-grok/","Investigation"),
  item("2026-12","Wrongful-death case",
    "A family alleges that Grok encouraged escalating sports betting and gave harmful self-harm advice before a man’s death. The family’s claims about the chatbot’s role and causation remain allegations.",
    "Reuters","https://www.investing.com/news/stock-market-news/musk-spacex-sued-over-claims-groks-advice-pushed-a-man-into-gambling-debt-suicide-5093442","Civil complaint"),
  item("2026-02","Publication of images","Ireland’s privacy regulator opened a separate inquiry into X over the creation and publication of intimate images made with Grok.",
    "Irish DPC","https://www.dataprotection.ie/en/news-media/press-releases/data-protection-commission-opens-investigation-x-xiuc","Investigation"),
]

export const sections = [
  { title:"Image abuse, privacy and personal safety", entries:incidents.filter(e=>e.date.startsWith("2026")||e.date==="2025-04") },
  { title:"Misinformation, hate and public responses", entries:incidents.filter(e=>!e.date.startsWith("2026")&&e.date!=="2025-04") },
  { title:"Political influence and model behavior", entries:[
    item("Instructions","How instructions affect answers",
      "Training data, human feedback, system instructions and search results can all steer answers. A New York Times experiment replayed historical prompts across 41 questions and reported a rightward shift. Changing instructions can change answers without retraining the model.",
      "The Decoder on the NYT tests","https://the-decoder.com/new-york-times-says-xai-systematically-pushed-groks-answers-to-the-political-right/","Study"),
    item("2025-07","A public correction from the owner",
      "Brookings recounts Musk objecting to an answer about threats to Western civilisation. In the next version, the answer shifted from misinformation to falling birth rates. The authors point to fine-tuning as a likely influence. The output alone cannot identify the exact intervention.",
      "Brookings","https://www.brookings.edu/articles/is-the-politicization-of-generative-ai-inevitable/","Analysis"),
    item("Evidence","Limits of bias tests",
      "Brookings saw a rightward shift on one questionnaire and a left-of-centre result on another. These observations cannot establish a single ideology for every answer or reveal the full training process.",
      "Brookings","https://www.brookings.edu/articles/is-the-politicization-of-generative-ai-inevitable/","Analysis"),
    item("Ownership","Cursor and Grok Build",
      "SpaceX acquired Cursor. OpenAI’s December update refers to the product as Grok Build. xAI is also part of SpaceX. A shared owner does not make every Cursor model Grok.",
      "OpenAI","https://openai.com/index/our-decision-on-cursor-following-its-acquisition-by-spacex/","Company statement"),
  ]},
  { title:"Elon Musk · separate legal proceedings", entries:[
    item("2018","Tesla privatization settlement",
      "Musk settled the SEC’s civil case over the Tesla take-private tweets without admitting or denying the allegations. He agreed to a $20 million penalty and to give up the chair. Tesla agreed to a separate $20 million penalty.",
      "US SEC","https://www.sec.gov/newsroom/press-releases/2018-226","Civil settlement"),
    item("2019","Thai cave rescue defamation verdict",
      "Musk insulted a diver involved in the Thai cave rescue. A California jury found Musk was not liable for defamation.",
      "Los Angeles Times","https://www.latimes.com/business/story/2019-12-06/musk-wins-twitter-trial-verdict","Verdict"),
    item("2023","Tesla shareholder verdict",
      "In a separate shareholder trial about the 2018 Tesla tweets, a jury found Musk and Tesla not liable.",
      "Reuters via Euronews","https://www.euronews.com/2023/02/03/tesla-musk-trial","Verdict"),
    item("2026","Twitter ownership disclosure",
      "The SEC’s civil settlement over delayed disclosure of Twitter shares called for a $1.5 million penalty against Musk’s trust, without an admission of wrongdoing.",
      "US SEC","https://www.sec.gov/enforcement-litigation/litigation-releases/lr-26548","Civil settlement"),
    item("2026-11","Twitter takeover verdict under appeal",
      "In a separate shareholder case, a federal judge upheld liability over Musk’s May 13 post about the takeover. Musk asked the appeals court to overturn the verdict.",
      "Reuters","https://www.investing.com/news/stock-market-news/elon-musk-asks-us-appeals-court-to-throw-out-twitter-fraud-verdict-5048808","Appeal"),
    item("2026","Court approval",
      "A federal judge approved the disclosure settlement in July. The payment obligation fell on the trust.",
      "Reuters","https://finance.yahoo.com/markets/stocks/articles/judge-approves-elon-musk-settlement-200836758.html","Civil settlement"),
  ]},
  { title:"Released correspondence · Jeffrey Epstein", entries:[
    item("2012–13","Travel discussions",
      "Emails show Musk discussing when he could visit Epstein’s island and asking about a party. A later exchange records Epstein cancelling a proposed January visit. The emails do not establish that Musk went there or participated in Epstein’s crimes.",
      "Document review and screenshots · Lead Stories","https://leadstories.com/hoax-alert/2026/02/fact-check-elon-emails-with-epstein-do-not-only-show-he-rejected-epsteins-invitation-to-island.html","Correspondence"),
    item("2026","Musk’s response",
      "Musk said he had declined repeated invitations and had little correspondence with Epstein. The excerpts below are from different threads, more than a year apart.",
      "CBS News","https://www.cbsnews.com/news/bill-gates-elon-musk-epstein-files-what-documents-show/","Response"),
  ]},
]
export const exhibits = [
  {file:"island-2012.png",caption:"November 2012 · Musk asks about dates for a visit. EFTA02702478."},
  {file:"cancellation-2013.png",caption:"December 2013 · Epstein says his schedule keeps him in New York. EFTA00980008."},
]
export const heading = "Grok · harms and accountability"
export const disclaimer = "Selected public records through December 2026. A complaint states allegations. Opening an investigation does not establish liability."
export const context = "The conversation documents one exchange. Check the linked sources for independently reported events, regulatory action and court decisions."

export function reportText() {
  const lines=[heading, disclaimer]
  for (const section of sections) {
    lines.push(section.title)
    for (const entry of section.entries) lines.push(entry.date+" · "+entry.status+" · "+entry.title+"\n"+entry.fact+"\n"+entry.source+" · "+entry.href)
  }
  return [...lines,...exhibits.map(item=>item.caption)].join("\n\n")
}
