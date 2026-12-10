import { LegalPage } from "@/components/LegalPage";

export const metadata = { title: "Terms of use", robots: { index: true, follow: true } };

export default function Terms() {
  return (
    <LegalPage title="Terms of use" updated="10 December 2026">
      <p>
        Parterre Ventures (&quot;Parterre&quot;) at parterreventures.com is a private venture studio. Access is by invitation only. By signing in you agree to these terms.
      </p>

      <h2>Your account</h2>
      <p>Keep your sign-in details to yourself and use the Studio only for the ventures you have been invited to.</p>

      <h2>Your content</h2>
      <p>
        You keep ownership of what you add. You give Parterre permission to store it and to process it, including with AI models, so the Studio can work on the
        venture. Only add material you have the right to share.
      </p>

      <h2>AI-generated work</h2>
      <p>
        Much of the planning, research and writing in Parterre is produced by AI. It can be wrong or incomplete. It isn&apos;t legal, financial, tax, medical or other
        professional advice; check anything important with a qualified professional before relying on it.
      </p>

      <h2>Connected services</h2>
      <p>
        If you connect a service such as Google Drive, Parterre uses it only as described in the <a href="/privacy">privacy policy</a>, and that service&apos;s own terms
        also apply. You can disconnect it at any time.
      </p>

      <h2>Availability and changes</h2>
      <p>
        The Studio is provided as it is and may change, pause or stop. To the extent the law allows, Parterre isn&apos;t liable for indirect loss arising from its use.
        Nothing here limits your rights under the Australian Consumer Law. These terms are governed by the laws of Queensland, Australia.
      </p>

      <h2>Contact</h2>
      <p>
        <a href="mailto:hello@parterreventures.com">hello@parterreventures.com</a>
      </p>
    </LegalPage>
  );
}
