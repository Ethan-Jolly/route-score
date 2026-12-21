import type { Metadata } from "next";
import Link from "next/link";
import { ContactLine, LegalPage } from "@/components/LegalPage";
import { PrivacySettingsLink } from "@/components/PrivacySettingsLink";
import { OPERATOR_NAME, SITE_NAME } from "@/lib/site";
import { adsEnabled } from "@/lib/ads";

export const metadata: Metadata = {
  title: "Privacy policy",
  description: `What ${SITE_NAME} collects, why, and the choices you have.`,
};

export default function PrivacyPage() {
  return (
    <LegalPage
      title="Privacy policy"
      intro={
        <p>
          {SITE_NAME} has no accounts and no sign-up, and we don&apos;t ask for
          your name or email. This page explains the little we do collect, the
          companies that help run the site, and your rights under UK data
          protection law (the UK GDPR and the Data Protection Act 2018).
        </p>
      }
    >
      <h2>Who we are</h2>
      <p>
        {OPERATOR_NAME
          ? `${SITE_NAME} is run by ${OPERATOR_NAME}, the data controller for the personal data described here.`
          : `${SITE_NAME}'s operator is the data controller for the personal data described here.`} For any privacy question or request,{" "}
        <ContactLine />.
      </p>

      <h2>What we collect and why</h2>
      <ul>
        <li>
          <strong>Server logs.</strong> Like every website, our host (Vercel)
          receives your IP address, browser type and the page you asked for in
          order to deliver it and to protect the site from abuse. These logs
          are kept for a short time and not used to identify you. Lawful basis:
          our legitimate interest in running a secure website.
        </li>
        <li>
          <strong>Visit statistics.</strong> We use Vercel Web Analytics to
          count page views. It sets no cookies, doesn&apos;t follow you across
          other sites, and recognises a visit only through a hash that resets
          every day. Lawful basis: legitimate interests (knowing which pages
          are useful).
        </li>
        <li>
          <strong>Route lookups.</strong> We count how often each route is
          looked up, so popular routes are kept up to date. The count isn&apos;t
          linked to you or your device.
        </li>
        <li>
          <strong>On your device only.</strong> If you pin your commute or
          enter a ticket price for the delay cost, it&apos;s saved in your
          browser&apos;s local storage so it&apos;s there next time. It never
          leaves your device, and you can clear it in your browser settings.
        </li>
        <li>
          <strong>Maps.</strong> When you open a map, your browser loads the
          map images from a tile provider (currently OpenStreetMap), which
          receives your IP address in order to send them.
        </li>
      </ul>

      {adsEnabled && (
        <>
          <h2>Advertising</h2>
          <p>
            {SITE_NAME} is free and paid for by ads served by Google AdSense.
            Google and its advertising partners can use cookies and similar
            technology to show ads, limit how often you see the same one, measure
            them and prevent fraud. If you agree, they may also use them to show
            ads based on your interests.
          </p>
          <ul>
            <li>
              Visitors in the UK and EEA are asked before any of this happens. If
              you decline, you&apos;ll still see ads, but they won&apos;t be
              personalised to you. Lawful basis: your consent.
            </li>
            <li>
              You can change your choice at any time with the{" "}
              <PrivacySettingsLink className="font-medium text-emerald-700 underline underline-offset-2" />{" "}
              link at the bottom of every page.
            </li>
            <li>
              How Google uses information from sites that show its ads:{" "}
              <a href="https://policies.google.com/technologies/partner-sites" rel="noopener">
                policies.google.com/technologies/partner-sites
              </a>
              . You can turn off personalised ads from Google everywhere at{" "}
              <a href="https://myadcenter.google.com" rel="noopener">
                myadcenter.google.com
              </a>
              , and from many other ad companies at{" "}
              <a href="https://www.youronlinechoices.com/uk" rel="noopener">
                youronlinechoices.com
              </a>
              .
            </li>
          </ul>
        </>
      )}

      <h2>Who else handles data</h2>
      <ul>
        <li>
          <strong>Vercel</strong> hosts the site and provides the visit
          statistics.
        </li>
        <li>
          <strong>Neon</strong> hosts our database of train performance and
          route lookup counts, which holds no personal data.
        </li>
        {adsEnabled && (
          <li>
            <strong>Google</strong> serves the ads, as described above.
          </li>
        )}
        <li>
          <strong>OpenStreetMap</strong> supplies the map images.
        </li>
      </ul>
      <p>
        Some of these companies process data in the United States. Where they
        do, the transfer is protected by safeguards recognised under UK law,
        such as the UK Extension to the EU–US Data Privacy Framework or the
        UK&apos;s international data transfer agreement.
      </p>

      <h2>Your rights</h2>
      <p>
        You can ask us for a copy of personal data we hold about you, ask us to
        correct or delete it, object to how we use it, and withdraw consent at
        any time. Since we don&apos;t know who our visitors are, we&apos;ll
        usually have nothing to give you, but to make a request,{" "}
        <ContactLine />. If you&apos;re unhappy with how we&apos;ve handled
        your data, you can complain to the Information Commissioner&apos;s
        Office at{" "}
        <a href="https://ico.org.uk/make-a-complaint/" rel="noopener">
          ico.org.uk
        </a>
        .
      </p>

      <h2>Children</h2>
      <p>
        {SITE_NAME} isn&apos;t aimed at children under 13, and we don&apos;t
        knowingly collect their data.
      </p>

      <h2>Changes</h2>
      <p>
        If this policy changes, we&apos;ll update it here and change the date at
        the top. See also our <Link href="/terms">terms of use</Link>.
      </p>
    </LegalPage>
  );
}
