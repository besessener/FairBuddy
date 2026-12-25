import { PageTitle } from "./components/PageTitle";
import { PlainPage } from "./components/PlainPage";
import { Words } from "./components/Words";
import { landingUrl } from "./lib/urls";

const title = {
  en: "This page does not add up",
  de: "Diese Seite geht nicht auf",
};

export default function NotFound() {
  return (
    <PlainPage>
      <PageTitle {...title} />
      <div className="py-8">
        <h1 className="text-title">
          <Words {...title} />
        </h1>
        <p className="mt-2 text-muted">
          <Words
            en="The link is wrong or old."
            de="Der Link ist falsch oder alt."
          />
        </p>
        <a href={landingUrl()} className="word word-main mt-3">
          <Words en="Go to FairBuddy" de="Zu FairBuddy" />
        </a>
      </div>
    </PlainPage>
  );
}
