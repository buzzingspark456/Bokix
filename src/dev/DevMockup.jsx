import React from 'react';
import MarketingLayout from '../components/marketing/MarketingLayout';
import { FeatureMockup, MockupStyles } from '../components/marketing/LandingFeatureGrid';
import { MOCKUP_IMAGES } from '../content/marketing/mockupImages';

// Bara lokalt (2026-12-09): alla ritade appvyer under varandra, var och en i
// en ram med id="shot-<vy>". scripts/render-mockups.mjs fotar ramarna.
export default function DevMockup() {
  return (
    <MarketingLayout>
      <MockupStyles />
      <style>{`
        #lp-root header, #lp-root nav, #lp-root footer { display: none !important; }
        .devmk { display: grid; gap: 40px; justify-items: center; padding: 40px 0; }
        .devmk-frame { width: 1040px; min-height: 640px; display: flex; align-items: center; justify-content: center; padding: 40px 56px; box-sizing: border-box; border-radius: 0;
          background: linear-gradient(135deg, #f1f8f3 0%, #dcefe2 100%); }
        html[data-theme="dark"] .devmk-frame { background: linear-gradient(135deg, #12201a 0%, #0c2a1a 100%); }
        .devmk-frame > .mk { width: 100%; max-width: 640px; }
        .devmk-frame .ap-win, .devmk-frame .ap-paper { max-width: 640px; }
      `}</style>
      <div className="devmk">
        {Object.keys(MOCKUP_IMAGES).map(name => (
          <div key={name} id={'shot-' + name} className="devmk-frame"><FeatureMockup name={name} /></div>
        ))}
      </div>
    </MarketingLayout>
  );
}
