import type { Metadata } from "next";
import Link from "next/link";
import { LegalPage } from "@/components/legal/legal-page";

export const metadata: Metadata = { title: "Cookie Policy" };

const ROWS = [
  {
    name: "__client_uat*, __session*, __clerk_db_jwt*",
    setBy: "Clerk",
    purpose: "Keeps you signed in (__clerk_db_jwt is used in development only)",
    type: "Necessary",
  },
  {
    name: "active_account_id (1 year)",
    setBy: "This site",
    purpose: "Remembers which portfolio is selected",
    type: "Necessary",
  },
  {
    name: "profile_synced (24 hours)",
    setBy: "This site",
    purpose: "Limits how often your profile is refreshed",
    type: "Functional",
  },
  {
    name: "signup_plan (browser session storage, until the tab is closed)",
    setBy: "This site",
    purpose: "Remembers the plan you picked while you create an account",
    type: "Functional",
  },
  {
    name: "__clerk_environment, __clerk_protect_*, clerk_telemetry_throttler (browser local storage)",
    setBy: "Clerk",
    purpose: "Sign-in settings, bot protection and, in development, usage reporting to Clerk",
    type: "Necessary / development",
  },
];

export default function CookiesPage() {
  return (
    <LegalPage title="Cookie Policy">
      <p>
        Cookies and browser storage are small pieces of data saved in your browser. We use them for
        signing in and running the app. We do not use analytics or advertising cookies.
      </p>

      <div className="mt-4 overflow-x-auto rounded-lg border bg-card">
        <table className="w-full min-w-[36rem] text-left">
          <caption className="sr-only">Cookies and browser storage used by this site</caption>
          <thead>
            <tr className="border-b">
              {["Name", "Set by", "Purpose", "Type"].map((heading) => (
                <th key={heading} scope="col" className="px-3 py-2 font-semibold">
                  {heading}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {ROWS.map((row) => (
              <tr key={row.name} className="border-b align-top last:border-0">
                <th scope="row" className="px-3 py-2 font-mono text-xs font-normal break-all">
                  {row.name}
                </th>
                <td className="px-3 py-2">{row.setBy}</td>
                <td className="px-3 py-2">{row.purpose}</td>
                <td className="px-3 py-2">{row.type}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h2>Payments</h2>
      <p>Stripe sets its own cookies on its payment page, under Stripe&apos;s own policies.</p>

      <h2>Pictures from other sites</h2>
      <p>
        The home page loads a pricing background picture from cdn.21st.dev. We do not control what that
        service logs. See the <Link href="/privacy">Privacy Policy</Link>.
      </p>

      <h2>Your choices</h2>
      <p>
        You can block or delete cookies in your browser settings. Signing in will not work without the
        necessary ones. For how we handle information, see the <Link href="/privacy">Privacy Policy</Link>.
      </p>
    </LegalPage>
  );
}
