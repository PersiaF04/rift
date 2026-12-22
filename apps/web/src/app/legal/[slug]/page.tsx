import { notFound } from 'next/navigation';

import { CookieChoices } from '../../../components/CookieBanner.tsx';
import { LEGAL_SLUGS, getLegalDoc } from '../../../legal/pages.ts';

export const generateStaticParams = () => LEGAL_SLUGS.map((slug) => ({ slug }));

export default async function LegalPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const doc = getLegalDoc(slug);
  if (!doc) notFound();
  return (
    <article className="doc">
      <h1>{doc.title}</h1>
      <p className="muted">{doc.summary} Updated {doc.updatedAt}.</p>
      {doc.slug === 'cookies' ? <CookieChoices /> : null}
      {doc.sections.map((s) => (
        <section key={s.heading} className="card">
          <h2>{s.heading}</h2>
          <p>{s.body}</p>
        </section>
      ))}
    </article>
  );
}
