export function TermsPage() {
  return (
    <div className="mx-auto max-w-4xl space-y-6 px-4 py-12 sm:px-6">
      <h1 className="font-display text-3xl font-bold text-white">Terms &amp; Conditions</h1>
      <div className="gv-panel space-y-5 p-6 text-sm leading-relaxed text-gv-muted sm:p-8">
        <section>
          <h2 className="font-display text-lg font-bold text-white">1. Platform Usage</h2>
          <p className="mt-2">
            GAMEVERSE provides tools for discovering, launching, and publishing browser games. You agree not to abuse
            rate limits, bypass security checks, or submit malicious archives or URLs.
          </p>
        </section>
        <section>
          <h2 className="font-display text-lg font-bold text-white">2. Third-Party Games &amp; Links</h2>
          <p className="mt-2">
            Metadata fetched from public websites respects robots policies and header restrictions. External games
            remain the property of their respective creators and rights holders. Publishers must hold permission to
            link, embed, or upload any game package.
          </p>
        </section>
        <section>
          <h2 className="font-display text-lg font-bold text-white">3. Sandboxed Hosting</h2>
          <p className="mt-2">
            All uploaded ZIP packages and imported GitHub static builds are treated as untrusted content, checked for
            malicious structures, and served under strict browser sandbox policies.
          </p>
        </section>
        <section>
          <h2 className="font-display text-lg font-bold text-white">4. Reports &amp; Removal</h2>
          <p className="mt-2">
            Rights holders and players may report broken links, framing violations, or copyright concerns from any Game
            Details page or the Contact page for administrator review.
          </p>
        </section>
      </div>
    </div>
  );
}
