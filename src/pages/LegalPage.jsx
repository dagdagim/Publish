import React from 'react';
import { Link } from 'react-router-dom';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { CONTACT_EMAIL, POLICY_UPDATED, SITE_NAME } from '../config/site';

function ContactLine({ topic }) {
  if (CONTACT_EMAIL) {
    return <>Email <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a> about {topic}.</>;
  }
  return <>Contact {SITE_NAME} through our <Link to="/publishers/tobiyastudio">publisher page</Link> about {topic}.</>;
}

function Privacy() {
  return (
    <>
      <h1>Privacy policy</h1>
      <p className="legal-updated">Last updated {POLICY_UPDATED}</p>

      <p>This page explains what {SITE_NAME} stores about you when you use this website, and why.</p>

      <h2>When you sign in with Google</h2>
      <p>
        Google shares your name, email address, profile photo and a Google account ID with us. We use them to
        create your account, keep you signed in, and show your name on reviews you write. We can't see your
        Google password, your Gmail messages or anything else in your Google account.
      </p>

      <h2>What we store</h2>
      <ul>
        <li>Your account: name, email address, profile photo link and the date you joined.</li>
        <li>Sign-in sessions, so you stay signed in on your devices. Signing out ends the session on that device.</li>
        <li>Reviews you post: your name, star rating and text. Reviews are public.</li>
        <li>Counts of how many times each app is viewed and downloaded. These counts are not linked to your name.</li>
      </ul>

      <h2>What stays on your device</h2>
      <p>
        Apps you save with the heart button are kept in your browser only, not on our servers. Clearing your browser
        data removes them.
      </p>

      <h2>Where it's kept</h2>
      <p>
        The website runs on Vercel and the data is stored in a MongoDB database. We don't sell your data, we don't
        show ads, and we don't use advertising or tracking cookies.
      </p>

      <h2>Apps you download</h2>
      <p>
        Each app is made by its publisher. Once installed, an app follows its own privacy practices, which can differ
        from this website's. Check the app's page and the app itself before you use it.
      </p>

      <h2>Deleting your data</h2>
      <p>
        You can ask us to delete your account and your reviews at any time. <ContactLine topic="your data or to delete your account" />
      </p>

      <h2>Changes</h2>
      <p>If we change this policy, we'll update this page and the date at the top.</p>
    </>
  );
}

function Terms() {
  return (
    <>
      <h1>Terms of use</h1>
      <p className="legal-updated">Last updated {POLICY_UPDATED}</p>

      <p>By using {SITE_NAME} you agree to these terms. If you don't agree, please don't use the site.</p>

      <h2>Accounts</h2>
      <p>
        You sign in with your Google account. Keep your Google account secure: anyone who can use it can use your
        {' '}{SITE_NAME} account. We may suspend accounts that misuse the site.
      </p>

      <h2>Downloading and installing apps</h2>
      <p>
        Apps on {SITE_NAME} are made by their publishers. Android apps are installed from an APK file, so Android will
        ask you to allow installs from your browser. Only install apps you trust, and keep a backup of anything
        important on your phone. Apps are provided as they are, and we can't promise any app will work on every device.
      </p>

      <h2>Reviews</h2>
      <p>
        Reviews must be honest and about the app. Don't post spam, insults, personal information or illegal content.
        We may remove reviews that break these rules.
      </p>

      <h2>Removing apps</h2>
      <p>We may remove any app or update from the store at any time, for example if it's reported as harmful.</p>

      <h2>Liability</h2>
      <p>
        As far as the law allows, {SITE_NAME} isn't responsible for loss or damage caused by apps you install
        from the site.
      </p>

      <h2>Questions</h2>
      <p><ContactLine topic="these terms" /></p>
    </>
  );
}

export default function LegalPage({ page = 'privacy' }) {
  useDocumentTitle(page === 'terms' ? 'Terms of use' : 'Privacy policy');
  return (
    <article className="legal container">
      {page === 'terms' ? <Terms /> : <Privacy />}
    </article>
  );
}
