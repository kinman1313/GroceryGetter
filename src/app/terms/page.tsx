import Link from "next/link";
import { LegalPage } from "@/components/LegalPage";
import { GOVERNING_LAW_STATE, SUPPORT_EMAIL } from "@/lib/legal";
import { PRO_TRIAL_DAYS } from "@/lib/auth/access";
import { PRO_YEARLY_LABEL } from "@/lib/pricing";

export const metadata = { title: "Terms of Service", description: "The terms for using GroceryGetter, including the free trial, the Pro subscription and cancelling." };

const mail = <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>;
const trialWeeks = Math.round(PRO_TRIAL_DAYS / 7);

export default function Terms() {
  return (
    <LegalPage
      title="Terms of Service"
      intro={<>
        <p>These terms are an agreement between you and GroceryGetter (&ldquo;we&rdquo;, &ldquo;us&rdquo;) for using yourgrocerygetter.com and the GroceryGetter app (the &ldquo;Service&rdquo;). By creating an account or using the Service, you agree to them and to our <Link href="/privacy">Privacy Policy</Link>. If you don&apos;t agree, please don&apos;t use the Service.</p>
      </>}
      sections={[
        {
          id: "eligibility", title: "Who can use GroceryGetter",
          body: <p>You must be at least 18 years old and able to form a binding contract. The Service is designed for shoppers in the United States. You&apos;re responsible for keeping your password safe and for activity under your account. Tell us at {mail} if you think someone else has used it.</p>,
        },
        {
          id: "service", title: "What the Service does, and its limits",
          body: <>
            <p>GroceryGetter reads the weekly ads that stores publish, matches sale items to products, and suggests meal plans and shopping lists.</p>
            <ul>
              <li><b>Prices and availability are the store&apos;s, not ours.</b> Ads can contain errors, items sell out, and prices, limits, loyalty-card and coupon conditions can differ in store. The store&apos;s price at checkout is the one that counts.</li>
              <li><b>Savings are calculated, not guaranteed.</b> We measure savings against the store&apos;s regular price when we know it. Where we don&apos;t, we use a typical U.S. price and mark the amount with &ldquo;~&rdquo; as an estimate.</li>
              <li><b>We aren&apos;t affiliated with the stores</b> shown in the Service unless we say so, and their names and logos belong to them.</li>
              <li>We may change, add or remove features, and the Service may sometimes be unavailable.</li>
            </ul>
          </>,
        },
        {
          id: "food", title: "Food, allergies and nutrition",
          body: <>
            <p>Meal plans, recipes, and calorie and protein figures are general information, not medical or dietary advice. Nutrition values are estimates.</p>
            <p><b>Always read product labels.</b> We filter recipes by the allergies and diets you tell us about, but products change, ads don&apos;t list every ingredient, and matching can be wrong. You are responsible for checking that food is safe for everyone you feed. If you have a medical condition or serious allergy, follow the advice of your doctor or dietitian.</p>
            <p>Follow safe food handling and cooking practices, including cooking meat, poultry, seafood and eggs to safe internal temperatures.</p>
          </>,
        },
        {
          id: "pro", title: "Free trial, Pro subscription and billing",
          body: <ul>
            <li><b>Free plan.</b> Deals, unit prices, the shared list and the pantry are free.</li>
            <li><b>Free trial.</b> New accounts get Pro free for {trialWeeks} weeks ({PRO_TRIAL_DAYS} days), with no card needed. When the trial ends, Pro features stop unless you subscribe. Nothing is charged unless you subscribe.</li>
            <li><b>Pro subscription.</b> Pro costs the price shown at checkout, plus any applicable tax: currently $5 per month on the monthly plan, or {PRO_YEARLY_LABEL} per year on the yearly plan, where offered. You pay in advance for each month or year through Stripe. If you subscribe during your trial, your first charge is on the day the trial ends.</li>
            <li><b>Automatic renewal.</b> Your subscription renews automatically at the end of each billing period (every month, or every year on the yearly plan), and you authorize us, through Stripe, to charge your payment method for each new period until you cancel. Before a yearly plan renews, we&apos;ll email you a reminder with the date and amount.</li>
            <li><b>Cancelling.</b> Cancel any time in Settings → Manage subscription. Cancellation takes effect at the end of the current billing period, and you keep Pro until then. Deleting your account also cancels your subscription.</li>
            <li><b>Switching plans.</b> You can switch between monthly and yearly in Settings → Manage subscription. Stripe credits the unused part of your current plan toward the new one.</li>
            <li><b>Refunds.</b> Payments are non-refundable and we don&apos;t give credits for partial periods, except where the law requires it or as described above for switching plans. If something went wrong, email {mail} and we&apos;ll look at it.</li>
            <li><b>Failed payments.</b> If a payment fails, Stripe will retry it. If it still can&apos;t be collected, your account returns to the Free plan.</li>
            <li><b>Price changes.</b> We&apos;ll give you at least 30 days&apos; notice of a price change, which applies from your next billing period after the notice. You can cancel before it takes effect.</li>
          </ul>,
        },
        {
          id: "sponsored", title: "Sponsored products",
          body: <p>Brands may pay for their product to be suggested in plans. A sponsored product is shown only when it is already the cheapest option for that item, and it is labeled as sponsored. You never pay more because of a sponsorship.</p>,
        },
        {
          id: "third", title: "Other services",
          body: <p>You can send lists to Instacart, Walmart or Kroger, and payments go through Stripe. Those services are run by other companies under their own terms and privacy policies, and we aren&apos;t responsible for them, including their prices, orders or deliveries.</p>,
        },
        {
          id: "content", title: "Your content and households",
          body: <>
            <p>You own what you put into GroceryGetter, such as your lists, pantry and photos. You give us permission to store, process and display it as needed to run the Service for you and your household, and, for trips you share, to show the share page and image publicly.</p>
            <p>Everyone in a household can see and change its shared list, pantry, plans and loyalty cards. Only invite people you trust.</p>
            <p>Deal votes help other shoppers. Please vote honestly.</p>
          </>,
        },
        {
          id: "rules", title: "Rules of use",
          body: <>
            <p>Don&apos;t:</p>
            <ul>
              <li>break the law, or infringe anyone&apos;s rights, using the Service;</li>
              <li>scrape, copy or resell the Service&apos;s data, or access it by automated means except as we allow;</li>
              <li>interfere with, overload or try to break the Service&apos;s security, or reverse engineer it;</li>
              <li>post false deal votes, or misuse share pages, invitations or loyalty cards;</li>
              <li>use someone else&apos;s account or payment method without permission.</li>
            </ul>
            <p>We may suspend or close accounts that break these rules.</p>
          </>,
        },
        {
          id: "ours", title: "Our property",
          body: <p>The Service, including its software, design, recipes, product catalog and price history, belongs to us and our licensors. These terms give you a personal, non-transferable right to use the Service; they don&apos;t transfer any ownership to you.</p>,
        },
        {
          id: "ending", title: "Ending your use",
          body: <p>You can stop using GroceryGetter and delete your account at any time in Settings. We may suspend or end your access if you break these terms, or stop offering the Service with reasonable notice. If we stop the Service, we&apos;ll refund any prepaid, unused part of your subscription. The sections on food safety, our property, disclaimers, limits of liability and disputes continue to apply after your use ends.</p>,
        },
        {
          id: "disclaimers", title: "Disclaimers",
          body: <p>The Service is provided &ldquo;as is&rdquo; and &ldquo;as available&rdquo;. To the fullest extent the law allows, we disclaim all warranties, express or implied, including merchantability, fitness for a particular purpose, accuracy and non-infringement. We don&apos;t promise that the Service, ad data, prices, savings figures or nutrition information will be accurate, complete or uninterrupted.</p>,
        },
        {
          id: "liability", title: "Limits of our liability",
          body: <>
            <p>To the fullest extent the law allows, we aren&apos;t liable for indirect, incidental, special, consequential or punitive damages, or for lost profits, data or savings. Our total liability for any claim relating to the Service is limited to the greater of the amount you paid us in the 12 months before the claim and US$50.</p>
            <p>Some places don&apos;t allow some of these limits, so they may not all apply to you. Nothing in these terms limits liability that can&apos;t be limited by law.</p>
          </>,
        },
        {
          id: "disputes", title: "Disputes",
          body: <p>If you have a problem with the Service, please email {mail} first. Most issues can be sorted out quickly and informally, and we&apos;ll try in good faith to resolve yours within 30 days.{GOVERNING_LAW_STATE ? ` These terms are governed by the laws of the State of ${GOVERNING_LAW_STATE} and of the United States, without regard to conflict-of-law rules.` : ""}</p>,
        },
        {
          id: "changes", title: "Changes to these terms",
          body: <p>We may update these terms. We&apos;ll change the date at the top, and for significant changes we&apos;ll tell you in the app or by email at least 14 days before they take effect. Continuing to use the Service after that means you accept the new terms. If you don&apos;t, you can cancel and delete your account.</p>,
        },
        {
          id: "contact", title: "Contact us",
          body: <p>Questions about these terms or your account: {mail}.</p>,
        },
      ]}
    />
  );
}
