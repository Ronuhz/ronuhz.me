import Experience from "@/components/Experience";
import { CONFIG } from "@/content";

/* structured data: who this is, and the apps, in a form search engines read directly */
const id = (k: string) => `${CONFIG.url}/#${k}`;
const person = { "@id": id("person") };
const profiles = CONFIG.links.map(([, u]) => u).filter((u) => !u.endsWith(".pdf"));
const jsonLd = {
  "@context": "https://schema.org",
  "@graph": [
    { "@type": "WebSite", "@id": id("website"), url: CONFIG.url, name: CONFIG.fullName, inLanguage: "en", publisher: person },
    {
      "@type": "ProfilePage",
      "@id": id("page"),
      url: CONFIG.url,
      name: CONFIG.seo.title,
      description: CONFIG.seo.description,
      isPartOf: { "@id": id("website") },
      mainEntity: person,
    },
    {
      "@type": "Person",
      ...person,
      name: CONFIG.fullName,
      alternateName: ["Hunor Zoltani", "Zoltáni Hunor", "ronuhz"],
      givenName: "Hunor",
      familyName: "Zoltáni",
      url: CONFIG.url,
      jobTitle: "iOS Engineer",
      description: CONFIG.seo.description,
      address: { "@type": "PostalAddress", addressLocality: "Cluj-Napoca", addressCountry: "RO" },
      affiliation: { "@type": "CollegeOrUniversity", name: "Babeș-Bolyai University", url: "https://www.ubbcluj.ro" },
      award: "Apple Swift Student Challenge 2025 winner",
      knowsAbout: ["iOS development", ...CONFIG.keys.map(([k]) => k)],
      sameAs: profiles,
    },
    ...CONFIG.apps.map((a) => {
      const link = a.links[0][1];
      const store = link.includes("apps.apple.com");
      return {
        "@type": store ? "MobileApplication" : "SoftwareSourceCode",
        "@id": id(a.id),
        name: a.name,
        description: a.long,
        author: person,
        ...(a.shot && { image: CONFIG.url + a.shot }),
        ...(store
          ? { url: link, operatingSystem: "iOS", applicationCategory: "EducationalApplication", offers: { "@type": "Offer", price: 0, priceCurrency: "EUR" } }
          : { codeRepository: link, programmingLanguage: a.tech[0] }),
      };
    }),
  ],
};

export default function Page() {
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
      <Experience />
    </>
  );
}
