import type { Metadata } from "next";
import Link from "next/link";
import { ContactLine, LegalPage } from "@/components/LegalPage";
import { OPERATOR_NAME, SITE_NAME } from "@/lib/site";

export const metadata: Metadata = {
  title: "Terms of use",
  description: `The terms for using ${SITE_NAME}, where its data comes from, and its limits.`,
};

export default function TermsPage() {
  return (
    <LegalPage
      title="Terms of use"
      intro={
        <p>
          {OPERATOR_NAME && <>{SITE_NAME} is run by {OPERATOR_NAME}. </>}By
          using the site you agree to
          these terms. They&apos;re short, and mostly about what the numbers
          can and can&apos;t tell you.
        </p>
      }
    >
      <h2>What the scores are</h2>
      <p>
        Every score, rating, verdict and ranking on {SITE_NAME} is our own
        analysis of past performance, worked out with the method described on
        each route page. They are an opinion about how reliable a route has
        been, not a promise about how it will run, and not an official
        statistic.
      </p>

      <h2>Check before you travel</h2>
      <ul>
        <li>
          The data we use can be incomplete, late or wrong, and our processing
          of it can be too. We do our best, but we don&apos;t guarantee that
          anything on the site is accurate, complete or up to date.
        </li>
        <li>
          {SITE_NAME} is not a journey planner and doesn&apos;t show live
          running. Check National Rail Enquiries, TfL or your train operator
          for times and disruption before you travel.
        </li>
        <li>
          Delay cost figures are illustrative estimates, not a quote, and not
          advice about compensation. Whether you can claim Delay Repay depends
          on your operator&apos;s own rules.
        </li>
      </ul>

      <h2>We&apos;re independent</h2>
      <p>
        {SITE_NAME} isn&apos;t affiliated with, endorsed by or connected to
        National Rail, Network Rail, the Rail Delivery Group, Transport for
        London or any train operating company. Their names are used only to
        describe where data comes from and which services it covers, and all
        trade marks belong to their owners.
      </p>

      <h2>Where the data comes from</h2>
      <ul>
        <li>
          Train performance: National Rail&apos;s Historical Service Performance
          data, via the Rail Data Marketplace, used under its licence.
        </li>
        <li>
          Tube journeys and line status: Powered by TfL Open Data. Contains OS
          data © Crown copyright and database rights 2016, and Geomni UK Map
          data © and database rights 2019.
        </li>
        <li>
          Maps: © OpenStreetMap contributors, available under the Open Database
          Licence.
        </li>
      </ul>

      <h2>Using the site</h2>
      <p>
        You&apos;re welcome to use, link to and share pages and score cards. Please
        don&apos;t scrape the site in a way that puts load on it, try to break
        or get around its security, or republish our data in bulk as your own
        product.
      </p>

      <h2>Ads</h2>
      <p>
        The site is paid for by ads from third parties, chosen by Google rather
        than by us. An ad appearing here isn&apos;t an endorsement. How ads use
        data is covered in our <Link href="/privacy">privacy policy</Link>.
      </p>

      <h2>Liability</h2>
      <p>
        The site is free and provided as it is. As far as the law allows, we
        aren&apos;t liable for any loss that comes from relying on it, such as
        a missed train, a missed connection or a ticket choice. Nothing in these
        terms limits any liability that can&apos;t legally be limited, or your
        statutory rights.
      </p>

      <h2>Changes and law</h2>
      <p>
        We may change the site or these terms at any time; the date at the top
        shows the latest version. These terms are governed by the law of
        England and Wales. Questions? <ContactLine />.
      </p>
    </LegalPage>
  );
}
