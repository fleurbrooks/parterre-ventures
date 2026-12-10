import { LegalPage } from "@/components/LegalPage";

export const metadata = { title: "Privacy policy", robots: { index: true, follow: true } };

export default function Privacy() {
  return (
    <LegalPage title="Privacy policy" updated="10 December 2026">
      <p>
        Parterre Ventures (&quot;Parterre&quot;, &quot;we&quot;) is a private, invitation-only venture studio based in Brisbane, Australia, at parterreventures.com. This policy
        explains what we collect, why, and the choices you have. We handle personal information in line with the Australian Privacy Principles.
      </p>

      <h2>What we collect</h2>
      <ul>
        <li>Your account details: your name and email address, used to sign you in and show who said what.</li>
        <li>What you add to a venture: messages, comments, tasks, files, images and links.</li>
        <li>Basic technical information needed to keep the service secure and working, such as sign-in sessions.</li>
      </ul>

      <h2>Google Drive</h2>
      <p>
        If the Studio owner connects Google Drive, Parterre asks Google for access to Drive so that each venture&apos;s Project Manager can list, read, create and edit
        files inside the one folder the owner links to that venture. Parterre does not open, read or change anything outside those folders, and it never shares or
        deletes Drive files. The Google sign-in token is stored encrypted on our servers and is deleted when Drive is disconnected in Settings; you can also remove
        access at any time at <a href="https://myaccount.google.com/permissions">myaccount.google.com/permissions</a>.
      </p>
      <p>
        Parterre&apos;s use and transfer of information received from Google APIs adheres to the{" "}
        <a href="https://developers.google.com/terms/api-services-user-data-policy">Google API Services User Data Policy</a>, including the Limited Use requirements. Drive
        data is used only to provide the features you see in Parterre. It is not sold, not used for advertising, and not used to train AI models.
      </p>

      <h2>How we use information</h2>
      <p>
        To run the Studio and its ventures: to show your work to the people you share a venture with, and to let the AI Project Manager and specialists plan, research
        and write for the venture. Lessons the Studio keeps for reuse across ventures are stripped of names, prices and other private details first.
      </p>

      <h2>Who processes it</h2>
      <ul>
        <li>Supabase (database, sign-in and file storage, Sydney region).</li>
        <li>Vercel (hosting).</li>
        <li>Anthropic and, if enabled, OpenAI (AI models that do the venture work). Content is sent to them only to produce the response asked for.</li>
        <li>Resend (sending sign-in and invitation emails).</li>
        <li>Google (Drive, only if connected).</li>
      </ul>
      <p>Some of these providers store or process data outside Australia. We don&apos;t sell personal information or share it for advertising.</p>

      <h2>Keeping and deleting it</h2>
      <p>
        We keep information while a venture is active or archived. When a venture is deleted, its records and files are deleted from Parterre. You can ask for a copy of
        your information, a correction or deletion by emailing us.
      </p>

      <h2>Contact</h2>
      <p>
        Email <a href="mailto:hello@parterreventures.com">hello@parterreventures.com</a>. If you aren&apos;t satisfied with our answer, you can contact the Office of the
        Australian Information Commissioner at oaic.gov.au.
      </p>
    </LegalPage>
  );
}
