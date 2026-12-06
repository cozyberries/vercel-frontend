import type { Metadata } from "next";
import Link from "next/link";
import { LegalContact, LegalPage, LegalSection } from "@/components/legal/LegalPage";
import { STALL } from "@/lib/config/business";
import {
  DISPATCH_ESTIMATE,
  PRIVACY_PATH,
  REFUND_WORKING_DAYS,
  RETURN_WINDOW_DAYS,
} from "@/lib/config/policies";
import { DELIVERY_CHARGE_INR, FREE_DELIVERY_THRESHOLD } from "@/lib/constants";
import { SOCIAL_CONTACTS } from "@/lib/constants/social";

export const metadata: Metadata = {
  title: "Terms of Service | CozyBerries",
  description:
    "The terms for shopping at CozyBerries: accounts, prices, UPI payment, delivery and stall pickup, cancellations, returns, exchanges and refunds.",
};

const rupees = (amount: number) => `₹${amount.toLocaleString("en-IN")}`;

export default function TermsOfServicePage() {
  return (
    <LegalPage title="Terms of Service">
      <LegalSection id="about" title="1. About these terms">
        <p>
          These terms apply when you use cozyberries.in or buy from CozyBerries (&quot;we&quot;, &quot;us&quot;), a
          baby and children&apos;s clothing business based in Bengaluru, India. By using the store, creating an
          account or placing an order, you agree to them and to our{" "}
          <Link href={PRIVACY_PATH}>Privacy Policy</Link>. If you do not agree, please do not use the store.
        </p>
      </LegalSection>

      <LegalSection id="account" title="2. Your account">
        <ul>
          <li>You must be 18 or older to create an account or place an order.</li>
          <li>
            You can sign in with your mobile number and a one-time code, with Google, or with an email and password.
            Give us correct details and keep them up to date, because we use them to deliver your orders.
          </li>
          <li>
            Keep your one-time codes and password to yourself. You are responsible for orders placed from your
            account. Tell us straight away if you think someone else has used it.
          </li>
          <li>We may suspend or close an account that is used for fraud, abuse or in breach of these terms.</li>
        </ul>
      </LegalSection>

      <LegalSection id="products" title="3. Products">
        <ul>
          <li>
            We describe and photograph our products as accurately as we can. Colours can look a little different
            from one screen to another, and prints may sit differently on each piece.
          </li>
          <li>
            Sizes are sold by age band as a guide. Children of the same age vary, so please check the size details
            on the product page.
          </li>
          <li>
            Stock is limited and made in small batches. An item in your cart is not reserved until your order is
            paid for.
          </li>
        </ul>
      </LegalSection>

      <LegalSection id="prices" title="4. Prices and offers">
        <ul>
          <li>All prices are in Indian rupees and include GST.</li>
          <li>
            Delivery costs {rupees(DELIVERY_CHARGE_INR)} on orders below {rupees(FREE_DELIVERY_THRESHOLD)} and is
            free on orders of {rupees(FREE_DELIVERY_THRESHOLD)} or more. Collecting from our stall is free. The
            exact charge is shown at checkout before you pay.
          </li>
          <li>
            Prices and offers can change at any time, but a change never affects an order you have already paid for.
          </li>
          <li>
            Coupons and offers apply only as described with the offer, cannot be exchanged for cash, and may be
            withdrawn if misused.
          </li>
          <li>
            If an item was listed at a plainly wrong price by mistake, we may cancel the order and refund you in
            full.
          </li>
        </ul>
      </LegalSection>

      <LegalSection id="orders" title="5. Orders and payment">
        <ul>
          <li>
            Placing an order is an offer to buy. The order is accepted once we have confirmed your payment. You will
            see the status change on your <Link href="/orders">orders page</Link>.
          </li>
          <li>
            We accept UPI, paid from any UPI app using the QR code or app buttons on the payment page, and cash at
            our stall. Pay the exact amount shown for the order.
          </li>
          <li>
            Tapping &quot;I Have Paid&quot; tells us you have paid; it does not confirm the order by itself. We
            check each payment in our bank account. If we cannot find it, we will contact you, and we may cancel an
            order that stays unpaid.
          </li>
          <li>A GST invoice is issued for every paid order and is available from the order page.</li>
          <li>
            We may refuse or cancel an order if an item is out of stock, the address cannot be served, or we suspect
            fraud. If you have already paid, you get a full refund.
          </li>
        </ul>
      </LegalSection>

      <LegalSection id="delivery" title="6. Delivery and stall pickup">
        <ul>
          <li>
            We deliver within India to pincodes served by our courier, Delhivery. Checkout tells you if your pincode
            cannot be served.
          </li>
          <li>
            Orders usually ship in {DISPATCH_ESTIMATE}. Delivery time after that depends on the courier and your
            location. These are estimates, not guarantees, and we are not liable for delays outside our control.
          </li>
          <li>
            You can follow a shipped parcel from the order page. Please make sure the address and mobile number are
            correct and someone can receive the parcel. If a parcel comes back to us because the address or number
            was wrong or nobody accepted it, we may charge delivery again to resend it.
          </li>
          <li>
            If you choose pickup, collect your order from the {STALL.name}: {STALL.addressLines.slice(1).join(", ")}.
            Message us on WhatsApp before you visit.
          </li>
        </ul>
      </LegalSection>

      <LegalSection id="returns" title="7. Cancellations, returns, exchanges and refunds">
        <ul>
          <li>
            <strong>Cancelling:</strong> contact us before your order ships and we will cancel it and refund you in
            full. Once it has shipped, it is handled as a return.
          </li>
          <li>
            <strong>Returns and exchanges:</strong> if an item arrives damaged or defective, is not what you
            ordered, or you would like to return or exchange it, contact us within {RETURN_WINDOW_DAYS} days of
            delivery with your order number and, for a damaged or wrong item, a photo.
          </li>
          <li>
            Items being returned or exchanged must be unused and unwashed, with their tags, in the original
            packaging. Exchanges depend on the size or print you want being in stock.
          </li>
          <li>
            <strong>Refunds:</strong> once we have approved a refund, we send it within {REFUND_WORKING_DAYS}{" "}
            working days to the UPI account you paid from, or in cash for an order paid in cash at the stall.
          </li>
        </ul>
        <p>
          To start any of these, message us on WhatsApp at {SOCIAL_CONTACTS.WHATSAPP_NUMBER} or email{" "}
          <a href={`mailto:${SOCIAL_CONTACTS.EMAIL}`}>{SOCIAL_CONTACTS.EMAIL}</a>.
        </p>
      </LegalSection>

      <LegalSection id="reviews" title="8. Reviews and photos you post">
        <p>
          Ratings, reviews and photos you add must be your own, honest, and free of anything abusive, unlawful or
          private about someone else. You keep ownership of them, and you allow us to display them on the store and
          in our marketing. We may remove a review that breaks these rules.
        </p>
      </LegalSection>

      <LegalSection id="use" title="9. Using the store">
        <p>
          The CozyBerries name and logo, product designs, photographs and text belong to us and may not be copied or
          used commercially without our written permission. You agree not to misuse the store: no attempts to break
          in, overload it, scrape it in bulk, place fake orders or resell access to it.
        </p>
      </LegalSection>

      <LegalSection id="liability" title="10. Our responsibility to you">
        <p>
          We are responsible for supplying products that match their description and are fit to use. Beyond that,
          and as far as the law allows, our total liability for any order is limited to the amount you paid for it,
          and we are not liable for indirect losses. Nothing in these terms takes away rights you have under Indian
          consumer law.
        </p>
      </LegalSection>

      <LegalSection id="law" title="11. Governing law">
        <p>
          These terms are governed by the laws of India. Disputes that we cannot settle with you directly are
          subject to the courts of Bengaluru, Karnataka.
        </p>
      </LegalSection>

      <LegalSection id="changes" title="12. Changes to these terms">
        <p>
          We may update these terms as the store changes. The date at the top shows when they were last changed. The
          terms in force when you place an order apply to that order.
        </p>
      </LegalSection>

      <LegalSection id="contact" title="13. Contact us">
        <p>Questions and complaints about an order or these terms go to:</p>
        <LegalContact />
      </LegalSection>
    </LegalPage>
  );
}
