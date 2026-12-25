import { PageFooter } from "./components/PageFooter";
import { Brand } from "./components/Header";
import { Pieces } from "./landing/Pieces";
import { Receipt } from "./landing/Receipt";
import { StartLinks } from "./landing/StartLinks";
import { hero } from "./landing/messages";
import { bilingual } from "./landing/words";

const say = bilingual(hero);

export default function Landing() {
  return (
    <div className="mx-auto max-w-6xl px-(--m) pt-[max(1.25rem,env(safe-area-inset-top))] lg:pt-20">
      <main id="main">
        <div className="mx-auto grid max-w-md grid-cols-[minmax(0,1fr)] gap-6 lg:max-w-none lg:grid-cols-2 lg:gap-x-20 lg:gap-y-10">
          <div className="lg:self-end">
            <h1>
              <Brand size="large" />
            </h1>
            <p className="mt-4 max-w-md text-head">{say((t) => t("claim"))}</p>
          </div>
          <div className="lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:self-center">
            <Receipt />
          </div>
          <div className="lg:max-w-sm lg:self-start">
            <StartLinks />
          </div>
        </div>
        <div className="mx-auto mt-14 max-w-md md:max-w-none lg:mt-24">
          <Pieces />
        </div>
      </main>
      <PageFooter />
    </div>
  );
}
