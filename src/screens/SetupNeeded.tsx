export default function SetupNeeded() {
  return (
    <div className="mx-auto max-w-lg p-8">
      <h1 className="text-[26px] font-bold">PayUp needs Firebase settings</h1>
      <p className="mt-3 text-ink2">
        Copy <code>.env.example</code> to <code>.env</code> and fill in the <code>VITE_FIREBASE_*</code> values from your Firebase project, then restart
        the dev server. On Cloudflare Pages, add them as environment variables and redeploy. See README.md.
      </p>
    </div>
  );
}
