import Link from "next/link";
import { LegalPage } from "@/components/LegalPage";
import { PRO_PRICE_CENTS } from "@/lib/services/billing";
import { PRO_TRIAL_DAYS } from "@/lib/auth/access";
import { env } from "@/lib/env";

export const metadata = { title: "Terms of Service", description: "The terms for using GroceryGetter and the Pro subscription." };

export default function TermsPage() {
  const email = env.supportEmail;
  const price = `$${(PRO_PRICE_CENTS / 100).toFixed(2)}`;
  return (
    <LegalPage title="Terms of Service">
      <p>These terms are an agreement between you and GroceryGetter (&quot;we&quot;, &quot;us&quot;). By creating an account or using GroceryGetter you agree to them, and to our <Link href="/privacy">Privacy Policy</Link>.</p>

      <h2>The service</h2>
      <p>GroceryGetter reads published weekly grocery ads near you and builds meal plans and shopping lists from them. Prices, sales and availability come from retailers and can change, end early, or differ in store. We work to show them accurately, but we cannot guarantee any price, product or saving. The store&apos;s price at checkout is the one that counts.</p>

      <h2>Food, nutrition and allergies</h2>
      <p>Meal plans, recipes and nutrition numbers are estimates for general information, not medical or dietary advice. Always read product labels and check ingredients yourself, especially for allergies. Talk to a doctor or dietitian about specific health needs.</p>

      <h2>Your account</h2>
      <p>You must be at least 13 years old, and at least 18 (or have a parent&apos;s permission) to buy Pro. Keep your password safe; you are responsible for activity on your account. Give us accurate information.</p>

      <h2>Free plan, trial and Pro</h2>
      <ul>
        <li>The free plan includes deals, the shopping list, pantry and household sharing.</li>
        <li>New accounts get {PRO_TRIAL_DAYS} days of Pro free, with no card required. When the trial ends you return to the free plan unless you subscribe.</li>
        <li>Pro costs {price} per month (plus any applicable tax), billed in advance through Stripe and renewing automatically each month until you cancel. If you subscribe during your trial, billing starts when the trial ends.</li>
        <li>You can cancel any time in <Link href="/app/settings">Settings</Link> or the billing portal. You keep Pro until the end of the period you paid for, and you will not be charged again. Except where the law requires, payments are not refundable.</li>
        <li>We may change the price with at least 30 days&apos; notice. A change applies from your next renewal after the notice, and you can cancel before then.</li>
      </ul>

      <h2>Acceptable use</h2>
      <p>Don&apos;t misuse GroceryGetter: no scraping or reselling our data, no attempts to break or overload the service, no fake deal votes, and nothing illegal or abusive in content you share. We may suspend accounts that do.</p>

      <h2>Third-party stores and services</h2>
      <p>Cart handoff to Kroger, Instacart or Walmart, and payments through Stripe, are governed by those companies&apos; own terms. We may earn a commission when you shop through a cart link; it never changes the prices we show. Sponsored items appear only when they are the cheapest option.</p>

      <h2>Our content</h2>
      <p>The app, its recipes, design and software belong to GroceryGetter. You may use them for your own household. Anything you create, such as lists and share cards, stays yours; you let us store and display it to run the service.</p>

      <h2>Disclaimers and limits</h2>
      <p>GroceryGetter is provided &quot;as is&quot;. To the fullest extent the law allows, we disclaim implied warranties and are not liable for indirect or consequential losses. Our total liability for any claim is limited to the amount you paid us in the 12 months before it arose, or $50 if that is more.</p>

      <h2>Ending</h2>
      <p>You can stop using GroceryGetter and delete your account at any time. We may suspend or end the service, or an account that breaks these terms; if we end a paid subscription without cause, we will refund the unused part.</p>

      <h2>Changes and law</h2>
      <p>We may update these terms. If a change matters, we will update the date above and tell you in the app; using GroceryGetter after that means you accept it. These terms are governed by the laws of the State of Texas, USA.</p>

      <h2>Contact</h2>
      <p>Questions: <a href={`mailto:${email}`}>{email}</a>.</p>
    </LegalPage>
  );
}
