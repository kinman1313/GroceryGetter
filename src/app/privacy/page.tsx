import Link from "next/link";
import { LegalPage } from "@/components/LegalPage";
import { env } from "@/lib/env";

export const metadata = { title: "Privacy Policy", description: "What GroceryGetter collects, why, who it is shared with, and how to delete it." };

export default function PrivacyPage() {
  const email = env.supportEmail;
  return (
    <LegalPage title="Privacy Policy">
      <p>GroceryGetter (&quot;we&quot;, &quot;us&quot;) builds weekly meal plans and shopping lists from grocery sales near you. This page explains what we collect, why, and the choices you have. We do not sell your personal information.</p>

      <h2>What we collect</h2>
      <ul>
        <li><b>Account:</b> your email, name, and a hashed password (we never store the password itself). An optional profile photo.</li>
        <li><b>Planning preferences:</b> ZIP code and search radius, household size, weekly budget, meals per day, cook-time limit, diets, allergens, dislikes, and calorie and protein targets. Allergens and diets are used only to keep unsafe or unwanted foods out of your plan.</li>
        <li><b>What you do in the app:</b> meal plans, shopping lists and check-offs, pantry items, household membership, deal votes, and the share cards you create.</li>
        <li><b>Loyalty cards:</b> store loyalty numbers you choose to save. They are encrypted before they are stored.</li>
        <li><b>Billing:</b> if you subscribe to Pro, Stripe handles your payment. We receive your subscription status and a Stripe customer id, never your full card number.</li>
        <li><b>Usage and device data:</b> basic events (for example &quot;plan created&quot;) to understand which features help, and privacy-friendly page analytics from Vercel that do not use cookies.</li>
      </ul>

      <h2>How we use it</h2>
      <ul>
        <li>To find the stores and sales near your ZIP code and build your plan and list.</li>
        <li>To run your account, household sharing, and your Pro subscription or free trial.</li>
        <li>To keep the service secure, fix problems, and improve it.</li>
        <li>To show savings honestly, we keep an anonymous history of advertised prices per area. It contains store prices, not anything about you.</li>
      </ul>

      <h2>Who we share it with</h2>
      <p>Only the service providers that run GroceryGetter, and only what each one needs:</p>
      <ul>
        <li><b>Stripe</b> for payments and subscription management.</li>
        <li><b>Vercel</b> (hosting and analytics) and <b>Turso</b> (database) to run the app and store your data.</li>
        <li><b>Anthropic</b> to refine meal plans with AI. It receives your planning preferences (household size, budget, diets, allergens, dislikes, nutrition targets) and this week&apos;s deals, not your name or email.</li>
        <li><b>Kroger, Instacart and Walmart</b> only when you choose to send a list to their cart. If you connect a Kroger account, we store the access it grants so we can fill your cart.</li>
      </ul>
      <p>We may also disclose information if the law requires it, or to protect the rights and safety of our users or of GroceryGetter.</p>

      <h2>Cookies</h2>
      <p>We use one essential cookie to keep you signed in. We do not use advertising or tracking cookies.</p>

      <h2>Keeping and deleting your data</h2>
      <p>Your data stays while your account is open. You can delete your account at any time in <Link href="/app/settings">Settings</Link>. That removes your account, preferences, plans, lists, pantry, photo and loyalty cards, and cancels any Pro subscription. Stripe keeps payment records it is required to keep by law.</p>

      <h2>Your choices and rights</h2>
      <p>You can view and change your information in the app, and ask us for a copy of it, a correction, or its deletion. Depending on where you live (for example California or Texas), you may have more rights under local law. Email <a href={`mailto:${email}`}>{email}</a> and we will respond within 30 days.</p>

      <h2>Security</h2>
      <p>Passwords are hashed, loyalty numbers are encrypted, and all traffic uses HTTPS. No system is perfectly secure, so please use a password you do not use anywhere else.</p>

      <h2>Children</h2>
      <p>GroceryGetter is not meant for children under 13, and we do not knowingly collect their information.</p>

      <h2>Changes</h2>
      <p>If we change this policy in a way that matters, we will update the date above and tell you in the app.</p>

      <h2>Contact</h2>
      <p>Questions: <a href={`mailto:${email}`}>{email}</a>.</p>
    </LegalPage>
  );
}
