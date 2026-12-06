import type { Metadata } from "next";
import Link from "next/link";
import { LegalContact, LegalPage, LegalSection } from "@/components/legal/LegalPage";
import { TERMS_PATH } from "@/lib/config/policies";
import { SOCIAL_CONTACTS } from "@/lib/constants/social";

export const metadata: Metadata = {
  title: "Privacy Policy | CozyBerries",
  description:
    "What personal information CozyBerries collects when you shop or sign in, including with Google, how it is used, who it is shared with and how to have it corrected or deleted.",
};

export default function PrivacyPolicyPage() {
  return (
    <LegalPage title="Privacy Policy">
      <LegalSection id="who-we-are" title="1. Who we are">
        <p>
          CozyBerries (&quot;we&quot;, &quot;us&quot;) is a baby and children&apos;s clothing business based in
          Bengaluru, India. We run the online store at cozyberries.in and a stall in Bengaluru. This policy explains
          what personal information we collect when you use the store, why we collect it, who we share it with and
          the choices you have.
        </p>
        <p>
          By using the store you agree to this policy and to our <Link href={TERMS_PATH}>Terms of Service</Link>. If
          you do not agree, please do not use the store.
        </p>
      </LegalSection>

      <LegalSection id="what-we-collect" title="2. What we collect">
        <h3>Information you give us</h3>
        <ul>
          <li>
            <strong>Account details:</strong> your name, mobile number and email address. If you sign in with an
            email and password, the password is stored only in a scrambled (hashed) form that we cannot read.
          </li>
          <li>
            <strong>Delivery details:</strong> the addresses and contact numbers you save or use at checkout.
          </li>
          <li>
            <strong>Orders:</strong> what you bought, sizes, prices, discounts, delivery or stall-pickup choice,
            order notes, and the status of your payment and delivery.
          </li>
          <li>
            <strong>Things you save or post:</strong> your cart, your wishlist, and any ratings, reviews and photos
            you add to a product.
          </li>
          <li>
            <strong>Messages:</strong> what you send us by WhatsApp, email, Instagram or phone.
          </li>
        </ul>

        <h3>Information we get when you pay</h3>
        <p>
          Payments are made by UPI in your own UPI app, or in cash at our stall. We never see or store your UPI PIN,
          card number or bank login. We record the order number, the amount and whether the payment was received.
        </p>

        <h3>Information collected automatically</h3>
        <ul>
          <li>
            <strong>Device and usage data:</strong> pages and products viewed, searches, items added to the cart,
            the browser and device type, and your IP address, which our hosting provider logs for security.
          </li>
          <li>
            <strong>Cookies and browser storage:</strong> see <a href="#cookies">section 6</a>.
          </li>
        </ul>
      </LegalSection>

      <LegalSection id="google-sign-in" title="3. Signing in with Google">
        <p>
          You can sign in with your Google account. If you do, Google shares the following with us, after showing
          you a consent screen:
        </p>
        <ul>
          <li>your name,</li>
          <li>your email address,</li>
          <li>your profile picture, and</li>
          <li>an identifier for your Google account, which lets us recognise you next time.</li>
        </ul>
        <p>We use this Google user data only to:</p>
        <ul>
          <li>create your CozyBerries account and sign you in,</li>
          <li>show your name and picture on your profile, and</li>
          <li>contact you about your orders and account.</li>
        </ul>
        <p>
          We do not ask for, and cannot access, your Google password, contacts, Gmail, Drive, Calendar or any other
          Google data. We do not sell Google user data, do not use it for advertising, and do not share it with
          anyone except the service providers that store our accounts for us (see{" "}
          <a href="#sharing">section 5</a>), who may use it only on our instructions.
        </p>
        <p>
          It is stored with your account and deleted when your account is deleted. You can stop Google sign-in at
          any time by removing CozyBerries under &quot;Third-party apps and services&quot; in your Google Account,
          and you can ask us to delete your account as described in <a href="#your-choices">section 9</a>.
        </p>
      </LegalSection>

      <LegalSection id="how-we-use-it" title="4. How we use your information">
        <ul>
          <li>To create and secure your account, including sending a one-time code (OTP) to your mobile number.</li>
          <li>To take, pack, deliver or hand over your orders, and to send you the bill.</li>
          <li>To tell you about your order: confirmation, dispatch, tracking, delivery and pickup.</li>
          <li>To answer your questions and handle returns, exchanges and refunds.</li>
          <li>To issue GST invoices and keep the accounts the law requires.</li>
          <li>To show you the right products, keep your cart and wishlist, and improve the store.</li>
          <li>To measure how well our advertising works.</li>
          <li>To prevent fraud and misuse of the store.</li>
        </ul>
        <p>
          We send marketing messages only where you have agreed to receive them, and every one can be stopped by
          replying to it or writing to us.
        </p>
      </LegalSection>

      <LegalSection id="sharing" title="5. Who we share it with">
        <p>
          We do not sell your personal information. We share it only with those who help us run the store, and only
          what each one needs:
        </p>
        <ul>
          <li>
            <strong>Delhivery</strong> (courier): the recipient&apos;s name, address and mobile number, to deliver
            your parcel and send tracking updates.
          </li>
          <li>
            <strong>Supabase</strong> (accounts and database), <strong>Vercel</strong> (website hosting),{" "}
            <strong>Upstash</strong> (fast temporary storage) and <strong>Cloudinary</strong> (images): they store
            or process data for us so the store can work.
          </li>
          <li>
            <strong>Message Central</strong>: your mobile number, to send the sign-in OTP by SMS.
          </li>
          <li>
            <strong>Google</strong>: if you choose Google sign-in.
          </li>
          <li>
            <strong>WhatsApp, Instagram and Telegram</strong>: when you message us, when we send your bill or order
            updates on WhatsApp, and for order alerts to our own team.
          </li>
          <li>
            <strong>Meta</strong> (Facebook and Instagram advertising): shopping activity collected by the Meta
            Pixel, described in <a href="#cookies">section 6</a>.
          </li>
          <li>
            <strong>Our accountant and government authorities</strong>: invoice and order records, where tax or
            other laws require it, or where a court or authority lawfully asks.
          </li>
        </ul>
        <p>
          Some of these companies store data on servers outside India. Where they do, their own security and
          privacy commitments apply in addition to ours.
        </p>
        <p>
          The link to a bill that we send you on WhatsApp opens that bill for anyone who has the link. Please do not
          forward it to people who should not see your order.
        </p>
      </LegalSection>

      <LegalSection id="cookies" title="6. Cookies and browser storage">
        <ul>
          <li>
            <strong>Essential:</strong> cookies and local storage that keep you signed in, remember your cart and
            wishlist, and let the store open quickly or offline. The store cannot work without these.
          </li>
          <li>
            <strong>Advertising measurement:</strong> the Meta Pixel records page views, products viewed, searches,
            items added to the cart, checkouts started and purchases, with their value, so that we can see which
            adverts lead to orders. Meta may link this to your Facebook or Instagram account under its own privacy
            policy.
          </li>
        </ul>
        <p>
          You can block or clear cookies in your browser settings, use your browser&apos;s tracking protection, and
          change your advert settings in your Facebook or Instagram account. Blocking essential cookies will sign
          you out and empty your cart.
        </p>
      </LegalSection>

      <LegalSection id="retention" title="7. How long we keep it">
        <ul>
          <li>Account details, addresses, cart and wishlist: for as long as your account is open.</li>
          <li>
            Orders and invoices: for as long as tax law requires, which is currently at least six years, even if
            you close your account.
          </li>
          <li>Messages with our support team: for as long as needed to help you and to resolve disputes.</li>
        </ul>
        <p>After that we delete the information or keep it only in a form that no longer identifies you.</p>
      </LegalSection>

      <LegalSection id="security" title="8. How we protect it">
        <p>
          The store is served only over an encrypted (HTTPS) connection. Access to customer records is limited to
          the people who need it to process orders, and our database blocks one customer from reading
          another&apos;s data. No system is perfectly secure, so we cannot promise that a breach will never happen.
          If one affects you, we will tell you and the authorities as the law requires.
        </p>
      </LegalSection>

      <LegalSection id="your-choices" title="9. Your choices and rights">
        <ul>
          <li>
            <strong>See and correct:</strong> your account details and saved addresses are on your{" "}
            <Link href="/profile">profile</Link>, where you can update them. Ask us to correct anything you cannot
            change there, or for a copy of what we hold about you.
          </li>
          <li>
            <strong>Delete:</strong> ask us to delete your account and personal information. We will do so, except
            for the order and invoice records the law requires us to keep.
          </li>
          <li>
            <strong>Withdraw consent:</strong> you can withdraw consent for marketing, or for Google sign-in, at any
            time. This does not affect what was done before you withdrew it.
          </li>
          <li>
            <strong>Nominate:</strong> you can name someone to exercise these rights for you if you are unable to.
          </li>
          <li>
            <strong>Complain:</strong> write to our Grievance Officer below. If you are not satisfied with our
            answer, you may complain to the Data Protection Board of India.
          </li>
        </ul>
        <p>
          To use any of these, email <a href={`mailto:${SOCIAL_CONTACTS.EMAIL}`}>{SOCIAL_CONTACTS.EMAIL}</a> from
          the address on your account, or message us on WhatsApp from your registered number, so that we can be sure
          the request is yours. We reply within 30 days.
        </p>
      </LegalSection>

      <LegalSection id="children" title="10. Children">
        <p>
          We sell clothing for babies and children, but the store is meant for adults. You must be 18 or older to
          create an account or place an order. We do not knowingly collect personal information from children. A
          child&apos;s age or size is used only to help you choose the right product.
        </p>
      </LegalSection>

      <LegalSection id="changes" title="11. Changes to this policy">
        <p>
          We may update this policy as the store changes. The date at the top shows when it was last changed. If a
          change materially affects how we use your information, we will tell you on the store or by message before
          it takes effect.
        </p>
      </LegalSection>

      <LegalSection id="contact" title="12. Contact us">
        <p>Questions, requests and complaints about your personal information go to:</p>
        <LegalContact />
      </LegalSection>
    </LegalPage>
  );
}
