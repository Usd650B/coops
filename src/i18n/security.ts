import type { Locale } from "@/lib/marketing/data";

type Block = { title: string; body: string[] };
type SecurityCopy = { meta: { title: string; description: string }; eyebrow: string; title: string; lead: string; blocks: Block[]; contact: string };

// Describe only controls that exist or are explicitly marked as in progress. No certifications claimed.
const en: SecurityCopy = {
  meta: {
    title: "Security & data protection",
    description: "How Coops isolates tenants, protects call recordings and supports your obligations under the Tanzania Personal Data Protection Act.",
  },
  eyebrow: "Security",
  title: "How we protect your calls and your customers",
  lead: "Call recordings contain personal data. This page describes, plainly, the controls Coops has in place and what is still being built.",
  blocks: [
    {
      title: "Tenant isolation",
      body: [
        "Every table that holds customer data carries an organization ID and is protected by Postgres row-level security. A user can only read rows for organizations they belong to — the check runs in the database, not only in application code.",
        "Isolation is covered by automated database tests that attempt cross-tenant reads and writes.",
      ],
    },
    {
      title: "Access control",
      body: [
        "Roles per organization: owner, admin, QA lead, supervisor, agent and viewer. Agents see only their own calls.",
        "Sign-in by email and password (minimum 10 characters, verified email) or Google. Authenticator-app two-factor sign-in is available. Login, sign-up and password reset are rate limited.",
      ],
    },
    {
      title: "Encryption and storage",
      body: [
        "All traffic is encrypted in transit with TLS. Databases and file storage are encrypted at rest by our infrastructure provider.",
        "Audio files are private: playback uses short-lived signed links rather than public URLs.",
        "Data is currently hosted in the European Union (Frankfurt). In-region hosting in East Africa is on the roadmap.",
      ],
    },
    {
      title: "Audit log",
      body: ["Sign-ins, membership and role changes, invitations and exports are written to an append-only audit log that customers cannot edit or delete."],
    },
    {
      title: "Retention and redaction",
      body: ["Organization owners will be able to set how long audio and transcripts are kept, and to redact personal identifiers such as phone and card numbers from transcripts. These controls are being built and will be documented here when available."],
    },
    {
      title: "AI processing",
      body: [
        "Transcription and grading are performed by third-party AI providers under their business terms, which do not permit training on customer data. Coops does not use your calls to train models.",
      ],
    },
    {
      title: "Tanzania Personal Data Protection Act, 2022",
      body: [
        "When you upload calls, your organization is the data controller and Coops processes the data on your behalf. You remain responsible for having a lawful basis to record and analyse calls and for informing callers — Coops can check that your agents read the recording notice.",
        "We will sign a data processing agreement with customers, support access and deletion requests, and notify you without undue delay of any breach affecting your data. Coops does not claim any certification under the Act.",
      ],
    },
  ],
  contact: "Questions, or a security issue to report? Contact us through the Talk to sales form and mark it as security.",
};

const sw: SecurityCopy = {
  meta: {
    title: "Usalama na ulinzi wa data",
    description: "Jinsi Coops inavyotenganisha wateja, inavyolinda rekodi za simu na kukusaidia kutimiza Sheria ya Ulinzi wa Taarifa Binafsi ya Tanzania.",
  },
  eyebrow: "Usalama",
  title: "Jinsi tunavyolinda simu zako na wateja wako",
  lead: "Rekodi za simu zina taarifa binafsi. Ukurasa huu unaeleza kwa uwazi udhibiti uliopo katika Coops na kile kinachojengwa bado.",
  blocks: [
    {
      title: "Utenganisho wa wateja",
      body: [
        "Kila jedwali lenye data ya mteja lina kitambulisho cha shirika na linalindwa na row-level security ya Postgres. Mtumiaji anaweza kusoma data ya mashirika anayoyamo tu — ukaguzi unafanyika ndani ya hifadhidata.",
        "Utenganisho huu unajaribiwa kwa majaribio ya kiotomatiki yanayojaribu kusoma na kuandika kati ya wateja.",
      ],
    },
    {
      title: "Udhibiti wa ufikiaji",
      body: [
        "Majukumu kwa kila shirika: mmiliki, msimamizi, kiongozi wa QA, msimamizi wa zamu, wakala na mtazamaji. Mawakala huona simu zao tu.",
        "Kuingia kwa barua pepe na nenosiri (herufi 10 au zaidi, barua pepe iliyothibitishwa) au Google. Uthibitishaji wa hatua mbili kwa programu ya authenticator unapatikana. Kuingia, kujisajili na kubadilisha nenosiri vina kikomo cha majaribio.",
      ],
    },
    {
      title: "Usimbaji fiche na uhifadhi",
      body: [
        "Mawasiliano yote yanasimbwa kwa TLS. Hifadhidata na faili zinasimbwa zikiwa zimehifadhiwa na mtoa huduma wetu wa miundombinu.",
        "Faili za sauti ni za faragha: zinachezwa kupitia viungo vya muda mfupi, si URL za wazi.",
        "Kwa sasa data inahifadhiwa Umoja wa Ulaya (Frankfurt). Uhifadhi ndani ya Afrika Mashariki uko kwenye mpango.",
      ],
    },
    {
      title: "Kumbukumbu ya ukaguzi",
      body: ["Kuingia, mabadiliko ya wanachama na majukumu, mialiko na upakuaji huandikwa kwenye kumbukumbu isiyoweza kuhaririwa wala kufutwa na wateja."],
    },
    {
      title: "Muda wa kuhifadhi na kuficha taarifa",
      body: ["Wamiliki wa shirika wataweza kuweka muda wa kuhifadhi sauti na manukuu, na kuficha vitambulisho binafsi kama namba za simu na kadi. Udhibiti huu unajengwa na utaelezwa hapa ukikamilika."],
    },
    {
      title: "Uchakataji wa AI",
      body: ["Unukuzi na upimaji hufanywa na watoa huduma wa AI chini ya masharti yao ya kibiashara yasiyoruhusu kufunza kwa data ya wateja. Coops haitumii simu zako kufunza modeli."],
    },
    {
      title: "Sheria ya Ulinzi wa Taarifa Binafsi ya Tanzania, 2022",
      body: [
        "Unapopakia simu, shirika lako ndilo mdhibiti wa data na Coops huichakata kwa niaba yako. Unabaki na jukumu la kuwa na msingi halali wa kurekodi na kuchambua simu na kuwajulisha wapigaji — Coops inaweza kukagua kama mawakala wanasoma tangazo la kurekodi.",
        "Tutasaini mkataba wa uchakataji wa data na wateja, kusaidia maombi ya kupata na kufuta data, na kukujulisha bila kuchelewa kuhusu uvunjifu wowote unaogusa data yako. Coops haidai cheti chochote chini ya Sheria hii.",
      ],
    },
  ],
  contact: "Maswali, au tatizo la usalama la kuripoti? Wasiliana nasi kupitia fomu ya Wasiliana na mauzo na uandike kuwa ni la usalama.",
};

export const securityCopy: Record<Locale, SecurityCopy> = { en, sw };
