import { Divide } from "./components/Divide";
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
      <div className="flex flex-col items-center py-16 text-center">
        <span className="mb-6 text-control-border">
          <Divide />
        </span>
        <h1 className="text-title-lg">
          <Words {...title} />
        </h1>
        <p className="mt-2 text-body text-muted-foreground">
          <Words
            en="The link is wrong or old."
            de="Der Link ist falsch oder alt."
          />
        </p>
        <a href={landingUrl()} className="button button-primary mt-8">
          <Words en="Go to FairBuddy" de="Zu FairBuddy" />
        </a>
      </div>
    </PlainPage>
  );
}
