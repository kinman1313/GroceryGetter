import Link from "next/link";
import { LegalPage } from "@/components/LegalPage";
import { SPONSORSHIP_POLICY, SUPPORT_EMAIL } from "@/lib/legal";

export const metadata = { title: "Privacy Policy", description: "What GroceryGetter collects, why, who it is shared with, and how to delete it." };

const mail = <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>;

export default function Privacy() {
  return (
    <LegalPage
      title="Privacy Policy"
      intro={<>
        <p>GroceryGetter (&ldquo;we&rdquo;, &ldquo;us&rdquo;) turns this week&apos;s grocery sales near you into a meal plan and a shopping list. This policy explains what we collect to do that, why, who else sees it, and how you can see or delete it. It applies to yourgrocerygetter.com and the GroceryGetter app.</p>
        <p><b>The short version:</b> we collect what we need to plan your meals and run your account. We don&apos;t sell your personal information, {SPONSORSHIP_POLICY.privacyShort} (see Sponsors below), and you can delete your account from Settings at any time.</p>
      </>}
      sections={[
        {
          id: "collect", title: "What we collect",
          body: <>
            <h3>Information you give us</h3>
            <ul>
              <li><b>Account:</b> your name, email address and password. We store only a salted hash of the password, never the password itself. A profile photo, if you add one.</li>
              <li><b>Household and planning preferences:</b> ZIP code, shopping radius and stores, household size, weekly budget, meals per day, diets, food allergies and dislikes, calorie and protein goals, and cooking-time limits.</li>
              <li><b>What you keep in the app:</b> your pantry, meal plans, shopping lists, completed trips, and votes on whether a deal is still valid.</li>
              <li><b>Receipts you scan:</b> the store, its ZIP code, the date, and each item line with its price, discounts and totals. We read the photo or PDF and then discard it: <b>we never store your receipt photos.</b></li>
              <li><b>Store loyalty cards:</b> card numbers you add so your household can scan them in store. They are encrypted before they are stored.</li>
              <li><b>Messages</b> you send us.</li>
            </ul>
            <h3>If you try it without an account</h3>
            <p>You can try GroceryGetter before you sign up. We then keep what you enter (ZIP code, household size, budget, diet and allergy choices, pantry, plan and list) under an anonymous guest session in your browser, with no name or email attached. We keep only a short, one-way fingerprint of your connection to limit abuse, never the address itself. Receipt scanning, sharing, household invites and billing need an account.</p>
            <h3>Information collected automatically</h3>
            <ul>
              <li><b>Usage events</b> inside the app, such as &ldquo;generated a plan&rdquo; or &ldquo;started checkout&rdquo;, tied to your account, so we can understand what works and fix what doesn&apos;t.</li>
              <li><b>Page-view statistics</b> through Vercel Web Analytics, which counts visits without cookies and without identifying you across sites.</li>
              <li><b>Technical logs</b> kept by our host (such as IP address, browser type and errors), used for security and troubleshooting.</li>
            </ul>
            <h3>Information from others</h3>
            <ul>
              <li><b>Payments:</b> Stripe tells us whether your subscription is active, trialing or cancelled. Stripe handles your card; we never see or store card numbers.</li>
              <li><b>Kroger</b>, only if you connect your Kroger account to send lists to your Kroger cart: an access token that lets us add items to that cart.</li>
            </ul>
            <p><b>Health-related information.</b> Diets, allergies and calorie or protein goals can reveal things about your health. You choose whether to give them. We use them only to plan your meals and keep allergens off your plan.</p>
          </>,
        },
        {
          id: "use", title: "How we use it",
          body: <ul>
            <li>To find stores and weekly ads near your ZIP code, build your meal plan, and keep your household&apos;s list in sync.</li>
            <li>To run your account, your free trial and your subscription, and to send service messages about them.</li>
            <li>To keep the service secure, prevent abuse and fix problems.</li>
            <li>To understand how GroceryGetter is used and improve it.</li>
            <li>To meet legal obligations.</li>
          </ul>,
        },
        {
          id: "share", title: "Who we share it with",
          body: <>
            <p>We don&apos;t sell your personal information, and we don&apos;t share it for targeted advertising. We share only what each service below needs to do its job for us:</p>
            <table>
              <thead><tr><th>Service</th><th>Why</th><th>What it receives</th></tr></thead>
              <tbody>
                <tr><td>Vercel</td><td>Hosting and page-view statistics</td><td>Requests to the site, technical logs</td></tr>
                <tr><td>Turso</td><td>Database hosting</td><td>The data stored in your account</td></tr>
                <tr><td>Stripe</td><td>Payments</td><td>Your email address and payment details, entered on Stripe&apos;s own checkout page</td></tr>
                <tr><td>Resend</td><td>Account emails, such as the reminder before your free trial ends</td><td>Your email address, first name and the email we send you</td></tr>
                <tr><td>Anthropic (Claude)</td><td>An AI review of your weekly plan, and reading receipts you scan</td><td>For plans: household size, budget, diets, allergies, dislikes, cooking-time limit, nearby store names and the draft menu. For receipts: the receipt photo or PDF, sent only to be read and not kept by us. Never your name or email.</td></tr>
                <tr><td>Flipp, Kroger, Zippopotam.us, OpenStreetMap</td><td>Finding weekly ads and stores near you</td><td>Your ZIP code or a location derived from it</td></tr>
                <tr><td>Instacart, Walmart, Kroger</td><td>Only when you choose to send a list to them</td><td>The items on that list</td></tr>
              </tbody>
            </table>
            <p><b>Your household.</b> People you invite to your household can see and edit its shared list, pantry, plans and loyalty cards.</p>
            <p><b>Sponsors.</b> {SPONSORSHIP_POLICY.privacy}</p>
            <p><b>Legal reasons and business transfers.</b> We may disclose information if the law requires it, to protect people&apos;s safety or our rights, or as part of a merger or sale of the business, in which case this policy continues to apply.</p>
          </>,
        },
        {
          id: "public", title: "Receipt Flex share pages",
          body: <p>When you finish a trip, GroceryGetter creates a share page and image showing that trip&apos;s receipt: the items, prices and savings, the week&apos;s menu, store names, and household size. Anyone with the link can view it. It never shows your name or email. You can turn sharing off for any trip, and the link then stops working.</p>,
        },
        {
          id: "prices", title: "Price data",
          body: <p>We keep a long-term history of the prices published in stores&apos; weekly ads and of prices on receipts our users scan, to learn each store&apos;s regular prices and tell real sales from normal prices. From a receipt we add only the store, its area, the week, and each item&apos;s price, never who bought it. That history describes stores and products, not you, and contains no personal information. Deleting a receipt scan also removes the prices it added. We may use it, and share or license it in aggregate form, to run and improve GroceryGetter.</p>,
        },
        {
          id: "cookies", title: "Cookies and local storage",
          body: <ul>
            <li><b>gg_session:</b> one essential cookie that keeps you signed in, for up to 30 days. The site doesn&apos;t work without it.</li>
            <li><b>gg-theme:</b> your color-theme choice, saved in your browser&apos;s local storage.</li>
            <li>Stripe sets its own cookies on its checkout and billing pages for fraud prevention.</li>
          </ul>,
        },
        {
          id: "retention", title: "How long we keep it",
          body: <>
            <p><b>Guest sessions:</b> if you try GroceryGetter without an account and don&apos;t come back for 14 days, we delete that session and everything in it automatically. If you sign up, the same information simply becomes your account.</p>
            <p>We keep your information while your account is open. When you delete your account, we delete your account, profile, photo, usage events and cart-handoff history, and cancel any active subscription. If you were the last member of your household, we also delete the household&apos;s lists, pantry, plans, trips, receipt scans, share pages and loyalty cards. If others remain, those stay with the household.</p>
            <p><b>Receipts:</b> photos are never stored. The lines read from a receipt belong to your household&apos;s Receipts page and stay there until someone in the household deletes the scan, or until the last member deletes their account. If other people remain in your household when you delete your account, the household&apos;s receipt scans and share pages stay with them. To remove one first, delete the scan in Receipts or turn off the share page.</p>
            <p>Copies can remain in backups and logs for a limited time before they are overwritten. Stripe keeps payment records as financial law requires.</p>
          </>,
        },
        {
          id: "choices", title: "Your choices and rights",
          body: <>
            <ul>
              <li><b>See and correct</b> your information in the app, in Settings and Household.</li>
              <li><b>Delete your account</b> at any time in Settings → Delete account.</li>
              <li><b>Cancel your subscription</b> in Settings → Manage subscription.</li>
              <li><b>Stop sharing</b> a trip from its share page.</li>
              <li><b>Delete a receipt scan</b> from Receipts; the prices it added to price history go with it.</li>
              <li><b>Ask for a copy</b> of your information, or ask any privacy question, by emailing {mail}.</li>
            </ul>
            <p>Depending on where you live (for example California, Colorado, Virginia or Texas), you may have the right to access, correct, delete or get a copy of your personal information, and to opt out of its sale or use for targeted advertising. We don&apos;t sell personal information or use it for targeted advertising. To use any of these rights, email us; we&apos;ll respond within 45 days and won&apos;t treat you differently for asking.</p>
          </>,
        },
        {
          id: "security", title: "Security",
          body: <p>Connections to GroceryGetter use HTTPS. Passwords are stored only as salted hashes, and loyalty card numbers are encrypted (AES-256-GCM). Payments are handled entirely by Stripe. No system is perfectly secure, so please use a password you don&apos;t use elsewhere.</p>,
        },
        {
          id: "children", title: "Children",
          body: <p>GroceryGetter is for adults. Account holders must be at least 18, and we don&apos;t knowingly collect personal information from children under 13. If you believe a child has given us information, email {mail} and we&apos;ll delete it.</p>,
        },
        {
          id: "changes", title: "Changes to this policy",
          body: <p>If we change this policy, we&apos;ll update the date at the top. If a change is significant, we&apos;ll also tell you in the app or by email before it takes effect.</p>,
        },
        {
          id: "contact", title: "Contact us",
          body: <p>Questions or requests about privacy: {mail}. See also our <Link href="/terms">Terms of Service</Link>.</p>,
        },
      ]}
    />
  );
}
