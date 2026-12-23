import HeroAndNavigation from "@/sections/hero-and-navigation/App";
import "@/sections/hero-and-navigation/style.css";
import BackendFeaturesAndSdk from "@/sections/backend-features-and-sdk/App";
import "@/sections/backend-features-and-sdk/style.css";
import FrontendIntegrations from "@/sections/frontend-integrations/App";
import "@/sections/frontend-integrations/style.css";
import Footer from "@/sections/footer/App";
import "@/sections/footer/style.css";

export default function ReferencePage() {
  return (
    <>
      <div className="hero-and-navigation-root">
        <HeroAndNavigation />
      </div>
      <div className="backend-features-and-sdk-root">
        <BackendFeaturesAndSdk />
      </div>
      <div className="frontend-integrations-root">
        <FrontendIntegrations />
      </div>
      <div className="footer-root">
        <Footer />
      </div>
    </>
  );
}
