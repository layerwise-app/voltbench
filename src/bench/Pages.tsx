import { useEffect, useState } from 'react';
import { notFound } from '@tanstack/react-router';
import { Bench, Header } from './Bench';
import { catalog, item, keys, config, type Item } from './config';
import { labs } from './labs';
import { reference } from './reference';
import { blurbs, examples, slug } from './circuits';
import { figure } from './sketch';
import { seo } from '~/utils/seo';
import { siteUrl } from '~/lib/site';
import { ArrowUpRight, ArrowLeft } from 'lucide-react';
export const titles: Record<string, string> = {
  '/': 'Interactive 3D circuits',
  '/bench': 'Circuit sandbox',
  '/labs': 'Guided labs',
  '/gallery': 'Circuit gallery',
  '/about': 'About',
  '/credits': 'Credits',
  '/parts': 'Parts library'
};
export function meta(path: string) {
  const [, type, key] = path.split('/'),
    p = type === 'parts' && keys.includes(key) ? catalog[key] : null,
    l = type === 'labs' ? labs[Number(key) - 1] : null;
  const title = p?.name || l?.name || titles[path] || 'Workbench',
    description = p
      ? reference(key)[0]
      : l?.goal ||
        'Explore ' +
          title.toLowerCase() +
          ' in Voltbench. Build circuits, measure real-time voltage and current, and look inside components in 3D.';
  return seo({
    title: title + ' — ' + config.name,
    description,
    path,
    image: '/og/' + (path.slice(1).replace('/', '-') || 'home') + '.jpg',
    imageAlt: title + ' on the Voltbench work mat',
    jsonLd: {
      '@context': 'https://schema.org',
      '@type':
        l || p
          ? 'LearningResource'
          : path === '/' || path === '/bench'
            ? 'WebApplication'
            : 'WebPage',
      name: title,
      url: siteUrl(path),
      description
    }
  });
}
function Footer() {
  return (
    <footer>
      <a href="/about">About</a>
      <a href="/credits">Credits</a>
      <a href="https://layerwise.app" target="_blank" rel="noreferrer">
        <img
          width="174"
          height="28"
          loading="lazy"
          alt="Powered by Layerwise"
          src="https://layerwise.app/powered-by.png"
        />
      </a>
    </footer>
  );
}
function Drawing({ p, name }: { p: Item; name: string }) {
  const { svg, box } = figure(p);
  return (
    <figure className="drawing">
      <svg
        className="sheet"
        viewBox={box.join(' ')}
        style={{ width: box[2] * 52 }}
        role="img"
        aria-label={name + ' schematic symbol'}
        dangerouslySetInnerHTML={{ __html: svg }}
      />
      <figcaption>Schematic symbol</figcaption>
    </figure>
  );
}
export function Page({ path }: { path: string }) {
  let [, type, key] = path.split('/'),
    lab = type === 'labs' && labs[+key - 1],
    p = type === 'parts' && keys.includes(key) ? catalog[key] : null;
  const [progress, set] = useState<string[]>([]);
  useEffect(
    () => set(labs.map((_, j) => localStorage.getItem('lab' + j) || '')),
    []
  );
  if (lab)
    return (
      <>
        <Bench key={key} lesson={+key - 1} start={lab.start} />
        <section className="worksheet">
          <h2>{lab.name}</h2>
          <p>{lab.goal}</p>
          <h3>{lab.question}</h3>
          {lab.choices.map((choice) => (
            <p key={choice}>□ {choice}</p>
          ))}
          <ol>
            {lab.steps.map(([text]) => (
              <li key={text}>{text}</li>
            ))}
          </ol>
        </section>
      </>
    );
  if (!p && !titles[path]) throw notFound();
  const single = p ? item(key, p.ref + 1) : null;
  return (
    <>
      <Header />
      <article>
        {single && (
          <a href="/parts">
            <ArrowLeft /> All parts
          </a>
        )}
        <h1>{p?.name || titles[path]}</h1>
        {p && single && (
          <>
            <div className="partView">
              <Bench
                solo
                start={{ title: p.name, parts: [single], wires: [] }}
              />
              <div>
                <Drawing p={single} name={p.name} />
                <strong>{p.rating}</strong>
                {reference(key).map((s, i) => (
                  <section key={i}>
                    <h2>
                      {
                        ['Function', 'Connections', 'Model', 'Common mistake'][
                          i
                        ]
                      }
                    </h2>
                    <p>{s}</p>
                  </section>
                ))}
              </div>
            </div>
          </>
        )}
        {path === '/labs' &&
          labs.map((l, i) => (
            <a key={l.name} className="entry" href={'/labs/' + (i + 1)}>
              <b>{String(i + 1).padStart(2, '0')}</b>
              <div>
                <h2>{l.name}</h2>
                <p>{l.goal}</p>
              </div>
              <strong>
                {progress[i] && progress[i] + '/' + l.steps.length}
              </strong>
              <ArrowUpRight />
            </a>
          ))}
        {path === '/parts' && (
          <div className="shelf">
            {keys.map((k) => (
              <a href={'/parts/' + k} key={k}>
                <img src={'/thumb/' + k + '.webp'} alt="" />
                <div>
                  <h2>{catalog[k].name}</h2>
                  <p>{catalog[k].rating}</p>
                </div>
              </a>
            ))}
          </div>
        )}
        {path === '/gallery' && (
          <div className="cards">
            {examples.map((e, i) => (
              <a className="card" key={e.title} href={'/bench?example=' + i}>
                <img
                  src={'/gallery/' + slug(e.title) + '.webp'}
                  alt={e.title + ' on the work mat'}
                  width="900"
                  height="600"
                  loading={i < 6 ? 'eager' : 'lazy'}
                />
                <div>
                  <h2>{e.title}</h2>
                  <p title={blurbs[e.title]}>{blurbs[e.title]}</p>
                  <small>{e.parts.length} parts</small>
                </div>
              </a>
            ))}
          </div>
        )}
        {path === '/about' && (
          <div className="copy">
            <p>
              Voltbench is a low-voltage simulator for learning. It gives no
              advice on real mains work.
            </p>
            <h2>Build a closed loop</h2>
            <p>
              Drag a part from the tray or tap to place it. Drag between unused
              terminals to run a wire. To branch, click two terminals in turn.
              Drag an attached end to move it. Select the middle of a lead to
              remove it or change its color.
            </p>
            <h2>Read the motion</h2>
            <p>
              Electrons move opposite to conventional current. In a typical
              metal wire, real electrons may drift only about a tenth of a
              millimeter per second. The moving dots show current at schematic
              speed. Their speed uses a logarithmic scale.
            </p>
            <h2>Make a measurement</h2>
            <p>
              Choose Meters from the parts menu. Connect a voltmeter across the
              load. Insert an ammeter in series. Use the Ideal meters setting to
              investigate how a real meter changes your results.
            </p>
            <h2>Keep your work</h2>
            <p>
              Your sandbox and lab progress stay in this browser. Share exports
              a circuit link or a JSON file. It carries the connections and
              controls, without a recording of past readings.
            </p>
          </div>
        )}
        {path === '/credits' && (
          <div className="copy">
            <p>
              Original models, textures, teaching text and solver for Voltbench.
              No external environment maps.
            </p>
            <h2>Physics and modeling references</h2>
            {Object.entries({
              'OpenStax · University Physics Vol. 2, chapters 9–10 · CC BY 4.0':
                'openstax.org/books/university-physics-volume-2/pages/9-introduction',
              'Tony Kuphaldt · Lessons in Electric Circuits, I and III':
                'ibiblio.org/kuphaldt/electricCircuits/',
              'Erik Cheever · Modified nodal analysis':
                'cheever.domains.swarthmore.edu/Ref/mna/MNA2.html',
              'PhET · Circuit Construction Kit':
                'phet.colorado.edu/en/simulations/circuit-construction-kit-dc',
              CircuitJS: 'www.falstad.com/circuit/circuitjs.html',
              'Brownout · MIT': 'github.com/devkapa/brownout',
              'Vishay · 1N4001': 'www.vishay.com/docs/88503/1n4001.pdf',
              'onsemi · 1N4733A': 'www.onsemi.com/pdf/datasheet/1n4728a-d.pdf',
              'onsemi · 2N3904': 'www.onsemi.com/pdf/datasheet/2n3904-d.pdf',
              'onsemi · 2N3906': 'www.onsemi.com/pdf/datasheet/2n3906-d.pdf',
              'Texas Instruments · HC logic':
                'www.ti.com/logic-voltage-translation/overview.html'
            }).map(([n, u]) => (
              <a key={u} href={'https://' + u}>
                {n} ↗
              </a>
            ))}
            <h2>Type and tools</h2>
            <p>
              DM Sans, IBM Plex Mono and DSEG7 Classic under the SIL Open Font
              License. Three.js for real-time graphics, Blender for modeling and
              ngspice for development checks.
            </p>
          </div>
        )}
      </article>
      <Footer />
    </>
  );
}
