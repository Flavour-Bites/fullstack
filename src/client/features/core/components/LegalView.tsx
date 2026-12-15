import { Link } from 'react-router-dom';
import { useTheme } from '@client/app/providers/ThemeProvider';

export type LegalDocType = 'privacy' | 'terms' | 'refund';

interface LegalViewProps {
  type: LegalDocType;
}

const LEGAL_CONTENT: Record<
  LegalDocType,
  { title: string; updated: string; sections: Array<{ heading: string; body: string }> }
> = {
  privacy: {
    title: 'Privacy Policy',
    updated: 'December 2026',
    sections: [
      {
        heading: 'Information We Collect',
        body: 'When you place a custom cake order or sign in via Telegram, we collect your name, phone number, Telegram user ID and username, delivery/pickup details, reference images you upload, and payment reference numbers.',
      },
      {
        heading: 'How We Use Your Information',
        body: 'We use your information solely to quote, prepare, confirm deposits for, and deliver your custom orders, as well as to send order status updates via Telegram.',
      },
      {
        heading: 'Cookies & Sessions',
        body: 'We use essential HTTP-only session cookies and CSRF tokens to keep your account signed in and protect form submissions. We do not use third-party advertising trackers.',
      },
      {
        heading: 'Data Retention & Contact',
        body: 'Order records and uploaded reference images are retained for order fulfillment and accounting. To request deletion or correction of your data, contact us via the Contact page.',
      },
    ],
  },
  terms: {
    title: 'Terms of Service',
    updated: 'December 2026',
    sections: [
      {
        heading: 'Custom Orders & Pricing',
        body: 'All custom cake requests are reviewed and priced individually based on size, design complexity, and availability. A quote is confirmed once you receive pricing from our team.',
      },
      {
        heading: 'Deposits & Confirmation',
        body: 'Orders require a deposit via Telebirr or CBE as instructed on your order page. Production begins only after your payment reference is verified by our staff.',
      },
      {
        heading: 'Design & Allergens',
        body: 'Reference images serve as inspiration; handmade designs may vary slightly. Please notify us of any food allergies in your order notes.',
      },
    ],
  },
  refund: {
    title: 'Refund & Cancellation Policy',
    updated: 'December 2026',
    sections: [
      {
        heading: 'Cancellations Before Production',
        body: 'Orders cancelled at least 48 hours before the scheduled pickup or delivery date are eligible for a full deposit refund or credit toward a future order.',
      },
      {
        heading: 'Late Cancellations',
        body: 'Because custom cakes are made to order, cancellations within 48 hours of pickup/delivery may forfeit the deposit to cover ingredients and preparation already underway.',
      },
      {
        heading: 'Order Issues',
        body: 'If there is an issue with your order upon pickup or delivery, please contact us immediately with photos so we can make it right.',
      },
    ],
  },
};

export default function LegalView({ type }: LegalViewProps) {
  const { darkMode } = useTheme();
  const doc = LEGAL_CONTENT[type];

  return (
    <main
      id="main-content"
      className={`max-w-3xl mx-auto px-6 py-16 ${darkMode ? 'text-stone-200' : 'text-stone-800'}`}
    >
      <p className="text-xs font-mono uppercase tracking-widest text-lux-gold mb-2">
        Last updated: {doc.updated}
      </p>
      <h1 className="text-3xl sm:text-4xl font-serif font-bold mb-8">{doc.title}</h1>

      <div className="space-y-8">
        {doc.sections.map((section) => (
          <section key={section.heading}>
            <h2 className="text-lg font-semibold mb-2">{section.heading}</h2>
            <p className={`leading-relaxed ${darkMode ? 'text-stone-400' : 'text-stone-600'}`}>
              {section.body}
            </p>
          </section>
        ))}
      </div>

      <nav className="mt-12 pt-6 border-t border-stone-500/20 flex flex-wrap gap-6 text-sm">
        <Link to="/privacy" className="hover:text-lux-gold transition-colors">
          Privacy Policy
        </Link>
        <Link to="/terms" className="hover:text-lux-gold transition-colors">
          Terms of Service
        </Link>
        <Link to="/refund" className="hover:text-lux-gold transition-colors">
          Refund Policy
        </Link>
      </nav>
    </main>
  );
}
