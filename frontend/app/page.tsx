import { Brand, Header } from "./components/Header";
import { PageFooter } from "./components/PageFooter";
import { Pieces } from "./landing/Pieces";
import { Receipt } from "./landing/Receipt";
import { OtherLinks, SignInLink, StartLink } from "./landing/StartLinks";
import { hero } from "./landing/messages";
import { bilingual } from "./landing/words";

const say = bilingual(hero);

/** Its own colours for the text, the icons and the ring of the focus, in light and dark. */
const COLOURED =
  "bg-accent text-on [--ink:var(--on)] [--muted:color-mix(in_srgb,var(--on)_55%,var(--accent))] [--wash:color-mix(in_srgb,var(--on)_10%,var(--accent))]";

export default function Landing() {
  return (
    // From 64rem on the margin grows, so that text stays in the middle while the colour reaches the edge.
    <div className="[--page:none] lg:[--m:max(3rem,calc(50vw-40rem))]">
      <Header>
        <Brand />
        <SignInLink />
      </Header>
      <main id="main">
        <div className="lg:grid lg:min-h-[clamp(34rem,100dvh-15rem,46rem)] lg:grid-cols-2">
          <h1 className="px-(--m) pt-6 pb-5 text-[clamp(1.625rem,4.4vw,4.25rem)] leading-[1.04] font-bold tracking-[-0.035em] short:pt-4 short:pb-4 short:text-head lg:self-end lg:pt-14 lg:pr-12 lg:pb-8">
            {say((t) => t("claim"))}
          </h1>
          <div
            className={`flex px-(--m) pt-4 pb-1 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:items-center lg:py-12 lg:pl-14 ${COLOURED}`}
          >
            <Receipt>
              <StartLink />
            </Receipt>
          </div>
          <div className="px-(--m) pt-2 lg:self-start lg:pt-0 lg:pr-12 lg:pb-14">
            <OtherLinks />
          </div>
        </div>
        <div className="mt-12 px-(--m) lg:mt-16">
          <Pieces />
        </div>
      </main>
      <div className="px-(--m)">
        <PageFooter />
      </div>
    </div>
  );
}
