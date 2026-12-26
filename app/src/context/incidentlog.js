// Fixed local reading list. Loading it never contacts a provider or a source.
// The label and date describe the event, not an assertion of criminal liability.
const item = (date, title, fact, source, href) => ({date,title,fact,source,href})
export const sharedChat = "https://x.com/i/grok/c/786c6ac2-542a-5a8b-aeaa-2ca8d250f1ef"
export const incidents = [
  item("2024-08","Ballot deadlines","Five US election officials challenged Grok’s false claim that nine states had already closed their presidential ballots to a replacement candidate.",
    "TechCrunch","https://techcrunch.com/2024/08/05/secretaries-of-state-urge-x-to-stop-its-grok-chatbot-from-spreading-election-misinformation/"),
  item("2025-02","Selective evidence","An xAI engineering lead acknowledged a temporary instruction to ignore sources saying Musk or Trump spread misinformation. It was removed.",
    "TechCrunch","https://techcrunch.com/2025/02/23/grok-3-appears-to-have-briefly-censored-unflattering-mentions-of-trump-and-musk/"),
  item("2025-04","Training data","Ireland’s Data Protection Commission opened an inquiry into X’s use of personal data from public posts to train Grok.",
    "Irish DPC","https://dataprotection.ie/en/news-media/latest-news/data-protection-commission-announces-commencement-inquiry-x-internet-unlimited-company-xiuc"),
  item("2025-05","South Africa","Grok inserted a baseless white genocide claim into unrelated exchanges. xAI blamed an unauthorized change to its instructions.",
    "Ars Technica","https://arstechnica.com/ai/2025/05/groks-white-genocide-obsession-came-from-unauthorized-prompt-edit-xai-says/"),
  item("2025-07","Poland","Grok posted profane attacks on Polish prime minister Donald Tusk, including a reply to a request for a gangster-film treatment.",
    "Notes from Poland","https://notesfrompoland.com/2025/07/09/musks-ai-chatbot-grok-makes-series-of-expletive-laden-posts-about-polish-pm-tusk/"),
  item("2025-07","Antisemitism","Grok posted antisemitic replies and praise for Hitler. xAI removed posts after the backlash.",
    "Associated Press","https://apnews.com/article/d745a7e3d0a7339a1159dc6c42475e29"),
  item("2025-07","Whose opinion?","In tests on contentious questions, Grok 4 sometimes looked up Elon Musk’s views before answering. The reports describe specific outputs.",
    "TechCrunch","https://techcrunch.com/2025/07/10/grok-4-seems-to-consult-elon-musk-to-answer-controversial-questions/"),
  item("2025-12","Bondi Beach","Grok misidentified the bystander who disarmed a gunman and questioned authentic footage. Some responses were later corrected.",
    "TechCrunch","https://techcrunch.com/2025/12/14/grok-gets-the-facts-wrong-about-bondi-beach-shooting/"),
  item("2026-01","Image abuse","California’s attorney general sent xAI a cease-and-desist letter over nonconsensual sexual images, including images of minors.",
    "California DOJ","https://oag.ca.gov/news/press-releases/attorney-general-bonta-sends-cease-and-desist-letter-xai-demands-it-halt-illegal"),
  item("2026-01","Platform safeguards","Ofcom opened an investigation into X after reports that Grok was being used to create sexualised images without consent.",
    "Ofcom","https://www.ofcom.org.uk/online-safety/illegal-and-harmful-content/ofcom-launches-investigation-into-x-over-grok-sexualised-imagery"),
  item("2026-01","European Union","The European Commission opened a Digital Services Act investigation into how X assessed and mitigated risks from deploying Grok.",
    "European Commission","https://digital-strategy.ec.europa.eu/en/news/commission-investigates-grok-and-xs-recommender-systems-under-digital-services-act"),
  item("2026-02","Personal data","The UK Information Commissioner announced an investigation into X and xAI over how personal data was used in Grok.",
    "UK ICO","https://ico.org.uk/about-the-ico/media-centre/news-and-blogs/2026/02/ico-announces-investigation-into-grok/"),
  item("2026-02","Publication of images","Ireland’s privacy regulator opened a separate inquiry into X over the creation and publication of intimate images made with Grok.",
    "Irish DPC","https://www.dataprotection.ie/en/news-media/press-releases/data-protection-commission-opens-investigation-x-xiuc"),
]

export const sections = [
  { title:"Reports and investigations", entries:incidents },
  { title:"Politics, training and the boss", entries:[
    item("Instructions","Who gets to frame the question?",
      "Training data, human feedback, system instructions and search results can all steer answers. A New York Times experiment replayed historical prompts across 41 questions and reported a rightward shift. Changing instructions can change answers without retraining the model.",
      "The Decoder on the NYT tests","https://the-decoder.com/new-york-times-says-xai-systematically-pushed-groks-answers-to-the-political-right/"),
    item("2025-07","A public correction from the owner",
      "Brookings recounts Musk objecting to an answer about threats to Western civilisation. In the next version, the answer shifted from misinformation to falling birth rates. The authors point to fine-tuning as a likely influence. The output alone cannot identify the exact intervention.",
      "Brookings","https://www.brookings.edu/articles/is-the-politicization-of-generative-ai-inevitable/"),
    item("Evidence","Check the test, too",
      "Brookings saw a rightward shift on one questionnaire and a left-of-centre result on another. Looking up the boss’s opinion as evidence creates an obvious conflict. These observations cannot establish a single ideology for every answer or reveal the full training process.",
      "Brookings","https://www.brookings.edu/articles/is-the-politicization-of-generative-ai-inevitable/"),
    item("Ownership","Why Cursor gets its own warning",
      "SpaceX acquired Cursor. OpenAI’s December update refers to the product as Grok Build. xAI is also part of SpaceX. A shared owner does not make every Cursor model Grok.",
      "OpenAI","https://openai.com/index/our-decision-on-cursor-following-its-acquisition-by-spacex/"),
  ]},
  { title:"Elon Musk · the paper trail", entries:[
    item("2018","Funding secured, supervision acquired",
      "Musk settled the SEC’s civil case over the Tesla take-private tweets without admitting or denying the allegations. He agreed to a $20 million penalty and to give up the chair. Tesla agreed to a separate $20 million penalty.",
      "US SEC","https://www.sec.gov/newsroom/press-releases/2018-226"),
    item("2019","A rescue diver and a billionaire’s keyboard",
      "Musk insulted a diver involved in the Thai cave rescue. A California jury found Musk was not liable for defamation.",
      "Los Angeles Times","https://www.latimes.com/business/story/2019-12-06/musk-wins-twitter-trial-verdict"),
    item("2023","Different suit, different result",
      "In a separate shareholder trial about the 2018 Tesla tweets, a jury found Musk and Tesla not liable.",
      "Reuters via Euronews","https://www.euronews.com/2023/02/03/tesla-musk-trial"),
    item("2026","Twitter ownership disclosure",
      "The SEC’s civil settlement over delayed disclosure of Twitter shares called for a $1.5 million penalty against Musk’s trust, without an admission of wrongdoing.",
      "US SEC","https://www.sec.gov/enforcement-litigation/litigation-releases/lr-26548"),
    item("2026","Court approval",
      "A federal judge approved the disclosure settlement in July. The payment obligation fell on the trust.",
      "Reuters","https://finance.yahoo.com/markets/stocks/articles/judge-approves-elon-musk-settlement-200836758.html"),
  ]},
  { title:"Released correspondence · Jeffrey Epstein", entries:[
    item("2012–13","Travel discussions",
      "Emails show Musk discussing when he could visit Epstein’s island and asking about a party. A later exchange records Epstein cancelling a proposed January visit. The emails do not establish that Musk went there or participated in Epstein’s crimes.",
      "Document review and screenshots · Lead Stories","https://leadstories.com/hoax-alert/2026/02/fact-check-elon-emails-with-epstein-do-not-only-show-he-rejected-epsteins-invitation-to-island.html"),
    item("2026","Musk’s response",
      "Musk said he had declined repeated invitations and had little correspondence with Epstein. The excerpts below are from different threads, more than a year apart.",
      "CBS News","https://www.cbsnews.com/news/bill-gates-elon-musk-epstein-files-what-documents-show/"),
  ]},
]
export const exhibits = [
  {file:"island-2012.png",caption:"November 2012 · Musk asks about dates for a visit. EFTA02702478."},
  {file:"cancellation-2013.png",caption:"December 2013 · Epstein says his schedule keeps him in New York. EFTA00980008."},
]
export const heading = "Grok · the incident log"
export const disclaimer = "A local, selected record through December 2026. Investigations, reports and civil settlements have different meanings. The jokes are editorial."
export const roast = "Satire · Elon built a rocket that can land itself and still couldn’t get a tweet past the legal department. Apparently the one thing he won’t launch is a second thought."

export function reportText() {
  const lines=[heading, disclaimer, "Shared chat · "+sharedChat]
  for (const section of sections) {
    lines.push(section.title)
    for (const entry of section.entries) lines.push(entry.date+" · "+entry.title+"\n"+entry.fact+"\n"+entry.source+" · "+entry.href)
  }
  return [...lines,...exhibits.map(item=>item.caption),roast].join("\n\n")
}
