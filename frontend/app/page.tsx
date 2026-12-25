import { PageFooter } from "./components/PageFooter";
import { Wordmark } from "./components/Wordmark";
import { Pieces } from "./landing/Pieces";
import { Receipt } from "./landing/Receipt";
import { StartLinks } from "./landing/StartLinks";
import { hero } from "./landing/messages";
import { bilingual } from "./landing/words";
import { withBasePath } from "./lib/basePath";

const say = bilingual(hero);

export default function Landing() {
  return (
    <div className="mx-auto max-w-6xl px-4 pt-[max(0.375rem,env(safe-area-inset-top))] lg:px-6 lg:pt-20">
      <main id="main">
        <div className="mx-auto grid max-w-md grid-cols-[minmax(0,1fr)] gap-4 lg:max-w-none lg:grid-cols-2 lg:gap-x-20 lg:gap-y-10">
          <div className="text-center lg:self-end lg:text-left">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={withBasePath("/logo.webp")}
              alt=""
              width={64}
              height={64}
              className="mx-auto mb-1 size-11 lg:mx-0 lg:mb-3 lg:size-16"
            />
            <h1>
              <Wordmark size="hero" />
            </h1>
            <p className="mt-2 text-body text-balance text-muted-foreground lg:mt-3 lg:max-w-md">
              {say((t) => t("claim"))}
            </p>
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
