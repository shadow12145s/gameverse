export function PrivacyPage() {
  return (
    <div className="mx-auto max-w-4xl space-y-6 px-4 py-12 sm:px-6">
      <h1 className="font-display text-3xl font-bold text-white">Privacy Policy</h1>
      <div className="gv-panel space-y-5 p-6 text-sm leading-relaxed text-gv-muted sm:p-8">
        <section>
          <h2 className="font-display text-lg font-bold text-white">1. Data We Collect</h2>
          <p className="mt-2">
            When you create a GAMEVERSE account, we store your email address, username, display name, bio, and a
            salted scrypt password hash. Plaintext passwords are never stored.
          </p>
        </section>
        <section>
          <h2 className="font-display text-lg font-bold text-white">2. Gameplay &amp; Analytics</h2>
          <p className="mt-2">
            Play sessions and package downloads record the game ID, launch mode, timestamp, optional user ID, and a
            one-way HMAC-hashed IP identifier for rate limiting and abuse prevention.
          </p>
        </section>
        <section>
          <h2 className="font-display text-lg font-bold text-white">3. Cookies &amp; Security</h2>
          <p className="mt-2">
            GAMEVERSE uses essential HTTP-only session cookies (`gv_session`) for authentication and a double-submit
            CSRF token cookie (`gv_csrf`) to protect account actions. No third-party ad tracking cookies are set.
          </p>
        </section>
        <section>
          <h2 className="font-display text-lg font-bold text-white">4. External Websites</h2>
          <p className="mt-2">
            Games launched via embedded iframes or external links are operated by independent websites with their own
            privacy policies. GAMEVERSE notifies players clearly whenever launching outside the platform.
          </p>
        </section>
      </div>
    </div>
  );
}
